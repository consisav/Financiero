// Distribución y Rutas · Motor de optimización (VRP). Expone window.DR.motor:
//   planificar(op)   reparte las paradas entre varios vehículos y ordena cada recorrido.
//   revisar(v, us)   horas, costo y avisos de un recorrido, con las mismas reglas que Planificación.
//   Toma en cuenta: capacidad en peso y volumen, temperatura, horario de recepción y hora comprometida, prioridad, turno y horas extra,
//   tráfico histórico por hora, zonas rojas, peajes, restricciones viales, costo por kilómetro y equilibrio de horas entre vehículos.
//   Método: inserción de menor costo y mejora por quitar y volver a poner grupos de paradas (LNS), con semilla fija: los mismos
//   datos dan el mismo resultado salvo que la computadora alcance a probar más o menos combinaciones en el tiempo dado.
(function () {
  const D = window.DR, R = D.reglas, { num, r2, km, conGps, pt } = D;
  const RODEO = 1.35, VELOCIDAD = 25;
  // peso del equilibrio y costo fijo (Q) de sacar un vehículo más.
  const CRITERIOS = { COSTO: { t: 'Menor costo', equilibrio: 0, fijo: 60 }, MIXTO: { t: 'Intermedio', equilibrio: 0.35, fijo: 20 }, EQUILIBRIO: { t: 'Carga equilibrada', equilibrio: 1.5, fijo: 0 } };
  const Q_MINUTO = 0.6;
  const frioOk = (veh, temp) => { const c = veh?.tipo_carga; return !c || (temp === 'CONGELADO' ? ['CONGELADA', 'MIXTA'].includes(c) : temp === 'REFRIGERADO' ? ['REFRIGERADA', 'CONGELADA', 'MIXTA'].includes(c) : true); };

  // op: { vehiculos: [{ k, veh, origen, origenId, destino, regresa, salida (min), fin (min o null), minutos, kg0, m30 }],
  //       unidades: [{ id, p (punto), kg, m3, temp, limite (min), prioridad, actual (k), solo (k), puede (Set de k), recoge (punto) }],
  //       criterio, dias, geocercas, extraMax (min), ms, avance(fracción) }
  async function planificar(op) {
    const { vehiculos: vs, unidades: us, criterio = 'MIXTO', dias = [], geocercas = [], extraMax = 60, ms = 2500, avance } = op, C = CRITERIOS[criterio] || CRITERIOS.MIXTO;
    // Lugares: cada parada y los puntos de salida, llegada y recogida que use algún vehículo.
    const nodos = [], idx = new Map(), nodo = (g, id) => { const k = `${id}|${g.lat},${g.lng}`; if (!idx.has(k)) { idx.set(k, nodos.length); nodos.push({ g, id }); } return idx.get(k); };
    us.forEach((u) => { u.n = nodo(pt(u.p), u.p.id); u.nr = u.recoge ? nodo(u.recoge, -2) : -1; });
    vs.forEach((v) => { v.no = v.origen ? nodo(v.origen, v.origenId || 0) : -1; const d = v.destino || v.origen; v.nd = d && v.regresa !== false ? nodo(d, 0) : -1; });
    const N = nodos.length, kms = new Float32Array(N * N); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) kms[i * N + j] = km(nodos[i].g, nodos[j].g) * RODEO;
    // Minutos y penalización de cada tramo por hora; se calculan la primera vez que se usan. Cambian con la bodega y el tipo de vehículo.
    const tablas = new Map();
    vs.forEach((v) => {
      const k = `${v.veh?.bodega_salida || v.bodega_id || 0}|${v.veh?.tipo || ''}`;
      if (!tablas.has(k)) tablas.set(k, { min: new Float32Array(N * N * 24).fill(-1), pen: new Float32Array(N * N * 24), gs: R.aplican(geocercas, v.veh, dias), fn: v.minutos, memo: new Map() });
      v.tb = tablas.get(k); v.qkm = num(v.veh?.costo_km) + (num(v.veh?.rendimiento_km_galon) && num(op.galon) ? num(op.galon) / num(v.veh.rendimiento_km_galon) : 0) || 2;
    });
    function tramo(tb, a, b, t) {
      const h = Math.floor((((t % 1440) + 1440) % 1440) / 60), i = (a * N + b) * 24 + h; if (tb.min[i] >= 0) return i;
      const A = nodos[a], B = nodos[b], k = kms[a * N + b], x = tb.fn?.(A.id, B.id, k, t), m = x ? x.minutos : (k / VELOCIDAD) * 60; tb.min[i] = m;
      if (tb.gs.length) { const c = R.toca(A.g, B.g, tb.gs, h * 60 + 30, m, tb.memo); tb.pen[i] = c.peaje + 25 * c.rojas.length + 80 * c.viales.length; }
      return i;
    }
    // Lo que ya va a bordo (solo) no se puede rechazar por capacidad.
    vs.forEach((v) => { const p = us.filter((u) => u.solo === v.k), t = (k) => p.reduce((s, u) => s + u[k], 0); v.ckg = num(v.veh?.capacidad_kg) && Math.max(num(v.veh.capacidad_kg), num(v.kg0) + t('kg')); v.cm3 = num(v.veh?.capacidad_m3) && Math.max(num(v.veh.capacidad_m3), num(v.m30) + t('m3')); });
    const wcache = new Map(), espera = (u, t) => { const q = u.id * 1440 + (((Math.round(t) % 1440) + 1440) % 1440); let w = wcache.get(q); if (!w) { w = R.recepcion(u.p, t); wcache.set(q, w); } return w; };
    // Costo de un recorrido en quetzales equivalentes; Infinity si no cabe.
    function costo(v, r) {
      if (!r.length) return { q: 0, min: 0, km: 0 };
      let kg = num(v.kg0), m3 = num(v.m30), t = v.salida, d = 0, q = v.fijo === false ? 0 : C.fijo, a = v.no;
      for (const u of r) { kg += u.kg; m3 += u.m3; }
      if ((v.ckg && kg > v.ckg + 1e-6) || (v.cm3 && m3 > v.cm3 + 1e-6)) return { q: Infinity };
      const ir = (b) => { if (a >= 0) { const i = tramo(v.tb, a, b, t); t += v.tb.min[i]; q += v.tb.pen[i]; d += kms[a * N + b]; } a = b; };
      const rec = r.find((u) => u.nr >= 0 && u.actual !== v.k); if (rec) { ir(rec.nr); t += 15; }
      for (const u of r) {
        ir(u.n); const w = espera(u, t); if (w.tarde) q += 60 + 1.5 * w.tarde; t += w.espera;
        if (u.limite != null && t > u.limite) q += 80 + 3 * (t - u.limite);
        if (u.prioridad === 'ALTA') q += 0.2 * (t - v.salida);
        if (u.final) q -= 0.5 * (t - v.salida);
        if (u.actual && u.actual !== v.k) q += 3;
        t += num(u.p.servicio_min ?? 10);
      }
      if (v.nd >= 0) ir(v.nd);
      const min = t - v.salida; if (v.fin != null && t > v.fin) { if (t > v.fin + extraMax && !v.libre) return { q: Infinity }; q += 1.5 * (t - v.fin); } else if (v.fin == null && min > 840 && !v.libre) return { q: Infinity };
      return { q: q + min * Q_MINUTO + d * v.qkm, min, km: d };
    }
    const puede = (v, u) => (!u.solo || u.solo === v.k) && (!u.puede || u.puede.has(v.k)) && (u.solo === v.k || frioOk(v.veh, u.temp));
    // Equilibrio: castiga las horas al cuadrado, así una hora más pesa más en quien ya va cargado.
    let media = 1; const eq = (m) => (C.equilibrio ? (C.equilibrio * Q_MINUTO * m * m) / media : 0);
    const valor = (c) => c.q + eq(c.min || 0);
    function mejorLugar(v, r, c0, u) {
      let mq = Infinity, mi = -1; if (!puede(v, u)) return { q: mq, i: mi };
      const base = valor(c0); if (base === Infinity) return { q: mq, i: mi }; for (let i = 0; i <= r.length; i++) { const x = r.slice(); x.splice(i, 0, u); const q = valor(costo(v, x)) - base; if (q < mq) { mq = q; mi = i; } }
      return { q: mq, i: mi };
    }
    // Pone las paradas pendientes: primero la que más pierde si espera (arrepentimiento entre su mejor y su segundo vehículo).
    function insertar(S, pend) {
      const lug = pend.map((u) => vs.map((v, k) => mejorLugar(v, S.r[k], S.c[k], u)));
      const vivos = pend.map((_, i) => i);
      while (vivos.length) {
        let sel = -1, sv = -1, mejor = -Infinity;
        for (const i of vivos) {
          let a = Infinity, b = Infinity, k = -1; lug[i].forEach((x, j) => { if (x.q < a) { b = a; a = x.q; k = j; } else if (x.q < b) b = x.q; });
          if (k < 0 || a === Infinity) continue;
          const arre = (b === Infinity ? 1e6 : b - a) - a * 1e-3 + (pend[i].prioridad === 'ALTA' ? 20 : 0); if (arre > mejor) { mejor = arre; sel = i; sv = k; }
        }
        if (sel < 0) break;
        S.r[sv].splice(lug[sel][sv].i, 0, pend[sel]); S.c[sv] = costo(vs[sv], S.r[sv]); vivos.splice(vivos.indexOf(sel), 1);
        for (const i of vivos) lug[i][sv] = mejorLugar(vs[sv], S.r[sv], S.c[sv], pend[i]);
      }
      S.fuera = vivos.map((i) => pend[i]);
    }
    const total = (S) => S.c.reduce((t, c) => t + valor(c), 0) + S.fuera.reduce((t, u) => t + (u.prioridad === 'ALTA' ? 8000 : 4000), 0);
    const copia = (S) => ({ r: S.r.map((x) => x.slice()), c: S.c.slice(), fuera: S.fuera.slice() });
    let semilla = 20634; const azar = () => { semilla = (semilla * 1103515245 + 12345) & 0x7fffffff; return semilla / 0x7fffffff; };
    // Horas promedio esperadas, para que el equilibrio no dependa del tamaño del día.
    media = Math.max(60, us.reduce((t, u) => t + num(u.p.servicio_min ?? 10) + 15, 0) / Math.max(1, vs.length));
    let S = { r: vs.map(() => []), c: vs.map(() => ({ q: 0, min: 0, km: 0 })), fuera: [] }; insertar(S, us.slice());
    // Pasa un pedazo del recorrido más largo al más corto: así se abre un vehículo desocupado, algo que de a una parada nunca conviene.
    function partir(X) {
      const o = vs.map((_, k) => k).sort((a, b) => (X.c[b].min || 0) - (X.c[a].min || 0)), de = o[0], a = o[o.length - 1 - (vs.length > 3 && azar() < 0.4 ? 1 : 0)], r = X.r[de]; if (r.length < 2 || a === de) return;
      const n = 1 + Math.floor(azar() * Math.ceil(r.length * 0.7)), i = Math.floor(azar() * (r.length - n + 1)), pasan = r.slice(i, i + n).filter((u) => puede(vs[a], u)), Q = new Set(pasan);
      X.r[de] = r.filter((u) => !Q.has(u)); X.r[a] = azar() < 0.5 ? [...X.r[a], ...pasan] : [...pasan, ...X.r[a]]; X.c[de] = costo(vs[de], X.r[de]); X.c[a] = costo(vs[a], X.r[a]);
    }
    let mejor = copia(S), vm = total(S), va = vm; const ini = performance.now(); let pausa = ini, vueltas = 0;
    const tope = Math.min(ms, 400 + us.length * 60);
    while (us.length > 1 && vs.length && performance.now() - ini < tope) {
      const X = copia(S), n = Math.max(1, Math.min(us.length, Math.round(us.length * (0.08 + 0.27 * azar())), 30)), puestas = X.r.flat(); let quitar;
      if (C.equilibrio && vs.length > 1 && azar() < 0.12) quitar = [];
      else if (azar() < 0.55 && puestas.length) { const c = puestas[Math.floor(azar() * puestas.length)]; quitar = puestas.map((u) => [kms[c.n * N + u.n] * (0.7 + 0.6 * azar()), u]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]); }
      else if (azar() < 0.4 && vs.length > 1) { const k = Math.floor(azar() * vs.length); quitar = X.r[k].slice(0, 40); }
      else quitar = puestas.map((u) => [azar(), u]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
      const Q = new Set(quitar); X.r.forEach((r, k) => { if (r.some((u) => Q.has(u))) { X.r[k] = r.filter((u) => !Q.has(u)); X.c[k] = costo(vs[k], X.r[k]); } });
      if (!quitar.length) partir(X);
      insertar(X, [...X.fuera, ...quitar]); const v = total(X), temple = 0.01 * vm * (1 - (performance.now() - ini) / tope);
      if (v < va + temple * azar()) { S = X; va = v; } if (v < vm - 1e-6) { mejor = copia(X); vm = v; }
      vueltas++; if (performance.now() - pausa > 60) { avance?.(Math.min(1, (performance.now() - ini) / tope)); await new Promise((r) => setTimeout(r)); pausa = performance.now(); }
    }
    const motivo = (u) => {
      const a = vs.filter((v) => (!u.solo || u.solo === v.k) && (!u.puede || u.puede.has(v.k))); if (!a.length) return u.puede ? 'Ningún vehículo lleva libre lo que pide' : 'No hay vehículos disponibles';
      const b = a.filter((v) => frioOk(v.veh, u.temp)); if (!b.length) return `Necesita vehículo para producto ${u.temp === 'CONGELADO' ? 'congelado' : 'refrigerado'}`;
      if (!b.some((v) => !(num(v.veh?.capacidad_kg) && u.kg > num(v.veh.capacidad_kg)) && !(num(v.veh?.capacidad_m3) && u.m3 > num(v.veh.capacidad_m3)))) return 'No cabe en ningún vehículo: divide el pedido';
      return b.some((v) => costo(v, [u]).q < Infinity) ? 'Ya no hay capacidad o tiempo en los vehículos elegidos' : 'No alcanza el turno para ir y volver';
    };
    return { rutas: vs.map((v, i) => ({ v, us: mejor.r[i] })), fuera: mejor.fuera.map((u) => ({ u, motivo: motivo(u) })), vueltas };
  }

  // Revisión detallada de un recorrido para mostrarlo.
  function revisar(v, us, op = {}) {
    const rec = us.find((u) => u.recoge && u.actual !== v.k), extra = rec ? [{ id: -2, nombre: 'Recoger la carga', latitud: rec.recoge.lat, longitud: rec.recoge.lng, servicio_min: 15 }] : [], n = extra.length;
    const E = R.evaluar({ origen: v.origen, origenId: v.origenId, destino: v.destino, regresa: v.regresa !== false, paradas: [...extra, ...us.map((u) => u.p)], salida: R.hhmm(v.salida), vehiculo: v.veh, personal: v.personal || [], minutos: v.minutos, geocercas: op.geocercas, dias: op.dias, galon: op.galon, fecha: op.fecha });
    if (n) { E.recoge = E.ls.shift(); E.avisos.forEach((a) => { if (a.i > 0) a.i -= n; else if (a.i === 0) a.i = null; }); }
    const kg = num(v.kg0) + us.reduce((t, u) => t + u.kg, 0), m3 = num(v.m30) + us.reduce((t, u) => t + u.m3, 0), ck = num(v.veh?.capacidad_kg), cm = num(v.veh?.capacidad_m3), avisa = (i, texto, dato = '', grave = true) => E.avisos.push({ i, texto, dato, grave });
    if (ck && kg > ck) avisa(null, 'La carga pesa más que la capacidad del vehículo', `${r2(kg)} de ${ck} kg`);
    if (cm && m3 > cm) avisa(null, 'La carga ocupa más que el espacio del vehículo', `${r2(m3)} de ${cm} m³`);
    let t = v.salida + (E.recoge ? E.recoge.min + 15 : 0);
    us.forEach((u, i) => { t += E.ls[i].min; E.ls[i].t = t; if (u.limite != null && t > u.limite) avisa(i, 'Llegaría después de la hora comprometida', R.hhmm(u.limite)); t += E.ls[i].espera + num(u.p.servicio_min ?? 10); if (!frioOk(v.veh, u.temp)) avisa(i, 'El pedido necesita otro tipo de vehículo', u.temp.toLowerCase()); if (u.p.geo_por_confirmar) avisa(i, 'Ubicación por confirmar', '', false); });
    E.ls.forEach((x, i) => { x.avisos = E.avisos.filter((a) => a.i === i); });
    const jornada = v.fin != null ? Math.max(1, v.fin - v.salida) : 480;
    return { ...E, kg: r2(kg), m3: Math.round(m3 * 1000) / 1000, carga: Math.max(ck ? kg / ck : 0, cm ? m3 / cm : 0), conCapacidad: !!(ck || cm), jornada, uso: E.total / jornada, extra: Math.max(0, E.total - jornada) };
  }

  // Peso, volumen y temperatura de lo que lleva una parada: los del pedido y, en lo demás, la ficha de transporte del producto.
  function cargaDe(prods, lineas, fichas) {
    const t = { kg: 0, m3: 0, temp: 'AMBIENTE', sin: 0 }, N = ['AMBIENTE', 'FRESCO', 'REFRIGERADO', 'CONGELADO'];
    prods.forEach((x) => {
      const ls = lineas.filter((l) => l.producto_id === x.producto_id), c = ls.reduce((s, l) => s + num(l.cantidad), 0), f = fichas.get(x.producto_id), u = (k) => (c ? ls.reduce((s, l) => s + num(l.cantidad) * num(l[k]), 0) / c : num(f?.[k]));
      t.kg += num(x.cantidad) * u('peso_kg'); t.m3 += num(x.cantidad) * u('volumen_m3'); if (num(x.cantidad) > 0 && !u('peso_kg')) t.sin++;
      [...ls.map((l) => l.temperatura), ls.length ? null : f?.temperatura].forEach((y) => { if (y && N.indexOf(y) > N.indexOf(t.temp)) t.temp = y; });
    });
    return t;
  }

  // Medidas de equilibrio de un grupo de horas: diferencia entre el que más y el que menos trabaja, y coeficiente de variación.
  function equilibrio(horas) {
    const n = horas.length; if (n < 2) return { rango: 0, cv: 0, media: horas[0] || 0 };
    const m = horas.reduce((a, b) => a + b, 0) / n, s = Math.sqrt(horas.reduce((t, x) => t + (x - m) ** 2, 0) / n); return { rango: Math.max(...horas) - Math.min(...horas), cv: m ? s / m : 0, media: m };
  }
  D.motor = { planificar, revisar, cargaDe, equilibrio, CRITERIOS, frioOk, conGps };
})();
