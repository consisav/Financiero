// Distribución y Rutas · Reglas de la planificación (usa los catálogos del script 632). Expone window.DR.reglas:
//   cargar(ctx)      minutos con IA, geocercas activas de la empresa y precio promedio del galón de los últimos viajes cerrados.
//   evaluar(op)      hora de llegada, espera y avisos de cada parada, y peajes y costo estimado del recorrido.
//   optimizar(op)    orden de las paradas con menos tiempo que respeta horarios, prioridad, zonas rojas, restricciones y peajes.
//   Los tramos se miden en línea recta (con factor de rodeo): los cruces con geocercas son estimados, no siguen las calles.
(function () {
  const D = window.DR, { num, r2, kmCalle, conGps, pt } = D;
  const { esc } = window.UI, { fmt } = window.BANCOS;
  const VELOCIDAD = 25;
  const aMin = (h) => { if (!h) return null; const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); };
  const mod = (m) => ((m % 1440) + 1440) % 1440;
  const hhmm = (m) => `${String(Math.floor(mod(m) / 60)).padStart(2, '0')}:${String(Math.round(mod(m)) % 60).padStart(2, '0')}`;
  // ¿El minuto m cae entre d y h? (la ventana puede cruzar la medianoche)
  const entre = (m, d, h) => mod(m - d) <= mod(h - d);
  // ¿Todo el recorrido cabe en la ventana?
  const cabe = (ini, total, d, h) => mod(ini - d) + total <= (mod(h - d) || 1440);

  async function cargar(ctx) {
    const { sb, sel } = ctx;
    const [t, g, v, h] = await Promise.all([sb.from('dr_tiempos_ia').select('*').eq('localidad_id', sel.loc),
      sb.from('dr_geocercas').select('*').eq('localidad_id', sel.loc).eq('activo', true).order('id'),
      sb.from('dr_viajes').select('combustible_galones, combustible_valor').eq('localidad_id', sel.loc).eq('estado', 'CERRADO').gt('combustible_galones', 0).order('fecha', { ascending: false }).limit(50), sb.rpc('dr_trafico', { p_loc: sel.loc })]);
    const vs = (v.error ? [] : v.data || []).filter((x) => num(x.combustible_galones) > 0 && num(x.combustible_valor) > 0), gal = vs.reduce((t, x) => t + num(x.combustible_galones), 0);
    // Minutos calculados con IA en los últimos 30 días (script 625); sin ellos se usa la distancia.
    const ia = new Map((t.error ? [] : t.data || []).filter((x) => Date.now() - new Date(x.calculado_en) < 30 * 864e5).map((x) => [`${x.bodega_id || 0}-${x.desde_punto_id || 0}-${x.hasta_punto_id || 0}`, x]));
    ia.trafico = h?.error || !h?.data?.horas ? null : trafico(h.data);
    return { ia, geocercas: g.error ? [] : g.data || [], galon: gal ? vs.reduce((t, x) => t + num(x.combustible_valor), 0) / gal : 0 };
  }

  // Tráfico histórico propio (script 634): minutos medidos en cada tramo y velocidad mediana de cada hora.
  function trafico({ horas, tramos }) {
    const pares = new Map(), memo = new Map();
    (tramos || []).forEach(([b, d, h, hr, m]) => { const k = `${b}-${d}-${h}`; if (!pares.has(k)) pares.set(k, []); pares.get(k).push([hr, m]); });
    return { velocidad: (hr) => num(horas[hr]) || VELOCIDAD, medido: tramos?.length || 0, propias: horas.filter((x) => num(x) !== VELOCIDAD).length,
      par(k, hr) {
        const q = `${k}@${hr}`; if (memo.has(q)) return memo.get(q);
        const ms = (pares.get(k) || []).filter((x) => Math.abs(x[0] - hr) <= 2).map((x) => num(x[1])).sort((a, b) => a - b), n = ms.length, v = n >= 3 ? Math.max(1, Math.round((ms[(n - 1) >> 1] + ms[n >> 1]) / 2)) : null;
        memo.set(q, v); return v;
      } };
  }
  // Minutos de un tramo, con la misma preferencia que los tiempos del viaje: IA de hoy, medido a esa hora, IA del mes y velocidad de la hora.
  const minutosIa = (ia, bodega) => (de, a, km, t = 720) => {
    const k = `${de && a ? 0 : bodega || 0}-${de}-${a}`, x = ia.get(k), T = ia.trafico, hr = Math.floor(mod(t) / 60);
    if (!T || (x && Date.now() - new Date(x.calculado_en) < 864e5)) return x;
    const m = T.par(k, hr); if (m) return { minutos: m, nota: 'Mediana de lo medido en este tramo a esa hora' };
    if (x) return x;
    const v = T.velocidad(hr); return km && v !== VELOCIDAD ? { minutos: Math.max(1, Math.round((km / v) * 60)), nota: `Velocidad medida a esa hora: ${v} km/h` } : undefined;
  };

  // ---------------- Geometría (plano local en km) ----------------
  const plano = (p, o) => [(p.lng - o.lng) * 111.32 * Math.cos((o.lat * Math.PI) / 180), (p.lat - o.lat) * 110.57];
  const poligono = (g) => (g.poligono || []).map((x) => ({ lat: num(x[0]), lng: num(x[1]) }));
  function dentro(p, g) {
    if (g.forma !== 'POLÍGONO') return conGps(g) && D.km(p, pt(g)) * 1000 <= num(g.radio_m);
    const q = poligono(g); let si = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i].lat > p.lat !== q[j].lat > p.lat && p.lng < ((q[j].lng - q[i].lng) * (p.lat - q[i].lat)) / (q[j].lat - q[i].lat) + q[i].lng) si = !si;
    return q.length > 2 && si;
  }
  const lado = (a, b, c) => Math.sign((b.lng - a.lng) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lng - a.lng));
  const corta = (a, b, c, d) => lado(a, b, c) !== lado(a, b, d) && lado(c, d, a) !== lado(c, d, b);
  function cruza(a, b, g) {
    if (dentro(a, g) || dentro(b, g)) return true;
    if (g.forma === 'POLÍGONO') { const q = poligono(g); return q.length > 2 && q.some((x, i) => corta(a, b, x, q[(i + 1) % q.length])); }
    if (!conGps(g)) return false;
    const o = pt(g), [ax, ay] = plano(a, o), [bx, by] = plano(b, o), dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy) * 1000 <= num(g.radio_m);
  }
  // Geocercas que afectan al vehículo en esos días.
  const aplican = (gs, vehiculo, dias) => (gs || []).filter((g) => ['ZONA ROJA', 'PEAJE', 'RESTRICCIÓN VIAL'].includes(g.tipo)
    && (!(g.vehiculos || []).length || !vehiculo || g.vehiculos.includes(vehiculo.tipo)) && (!(g.dias || []).length || !(dias || []).length || g.dias.some((d) => dias.includes(d))));
  // Lo que toca el tramo a → b saliendo en el minuto t: el peaje se cobra al entrar; la zona roja cuenta si solo se pasa por ella.
  function toca(a, b, gs, t, m, memo) {
    const r = { peaje: 0, peajes: [], rojas: [], enRoja: [], viales: [] }; if (!a || !b || !gs.length) return r;
    const k = `${a.lat},${a.lng},${b.lat},${b.lng}`; let c = memo?.get(k);
    if (!c) { c = gs.filter((g) => cruza(a, b, g)).map((g) => ({ g, a: dentro(a, g), b: dentro(b, g), d: aMin(g.hora_desde), h: aMin(g.hora_hasta) })); memo?.set(k, c); }
    for (const x of c) {
      if (x.d != null && x.h != null && ![t, t + m / 2, t + m].some((q) => entre(q, x.d, x.h))) continue;
      if (x.g.tipo === 'PEAJE') { if (!x.a) { r.peaje += num(x.g.costo_peaje); r.peajes.push(x.g); } }
      else if (x.g.tipo === 'RESTRICCIÓN VIAL') r.viales.push(x.g);
      else if (x.b) r.enRoja.push(x.g); else if (!x.a) r.rojas.push(x.g);
    }
    return r;
  }
  // Espera y atraso al llegar en el minuto t, según uno o dos horarios de recepción.
  function recepcion(p, t) {
    const vs = [[aMin(p.horario_desde), aMin(p.horario_hasta)], [aMin(p.horario2_desde), aMin(p.horario2_hasta)]].filter(([d, h]) => d != null || h != null).map(([d, h]) => [d ?? 0, h ?? 1439]);
    const m = mod(t); if (!vs.length || vs.some(([d, h]) => entre(m, d, h))) return { espera: 0, tarde: 0 };
    const abre = vs.map(([d]) => d - m).filter((x) => x > 0), cierra = Math.max(...vs.map(([, h]) => h));
    return abre.length ? { espera: Math.min(...abre), tarde: 0 } : { espera: 0, tarde: m - cierra, cierra };
  }

  // op.origenId y op.destino: cuando el recorrido empieza en la calle (re-optimización) y termina en la bodega.
  // op: { origen, paradas, regresa, salida (hh:mm), minutos(desdeId, hastaId, km), vehiculo, personal[], zona_id, geocercas, dias, galon, fecha }
  function evaluar(op) {
    const { origen, paradas, regresa = true, vehiculo, personal = [], dias, fecha = D.hoy() } = op, gs = aplican(op.geocercas, vehiculo, dias), ini = aMin(op.salida) ?? 420, avisos = [], destino = op.destino || origen;
    const avisa = (i, texto, dato = '', grave = true) => avisos.push({ i, texto, dato, grave });
    let prev = origen, antes = op.origenId || 0, t = ini, km = 0, peajes = 0;
    const uno = (g, id, i, p) => {
      const k = prev && g ? kmCalle(prev, g) : 0, x = op.minutos?.(antes, id, k, t), m = x ? x.minutos : k ? Math.max(1, Math.round((k / VELOCIDAD) * 60)) : 0;
      const c = toca(prev, g, gs, t, m), n0 = avisos.length;
      t += m; km += k; peajes += c.peaje;
      const r = { km: k, min: m, ia: !!x?.calculado_en, nota: x?.nota || '', llega: hhmm(t), espera: 0, peaje: c.peaje };
      if (p) {
        const w = recepcion(p, t); r.espera = w.espera;
        if (w.tarde) avisa(i, 'Llega después de su horario de recepción', hhmm(w.cierra));
        if (w.espera >= 15) avisa(i, 'Espera a que abran', `${w.espera} min`, false);
      }
      c.enRoja.forEach((z) => avisa(i, 'Está en una zona roja', z.nombre, false)); c.rojas.forEach((z) => avisa(i, 'El tramo pasa por una zona roja', z.nombre)); c.viales.forEach((z) => avisa(i, 'Restricción vial en el tramo', z.nombre));
      t += r.espera + (p ? num(p.servicio_min ?? 10) : 0); if (g) prev = g; antes = id; r.avisos = avisos.slice(n0); return r;
    };
    const ls = paradas.map((p, i) => uno(conGps(p) ? pt(p) : null, p.id, i, p)), vuelta = regresa && paradas.length ? uno(destino, 0, -1, null) : null, total = t - ini;
    if (paradas.length) {
      const v = vehiculo, d = aMin(v?.circula_desde), h = aMin(v?.circula_hasta), tramo = (a, b) => `${String(a).slice(0, 5)} a ${String(b).slice(0, 5)}`;
      if (d != null && h != null && !cabe(ini, total, d, h)) avisa(null, 'El recorrido sale del horario en que circula el vehículo', tramo(v.circula_desde, v.circula_hasta));
      if (v?.restricciones) avisa(null, 'Restricción del vehículo', v.restricciones, false);
      const hab = { PELIGROSA: 'MATERIALES PELIGROSOS', REFRIGERADA: 'CADENA DE FRÍO', CONGELADA: 'CADENA DE FRÍO' }[v?.tipo_carga], gente = personal.filter(Boolean);
      if (hab && gente.length && !gente.some((x) => (x.habilidades || []).includes(hab))) avisa(null, 'Por el tipo de carga, alguien del viaje debe tener la habilidad', hab);
      gente.forEach((x) => {
        const a = aMin(x.turno_desde), b = aMin(x.turno_hasta);
        if (a != null && b != null && !cabe(ini, total, a, b)) avisa(null, 'El recorrido sale del turno de', `${x.nombre} (${tramo(x.turno_desde, x.turno_hasta)})`);
        if (op.zona_id && (x.zonas_ids || []).length && !x.zonas_ids.map(Number).includes(Number(op.zona_id))) avisa(null, 'La zona de la ruta no está asignada a', x.nombre, false);
        if (x.licencia_vence && String(x.licencia_vence).slice(0, 10) < fecha) avisa(null, 'Licencia vencida de', x.nombre);
      });
    }
    const rend = num(vehiculo?.rendimiento_km_galon), combustible = rend && num(op.galon) ? (km / rend) * num(op.galon) : 0, operacion = km * num(vehiculo?.costo_km);
    return { ls, vuelta, total, km: r2(km), fin: hhmm(t), avisos, costo: { combustible: r2(combustible), operacion: r2(operacion), peajes: r2(peajes), total: r2(combustible + operacion + peajes) } };
  }

  // Puntaje de un orden, en minutos: viaje, espera y atención, más lo que se quiere evitar.
  function optimizar(op) {
    const { origen, regresa = true } = op, gs = aplican(op.geocercas, op.vehiculo, op.dias), ini = aMin(op.salida) ?? 420, memo = new Map(), kms = new Map(), ps = op.paradas.map((p) => ({ p, g: pt(p) })), bod = { g: origen, id: 'B' };
    ps.forEach((x, i) => { x.id = i; });
    const dist = (a, b) => { const k = `${a.id}-${b.id}`; let v = kms.get(k); if (v == null) { v = (kmCalle(a.g, b.g) / VELOCIDAD) * 60; kms.set(k, v); } return v; };
    const puntos = (orden) => {
      let t = ini, extra = 0, prev = origen ? bod : null;
      const va = (x) => { if (!prev) return; const m = op.minutos?.(prev.p?.id || 0, x.p?.id || 0, kmCalle(prev.g, x.g), t)?.minutos ?? dist(prev, x); if (gs.length) { const c = toca(prev.g, x.g, gs, t, m, memo); extra += c.peaje + 45 * c.rojas.length + 120 * c.viales.length; } t += m; };
      for (const x of orden) {
        va(x); const w = recepcion(x.p, t); t += w.espera; if (w.tarde) extra += 60 + 2 * w.tarde;
        if (x.p.prioridad === 'ALTA') extra += 0.3 * (t - ini);
        t += num(x.p.servicio_min ?? 10); prev = x;
      }
      if (regresa && origen && orden.length) va(bod);
      return t - ini + extra;
    };
    const corto = D.optimizar(origen, ps.map((x) => ({ ...x.g, x })), regresa).map((y) => y.x), limite = performance.now() + 1500;
    let mejor = null, valor = Infinity;
    for (const semilla of [ps, corto]) {
      let r = semilla.slice(), v = puntos(r), sigue = true;
      while (sigue && performance.now() < limite) {
        sigue = false;
        for (let i = 0; i < r.length && performance.now() < limite; i++) for (let k = 0; k < r.length; k++) {
          if (i === k) continue;
          const cand = [r.slice()]; cand[0].splice(k, 0, cand[0].splice(i, 1)[0]);
          if (k > i) cand.push(r.slice(0, i).concat(r.slice(i, k + 1).reverse(), r.slice(k + 1)));
          for (const c of cand) { const n = puntos(c); if (n < v - 1e-6) { r = c; v = n; sigue = true; } }
        }
      }
      if (v < valor - 1e-6) { mejor = r; valor = v; }
    }
    return mejor.map((x) => x.p);
  }

  // ---------------- Presentación ----------------
  const frase = (a) => `${a.texto}${a.dato ? `: ${a.dato}` : ''}`;
  const icono = (as) => (as?.length ? `<i class="ti ti-alert-triangle ${as.some((a) => a.grave) ? 'pc-rojo' : 'dr-ambar'}" role="img" aria-label="${esc(as.map(frase).join('. '))}" title="${esc(as.map(frase).join('. '))}"></i> ` : '');
  const lista = (E) => `<ul class="dr-avisos">${[...E.avisos].sort((a, b) => b.grave - a.grave).map((a) => `<li class="${a.grave ? 'grave' : ''}"><i class="ti ${a.grave ? 'ti-alert-triangle' : 'ti-info-circle'}" aria-hidden="true"></i><span>${a.i == null ? '' : a.i < 0 ? '<b>Regreso</b> ' : `<b>${a.i + 1}</b> `}<span>${esc(a.texto)}</span>${a.dato ? ` <em>${esc(a.dato)}</em>` : ''}</span></li>`).join('') || '<li><i class="ti ti-circle-check" aria-hidden="true"></i><span>Sin avisos: el recorrido cumple horarios y restricciones.</span></li>'}</ul>`;
  const detalle = (c) => `Combustible Q ${fmt.monto(c.combustible)} · operación por km Q ${fmt.monto(c.operacion)} · peajes Q ${fmt.monto(c.peajes)}`;
  // Geocercas de referencia en el mapa de la ruta.
  function capas(L, m, gs) {
    (gs || []).forEach((g) => { const st = { color: g.color || '#64748b', weight: 1.5, dashArray: '5 4', fillOpacity: 0.08 }, c = g.forma === 'POLÍGONO' ? (poligono(g).length > 2 ? L.polygon(poligono(g), st) : null) : conGps(g) ? L.circle([num(g.latitud), num(g.longitud)], { ...st, radius: num(g.radio_m) }) : null; c?.bindTooltip(esc(`${g.nombre} · ${g.tipo}`)).addTo(m); });
  }
  D.reglas = { aMin, hhmm, aplican, toca, cargar, minutosIa, evaluar, optimizar, icono, lista, detalle, capas, frase, dentro, cruza, recepcion };
})();
