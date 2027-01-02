// Administración de Cultivos (scripts 728 a 731): motor (window.CUL), tablero de producción, lotes y labores de campo.
//   Todo parte del «día cero»: la fecha real de trasplante o, si no se ha hecho, la planeada.
//   CUL.base lee lo de la empresa; CUL.etapa y CUL.alertas calculan en qué etapa va cada lote y qué hay que atender.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, aviso, hoy, sumaDias, diasEntre } = C;
  const G = 'Administración de Cultivos', MOD = 'cultivo';
  const dia = (f) => (f ? fmt.fechaDia(String(f).slice(0, 10)) : ''), ent = (n) => Math.round(num(n)).toLocaleString('es-GT'), dec = (n, d = 2) => num(n).toLocaleString('es-GT', { maximumFractionDigits: d });
  const SIGLAS = [['maga', 'MAGA'], ['duca', 'DUCA'], ['ph', 'pH'], ['cm', 'cm'], ['°c', '°C'], ['cc', 'cc'], ['ej', 'EJ'], ['iva', 'IVA'], ['bpa', 'BPA'], ['pipaa', 'PIPAA'], ['ee. uu.', 'EE. UU.'], ['cfr', 'CFR'], ['aphis', 'APHIS'], ['cao', 'CaO'], ['mgo', 'MgO'], ['usd', 'USD'], ['a. g.', 'A. G.'], ['estados unidos', 'Estados Unidos'], ['el salvador', 'El Salvador'], ['guatemala', 'Guatemala']];
  // Los datos se guardan en mayúsculas; en la pantalla se leen mejor como oración.
  const cap = (s) => { let t = String(s || ''); if (t !== t.toUpperCase()) return t; t = t.toLowerCase(); t = t.charAt(0).toUpperCase() + t.slice(1); SIGLAS.forEach(([a, b]) => { t = t.replace(new RegExp(`(^|[^a-záéíóúñ°])${a}(?![a-záéíóúñ])`, 'gi'), (m, x) => x + b); }); return t.replace(/ · [a-záéíóúñ]/g, (m) => m.toUpperCase()).replace(/(^|[^a-záéíóúñ])[a-z]{1,4}\d{0,4}-\d/g, (m) => m.toUpperCase()); };
  // Lugares: cada palabra con mayúscula inicial.
  const lugar = (s) => cap(s).replace(/(^| )([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase());
  const falta = (e) => (['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code) && /cul_/.test(e.message || '') ? new Error('Falta instalar los scripts 728 a 731 (Administración de Cultivos) en Supabase.') : e);
  const rpc = (ctx, fn, p) => C.rpc(ctx, fn, p).catch((e) => { throw falta(e); });
  const leer = (ctx, t, orden = 'id', filtro) => C.leerTodo(() => { const q = ctx.sb.from(t).select('*').eq('localidad_id', ctx.sel.loc).order(orden).order('id'); return filtro ? filtro(q) : q; }).then((xs) => window.CUL.VISTA.filtra(ctx, t, xs)).catch((e) => { throw falta(e); });
  const pantalla = (cont, op) => { const V = window.CUL.VISTA, ctx = C.pantalla(cont, { grupo: G, ...V.prepara(op) }); V.activa(ctx); ctx.ed = !!window.FIN.puedeEditarModulo?.(MOD); return ctx; };
  const chip = (t, c = '') => `<span class="cul-et ${c}">${esc(t)}</span>`;
  const ibtn = (a, id, t, i, cls = '') => `<button type="button" class="icono-boton ${cls}" data-a="${a}" data-i="${id}" title="${t}" aria-label="${t}">${icono(i)}</button>`;
  const ir = (p, id) => { location.hash = `#/${MOD}/${p}${id ? `/${id}` : ''}`; };
  const deRuta = () => Number(location.hash.split('/')[3]) || null;
  const SIS = [['CAMPO ABIERTO', 'Campo abierto'], ['MACROTÚNEL', 'Macrotúnel'], ['INVERNADERO', 'Invernadero']], RUTAS = [['SEMILLA', 'Semilla (bandeja)'], ['ESQUEJE', 'Esqueje (cutting)']];
  const RUBROS = ['MANO DE OBRA', 'INSUMOS', 'MATERIAL DE SIEMBRA', 'FITOSANITARIOS', 'FERTILIZANTES', 'SANITIZACIÓN E INOCUIDAD', 'RIEGO Y ENERGÍA', 'EMPAQUE', 'TRANSPORTE', 'EXPORTACIÓN', 'OTROS'], TIPOS = [['LABOR', 'Labor'], ['RIEGO', 'Riego'], ['NUTRICIÓN', 'Nutrición'], ['REVISIÓN', 'Revisión'], ['COSECHA', 'Cosecha'], ['ENVÍO', 'Envío']];

  // ---------------- Datos ----------------
  async function base(ctx, { cerrados } = {}) {
    const h = hoy(), act = (q) => (cerrados ? q.neq('estado', 'ANULADO') : q.eq('estado', 'ACTIVO'));
    const [etapas, par, fincas, variedades, plagas, fitos, lotes, labores, med, mon, apl, emb, reqs, frio, cierres, ctrlB, ctrl, ferts, fert, plan, ciclo, viveros] = await Promise.all([
      leer(ctx, 'cul_etapas', 'numero'), leer(ctx, 'cul_parametros'), leer(ctx, 'cul_fincas', 'codigo'), leer(ctx, 'cul_variedades', 'codigo'), leer(ctx, 'cul_plagas', 'codigo'), leer(ctx, 'cul_fitosanitarios', 'codigo'),
      leer(ctx, 'cul_lotes_resumen', 'codigo', act), leer(ctx, 'cul_labores', 'fecha_plan', (q) => q.neq('estado', 'OMITIDA')), leer(ctx, 'cul_mediciones', 'fecha', (q) => q.gte('fecha', sumaDias(h, -15))), leer(ctx, 'cul_monitoreos', 'fecha', (q) => q.gte('fecha', sumaDias(h, -15))),
      leer(ctx, 'cul_aplicaciones', 'fecha', (q) => q.eq('estado', 'VIGENTE')), leer(ctx, 'cul_embarques', 'numero', (q) => q.neq('estado', 'ANULADO')), leer(ctx, 'cul_embarque_requisitos', 'orden'), leer(ctx, 'cul_temperaturas', 'momento', (q) => q.gte('momento', `${sumaDias(h, -4)}T00:00:00`)), leer(ctx, 'cul_lotes_resumen', 'codigo', (q) => q.eq('estado', 'CERRADO').eq('es_ejemplo', false)),
      leer(ctx, 'cul_controles_base', 'codigo'), leer(ctx, 'cul_controles', 'fecha', (q) => q.eq('estado', 'VIGENTE')), leer(ctx, 'cul_fertilizantes', 'codigo'), leer(ctx, 'cul_fertilizaciones', 'fecha', (q) => q.eq('estado', 'VIGENTE')), leer(ctx, 'cul_plan_nutricion', 'etapa'), leer(ctx, 'cul_lote_ciclo', 'lote_id').catch(() => []), leer(ctx, 'cul_viveros', 'codigo').catch(() => [])]);
    // Procedencia de los pilones y duración propia del lote (script 738).
    [...lotes, ...cierres].forEach((l) => { const c = ciclo.find((x) => x.lote_id === l.id); Object.assign(l, { dias_extra: num(c?.dias_extra), ciclo_meses: c?.ciclo_meses ?? null, procedencia: c?.procedencia || 'PROPIA', vivero_id: c?.vivero_id ?? null }); });
    return { h, etapas, par: par[0] || {}, fincas, variedades, plagas, fitos, lotes, labores, med, mon, apl, emb, reqs, frio, cierres, ctrlB, ctrl, ferts, fert, plan, viveros, listo: etapas.length === 8 };
  }
  const lab = (B, l) => (B._l ||= Map.groupBy ? Map.groupBy(B.labores, (x) => x.lote_id) : B.labores.reduce((m, x) => m.set(x.lote_id, [...(m.get(x.lote_id) || []), x]), new Map())).get(l.id) || [];
  const ultimo = (xs, id) => xs.filter((x) => x.lote_id === id).at(-1);

  // ---------------- Motor de etapas ----------------
  const ddt = (B, l, f = B.h) => diasEntre(l.dia_cero, f);
  // En un ciclo largo la cosecha dura más y la poscosecha empieza después.
  const extra = (l, n) => (n === 8 ? num(l.dias_extra) : 0), inicio = (l, e) => (e.numero === 1 ? l.fecha_siembra : sumaDias(l.dia_cero, e.dia_inicio + extra(l, e.numero))), fin = (l, e) => sumaDias(l.dia_cero, e.dia_fin + (e.numero >= 7 ? num(l.dias_extra) : 0));
  function etapa(B, l, f = B.h) {
    if (l.estado === 'CERRADO') return 9;
    const d = ddt(B, l, f), n = Math.max(1, ...B.etapas.filter((e) => e.numero > 1 && e.dia_inicio + extra(l, e.numero) <= d).map((e) => e.numero));
    return l.trasplante_real ? n : Math.min(n, 3);
  }
  const etapaEn = (B, l, f) => Math.min(8, etapa(B, { ...l, estado: 'ACTIVO' }, f)); // fase en que estaba ese día
  const datoEt = (B, n) => B.etapas[Math.min(n, 8) - 1];
  function avance(B, l) { const n = etapa(B, l); if (n > 8) return 100; const e = datoEt(B, n), a = inicio(l, e), t = diasEntre(a, fin(l, e)) || 1; return Math.max(0, Math.min(100, Math.round((diasEntre(a, B.h) / t) * 100))); }
  const cosechaEl = (B, l) => sumaDias(l.dia_cero, B.etapas[6].dia_inicio), diaTxt = (B, l) => { const d = ddt(B, l); return l.estado === 'CERRADO' ? `Cerrado el ${dia(l.fecha_cierre)}` : B.h < l.fecha_siembra ? `Inicia el ${dia(l.fecha_siembra)}` : d < 0 ? `Trasplante en ${-d} ${d === -1 ? 'día' : 'días'}` : l.trasplante_real ? `Día ${d} desde el trasplante` : 'Trasplante por confirmar'; };
  const atrasadas = (B, l) => lab(B, l).filter((x) => x.estado === 'PENDIENTE' && x.fecha_plan < B.h);
  const diasT = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
  // Rendimiento por m² de los lotes ya cerrados con la misma variedad y sistema: mejora la estimación de los nuevos.
  function aprendido(B, v, sis) { const xs = B.cierres.filter((l) => l.variedad_id === v && l.sistema === sis && num(l.area_m2) > 0); return xs.length ? { n: xs.length, kg: r2(xs.reduce((t, l) => t + num(l.kg_cortado), 0) / xs.reduce((t, l) => t + num(l.area_m2), 0)), costo: r2(xs.reduce((t, l) => t + num(l.costo), 0) / xs.reduce((t, l) => t + num(l.area_m2), 0)) } : null; }

  // ---------------- Clima ----------------
  // Déficit de presión de vapor (kPa) y grados día con base de 10 °C.
  const media = (m) => (m.temp_max != null && m.temp_min != null ? (num(m.temp_max) + num(m.temp_min)) / 2 : null);
  const dpv = (m) => { const t = media(m); return t == null || m.humedad == null ? null : r2(0.6108 * Math.exp((17.27 * t) / (t + 237.3)) * (1 - num(m.humedad) / 100)); };
  const gdd = (xs) => r2(xs.reduce((t, m) => t + Math.max(0, (media(m) ?? 10) - 10), 0));
  // Riesgos del clima de un lote: [prioridad, título, qué hacer].
  function riesgos(B, l, xs) {
    const m = xs.at(-1), r = [], p = B.par; if (!m || diasEntre(m.fecha, B.h) > 3) return r;
    if (m.temp_min != null && num(m.temp_min) <= num(p.helada_c ?? 2)) r.push([0, `Riesgo de helada: ${dec(m.temp_min, 1)} °C`, 'Cerrar túneles, cubrir las plantas y regar de noche.']);
    const hum = xs.filter((x) => diasEntre(x.fecha, B.h) <= 3 && num(x.humedad) >= 90 && num(x.temp_min) >= 10).length;
    if (hum >= 2) r.push([0, 'Clima favorable para el tizón tardío', `${hum} días con humedad de 90 % o más y mínima sobre 10 °C. Revisar el follaje, ventilar y decidir la aplicación preventiva.`]);
    const v = dpv(m), n = etapa(B, l); if (v != null && n > 1 && v < 0.4) r.push([1, `Aire muy húmedo: déficit de vapor de ${dec(v)} kPa`, 'Ventilar y evitar el riego por la tarde.']); if (v != null && v > 1.6) r.push([1, `Aire muy seco: déficit de vapor de ${dec(v)} kPa`, 'Regar en turnos cortos y usar malla sombra.']);
    if (num(m.lluvia_mm) > num(p.lluvia_max ?? 40)) r.push([1, `Lluvia fuerte: ${dec(m.lluvia_mm, 1)} mm`, 'Revisar drenajes y reponer los fertilizantes lavados.']);
    if (num(m.viento_kmh) > num(p.viento_max ?? 40)) r.push([1, `Viento de ${dec(m.viento_kmh, 0)} km/h`, 'Revisar túneles, tutores y no aplicar productos.']);
    return r;
  }

  // ---------------- Controles sanitarios ----------------
  // Estado de cada control según la categoría del Acuerdo Gubernativo 72-2003 y su último registro.
  const EST = { 'NO CUMPLE': ['r', 'No cumple'], VENCIDO: ['r', 'Vencido'], 'SIN REGISTRO': ['a', 'Sin registro'], 'POR VENCER': ['a', 'Por vencer'], 'AL DÍA': ['v', 'Al día'], OPCIONAL: ['', 'Cuando aplique'] };
  const CATM = [['A', 'A · Exportadores'], ['B', 'B · Hoteles, supermercados y restaurantes'], ['C', 'C · Mayoreo'], ['D', 'D · Pequeños productores']];
  function controles(B) {
    const k = `cat_${String(B.par.categoria_maga || 'A').toLowerCase()}`, r = [], fs = B.fincas.filter((f) => f.activo);
    const de = (b, xs, x) => {
      const u = xs.at(-1), v = u ? u.vence || (b.frecuencia_dias > 0 ? sumaDias(u.fecha, b.frecuencia_dias) : null) : null, av = b.frecuencia_dias > 0 ? Math.min(7, Math.floor(b.frecuencia_dias / 4)) : 30;
      r.push({ id: `${b.id}|${x.q || ''}`, b, u, v, exige: b[k] === 'SÍ', est: !u ? (b[k] === 'SÍ' ? 'SIN REGISTRO' : 'OPCIONAL') : u.resultado !== 'CUMPLE' ? 'NO CUMPLE' : v && v < B.h ? 'VENCIDO' : v && av && diasEntre(B.h, v) <= av ? 'POR VENCER' : 'AL DÍA', ...x });
    };
    B.ctrlB.filter((b) => b.activo && b[k] !== 'NO').forEach((b) => {
      const xs = B.ctrl.filter((c) => c.control_id === b.id), va = (f) => !b.destino || B.lotes.some((l) => l.estado === 'ACTIVO' && l.finca_id === f.id && l.destino === b.destino);
      if (b.ambito === 'FINCA') fs.filter(va).forEach((f) => de(b, xs.filter((c) => c.finca_id === f.id), { q: `F${f.id}`, finca_id: f.id, de: cap(f.nombre) }));
      if (b.ambito === 'EMPRESA') de(b, xs, { de: 'Empresa' });
      if (b.ambito === 'PERSONA') { const ps = [...new Set(xs.map((c) => c.persona))].sort(); if (!ps.length) de(b, [], { de: 'Personal' }); ps.forEach((p) => de(b, xs.filter((c) => c.persona === p), { q: p, persona: p, de: cap(p) })); }
      if (b.ambito === 'EMBARQUE') B.emb.filter((e) => e.estado === 'EN PREPARACIÓN' && !e.es_ejemplo && (!b.destino || b.destino === e.destino)).forEach((e) => de(b, xs.filter((c) => c.embarque_id === e.id), { q: `E${e.id}`, embarque_id: e.id, de: `Embarque ${e.numero}` }));
    });
    return r;
  }

  // ---------------- Alertas: 0 urgente, 1 pronto, 2 aviso ----------------
  const PR = [['r', 'Urgente'], ['a', 'Pronto'], ['z', 'Aviso']];
  function alertas(B) {
    const r = [], h = B.h, aviso1 = num(B.par.dias_aviso) || 7;
    B.lotes.filter((l) => l.estado === 'ACTIVO').forEach((l) => {
      const n = etapa(B, l), e = datoEt(B, n), A = (p, t, x, v = 'cul-lotes') => r.push({ id: l.id, l: l.codigo, p, t, x, v });
      if (l.libre_desde > h && n >= 6) A(n === 7 ? 0 : 1, `No cortar hasta el ${dia(l.libre_desde)}`, `Faltan ${diasT(diasEntre(h, l.libre_desde))} de carencia de la última aplicación.`, 'cul-sanidad');
      const ap = B.apl.filter((x) => x.lote_id === l.id && x.reingreso_horas > 0 && sumaDias(x.fecha, Math.ceil(x.reingreso_horas / 24)) > h).at(-1);
      if (ap) A(1, `No entrar al lote hasta el ${dia(sumaDias(ap.fecha, Math.ceil(ap.reingreso_horas / 24)))}`, `Reingreso de ${ap.reingreso_horas} horas después de la aplicación.`, 'cul-sanidad');
      if (!l.trasplante_real && ddt(B, l) > 0) A(0, 'Confirmar el trasplante', `Estaba planeado para el ${dia(l.fecha_trasplante)}. Al confirmarlo se recalculan las fechas.`);
      const m = ultimo(B.med, l.id);
      if (m && diasEntre(m.fecha, h) <= 3) {
        const flor = n === 5, fuera = (v, a, b) => v != null && ((a != null && num(v) < num(a)) || (b != null && num(v) > num(b)));
        if (m.temp_max != null && e.temp_max != null && num(m.temp_max) > num(e.temp_max)) A(flor ? 0 : 1, `Calor de ${dec(m.temp_max, 1)} °C en ${cap(e.corto).toLowerCase()}`, flor ? 'El calor extremo baja el cuajado: ventilar o poner malla sombra.' : `El máximo de la etapa es ${dec(e.temp_max, 1)} °C.`);
        if (m.temp_min != null && e.temp_min != null && num(m.temp_min) < num(e.temp_min)) A(flor ? 0 : 1, `Frío de ${dec(m.temp_min, 1)} °C en ${cap(e.corto).toLowerCase()}`, flor ? 'El frío intenso baja el cuajado: cerrar túneles por la noche.' : `El mínimo de la etapa es ${dec(e.temp_min, 1)} °C.`);
        if (fuera(m.ph, e.ph_min, e.ph_max)) A(1, `pH de ${dec(m.ph)} fuera de rango`, `Debe estar entre ${dec(e.ph_min)} y ${dec(e.ph_max)}.`);
        if (fuera(m.humedad, e.hum_min, e.hum_max)) A(1, `Humedad de ${dec(m.humedad, 0)} % fuera de rango`, `Debe estar entre ${dec(e.hum_min, 0)} y ${dec(e.hum_max, 0)} %.`);
      } else if (h >= l.fecha_siembra && !(m && diasEntre(m.fecha, h) <= 7)) A(2, 'Sin mediciones recientes', 'Registra temperatura, humedad y pH para vigilar el lote.');
      B.plagas.forEach((p) => { const x = B.mon.filter((y) => y.lote_id === l.id && y.plaga_id === p.id).at(-1); if (x && num(x.conteo) > num(p.umbral)) A(0, `${cap(p.nombre)} sobre el límite`, `Se contó ${dec(x.conteo)} y el límite es ${dec(p.umbral)}. Decidir el tratamiento.`, 'cul-sanidad'); });
      const at = atrasadas(B, l).filter((x) => x.tipo !== 'TRASPLANTE');
      if (at.length > 2) A(1, `${at.length} labores atrasadas`, `La más antigua: ${cap(at[0].nombre)}.`); else at.forEach((x) => A(x.tipo === 'ENVÍO' ? 0 : 1, cap(x.nombre), `Atrasada ${diasT(diasEntre(x.fecha_plan, h))}.`));
      const c = cosechaEl(B, l), f = diasEntre(h, c); if (n < 7 && f > 0 && f <= Math.max(20, aviso1)) A(2, `Primer corte en ${diasT(f)}`, `Estimado para el ${dia(c)}. Reservar empaque y transporte.`, 'cul-cosecha');
      riesgos(B, l, B.med.filter((x) => x.lote_id === l.id)).forEach(([p, t, x]) => A(p, t, x, 'cul-clima'));
      const pl = B.plan.find((x) => x.etapa === n), ha = num(l.area_m2) / 10000; if (pl && ha && avance(B, l) >= 70) { const fa = [['n', 'nitrógeno'], ['p', 'fósforo'], ['k', 'potasio']].filter(([k]) => num(pl[k]) > 0 && B.fert.filter((x) => x.lote_id === l.id && x.etapa === n).reduce((t, x) => t + num(x[k]), 0) / ha < num(pl[k]) * 0.6).map(([, t]) => t); if (fa.length) A(2, 'Fertilización por debajo del plan', `Falta ${fa.join(', ')} en esta etapa.`, 'cul-nutricion'); }
      if (num(l.presupuesto) > 0 && num(l.costo) > num(l.presupuesto) * 1.05) A(1, 'Costo sobre el presupuesto', `Lleva ${Q(l.costo)} de ${Q(l.presupuesto)}.`, 'cul-costos');
    });
    B.emb.forEach((x) => {
      const A = (p, t, y) => r.push({ id: x.id, l: `Embarque ${x.numero}`, p, t, x: y, v: 'cul-embarques' }), d = diasEntre(h, x.fecha_salida), pen = B.reqs.filter((q) => q.embarque_id === x.id && !q.listo).length;
      if (x.estado === 'EN PREPARACIÓN' && d <= aviso1 && pen) A(d <= 3 ? 0 : 1, `${pen === 1 ? 'Falta 1 requisito' : `Faltan ${pen} requisitos`}`, d < 0 ? `La salida era el ${dia(x.fecha_salida)}.` : `Sale el ${dia(x.fecha_salida)}.`);
      const t = B.frio.filter((q) => q.embarque_id === x.id).at(-1); if (t && (num(t.temperatura) < num(B.par.frio_min) || num(t.temperatura) > num(B.par.frio_max))) A(0, `Cadena de frío en ${dec(t.temperatura, 1)} °C`, `Debe estar entre ${dec(B.par.frio_min, 1)} y ${dec(B.par.frio_max, 1)} °C.`);
    });
    const cs = controles(B), G2 = (p, xs, t, x) => { if (xs.length) r.push({ id: 0, gen: true, l: 'Inocuidad', p, t: t(xs.length), x: x || xs.slice(0, 2).map((c) => `${cap(c.b.nombre)} (${c.de})`).join('; ') + (xs.length > 2 ? '…' : '.'), v: 'cul-sanitizacion' }); };
    if (B.lotes.some((l) => l.estado === 'ACTIVO')) { G2(0, cs.filter((c) => c.est === 'NO CUMPLE'), (n) => (n === 1 ? 'Un control sanitario no cumple' : `${n} controles sanitarios no cumplen`)); G2(cs.some((c) => c.est === 'VENCIDO' && c.b.bloquea) ? 0 : 1, cs.filter((c) => c.est === 'VENCIDO'), (n) => (n === 1 ? 'Un control sanitario vencido' : `${n} controles sanitarios vencidos`)); G2(2, cs.filter((c) => c.est === 'SIN REGISTRO'), (n) => (n === 1 ? 'Un control sanitario sin registro' : `${n} controles sanitarios sin registro`)); }
    return r.sort((a, b) => a.p - b.p || a.l.localeCompare(b.l));
  }

  // ---------------- Piezas ----------------
  const listaAl = (caja, al, vacio) => { caja.classList.add('cre-lista'); C.paginado(caja, { filas: al, item: '.cul-al', html: (xs) => xs.map((a) => `<button type="button" class="cul-al" data-al="${a.v}" data-i="${a.id}"><span class="cul-et ${PR[a.p][0]}">${PR[a.p][1]}</span><span><b>${esc(a.l)} · ${esc(a.t)}</b><br><span class="cul-s">${esc(a.x)}</span></span></button>`).join('') || `<div class="cul-av v">${icono('ti-check')} ${vacio}</div>` }); };
  function tira(B, l) {
    const n = etapa(B, l), tarde = atrasadas(B, l).length > 0;
    return `<span class="cul-tira" style="grid-template-columns:${B.etapas.map((e) => (e.numero === n ? 'minmax(0,1.9fr)' : 'minmax(0,1fr)')).join(' ')}">${B.etapas.map((e) => { const h = e.numero < n, c = e.numero === n; return `<span class="cul-e ${h ? 'h' : c ? `c${tarde ? ' t' : ''}` : ''}" data-n="${h ? '✓' : e.numero}" title="${esc(cap(e.nombre))}: ${dia(inicio(l, e))} al ${dia(fin(l, e))}">${c ? `<span>${esc(cap(e.corto))} · ${avance(B, l)} %</span><i class="av" style="width:${avance(B, l)}%"></i>` : `<span>${h ? '✓ ' : ''}${esc(cap(e.corto))}</span>`}</span>`; }).join('')}</span>`;
  }
  const estadoChip = (xs) => (xs.length ? chip(`${PR[xs[0].p][1]} · ${xs.length}`, PR[xs[0].p][0]) : chip('✓ Al día', 'v'));
  const fLote = (B, act = true) => C.fSel('lote', 'Lote', B.lotes.filter((l) => !act || l.estado === 'ACTIVO').map((l) => [l.id, `${l.codigo} · ${cap(l.variedad)}${l.estado === 'CERRADO' ? ' (cerrado)' : ` · ${cap(datoEt(B, etapa(B, l)).corto)}`}`]));
  const elegido = (B, f, act = true) => { const xs = B.lotes.filter((l) => !act || l.estado === 'ACTIVO'), id = Number(f.lote) || deRuta(), l = xs.find((x) => x.id === id) || xs[0]; f.lote = l ? String(l.id) : ''; return l; };
  // Sin catálogos o sin lotes: qué hacer primero.
  function bienvenida(ctx, B) {
    if (B.listo && B.lotes.length) return false;
    ctx.pDet.innerHTML = `<div class="cul-ini">${icono('ti-plant-2')}<h2>Empieza tu primer lote de tomate</h2><ol><li>Carga los catálogos base: etapas, labores, variedades, plagas y requisitos.</li><li>Registra tus fincas y revisa las etapas con tu agrónomo.</li><li>Crea el lote: su calendario de labores se genera solo.</li></ol>${ctx.ed ? `<div class="cul-acc">${B.listo ? boton('nuevo', 'Nuevo lote', 'ti-plus', { p: 1 }) : boton('base', 'Cargar catálogos base', 'ti-list-check', { p: 1 })}${ctx.admin ? boton('ejemplo', 'Ver con lotes de ejemplo', 'ti-flask') : ''}</div>` : ''}<p class="cul-s">Los lotes de ejemplo son ficticios, no tocan el inventario ni la contabilidad, y se quitan con un botón.</p></div>`;
    return true;
  }
  const pedir = (titulo, sub, guardar, textoBoton = 'Continuar', t = 'Motivo') => C.ventana({ titulo, sub, textoBoton, campos: [{ k: 'motivo', t, tipo: 'area', req: true, ancho: 4 }], guardar: (v) => guardar(v.motivo) });
  // Productos y bodegas propios del cultivo: no son los del inventario general.
  async function inventario(ctx) {
    const [L, p, b, m] = await Promise.all([Promise.resolve(C.deLoc(ctx, 'cul_etapa_lugares', 'etapa', 'etapa, bodega_id, bodega_fruta_id')).catch(() => []), C.deLoc(ctx, 'cul_insumos', 'nombre', 'id, codigo, nombre, rubro, activo'), C.deLoc(ctx, 'cul_bodegas', 'codigo', 'id, codigo, nombre, tipo, etapa, rubro, activo'), C.leerTodo(() => ctx.sb.from('cul_inventario_mov').select('insumo_id, bodega_id, cantidad').eq('localidad_id', ctx.sel.loc).eq('estado', 'VIGENTE').order('id'))]);
    const ex = new Map(); m.forEach((x) => { const k = `${x.insumo_id}|${x.bodega_id}`; ex.set(k, num(ex.get(k)) + num(x.cantidad)); });
    const bs = b.filter((x) => x.activo).sort((x, y) => x.tipo.localeCompare(y.tipo) || x.codigo.localeCompare(y.codigo));
    // La bodega definida para la etapa si tiene el producto; si no, la de más existencia o la de su clase.
    const de = (id, n) => { const x = p.find((y) => y.id === id); if (!x) return bs[0]?.id; const q = L.find((y) => y.etapa === n)?.bodega_id; if (q && num(ex.get(`${id}|${q}`)) > 0 && bs.some((y) => y.id === q)) return q; const o = bs.map((y) => [y.id, num(ex.get(`${id}|${y.id}`))]).sort((q, r) => r[1] - q[1])[0]; return o?.[1] > 0 ? o[0] : bs.find((y) => y.rubro === x.rubro)?.id || bs[0]?.id; };
    return { p: p.filter((x) => x.activo).map((x) => [x.id, `${x.codigo} · ${x.nombre}`]), b: bs.map((x) => [x.id, `${x.codigo} · ${cap(x.nombre)}`]), de, fruta: bs.find((y) => y.id === L.find((z) => z.etapa === 7)?.bodega_fruta_id)?.id || bs.find((y) => y.tipo === 'PROCESO' && y.etapa === 8)?.id || bs[0]?.id };
  }

  // ---------------- Ventanas compartidas ----------------
  function ventanaLote(ctx, B, l, despues) {
    if (!B.fincas.some((f) => f.activo)) return aviso('Primero registra una finca en Catálogos › Fincas');
    const act = (xs, id) => xs.filter((x) => x.activo || x.id === id).map((x) => [x.id, x.nombre]);
    const campos = [
      { k: 'codigo', t: 'Código del lote', max: 20, ph: 'Se asigna solo' }, { k: 'finca_id', t: 'Finca', tipo: 'sel', op: act(B.fincas, l?.finca_id), req: true }, { k: 'variedad_id', t: 'Variedad', tipo: 'sel', op: act(B.variedades, l?.variedad_id), req: true }, { k: 'destino', t: 'Destino', tipo: 'sel', op: B.destinos, req: true },
      { k: 'ruta', t: 'Forma de producción', tipo: 'sel', op: RUTAS, req: true, ro: !!l }, { k: 'sistema', t: 'Sistema', tipo: 'sel', op: SIS, req: true }, { k: 'area_m2', t: 'Área m²', tipo: 'num', req: 'mayor' }, { k: 'plantas', t: 'Plantas', tipo: 'num' },
      { k: 'fecha_siembra', t: 'Siembra o corte de esqueje', tipo: 'fecha', req: true }, { k: 'fecha_trasplante', t: 'Trasplante planeado', tipo: 'fecha', req: true, ro: !!l?.trasplante_real }, { k: 'responsable', t: 'Responsable', ancho: 2 },
      { k: 'procedencia', t: 'Pilones', tipo: 'sel', op: [['PROPIA', 'Hechos en vivero propio'], ['COMPRADA', 'Comprados a una pilonera']], req: true }, { k: 'vivero_id', t: 'Pilonera', tipo: 'sel', op: B.viveros.filter((x) => x.activo || x.id === l?.vivero_id).map((x) => [x.id, x.nombre]), si: (v) => v.procedencia === 'COMPRADA', req: true }, { k: 'ciclo_meses', t: 'Duración desde el trasplante', tipo: 'sel', op: [4, 5, 6, 7, 8, 9, 10, 11, 12].map((x) => [x, `${x} meses`]), vacio: 'Según las etapas' },
      { k: 'rendimiento_esperado', t: 'Rendimiento esperado kg', tipo: 'num', dec: 2 }, { k: 'precio_esperado', t: 'Precio esperado por kg Q', tipo: 'num', dec: 2 }, { k: 'presupuesto', t: 'Presupuesto Q', tipo: 'num', dec: 2 }, { k: 'observaciones', t: 'Observaciones' },
      { k: 'vista', tipo: 'info', ancho: 4, html: (v) => { if (!v.fecha_trasplante || !v.fecha_siembra) return ''; const x = { dia_cero: l?.trasplante_real || v.fecha_trasplante, fecha_siembra: v.fecha_siembra, dias_extra: Math.max(0, Math.round(num(v.ciclo_meses) * 30.4) - B.etapas[6].dia_fin) }, a = aprendido(B, v.variedad_id, v.sistema); return `<table class="cul-vista"><tr>${B.etapas.map((e) => `<th>${esc(cap(e.corto))}</th>`).join('')}</tr><tr>${B.etapas.map((e) => `<td>${dia(inicio(x, e))}</td>`).join('')}</tr></table><p class="cul-s">Primer corte estimado: <b>${dia(sumaDias(x.dia_cero, B.etapas[6].dia_inicio))}</b>. Fin de la cosecha: <b>${dia(fin(x, B.etapas[6]))}</b>.${a ? ` Tus ${a.n} lotes cerrados iguales rindieron ${dec(a.kg)} kg por m² con un costo de ${Q(a.costo)} por m².` : ''}</p>`; } }];
    const calc = (v) => { const x = B.variedades.find((y) => y.id === v.variedad_id), a = num(v.area_m2); if (!x || !a) return; const ap = aprendido(B, x.id, v.sistema); v.plantas = Math.round(a * num(x.densidad)); v.rendimiento_esperado = r2(a * (ap?.kg || num({ 'CAMPO ABIERTO': x.rinde_campo, 'MACROTÚNEL': x.rinde_macro, INVERNADERO: x.rinde_inver }[v.sistema]))); v.precio_esperado = num(x.precio_kg); v.presupuesto = r2(a * (ap?.costo || B.etapas.reduce((t, e) => t + num(e.presupuesto_m2), 0))); };
    const dias = (v) => (v.ruta === 'ESQUEJE' ? num(B.par.dias_esqueje) || 30 : num(B.par.dias_semilla) || 35), f0 = hoy();
    const ini = l ? { ...l } : { ruta: 'SEMILLA', sistema: 'MACROTÚNEL', procedencia: 'PROPIA', fecha_siembra: f0, fecha_trasplante: sumaDias(f0, num(B.par.dias_semilla) || 35), finca_id: B.fincas.find((f) => f.activo)?.id, variedad_id: B.variedades.find((f) => f.activo)?.id, destino: B.destinos[0]?.[0], area_m2: 5000 };
    if (!l) calc(ini);
    C.ventana({ titulo: l ? `Editar el lote ${l.codigo}` : 'Nuevo lote de producción', sub: 'El calendario de labores se genera desde el trasplante', ancho: 'cre-ancho', campos, valor: ini, textoBoton: l ? 'Guardar' : 'Crear lote',
      cambio: (k, v) => { if (k === 'procedencia') return true; if (k === 'fecha_siembra' || (k === 'ruta' && !l)) { if (!l?.trasplante_real && v.fecha_siembra) v.fecha_trasplante = sumaDias(v.fecha_siembra, dias(v)); return true; } if (['variedad_id', 'sistema', 'area_m2'].includes(k)) { calc(v); return true; } return false; },
      guardar: async (v) => { const { vista, ...d } = v, id = await rpc(ctx, 'cul_lote_guardar_ciclo', { p_loc: ctx.sel.loc, p_id: l?.id || null, p: d }); aviso(l ? 'Lote guardado' : 'Lote creado con su calendario de labores'); await despues?.(id); } });
  }
  // Hacer una labor: horas, costo e insumos que salen de las bodegas del cultivo.
  async function ventanaLabor(ctx, B, x, l, despues) {
    const inv = await inventario(ctx), N = [1, 2, 3];
    C.ventana({ titulo: cap(x.nombre), sub: `Lote ${l.codigo} · planeada para el ${dia(x.fecha_plan)}`, ancho: 'cre-ancho', textoBoton: x.tipo === 'TRASPLANTE' ? 'Confirmar trasplante' : 'Marcar como hecha', nota: x.tipo === 'TRASPLANTE' ? 'Las fechas de las siguientes etapas se recalculan con este día.' : '',
      valor: { fecha: x.fecha_plan < hoy() ? x.fecha_plan : hoy(), responsable: x.responsable || l.responsable, horas: null, costo_hora: num(B.par.costo_hora) || null, bod1: inv.b[0]?.[0], bod2: inv.b[0]?.[0], bod3: inv.b[0]?.[0] },
      campos: (v) => [{ k: 'fecha', t: 'Fecha en que se hizo', tipo: 'fecha', max: hoy(), req: true }, { k: 'responsable', t: 'Quién la hizo' }, { k: 'horas', t: 'Horas de trabajo', tipo: 'num' }, { k: 'costo_hora', t: 'Costo por hora Q', tipo: 'num', dec: 2 },
        { tipo: 'seccion', t: 'Insumos usados (salen de las bodegas del cultivo)' }, ...N.filter((i) => i === 1 || v[`prod${i - 1}`]).flatMap((i) => [{ k: `prod${i}`, t: `Producto ${i}`, tipo: 'lista', op: inv.p, ancho: 2 }, { k: `bod${i}`, t: 'Bodega', tipo: 'sel', op: inv.b }, { k: `cant${i}`, t: 'Cantidad', tipo: 'num' }]),
        { k: 'observaciones', t: 'Observaciones', tipo: 'area', ancho: 4 }],
      cambio: (k, v) => { const m = /^prod(\d)$/.exec(k); if (m) v[`bod${m[1]}`] = inv.de(v[k], x.etapa); return !!m; },
      guardar: async (v) => { await rpc(ctx, 'cul_labor_hacer', { p_id: x.id, p: { fecha: v.fecha, responsable: v.responsable, horas: num(v.horas), costo_hora: num(v.costo_hora), observaciones: v.observaciones, insumos: N.filter((i) => v[`prod${i}`]).map((i) => ({ producto_id: v[`prod${i}`], bodega_id: v[`bod${i}`], cantidad: num(v[`cant${i}`]) })) } }); aviso(x.tipo === 'TRASPLANTE' ? 'Trasplante confirmado: se recalcularon las fechas' : 'Labor registrada'); await despues?.(); } });
  }
  function ventanaMedicion(ctx, B, l, despues) {
    const m = B.med.find((x) => x.lote_id === l.id && x.fecha === B.h) || {};
    C.ventana({ titulo: 'Medición del día', sub: `Lote ${l.codigo}`, valor: { fecha: B.h, ...m }, campos: [{ k: 'fecha', t: 'Fecha', tipo: 'fecha', max: B.h, req: true }, { k: 'temp_max', t: 'Temperatura máxima °C', tipo: 'num', neg: 1, nulo: 1 }, { k: 'temp_min', t: 'Temperatura mínima °C', tipo: 'num', neg: 1, nulo: 1 }, { k: 'humedad', t: 'Humedad %', tipo: 'num', nulo: 1 }, { k: 'ph', t: 'pH', tipo: 'num', nulo: 1 }, { k: 'ce', t: 'Conductividad dS/m', tipo: 'num', nulo: 1 }, { k: 'riego_l', t: 'Riego aplicado (litros)', tipo: 'num', nulo: 1 }, { k: 'lluvia_mm', t: 'Lluvia mm', tipo: 'num', nulo: 1 }, { k: 'viento_kmh', t: 'Viento km/h', tipo: 'num', nulo: 1 }, { k: 'radiacion', t: 'Radiación MJ/m²', tipo: 'num', nulo: 1 }, { k: 'observaciones', t: 'Observaciones', ancho: 4 }],
      guardar: async (v) => {
        const d = Object.fromEntries(['fecha', 'temp_max', 'temp_min', 'humedad', 'ph', 'ce', 'riego_l', 'lluvia_mm', 'viento_kmh', 'radiacion', 'observaciones'].map((k) => [k, v[k] ?? null]));
        if (['temp_max', 'temp_min', 'humedad', 'ph', 'ce', 'riego_l', 'lluvia_mm', 'viento_kmh', 'radiacion'].every((k) => d[k] == null)) throw new Error('Escribe al menos una medida.');
        if (d.temp_max != null && d.temp_min != null && d.temp_max < d.temp_min) throw new Error('La máxima no puede ser menor que la mínima.');
        await C.dato(ctx.sb.from('cul_mediciones').upsert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, lote_id: l.id, ...d }, { onConflict: 'lote_id,fecha' })); aviso('Medición guardada'); await despues?.(); } });
  }
  function ventanaLaborExtra(ctx, B, l, despues) {
    // Sin lote (desde «Labores de campo») se elige en la ventana y la etapa cambia con él.
    const ls = B.lotes.filter((x) => x.estado === 'ACTIVO'), l0 = l || ls[0]; if (!l0) return aviso('No hay lotes activos');
    return C.ventana({ titulo: 'Agregar una labor', sub: l ? `Lote ${l.codigo}` : 'Se agrega al calendario del lote', valor: { lote: l0.id, fecha: B.h, tipo: 'LABOR', etapa: Math.min(8, etapa(B, l0)) }, cambio: (k, v) => { if (k !== 'lote') return false; const x = ls.find((y) => String(y.id) === String(v.lote)); if (x) v.etapa = Math.min(8, etapa(B, x)); return true; }, campos: [...(l ? [] : [{ k: 'lote', t: 'Lote', tipo: 'sel', op: ls.map((x) => [x.id, `${x.codigo} · ${cap(x.variedad)}`]), req: true, ancho: 4 }]), { k: 'nombre', t: 'Labor', req: true, ancho: 4, max: 160 }, { k: 'tipo', t: 'Tipo', tipo: 'sel', op: TIPOS, req: true }, { k: 'etapa', t: 'Etapa', tipo: 'sel', op: B.etapas.map((e) => [e.numero, cap(e.nombre)]), req: true }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', req: true }, { k: 'responsable', t: 'Responsable' }],
      guardar: async ({ lote, ...v }) => { await rpc(ctx, 'cul_labor_agregar', { p_lote: l?.id || Number(lote), p: v }); aviso('Labor agregada'); await despues?.(); } });
  }
  // Cuentas bancarias de la empresa.
  async function bancos(ctx) { if (ctx._bcos?.loc !== ctx.sel.loc) { const b = await C.leerTodo(() => ctx.sb.from('cuentas_bancarias').select('*').eq('localidad_id', ctx.sel.loc).order('id')); ctx._bcos = { loc: ctx.sel.loc, xs: b.filter((x) => x.activo !== false).map((x) => [x.id, ctx.nombreCuentaBancaria?.(x) || x.numero || x.nombre]) }; } return ctx._bcos.xs; }
  const MEDIO = [['EFECTIVO', 'Efectivo'], ['CHEQUE', 'Cheque'], ['TRANSFERENCIA', 'Transferencia']], PAGA = [['CONTADO', 'Al contado'], ['CRÉDITO', 'Al crédito'], ['TRASLADO', 'Ya registrado en Compras o Nóminas']], FORMA = { CONTADO: 'Contado', 'CRÉDITO': 'Crédito', TRASLADO: 'Otro módulo', FACTURADA: 'Facturación' };
  // Con qué se pagó o se cobró. si: cuándo aplica.
  const camposMedio = (bs, si = () => true) => [{ k: 'medio', t: 'Medio', tipo: 'sel', op: MEDIO, req: true, si }, { k: 'cuenta_bancaria_id', t: 'Cuenta bancaria', tipo: 'sel', op: bs, req: true, ancho: 2, si: (v) => si(v) && v.medio !== 'EFECTIVO' }, { k: 'referencia', t: 'No. de documento', si: (v) => si(v) && v.medio !== 'EFECTIVO' }];
  const ivaDe = (B, v) => { v.iva = v.con_iva ? r2(num(v.total) - num(v.total) / (1 + num(B.par.iva_pct ?? 12) / 100)) : 0; };
  const MONEY = /^(total|con_iva|forma|medio|rubro|a|lote_id|finca_id)$/;
  // Gasto de un lote, de una finca, de todos los lotes o de un embarque.
  async function ventanaGasto(ctx, B, { lote, embarque, rubro } = {}, despues) {
    const [bs, inv] = await Promise.all([bancos(ctx), inventario(ctx)]), act = B.lotes.filter((l) => l.estado === 'ACTIVO');
    const CL = ['AGENTE ADUANAL', 'FLETE INTERNO', 'FLETE INTERNACIONAL', 'SEGURO', 'ALMACENAJE', 'CERTIFICADOS Y PERMISOS', 'TRÁMITES', 'OTROS'], reparte = (v) => act.filter((l) => !l.es_ejemplo && l.fecha_siembra <= v.fecha && (v.a !== 'FINCA' || l.finca_id === v.finca_id));
    if (!embarque && !act.length) return aviso('Primero crea un lote de producción');
    return C.ventana({ titulo: embarque ? `Gasto del embarque ${embarque.numero}` : 'Registrar gasto', sub: embarque ? 'Se reparte entre los lotes del embarque según sus kilos' : 'Entra al costo del lote y a la contabilidad con la cuenta de su etapa', ancho: 'cre-ancho', textoBoton: 'Registrar', valor: { fecha: B.h, a: lote || act.length === 1 ? 'LOTE' : 'TODOS', lote_id: lote?.id || act[0]?.id, finca_id: act[0]?.finca_id, rubro: embarque ? 'EXPORTACIÓN' : rubro || 'INSUMOS', clase: embarque ? CL[0] : null, forma: 'CONTADO', medio: 'EFECTIVO', con_iva: true, total: null, iva: 0, bodega_id: inv.b[0]?.[0], cuenta_bancaria_id: bs[0]?.[0] },
      campos: (v) => { const pr = v.forma === 'PRODUCTO', ex = !!embarque; return [
        ...(ex ? [{ k: 'clase', t: 'Clase de gasto', tipo: 'sel', op: CL.map((x) => [x, cap(x)]), req: true, ancho: 2 }] : [{ k: 'a', t: 'Cargar a', tipo: 'sel', op: [['LOTE', 'Un lote'], ['FINCA', 'Los lotes de una finca'], ['TODOS', 'Todos los lotes activos']], req: true }, v.a === 'LOTE' ? { k: 'lote_id', t: 'Lote', tipo: 'sel', op: act.map((l) => [l.id, `${l.codigo} · ${cap(l.variedad)}`]), req: true } : v.a === 'FINCA' ? { k: 'finca_id', t: 'Finca', tipo: 'sel', op: B.fincas.map((x) => [x.id, x.nombre]), req: true } : { k: 'nota1', tipo: 'info', html: () => 'Se reparte por área' }, { k: 'etapa', t: 'Etapa', tipo: 'sel', op: B.etapas.map((e) => [e.numero, `${e.numero}. ${cap(e.corto)}`]), vacio: 'La que tenía en esa fecha' }]),
        { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: B.h, req: true }, ...(ex ? [] : [{ k: 'rubro', t: 'Tipo de gasto', tipo: 'sel', op: RUBROS.filter((r) => r !== 'EXPORTACIÓN').map((r) => [r, cap(r)]), req: true }]), { k: 'descripcion', t: 'Descripción', req: true, ancho: ex ? 4 : 3 },
        { tipo: 'seccion', t: 'Pago' }, { k: 'forma', t: 'Forma', tipo: 'sel', op: [...PAGA, ...(!ex && v.a === 'LOTE' ? [['PRODUCTO', 'Producto de las bodegas del cultivo']] : [])], req: true },
        ...(pr ? [{ k: 'producto_id', t: 'Producto', tipo: 'lista', op: inv.p, ancho: 2, req: true }, { k: 'bodega_id', t: 'Bodega', tipo: 'sel', op: inv.b, req: true }, { k: 'cantidad', t: 'Cantidad', tipo: 'num', req: 'mayor' }] : [{ k: 'total', t: 'Total Q', tipo: 'num', dec: 2, req: 'mayor' }, ...(v.forma === 'TRASLADO' ? [] : [{ k: 'con_iva', t: 'Incluye IVA', tipo: 'check' }, { k: 'iva', t: 'IVA Q', tipo: 'num', dec: 2 }]), ...camposMedio(bs, (x) => x.forma === 'CONTADO'), { k: 'proveedor', t: 'Proveedor', ancho: 2, req: v.forma === 'CRÉDITO' }, { k: 'documento', t: 'Factura o recibo' }, ...(v.forma === 'CRÉDITO' ? [{ k: 'vence', t: 'Vence', tipo: 'fecha' }] : [])]),
        { k: 'nota2', tipo: 'info', ancho: 4, html: (x) => { if (ex) return 'El gasto queda también en la exportación de Comercio exterior.'; if (x.forma === 'TRASLADO') return 'No duplica la compra ni la planilla: solo traslada el costo al lote.'; if (x.a === 'LOTE') return x.forma === 'PRODUCTO' ? 'Sale de la bodega al costo promedio.' : 'Costo del lote: el total sin IVA.'; const n = reparte(x).length; return n ? `Se reparte entre <b>${n === 1 ? '1 lote' : `${n} lotes`}</b> según su área.` : 'Ningún lote activo recibe este gasto en esa fecha.'; } }]; },
      cambio: (k, v) => { if (k === 'producto_id' || (v.producto_id && ['lote_id', 'etapa'].includes(k))) { const l = act.find((x) => x.id === Number(v.lote_id)); v.bodega_id = inv.de(v.producto_id, Number(v.etapa) || (l && U.etapa(B, l))); return true; } if (k === 'total' || k === 'con_iva') ivaDe(B, v); if (v.a !== 'LOTE' && v.forma === 'PRODUCTO') v.forma = 'CONTADO'; if (k === 'forma') { v.con_iva = !['TRASLADO', 'PRODUCTO'].includes(v.forma); ivaDe(B, v); } return MONEY.test(k); },
      guardar: async (v) => { const p = { fecha: v.fecha, rubro: v.rubro, descripcion: v.descripcion, forma: v.forma }; if (embarque) Object.assign(p, { embarque_id: embarque.id, clase: v.clase }); else { p.etapa = v.etapa || null; if (v.a === 'LOTE') p.lote_id = v.lote_id; if (v.a === 'FINCA') p.finca_id = v.finca_id; }
        Object.assign(p, v.forma === 'PRODUCTO' ? { producto_id: v.producto_id, bodega_id: v.bodega_id, cantidad: v.cantidad } : { total: v.total, iva: v.forma === 'TRASLADO' ? 0 : num(v.iva), proveedor: v.proveedor, documento: v.documento, vence: v.vence || null, ...(v.forma === 'CONTADO' ? { medio: v.medio, cuenta_bancaria_id: v.cuenta_bancaria_id, referencia: v.referencia } : {}) });
        const n = await rpc(ctx, 'cul_costo_agregar', { p_loc: ctx.sel.loc, p }); aviso(n > 1 ? `Gasto repartido entre ${n} lotes` : 'Gasto registrado'); await despues?.(); } });
  }
  // Pago de una compra al crédito o cobro de una venta.
  async function ventanaPago(ctx, B, tipo, d, despues) {
    const bs = await bancos(ctx), co = tipo === 'COBRO';
    return C.ventana({ titulo: co ? 'Registrar cobro' : 'Registrar pago', sub: `${d.de} · saldo ${Q(d.saldo)}`, textoBoton: 'Registrar', valor: { fecha: B.h, valor: r2(d.saldo), medio: bs.length ? 'TRANSFERENCIA' : 'EFECTIVO', cuenta_bancaria_id: bs[0]?.[0] }, campos: [{ k: 'fecha', t: 'Fecha', tipo: 'fecha', max: B.h, req: true, ancho: 2 }, { k: 'valor', t: 'Valor Q', tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }, ...camposMedio(bs)], cambio: (k) => k === 'medio',
      guardar: async (v) => { await rpc(ctx, 'cul_pagar', { p_tipo: tipo, p_id: d.id, p: v }); aviso(co ? 'Cobro registrado' : 'Pago registrado'); await despues?.(); } });
  }
  async function ventanaVenta(ctx, B, l0, despues) {
    const ks = B.lotes.filter((x) => x.estado === 'ACTIVO' && num(x.kg_cortado) - num(x.kg_rechazo) - num(x.kg_vendido) > 0); if (!ks.length) return aviso('No hay lotes con cosecha sin vender');
    const bs = await bancos(ctx), de = (id) => ks.find((y) => y.id === id), lb = (id) => { const x = de(id); return x ? r2(num(x.kg_cortado) - num(x.kg_rechazo) - num(x.kg_vendido)) : 0; };
    // El precio por kilo sale del tipo del cliente (A, B o C) y de la variedad del lote.
    const AG = await window.AGP.traer(ctx, 'CULTIVO'), pone = (v) => { v.precio = AG.precio('VARIEDAD', de(v.lote_id)?.variedad_id, v.tc); suma_(v); }, suma_ = (v) => { if (num(v.precio) && num(v.kg)) { v.total = r2(num(v.kg) * num(v.precio)); ivaDe(B, v); } }, v0 = { fecha: B.h, lote_id: de(l0?.id)?.id || ks[0].id, tc: 'A', forma: 'CONTADO', medio: 'EFECTIVO', con_iva: true, iva: 0, cuenta_bancaria_id: bs[0]?.[0] }; pone(v0);
    return C.ventana({ titulo: 'Registrar venta', sub: 'La exportación se factura desde su embarque', ancho: 'cre-ancho', textoBoton: 'Registrar', valor: v0,
      campos: (v) => [{ k: 'lote_id', t: 'Lote', tipo: 'sel', op: ks.map((y) => [y.id, y.codigo]), req: true }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: B.h, req: true }, ...window.AGP.campos(AG, v.forma === 'CRÉDITO'), { k: 'documento', t: 'Factura o envío' }, { k: 'kg', t: 'Kilos', tipo: 'num', req: 'mayor' }, { k: 'precio', t: 'Precio por kilo Q', tipo: 'num', dec: 2 }, { k: 'libre', tipo: 'info', html: (x) => `Por vender: <b>${ent(lb(x.lote_id))} kg</b>` },
        { tipo: 'seccion', t: 'Cobro' }, { k: 'forma', t: 'Forma', tipo: 'sel', op: [['CONTADO', 'Al contado'], ['CRÉDITO', 'Al crédito'], ['FACTURADA', 'Ya registrada en Facturación']], req: true }, { k: 'total', t: 'Total Q', tipo: 'num', dec: 2, req: 'mayor' }, { k: 'con_iva', t: 'Incluye IVA', tipo: 'check' }, { k: 'iva', t: 'IVA Q', tipo: 'num', dec: 2 }, ...camposMedio(bs, (x) => x.forma === 'CONTADO'), ...(v.forma === 'CRÉDITO' ? [{ k: 'vence', t: 'Vence', tipo: 'fecha' }] : []), ...(v.forma === 'FACTURADA' ? [{ k: 'nota', tipo: 'info', ancho: 4, html: () => 'Su póliza y su cobro salen de Facturación: aquí solo mide la ganancia del lote.' }] : [])],
      cambio: (k, v) => { if (AG.al(k, v) || k === 'lote_id') { pone(v); return true; } if (k === 'kg' || k === 'precio') { suma_(v); return true; } if (k === 'total' || k === 'con_iva') ivaDe(B, v); return MONEY.test(k); },
      guardar: async (v) => { const { libre, nota, con_iva, lote_id, precio, tc, ...p } = v; if (v.forma !== 'CONTADO') ['medio', 'cuenta_bancaria_id', 'referencia'].forEach((k) => delete p[k]); await window.AGP.vender(ctx, 'CUL', lote_id, v, p); aviso('Venta registrada'); await despues?.(); } });
  }
  const palRG = (f, extra = '') => `<div class="cul-acc"><span class="cul-seg">${[['reg', 'Registros'], ['graf', 'Gráficas']].map(([k, t]) => `<button type="button" data-a="pal" data-k="${k}" class="${f.pal === k ? 'on' : ''}" aria-pressed="${f.pal === k}">${t}</button>`).join('')}</span>${extra}${f.pal === 'graf' ? '<span class="cul-der" data-gr-aqui></span>' : ''}</div>`;
  const segs = (k, op, act) => `<span class="cul-seg">${op.map(([v, t]) => `<button type="button" data-a="${k}" data-k="${v}" class="${act === v ? 'on' : ''}" aria-pressed="${act === v}">${t}</button>`).join('')}</span>`;
  const kpis = (xs) => `<section class="cul-kpis" style="--n:${xs.length}">${xs.map(([a, b, c]) => `<div class="cul-kpi"><b class="${c ?? (/^Q -|^-/.test(a) ? 'cre-rojo' : '')}">${a}</b><span>${b}</span></div>`).join('')}</section>`;

  async function accLabor(a, el, ctx, B, l, volver) {
    const x = B.labores.find((y) => y.id === Number(el.dataset.i)), lo = l || B.lotes.find((y) => y.id === x?.lote_id);
    if (a === 'hacer') return ventanaLabor(ctx, B, x, lo, volver);
    if (a === 'omitir') return pedir('Omitir la labor', cap(x.nombre), async (m) => { await rpc(ctx, 'cul_labor_omitir', { p_id: x.id, p_motivo: m }); await volver(); }, 'Omitir');
    if (a === 'deshacer') { await rpc(ctx, 'cul_labor_deshacer', { p_id: x.id }); aviso('La labor volvió a pendiente y sus costos se anularon'); await volver(); }
    return null;
  }
  async function destinos(ctx, B) { const r = await leer(ctx, 'cul_requisitos', 'orden'); B.requisitos = r; B.destinos = [...new Set([...r.map((x) => x.destino), ...B.lotes.map((x) => x.destino), 'MERCADO LOCAL'])].map((d) => [d, lugar(d)]); return B; }
  async function comunes(a, ctx, B) {
    if (a === 'base') { const n = await rpc(ctx, 'cul_catalogos_base', { p_loc: ctx.sel.loc }); aviso(n ? `Se agregaron ${n} registros a los catálogos` : 'Los catálogos base ya estaban cargados'); await ctx.recargar(); return true; }
    if (a === 'ejemplo') { await rpc(ctx, 'cul_ejemplo', { p_loc: ctx.sel.loc, p_quitar: false }); await rpc(ctx, 'cul_ejemplo_controles', { p_loc: ctx.sel.loc }); await rpc(ctx, 'cul_ejemplo_calidad', { p_loc: ctx.sel.loc }); aviso('Se cargaron 8 lotes de ejemplo'); await ctx.recargar(); return true; }
    if (a === 'quitar_ejemplo') { await rpc(ctx, 'cul_ejemplo', { p_loc: ctx.sel.loc, p_quitar: true }); aviso('Se quitaron los lotes de ejemplo'); await ctx.recargar(); return true; }
    if (a === 'nuevo') { ventanaLote(ctx, B, null, (id) => { if (location.hash.includes('cul-lotes')) { ctx.f.lote = String(id); return ctx.recargar(); } return ir('cul-lotes', id); }); return true; }
    return false;
  }
  window.CUL = { G, cap, lugar, dia, ent, dec, rpc, leer, pantalla, chip, ibtn, ir, deRuta, SIS, RUTAS, RUBROS, TIPOS, base, lab, etapa, etapaEn, datoEt, avance, inicio, fin, ddt, diaTxt, cosechaEl, atrasadas, alertas, listaAl, tira, estadoChip, fLote, elegido, bienvenida, pedir, inventario, ventanaLote, ventanaLabor, ventanaMedicion, destinos, comunes, diasT, aprendido, media, dpv, gdd, riesgos, controles, EST, CATM, bancos, MEDIO, FORMA, camposMedio, ventanaGasto, ventanaPago, ventanaVenta, palRG, segs, kpis };

  // ================= Tablero de producción =================
  window.PANTALLAS['cul-tablero'] = (cont) => {
    let B, al;
    pantalla(cont, { titulo: 'Tablero de producción', icono: 'ti-layout-dashboard', f: { vista: 'tira', finca: '' },
      cargar: async (ctx) => { B = await destinos(ctx, await base(ctx)); al = [...alertas(B), ...await window.CUL.PROC.avisos(ctx, B), ...await window.CUL.UBI.avisos(ctx)].sort((a, b) => a.p - b.p || a.l.localeCompare(b.l)); },
      filtros: (ctx) => [B.fincas.length > 1 ? C.fSel('finca', 'Finca', B.fincas.map((x) => [x.id, x.nombre]), { todos: 'Todas' }) : '', `${ctx.ed && B.listo ? boton('nuevo', 'Nuevo lote', 'ti-plus', { p: 1 }) : ''}${ctx.ed && ctx.admin && B.lotes.some((l) => l.es_ejemplo) ? boton('quitar_ejemplo', 'Quitar ejemplo', 'ti-flask-off') : ''}`],
      pintar: (ctx, f) => {
        if (bienvenida(ctx, B)) return;
        const ls = B.lotes.filter((l) => !f.finca || String(l.finca_id) === f.finca), ids = new Set(ls.map((l) => l.id)), as = al.filter((a) => a.v === 'cul-embarques' || a.gen || ids.has(a.id)), de = (l) => as.filter((a) => a.id === l.id && a.v !== 'cul-embarques'), en = (n) => ls.filter((l) => etapa(B, l) === n);
        const pronto = ls.reduce((t, l) => { const a = cosechaEl(B, l), z = fin(l, B.etapas[6]), i = a > B.h ? a : B.h, tope = sumaDias(B.h, 30), u = z < tope ? z : tope, d = diasEntre(i, u); return t + (d > 0 ? Math.min(Math.max(0, num(l.rendimiento_esperado) - num(l.kg_cortado)), (num(l.rendimiento_esperado) * d) / Math.max(1, diasEntre(a, z))) : 0); }, 0);
        ctx.pDet.innerHTML = `<div class="cul"><section class="cul-kpis">${[[ls.length, 'Lotes activos'], [`${ent(ls.reduce((t, l) => t + num(l.area_m2), 0))} m²`, 'Área en producción'], [en(7).length, 'Lotes en cosecha'], [`${ent(pronto)} kg`, 'Cosecha estimada a 30 días'], [Q(ls.reduce((t, l) => t + num(l.costo), 0)), 'Costo invertido'], [as.filter((a) => a.p === 0).length, 'Alertas urgentes']].map(([v, t]) => `<div class="cul-kpi"><b>${v}</b><span>${t}</span></div>`).join('')}</section>
          <div class="cul-dos"><section class="cul-caja"><h3>Lotes por etapa<span class="cul-seg der">${[['tira', 'Línea de etapas'], ['kan', 'Columnas'], ['cal', 'Calendario']].map(([k, t]) => `<button type="button" data-a="vista" data-k="${k}" class="${f.vista === k ? 'on' : ''}" aria-pressed="${f.vista === k}">${t}</button>`).join('')}</span></h3><div class="cul-tab"></div></section><section class="cul-caja"><h3>Qué atender hoy</h3><div class="cul-als"></div></section></div></div>`;
        const s = ctx.pDet.querySelector('.cul-tab');
        if (f.vista === 'tira') { s.classList.add('cre-lista'); C.paginado(s, { filas: ls, item: '.cul-lote', html: (xs) => xs.map((l) => `<button type="button" class="cul-lote" data-al="cul-lotes" data-i="${l.id}"><span><b>${esc(l.codigo)} · ${esc(cap(l.variedad))}</b><br><span class="cul-s">${esc(cap(l.sistema))} · ${ent(l.area_m2)} m²</span></span>${tira(B, l)}<span>${estadoChip(de(l))}<br><span class="cul-s">${esc(ddt(B, l) < 0 ? `Trasplante en ${-ddt(B, l)} d` : `Día ${ddt(B, l)}`)}</span></span></button>`).join('') }); }
        if (f.vista === 'kan') s.outerHTML = `<div class="cul-kan">${B.etapas.map((e) => { const xs = en(e.numero); return `<div class="cul-col ${xs.length ? 'on' : ''}"><h4>${e.numero}. ${esc(cap(e.nombre))}</h4><span class="cul-s">${xs.length === 1 ? '1 lote' : `${xs.length} lotes`}</span>${xs.slice(0, 5).map((l) => `<button type="button" class="cul-tj" data-al="cul-lotes" data-i="${l.id}"><b>${esc(l.codigo)}</b> · ${esc(cap(l.variedad))}<br><span class="cul-s">${esc(cap(l.sistema))}</span><br>${estadoChip(de(l))}</button>`).join('')}${xs.length > 5 ? `<span class="cul-s">y ${xs.length - 5} más en «Línea de etapas»</span>` : ''}</div>`; }).join('')}</div>`;
        if (f.vista === 'cal') {
          const a = ls.reduce((m, l) => (l.fecha_siembra < m ? l.fecha_siembra : m), B.h), z = ls.reduce((m, l) => { const q = fin(l, B.etapas[7]); return q > m ? q : m; }, B.h), tot = Math.max(1, diasEntre(a, z)), x = (d) => (diasEntre(a, d) / tot) * 100; let ms = '';
          for (let d = C.sumaMeses(`${a.slice(0, 7)}-01`, 1); d < z; d = C.sumaMeses(d, 1)) ms += `<span style="left:${x(d)}%">${dia(d).slice(3, 5)}/${d.slice(2, 4)}</span>`;
          s.classList.add('cre-lista'); C.paginado(s, { filas: ls, item: '.cul-fila-cal', html: (xs) => `<div class="cul-fila-cal" style="cursor:default" aria-hidden="true"><span class="cul-s">Mes</span><div class="cul-meses">${ms}</div></div>${xs.map((l) => `<button type="button" class="cul-fila-cal" data-al="cul-lotes" data-i="${l.id}"><b>${esc(l.codigo)} · ${esc(cap(l.variedad))}</b><span class="cul-r"><span class="hoy" style="left:${x(B.h)}%"></span>${B.etapas.map((e) => { const i = e.numero === 1 ? l.fecha_siembra : inicio(l, e), w = x(fin(l, e)) - x(i), n = etapa(B, l); return w > 0 ? `<span title="${esc(cap(e.nombre))}: ${dia(i)} al ${dia(fin(l, e))}" style="left:${x(i)}%;width:${w}%;background:${e.numero < n ? 'var(--verde-f)' : e.numero === n ? '#1e7a4c' : 'var(--pizarra-f)'};color:${e.numero < n ? 'var(--verde-t)' : e.numero === n ? '#fff' : 'var(--pizarra-t)'}">${w > 10 ? esc(cap(e.corto)) : e.numero}</span>` : ''; }).join('')}</span></button>`).join('')}<p class="cul-s">La marca roja es hoy. Los números son las etapas cortas: ${B.etapas.map((e) => `${e.numero} ${cap(e.corto)}`).join(', ')}.</p>` });
        }
        listaAl(ctx.pDet.querySelector('.cul-als'), as, 'Todo al día.');
      },
      accion: async (a, el, ctx, f) => { if (a === 'vista') { f.vista = el.dataset.k; return ctx.pintar(); } return comunes(a, ctx, B); },
      clic: (e) => { const b = e.target.closest('[data-al]'); if (b) ir(b.dataset.al, b.dataset.i); } });
  };

  // ================= Lotes de producción =================
  window.PANTALLAS['cul-lotes'] = (cont) => {
    let B, al, l, cs = [], K;
    pantalla(cont, { titulo: 'Lotes de producción', icono: 'ti-plant-2', f: { ver: 'lab' }, empresa: (ctx, f) => { f.lote = ''; },
      cargar: async (ctx, f) => { let md; [B, cs, md, K] = await Promise.all([base(ctx, { cerrados: true }), leer(ctx, 'cul_costos', 'fecha', (q) => q.eq('estado', 'VIGENTE')), leer(ctx, 'cul_mediciones', 'fecha'), window.CUL.calLeer(ctx)]); B.medT = md; await destinos(ctx, B); al = alertas(B); l = elegido(B, f, false); f.etapa = null; },
      filtros: (ctx) => [B.lotes.length ? fLote(B, false) : '', !ctx.ed || !B.listo ? '' : `${l && l.estado === 'ACTIVO' ? `${boton('gasto', 'Gasto', 'ti-cash')}${boton('medir', 'Medición', 'ti-temperature')}${boton('extra', 'Agregar labor', 'ti-list-check')}${boton('editar', 'Editar', 'ti-pencil')}${boton('cerrar', 'Cerrar lote', 'ti-lock')}${boton('anular', 'Anular', 'ti-ban')}` : l ? boton('reabrir', 'Reabrir', 'ti-lock-open') : ''}${boton('nuevo', 'Nuevo lote', 'ti-plus', { p: 1 })}`],
      pintar: (ctx, f) => {
        if (bienvenida(ctx, B)) return;
        const antes = l; l = elegido(B, f, false); if (antes !== l) { f.etapa = null; ctx.filtrosPintar(); }
        const n = etapa(B, l), s = f.etapa || Math.min(n, 8), e = datoEt(B, s), m = ultimo(B.med, l.id), ls = lab(B, l).filter((x) => x.etapa === s), mis = al.filter((a) => a.id === l.id && a.v !== 'cul-embarques'), et = datoEt(B, n);
        const sum = (xs, f) => xs.reduce((t, x) => t + num(f(x)), 0), ce = sum(cs.filter((x) => x.lote_id === l.id && x.etapa === s), (x) => x.valor), pe = num(e.presupuesto_m2) * num(l.area_m2), fe = B.fert.filter((x) => x.lote_id === l.id && x.etapa === s), ae = B.apl.filter((x) => x.lote_id === l.id && x.fecha >= inicio(l, e) && x.fecha < fin(l, e)).length;
        const u = (v, a, b) => Math.max(0, Math.min(100, ((v - a) / (b - a)) * 100)), M = [['Temp. máxima', m?.temp_max, et.temp_min, et.temp_max, 0, 45, ' °C'], ['Temp. mínima', m?.temp_min, et.temp_min, et.temp_max, 0, 45, ' °C'], ['pH', m?.ph, et.ph_min, et.ph_max, 4, 9, ''], ['Humedad', m?.humedad, et.hum_min, et.hum_max, 20, 100, ' %']];
        ctx.pDet.innerHTML = `<div class="cul"><div class="cul-acc">${l.es_ejemplo ? chip('Lote de ejemplo', 'a') : ''}${chip(RUTAS.find(([k]) => k === l.ruta)[1], 'z')}${chip(cap(l.sistema))}${chip(cap(l.finca))}${chip(`${ent(l.area_m2)} m² · ${ent(l.plantas)} plantas`)}${chip(`Destino: ${lugar(l.destino)}`)}<b class="cul-der">${esc(diaTxt(B, l))}</b></div>
          <section class="cul-pasos">${B.etapas.map((x) => { const h = x.numero < n, c = x.numero === n; return `<button type="button" class="cul-paso ${h ? 'h' : c ? 'c' : ''} ${x.numero === s ? 'sel' : ''}" data-a="etapa" data-k="${x.numero}" aria-pressed="${x.numero === s}"><small>${h ? '✓ Terminada' : c ? `● Etapa actual · ${avance(B, l)} %` : `Etapa ${x.numero}`}</small><b>${esc(cap(x.nombre))}</b><small>${dia(inicio(l, x))}</small>${window.CUL.minis(B, K, l, x.numero)}</button>`; }).join('')}</section>
          <div class="cul-acc">${segs('ver', [['lab', 'Labores'], ['cli', 'Clima'], ['fer', 'Fertilización'], ['cal', 'Calidad'], ['pro', 'Procesos'], ['fot', 'Fotografías']], f.ver)}<b>${s}. ${esc(cap(e.nombre))}</b><span class="cul-s">${dia(inicio(l, e))} al ${dia(fin(l, e))}</span>${window.CUL.etapaBotones(ctx, B, l, s, f.ver)}</div>
          ${f.ver !== 'lab' ? '<div class="cul-etp cul-dos"></div></div>' : `<div class="cul-tres"><section class="cul-caja"><h3>Labores</h3><div class="cul-acc cul-res">${chip(`Costo ${Q(ce)}${pe ? ` de ${Q(pe)}` : ''}`, pe && ce > pe * 1.05 ? 'r' : 'z')}${chip(fe.length ? `N-P-K ${['n', 'p', 'k'].map((k) => dec(sum(fe, (x) => x[k]), 0)).join('-')} kg` : 'Sin fertilizar')}${chip(ae === 1 ? '1 aplicación' : `${ae} aplicaciones`)}</div><div class="cul-labs"></div></section>
          <section class="cul-caja"><h3>Condiciones${m ? ` del ${dia(m.fecha)}` : ''}</h3>${M.map(([t, v, a, b, x, y, un]) => { const mal = v != null && ((a != null && num(v) < num(a)) || (b != null && num(v) > num(b))); return `<div class="cul-med"><span>${t}</span><span class="cul-ran">${a != null && b != null ? `<u style="left:${u(num(a), x, y)}%;right:${100 - u(num(b), x, y)}%"></u>` : ''}${v == null ? '' : `<em class="${mal ? 'x' : ''}" style="left:${u(num(v), x, y)}%"></em>`}</span><b class="${mal ? 'x' : ''}">${v == null ? '—' : `${mal ? '▲ ' : ''}${dec(v)}${un}`}</b></div>`; }).join('')}<p class="cul-s">La franja verde es el rango de la etapa actual.${m?.riego_l ? ` Riego: ${ent(m.riego_l)} litros.` : ''}</p><h3 style="margin:8px 0 2px">Alertas de este lote</h3><div class="cul-als"></div></section>
          <section class="cul-caja"><h3>Resumen</h3><table class="cul-dat">${[['Siembra o corte de esqueje', dia(l.fecha_siembra)], [l.trasplante_real ? 'Trasplante' : 'Trasplante planeado', dia(l.dia_cero)], ['Primer corte estimado', dia(cosechaEl(B, l))], ['Fin de cosecha estimado', dia(fin(l, B.etapas[6]))], ['Rendimiento esperado', `${ent(l.rendimiento_esperado)} kg`], ['Cosechado', `${ent(l.kg_cortado)} kg`], ['Costo a la fecha', Q(l.costo)], ['Presupuesto', Q(l.presupuesto)], ['Presupuesto usado', num(l.presupuesto) ? `${Math.round((num(l.costo) / num(l.presupuesto)) * 100)} %` : '—'], ['Venta', Q(l.venta)], ['Pilones', l.procedencia === 'COMPRADA' ? cap(B.viveros.find((x) => x.id === l.vivero_id)?.nombre || 'Comprados') : 'Vivero propio'], ['Responsable', cap(l.responsable) || '—']].map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join('')}</table></section></div></div>`}`;
        if (f.ver === 'fot') return window.CUL.FOTOS.panel(ctx.pDet.querySelector('.cul-etp'), ctx, B, l, s);
        if (f.ver === 'pro') return window.CUL.PROC.panel(ctx.pDet.querySelector('.cul-etp'), ctx, B, l, s);
        if (f.ver !== 'lab') return window.CUL.etapaPanel(ctx.pDet.querySelector('.cul-etp'), ctx, B, K, l, s, f.ver, cs);
        const c = ctx.pDet.querySelector('.cul-labs'), ed = ctx.ed && l.estado === 'ACTIVO'; c.classList.add('cre-lista');
        C.paginado(c, { filas: ls, item: '.cul-tk', html: (xs) => xs.map((x) => { const d = diasEntre(B.h, x.fecha_plan), hecha = x.estado === 'HECHA'; return `<div class="cul-tk"><span>${esc(cap(x.nombre))}${hecha && x.responsable ? `<br><span class="cul-s">${esc(cap(x.responsable))}${num(x.horas) ? ` · ${dec(x.horas)} h` : ''}</span>` : ''}</span>${chip(hecha ? `✓ ${dia(x.fecha_hecha)}` : d < 0 ? `Atrasada ${-d} d` : d === 0 ? 'Hoy' : dia(x.fecha_plan), hecha ? 'v' : d < 0 ? 'a' : d === 0 ? 'z' : '')}${ed ? (hecha ? ibtn('deshacer', x.id, 'Volver a pendiente', 'ti-arrow-back-up') : `${ibtn('hacer', x.id, 'Marcar como hecha', 'ti-check')}${x.tipo === 'TRASPLANTE' ? '' : ibtn('omitir', x.id, 'Omitir', 'ti-player-skip-forward')}`) : ''}</div>`; }).join('') || '<p class="tk-vacio">Sin labores en esta etapa.</p>' });
        listaAl(ctx.pDet.querySelector('.cul-als'), mis.map((a) => ({ ...a, l: PR[a.p][1] === 'Aviso' ? 'Aviso' : l.codigo })), 'Sin alertas: el lote va al día.');
      },
      accion: async (a, el, ctx, f) => {
        const v = () => ctx.recargar();
        if (a === 'etapa') { f.etapa = Number(el.dataset.k); return ctx.pintar(); }
        if (a === 'ver') { f.ver = el.dataset.k; return ctx.pintar(); }
        if (await comunes(a, ctx, B) || await window.CUL.etapaAccion(a, el, ctx, B, K, l, f.etapa || Math.min(etapa(B, l), 8), v)) return null;
        if (a === 'gasto') return ventanaGasto(ctx, B, { lote: l }, v);
        if (a === 'medir') return ventanaMedicion(ctx, B, l, v);
        if (a === 'extra') return ventanaLaborExtra(ctx, B, l, v);
        if (a === 'editar') return ventanaLote(ctx, B, l, v);
        if (a === 'cerrar') return C.ventana({ titulo: `Cerrar el lote ${l.codigo}`, sub: 'Las labores pendientes se omiten y el lote deja de recibir registros', valor: { fecha: B.h }, campos: [{ k: 'fecha', t: 'Fecha de cierre', tipo: 'fecha', max: B.h, req: true, ancho: 2 }], textoBoton: 'Cerrar lote', guardar: async (x) => { await rpc(ctx, 'cul_lote_estado', { p_id: l.id, p_accion: 'CERRAR', p_fecha: x.fecha }); aviso('Lote cerrado'); await v(); } });
        if (a === 'reabrir') { await rpc(ctx, 'cul_lote_estado', { p_id: l.id, p_accion: 'REABRIR' }); aviso('Lote reabierto'); return v(); }
        if (a === 'anular') return pedir(`Anular el lote ${l.codigo}`, 'Solo se puede si no tiene costos ni cortes', async (m) => { await rpc(ctx, 'cul_lote_estado', { p_id: l.id, p_accion: 'ANULAR', p_motivo: m }); f.lote = ''; aviso('Lote anulado'); await v(); }, 'Anular lote');
        return accLabor(a, el, ctx, B, l, v);
      },
      clic: (e) => { const b = e.target.closest('[data-al]'); if (b && b.dataset.al !== 'cul-lotes') ir(b.dataset.al, b.dataset.i); } });
  };

  // ================= Labores de campo =================
  window.PANTALLAS['cul-labores'] = (cont) => {
    let B, filas = [];
    const cols = (ctx, acc) => [['Fecha', 'texto', (x) => dia(x.fecha_hecha || x.fecha_plan)], ['Lote', 'texto', (x) => x.l.codigo], ['Etapa', 'texto', (x) => cap(datoEt(B, x.etapa).corto)], ['Labor', 'texto', (x) => cap(x.nombre)], ['Tipo', 'texto', (x) => cap(x.tipo)], ['Responsable', 'texto', (x) => cap(x.responsable || '')], ['Horas', 'numero', (x) => num(x.horas)], ['Observaciones', 'texto', (x) => cap(x.observaciones || '')], ['Estado', 'texto', (x) => x.sit, (x) => chip(x.sit, x.estado === 'HECHA' ? 'v' : x.estado === 'OMITIDA' ? '' : x.fecha_plan < B.h ? 'a' : x.fecha_plan === B.h ? 'z' : '')],
      ...(acc && ctx.ed ? [['', 'texto', () => '', (x) => (x.estado !== 'PENDIENTE' ? ibtn('deshacer', x.id, 'Volver a pendiente', 'ti-arrow-back-up') : `${ibtn('hacer', x.id, 'Marcar como hecha', 'ti-check')}${x.tipo === 'TRASPLANTE' ? '' : ibtn('omitir', x.id, 'Omitir', 'ti-player-skip-forward')}`)]] : [])];
    const VER = [['hoy', 'Por hacer hasta hoy'], ['semana', 'Próximos 7 días'], ['todas', 'Todas las pendientes'], ['hechas', 'Hechas'], ['omitidas', 'Omitidas']];
    pantalla(cont, { titulo: 'Labores de campo', icono: 'ti-checklist', f: { ver: 'hoy', lote: '', tipo: '' },
      cargar: async (ctx) => { B = await destinos(ctx, await base(ctx)); },
      filtros: (ctx) => [`${C.fSel('ver', 'Mostrar', VER)}${C.fSel('lote', 'Lote', B.lotes.map((l) => [l.id, `${l.codigo} · ${cap(l.variedad)}`]), { todos: 'Todos' })}${C.fSel('tipo', 'Tipo', [...TIPOS, ['TRASPLANTE', 'Trasplante']], { todos: 'Todos' })}`, `${ctx.ed && B.lotes.some((l) => l.estado === 'ACTIVO') ? boton('labor_nueva', 'Nueva labor', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
      pintar: (ctx, f) => {
        if (bienvenida(ctx, B)) return;
        const ver = f.ver, tope = sumaDias(B.h, 7);
        filas = B.labores.map((x) => ({ ...x, l: B.lotes.find((l) => l.id === x.lote_id) })).filter((x) => x.l && (!f.lote || String(x.lote_id) === f.lote) && (!f.tipo || x.tipo === f.tipo) && (ver === 'hechas' ? x.estado === 'HECHA' : ver === 'omitidas' ? x.estado === 'OMITIDA' : x.estado === 'PENDIENTE' && (ver === 'todas' || (ver === 'hoy' ? x.fecha_plan <= B.h : x.fecha_plan > B.h && x.fecha_plan <= tope))));
        filas.forEach((x) => { const d = diasEntre(B.h, x.fecha_plan); x.sit = x.estado === 'HECHA' ? 'Hecha' : x.estado === 'OMITIDA' ? 'Omitida' : d < 0 ? `Atrasada ${diasT(-d)}` : d === 0 ? 'Hoy' : `En ${diasT(d)}`; });
        if (ver === 'hechas') filas.sort((a, b) => b.fecha_hecha.localeCompare(a.fecha_hecha));
        ctx.pDet.innerHTML = '<div class="cul"><div class="cul-t"></div></div>'; C.tabla(ctx.pDet.querySelector('.cul-t'), cols(ctx, true), filas, { vacio: ver === 'hoy' ? 'No hay labores pendientes hasta hoy.' : 'Sin labores para estos filtros.' });
      },
      accion: async (a, el, ctx) => { if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Labores de campo', parametros: [`Mostrar: ${VER.find(([k]) => k === ctx.f.ver)[1]}`], cols: cols(ctx, false), filas, total: false }); if (a === 'labor_nueva') return ventanaLaborExtra(ctx, B, B.lotes.find((l) => String(l.id) === ctx.f.lote && l.estado === 'ACTIVO') || null, () => ctx.recargar()); if (await comunes(a, ctx, B)) return null; return accLabor(a, el, ctx, B, null, () => ctx.recargar()); } });
  };
})();
