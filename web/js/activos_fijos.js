// Activos fijos (script 399) · Guatemala.
//   Catálogos: tipos de activo (% del art. 28 de la Ley del ISR, vida útil, residual y cuentas), ubicaciones, responsables y
//   métodos de depreciación. Mantenimientos: vidas útiles y porcentajes legales. Registros: altas (ficha del activo, desde una
//   compra, saldo inicial de activos migrados, etiqueta con código de barras), bajas (resultado y partida), traslados
//   (constancia) y revaluaciones (NIC 16, superávit). La depreciación contable y la fiscal se calculan por separado.
//   Procesos y reportes en activos_fijos_procesos.js; las funciones comunes quedan en window.AF.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);
  const q = (n) => `Q ${fmt.monto(n)}`;
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b></div>`;
  const errorTxt = (e) => window.UI.traducirError(e);
  const empresaDe = (ctx) => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
  const falta = (ctx, e) => { ctx.pDet.innerHTML = `<p class="vacio">${/af_|relation .* does not exist|schema cache/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 399 (Activos fijos, partes 1 y 2).' : esc(errorTxt(e))}</p>`; };
  const CLS = { 'EN USO': 'aprobada', 'EN BODEGA': 'pendiente', 'EN REPARACIÓN': 'editando', 'DADO DE BAJA': 'anulada', VIGENTE: 'aprobada', ANULADA: 'anulada', ANULADO: 'anulada', APLICADA: 'aprobada', REVERSADA: 'anulada',
    CERRADO: 'definitiva', REABIERTO: 'pendiente', ABIERTO: 'editando', PENDIENTE: 'pendiente', DEPRECIADO: 'definitiva', 'NO DEPRECIA': '', 'SIN APLICAR': 'pendiente' };
  const marca = (e) => `<span class="pc-marca ${CLS[e] || ''}">${esc(e)}</span>`;
  const btn = (acc, icono, texto, extra = '', cls = 'secundario-sm') => `<button type="button" class="boton ${cls}" data-accion="${acc}" ${extra}><i class="ti ${icono}" aria-hidden="true"></i> ${texto}</button>`;
  const botonesExp = '<button type="button" class="boton secundario-sm" data-exp="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-exp="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>';
  const opt = (lst, sel, val, txt, vacio = '—') => `${vacio != null ? `<option value="">${vacio}</option>` : ''}${lst.map((x) => `<option value="${esc(String(x[val]))}" ${String(sel ?? '') === String(x[val]) ? 'selected' : ''}>${esc(txt(x))}</option>`).join('')}`;
  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await hacer().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
    return out;
  }
  const G = () => window.GRAFICAS;
  function tabla(c, graficas = true) {
    const n = c.columnas.length;
    const celda = (v, x) => (v === '' || v == null ? '<td></td>' : typeof v === 'number' ? `<td class="num${v < 0 ? ' pc-rojo' : ''}">${x.tipo === 'monto' ? fmt.monto(v) : x.tipo === 'porcentaje' ? `${v.toFixed(2)} %` : v.toLocaleString('es-GT', { maximumFractionDigits: 2 })}</td>` : String(v).startsWith('¤') ? `<td>${marca(String(v).slice(1))}</td>` : `<td>${esc(String(v))}</td>`);
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    return `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${c.columnas.map((x) => `<th class="${x.tipo === 'texto' ? '' : 'num'}">${esc(x.titulo)}</th>`).join('')}</tr></thead>
      <tbody>${c.filas.length ? c.filas.map((r) => (r.tipo === 'grupo' && r.combinar ? `<tr class="pr-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>` : `<tr class="${r.tipo === 'subtotal' ? 'pr-s' : r.tipo === 'total' ? 'pr-t' : r.tipo === 'grupo' ? 'pr-g' : ''}${r.resaltar ? ' pr-alerta' : ''}" ${r.attr || ''}${window.DETALLE.attr(r.det)}>${c.columnas.map((x, i) => celda(r.valores[i], x)).join('')}</tr>`)).join('') : `<tr><td colspan="${n}" class="tk-vacio">${esc(c.vacio || 'Sin información.')}</td></tr>`}</tbody></table>
      ${gs.length && c.filas.length ? `<section class="pr-graficas"><h3><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</h3>${gs.join('')}</section>` : ''}</div>`;
  }
  function exportar(c, formato, graficas = true) {
    if (!c || !c.filas.length) return window.FIN.aviso('No hay información para imprimir');
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    const s = { ...c, filas: c.filas.map((r) => ({ ...r, resaltar: r.resaltar ? 1 : undefined, valores: r.valores.map((v) => (typeof v === 'string' && v.startsWith('¤') ? v.slice(1) : v)) })) };
    if (formato === 'PDF') return window.CUENTAS_XLSX.pdf({ ...s, graficas: gs.join('') });
    Promise.all(gs.map((g) => G().png(g))).then((imagenes) => window.REPORTE_XLSX.generar({ ...s, imagenes })).catch((e) => window.FIN.aviso(e.message || 'No se pudo generar el Excel'));
  }

  // ===================== Cálculo de la depreciación =====================
  // Los meses se cuentan como índice (año × 12 + mes − 1) para comparar y restar fácilmente.
  const mk = (a, m) => Number(a) * 12 + (Number(m) - 1);
  const deK = (k) => ({ anio: Math.floor(k / 12), mes: (k % 12) + 1 });
  const kFecha = (d) => (d ? mk(String(d).slice(0, 4), String(d).slice(5, 7)) : null);
  const nomK = (k) => { const x = deK(k); return `${MES[x.mes - 1]} ${x.anio}`; };
  const finMes = (k) => { const x = deK(k); return new Date(Date.UTC(x.anio, x.mes, 0)).toISOString().slice(0, 10); };
  const baseC = (a) => num(a.costo) + num(a.gastos_adicionales) + num(a.revaluacion);
  const baseF = (a) => num(a.costo) + num(a.gastos_adicionales);
  const inicioK = (a) => kFecha(a.fecha_inicio_uso) + (a.inicio === 'MES_SIGUIENTE' ? 1 : 0);
  // Primer mes que calcula el sistema: el siguiente al saldo inicial (activos migrados) o el inicio de la depreciación.
  const primerK = (a) => (a.saldo_inicial_fecha ? kFecha(a.saldo_inicial_fecha) + 1 : inicioK(a));
  const transcurridos = (a, k) => (a.saldo_inicial_fecha ? num(a.meses_inicial) + (k - primerK(a)) : k - inicioK(a));
  // Depreciación acumulada (contable y fiscal) hasta el mes k inclusive, con lo aplicado en el sistema y el saldo inicial.
  function acumulado(a, L, k) {
    const ls = (L.get(a.id) || []).filter((l) => l.k <= k);
    const ini = !a.saldo_inicial_fecha || kFecha(a.saldo_inicial_fecha) <= k;
    return { c: r2((ini ? num(a.dep_inicial_contable) : 0) + sum(ls.map((l) => l.c))), f: r2((ini ? num(a.dep_inicial_fiscal) : 0) + sum(ls.map((l) => l.f))), n: ls.length };
  }
  // Cuota del mes k: contable según el método (sobre lo que falta por depreciar) y fiscal en línea recta con el % fiscal.
  function cuota(a, k, ac) {
    const cero = { c: 0, f: 0 };
    if (!a.deprecia || a.estado === 'DADO DE BAJA' || k < primerK(a)) return cero;
    if (a.fecha_baja && kFecha(a.fecha_baja) <= k) return cero;
    const res = num(a.valor_residual), vida = Math.max(1, num(a.vida_util_meses));
    const pend = r2(baseC(a) - res - ac.c), el = transcurridos(a, k), rest = vida - el;
    let c = 0;
    if (pend > 0) {
      if (a.metodo_codigo === 'SALDOS_DECRECIENTES') c = rest <= 1 ? pend : (baseC(a) - ac.c) * (2 / vida);
      else if (a.metodo_codigo === 'SUMA_DIGITOS') { const n = Math.ceil(vida / 12), y = Math.min(n, Math.floor(el / 12) + 1); c = rest <= 1 ? pend : ((baseC(a) - res) * (n - y + 1)) / ((n * (n + 1)) / 2) / 12; }
      else c = rest <= 1 ? pend : pend / rest;
      c = Math.max(0, Math.min(pend, r2(c)));
    }
    const pf = r2(baseF(a) - ac.f);
    const f = pf > 0 && num(a.pct_fiscal) > 0 ? Math.max(0, Math.min(pf, r2((baseF(a) * num(a.pct_fiscal)) / 100 / 12))) : 0;
    return { c, f };
  }
  // Situación del activo al final del mes k.
  function situacion(a, L, k) {
    const ac = acumulado(a, L, k), b = baseC(a);
    const libros = r2(b - ac.c), totalDep = r2(b - num(a.valor_residual));
    const estado = a.estado === 'DADO DE BAJA' && a.fecha_baja && kFecha(a.fecha_baja) <= k ? 'DADO DE BAJA' : !a.deprecia ? 'NO DEPRECIA' : ac.c >= totalDep - 0.005 ? 'DEPRECIADO' : a.estado;
    return { ...ac, base: b, baseF: baseF(a), libros, librosF: r2(baseF(a) - ac.f), estado, consumidos: Math.max(0, Math.min(num(a.vida_util_meses), transcurridos(a, k) + 1)) };
  }

  // ---------- Datos de la empresa ----------
  // Centros del catálogo vigente de la empresa; los que agrupan a otros no se ofrecen (solo dan nombre).
  async function centrosDe(sb, loc) {
    const k = await sb.from('catalogos_centros').select('id').eq('localidad_id', loc).eq('activo', true).order('version', { ascending: false }).limit(1);
    if (!k.data?.[0]) return [];
    const cs = await leerTodo(() => sb.from('centros_costo').select('id, codigo, nombre, centro_mayor_id, vigente').eq('catalogo_id', k.data[0].id).order('codigo').order('id'));
    const padres = new Set(cs.map((c) => c.centro_mayor_id).filter(Boolean));
    return cs.map((c) => ({ ...c, vigente: c.vigente && !padres.has(c.id) }));
  }
  async function base(ctx, { lineas = true } = {}) {
    const { sb } = ctx, loc = ctx.sel.loc;
    const leer = (t, ord = 'codigo') => sb.from(t).select('*').eq('localidad_id', loc).order(ord);
    let ti = await leer('af_tipos');
    if (ti.error) throw ti.error;
    if (!(ti.data || []).length && ctx.admin) { const r = await sb.rpc('af_asegurar_tipos', { p_localidad: loc }); if (!r.error) ti = await leer('af_tipos'); }
    const [ub, rs, cc, ac, me, pi, dp, ci] = await Promise.all([leer('af_ubicaciones'), leer('af_responsables'), centrosDe(sb, loc),
      leerTodo(() => sb.from('af_activos').select('*').eq('localidad_id', loc).order('codigo').order('id')), sb.from('af_metodos').select('*').order('id'), sb.from('af_porcentajes_isr').select('*').order('orden'),
      sb.from('af_depreciaciones').select('*').eq('localidad_id', loc).order('anio').order('mes'), sb.from('af_cierres').select('*').eq('localidad_id', loc).order('anio').order('mes')]);
    for (const r of [ub, rs, me, pi, dp, ci]) if (r.error) throw r.error;
    const L = new Map();
    if (lineas) {
      const ls = await leerTodo(() => sb.from('af_depreciacion_lineas').select('activo_id, contable, fiscal, depreciacion_id, af_depreciaciones!inner(anio, mes, estado, localidad_id)').eq('af_depreciaciones.localidad_id', loc).eq('af_depreciaciones.estado', 'APLICADA').order('id'));
      ls.forEach((l) => { const x = L.get(l.activo_id) || []; x.push({ k: mk(l.af_depreciaciones.anio, l.af_depreciaciones.mes), c: num(l.contable), f: num(l.fiscal), dep: l.depreciacion_id }); L.set(l.activo_id, x); });
    }
    const tipos = ti.data || [];
    return { tipos, ubicaciones: ub.data || [], responsables: rs.data || [], centros: cc, activos: ac, metodos: me.data || [], porcentajes: pi.data || [], deps: dp.data || [], cierres: ci.data || [], L, conLineas: lineas,
      tipo: (id) => tipos.find((t) => t.id === id) || null };
  }
  const aplicadas = (B) => B.deps.filter((d) => d.estado === 'APLICADA');
  const aplicadaK = (B, k) => aplicadas(B).find((d) => mk(d.anio, d.mes) === k) || null;
  const ultimaK = (B) => Math.max(-1, ...aplicadas(B).map((d) => mk(d.anio, d.mes)));
  const cerradoK = (B, k) => B.cierres.some((c) => c.estado === 'CERRADO' && mk(c.anio, c.mes) === k);
  const nomTipo = (B, id) => B.tipo(id)?.nombre || '';
  const nomUbi = (B, id) => B.ubicaciones.find((x) => x.id === id)?.nombre || '';
  const nomRes = (B, id) => B.responsables.find((x) => x.id === id)?.nombre || '';
  const nomCen = (B, id) => { const c = B.centros.find((x) => x.id === id); return c ? `${c.codigo} · ${c.nombre}` : ''; };
  const nomAct = (a) => (a ? `${a.codigo} · ${a.descripcion}` : '');
  const actDe = (B, txt) => { const c = String(txt || '').split(' · ')[0].trim().toUpperCase(); return B.activos.find((a) => a.codigo.toUpperCase() === c) || null; };
  const listaAct = (B, id, filtro = (a) => a.estado !== 'DADO DE BAJA') => `<datalist id="${id}">${B.activos.filter(filtro).map((a) => `<option value="${esc(nomAct(a))}">${esc(nomTipo(B, a.tipo_id))}</option>`).join('')}</datalist>`;
  // Si el activo tenía cuota en el mes anterior a la fecha y ese mes no se aplicó, primero hay que aplicar la depreciación.
  function pendienteAntes(B, a, fecha) {
    const k = kFecha(fecha) - 1;
    if (aplicadaK(B, k) || k < primerK(a)) return null;
    return cuota(a, k, acumulado(a, B.L, k - 1)).c > 0 ? k : null;
  }
  // Número siguiente de un documento de la empresa.
  async function siguiente(sb, tabla, loc) {
    const { data } = await sb.from(tabla).select('numero').eq('localidad_id', loc).order('numero', { ascending: false }).limit(1);
    return (data?.[0]?.numero || 0) + 1;
  }
  // Partida automática: con_generar_partida (aprobada, una por origen, referencia y mes) y su id desde partidas_generadas.
  async function generarPartida(ctx, { fecha, descripcion, lineas, origen, ref, monto }) {
    const k = kFecha(fecha), x = deK(k);
    const ls = lineas.filter((l) => r2(l.debe) > 0 || r2(l.haber) > 0).map((l) => ({ cuenta: l.cuenta, concepto: l.concepto, debe: r2(l.debe), haber: r2(l.haber) }));
    const d = r2(sum(ls.map((l) => l.debe))), h = r2(sum(ls.map((l) => l.haber)));
    if (Math.abs(d - h) > 0.004) throw new Error(`La partida no cuadra (debe ${fmt.monto(d)} · haber ${fmt.monto(h)})`);
    const sinCuenta = ls.filter((l) => !l.cuenta);
    if (sinCuenta.length) throw new Error(`Falta la cuenta contable de: ${[...new Set(sinCuenta.map((l) => l.falta || l.concepto))].join(', ')}`);
    const { data, error } = await ctx.sb.rpc('con_generar_partida', { p_loc: ctx.sel.loc, p_anio: x.anio, p_mes: x.mes, p_tipo: 'PD', p_descripcion: descripcion, p_lineas: ls, p_origen: origen, p_ref: ref, p_monto: r2(monto ?? d) });
    if (error) throw error;
    const g = await ctx.sb.from('partidas_generadas').select('partidas!inner(id, numero, mes, estado)').eq('localidad_id', ctx.sel.loc).eq('origen', origen).eq('referencia_id', ref).eq('anio', x.anio).eq('mes', x.mes).eq('partidas.estado', 'VIGENTE').limit(1);
    return { id: g.data?.[0]?.partidas?.id || data?.id || null, numero: data?.numero ?? g.data?.[0]?.partidas?.numero };
  }
  async function anularPartida(ctx, id, motivo) {
    if (!id) return;
    const { error } = await ctx.sb.rpc('cambiar_estado_partida', { p_id: id, p_accion: 'ANULAR', p_motivo: motivo });
    if (error && !/anulada/i.test(error.message || '')) throw error;
  }
  // Cuentas: las del tipo; si faltan, las de Contabilidad › Cuentas de integración.
  async function cuentas(ctx) {
    let K = { cuenta: () => '' };
    try { K = await window.CONTA.cuentasClave(ctx); } catch (e) { /* sin cuentas de integración */ }
    let lista = [];
    try { lista = await window.CONTA.cuentasEmpresa(ctx); } catch (e) { lista = []; }
    return { K, lista, de: (t, campo, clave) => (t?.[campo] || '').trim() || K.cuenta(clave) };
  }
  const datalistCuentas = (id, cs) => `<datalist id="${id}">${cs.filter((c) => !c.integra).map((c) => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('')}</datalist>`;

  // Código de barras Code 39 en SVG (para la etiqueta del activo; sin servicios externos).
  const C39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn', $: 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn' };
  function codigo39(txt, alto = 46) {
    const s = `*${String(txt).toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '-')}*`;
    let x = 0; const barras = [];
    for (const ch of s) { const p = C39[ch]; for (let i = 0; i < 9; i++) { const w = p[i] === 'w' ? 3 : 1; if (i % 2 === 0) barras.push(`<rect x="${x}" y="0" width="${w}" height="${alto}"/>`); x += w; } x += 1; }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} ${alto}" width="${x * 1.4}" height="${alto}" preserveAspectRatio="none">${barras.join('')}</svg>`;
  }
  // Ventana común de etiquetas (etiquetas.js): medida y datos de Inventarios › Parámetros módulo.
  function etiquetas(ctx, B, lista) { return window.ETIQUETAS.abrir({ loc: ctx.sel.loc, titulo: 'Activos fijos', activos: lista }); }

  // ===================== Asignación de activos (tarjeta de responsabilidad) =====================
  // Una hoja por responsable: sus datos (empleado, DPI, puesto, departamento) y cada activo con toda su información y su fotografía.
  //   grupos: [{ r: responsable, xs: activos }]; k: mes hasta el que se toma la depreciación aplicada.
  const nomEmp = (e) => (e ? `${e.nombres || ''} ${e.apellidos || ''}`.trim().toUpperCase() : '');
  const CAMPOS_EMP = 'id, codigo, nombres, apellidos, dpi, telefono, puesto_id, departamento_id, estado';
  async function asignacion(ctx, B, grupos, { fecha = fmt.hoy(), k = kFecha(fecha) } = {}) {
    if (!grupos.length) return window.FIN.aviso('No hay responsables con activos asignados');
    const { sb } = ctx, emp = ctx.localidad(ctx.sel.loc);
    const ids = [...new Set(grupos.map((g) => g.r.empleado_id).filter(Boolean))];
    const E = new Map(((ids.length ? (await sb.from('nom_empleados').select(CAMPOS_EMP).in('id', ids)).data : null) || []).map((e) => [e.id, e]));
    // Las fotografías van dentro del documento para que salgan aunque la impresión empiece de inmediato.
    const fotos = new Map(), conFoto = grupos.flatMap((g) => g.xs).filter((a) => a.foto_ruta);
    if (conFoto.length > 20) window.FIN.aviso('Preparando las fotografías…');
    for (let i = 0; i < conFoto.length; i += 8) {
      await Promise.all(conFoto.slice(i, i + 8).map(async (a) => {
        try {
          const d = await sb.storage.from('activos-fijos').download(a.foto_ruta); if (!d.data) return;
          fotos.set(a.id, await new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = mal; l.readAsDataURL(d.data); }));
        } catch { /* sin fotografía: el activo sale igual */ }
      }));
    }
    const dato = (t, v) => (v ? `<div><b>${t}</b>${esc(String(v))}</div>` : '');
    const li = (t, v) => (v ? `<span><i>${t}:</i> ${esc(String(v))}</span>` : '');
    const hoja = ({ r, xs }, i) => {
      const e = E.get(r.empleado_id), ss = xs.map((a) => ({ a, s: situacion(a, B.L, k) }));
      const quien = nomEmp(e) || r.nombre, dpi = e?.dpi || r.dpi || '';
      return `<section style="${i ? 'page-break-before:always' : ''}"><h3>Asignación de activos · ${esc(r.codigo)} · ${esc(r.nombre)}</h3>
        <div class="cab">${dato('Empleado a cargo', nomEmp(e))}${dato('Código de empleado', e?.codigo)}${dato('DPI (CUI)', dpi)}${dato('Puesto', r.puesto)}${dato('Departamento', r.departamento)}${dato('Centro de costo', nomCen(B, r.centro_costo_id))}${dato('Teléfono', r.telefono || e?.telefono)}${dato('Activos asignados', xs.length)}</div>
        <table class="as"><thead><tr><th>Código</th><th>Activo</th><th>Identificación</th><th>Ubicación y estado</th><th>Compra</th><th class="n">Costo</th><th class="n">Dep. acumulada</th><th class="n">Valor en libros</th></tr></thead><tbody>
        ${ss.map(({ a, s: x }) => `<tr><td><b>${esc(a.codigo)}</b></td>
          <td>${fotos.has(a.id) ? `<img src="${fotos.get(a.id)}" alt="">` : ''}<b>${esc(a.descripcion)}</b>${li('Tipo', nomTipo(B, a.tipo_id))}${li('Observaciones', a.observaciones)}</td>
          <td>${li('Marca', a.marca)}${li('Modelo', a.modelo)}${li('Serie / chasis', a.serie)}${li('Placa', a.placa)}${li('Color', a.color)}${li('Código de barras', a.codigo_barras)}</td>
          <td>${li('Ubicación', nomUbi(B, a.ubicacion_id))}${li('Centro', nomCen(B, a.centro_costo_id))}${li('Estado', x.estado === 'DEPRECIADO' ? `${a.estado} · DEPRECIADO` : x.estado)}${li('En uso desde', fmt.fechaDia(a.fecha_inicio_uso))}</td>
          <td>${li('Fecha', fmt.fechaDia(a.fecha_compra))}${li('Proveedor', a.proveedor_nombre)}${li('NIT', a.proveedor_nit)}${li('Factura', [a.factura_serie, a.factura_numero].filter(Boolean).join('-'))}</td>
          <td class="n">${fmt.monto(x.base)}</td><td class="n">${fmt.monto(x.c)}</td><td class="n">${fmt.monto(x.libros)}</td></tr>`).join('')}</tbody>
        <tbody><tr class="s"><td colspan="5">Total · ${xs.length} activo(s)</td><td class="n">${fmt.monto(sum(ss.map((x) => x.s.base)))}</td><td class="n">${fmt.monto(sum(ss.map((x) => x.s.c)))}</td><td class="n">${fmt.monto(sum(ss.map((x) => x.s.libros)))}</td></tr></tbody></table>
        <div class="fin"><p>Hago constar que tengo bajo mi custodia los activos descritos, que los recibí en buen estado y que me comprometo a darles buen uso y a reportar cualquier daño, pérdida o traslado.</p>
        <div class="firmas"><div>${esc(quien)}${dpi ? `<br>DPI ${esc(dpi)}` : ''}<br>Responsable</div><div>Entrega<br>Encargado de activos fijos</div><div>Autoriza</div></div></div></section>`;
    };
    imprimir('Asignación de activos', `<h1>Asignación de activos fijos</h1><h2>Empresa: ${esc(emp ? `${emp.codigo} · ${emp.nombre_comercial}` : '')} · Al: ${esc(fmt.fechaDia(fecha))}</h2>
      <style>.as{font-size:10px}.as th{font-size:9.5px}.as td{vertical-align:top}.as tr{break-inside:avoid}.as span{display:block}.as i{font-style:normal;color:#666}.as img{float:right;width:64px;height:50px;object-fit:cover;border:1px solid #bbb;border-radius:3px;margin:0 0 3px 6px}.cab{grid-template-columns:repeat(4,1fr)}.fin{break-inside:avoid}</style>
      ${grupos.map(hoja).join('')}`, { locId: ctx.sel.loc, orgId: ctx.sel.org, horizontal: true });
    return true;
  }

  // ===================== Reporte de activos y depreciaciones (formato del Excel de la empresa) =====================
  // Hoja 1, por tipo de activo: fecha, factura, proveedor, valor, cuota mensual, acumulada al cierre del año anterior, la
  // depreciación aplicada de cada mes del año hasta el mes elegido, acumulada y valor en libros; total por tipo y general.
  // Hoja 2: la póliza del mes (gasto contra depreciación acumulada por tipo); si el mes no se ha aplicado, la calculada.
  function reporteDepreciacion(ctx, B, C, k) {
    const { anio, mes } = deK(k), k0 = mk(anio, 1) - 1;
    const xs = B.activos.filter((a) => kFecha(a.fecha_compra) <= k && !(a.fecha_baja && kFecha(a.fecha_baja) <= k));
    if (!xs.length) return window.FIN.aviso(`No hay activos al cierre de ${nomK(k).toLowerCase()}`);
    const mesDe = (a, kk) => r2(sum((B.L.get(a.id) || []).filter((l) => l.k === kk).map((l) => l.c)));
    const ks = Array.from({ length: mes }, (_, i) => mk(anio, i + 1));
    const vals = (a) => { const fin = acumulado(a, B.L, k).c; return [baseC(a), r2((baseC(a) * num(a.pct_contable)) / 1200), acumulado(a, B.L, k0).c, ...ks.map((x) => mesDe(a, x)), fin, r2(baseC(a) - fin)]; };
    const suma = (rs) => rs[0].map((_, i) => (i === 1 ? '' : r2(sum(rs.map((r) => r[i])))));
    const vacio = (v) => v.map((x, i) => (i >= 3 && i < 3 + ks.length && x === 0 ? '' : x)); // meses sin depreciación en blanco, como el archivo
    const orden = (t) => `${t?.cuenta_activo || 'ZZ'} ${t?.nombre || ''}`;
    const grupos = new Map(); xs.forEach((a) => { const g = grupos.get(a.tipo_id) || []; g.push(a); grupos.set(a.tipo_id, g); });
    const filas = [], subt = [];
    [...grupos.entries()].sort((x, y) => orden(B.tipo(x[0])).localeCompare(orden(B.tipo(y[0])))).forEach(([t, g]) => {
      const tp = B.tipo(t);
      filas.push({ tipo: 'grupo', combinar: true, valores: [`${tp?.nombre || 'SIN TIPO'} · ${num(tp?.vida_util_meses)} meses · ${num(tp?.pct_contable)} % anual`] });
      const rs = g.sort((x, y) => x.codigo.localeCompare(y.codigo)).map((a) => { const v = vals(a); filas.push({ valores: [a.codigo, a.descripcion, fmt.fechaDia(a.fecha_compra), [a.factura_serie, a.factura_numero].filter(Boolean).join('-'), a.proveedor_nombre || '', ...vacio(v)] }); return v; });
      const s = suma(rs); subt.push(s);
      filas.push({ tipo: 'subtotal', valores: [`Total ${(tp?.nombre || 'sin tipo').toLowerCase()} · ${g.length} activo(s)`, '', '', '', '', ...s] });
    });
    const tg = suma(subt.map((s) => s.map((x) => (x === '' ? 0 : x))));
    filas.push({ tipo: 'total', valores: [`TOTAL GENERAL DE LOS ACTIVOS FIJOS · ${xs.length} activo(s)`, '', '', '', '', ...tg] });
    filas.push({ tipo: 'nota', combinar: true, valores: [`Meses: depreciación aplicada en Procesos › Depreciación mensual. «Acum. al 31-12-${anio - 1}» incluye el saldo inicial de los activos migrados. Mensual: valor × % contable ÷ 12.`] });
    // Póliza del mes por tipo: gasto (debe) contra depreciación acumulada (haber), en el orden del archivo.
    const dep = aplicadaK(B, k);
    const cuotaDe = (a) => (dep ? mesDe(a, k) : cuota(a, k, acumulado(a, B.L, k - 1)).c);
    const nomCta = (c, txt) => C?.lista?.find((x) => x.codigo === c)?.nombre || txt;
    const pol = [];
    [...grupos.entries()].sort((x, y) => orden(B.tipo(x[0])).localeCompare(orden(B.tipo(y[0])))).forEach(([t, g]) => {
      const tp = B.tipo(t), m = r2(sum(g.map(cuotaDe))); if (!m) return;
      const cg = C ? C.de(tp, 'cuenta_gasto', 'AF_GASTO_DEPRECIACION') : tp?.cuenta_gasto, cd = C ? C.de(tp, 'cuenta_dep_acum', 'DEPRECIACION_ACUM') : tp?.cuenta_dep_acum;
      pol.push({ valores: [cg || 'Sin cuenta', nomCta(cg, `Gasto por depreciación ${tp?.nombre?.toLowerCase() || ''}`), m, ''] });
      pol.push({ valores: [cd || 'Sin cuenta', nomCta(cd, `Depreciación acumulada ${tp?.nombre?.toLowerCase() || ''}`), '', m], sangria: 2 });
    });
    const tp = r2(sum(pol.map((r) => num(r.valores[2]))));
    pol.push({ tipo: 'total', valores: [`Registro depreciaciones mes de ${MES[mes - 1]} ${anio}`, '', tp, tp] });
    if (!dep) pol.push({ tipo: 'nota', combinar: true, valores: [`La depreciación de ${nomK(k).toLowerCase()} todavía no se aplica: la póliza muestra la cuota calculada.`] });
    const pars = [`Empresa: ${empresaDe(ctx)}`, `Al ${fmt.fechaDia(finMes(k))}`, `${xs.length} activo(s)`];
    exportar({ titulo: `Reporte de activos y depreciaciones ${anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Depreciaciones', archivo: `activos_depreciaciones_${anio}_${String(mes).padStart(2, '0')}`, congelar: 2, parametros: pars,
      columnas: [col('Código', 'texto', 10), col('Activo', 'texto', 40), col('Fecha', 'texto', 11), col('Factura', 'texto', 14), col('Proveedor', 'texto', 28), col('Valor', 'monto', 13), col('Mensual', 'monto', 11), col(`Acum. al 31-12-${anio - 1}`, 'monto', 14),
        ...ks.map((x) => col(`${MES[deK(x).mes - 1].slice(0, 3)}-${String(anio).slice(2)}`, 'monto', 11)), col('Acumulada', 'monto', 14), col('Libros', 'monto', 14)], filas,
      hojas: [{ titulo: `Póliza de depreciación · ${nomK(k)}`, hoja: 'Poliza', parametros: [...pars.slice(0, 2), dep ? `Aplicada${dep.partida_id ? ' con partida' : ' sin partida'}` : 'Sin aplicar'],
        columnas: [col('Cuenta', 'texto', 14), col('Descripción', 'texto', 46), col('Debe', 'monto', 16), col('Haber', 'monto', 16)], filas: pol }] }, 'EXCEL', false);
    return true;
  }

  // ===================== Detalle de los valores =====================
  const dcol = (t, tipo) => window.DETALLE.col(t, tipo);
  // Un activo al mes k: su costo, cada mes depreciado (con su partida) y de ahí el valor en libros.
  //   prev: la cuota calculada del mes que todavía no se aplica (Depreciación mensual).
  const detActivo = (B, a, k, prev = null) => async () => {
    const { doc } = window.DETALLE;
    if (!B.conLineas) { // pantallas que no leen la depreciación
      const ls = await leerTodo(() => window.FIN.sb.from('af_depreciacion_lineas').select('id, contable, fiscal, depreciacion_id, af_depreciaciones!inner(anio, mes, estado)').eq('activo_id', a.id).eq('af_depreciaciones.estado', 'APLICADA').order('id'));
      B = { ...B, L: new Map([[a.id, ls.map((l) => ({ k: mk(l.af_depreciaciones.anio, l.af_depreciaciones.mes), c: num(l.contable), f: num(l.fiscal), dep: l.depreciacion_id }))]]) };
    }
    const s = situacion(a, B.L, k), ini = !a.saldo_inicial_fecha || kFecha(a.saldo_inicial_fecha) <= k, p = prev || { c: 0, f: 0 };
    const ms = (B.L.get(a.id) || []).filter((l) => l.k <= k).sort((x, y) => x.k - y.k);
    const c = r2(s.c + p.c), f = r2(s.f + p.f);
    return { titulo: `${a.codigo} · ${a.descripcion}`, sub: [nomTipo(B, a.tipo_id), nomUbi(B, a.ubicacion_id), nomRes(B, a.responsable_id), `Al cierre de ${nomK(k)}`].filter(Boolean).join(' · '), secciones: [
      { titulo: 'Valor en libros', columnas: [dcol('Concepto'), dcol('Contable Q', 'monto'), dcol('Fiscal Q', 'monto')], total: ['Valor en libros', r2(s.base - c), r2(s.baseF - f)],
        filas: [{ valores: [`Costo de compra · ${fmt.fechaDia(a.fecha_compra)}`, num(a.costo), num(a.costo)], det: a.compra_id ? doc.compra(a.compra_id) : a.partida_alta_id ? doc.partida(a.partida_alta_id) : null }, ...(num(a.gastos_adicionales) ? [{ valores: ['Gastos adicionales', num(a.gastos_adicionales), num(a.gastos_adicionales)] }] : []),
          ...(num(a.revaluacion) ? [{ valores: ['Revaluación', num(a.revaluacion), 0] }] : []), { valores: ['Depreciación acumulada', -c, -f] }] },
      { titulo: 'Depreciación acumulada', columnas: [dcol('Mes'), dcol('Contable Q', 'monto'), dcol('Fiscal Q', 'monto')], total: ['Depreciación acumulada', c, f],
        filas: [...(ini && (num(a.dep_inicial_contable) || num(a.dep_inicial_fiscal)) ? [{ valores: [`Saldo inicial${a.saldo_inicial_fecha ? ` al ${fmt.fechaDia(a.saldo_inicial_fecha)}` : ''}`, num(a.dep_inicial_contable), num(a.dep_inicial_fiscal)] }] : []),
          ...ms.map((l) => { const d = B.deps.find((x) => x.id === l.dep); return { valores: [nomK(l.k), l.c, l.f], det: d?.partida_id ? doc.partida(d.partida_id) : null }; }), ...(prev ? [{ valores: [`${nomK(k)} · por aplicar`, p.c, p.f] }] : [])] }] };
  };
  // Lista de activos al mes k; sin la depreciación leída, solo con su costo.
  const detActivos = (B, titulo, xs, k, sub = '') => (xs.length ? () => { const con = B.conLineas;
    return { titulo, sub, columnas: [dcol('Código'), dcol('Activo'), dcol('Tipo'), dcol('Costo Q', 'monto'), ...(con ? [dcol('Dep. acumulada Q', 'monto'), dcol('Valor en libros Q', 'monto')] : [])], total: true,
      filas: xs.map((a) => { const s = situacion(a, B.L, k); return { valores: [a.codigo, a.descripcion, nomTipo(B, a.tipo_id), s.base, ...(con ? [s.c, s.libros] : [])], det: detActivo(B, a, k) }; }) }; } : null);
  // Los mismos activos agrupados (ubicación, responsable, unidad): grupos = [[nombre, activos]].
  const detGrupos = (B, titulo, rotulo, grupos, k) => (grupos.length ? () => ({ titulo, columnas: [dcol(rotulo), dcol('Activos', 'numero'), dcol('Costo Q', 'monto'), dcol('Valor en libros Q', 'monto')],
    ...(() => { const fs = grupos.map(([n, xs]) => { const ss = xs.map((a) => situacion(a, B.L, k)); return { valores: [n, xs.length, r2(sum(ss.map((s) => s.base))), r2(sum(ss.map((s) => s.libros)))], det: detActivos(B, n, xs, k) }; }); return { filas: fs, total: [`Total (${fs.length})`, ...[1, 2, 3].map((i) => r2(sum(fs.map((x) => x.valores[i]))))] }; })() }) : null);

  window.AF = { detActivo, detActivos, detGrupos, MES, r2, num, sum, q, col, kpi, errorTxt, empresaDe, falta, marca, btn, botonesExp, opt, leerTodo, tabla, exportar, mk, deK, kFecha, nomK, finMes, baseC, baseF, inicioK, primerK, transcurridos,
    acumulado, cuota, situacion, base, aplicadas, aplicadaK, ultimaK, cerradoK, nomTipo, nomUbi, nomRes, nomCen, nomAct, actDe, listaAct, generarPartida, anularPartida, cuentas, datalistCuentas, etiquetas, codigo39, reporteDepreciacion, asignacion };

  // ===================== Catálogos en tabla editable =====================
  function lista(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: `bk-movimientos bm-solo cx-rep pf-cat af-cat ${op.clase || ''}`, grupo: op.grupo || 'Activos fijos · Catálogos' });
    const { sb } = ctx;
    let B = null, filas = [], buscar = '';
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!op.sinLoc && !ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros(`<label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar value="${esc(buscar)}" placeholder="Buscar…"></label>`,
        `${ctx.admin && op.nuevo ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo</button>' : ''}${op.extra || ''}${botonesExp}`);
      try {
        B = op.sinLoc && !ctx.sel.loc ? null : await base(ctx, { lineas: false });
        const r = op.sinLoc ? await sb.from(op.tabla).select('*').order(op.orden || 'codigo') : await sb.from(op.tabla).select('*').eq('localidad_id', ctx.sel.loc).order(op.orden || 'codigo');
        if (r.error) throw r.error; filas = r.data || [];
        if (op.preparar) await op.preparar(ctx, B, op);
      } catch (e) { return falta(ctx, e); }
      pintar();
    }
    const visibles = () => filas.filter((f) => !buscar || `${JSON.stringify(f)} ${op.campos.filter((c) => c.ref).map((c) => txt(c, f)).join(' ')}`.toLowerCase().includes(buscar.toLowerCase()));
    const opciones = (c, f) => (c.ref ? [['', c.vacio?.(f) || '—'], ...c.ref(B, f)] : c.opciones.map((o) => [o, o]));
    const txt = (c, f) => (c.calc ? c.calc(f, B) : c.tipo === 'check' ? (f[c.k] ? 'Sí' : 'No') : c.ref ? (c.ref(B, f).find(([v]) => String(v) === String(f[c.k]))?.[1] || c.vacio?.(f) || '') : f[c.k] ?? '');
    function pintar() {
      const ed = ctx.admin && !op.soloLectura, vs = visibles(), quita = ed && op.quitar !== false;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${op.ayuda}</p>${op.kpis ? `<div class="ec-kpis">${op.kpis(filas, B).map(([t, v, c, d]) => kpi(t, v, c, d)).join('')}</div>` : ''}
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla${op.compacta ? ' af-compacta' : ''}"><table><thead><tr>${op.campos.map((c) => `<th class="${c.tipo === 'numero' ? 'num' : ''}">${c.titulo}</th>`).join('')}${quita || op.fila ? '<th></th>' : ''}</tr></thead>
        <tbody>${vs.map((f) => `<tr data-id="${f.id}">${op.campos.map((c) => (c.calc || !ed || c.fijo ? `<td class="${c.tipo === 'numero' || c.calc && c.tipo === 'numero' ? 'num' : ''}">${esc(String(txt(c, f)))}</td>` : c.opciones || c.ref ? `<td><select data-c="${c.k}">${opciones(c, f).map(([v, t]) => `<option value="${esc(String(v))}" ${String(f[c.k] ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></td>`
          : c.tipo === 'check' ? `<td><input type="checkbox" data-c="${c.k}" ${f[c.k] ? 'checked' : ''}></td>` : `<td><input data-c="${c.k}" value="${esc(String(f[c.k] ?? ''))}" ${c.tipo === 'numero' ? 'type="number" step="any" class="num"' : ''} style="${c.ancho ? `min-width:${c.ancho}ch` : ''}"></td>`)).join('')}${quita || op.fila ? `<td class="af-acc">${op.fila ? op.fila(f, B) : ''}${quita ? '<button type="button" class="icono-boton rp-peligro" data-quitar title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${op.campos.length + 1}" class="tk-vacio">Sin registros.</td></tr>`}</tbody></table></div>
        ${op.pie ? `<p class="pr-guia">${op.pie}</p>` : ''}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const cfg = () => ({ titulo: op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: ctx.sel.loc ? [`Empresa: ${empresaDe(ctx)}`] : [], columnas: op.campos.map((c) => col(c.titulo, c.tipo === 'numero' ? 'numero' : 'texto', c.ancho || 16)), filas: visibles().map((f) => ({ valores: op.campos.map((c) => (c.tipo === 'numero' && !c.calc ? num(f[c.k]) : String(txt(c, f)))) })) });
    cont.addEventListener('input', (e) => { if (e.target.matches('[data-buscar]')) { buscar = e.target.value; pintar(); const i = cont.querySelector('[data-buscar]'); i.focus(); i.setSelectionRange(buscar.length, buscar.length); } });
    cont.addEventListener('change', async (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar();
      const tr = e.target.closest('tr[data-id]'); const k = e.target.dataset.c; if (!tr || !k) return;
      const c = op.campos.find((x) => x.k === k), fila = filas.find((f) => String(f.id) === tr.dataset.id);
      const v = c.tipo === 'check' ? e.target.checked : c.tipo === 'numero' ? num(e.target.value) : c.ref ? (Number(e.target.value) || null) : c.mayus === false ? e.target.value.trim() : e.target.value.trim().toUpperCase();
      let cambio = { [k]: v };
      if (op.validar) { const r = op.validar({ ...fila, ...cambio }, k, B); if (typeof r === 'string') { window.FIN.aviso(r); return pintar(); } if (r) cambio = { ...cambio, ...r }; }
      const { error } = await sb.from(op.tabla).update(cambio).eq('id', fila.id);
      if (error) { window.FIN.aviso(errorTxt(error)); return cargar(); }
      Object.assign(fila, cambio); if (op.kpis || Object.keys(cambio).length > 1) pintar();
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const pr = e.target.closest('[data-propia]');
      if (pr) { pr.disabled = true; try { await op.propia(ctx, pr.closest('tr[data-id]') ? filas.filter((f) => String(f.id) === pr.closest('tr').dataset.id) : visibles()); } catch (x) { window.FIN.aviso(errorTxt(x)); } finally { pr.disabled = false; } return; }
      if (e.target.closest('[data-accion="nuevo"]')) {
        const n = op.nuevo(filas, B); if (!n) return;
        const { error } = await sb.from(op.tabla).insert({ ...(op.sinLoc ? {} : { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc }), ...n }); if (error) return window.FIN.aviso(errorTxt(error)); return cargar();
      }
      if (e.target.closest('[data-quitar]')) { if (!confirm('¿Quitar el registro? No se puede deshacer.')) return; const { error } = await sb.from(op.tabla).delete().eq('id', Number(e.target.closest('tr').dataset.id)); if (error) return window.FIN.aviso(/foreign|referen/i.test(error.message) ? 'Está en uso: márcalo inactivo' : errorTxt(error)); cargar(); }
    });
    iniciar();
  }
  const sigCod = (f, pref) => `${pref}${String(Math.max(0, ...f.map((x) => Number(String(x.codigo).replace(/\D/g, '')) || 0)) + 1).padStart(3, '0')}`;
  const refCen = (B) => B.centros.filter((c) => c.vigente !== false).map((c) => [c.id, `${c.codigo} · ${c.nombre}`]);

  window.PANTALLAS['af-ubicaciones'] = (cont) => lista(cont, { titulo: 'Ubicaciones', icono: 'ti-map-pin', tabla: 'af_ubicaciones',
    ayuda: 'Lugares donde están los activos: sede, edificio y área, con el encargado del lugar. Se usan en el alta, los traslados y el reporte «Activos por ubicación» para la toma física.',
    kpis: (f, B) => [['Ubicaciones', f.length], ['Activas', f.filter((x) => x.activo).length, 'ec-fin'], ['Activos ubicados', B ? B.activos.filter((a) => a.ubicacion_id && a.estado !== 'DADO DE BAJA').length : 0, '', B && detActivos(B, 'Activos ubicados', B.activos.filter((a) => a.ubicacion_id && a.estado !== 'DADO DE BAJA'), kFecha(fmt.hoy()))],
      ['Sin ubicación', B ? B.activos.filter((a) => !a.ubicacion_id && a.estado !== 'DADO DE BAJA').length : 0, '', B && detActivos(B, 'Sin ubicación', B.activos.filter((a) => !a.ubicacion_id && a.estado !== 'DADO DE BAJA'), kFecha(fmt.hoy()))]],
    campos: [{ k: 'codigo', titulo: 'Código', ancho: 8 }, { k: 'nombre', titulo: 'Ubicación', ancho: 28 }, { k: 'sede', titulo: 'Sede', ancho: 18 }, { k: 'edificio', titulo: 'Edificio', ancho: 14 }, { k: 'area', titulo: 'Área', ancho: 16 }, { k: 'direccion', titulo: 'Dirección', ancho: 24 }, { k: 'encargado', titulo: 'Encargado', ancho: 22 },
      { k: 'n', titulo: 'Activos', tipo: 'numero', calc: (f, B) => B ? B.activos.filter((a) => a.ubicacion_id === f.id && a.estado !== 'DADO DE BAJA').length : 0 }, { k: 'activo', titulo: 'Activa', tipo: 'check' }],
    nuevo: (f) => ({ codigo: sigCod(f, 'U'), nombre: 'NUEVA UBICACIÓN', sede: 'OFICINAS CENTRALES' }) });

  // Empleado, puesto y departamento salen de Nóminas (script 608). Sin el script se muestran los campos de texto de antes.
  const activoO = (lst, id) => lst.filter((x) => x.activo !== false || x.id === id);
  const sinEnlace = (campo, id) => (f) => (f[campo] && !f[id] ? `${f[campo]} (escrito)` : '');
  const RESP_FIN = [{ k: 'centro_costo_id', titulo: 'Centro de costo', ref: refCen, ancho: 20 }, { k: 'telefono', titulo: 'Teléfono', ancho: 11 },
    { k: 'n', titulo: 'Activos', tipo: 'numero', calc: (f, B) => B ? B.activos.filter((a) => a.responsable_id === f.id && a.estado !== 'DADO DE BAJA').length : 0 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }];
  const RESP_TEXTO = [{ k: 'codigo', titulo: 'Código', ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 28 }, { k: 'dpi', titulo: 'DPI (CUI)', ancho: 15 }, { k: 'puesto', titulo: 'Puesto', ancho: 20 }, { k: 'departamento', titulo: 'Departamento', ancho: 18 }, ...RESP_FIN];
  const RESP_NOMINA = [{ k: 'codigo', titulo: 'Código', ancho: 7 }, { k: 'nombre', titulo: 'Nombre', ancho: 24 },
    { k: 'empleado_id', titulo: 'Empleado a cargo', ancho: 30, ref: (B, f) => (B.empleados || []).filter((e) => e.estado !== 'BAJA' || e.id === f?.empleado_id).map((e) => [e.id, `${nomEmp(e)}${e.estado === 'BAJA' ? ' (DE BAJA)' : ''}`]) },
    { k: 'puesto_id', titulo: 'Puesto', ancho: 24, vacio: sinEnlace('puesto', 'puesto_id'), ref: (B, f) => activoO(B.puestos || [], f?.puesto_id).map((p) => [p.id, p.nombre]) },
    { k: 'departamento_id', titulo: 'Departamento', ancho: 22, vacio: sinEnlace('departamento', 'departamento_id'), ref: (B, f) => activoO(B.deptos || [], f?.departamento_id).map((d) => [d.id, d.nombre]) }, ...RESP_FIN];
  window.PANTALLAS['af-responsables'] = (cont) => lista(cont, { titulo: 'Responsables', icono: 'ti-user-check', tabla: 'af_responsables', clase: 'af-resp', campos: RESP_TEXTO,
    ayuda: '',
    kpis: (f, B) => [['Responsables', f.length], ['Activos', f.filter((x) => x.activo).length, 'ec-fin'], ['Activos asignados', B ? B.activos.filter((a) => a.responsable_id && a.estado !== 'DADO DE BAJA').length : 0, '', B && detActivos(B, 'Activos asignados', B.activos.filter((a) => a.responsable_id && a.estado !== 'DADO DE BAJA'), kFecha(fmt.hoy()))],
      ['Sin responsable', B ? B.activos.filter((a) => !a.responsable_id && a.estado !== 'DADO DE BAJA').length : 0, '', B && detActivos(B, 'Sin responsable', B.activos.filter((a) => !a.responsable_id && a.estado !== 'DADO DE BAJA'), kFecha(fmt.hoy()))]],
    async preparar(ctx, B, op) {
      const { sb } = ctx, loc = ctx.sel.loc;
      const [prueba, em, pu, de] = await Promise.all([sb.from('af_responsables').select('empleado_id').limit(1), leerTodo(() => sb.from('nom_empleados').select(CAMPOS_EMP).eq('localidad_id', loc).order('nombres').order('id')).catch(() => []),
        sb.from('nom_puestos').select('id, nombre, departamento_id, activo').eq('localidad_id', loc).order('nombre'), sb.from('nom_departamentos').select('id, nombre, activo').eq('localidad_id', loc).order('nombre')]);
      Object.assign(B, { empleados: em, puestos: pu.data || [], deptos: de.data || [] });
      op.campos = prueba.error ? RESP_TEXTO : RESP_NOMINA;
      const faltan = [[B.empleados, 'nom-empleados', 'empleados'], [B.puestos, 'nom-puestos', 'puestos'], [B.deptos, 'nom-departamentos', 'unidades organizacionales']].filter(([l]) => !l.length).map(([, id, t]) => `<a href="#/nominas/${id}">${t}</a>`);
      op.ayuda = prueba.error ? 'Falta ejecutar en Supabase el script 608 para elegir el empleado, el puesto y el departamento de las listas de Nóminas.'
        : `<span>Personas que custodian los activos. Al elegir el empleado se traen su puesto, departamento, DPI y teléfono de Nóminas. «Imprimir asignación» detalla los activos de cada responsable para su firma.${faltan.length ? ` <b>Esta empresa todavía no tiene ${faltan.join(', ')}</b>: agrégalos para que aparezcan en las listas.` : ''}</span>`;
    },
    extra: '<button type="button" class="boton secundario-sm" data-propia title="Una hoja por responsable con todos sus activos"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir asignación</button>',
    fila: () => '<button type="button" class="icono-boton" data-propia title="Imprimir los activos asignados" aria-label="Imprimir los activos asignados"><i class="ti ti-printer" aria-hidden="true"></i></button>',
    async propia(ctx, rs) {
      const B = await base(ctx);
      const grupos = rs.map((r) => ({ r, xs: B.activos.filter((a) => a.responsable_id === r.id && a.estado !== 'DADO DE BAJA') })).filter((g) => g.xs.length);
      if (!grupos.length) return window.FIN.aviso(rs.length === 1 ? `${rs[0].nombre} no tiene activos asignados` : 'No hay responsables con activos asignados');
      return asignacion(ctx, B, grupos);
    },
    validar(f, k, B) {
      if (k === 'dpi') return f.dpi && !/^\d{13}$/.test(f.dpi.replace(/\s/g, '')) ? 'El DPI (CUI) tiene 13 dígitos' : f.dpi ? { dpi: f.dpi.replace(/\s/g, '') } : null;
      const pu = (id) => (B.puestos || []).find((x) => x.id === id), de = (id) => (B.deptos || []).find((x) => x.id === id);
      const depto = (id) => (de(id) ? { departamento_id: id, departamento: de(id).nombre } : {});
      if (k === 'departamento_id') return { departamento: de(f.departamento_id)?.nombre || null };
      if (k === 'puesto_id') { const p = pu(f.puesto_id); return { puesto: p?.nombre || null, ...depto(p?.departamento_id) }; }
      if (k !== 'empleado_id') return null;
      const e = B.empleados.find((x) => x.id === f.empleado_id);
      if (!e) return { dpi: null };
      // Todo lo del empleado anterior se reemplaza por lo del nuevo.
      const p = pu(e.puesto_id), propio = !f.nombre || f.nombre === 'NUEVO RESPONSABLE' || B.empleados.some((x) => nomEmp(x) === f.nombre);
      return { dpi: String(e.dpi || '').replace(/\s/g, '') || null, ...(propio ? { nombre: nomEmp(e) } : {}), telefono: e.telefono || null,
        puesto_id: p?.id || null, puesto: p?.nombre || null, departamento_id: null, departamento: null, ...depto(e.departamento_id || p?.departamento_id) };
    },
    nuevo: (f) => ({ codigo: sigCod(f, 'R'), nombre: 'NUEVO RESPONSABLE' }) });

  window.PANTALLAS['af-porcentajes'] = (cont) => lista(cont, { titulo: 'Porcentajes de depreciación', icono: 'ti-percentage', tabla: 'af_porcentajes_isr', sinLoc: true, orden: 'orden', grupo: 'Activos fijos · Mantenimientos', quitar: false, compacta: true,
    ayuda: 'Porcentajes anuales máximos de depreciación deducible para el ISR (Decreto 10-2012, art. 28), comunes a todas las empresas. Cada tipo de activo toma su tope de aquí; solo cámbialos si cambia la ley.',
    kpis: (f) => [['Categorías', f.length], ['Mayor %', `${Math.max(0, ...f.map((x) => num(x.porcentaje)))} %`], ['Menor %', `${Math.min(...f.filter((x) => num(x.porcentaje) > 0).map((x) => num(x.porcentaje)))} %`]],
    campos: [{ k: 'codigo', titulo: 'Código', ancho: 12, fijo: true }, { k: 'descripcion', titulo: 'Bienes', ancho: 60, mayus: false }, { k: 'porcentaje', titulo: '% anual', tipo: 'numero' },
      { k: 'vida', titulo: 'Vida mínima', calc: (f) => (num(f.porcentaje) > 0 ? `${r2(100 / num(f.porcentaje))} años` : 'No se deprecia') }, { k: 'base_legal', titulo: 'Base legal', ancho: 28, mayus: false }, { k: 'activo', titulo: 'Vigente', tipo: 'check' }],
    validar: (f) => (num(f.porcentaje) < 0 || num(f.porcentaje) > 100 ? 'El porcentaje va de 0 a 100' : null),
    pie: 'La depreciación fiscal siempre se calcula en línea recta (art. 28). Un % contable mayor no es deducible: el exceso aparece en el reporte de Depreciación acumulada.' });

  window.PANTALLAS['af-vidas-utiles'] = (cont) => lista(cont, { titulo: 'Vidas útiles', icono: 'ti-hourglass', tabla: 'af_tipos', grupo: 'Activos fijos · Mantenimientos', quitar: false, compacta: true,
    ayuda: 'Vida útil, valor residual y porcentajes de cada tipo de activo. Se proponen en cada alta; cada activo guarda los suyos, así que un cambio aquí no altera los activos ya registrados.',
    kpis: (f) => [['Tipos', f.length], ['Deprecian', f.filter((t) => t.deprecia).length, 'ec-fin'], ['Contable ≠ fiscal', f.filter((t) => t.deprecia && num(t.pct_contable) !== num(t.pct_fiscal)).length]],
    campos: [{ k: 'codigo', titulo: 'Código', fijo: true }, { k: 'nombre', titulo: 'Tipo', fijo: true },
      { k: 'legal', titulo: '% máx. ISR', tipo: 'numero', calc: (f, B) => num(B?.porcentajes.find((p) => p.id === f.porcentaje_isr_id)?.porcentaje) },
      { k: 'pct_fiscal', titulo: '% fiscal', tipo: 'numero' }, { k: 'pct_contable', titulo: '% contable', tipo: 'numero' }, { k: 'vida_util_meses', titulo: 'Vida (meses)', tipo: 'numero' },
      { k: 'anios', titulo: 'Años', calc: (f) => r2(num(f.vida_util_meses) / 12) }, { k: 'valor_residual_pct', titulo: 'Residual %', tipo: 'numero' },
      { k: 'metodo_codigo', titulo: 'Método', ref: (B) => B.metodos.filter((m) => m.activo).map((m) => [m.codigo, m.nombre]) }, { k: 'deprecia', titulo: 'Deprecia', tipo: 'check' }],
    validar: (f, k, B) => {
      const legal = num(B?.porcentajes.find((p) => p.id === f.porcentaje_isr_id)?.porcentaje);
      if (k === 'pct_fiscal' && legal && num(f.pct_fiscal) > legal) return `El % fiscal no puede pasar del ${legal} % del art. 28`;
      if (k === 'pct_contable' && num(f.pct_contable) > 0) return { vida_util_meses: Math.max(1, Math.round(1200 / num(f.pct_contable))) };
      if (k === 'vida_util_meses') return num(f.vida_util_meses) < 1 ? 'La vida útil es de al menos 1 mes' : { pct_contable: r2(1200 / num(f.vida_util_meses)) };
      return null;
    },
    pie: 'Al cambiar el % contable se recalcula la vida útil (100 ÷ % × 12) y al revés.' });

  // ===================== Métodos de depreciación =====================
  window.PANTALLAS['af-metodos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Métodos de depreciación', icono: 'ti-math-function', clase: 'bk-movimientos bm-solo cx-rep af-met', grupo: 'Activos fijos · Catálogos' });
    let ms = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; cargar(); }
    async function cargar() {
      ctx.filtros('', botonesExp);
      const r = await ctx.sb.from('af_metodos').select('*').order('id'); if (r.error) return falta(ctx, r.error); ms = r.data || [];
      // Ejemplo: Q 100,000 a 5 años sin residual, primeros 12 meses y total de cada año.
      const ej = (m) => { const a = { id: 0, deprecia: true, estado: 'EN USO', fecha_inicio_uso: '2026-01-01', inicio: 'MISMO_MES', costo: 100000, gastos_adicionales: 0, revaluacion: 0, valor_residual: 0, vida_util_meses: 60, metodo_codigo: m.codigo, pct_fiscal: 20 };
        const L = new Map([[0, []]]); const anios = [0, 0, 0, 0, 0];
        for (let k = mk(2026, 1); k < mk(2031, 1); k++) { const c = cuota(a, k, acumulado(a, L, k - 1)).c; L.get(0).push({ k, c, f: 0 }); anios[Math.floor((k - mk(2026, 1)) / 12)] += c; }
        return anios.map(r2); };
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> La depreciación <b>fiscal</b> siempre es en línea recta con el % de cada tipo (art. 28 de la Ley del ISR); otro método requiere autorización de la SAT. Para la depreciación <b>contable</b> (NIC 16) cada tipo o activo puede usar cualquiera de estos métodos.</p>
        <div class="af-metodos">${ms.map((m) => { const e = ej(m); return `<article class="af-metodo ${m.activo ? '' : 'af-inactivo'}"><header><i class="ti ${m.codigo === 'LINEA_RECTA' ? 'ti-trending-down' : m.codigo === 'SALDOS_DECRECIENTES' ? 'ti-chart-arrows' : 'ti-sum'}" aria-hidden="true"></i><div><b>${esc(m.nombre)}</b>${m.fiscal_aceptado ? '<span class="pc-marca aprobada">Aceptado por la SAT</span>' : '<span class="pc-marca">Solo contable</span>'}</div>
          ${ctx.admin ? `<label class="pc-check"><input type="checkbox" data-met="${m.id}" ${m.activo ? 'checked' : ''}> Disponible</label>` : ''}</header><p>${esc(m.descripcion || '')}</p><p class="af-formula"><i class="ti ti-math" aria-hidden="true"></i> ${esc(m.formula || '')}</p>
          <table class="af-mini"><thead><tr><th>Ejemplo: Q 100,000 a 5 años</th>${e.map((_, i) => `<th class="num">Año ${i + 1}</th>`).join('')}</tr></thead><tbody><tr><td>Depreciación del año</td>${e.map((v) => `<td class="num">${fmt.monto(v)}</td>`).join('')}</tr></tbody></table></article>`; }).join('')}</div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', async (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return; const m = e.target.closest('[data-met]'); if (!m) return; const { error } = await ctx.sb.from('af_metodos').update({ activo: m.checked }).eq('id', Number(m.dataset.met)); if (error) window.FIN.aviso(errorTxt(error)); cargar(); });
    cont.addEventListener('click', (e) => { const x = e.target.closest('[data-exp]'); if (x) exportar({ titulo: 'Métodos de depreciación', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Metodos', archivo: 'metodos_depreciacion', parametros: [], columnas: [col('Método', 'texto', 26), col('Descripción', 'texto', 60), col('Fórmula', 'texto', 50), col('Fiscal', 'texto', 10), col('Disponible', 'texto', 10)], filas: ms.map((m) => ({ valores: [m.nombre, m.descripcion || '', m.formula || '', m.fiscal_aceptado ? 'Sí' : 'No', m.activo ? 'Sí' : 'No'] })) }, x.dataset.exp, false); });
    iniciar();
  };

  // ===================== Tipos de activo (lista + ficha) =====================
  window.PANTALLAS['af-tipos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Tipos de activo', icono: 'ti-category', clase: 'bk-movimientos bm-solo cx-rep af-pant', grupo: 'Activos fijos · Catálogos' });
    const { sb } = ctx;
    let B = null, C = null, actual = null, nuevo = false;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-category'); return; }
      ctx.filtros('', `${ctx.admin ? btn('nuevo', 'ti-plus', 'Nuevo tipo', '', 'primario-sm') : ''}${botonesExp}`);
      try { [B, C] = await Promise.all([base(ctx, { lineas: false }), cuentas(ctx)]); } catch (e) { return falta(ctx, e); }
      actual = B.tipos.find((t) => t.id === id) || (nuevo ? null : B.tipos[0]) || null; pintar();
    }
    function pintar() {
      const t = nuevo ? null : actual, dis = ctx.admin ? '' : 'disabled';
      const v = t || { deprecia: true, metodo_codigo: 'LINEA_RECTA', inicio: 'MES_SIGUIENTE', vida_util_meses: 60, pct_fiscal: 20, pct_contable: 20, valor_residual_pct: 0 };
      const legal = num(B.porcentajes.find((p) => p.id === v.porcentaje_isr_id)?.porcentaje);
      const inp = (k, l, extra = '', c = '') => `<label class="campo ${c}"><span>${l}</span><input name="${k}" value="${esc(String(v[k] ?? ''))}" ${extra} ${dis}></label>`;
      const cta = (k, l, clave) => `<label class="campo"><span>${l}</span><input name="${k}" list="af-ctas" value="${esc(v[k] || '')}" placeholder="${esc(C.K.cuenta(clave) ? `Integración: ${C.K.cuenta(clave)}` : 'Código de cuenta')}" ${dis}><small class="af-cta">${esc(C.lista.find((c) => c.codigo === (v[k] || C.K.cuenta(clave)))?.nombre || '')}</small></label>`;
      const n = (id) => B.activos.filter((a) => a.tipo_id === id && a.estado !== 'DADO DE BAJA').length;
      ctx.pDet.innerHTML = `<div class="af-dos"><aside class="af-lista"><div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th>Código</th><th>Tipo</th><th class="num">% ISR</th><th class="num">Activos</th></tr></thead><tbody>
        ${B.tipos.map((x) => `<tr data-tipo="${x.id}" class="${x === t ? 'af-sel' : ''} ${x.activo ? '' : 'tk-tenue'}"><td class="fuerte">${esc(x.codigo)}</td><td>${esc(x.nombre)}</td><td class="num">${x.deprecia ? `${num(x.pct_fiscal).toFixed(2)} %` : '<span class="pc-marca">No deprecia</span>'}</td><td class="num">${n(x.id)}</td></tr>`).join('') || '<tr><td colspan="4" class="tk-vacio">Sin tipos.</td></tr>'}</tbody></table></div></aside>
        <section class="af-ficha">${t || nuevo ? `<form class="af-form" novalidate><div class="cl-banda">${t ? `${esc(t.codigo)} · ${esc(t.nombre)}` : 'Nuevo tipo de activo'}</div>
          <div class="sat-g">${inp('codigo', 'Código *')}${inp('nombre', 'Nombre *', '', 'sat-ancho')}
            <label class="campo"><span>Categoría legal (art. 28)</span><select name="porcentaje_isr_id" ${dis}>${opt(B.porcentajes.filter((p) => p.activo), v.porcentaje_isr_id, 'id', (p) => `${num(p.porcentaje)} % · ${p.descripcion.slice(0, 60)}`)}</select></label>
            <label class="campo"><span>% máximo ISR</span><input readonly value="${legal ? `${legal} %` : '—'}"></label>${inp('pct_fiscal', '% fiscal anual', 'type="number" step="0.01" min="0"')}${inp('pct_contable', '% contable anual', 'type="number" step="0.01" min="0"')}${inp('vida_util_meses', 'Vida útil contable (meses)', 'type="number" min="1"')}
            ${inp('valor_residual_pct', 'Valor residual contable %', 'type="number" step="0.01" min="0" max="99"')}
            <label class="campo"><span>Método contable</span><select name="metodo_codigo" ${dis}>${opt(B.metodos.filter((m) => m.activo || m.codigo === v.metodo_codigo), v.metodo_codigo, 'codigo', (m) => m.nombre, null)}</select></label>
            <label class="campo"><span>Inicio de la depreciación</span><select name="inicio" ${dis}>${opt([{ v: 'MES_SIGUIENTE', t: 'Mes siguiente al inicio de uso' }, { v: 'MISMO_MES', t: 'Mismo mes del inicio de uso' }], v.inicio, 'v', (x) => x.t, null)}</select></label>
            ${inp('prefijo', 'Prefijo del código')}<label class="pc-check"><input type="checkbox" name="deprecia" ${v.deprecia ? 'checked' : ''} ${dis}> Se deprecia</label><label class="pc-check"><input type="checkbox" name="activo" ${v.activo !== false ? 'checked' : ''} ${dis}> Tipo activo</label></div>
          <div class="cl-banda af-sub">Cuentas contables</div>
          <div class="sat-g af-g2">${cta('cuenta_activo', 'Costo del activo', 'ACTIVOS_FIJOS')}${cta('cuenta_dep_acum', 'Depreciación acumulada', 'DEPRECIACION_ACUM')}${cta('cuenta_gasto', 'Gasto por depreciación', 'AF_GASTO_DEPRECIACION')}${cta('cuenta_superavit', 'Superávit por revaluación', 'AF_SUPERAVIT')}</div>
          <p class="af-nota"><i class="ti ti-scale" aria-hidden="true"></i> La depreciación fiscal no puede pasar del % del art. 28. Si el % contable es mayor, el sistema lleva las dos y el exceso aparece como gasto <b>no deducible</b> en el reporte de depreciación. Las cuentas vacías toman las de Contabilidad › Cuentas de integración.</p>
          ${ctx.admin ? `<p class="acciones-form">${btn('guardar', 'ti-device-floppy', t ? 'Guardar cambios' : 'Crear tipo', '', 'primario-sm')}${t ? btn('eliminar', 'ti-trash', 'Eliminar', '', 'secundario-sm rp-peligro') : ''}</p>` : ''}</form>${datalistCuentas('af-ctas', C.lista)}`
          : ctx.vacio('Elige un tipo o crea uno nuevo.', 'ti-category')}</section></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    async function guardar() {
      const f = cont.querySelector('form.af-form'), d = Object.fromEntries(new FormData(f).entries());
      const legal = num(B.porcentajes.find((p) => String(p.id) === d.porcentaje_isr_id)?.porcentaje);
      const reg = { codigo: d.codigo.trim().toUpperCase(), nombre: d.nombre.trim().toUpperCase(), porcentaje_isr_id: Number(d.porcentaje_isr_id) || null, pct_fiscal: num(d.pct_fiscal), pct_contable: num(d.pct_contable), vida_util_meses: Math.round(num(d.vida_util_meses)),
        valor_residual_pct: num(d.valor_residual_pct), metodo_codigo: d.metodo_codigo, inicio: d.inicio, prefijo: d.prefijo.trim().toUpperCase() || null, deprecia: !!d.deprecia, activo: !!d.activo,
        cuenta_activo: d.cuenta_activo.trim() || null, cuenta_dep_acum: d.cuenta_dep_acum.trim() || null, cuenta_gasto: d.cuenta_gasto.trim() || null, cuenta_superavit: d.cuenta_superavit.trim() || null };
      if (!reg.codigo || !reg.nombre) return window.FIN.aviso('Escribe el código y el nombre');
      if (reg.deprecia && legal && reg.pct_fiscal > legal) return window.FIN.aviso(`El % fiscal no puede pasar del ${legal} % del art. 28`);
      if (reg.vida_util_meses < 1) return window.FIN.aviso('La vida útil es de al menos 1 mes');
      const malas = ['cuenta_activo', 'cuenta_dep_acum', 'cuenta_gasto', 'cuenta_superavit'].filter((k) => reg[k] && C.lista.length && !C.lista.some((c) => c.codigo === reg[k]));
      if (malas.length) return window.FIN.aviso(`No existe la cuenta ${reg[malas[0]]} en el catálogo de la empresa`);
      if (!actual || nuevo) {
        const { data, error } = await sb.from('af_tipos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, ...reg }).select().single();
        if (error) return window.FIN.aviso(errorTxt(error)); nuevo = false; window.FIN.aviso('Tipo creado'); return cargar(data.id);
      }
      const { error } = await sb.from('af_tipos').update(reg).eq('id', actual.id); if (error) return window.FIN.aviso(errorTxt(error));
      window.FIN.aviso('Tipo guardado'); cargar();
    }
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { actual = null; return cargar(null); }
      const f = e.target.closest('form.af-form'); if (!f) return;
      if (e.target.name === 'porcentaje_isr_id') { const p = num(B.porcentajes.find((x) => String(x.id) === e.target.value)?.porcentaje); f.pct_fiscal.value = p; f.pct_contable.value = p; f.vida_util_meses.value = p ? Math.round(1200 / p) : 1; f.deprecia.checked = p > 0; }
      if (e.target.name === 'pct_contable' && num(e.target.value) > 0) f.vida_util_meses.value = Math.round(1200 / num(e.target.value));
      if (e.target.name === 'vida_util_meses' && num(e.target.value) > 0) f.pct_contable.value = r2(1200 / num(e.target.value));
    });
    cont.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr[data-tipo]'); if (tr) { nuevo = false; actual = B.tipos.find((t) => t.id === Number(tr.dataset.tipo)); return pintar(); }
      const x = e.target.closest('[data-exp]');
      if (x) return exportar({ titulo: 'Tipos de activo', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Tipos', archivo: 'tipos_activo', parametros: [`Empresa: ${empresaDe(ctx)}`], columnas: [col('Código', 'texto', 8), col('Tipo', 'texto', 30), col('% fiscal', 'numero', 9), col('% contable', 'numero', 10), col('Vida (meses)', 'numero', 10), col('Residual %', 'numero', 9), col('Método', 'texto', 18), col('Cta. activo', 'texto', 13), col('Cta. dep. acum.', 'texto', 13), col('Cta. gasto', 'texto', 13), col('Activos', 'numero', 8)],
        filas: B.tipos.map((t) => ({ valores: [t.codigo, t.nombre, num(t.pct_fiscal), num(t.pct_contable), num(t.vida_util_meses), num(t.valor_residual_pct), B.metodos.find((m) => m.codigo === t.metodo_codigo)?.nombre || '', t.cuenta_activo || '', t.cuenta_dep_acum || '', t.cuenta_gasto || '', B.activos.filter((a) => a.tipo_id === t.id && a.estado !== 'DADO DE BAJA').length] })) }, x.dataset.exp, false);
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'nuevo') { nuevo = true; actual = null; return pintar(); }
      if (a === 'guardar') return guardar();
      if (a === 'eliminar' && actual) {
        if (B.activos.some((x2) => x2.tipo_id === actual.id)) return window.FIN.aviso('El tipo tiene activos: márcalo inactivo');
        if (!confirm(`¿Eliminar el tipo ${actual.nombre}? No se puede deshacer.`)) return;
        const { error } = await sb.from('af_tipos').delete().eq('id', actual.id); if (error) return window.FIN.aviso(errorTxt(error)); actual = null; cargar(null);
      }
    });
    iniciar();
  };

  // ===================== Altas de activos =====================
  window.PANTALLAS['af-altas'] = function (cont, m, extra) {
    const ctx = montar(cont, { titulo: 'Altas de activos', icono: 'ti-circle-plus', clase: 'bk-movimientos bm-solo cx-rep af-pant', grupo: 'Activos fijos · Registros' });
    const { sb } = ctx;
    let B = null, C = null, actual = null, nuevo = false, buscar = '', estado = 'VIGENTES', compras = [], H = null, repMes = '', tipoF = null;
    // Enlaces: .../af-altas/<activo> abre la ficha; .../af-altas/compra-<id> da de alta los activos de esa compra.
    let origen = null;
    async function iniciar() {
      const idCompra = Number((/^compra-(\d+)$/.exec(extra || '') || [])[1]) || null, idActivo = Number(extra) || null;
      let cp = null;
      if (idCompra || idActivo) {
        const r = await sb.from(idCompra ? 'compras' : 'af_activos').select('*').eq('id', idCompra || idActivo).maybeSingle();
        if (r.data) { ctx.sel.org = r.data.organizacion_id; ctx.sel.loc = r.data.localidad_id; if (idCompra) cp = r.data; }
      }
      if (!(await ctx.cargarBase())) return;
      await cargar(idActivo);
      if (idCompra && !cp) return window.FIN.aviso('No se encontró la compra.');
      if (cp && B) await prepararCompra(cp);
    }
    // Lo comprado, una unidad por activo (una línea de 3 laptops son 3 activos), con su parte del costo sin IVA y del IVA.
    async function prepararCompra(cp) {
      if (cp.estado === 'ANULADA') return window.FIN.aviso('La compra está anulada.');
      const [it, ar] = await Promise.all([sb.from('compra_items').select('descripcion, cantidad, costo_total').eq('compra_id', cp.id).order('linea'), sb.from('compra_articulos').select('producto_id, serie, cantidad, costo_unitario, descuento, costo_extra').eq('compra_id', cp.id).order('linea')]);
      const ids = [...new Set((ar.data || []).map((x) => x.producto_id).filter(Boolean))], pr = ids.length ? (await sb.from('productos').select('id, nombre').in('id', ids)).data || [] : [];
      const det = (ar.data || []).length ? ar.data.map((x) => ({ d: pr.find((p) => p.id === x.producto_id)?.nombre, s: x.serie, n: num(x.cantidad), t: num(x.cantidad) * num(x.costo_unitario) - num(x.descuento) + num(x.costo_extra) })) : (it.data || []).map((x) => ({ d: x.descripcion, n: num(x.cantidad), t: num(x.costo_total) }));
      const us = det.flatMap((x) => { const n = Number.isInteger(x.n) && x.n > 1 && x.n <= 100 ? x.n : 1; return Array.from({ length: n }, () => ({ d: /^(COMPRAS? VARIAS?|VARIOS)$/i.test(String(x.d || '').trim()) ? '' : x.d || '', s: n === 1 ? x.s : '', t: x.t / n })); });
      const { costo, iva } = montoCompra(cp);
      origen = { cp, costo, iva, unidades: us.length ? us : [{ d: '', t: 1 }] };
      if (!compras.length) await cargarCompras();
      if (!compras.some((x) => x.id === cp.id)) compras.unshift(cp);
      return siguienteDeCompra(true);
    }
    // Costo sin IVA e IVA en moneda base. Sin IVA ni base (compras migradas) se estima el 12 % incluido.
    function montoCompra(cp) {
      const tc = num(cp.tipo_cambio) || 1, tot = num(cp.valor_total), sinDato = !num(cp.iva) && !num(cp.base), iva = sinDato ? r2(tot - tot / 1.12) : num(cp.iva);
      return { costo: r2((tot - iva) * tc), iva: r2(iva * tc) };
    }
    const deCompra = () => B.activos.filter((a) => a.compra_id === origen.cp.id);
    // Abre la ficha del siguiente activo de la compra con lo que falta por registrar.
    function siguienteDeCompra(primera) {
      const ya = deCompra(), n = ya.length, us = origen.unidades, faltaC = r2(origen.costo - sum(ya.map((a) => num(a.costo)))), faltaI = r2(origen.iva - sum(ya.map((a) => num(a.iva))));
      if (primera && faltaC < 0.01) { origen = null; window.FIN.aviso('El costo de la compra ya está registrado en sus activos'); return ya[0] ? cargar(ya[0].id) : undefined; }
      if (faltaC < 0.01 || (!primera && n >= us.length)) return false; // la compra ya quedó completa
      const u = us[Math.min(n, us.length - 1)], tot = sum(us.map((x) => x.t)), ultima = n >= us.length - 1 || !(tot > 0), parte = u.t / (tot || 1);
      nuevo = true; actual = null; pintar();
      const f = cont.querySelector('form.af-form'), cp = origen.cp;
      ponerCompra(f, cp, { costo: ultima ? faltaC : Math.min(faltaC, r2(origen.costo * parte)), iva: ultima ? Math.max(0, faltaI) : Math.min(Math.max(0, faltaI), r2(origen.iva * parte)) });
      f.compra.value = String(cp.id); f.descripcion.value = String(u.d || (us.length === 1 ? cp.descripcion : '') || '').toUpperCase(); f.serie.value = String(u.s || '').toUpperCase();
      const t = f.descripcion.value && window.AF_LECTOR?.tipoDe(f.descripcion.value, B.tipos.filter((x) => x.activo), true); if (t) f.tipo_id.value = t.id;
      const us1 = B.ubicaciones.filter((x) => x.activo), rs1 = B.responsables.filter((x) => x.activo); if (us1.length === 1) f.ubicacion_id.value = us1[0].id; if (rs1.length === 1) f.responsable_id.value = rs1[0].id;
      tipoCambio(f); f.descripcion.focus();
      if (!us1.length || !rs1.length) window.FIN.aviso('Primero registra las ubicaciones y los responsables en Catálogos');
      return true;
    }
    function ponerCompra(f, cp, x) {
      f.fecha_compra.value = cp.fecha_documento; f.fecha_inicio_uso.value = cp.fecha_documento; f.proveedor_nit.value = cp.nit || ''; f.proveedor_nombre.value = cp.proveedor_nombre || ''; f.factura_serie.value = cp.serie || ''; f.factura_numero.value = cp.documento || '';
      f.iva.value = x.iva; f.costo.value = x.costo; f.querySelector('[data-base]').value = fmt.monto(num(x.costo) + num(f.gastos_adicionales.value));
    }
    const bandaCompra = () => { if (!origen) return ''; const n = deCompra().length, t = Math.max(origen.unidades.length, n), cp = origen.cp;
      return `<p class="tk-aviso af-origen"><i class="ti ti-shopping-cart" aria-hidden="true"></i> <span>Compra <b>${esc(String(cp.numero ?? ''))}</b> · ${esc(cp.proveedor_nombre || '')} · ${esc([cp.serie, cp.documento].filter(Boolean).join('-'))} · costo sin IVA ${q(origen.costo)} · <b>${n} de ${t}</b> activo(s) dados de alta</span><a class="boton secundario-sm" href="#/compras/facturas-compra/${cp.id}"><i class="ti ti-arrow-left" aria-hidden="true"></i> Volver a la compra</a></p>`; };
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-circle-plus'); return; }
      ctx.filtros(`<label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar value="${esc(buscar)}" placeholder="Código, descripción, serie, placa…"></label>
        <label class="campo"><span>Mostrar</span><select name="estado">${opt([{ v: 'VIGENTES', t: 'VIGENTES' }, { v: 'BAJA', t: 'DADOS DE BAJA' }, { v: 'TODOS', t: 'TODOS' }], estado, 'v', (x) => x.t, null)}</select></label>
        <label class="campo af-repmes"><span>Reporte al mes</span><input type="month" name="rep_mes" value="${repMes}"></label>`,
        `${btn('rep-dep', 'ti-file-spreadsheet', 'Reporte', 'title="Reporte de depreciaciones: Excel con los activos por tipo, la depreciación de cada mes del año, la acumulada, el valor en libros y la póliza del mes"')}${btn('etiquetas', 'ti-barcode', 'Etiquetas')}${ctx.admin ? btn('importar', 'ti-file-import', 'Cargar Excel o PDF', 'title="Lee el inventario de activos de un Excel, PDF o foto para darlos de alta"') : ''}${btn('nuevo', 'ti-plus', 'Nuevo activo', '', 'primario-sm')}`);
      try { [B, C] = await Promise.all([base(ctx), cuentas(ctx)]); } catch (e) { return falta(ctx, e); }
      if (!repMes) { const u = ultimaK(B); repMes = finMes(u >= 0 ? u : hoyK() - 1).slice(0, 7); const i = cont.querySelector('[name="rep_mes"]'); if (i) i.value = repMes; }
      actual = B.activos.find((a) => a.id === id) || null; H = actual ? await historial(actual.id) : null; pintar();
    }
    async function historial(id) {
      const [t, r, b] = await Promise.all([sb.from('af_traslados').select('*').eq('activo_id', id).order('fecha', { ascending: false }), sb.from('af_revaluaciones').select('*').eq('activo_id', id).order('fecha', { ascending: false }), sb.from('af_bajas').select('*').eq('activo_id', id).order('fecha', { ascending: false })]);
      return { tr: t.data || [], rv: r.data || [], bj: b.data || [] };
    }
    const visibles = () => B.activos.filter((a) => (estado === 'TODOS' || (estado === 'BAJA' ? a.estado === 'DADO DE BAJA' : a.estado !== 'DADO DE BAJA'))
      && (!buscar || [a.codigo, a.codigo_barras, a.descripcion, a.serie, a.placa, a.marca, a.modelo].some((x) => String(x || '').toLowerCase().includes(buscar.toLowerCase()))));
    const hoyK = () => kFecha(fmt.hoy());
    // Vista del código de barras de la etiqueta: el código de barras propio si lo tiene; si no, el código del activo.
    const vistaBarras = (cb, cod) => { const t = String(cb || '').trim().toUpperCase() || cod; return t ? `${codigo39(t, 34)}<small><b>${esc(t)}</b> · ${String(cb || '').trim() ? 'código de barras propio' : 'código del activo · etiqueta'}</small>` : '<small>El código de barras se asigna al dar de alta el activo (es su código).</small>'; };
    function pintar() {
      const a = nuevo ? null : actual, dis = a && a.estado === 'DADO DE BAJA' ? 'disabled' : '';
      const t0 = B.tipos.find((t) => t.activo) || {};
      const v = a || { tipo_id: t0.id, estado: 'EN USO', fecha_compra: fmt.hoy(), fecha_inicio_uso: fmt.hoy(), metodo_codigo: t0.metodo_codigo, pct_contable: t0.pct_contable, pct_fiscal: t0.pct_fiscal, vida_util_meses: t0.vida_util_meses, deprecia: t0.deprecia, inicio: t0.inicio };
      const inp = (k, l, extra = '', c = '') => `<label class="campo ${c}"><span>${l}</span><input name="${k}" value="${esc(String(v[k] ?? ''))}" ${extra} ${dis}></label>`;
      const mon = (k, l, extra = '') => inp(k, l, `type="number" step="0.01" min="0" class="num" ${extra}`);
      const sel = (k, l, html, extra = '', c = '') => `<label class="campo ${c}"><span>${l}</span><select name="${k}" ${extra}>${html}</select></label>`;
      const todos = visibles(), vs = todos.filter((x) => !tipoF || x.tipo_id === tipoF);
      const kU = Math.max(ultimaK(B), -1), kRef = kU >= 0 ? kU : hoyK() - 1;
      const s = a ? situacion(a, B.L, kRef) : null;
      const cq = a ? cuota(a, kRef + 1, acumulado(a, B.L, kRef)) : null;
      const vida = Math.max(1, num(v.vida_util_meses));
      // Lista: indicadores, filtro rápido por tipo y los activos.
      const porTipo = B.tipos.map((t) => ({ t, n: todos.filter((x) => x.tipo_id === t.id).length })).filter((x) => x.n);
      const lista = `<aside class="af-lista af2-lista"><div class="ec-kpis af-k3">${kpi('Activos', vs.length, '', detActivos(B, 'Activos', vs, kRef))}${kpi('Costo', q(sum(vs.map(baseC))), '', detActivos(B, 'Costo', vs, kRef))}${kpi('Valor en libros', q(sum(vs.map((x) => situacion(x, B.L, kRef).libros))), 'ec-fin', detActivos(B, 'Valor en libros', vs, kRef))}</div>
        <label class="af2-lector" title="Escanea la etiqueta con el lector (o escribe el código y Enter): abre el activo"><i class="ti ti-scan" aria-hidden="true"></i><input data-lector placeholder="Lector de código de barras" autocomplete="off" spellcheck="false"></label>
        <div class="af2-chips"><button type="button" class="af2-chip ${tipoF ? '' : 'on'}" data-tf="">Todos ${todos.length}</button>${porTipo.map((x) => `<button type="button" class="af2-chip ${tipoF === x.t.id ? 'on' : ''}" data-tf="${x.t.id}" title="${esc(x.t.nombre)}">${esc(x.t.codigo)} ${x.n}</button>`).join('')}</div>
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><tbody>
        ${vs.slice(0, 400).map((x) => `<tr data-act="${x.id}" class="${x === a ? 'af-sel' : ''}"><td class="iv-nom"><div><b>${esc(x.codigo)}</b> · ${esc(x.descripcion)}</div><small class="tk-tenue">${esc(nomTipo(B, x.tipo_id))}</small></td><td class="num af2-dl"><b>${fmt.monto(baseC(x))}</b>${marca(situacion(x, B.L, kRef).estado)}</td></tr>`).join('') || '<tr><td colspan="2" class="tk-vacio">Sin activos: presiona «Nuevo activo».</td></tr>'}</tbody></table></div></aside>`;
      if (!a && !nuevo) { ctx.pDet.innerHTML = `<div class="af-dos af2">${lista}<section class="af-ficha af2-ficha">${ctx.vacio('Elige un activo de la lista o presiona «Nuevo activo».', 'ti-circle-plus')}</section></div>`; window.CUENTAS_XLSX.ajustarAlto(cont); return; }
      // Banda del activo con sus acciones.
      const ICON = { VEH: 'ti-car', CMP: 'ti-device-desktop', MOB: 'ti-armchair', HER: 'ti-tool', EDI: 'ti-building', INM: 'ti-building-estate', TER: 'ti-map-2', MAQ: 'ti-settings' };
      const tp = B.tipo(v.tipo_id);
      const sub = a ? [nomTipo(B, a.tipo_id), [a.marca, a.modelo].filter(Boolean).join(' '), a.serie && `Serie ${a.serie}`, a.placa && `Placa ${a.placa}`, nomUbi(B, a.ubicacion_id), nomRes(B, a.responsable_id)].filter(Boolean).map(esc).join(' · ') : 'Escribe los datos o tómalos de una compra registrada';
      const puedeEliminar = a && !(B.L.get(a.id) || []).length && !H.tr.length && !H.rv.length && !H.bj.length;
      const banda = `<header class="af2-banda">${fotoIco(a, ICON[tp?.codigo] || 'ti-box')}
        <div class="af2-tit"><h3>${a ? `${esc(a.codigo)} · ${esc(a.descripcion)}` : 'Nuevo activo'}</h3><p>${sub}${a ? ` ${marca(s.estado)}` : ''}</p></div>
        <div class="af2-acc">${a ? btn('etiqueta', 'ti-barcode', 'Etiqueta') : ''}${puedeEliminar && !dis ? btn('eliminar', 'ti-trash', '', 'title="Eliminar el activo"', 'secundario-sm rp-peligro') : ''}${!dis ? btn('guardar', 'ti-device-floppy', a ? 'Guardar cambios' : 'Dar de alta', '', 'primario-sm af2-guardar') : ''}</div></header>
        ${dis ? `<p class="tk-aviso af2-aviso"><i class="ti ti-ban" aria-hidden="true"></i> Dado de baja el ${fmt.fechaDia(a.fecha_baja)}: la ficha ya no se modifica.</p>` : ''}`;
      // Indicadores del activo.
      const pctV = a ? Math.min(100, (s.consumidos / vida) * 100) : 0;
      const kpis = a ? `<div class="af2-kpis">${kpi('Costo depreciable', q(s.base), '', detActivo(B, a, kRef))}${kpi(`Dep. acumulada · ${nomK(kRef).toLowerCase()}`, q(s.c), '', detActivo(B, a, kRef))}${kpi('Valor en libros', q(s.libros), 'ec-fin', detActivo(B, a, kRef))}${kpi(`Cuota de ${nomK(kRef + 1).toLowerCase()}`, q(cq.c))}
        ${kpi('% anual · método', `${a.metodo_codigo === 'LINEA_RECTA' ? `${r2(1200 / vida)} %` : ''} · ${esc(B.metodos.find((m) => m.codigo === a.metodo_codigo)?.nombre || '')}`)}<div class="ec-kpi"><small>Vida útil</small><b>${s.consumidos} / ${vida} meses</b><div class="af-vida"><i style="width:${pctV}%"></i></div></div></div>` : '';
      // Columna 1: identificación.
      const c1 = `<section class="af2-sec"><h4><i class="ti ti-id" aria-hidden="true"></i> Identificación</h4><div class="af2-g2">
        ${inp('codigo', 'Código', 'readonly placeholder="Automático"')}${sel('tipo_id', 'Tipo *', opt(B.tipos.filter((t) => t.activo || t.id === v.tipo_id), v.tipo_id, 'id', (t) => t.nombre, null), a ? 'disabled' : '')}
        ${inp('descripcion', 'Descripción *', '', 'af2-2')}${inp('marca', 'Marca')}${inp('modelo', 'Modelo')}${inp('serie', 'Serie / chasis')}${inp('placa', 'Placa')}${inp('color', 'Color')}
        ${sel('estado', 'Estado', opt(['EN USO', 'EN BODEGA', 'EN REPARACIÓN'].concat(v.estado === 'DADO DE BAJA' ? ['DADO DE BAJA'] : []).map((x) => ({ x })), v.estado, 'x', (x) => x.x, null), dis)}
        ${sel('ubicacion_id', 'Ubicación *', opt(B.ubicaciones.filter((x) => x.activo || x.id === v.ubicacion_id), v.ubicacion_id, 'id', (x) => x.nombre), dis)}${sel('responsable_id', 'Responsable *', opt(B.responsables.filter((x) => x.activo || x.id === v.responsable_id), v.responsable_id, 'id', (x) => `${x.nombre}${x.puesto ? ` · ${x.puesto}` : ''}`), dis)}
        ${sel('centro_costo_id', 'Centro de costo', opt(B.centros.filter((x) => x.vigente !== false || x.id === v.centro_costo_id), v.centro_costo_id, 'id', (x) => `${x.codigo} · ${x.nombre}`), dis)}${inp('codigo_barras', 'Código de barras', 'data-barras autocomplete="off" placeholder="Escanéalo aquí (opcional)"')}
        <label class="campo af2-2"><span>Observaciones</span><textarea name="observaciones" rows="2" ${dis}>${esc(v.observaciones || '')}</textarea></label>
        <div class="af2-2 af2-barras"><div data-af-barras>${vistaBarras(v.codigo_barras, a?.codigo)}</div>${a ? btn('etiqueta', 'ti-printer', 'Etiqueta', 'title="Imprimir la etiqueta del activo"') : ''}</div></div></section>`;
      // Columna 2: adquisición y saldo inicial.
      const c2 = `<section class="af2-sec"><h4><i class="ti ti-receipt" aria-hidden="true"></i> Adquisición</h4><div class="af2-g2">
        ${!a ? `<label class="campo af2-2"><span>Tomar de una compra registrada</span><select name="compra" data-compra><option value="">— Opcional —</option>${compras.map((c) => `<option value="${c.id}">${esc(fmt.fechaDia(c.fecha_documento))} · ${esc([c.serie, c.documento].filter(Boolean).join('-'))} · ${esc(c.proveedor_nombre || '')} · Q ${fmt.monto(c.valor_total)}</option>`).join('')}</select></label>` : ''}
        <label class="campo"><span>Fecha de compra *</span><input type="date" name="fecha_compra" value="${v.fecha_compra || ''}" ${dis}></label><label class="campo"><span>Inicio de uso *</span><input type="date" name="fecha_inicio_uso" value="${v.fecha_inicio_uso || ''}" ${dis}></label>
        ${inp('proveedor_nombre', 'Proveedor', '', 'af2-2')}${inp('proveedor_nit', 'NIT')}${inp('factura_serie', 'Factura FEL · serie')}${inp('factura_numero', 'Factura FEL · número')}
        ${mon('costo', 'Costo sin IVA *')}${mon('iva', 'IVA (crédito fiscal)')}${mon('gastos_adicionales', 'Flete, instalación y otros')}<label class="campo"><span>Costo depreciable</span><input readonly class="num fuerte" data-base value="${fmt.monto(num(v.costo) + num(v.gastos_adicionales))}"></label></div>
        ${!a ? '<label class="pc-check af2-partida"><input type="checkbox" name="partida"> Generar la partida del alta (déjalo sin marcar si la compra ya está contabilizada)</label>' : ''}
        <h4 class="af2-h2"><i class="ti ti-history" aria-hidden="true"></i> Saldo inicial ${v.saldo_inicial_fecha ? '(migrado)' : '(si viene de otro sistema)'}</h4><div class="af2-g2">
        <label class="campo"><span>Saldo al</span><input type="date" name="saldo_inicial_fecha" value="${v.saldo_inicial_fecha || ''}" ${dis}></label>${inp('meses_inicial', 'Meses depreciados', 'type="number" min="0"')}
        ${mon('dep_inicial_contable', 'Dep. acumulada contable')}${mon('dep_inicial_fiscal', 'Dep. acumulada fiscal')}</div></section>`;
      // Columna 3: parámetros, cuadro contable contra fiscal y la depreciación del año por mes.
      let graf = '', cuadro = '';
      if (a) {
        const y = deK(kRef + 1).anio, L0 = B.L.get(a.id) || [];
        let ac = acumulado(a, B.L, kRef);
        const ms = MES.map((m, i) => { const k = mk(y, i + 1); if (k <= kRef) return { m, v: r2(sum(L0.filter((l) => l.k === k).map((l) => l.c))), p: false }; const c = cuota(a, k, ac); ac = { c: ac.c + c.c, f: ac.f + c.f }; return { m, v: c.c, p: true }; });
        const mx = Math.max(0.01, ...ms.map((x) => x.v));
        graf = `<div class="af2-graf"><small>Depreciación ${y} por mes <span class="af2-ley"><i></i> aplicada <i class="p"></i> proyectada</span></small><div class="af2-barras">${ms.map((x) => `<div title="${x.m} ${y}: Q ${fmt.monto(x.v)}${x.p ? ' (proyectada)' : ''}"><i class="${x.p ? 'p' : ''}" style="height:${x.v ? Math.max(4, (x.v / mx) * 100) : 0}%"></i><span>${x.m.slice(0, 1)}</span></div>`).join('')}</div><small class="af2-tot">Del año: Q ${fmt.monto(sum(ms.map((x) => x.v)))}</small></div>`;
        const fin = a.saldo_inicial_fecha ? primerK(a) + vida - 1 - num(a.meses_inicial) : inicioK(a) + vida - 1;
        cuadro = `<table class="af-mini"><thead><tr><th></th><th class="num">Contable</th><th class="num">Fiscal (ISR)</th></tr></thead><tbody>
          <tr><td>Acumulada al ${fmt.fechaDia(finMes(kRef))}</td><td class="num">${fmt.monto(s.c)}</td><td class="num">${fmt.monto(s.f)}</td></tr>
          <tr><td>Cuota de ${nomK(kRef + 1).toLowerCase()}</td><td class="num fuerte">${fmt.monto(cq.c)}</td><td class="num fuerte">${fmt.monto(cq.f)}</td></tr>
          <tr><td>Valor en libros</td><td class="num fuerte">${fmt.monto(s.libros)}</td><td class="num fuerte">${fmt.monto(s.librosF)}</td></tr>
          <tr><td>${a.deprecia ? 'Termina de depreciarse' : 'No se deprecia'}</td><td class="num" colspan="2">${a.deprecia ? nomK(fin) : ''}</td></tr></tbody></table>
          ${num(a.pct_contable) > num(a.pct_fiscal) && a.deprecia ? '<p class="af-nota"><i class="ti ti-alert-triangle" aria-hidden="true"></i> El % contable es mayor que el fiscal: la diferencia no es deducible para el ISR.</p>' : ''}`;
      }
      const movs = a ? [...H.bj.map((x) => ({ f: x.fecha, t: `Baja ${x.numero} · ${x.motivo}`, m: num(x.resultado), e: x.estado })), ...H.rv.map((x) => ({ f: x.fecha, t: `Revaluación ${x.numero} · avalúo ${fmt.monto(x.valor_avaluo)}`, m: num(x.diferencia), e: x.estado })),
        ...H.tr.map((x) => ({ f: x.fecha, t: `Traslado ${x.numero}${x.ubicacion_nueva_id ? ` · a ${nomUbi(B, x.ubicacion_nueva_id)}` : ''}`, m: null, e: x.estado }))].sort((x, y) => (x.f < y.f ? 1 : -1)) : [];
      const c3 = `<section class="af2-sec"><h4><i class="ti ti-calculator" aria-hidden="true"></i> Depreciación</h4><div class="af2-g3">
        ${sel('metodo_codigo', 'Método', opt(B.metodos.filter((m) => m.activo || m.codigo === v.metodo_codigo), v.metodo_codigo, 'codigo', (m) => m.nombre, null), dis)}${inp('pct_contable', '% contable', 'type="number" step="0.01" min="0"')}${inp('vida_util_meses', 'Vida (meses)', 'type="number" min="1"')}
        ${inp('pct_fiscal', '% fiscal (ISR)', 'type="number" step="0.01" min="0"')}${mon('valor_residual', 'Residual')}${sel('inicio', 'Inicio', opt([{ v: 'MES_SIGUIENTE', t: 'Mes siguiente' }, { v: 'MISMO_MES', t: 'Mismo mes' }], v.inicio, 'v', (x) => x.t, null), dis)}
        <label class="pc-check af2-3"><input type="checkbox" name="deprecia" ${v.deprecia !== false ? 'checked' : ''} ${dis}> Se deprecia</label></div>
        ${cuadro}${graf}
        <h4 class="af2-h2"><i class="ti ti-photo" aria-hidden="true"></i> Fotografía</h4>${fotoBox(a, dis)}
        ${movs.length ? `<h4 class="af2-h2"><i class="ti ti-timeline" aria-hidden="true"></i> Movimientos</h4><ul class="af2-movs">${movs.map((x) => `<li><span>${fmt.fechaDia(x.f)}</span><b>${esc(x.t)}</b>${x.m != null ? `<em>${fmt.monto(x.m)}</em>` : ''}${marca(x.e)}</li>`).join('')}</ul>` : ''}</section>`;
      ctx.pDet.innerHTML = `<div class="af-dos af2">${lista}<section class="af-ficha af2-ficha"><form class="af-form af2-form" novalidate>${bandaCompra()}${banda}${kpis}<div class="af2-cols">${c1}${c2}${c3}</div></form>${C ? datalistCuentas('af-ctas', C.lista) : ''}</section></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      if (a?.foto_ruta) mostrarFoto(a);
    }
    // ---------- Fotografía del activo (script 421): bucket privado «activos-fijos», enlaces firmados ----------
    const BUCKET = 'activos-fijos', fotos = new Map();
    const errFoto = (e) => (/foto_ruta|bucket|not found|schema cache/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 421 (fotografía de activos fijos).' : errorTxt(e));
    const fotoIco = (a, icono) => (a?.foto_ruta ? '<button type="button" class="af2-ico af2-ico-foto" data-accion="foto-ver" title="Ver la fotografía"><img data-foto-img alt=""></button>' : `<span class="af2-ico"><i class="ti ${icono}" aria-hidden="true"></i></span>`);
    function fotoBox(a, dis) {
      const entrada = '<input type="file" accept="image/jpeg,image/png,image/webp" data-foto-in hidden>';
      if (!a) return '<p class="af2-foto-nota"><i class="ti ti-camera" aria-hidden="true"></i> Da de alta el activo para adjuntar su fotografía.</p>';
      if (a.foto_ruta) return `<div class="af2-foto"><button type="button" class="af2-foto-img" data-accion="foto-ver" title="Ver en grande"><img data-foto-img alt="Fotografía de ${esc(a.codigo)}"></button>
        ${dis ? '' : `<div class="af2-foto-acc">${btn('foto', 'ti-camera', 'Cambiar')}${btn('foto-quitar', 'ti-trash', '', 'title="Quitar la fotografía"', 'secundario-sm rp-peligro')}</div>`}${entrada}</div>`;
      return dis ? '<p class="af2-foto-nota">Sin fotografía.</p>' : `<div class="af2-foto"><button type="button" class="af2-foto-vacia" data-accion="foto"><i class="ti ti-camera-plus" aria-hidden="true"></i><b>Adjuntar fotografía</b><small>Haz clic o arrastra la imagen aquí · JPG, PNG o WEBP</small></button>${entrada}</div>`;
    }
    async function mostrarFoto(a) {
      try {
        let x = fotos.get(a.foto_ruta);
        if (!x || x.t < Date.now()) { const r = await sb.storage.from(BUCKET).createSignedUrl(a.foto_ruta, 3600); if (r.error) throw r.error; x = { u: r.data.signedUrl, t: Date.now() + 3300000 }; fotos.set(a.foto_ruta, x); }
        cont.querySelectorAll('[data-foto-img]').forEach((i) => { i.src = x.u; });
      } catch (e) { /* sin acceso a la imagen: queda el recuadro vacío */ }
    }
    // Cambia solo la foto en pantalla (no se pierde lo que se esté escribiendo en la ficha).
    function refrescarFoto(a) {
      const t = B.tipo(a.tipo_id), ICON = { VEH: 'ti-car', CMP: 'ti-device-desktop', MOB: 'ti-armchair', HER: 'ti-tool', EDI: 'ti-building', INM: 'ti-building-estate', TER: 'ti-map-2', MAQ: 'ti-settings' };
      const ico = cont.querySelector('.af2-banda .af2-ico'); if (ico) ico.outerHTML = fotoIco(a, ICON[t?.codigo] || 'ti-box');
      const box = cont.querySelector('.af2-foto'); if (box) box.outerHTML = fotoBox(a, '');
      if (a.foto_ruta) mostrarFoto(a);
    }
    // Las fotos grandes del teléfono se reducen a 1600 px en JPEG antes de subir.
    async function reducir(file) {
      try {
        const bm = await Promise.race([createImageBitmap(file), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 6000))]), k = Math.min(1, 1600 / Math.max(bm.width, bm.height));
        if (k === 1 && file.size < 1500000) return file;
        const cv = document.createElement('canvas'); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k);
        cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
        const b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
        return b && b.size < file.size ? b : file;
      } catch (e) { return file; }
    }
    async function subirFoto(file) {
      const a = actual; if (!a || !file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return window.FIN.aviso('La fotografía debe ser JPG, PNG o WEBP');
      const b = await reducir(file); if (b.size > 10485760) return window.FIN.aviso('La imagen pasa de 10 MB');
      const tipo = b.type || file.type, ruta = `${ctx.sel.loc}/${a.id}/foto-${Date.now()}.${tipo === 'image/png' ? 'png' : tipo === 'image/webp' ? 'webp' : 'jpg'}`;
      window.FIN.aviso('Subiendo la fotografía…');
      const up = await sb.storage.from(BUCKET).upload(ruta, b, { contentType: tipo, upsert: true }); if (up.error) return window.FIN.aviso(errFoto(up.error));
      const { error } = await sb.from('af_activos').update({ foto_ruta: ruta }).eq('id', a.id);
      if (error) { await sb.storage.from(BUCKET).remove([ruta]); return window.FIN.aviso(errFoto(error)); }
      if (a.foto_ruta) await sb.storage.from(BUCKET).remove([a.foto_ruta]);
      a.foto_ruta = ruta; window.FIN.aviso('Fotografía adjuntada'); refrescarFoto(a);
    }
    async function quitarFoto() {
      const a = actual; if (!a?.foto_ruta || !confirm(`¿Quitar la fotografía de ${a.codigo}? Se borra el archivo y no se puede deshacer.`)) return;
      const { error } = await sb.from('af_activos').update({ foto_ruta: null }).eq('id', a.id); if (error) return window.FIN.aviso(errFoto(error));
      await sb.storage.from(BUCKET).remove([a.foto_ruta]); a.foto_ruta = null; window.FIN.aviso('Fotografía quitada'); refrescarFoto(a);
    }
    function verFoto() {
      const src = cont.querySelector('[data-foto-img]')?.src; if (!src || !actual) return;
      const d = document.createElement('div'); d.className = 'af2-visor'; d.title = 'Clic o Esc para cerrar';
      d.innerHTML = `<figure><img src="${src}" alt=""><figcaption>${esc(actual.codigo)} · ${esc(actual.descripcion)}</figcaption></figure>`;
      const cerrar = () => { d.remove(); document.removeEventListener('keydown', tecla); }, tecla = (e) => { if (e.key === 'Escape') cerrar(); };
      d.addEventListener('click', cerrar); document.addEventListener('keydown', tecla); document.body.appendChild(d);
    }
    async function leer(inp) {
      const c = inp.value.trim().toUpperCase().replace(/^[*]+|[*]+$/g, ''); inp.value = ''; if (!c) return;
      const igual = (x) => String(x || '').trim().toUpperCase() === c;
      const x = B.activos.find((a) => igual(a.codigo) || igual(a.codigo_barras)) || B.activos.find((a) => igual(a.serie) || igual(a.placa));
      if (!x) { window.FIN.aviso(`No hay ningún activo con el código ${c}`); return cont.querySelector('[data-lector]')?.focus(); }
      if (x.estado === 'DADO DE BAJA' && estado === 'VIGENTES') estado = 'TODOS';
      if (tipoF && x.tipo_id !== tipoF) tipoF = null;
      if (buscar && !visibles().includes(x)) { buscar = ''; const b = cont.querySelector('[data-buscar]'); if (b) b.value = ''; }
      const se = cont.querySelector('.bk-filtros [name="estado"]'); if (se) se.value = estado;
      nuevo = false; actual = x; H = await historial(x.id); pintar();
      cont.querySelector('tr.af-sel')?.scrollIntoView({ block: 'center' });
      const l = cont.querySelector('[data-lector]'); if (l) l.focus();
      window.FIN.aviso(`${x.codigo} · ${x.descripcion}`);
    }
    cont.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (e.target.matches('[data-lector]')) { e.preventDefault(); return leer(e.target); }
      if (e.target.matches('[data-barras]')) e.preventDefault(); // el lector manda Enter al final: no envía la ficha
    });
    cont.addEventListener('dragover', (e) => { if (e.target.closest('.af2-foto')) { e.preventDefault(); e.target.closest('.af2-foto').classList.add('af2-arrastre'); } });
    cont.addEventListener('dragleave', (e) => { e.target.closest('.af2-foto')?.classList.remove('af2-arrastre'); });
    cont.addEventListener('drop', (e) => { const z = e.target.closest('.af2-foto'); if (!z) return; e.preventDefault(); z.classList.remove('af2-arrastre'); subirFoto(e.dataTransfer.files[0]); });
    async function cargarCompras() {
      const desde = `${Number(fmt.hoy().slice(0, 4)) - 1}${fmt.hoy().slice(4)}`;
      const { data } = await sb.from('compras').select('id, numero, serie, documento, fecha_documento, proveedor_nombre, nit, valor_total, iva, base, tipo_cambio, estado').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVA').gte('fecha_documento', desde).order('fecha_documento', { ascending: false }).limit(400);
      compras = data || [];
    }
    function tipoCambio(f) {
      const t = B.tipo(Number(f.tipo_id.value)); if (!t) return;
      f.metodo_codigo.value = t.metodo_codigo; f.pct_contable.value = num(t.pct_contable); f.pct_fiscal.value = num(t.pct_fiscal); f.vida_util_meses.value = t.vida_util_meses; f.inicio.value = t.inicio; f.deprecia.checked = t.deprecia;
      f.valor_residual.value = r2(((num(f.costo.value) + num(f.gastos_adicionales.value)) * num(t.valor_residual_pct)) / 100);
    }
    async function guardar() {
      const f = cont.querySelector('form.af-form'), d = Object.fromEntries(new FormData(f).entries());
      const tipo = B.tipo(actual ? actual.tipo_id : Number(d.tipo_id));
      const legal = num(B.porcentajes.find((p) => p.id === tipo?.porcentaje_isr_id)?.porcentaje);
      const u = (x) => String(x || '').trim().toUpperCase() || null;
      const reg = { descripcion: u(d.descripcion), marca: u(d.marca), modelo: u(d.modelo), serie: u(d.serie), placa: u(d.placa), color: u(d.color), ubicacion_id: Number(d.ubicacion_id) || null, responsable_id: Number(d.responsable_id) || null, centro_costo_id: Number(d.centro_costo_id) || null,
        estado: d.estado || 'EN USO', fecha_compra: d.fecha_compra, fecha_inicio_uso: d.fecha_inicio_uso, proveedor_nit: u(d.proveedor_nit), proveedor_nombre: u(d.proveedor_nombre), factura_serie: u(d.factura_serie), factura_numero: u(d.factura_numero),
        costo: r2(d.costo), iva: r2(d.iva), gastos_adicionales: r2(d.gastos_adicionales), valor_residual: r2(d.valor_residual), metodo_codigo: d.metodo_codigo, pct_contable: num(d.pct_contable), pct_fiscal: num(d.pct_fiscal), vida_util_meses: Math.round(num(d.vida_util_meses)),
        deprecia: !!d.deprecia, inicio: d.inicio, saldo_inicial_fecha: d.saldo_inicial_fecha || null, dep_inicial_contable: r2(d.dep_inicial_contable), dep_inicial_fiscal: r2(d.dep_inicial_fiscal), meses_inicial: Math.round(num(d.meses_inicial)), observaciones: String(d.observaciones || '').trim() || null };
      const cb = String(d.codigo_barras || '').trim().toUpperCase() || null; if (cb || (actual && 'codigo_barras' in actual)) reg.codigo_barras = cb;
      if (cb && B.activos.some((x) => x.id !== actual?.id && [x.codigo, x.codigo_barras].some((y) => String(y || '').toUpperCase() === cb))) return window.FIN.aviso(`El código de barras ${cb} ya es de otro activo`);
      if (!tipo) return window.FIN.aviso('Elige el tipo de activo');
      if (!reg.descripcion) return window.FIN.aviso('Escribe la descripción del activo');
      if (!reg.ubicacion_id || !reg.responsable_id) return window.FIN.aviso('Elige la ubicación y el responsable (créalos en Catálogos si no existen)');
      if (!reg.fecha_compra || !reg.fecha_inicio_uso) return window.FIN.aviso('Escribe la fecha de compra y la de inicio de uso');
      if (reg.fecha_inicio_uso < reg.fecha_compra) return window.FIN.aviso('El inicio de uso no puede ser antes de la compra');
      if (!(reg.costo > 0)) return window.FIN.aviso('Escribe el costo sin IVA');
      if (reg.vida_util_meses < 1) return window.FIN.aviso('La vida útil es de al menos 1 mes');
      if (reg.valor_residual >= reg.costo + reg.gastos_adicionales) return window.FIN.aviso('El valor residual debe ser menor que el costo');
      if (legal && reg.pct_fiscal > legal) return window.FIN.aviso(`El % fiscal de ${tipo.nombre} no puede pasar del ${legal} % (art. 28 de la Ley del ISR)`);
      if (reg.dep_inicial_contable > reg.costo + reg.gastos_adicionales || reg.dep_inicial_fiscal > reg.costo + reg.gastos_adicionales) return window.FIN.aviso('La depreciación inicial no puede ser mayor que el costo');
      if ((reg.dep_inicial_contable || reg.dep_inicial_fiscal || reg.meses_inicial) && !reg.saldo_inicial_fecha) return window.FIN.aviso('Escribe la fecha del saldo inicial');
      if (reg.serie && B.activos.some((x) => x.serie === reg.serie && x.id !== actual?.id && x.estado !== 'DADO DE BAJA')) return window.FIN.aviso(`Ya hay un activo con la serie ${reg.serie}`);
      if (actual && !nuevo) {
        const conDep = (B.L.get(actual.id) || []).length;
        const cambia = (k) => (typeof reg[k] === 'number' ? num(reg[k]) !== num(actual[k]) : String(reg[k] ?? '') !== String(actual[k] ?? ''));
        if (conDep && ['costo', 'gastos_adicionales', 'fecha_inicio_uso', 'inicio', 'saldo_inicial_fecha', 'dep_inicial_contable', 'dep_inicial_fiscal', 'meses_inicial'].some(cambia))
          return window.FIN.aviso('El activo ya tiene depreciación aplicada: el costo, la fecha de uso y el saldo inicial ya no se cambian (usa una revaluación o reversa la depreciación)');
        const { error } = await sb.from('af_activos').update(reg).eq('id', actual.id); if (error) return window.FIN.aviso(/codigo_barras/i.test(error.message || '') ? 'Falta ejecutar en Supabase el script 422 (código de barras de activos fijos).' : errorTxt(error));
        window.FIN.aviso('Activo guardado'); return cargar();
      }
      const pref = tipo.prefijo || `${tipo.codigo}-`;
      const n = Math.max(0, ...B.activos.filter((x) => x.codigo.startsWith(pref)).map((x) => Number(x.codigo.slice(pref.length)) || 0)) + 1;
      const compra = Number(d.compra) || null;
      const { data, error } = await sb.from('af_activos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: `${pref}${String(n).padStart(4, '0')}`, tipo_id: tipo.id, compra_id: compra, ...reg }).select().single();
      if (error) return window.FIN.aviso(/codigo_barras/i.test(error.message || '') ? 'Falta ejecutar en Supabase el script 422 (código de barras de activos fijos).' : errorTxt(error));
      let msg = `Activo ${data.codigo} dado de alta`;
      if (d.partida) {
        const total = r2(reg.costo + reg.iva + reg.gastos_adicionales);
        try {
          const p = await generarPartida(ctx, { fecha: reg.fecha_compra, descripcion: `Alta de activo ${data.codigo} · ${reg.descripcion}`, origen: 'ALTA DE ACTIVO', ref: data.id, monto: total, lineas: [
            { cuenta: C.de(tipo, 'cuenta_activo', 'ACTIVOS_FIJOS'), concepto: `Alta ${data.codigo}`, debe: reg.costo + reg.gastos_adicionales, haber: 0, falta: `costo del activo (${tipo.nombre})` },
            { cuenta: C.K.cuenta('IVA_CREDITO'), concepto: `IVA crédito fiscal ${reg.factura_serie || ''} ${reg.factura_numero || ''}`.trim(), debe: reg.iva, haber: 0, falta: 'IVA crédito fiscal' },
            { cuenta: C.K.cuenta('CXP'), concepto: `${reg.proveedor_nombre || 'Proveedor'} · factura ${reg.factura_numero || ''}`.trim(), debe: 0, haber: total, falta: 'cuentas por pagar' }] });
          await sb.from('af_activos').update({ partida_alta_id: p.id }).eq('id', data.id);
          msg += ` · partida PD-${p.numero}`;
        } catch (e) { msg += `. La partida no se generó: ${errorTxt(e)}`; }
      }
      nuevo = false; await cargar(data.id);
      // Si viene de una compra con más activos, sigue con el siguiente.
      if (origen && compra === origen.cp.id && siguienteDeCompra(false)) msg += ': completa el siguiente activo de la compra';
      window.FIN.aviso(msg); return undefined;
    }
    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar]')) { buscar = e.target.value; pintar(); const i = cont.querySelector('[data-buscar]'); i.focus(); i.setSelectionRange(buscar.length, buscar.length); return; }
      if (e.target.name === 'codigo_barras' && e.target.closest('form.af-form')) { const vb = cont.querySelector('[data-af-barras]'); if (vb) vb.innerHTML = vistaBarras(e.target.value, actual && !nuevo ? actual.codigo : null); }
      const f = e.target.closest('form.af-form'); if (f && ['costo', 'gastos_adicionales'].includes(e.target.name)) f.querySelector('[data-base]').value = fmt.monto(num(f.costo.value) + num(f.gastos_adicionales.value));
    });
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { actual = null; nuevo = false; origen = null; compras = []; return cargar(null); }
      if (e.target.name === 'estado' && e.target.closest('.bk-filtros')) { estado = e.target.value; return pintar(); }
      if (e.target.name === 'rep_mes') { repMes = e.target.value; return; }
      if (e.target.matches('[data-foto-in]')) { const fl = e.target.files[0]; e.target.value = ''; return subirFoto(fl); }
      const f = e.target.closest('form.af-form'); if (!f) return;
      if (e.target.name === 'tipo_id') tipoCambio(f);
      if (e.target.name === 'pct_contable' && num(e.target.value) > 0) f.vida_util_meses.value = Math.round(1200 / num(e.target.value));
      if (e.target.name === 'vida_util_meses' && num(e.target.value) > 0) f.pct_contable.value = r2(1200 / num(e.target.value));
      if (e.target.name === 'fecha_compra' && (!f.fecha_inicio_uso.value || f.fecha_inicio_uso.value < e.target.value)) f.fecha_inicio_uso.value = e.target.value;
      if (e.target.name === 'costo' && !num(f.valor_residual.value)) { const t = B.tipo(Number(f.tipo_id.value)); if (t) f.valor_residual.value = r2(((num(f.costo.value) + num(f.gastos_adicionales.value)) * num(t.valor_residual_pct)) / 100); }
      if (e.target.matches('[data-compra]')) {
        const cp = compras.find((x) => String(x.id) === e.target.value); if (!cp) return;
        ponerCompra(f, cp, montoCompra(cp)); tipoCambio(f);
        window.FIN.aviso('Datos tomados de la compra: revisa el costo si la factura incluye otros artículos');
      }
    });
    cont.addEventListener('click', async (e) => {
      const tf = e.target.closest('[data-tf]'); if (tf) { tipoF = Number(tf.dataset.tf) || null; return pintar(); }
      const tr = e.target.closest('tr[data-act]'); if (tr) { nuevo = false; origen = null; actual = B.activos.find((x) => x.id === Number(tr.dataset.act)); H = await historial(actual.id); return pintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'importar') return window.AF_IMPORTAR.abrir({ ctx, B, listo: () => cargar(null) });
      if (a === 'nuevo') { origen = null; if (!B.ubicaciones.length || !B.responsables.length) window.FIN.aviso('Primero registra las ubicaciones y los responsables en Catálogos'); nuevo = true; actual = null; await cargarCompras(); return pintar(); }
      if (a === 'guardar') return guardar();
      if (a === 'foto') return cont.querySelector('[data-foto-in]')?.click();
      if (a === 'foto-ver') return verFoto();
      if (a === 'foto-quitar') return quitarFoto();
      if (a === 'etiqueta' && actual) return etiquetas(ctx, B, [actual]);
      if (a === 'rep-dep') { if (!repMes) return window.FIN.aviso('Elige el mes del reporte'); return reporteDepreciacion(ctx, B, C, kFecha(`${repMes}-01`)); }
      if (a === 'etiquetas') { const vs = visibles(); if (!vs.length) return window.FIN.aviso('No hay activos'); return etiquetas(ctx, B, vs); }
      if (a === 'eliminar' && actual) {
        if (!confirm(`¿Eliminar el activo ${actual.codigo}? Se borra la ficha y no se puede deshacer.`)) return;
        try { if (actual.partida_alta_id) await anularPartida(ctx, actual.partida_alta_id, `Eliminación del activo ${actual.codigo}`); } catch (er) { return window.FIN.aviso(errorTxt(er)); }
        const { error } = await sb.from('af_activos').delete().eq('id', actual.id); if (error) return window.FIN.aviso(errorTxt(error));
        if (actual.foto_ruta) await sb.storage.from(BUCKET).remove([actual.foto_ruta]);
        actual = null; window.FIN.aviso('Activo eliminado'); cargar(null);
      }
    });
    iniciar();
  };

  // ===================== Registros con lista + formulario (bajas, traslados, revaluaciones) =====================
  // Detalle de sus indicadores: los registros, cada uno con su partida (o su activo, si no la tiene).
  //   campos = [[título, tipo, valor(registro)]]
  const detRegs = (S, titulo, xs, campos) => (xs.length ? () => ({ titulo, columnas: [dcol('No.'), dcol('Fecha'), dcol('Activo'), ...campos.map(([t, tipo]) => dcol(t, tipo))], total: campos.some((c) => c[1] === 'monto') ? true : [`Total (${xs.length})`],
    filas: xs.map((r) => { const a = S.B.activos.find((y) => y.id === r.activo_id); return { valores: [String(r.numero), fmt.fechaDia(r.fecha), nomAct(a), ...campos.map((c) => c[2](r))], det: r.partida_id ? window.DETALLE.doc.partida(r.partida_id) : a ? detActivo(S.B, a, kFecha(r.fecha)) : null }; }) }) : null);
  function registro(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep af-pant', grupo: 'Activos fijos · Registros' });
    const { sb } = ctx;
    const S = { B: null, C: null, filas: [], actual: null, nuevo: false, f: { desde: `${fmt.hoy().slice(0, 4)}-01-01`, hasta: fmt.hoy() }, ctx, sb, cont };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = S.actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros(`<label class="campo"><span>Desde</span><input type="date" name="desde" value="${S.f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${S.f.hasta}"></label>`,
        `${btn('nuevo', 'ti-plus', op.nuevoTxt, '', 'primario-sm')}${botonesExp}`);
      try {
        [S.B, S.C] = await Promise.all([base(ctx), cuentas(ctx)]);
        const r = await sb.from(op.tabla).select('*').eq('localidad_id', ctx.sel.loc).gte('fecha', S.f.desde).lte('fecha', S.f.hasta).order('fecha', { ascending: false }).order('numero', { ascending: false });
        if (r.error) throw r.error; S.filas = r.data || [];
      } catch (e) { return falta(ctx, e); }
      S.actual = S.filas.find((x) => x.id === id) || null; pintar();
    }
    S.cargar = cargar;
    function pintar() {
      const x = S.nuevo ? null : S.actual;
      ctx.pDet.innerHTML = `<div class="af-dos"><aside class="af-lista">${op.kpis ? `<div class="ec-kpis af-k3">${op.kpis(S).map(([t, v, c, d]) => kpi(t, v, c, d)).join('')}</div>` : ''}<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th>No.</th><th>Fecha</th><th>Activo</th>${op.colLista ? `<th class="num">${op.colLista[0]}</th>` : ''}<th>Estado</th></tr></thead><tbody>
        ${S.filas.map((r) => { const a = S.B.activos.find((y) => y.id === r.activo_id); return `<tr data-reg="${r.id}" class="${r === x ? 'af-sel' : ''}"><td class="fuerte">${r.numero}</td><td>${fmt.fechaDia(r.fecha)}</td><td class="iv-nom"><div>${esc(nomAct(a))}</div></td>${op.colLista ? `<td class="num">${fmt.monto(op.colLista[1](r))}</td>` : ''}<td>${marca(r.estado)}</td></tr>`; }).join('') || `<tr><td colspan="5" class="tk-vacio">Sin registros en esas fechas.</td></tr>`}</tbody></table></div></aside>
        <section class="af-ficha">${x || S.nuevo ? op.ficha(S, x) : ctx.vacio(`Elige un registro o presiona «${op.nuevoTxt}».`, op.icono)}</section></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      if (op.alPintar) op.alPintar(S);
    }
    S.pintar = pintar;
    const cfg = () => ({ titulo: op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(S.f.desde)} al ${fmt.fechaDia(S.f.hasta)}`], ...op.exportar(S) });
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { S.actual = null; S.nuevo = false; return cargar(null); }
      if (['desde', 'hasta'].includes(e.target.name) && e.target.closest('.bk-filtros')) { S.f[e.target.name] = e.target.value; return cargar(); }
      if (op.alCambiar) op.alCambiar(S, e);
    });
    cont.addEventListener('input', (e) => { if (op.alCambiar && e.target.closest('form.af-form')) op.alCambiar(S, e); });
    cont.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr[data-reg]'); if (tr) { S.nuevo = false; S.actual = S.filas.find((r) => r.id === Number(tr.dataset.reg)); return pintar(); }
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nuevo') { S.nuevo = true; S.actual = null; return pintar(); }
      if (op.acciones[a]) {
        const b = e.target.closest('[data-accion]'); b.disabled = true;
        try { await op.acciones[a](S); } catch (er) { window.FIN.aviso(errorTxt(er)); } finally { b.disabled = false; }
      }
    });
    iniciar();
  }
  const campoAct = (S, x, lista = 'af-acts') => `<label class="campo sat-ancho"><span>Activo *</span><input name="activo" list="${lista}" value="${esc(x ? nomAct(S.B.activos.find((a) => a.id === x.activo_id)) : '')}" placeholder="Código o descripción" autocomplete="off" ${x ? 'disabled' : ''}></label>`;
  const resumenAct = (S, a, k) => { if (!a) return ''; const s = situacion(a, S.B.L, k); return `<div class="af-res"><div><small>Tipo</small><b>${esc(nomTipo(S.B, a.tipo_id))}</b></div><div><small>Ubicación</small><b>${esc(nomUbi(S.B, a.ubicacion_id) || '—')}</b></div><div><small>Responsable</small><b>${esc(nomRes(S.B, a.responsable_id) || '—')}</b></div><div><small>Costo</small><b>${fmt.monto(s.base)}</b></div><div><small>Dep. acumulada</small><b>${fmt.monto(s.c)}</b></div><div><small>Valor en libros</small><b>${fmt.monto(s.libros)}</b></div></div>`; };

  // ===================== Bajas =====================
  const MOTIVOS = ['VENTA', 'DONACIÓN', 'ROBO O PÉRDIDA', 'DESTRUCCIÓN', 'OBSOLESCENCIA', 'OTRO'];
  function calcBaja(S, a, fecha, venta) {
    const k = kFecha(fecha) - 1, s = situacion(a, S.B.L, k);
    return { costo: s.base, dep: s.c, libros: s.libros, resultado: r2(num(venta) - s.libros), depF: s.f, resultadoF: r2(num(venta) - s.librosF), librosF: s.librosF };
  }
  window.PANTALLAS['af-bajas'] = (cont) => registro(cont, { titulo: 'Bajas de activos', icono: 'ti-circle-minus', tabla: 'af_bajas', nuevoTxt: 'Nueva baja', colLista: ['Resultado', (r) => r.resultado],
    kpis: (S) => { const v = S.filas.filter((r) => r.estado === 'VIGENTE'); const d = (t) => detRegs(S, t, v, [['Costo Q', 'monto', (r) => r2(r.costo)], ['Dep. acumulada Q', 'monto', (r) => r2(r.dep_acumulada)], ['Valor en libros Q', 'monto', (r) => r2(r.valor_libros)], ['Venta Q', 'monto', (r) => r2(r.valor_venta)], ['Resultado Q', 'monto', (r) => r2(r.resultado)]]);
      return [['Bajas', v.length, '', d('Bajas')], ['Valor en libros', q(sum(v.map((r) => r.valor_libros))), '', d('Valor en libros')], ['Resultado', q(sum(v.map((r) => r.resultado))), sum(v.map((r) => r.resultado)) < 0 ? 'ec-alerta' : 'ec-fin', d('Resultado')]]; },
    ficha: (S, x) => {
      const a = x ? S.B.activos.find((y) => y.id === x.activo_id) : null, v = x || { fecha: fmt.hoy(), motivo: 'VENTA', valor_venta: 0 }, dis = x ? 'disabled' : '';
      const k = kFecha(v.fecha) - 1;
      return `<form class="af-form" novalidate><div class="cl-banda">${x ? `Baja ${x.numero} · ${esc(nomAct(a))} ${marca(x.estado)}` : 'Nueva baja de activo'}</div>
        <div class="sat-g">${campoAct(S, x)}<label class="campo"><span>Fecha *</span><input type="date" name="fecha" value="${v.fecha}" ${dis}></label>
          <label class="campo"><span>Motivo *</span><select name="motivo" ${dis}>${MOTIVOS.map((m) => `<option ${m === v.motivo ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
          <label class="campo"><span>Acta o documento *</span><input name="documento" value="${esc(v.documento || '')}" placeholder="Acta notarial, denuncia, factura de venta…" ${dis}></label>
          <label class="campo"><span>Comprador / beneficiario</span><input name="comprador" value="${esc(v.comprador || '')}" ${dis}></label><label class="campo"><span>NIT</span><input name="comprador_nit" value="${esc(v.comprador_nit || '')}" ${dis}></label>
          <label class="campo"><span>Valor de venta sin IVA</span><input type="number" step="0.01" min="0" class="num" name="valor_venta" value="${num(v.valor_venta)}" ${dis}></label>
          <label class="campo"><span>Cuenta que recibe la venta</span><input name="cuenta_contrapartida" list="af-ctas" value="${esc(v.cuenta_contrapartida || S.C.K.cuenta('CXC') || '')}" ${dis}></label>
          <label class="campo sat-ancho"><span>Observaciones</span><input name="observaciones" value="${esc(v.observaciones || '')}" ${dis}></label></div>
        <div data-calc>${x ? calcHtml({ costo: x.costo, dep: x.dep_acumulada, libros: x.valor_libros, resultado: x.resultado, depF: x.dep_fiscal_acumulada, resultadoF: x.resultado_fiscal, librosF: r2(num(x.costo) - num(x.dep_fiscal_acumulada)) }) : ''}</div>
        ${x && x.estado === 'ANULADA' ? `<p class="tk-aviso"><i class="ti ti-ban" aria-hidden="true"></i> Anulada: ${esc(x.motivo_anulacion || '')}</p>` : ''}
        <p class="af-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> La baja toma la depreciación aplicada hasta el mes anterior a su fecha. Para la SAT documenta la baja (acta notarial en destrucción u obsolescencia, denuncia en robo). La factura de la venta (con IVA) se emite en Facturación; aquí va el valor sin IVA.</p>
        <p class="acciones-form">${x ? `${btn('constancia', 'ti-printer', 'Constancia')}${x.estado === 'VIGENTE' ? btn('anular', 'ti-ban', 'Anular baja', '', 'secundario-sm rp-peligro') : ''}` : btn('guardar', 'ti-device-floppy', 'Dar de baja', '', 'primario-sm')}</p></form>
        ${listaAct(S.B, 'af-acts')}${datalistCuentas('af-ctas', S.C.lista)}`;
      function calcHtml(c) { return `<div class="af-res af-res-b"><div><small>Costo</small><b>${fmt.monto(c.costo)}</b></div><div><small>Dep. acumulada</small><b>${fmt.monto(c.dep)}</b></div><div><small>Valor en libros</small><b>${fmt.monto(c.libros)}</b></div><div class="${c.resultado < 0 ? 'af-neg' : 'af-pos'}"><small>${c.resultado < 0 ? 'Pérdida' : 'Ganancia'} contable</small><b>${fmt.monto(Math.abs(c.resultado))}</b></div><div><small>Libros fiscal</small><b>${fmt.monto(c.librosF)}</b></div><div class="${c.resultadoF < 0 ? 'af-neg' : 'af-pos'}"><small>${c.resultadoF < 0 ? 'Pérdida' : 'Ganancia'} fiscal (ISR)</small><b>${fmt.monto(Math.abs(c.resultadoF))}</b></div></div>`; }
    },
    alCambiar: (S, e) => {
      const f = e.target.closest('form.af-form'); if (!f || S.actual) return;
      const a = actDe(S.B, f.activo.value), box = f.querySelector('[data-calc]'); if (!a) { box.innerHTML = ''; return; }
      const c = calcBaja(S, a, f.fecha.value || fmt.hoy(), f.valor_venta.value);
      box.innerHTML = `${resumenAct(S, a, kFecha(f.fecha.value || fmt.hoy()) - 1)}<div class="af-res af-res-b"><div class="${c.resultado < 0 ? 'af-neg' : 'af-pos'}"><small>${c.resultado < 0 ? 'Pérdida' : 'Ganancia'} contable</small><b>${fmt.monto(Math.abs(c.resultado))}</b></div><div><small>Libros fiscal</small><b>${fmt.monto(c.librosF)}</b></div><div class="${c.resultadoF < 0 ? 'af-neg' : 'af-pos'}"><small>${c.resultadoF < 0 ? 'Pérdida' : 'Ganancia'} fiscal (ISR)</small><b>${fmt.monto(Math.abs(c.resultadoF))}</b></div></div>`;
    },
    acciones: {
      async guardar(S) {
        const f = S.cont.querySelector('form.af-form'), d = Object.fromEntries(new FormData(f).entries());
        const a = actDe(S.B, d.activo); if (!a) throw new Error('Elige el activo de la lista');
        if (a.estado === 'DADO DE BAJA') throw new Error('El activo ya está dado de baja');
        if (!d.fecha) throw new Error('Escribe la fecha de la baja');
        if (d.fecha < a.fecha_inicio_uso) throw new Error('La baja no puede ser antes del inicio de uso');
        if (!String(d.documento || '').trim()) throw new Error('Escribe el acta o documento que respalda la baja');
        if (d.motivo === 'VENTA' && !(num(d.valor_venta) > 0)) throw new Error('Escribe el valor de la venta');
        const k = kFecha(d.fecha);
        if (cerradoK(S.B, k)) throw new Error(`El mes de ${nomK(k)} está cerrado`);
        if (ultimaK(S.B) >= k) throw new Error(`La depreciación de ${nomK(ultimaK(S.B))} ya se aplicó: la baja debe ser de un mes posterior (o reversa la depreciación)`);
        const pend = pendienteAntes(S.B, a, d.fecha); if (pend != null) throw new Error(`Aplica primero la depreciación de ${nomK(pend)} (Procesos › Depreciación mensual)`);
        const c = calcBaja(S, a, d.fecha, d.valor_venta), t = S.B.tipo(a.tipo_id), C = S.C;
        if (!confirm(`¿Dar de baja ${a.codigo}? Valor en libros Q ${fmt.monto(c.libros)}, ${c.resultado < 0 ? 'pérdida' : 'ganancia'} Q ${fmt.monto(Math.abs(c.resultado))}.`)) return;
        const numero = await siguiente(S.sb, 'af_bajas', S.ctx.sel.loc);
        const venta = r2(d.valor_venta);
        const { data, error } = await S.sb.from('af_bajas').insert({ organizacion_id: S.ctx.sel.org, localidad_id: S.ctx.sel.loc, numero, activo_id: a.id, fecha: d.fecha, motivo: d.motivo, documento: d.documento.trim().toUpperCase(), comprador: d.comprador.trim().toUpperCase() || null, comprador_nit: d.comprador_nit.trim().toUpperCase() || null,
          valor_venta: venta, costo: c.costo, dep_acumulada: c.dep, valor_libros: c.libros, resultado: c.resultado, dep_fiscal_acumulada: c.depF, resultado_fiscal: c.resultadoF, cuenta_contrapartida: d.cuenta_contrapartida.trim() || null, observaciones: d.observaciones.trim() || null }).select().single();
        if (error) throw error;
        const u = await S.sb.from('af_activos').update({ estado: 'DADO DE BAJA', fecha_baja: d.fecha }).eq('id', a.id); if (u.error) throw u.error;
        let msg = `Baja ${numero} registrada`;
        try {
          const rev = Math.max(0, num(a.revaluacion));
          const p = await generarPartida(S.ctx, { fecha: d.fecha, descripcion: `Baja ${numero} de ${a.codigo} · ${a.descripcion} (${d.motivo.toLowerCase()})`, origen: 'BAJA DE ACTIVO', ref: data.id, monto: c.costo, lineas: [
            { cuenta: C.de(t, 'cuenta_dep_acum', 'DEPRECIACION_ACUM'), concepto: `Dep. acumulada ${a.codigo}`, debe: c.dep, haber: 0, falta: 'depreciación acumulada' },
            { cuenta: d.cuenta_contrapartida.trim(), concepto: `Venta ${a.codigo}${d.comprador ? ` a ${d.comprador}` : ''}`, debe: venta, haber: 0, falta: 'cuenta que recibe la venta' },
            { cuenta: C.K.cuenta('AF_PERDIDA_BAJA'), concepto: `Pérdida en baja de ${a.codigo}`, debe: c.resultado < 0 ? -c.resultado : 0, haber: 0, falta: 'pérdida en baja de activos' },
            { cuenta: C.de(t, 'cuenta_activo', 'ACTIVOS_FIJOS'), concepto: `Baja ${a.codigo}`, debe: 0, haber: c.costo, falta: 'costo del activo' },
            { cuenta: C.K.cuenta('AF_GANANCIA_BAJA'), concepto: `Ganancia en baja de ${a.codigo}`, debe: 0, haber: c.resultado > 0 ? c.resultado : 0, falta: 'ganancia en venta de activos' },
            { cuenta: C.de(t, 'cuenta_superavit', 'AF_SUPERAVIT'), concepto: `Superávit realizado ${a.codigo}`, debe: rev, haber: 0, falta: 'superávit por revaluación' },
            { cuenta: C.K.cuenta('UTILIDADES_ACUMULADAS'), concepto: `Superávit realizado ${a.codigo}`, debe: 0, haber: rev, falta: 'utilidades acumuladas' }] });
          await S.sb.from('af_bajas').update({ partida_id: p.id }).eq('id', data.id); msg += ` · partida PD-${p.numero}`;
        } catch (er) { msg += `. La partida no se generó: ${errorTxt(er)}`; }
        window.FIN.aviso(msg); S.nuevo = false; return S.cargar(data.id);
      },
      async anular(S) {
        const x = S.actual, k = kFecha(x.fecha); if (cerradoK(S.B, k)) throw new Error(`El mes de ${nomK(k)} está cerrado`);
        const m = prompt('Motivo de la anulación de la baja:'); if (!m) return;
        await anularPartida(S.ctx, x.partida_id, `Anulación de la baja ${x.numero}: ${m}`);
        let r = await S.sb.from('af_bajas').update({ estado: 'ANULADA', motivo_anulacion: m }).eq('id', x.id); if (r.error) throw r.error;
        r = await S.sb.from('af_activos').update({ estado: 'EN USO', fecha_baja: null }).eq('id', x.activo_id); if (r.error) throw r.error;
        window.FIN.aviso('Baja anulada: el activo vuelve a estar en uso'); return S.cargar();
      },
      async constancia(S) {
        const x = S.actual, a = S.B.activos.find((y) => y.id === x.activo_id);
        imprimir(`Constancia de baja ${x.numero}`, `<h1>Constancia de baja de activo No. ${x.numero}</h1><h2>Empresa: ${esc(empresaDe(S.ctx))} · Fecha: ${fmt.fechaDia(x.fecha)}</h2>
          <table>${[['Activo', nomAct(a)], ['Tipo', nomTipo(S.B, a?.tipo_id)], ['Serie / placa', [a?.serie, a?.placa].filter(Boolean).join(' / ')], ['Ubicación', nomUbi(S.B, a?.ubicacion_id)], ['Responsable', nomRes(S.B, a?.responsable_id)], ['Motivo', x.motivo], ['Acta o documento', x.documento || ''], ['Comprador / beneficiario', [x.comprador, x.comprador_nit].filter(Boolean).join(' · NIT ')],
            ['Costo', q(x.costo)], ['Depreciación acumulada', q(x.dep_acumulada)], ['Valor en libros', q(x.valor_libros)], ['Valor de venta (sin IVA)', q(x.valor_venta)], [x.resultado < 0 ? 'Pérdida contable' : 'Ganancia contable', q(Math.abs(x.resultado))], [x.resultado_fiscal < 0 ? 'Pérdida fiscal' : 'Ganancia fiscal', q(Math.abs(x.resultado_fiscal))], ['Estado', x.estado], ['Observaciones', x.observaciones || '']].map(([k, v]) => `<tr><th style="width:32%;text-align:left">${esc(k)}</th><td>${esc(String(v))}</td></tr>`).join('')}</table>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:40px;margin-top:70px;text-align:center"><div style="border-top:1px solid #000;padding-top:4px">Responsable del activo</div><div style="border-top:1px solid #000;padding-top:4px">Contabilidad</div><div style="border-top:1px solid #000;padding-top:4px">Autorizado por</div></div>`, { locId: S.ctx.sel.loc });
      }
    },
    exportar: (S) => ({ columnas: [col('No.', 'texto', 6), col('Fecha', 'texto', 11), col('Activo', 'texto', 36), col('Motivo', 'texto', 14), col('Documento', 'texto', 18), col('Costo', 'monto', 13), col('Dep. acum.', 'monto', 13), col('Libros', 'monto', 13), col('Venta', 'monto', 12), col('Resultado', 'monto', 13), col('Estado', 'texto', 9)],
      filas: S.filas.map((r) => ({ valores: [String(r.numero), fmt.fechaDia(r.fecha), nomAct(S.B.activos.find((a) => a.id === r.activo_id)), r.motivo, r.documento || '', num(r.costo), num(r.dep_acumulada), num(r.valor_libros), num(r.valor_venta), num(r.resultado), r.estado] })) }) });

  // ===================== Traslados =====================
  window.PANTALLAS['af-traslados'] = (cont) => registro(cont, { titulo: 'Traslados de activos', icono: 'ti-arrows-exchange', tabla: 'af_traslados', nuevoTxt: 'Nuevo traslado',
    kpis: (S) => { const ids = new Set(S.filas.map((r) => r.activo_id)), d = (t, xs) => detRegs(S, t, xs, [['Ubicación', 'texto', (r) => nomUbi(S.B, r.ubicacion_nueva_id)], ['Responsable', 'texto', (r) => nomRes(S.B, r.responsable_nuevo_id)], ['Motivo', 'texto', (r) => r.motivo || '']]);
      const vig = S.filas.filter((r) => r.estado === 'VIGENTE'), anu = S.filas.filter((r) => r.estado !== 'VIGENTE');
      return [['Traslados', vig.length, '', d('Traslados', vig)], ['Activos', ids.size, '', detActivos(S.B, 'Activos', S.B.activos.filter((a) => ids.has(a.id)), kFecha(S.f.hasta))], ['Anulados', anu.length, '', d('Anulados', anu)]]; },
    ficha: (S, x) => {
      const a = x ? S.B.activos.find((y) => y.id === x.activo_id) : null, v = x || { fecha: fmt.hoy() }, dis = x ? 'disabled' : '';
      const de = (lst, id, txt) => (id ? txt(lst.find((y) => y.id === id) || {}) : '—');
      return `<form class="af-form" novalidate><div class="cl-banda">${x ? `Traslado ${x.numero} · ${esc(nomAct(a))} ${marca(x.estado)}` : 'Nuevo traslado'}</div>
        <div class="sat-g">${campoAct(S, x)}<label class="campo"><span>Fecha *</span><input type="date" name="fecha" value="${v.fecha}" ${dis}></label></div>
        <div data-calc>${a ? resumenAct(S, a, kFecha(v.fecha)) : ''}</div>
        <div class="af-tras"><div><h4 class="af-h"><i class="ti ti-arrow-big-right-lines" aria-hidden="true"></i> Pasa a</h4><div class="sat-g af-g3">
          <label class="campo"><span>Ubicación</span><select name="ubicacion_nueva_id" ${dis}>${opt(S.B.ubicaciones.filter((y) => y.activo || y.id === v.ubicacion_nueva_id), v.ubicacion_nueva_id, 'id', (y) => y.nombre, '— Sin cambio —')}</select></label>
          <label class="campo"><span>Responsable</span><select name="responsable_nuevo_id" ${dis}>${opt(S.B.responsables.filter((y) => y.activo || y.id === v.responsable_nuevo_id), v.responsable_nuevo_id, 'id', (y) => y.nombre, '— Sin cambio —')}</select></label>
          <label class="campo"><span>Centro de costo</span><select name="centro_nuevo_id" ${dis}>${opt(S.B.centros.filter((y) => y.vigente !== false || y.id === v.centro_nuevo_id), v.centro_nuevo_id, 'id', (y) => `${y.codigo} · ${y.nombre}`, '— Sin cambio —')}</select></label></div></div></div>
        ${x ? `<p class="pr-guia">Antes: ${esc(de(S.B.ubicaciones, x.ubicacion_anterior_id, (y) => y.nombre || ''))} · ${esc(de(S.B.responsables, x.responsable_anterior_id, (y) => y.nombre || ''))} · ${esc(nomCen(S.B, x.centro_anterior_id) || '—')}</p>` : ''}
        <label class="campo"><span>Motivo</span><input name="motivo" value="${esc(v.motivo || '')}" ${dis}></label>
        <p class="acciones-form">${x ? `${btn('constancia', 'ti-printer', 'Constancia de traslado')}${x.estado === 'VIGENTE' ? btn('anular', 'ti-ban', 'Anular', '', 'secundario-sm rp-peligro') : ''}` : btn('guardar', 'ti-device-floppy', 'Registrar traslado', '', 'primario-sm')}</p></form>${listaAct(S.B, 'af-acts')}`;
    },
    alCambiar: (S, e) => { const f = e.target.closest('form.af-form'); if (!f || S.actual || e.target.name !== 'activo') return; const a = actDe(S.B, f.activo.value); f.querySelector('[data-calc]').innerHTML = a ? resumenAct(S, a, kFecha(f.fecha.value || fmt.hoy())) : ''; },
    acciones: {
      async guardar(S) {
        const f = S.cont.querySelector('form.af-form'), d = Object.fromEntries(new FormData(f).entries());
        const a = actDe(S.B, d.activo); if (!a) throw new Error('Elige el activo de la lista');
        if (a.estado === 'DADO DE BAJA') throw new Error('El activo está dado de baja');
        if (!d.fecha) throw new Error('Escribe la fecha');
        if (cerradoK(S.B, kFecha(d.fecha))) throw new Error(`El mes de ${nomK(kFecha(d.fecha))} está cerrado`);
        const un = Number(d.ubicacion_nueva_id) || null, rn = Number(d.responsable_nuevo_id) || null, cn = Number(d.centro_nuevo_id) || null;
        if ((!un || un === a.ubicacion_id) && (!rn || rn === a.responsable_id) && (!cn || cn === a.centro_costo_id)) throw new Error('Elige una ubicación, responsable o centro de costo distinto al actual');
        const numero = await siguiente(S.sb, 'af_traslados', S.ctx.sel.loc);
        const { data, error } = await S.sb.from('af_traslados').insert({ organizacion_id: S.ctx.sel.org, localidad_id: S.ctx.sel.loc, numero, activo_id: a.id, fecha: d.fecha, ubicacion_anterior_id: a.ubicacion_id, ubicacion_nueva_id: un || a.ubicacion_id, responsable_anterior_id: a.responsable_id, responsable_nuevo_id: rn || a.responsable_id,
          centro_anterior_id: a.centro_costo_id, centro_nuevo_id: cn || a.centro_costo_id, motivo: d.motivo.trim().toUpperCase() || null }).select().single();
        if (error) throw error;
        const u = await S.sb.from('af_activos').update({ ubicacion_id: un || a.ubicacion_id, responsable_id: rn || a.responsable_id, centro_costo_id: cn || a.centro_costo_id }).eq('id', a.id); if (u.error) throw u.error;
        window.FIN.aviso(`Traslado ${numero} registrado`); S.nuevo = false; return S.cargar(data.id);
      },
      async anular(S) {
        const x = S.actual;
        const { data: post } = await S.sb.from('af_traslados').select('id').eq('activo_id', x.activo_id).eq('estado', 'VIGENTE').gt('id', x.id).limit(1);
        if (post?.length) throw new Error('El activo tiene un traslado posterior: anula primero ese');
        if (!confirm(`¿Anular el traslado ${x.numero}? El activo regresa a su ubicación, responsable y centro anteriores.`)) return;
        let r = await S.sb.from('af_traslados').update({ estado: 'ANULADO' }).eq('id', x.id); if (r.error) throw r.error;
        r = await S.sb.from('af_activos').update({ ubicacion_id: x.ubicacion_anterior_id, responsable_id: x.responsable_anterior_id, centro_costo_id: x.centro_anterior_id }).eq('id', x.activo_id); if (r.error) throw r.error;
        window.FIN.aviso('Traslado anulado'); return S.cargar();
      },
      async constancia(S) {
        const x = S.actual, a = S.B.activos.find((y) => y.id === x.activo_id);
        imprimir(`Constancia de traslado ${x.numero}`, `<h1>Constancia de traslado de activo No. ${x.numero}</h1><h2>Empresa: ${esc(empresaDe(S.ctx))} · Fecha: ${fmt.fechaDia(x.fecha)}</h2>
          <table><tr><th style="text-align:left">Activo</th><td colspan="2">${esc(nomAct(a))} · ${esc([a?.marca, a?.modelo, a?.serie].filter(Boolean).join(' · '))}</td></tr><tr><th></th><th>Entrega</th><th>Recibe</th></tr>
          <tr><th style="text-align:left">Ubicación</th><td>${esc(nomUbi(S.B, x.ubicacion_anterior_id))}</td><td>${esc(nomUbi(S.B, x.ubicacion_nueva_id))}</td></tr><tr><th style="text-align:left">Responsable</th><td>${esc(nomRes(S.B, x.responsable_anterior_id))}</td><td>${esc(nomRes(S.B, x.responsable_nuevo_id))}</td></tr>
          <tr><th style="text-align:left">Centro de costo</th><td>${esc(nomCen(S.B, x.centro_anterior_id))}</td><td>${esc(nomCen(S.B, x.centro_nuevo_id))}</td></tr><tr><th style="text-align:left">Motivo</th><td colspan="2">${esc(x.motivo || '')}</td></tr></table>
          <p>El responsable que recibe declara recibir el activo descrito en buen estado y se hace responsable de su custodia y buen uso.</p>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:40px;margin-top:70px;text-align:center"><div style="border-top:1px solid #000;padding-top:4px">Entrega<br>${esc(nomRes(S.B, x.responsable_anterior_id))}</div><div style="border-top:1px solid #000;padding-top:4px">Recibe<br>${esc(nomRes(S.B, x.responsable_nuevo_id))}</div><div style="border-top:1px solid #000;padding-top:4px">Vo. Bo.</div></div>`, { locId: S.ctx.sel.loc });
      }
    },
    exportar: (S) => ({ columnas: [col('No.', 'texto', 6), col('Fecha', 'texto', 11), col('Activo', 'texto', 34), col('De ubicación', 'texto', 20), col('A ubicación', 'texto', 20), col('De responsable', 'texto', 22), col('A responsable', 'texto', 22), col('Motivo', 'texto', 24), col('Estado', 'texto', 9)],
      filas: S.filas.map((r) => ({ valores: [String(r.numero), fmt.fechaDia(r.fecha), nomAct(S.B.activos.find((a) => a.id === r.activo_id)), nomUbi(S.B, r.ubicacion_anterior_id), nomUbi(S.B, r.ubicacion_nueva_id), nomRes(S.B, r.responsable_anterior_id), nomRes(S.B, r.responsable_nuevo_id), r.motivo || '', r.estado] })) }) });

  // ===================== Revaluaciones =====================
  window.PANTALLAS['af-revaluaciones'] = (cont) => registro(cont, { titulo: 'Revaluaciones', icono: 'ti-trending-up', tabla: 'af_revaluaciones', nuevoTxt: 'Nueva revaluación', colLista: ['Diferencia', (r) => r.diferencia],
    kpis: (S) => { const v = S.filas.filter((r) => r.estado === 'VIGENTE'); const d = (t, xs, s = 1) => detRegs(S, t, xs, [['Valor en libros Q', 'monto', (r) => r2(r.valor_libros)], ['Avalúo Q', 'monto', (r) => r2(r.valor_avaluo)], ['Diferencia Q', 'monto', (r) => s * r2(r.diferencia)]]);
      return [['Revaluaciones', v.length, '', d('Revaluaciones', v)], ['Aumentos', q(sum(v.filter((r) => r.diferencia > 0).map((r) => r.diferencia))), 'ec-fin', d('Aumentos', v.filter((r) => r.diferencia > 0))], ['Disminuciones', q(sum(v.filter((r) => r.diferencia < 0).map((r) => -r.diferencia))), '', d('Disminuciones', v.filter((r) => r.diferencia < 0), -1)]]; },
    ficha: (S, x) => {
      const a = x ? S.B.activos.find((y) => y.id === x.activo_id) : null, v = x || { fecha: fmt.hoy() }, dis = x ? 'disabled' : '';
      return `<form class="af-form" novalidate><div class="cl-banda">${x ? `Revaluación ${x.numero} · ${esc(nomAct(a))} ${marca(x.estado)}` : 'Nueva revaluación'}</div>
        <div class="sat-g">${campoAct(S, x)}<label class="campo"><span>Fecha del avalúo *</span><input type="date" name="fecha" value="${v.fecha}" ${dis}></label>
          <label class="campo"><span>Valor del avalúo *</span><input type="number" step="0.01" min="0" class="num" name="valor_avaluo" value="${x ? num(x.valor_avaluo) : ''}" ${dis}></label>
          <label class="campo"><span>Vida útil restante (meses)</span><input type="number" min="1" name="vida_restante_meses" value="${x?.vida_restante_meses || ''}" placeholder="La que queda" ${dis}></label>
          <label class="campo"><span>Perito valuador</span><input name="perito" value="${esc(v.perito || '')}" ${dis}></label><label class="campo"><span>Documento del avalúo</span><input name="documento" value="${esc(v.documento || '')}" ${dis}></label>
          <label class="campo sat-ancho"><span>Observaciones</span><input name="observaciones" value="${esc(v.observaciones || '')}" ${dis}></label></div>
        <div data-calc>${x ? `<div class="af-res af-res-b"><div><small>Valor en libros</small><b>${fmt.monto(x.valor_libros)}</b></div><div><small>Avalúo</small><b>${fmt.monto(x.valor_avaluo)}</b></div><div class="${x.diferencia < 0 ? 'af-neg' : 'af-pos'}"><small>${x.diferencia < 0 ? 'Disminución (a resultados)' : 'Superávit por revaluación'}</small><b>${fmt.monto(Math.abs(x.diferencia))}</b></div></div>` : ''}</div>
        ${x && x.estado === 'ANULADA' ? `<p class="tk-aviso"><i class="ti ti-ban" aria-hidden="true"></i> Anulada: ${esc(x.motivo_anulacion || '')}</p>` : ''}
        <p class="af-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> NIC 16: el aumento va al superávit por revaluación (patrimonio) y la disminución a resultados. Desde el mes siguiente la depreciación contable se calcula sobre el valor revaluado y la vida restante. La revaluación no cambia la base fiscal: su depreciación no es deducible para el ISR.</p>
        <p class="acciones-form">${x ? (x.estado === 'VIGENTE' ? btn('anular', 'ti-ban', 'Anular', '', 'secundario-sm rp-peligro') : '') : btn('guardar', 'ti-device-floppy', 'Registrar revaluación', '', 'primario-sm')}</p></form>${listaAct(S.B, 'af-acts', (a) => a.estado !== 'DADO DE BAJA')}`;
    },
    alCambiar: (S, e) => {
      const f = e.target.closest('form.af-form'); if (!f || S.actual) return;
      const a = actDe(S.B, f.activo.value), box = f.querySelector('[data-calc]'); if (!a) { box.innerHTML = ''; return; }
      const k = kFecha(f.fecha.value || fmt.hoy()), s = situacion(a, S.B.L, k), dif = r2(num(f.valor_avaluo.value) - s.libros);
      if (e.target.name === 'activo' && !f.vida_restante_meses.value) f.vida_restante_meses.placeholder = `${Math.max(1, num(a.vida_util_meses) - s.consumidos)} (la que queda)`;
      box.innerHTML = `${resumenAct(S, a, k)}${f.valor_avaluo.value ? `<div class="af-res af-res-b"><div class="${dif < 0 ? 'af-neg' : 'af-pos'}"><small>${dif < 0 ? 'Disminución (a resultados)' : 'Superávit por revaluación'}</small><b>${fmt.monto(Math.abs(dif))}</b></div></div>` : ''}`;
    },
    acciones: {
      async guardar(S) {
        const f = S.cont.querySelector('form.af-form'), d = Object.fromEntries(new FormData(f).entries());
        const a = actDe(S.B, d.activo); if (!a) throw new Error('Elige el activo de la lista');
        if (!d.fecha || d.valor_avaluo === '') throw new Error('Escribe la fecha y el valor del avalúo');
        const k = kFecha(d.fecha);
        if (cerradoK(S.B, k)) throw new Error(`El mes de ${nomK(k)} está cerrado`);
        if (ultimaK(S.B) > k) throw new Error(`Ya se aplicó la depreciación de ${nomK(ultimaK(S.B))}: la revaluación debe ser de ese mes o posterior`);
        const pend = pendienteAntes(S.B, a, d.fecha); if (pend != null) throw new Error(`Aplica primero la depreciación de ${nomK(pend)}`);
        const s = situacion(a, S.B.L, k), dif = r2(num(d.valor_avaluo) - s.libros);
        if (!dif) throw new Error('El avalúo es igual al valor en libros: no hay nada que revaluar');
        const restante = Math.round(num(d.vida_restante_meses)) || Math.max(1, num(a.vida_util_meses) - s.consumidos);
        if (!confirm(`¿Registrar la revaluación de ${a.codigo}? ${dif > 0 ? 'Superávit' : 'Disminución'} Q ${fmt.monto(Math.abs(dif))}; vida restante ${restante} meses.`)) return;
        const numero = await siguiente(S.sb, 'af_revaluaciones', S.ctx.sel.loc);
        const { data, error } = await S.sb.from('af_revaluaciones').insert({ organizacion_id: S.ctx.sel.org, localidad_id: S.ctx.sel.loc, numero, activo_id: a.id, fecha: d.fecha, valor_libros: s.libros, valor_avaluo: r2(d.valor_avaluo), diferencia: dif, vida_restante_meses: restante, vida_anterior_meses: a.vida_util_meses,
          perito: d.perito.trim().toUpperCase() || null, documento: d.documento.trim().toUpperCase() || null, observaciones: d.observaciones.trim() || null }).select().single();
        if (error) throw error;
        // La vida nueva cuenta los meses ya transcurridos al cierre del mes del avalúo más la vida restante.
        const u = await S.sb.from('af_activos').update({ revaluacion: r2(num(a.revaluacion) + dif), vida_util_meses: Math.max(1, transcurridos(a, k) + 1 + restante) }).eq('id', a.id); if (u.error) throw u.error;
        let msg = `Revaluación ${numero} registrada`;
        try {
          const t = S.B.tipo(a.tipo_id), C = S.C, ab = Math.abs(dif);
          const p = await generarPartida(S.ctx, { fecha: d.fecha, descripcion: `Revaluación ${numero} de ${a.codigo} · ${a.descripcion}`, origen: 'REVALUACIÓN DE ACTIVO', ref: data.id, monto: ab, lineas: dif > 0
            ? [{ cuenta: C.de(t, 'cuenta_activo', 'ACTIVOS_FIJOS'), concepto: `Revaluación ${a.codigo}`, debe: ab, haber: 0, falta: 'costo del activo' }, { cuenta: C.de(t, 'cuenta_superavit', 'AF_SUPERAVIT'), concepto: `Superávit por revaluación ${a.codigo}`, debe: 0, haber: ab, falta: 'superávit por revaluación' }]
            : [{ cuenta: C.K.cuenta('AF_PERDIDA_BAJA'), concepto: `Disminución por revaluación ${a.codigo}`, debe: ab, haber: 0, falta: 'pérdida en activos' }, { cuenta: C.de(t, 'cuenta_activo', 'ACTIVOS_FIJOS'), concepto: `Revaluación ${a.codigo}`, debe: 0, haber: ab, falta: 'costo del activo' }] });
          await S.sb.from('af_revaluaciones').update({ partida_id: p.id }).eq('id', data.id); msg += ` · partida PD-${p.numero}`;
        } catch (er) { msg += `. La partida no se generó: ${errorTxt(er)}`; }
        window.FIN.aviso(msg); S.nuevo = false; return S.cargar(data.id);
      },
      async anular(S) {
        const x = S.actual, k = kFecha(x.fecha), a = S.B.activos.find((y) => y.id === x.activo_id);
        if (cerradoK(S.B, k)) throw new Error(`El mes de ${nomK(k)} está cerrado`);
        if ((S.B.L.get(x.activo_id) || []).some((l) => l.k > k)) throw new Error('Ya se aplicó depreciación después de la revaluación: reversa primero esos meses');
        const m = prompt('Motivo de la anulación:'); if (!m) return;
        await anularPartida(S.ctx, x.partida_id, `Anulación de la revaluación ${x.numero}: ${m}`);
        let r = await S.sb.from('af_revaluaciones').update({ estado: 'ANULADA', motivo_anulacion: m }).eq('id', x.id); if (r.error) throw r.error;
        r = await S.sb.from('af_activos').update({ revaluacion: r2(num(a.revaluacion) - num(x.diferencia)), vida_util_meses: x.vida_anterior_meses || a.vida_util_meses }).eq('id', a.id); if (r.error) throw r.error;
        window.FIN.aviso('Revaluación anulada'); return S.cargar();
      }
    },
    exportar: (S) => ({ columnas: [col('No.', 'texto', 6), col('Fecha', 'texto', 11), col('Activo', 'texto', 36), col('Libros', 'monto', 14), col('Avalúo', 'monto', 14), col('Diferencia', 'monto', 14), col('Vida restante', 'numero', 10), col('Perito', 'texto', 22), col('Estado', 'texto', 9)],
      filas: S.filas.map((r) => ({ valores: [String(r.numero), fmt.fechaDia(r.fecha), nomAct(S.B.activos.find((a) => a.id === r.activo_id)), num(r.valor_libros), num(r.valor_avaluo), num(r.diferencia), num(r.vida_restante_meses), r.perito || '', r.estado] })) }) });
})();
