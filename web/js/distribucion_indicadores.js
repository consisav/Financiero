// Distribución y Rutas · Reportes de indicadores (KPI). Usan la pantalla común de distribucion_reportes.js (window.DR.rep):
//   dr-rep-otif     entregas a tiempo y completas (OTIF) contra lo planificado, y por qué no se cumplió.
//   dr-rep-flota    ocupación de peso y volumen por vehículo, horas productivas y tiempos muertos.
//   dr-rep-costos   costo por kilómetro, por entrega y por unidad entregada.
(function () {
  const { fmt } = window.BANCOS, { esc } = window.UI, D = window.DR;
  const { num, r2, cant, horaGt, leerTodo, conGps, col } = D;
  const { reporte, pct, nomRuta, EST, ejecutado } = D.rep;
  const G = () => window.GRAFICAS, Z = () => G().COLORES;
  const dia = (x) => String(x).slice(0, 10), salio = (v) => ['EN RUTA', 'CERRADO'].includes(v.estado), bien = (p) => ['ENTREGADA', 'PARCIAL'].includes(p.estado);
  const nulo = (e) => { if (!['42P01', '42703', 'PGRST205', 'PGRST204'].includes(e.code)) throw e; return []; };
  const lotes = async (ids, q) => { const out = []; for (let i = 0; i < ids.length; i += 200) out.push(...await leerTodo(() => q(ids.slice(i, i + 200)))); return out; };
  const por = (xs, k) => { const m = new Map(), f = typeof k === 'function' ? k : (x) => x[k]; xs.forEach((x) => { const c = f(x); if (!m.has(c)) m.set(c, []); m.get(c).push(x); }); return m; };
  const placa = (B, id) => B.vehiculos.find((x) => x.id === id)?.placa || 'Sin vehículo', persona = (B, id) => B.ruteros.find((x) => x.id === id)?.nombre || 'Sin piloto';
  const mes = (f) => { const [a, m] = dia(f).split('-'); return `${m}/${a}`; };
  const MAX = 8, tope = (n) => (n > MAX ? ` · ${MAX} de ${n}` : '');
  const horas = (m) => r2(m / 60);

  // ===================== OTIF =====================
  const RES = { OK: 'A tiempo y completa', TARDE: 'Llegó tarde', INCOMPLETA: 'Incompleta', AMBAS: 'Tarde e incompleta', NO: 'No entregada', SIN_PROGRAMAR: 'Pedido sin programar', SIN_HORA: 'Sin hora de llegada' };
  window.PANTALLAS['dr-rep-otif'] = (cont) => reporte(cont, {
    titulo: 'Cumplimiento de entregas (OTIF)', icono: 'ti-target-arrow', archivo: 'otif', productos: true,
    vistas: [['resumen', 'Resumen', 'ti-target-arrow'], ['detalle', 'Entrega por entrega', 'ti-list-details']],
    agrupar: [['CLIENTE', 'Cliente'], ['RUTA', 'Ruta'], ['VEHICULO', 'Vehículo'], ['RUTERO', 'Piloto'], ['MES', 'Mes']],
    filtros: (f) => `<label class="campo" title="Minutos después de la hora límite que todavía cuentan como «a tiempo»."><span>Tolerancia (min)</span><input type="number" name="tolerancia" min="0" max="240" step="5" value="${esc(f.tolerancia)}"></label>`,
    calcular: async ({ ctx, B, rutas, viajes, det, f }) => {
      const { sb } = ctx, hoy = D.hoy(), tol = Math.max(0, num(f.tolerancia)), vj = new Map(viajes.map((v) => [v.id, v]));
      // Lo que todavía está a tiempo de entregarse no cuenta.
      const ps = det.paradas.filter((p) => { const v = vj.get(p.viaje_id); return p.estado !== 'PENDIENTE' || v.estado === 'CERRADO' || dia(v.fecha) < hoy; });
      const [pedidos, tramos, puntos] = await Promise.all([
        lotes(ps.map((p) => p.id), (l) => sb.from('dr_pedidos').select('id, parada_id, entrega_fecha, entrega_hasta').in('parada_id', l).order('id')).catch(nulo),
        lotes(viajes.map((v) => v.id), (l) => sb.from('dr_tramos').select('*').in('viaje_id', l).order('id')).catch(nulo),
        lotes([...new Set(ps.map((p) => p.punto_id).filter(Boolean))], (l) => sb.from('dr_puntos').select('*').in('id', l).order('id'))]);
      const pedDe = por(pedidos, 'parada_id'), ppDe = por(det.pprods, 'parada_id'), punto = new Map(puntos.map((p) => [p.id, p])), tramo = new Map(tramos.filter((t) => !t.regreso).map((t) => [`${t.viaje_id}|${t.hasta_punto_id}`, t]));
      const gt = (fecha, hora) => new Date(`${dia(fecha)}T${String(hora).slice(0, 5)}:00-06:00`);
      const grupo = (p, v) => ({ RUTA: () => nomRuta(rutas, v.ruta_id), VEHICULO: () => placa(B, v.vehiculo_id), RUTERO: () => persona(B, v.piloto_id), MES: () => mes(v.fecha) }[f.agrupar] || (() => p.dr_puntos?.nombre || 'Sin punto'))();
      const xs = ps.map((p) => {
        const v = vj.get(p.viaje_id), pe = pedDe.get(p.id), t = tramo.get(`${v.id}|${p.punto_id}`), pu = punto.get(p.punto_id), pp = ppDe.get(p.id) || [];
        // Hora límite: la comprometida en el pedido; sin ella, la planificada; sin ella, el horario del cliente; sin nada, el mismo día.
        let lim, contra;
        if (pe) { lim = new Date(Math.min(...pe.map((x) => +gt(x.entrega_fecha, x.entrega_hasta)))); contra = 'Hora comprometida'; }
        else if (t?.plan_llegada_en) { lim = new Date(t.plan_llegada_en); contra = 'Hora planificada'; }
        else if (pu?.horario2_hasta || pu?.horario_hasta) { lim = gt(v.fecha, pu.horario2_hasta || pu.horario_hasta); contra = 'Horario del cliente'; }
        else { lim = gt(v.fecha, '23:59'); contra = 'Mismo día'; }
        const ped = pp.reduce((s, x) => s + num(x.cantidad), 0), ent = bien(p) ? pp.reduce((s, x) => s + num(x.entregada), 0) : 0;
        const completa = p.estado === 'ENTREGADA' && pp.every((x) => num(x.entregada) >= num(x.cantidad) - 0.0001), difer = p.llegada_en ? Math.round((new Date(p.llegada_en) - lim) / 60000) : null, aTiempo = difer != null && difer <= (contra === 'Mismo día' ? 0 : tol);
        const r = !bien(p) ? 'NO' : difer == null ? 'SIN_HORA' : aTiempo && completa ? 'OK' : aTiempo ? 'INCOMPLETA' : completa ? 'TARDE' : 'AMBAS';
        return { fecha: dia(v.fecha), v, p, g: grupo(p, v), lim, contra, difer, ped, ent, r, aTiempo: bien(p) && aTiempo, completa };
      });
      // Pedidos vencidos que nunca entraron en un viaje: eran parte de lo planificado. No tienen ruta, vehículo ni piloto.
      if (!f.ruta && !f.vehiculo && !f.rutero) {
        const ay = new Date(`${hoy}T12:00:00Z`); ay.setUTCDate(ay.getUTCDate() - 1); const hasta = f.hasta < hoy ? f.hasta : dia(ay.toISOString());
        (await leerTodo(() => sb.from('dr_pedidos').select('id, numero, documento, entrega_fecha, entrega_hasta, dr_puntos(nombre), dr_pedido_lineas(cantidad)').eq('localidad_id', ctx.sel.loc).eq('estado', 'PENDIENTE').gte('entrega_fecha', f.desde).lte('entrega_fecha', hasta).order('id')).catch(nulo))
          .forEach((d) => xs.push({ fecha: dia(d.entrega_fecha), p: { dr_puntos: d.dr_puntos, documento: d.documento || `Pedido ${d.numero}`, estado: 'PENDIENTE' }, g: { CLIENTE: d.dr_puntos?.nombre || 'Sin punto', MES: mes(d.entrega_fecha) }[f.agrupar] || 'Sin programar', lim: gt(d.entrega_fecha, d.entrega_hasta), contra: 'Hora comprometida', difer: null, ped: (d.dr_pedido_lineas || []).reduce((s, l) => s + num(l.cantidad), 0), ent: 0, r: 'SIN_PROGRAMAR', aTiempo: false, completa: false }));
      }
      // Sin hora de llegada no se puede saber si fue a tiempo: se muestran, pero no entran en los porcentajes.
      const S = (ls) => { const n = ls.filter((x) => x.r !== 'SIN_HORA'); return { n: n.length, t: n.filter((x) => x.aTiempo).length, c: n.filter((x) => x.completa).length, ok: n.filter((x) => x.r === 'OK').length, ped: ls.reduce((s, x) => s + x.ped, 0), ent: ls.reduce((s, x) => s + Math.min(x.ent, x.ped), 0), sh: ls.length - n.length }; };
      const T = S(xs), gs = [...por(xs, 'g').entries()].map(([k, ls]) => ({ k, ...S(ls) })).sort((a, b) => (f.agrupar === 'MES' ? a.k.slice(3).localeCompare(b.k.slice(3)) || a.k.localeCompare(b.k) : b.n - a.n || a.k.localeCompare(b.k)));
      const p100 = (a, b) => (b ? pct(a, b) : ''), fila = (k, a) => [k, a.n, a.t, p100(a.t, a.n), a.c, p100(a.c, a.n), a.ok, p100(a.ok, a.n), p100(a.ent, a.ped), a.sh];
      const filas = gs.map((a) => ({ valores: fila(a.k, a) })); if (filas.length) filas.push({ valores: fila('Total', T), tipo: 'total' });
      // Avance por día (hasta 12 días) o por semana.
      const largo = Math.round((new Date(f.hasta) - new Date(f.desde)) / 864e5) + 1, lunes = (x) => { const d = new Date(`${x}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return dia(d.toISOString()); };
      const tv = [...por(xs, (x) => (largo <= 12 ? x.fecha : lunes(x.fecha))).entries()].map(([k, ls]) => ({ k, ...S(ls) })).filter((x) => x.n).sort((a, b) => a.k.localeCompare(b.k)).slice(-12);
      const fallas = [...por(xs.filter((x) => !['OK', 'SIN_HORA'].includes(x.r)), 'r').entries()].map(([k, ls]) => ({ etiqueta: RES[k], valor: ls.length, texto: `${ls.length} (${pct(ls.length, T.n)} %)` })).sort((a, b) => b.valor - a.valor);
      const agr = { CLIENTE: 'Cliente', RUTA: 'Ruta', VEHICULO: 'Vehículo', RUTERO: 'Piloto', MES: 'Mes' }[f.agrupar], conN = gs.filter((a) => a.n), otif = pct(T.ok, T.n);
      const kpis = [['OTIF', T.n ? `${otif} %` : '—', T.n ? (otif >= 95 ? 'ec-fin' : otif < 80 ? 'ec-alerta' : '') : ''], ['Entregas planificadas', T.n], ['A tiempo', T.n ? `${pct(T.t, T.n)} %` : '—'], ['Completas', T.n ? `${pct(T.c, T.n)} %` : '—'], ['Unidades entregadas', T.ped ? `${pct(T.ent, T.ped)} %` : '—'], ['Sin hora de llegada', T.sh, T.sh ? 'ec-alerta' : '']];
      const parametros = [`Tolerancia: ${tol} min`];
      const hm = (d) => (d ? horaGt(d.toISOString ? d.toISOString() : d).slice(-5) : ''), dm = (m) => (m == null ? '' : `${m > 0 ? '+' : m < 0 ? '−' : ''}${D.horas(Math.abs(m))}`), orden = (x) => (x.r === 'OK' ? 2 : x.r === 'SIN_HORA' ? 1 : 0);
      return {
        resumen: { titulo: 'Cumplimiento de entregas (OTIF)', parametros: [...parametros, `Agrupado por ${agr.toLowerCase()}`], kpis, filas,
          columnas: [col(agr, 'texto', 34), col('Entregas', 'entero', 9), col('A tiempo', 'entero', 9), col('% a tiempo', 'porcentaje', 10), col('Completas', 'entero', 10), col('% completas', 'porcentaje', 11), col('A tiempo y completas', 'entero', 12), col('% OTIF', 'porcentaje', 9), col('% unidades', 'porcentaje', 10), col('Sin hora', 'entero', 9)],
          nota: 'OTIF: entregas a tiempo y completas ÷ entregas planificadas, contando las rechazadas, las no visitadas y los pedidos vencidos sin programar. La hora límite es la comprometida en el pedido; sin pedido, la planificada del viaje; sin ella, el horario del cliente o el mismo día.',
          graficas: [tv.length ? G().columnas(largo <= 12 ? 'Entregas a tiempo y completas por día (%)' : 'Entregas a tiempo y completas por semana (%)', tv.map((x) => `${x.k.slice(8)}/${x.k.slice(5, 7)}`), [{ nombre: 'A tiempo', color: Z().AZUL, valores: tv.map((x) => pct(x.t, x.n)) }, { nombre: 'Completas', color: Z().VERDE, valores: tv.map((x) => pct(x.c, x.n)) }], (v) => `${r2(v)} %`) : '',
            G().barras(`OTIF por ${agr.toLowerCase()} (%)${tope(conN.length)}`, conN.slice(0, MAX).map((a) => ({ etiqueta: a.k, valor: pct(a.ok, a.n) || 0.01, texto: `${pct(a.ok, a.n)} % (${a.ok}/${a.n})` }))), G().barras('Por qué no se cumplió (entregas)', fallas, Z().NARANJA)] },
        detalle: { titulo: 'Cumplimiento de entregas (OTIF) · Entrega por entrega', parametros, kpis,
          filas: xs.sort((a, b) => orden(a) - orden(b) || a.fecha.localeCompare(b.fecha) || num(a.v?.numero) - num(b.v?.numero) || num(a.p.orden) - num(b.p.orden)).map((x) => ({ valores: [fmt.fechaDia(x.fecha), x.v?.numero ?? '', x.p.dr_puntos?.nombre || 'Sin punto', x.p.documento || '', x.v ? placa(B, x.v.vehiculo_id) : '', x.contra, x.contra === 'Mismo día' ? '' : hm(x.lim), hm(x.p.llegada_en), x.contra === 'Mismo día' && !(x.difer > 0) ? '' : dm(x.difer), r2(x.ped), r2(x.ent), RES[x.r], x.p.motivo || ''] })),
          columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 6), col('Cliente', 'texto', 28), col('Documento', 'texto', 15), col('Vehículo', 'texto', 10), col('Se mide contra', 'texto', 17), col('Hora límite', 'texto', 9), col('Llegada', 'texto', 8), col('Diferencia', 'texto', 11), col('Pedido', 'numero', 9), col('Entregado', 'numero', 10), col('Resultado', 'texto', 20), col('Motivo', 'texto', 20)], graficas: [] }
      };
    }
  });

  // ===================== Utilización de flota =====================
  window.PANTALLAS['dr-rep-flota'] = (cont) => reporte(cont, {
    titulo: 'Utilización de flota', icono: 'ti-truck', archivo: 'utilizacion_flota', carga: true,
    vistas: [['vehiculos', 'Por vehículo', 'ti-truck'], ['viajes', 'Por viaje', 'ti-route']],
    calcular: async ({ ctx, B, rutas, viajes, det, f }) => {
      const { sb } = ctx, loc = ctx.sel.loc, hoy = D.hoy(), filtra = f.ruta || f.vehiculo || f.rutero, vs = viajes.filter(salio);
      const [E, fichas, inc, disp, fechas] = await Promise.all([ejecutado(ctx, vs),
        lotes([...new Set(det.carga.map((x) => x.producto_id))], (l) => sb.from('dr_productos').select('producto_id, peso_kg, volumen_m3').in('producto_id', l).order('producto_id')).catch(nulo),
        lotes(vs.map((v) => v.id), (l) => sb.from('dr_bitacora').select('id, viaje_id, valor').eq('tipo', 'PARADA NO AUTORIZADA').in('viaje_id', l).order('id')).catch(nulo),
        leerTodo(() => sb.from('dr_disponibilidad').select('id, fecha, vehiculo_id, estado').eq('localidad_id', loc).in('estado', ['EN TALLER', 'FUERA DE SERVICIO']).gte('fecha', f.desde).lte('fecha', f.hasta).order('id')).catch(nulo),
        filtra ? leerTodo(() => sb.from('dr_viajes').select('id, fecha').eq('localidad_id', loc).in('estado', ['EN RUTA', 'CERRADO']).gte('fecha', f.desde).lte('fecha', f.hasta).order('id')) : vs]);
      const ficha = new Map(fichas.map((x) => [x.producto_id, x])), cargaDe = por(det.carga, 'viaje_id'), incDe = por(inc, 'viaje_id'), parDe = por(det.paradas, 'viaje_id'), taller = new Set(disp.map((x) => `${x.vehiculo_id}|${dia(x.fecha)}`)), sinPeso = new Set();
      const turno = (r) => { const m = (h) => { if (!h) return null; const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); }, a = m(r?.turno_desde), b = m(r?.turno_hasta); return a != null && b > a ? b - a : 480; };
      const xs = vs.map((v) => {
        const ve = B.vehiculos.find((x) => x.id === v.vehiculo_id), e = E.get(v.id); let kg = 0, m3 = 0;
        (cargaDe.get(v.id) || []).forEach((x) => { const p = ficha.get(x.producto_id); if (!num(p?.peso_kg) && num(x.cargado)) sinPeso.add(x.producto_id); kg += num(x.cargado) * num(p?.peso_kg); m3 += num(x.cargado) * num(p?.volumen_m3); });
        // Atención: marca de llegada y salida de cada cliente. Lo que pasa del tiempo previsto y las paradas no autorizadas son tiempo muerto.
        const ts = e.ts.filter((t) => !t.regreso && t.atencion_min != null), ate = ts.length ? ts.reduce((s, t) => s + num(t.atencion_min), 0) : (parDe.get(v.id) || []).reduce((s, p) => { const m = p.llegada_en && p.salida_en ? (new Date(p.salida_en) - new Date(p.llegada_en)) / 60000 : 0; return s + (m > 0 && m < 720 ? m : 0); }, 0);
        const dem = ts.reduce((s, t) => s + (num(t.servicio_min) ? Math.max(0, num(t.atencion_min) - num(t.servicio_min)) : 0), 0), par = (incDe.get(v.id) || []).reduce((s, x) => s + num(x.valor), 0), muerto = e.min == null ? null : Math.min(e.min, dem + par);
        return { v, ve, kg, m3, ck: num(ve?.capacidad_kg), cm: num(ve?.capacidad_m3), min: e.min, ate: e.min == null ? null : Math.min(e.min, ate), dem, par, muerto, medido: ts.length > 0 };
      });
      const deVeh = por(xs, (x) => x.v.vehiculo_id), operados = [...new Set(fechas.map((x) => dia(x.fecha)))].filter((d) => d <= hoy).sort();
      const uso = (ls, a, c) => { const q = ls.filter((x) => x[a] > 0 && x[c] > 0); return { n: q.reduce((s, x) => s + x[a], 0), c: q.reduce((s, x) => s + x[c], 0) }; };
      const vehs = B.vehiculos.filter((ve) => deVeh.has(ve.id) || (ve.estado !== 'INACTIVO' && !f.ruta && !f.rutero && (!f.vehiculo || String(ve.id) === String(f.vehiculo))));
      const ls = vehs.map((ve) => {
        const mios = deVeh.get(ve.id) || [], dias = por(mios, (x) => dia(x.v.fecha)), j = turno(B.ruteros.find((r) => r.id === mios[0]?.v.piloto_id) || B.ruteros.find((r) => r.vehiculo_id === ve.id)), alta = ve.creado_en ? new Date(ve.creado_en).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }) : '';
        const a = { ve, n: mios.length, disp: 0, sal: dias.size, prod: 0, muerto: 0, sin: 0, medidos: mios.filter((x) => x.medido).length, sh: mios.filter((x) => x.min == null).length, kg: uso(mios, 'kg', 'ck'), m3: uso(mios, 'm3', 'cm') };
        operados.forEach((d) => {
          const hoyMios = dias.get(d) || []; if (!hoyMios.length && (taller.has(`${ve.id}|${d}`) || (alta && alta > d) || d === hoy)) return;
          a.disp++; if (hoyMios.some((x) => x.min == null)) return; // Sin hora de regreso no se pueden repartir las horas de ese día.
          const t = hoyMios.reduce((s, x) => s + x.min, 0), m = hoyMios.reduce((s, x) => s + x.muerto, 0); a.prod += t - m; a.muerto += m; a.sin += Math.max(0, j - t);
        });
        a.tot = a.prod + a.muerto + a.sin; return a;
      }).sort((a, b) => b.prod - a.prod || b.n - a.n || String(a.ve.codigo).localeCompare(b.ve.codigo));
      const T = ls.reduce((s, a) => { ['n', 'disp', 'sal', 'prod', 'muerto', 'sin', 'medidos', 'sh', 'tot'].forEach((k) => { s[k] += a[k]; }); s.kg.n += a.kg.n; s.kg.c += a.kg.c; s.m3.n += a.m3.n; s.m3.c += a.m3.c; return s; }, { n: 0, disp: 0, sal: 0, prod: 0, muerto: 0, sin: 0, medidos: 0, sh: 0, tot: 0, kg: { n: 0, c: 0 }, m3: { n: 0, c: 0 } });
      const q = (x) => (x.c ? pct(x.n, x.c) : ''), fila = (k, a) => [k, a.disp, a.sal, a.n, r2(a.kg.n), q(a.kg), r2(a.m3.n), q(a.m3), horas(a.tot), horas(a.prod), horas(a.muerto), horas(a.sin), a.tot ? pct(a.prod, a.tot) : '', `${a.medidos} de ${a.n}`];
      const filas = ls.map((a) => ({ valores: fila(`${a.ve.codigo} · ${a.ve.placa}`, a) })); if (filas.length) filas.push({ valores: fila('Total', T), tipo: 'total' });
      const tx = (x) => (x.c ? `${pct(x.n, x.c)} %` : '—'), kpis = [['Ocupación de peso', tx(T.kg)], ['Ocupación de volumen', tx(T.m3)], ['Tiempo productivo', T.tot ? `${pct(T.prod, T.tot)} %` : '—'], ['Tiempo muerto en ruta', D.horas(Math.round(T.muerto)), T.muerto > 0.1 * (T.prod + T.muerto) ? 'ec-alerta' : ''], ['Vehículos sin salir', ls.filter((a) => !a.n && a.disp).length], ...(T.sh ? [['Viajes sin hora de regreso', T.sh, 'ec-alerta']] : [])];
      const conCarga = ls.filter((a) => a.kg.c || a.m3.c).slice(0, 12), conHoras = ls.filter((a) => a.tot).slice(0, 12), falta = sinPeso.size ? ` Productos sin peso registrado: ${sinPeso.size}; la ocupación real es mayor.` : '';
      const fv = xs.map((x) => ({ valores: [fmt.fechaDia(x.v.fecha), x.v.numero, x.ve?.placa || '', nomRuta(rutas, x.v.ruta_id), persona(B, x.v.piloto_id), r2(x.kg), x.kg && x.ck ? pct(x.kg, x.ck) : '', r2(x.m3), x.m3 && x.cm ? pct(x.m3, x.cm) : '', x.min == null ? '' : horas(x.min), x.min == null ? '' : horas(x.min - x.ate), x.ate == null ? '' : horas(x.ate), x.muerto == null ? '' : horas(x.muerto), [x.par ? `Paradas no autorizadas: ${Math.round(x.par)} min` : '', x.dem ? `Atención de más: ${Math.round(x.dem)} min` : '', x.min == null ? 'Sin hora de regreso' : ''].filter(Boolean).join('; ')] }));
      return {
        vehiculos: { titulo: 'Utilización de flota', filas, kpis, nota: `Horas de cada día en que hubo reparto: la jornada del piloto (8 horas si no tiene turno), sin contar los días en taller. Tiempo muerto: paradas no autorizadas del GPS y atención que pasó de lo previsto. «Medidos» son los viajes con marcas de Entrada y Salida.${falta}`,
          columnas: [col('Vehículo', 'texto', 22), col('Días disponibles', 'entero', 10), col('Días con salida', 'entero', 9), col('Viajes', 'entero', 7), col('Peso kg', 'numero', 11), col('% peso', 'porcentaje', 9), col('Volumen m³', 'numero', 10), col('% volumen', 'porcentaje', 10), col('Horas disponibles', 'numero', 11), col('Horas productivas', 'numero', 11), col('Tiempo muerto h', 'numero', 10), col('Sin salir h', 'numero', 10), col('% productivo', 'porcentaje', 11), col('Medidos', 'texto', 9)],
          graficas: [conCarga.length ? G().columnas('Ocupación por vehículo (%)', conCarga.map((a) => a.ve.placa), [{ nombre: 'Peso', color: Z().AZUL, valores: conCarga.map((a) => num(q(a.kg))) }, { nombre: 'Volumen', color: Z().VERDE, valores: conCarga.map((a) => num(q(a.m3))) }], (v) => `${r2(v)} %`) : '',
            conHoras.length ? G().columnas('Horas productivas y sin aprovechar por vehículo', conHoras.map((a) => a.ve.placa), [{ nombre: 'Productivas', color: Z().AZUL, valores: conHoras.map((a) => horas(a.prod)) }, { nombre: 'Muertas y sin salir', color: Z().NARANJA, valores: conHoras.map((a) => horas(a.muerto + a.sin)) }], (v) => `${r2(v)} h`) : ''] },
        viajes: { titulo: 'Utilización de flota · Por viaje', filas: fv, kpis, nota: `Manejo incluye las esperas en el camino.${falta}`,
          columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 6), col('Vehículo', 'texto', 10), col('Ruta', 'texto', 24), col('Piloto', 'texto', 24), col('Peso kg', 'numero', 10), col('% peso', 'porcentaje', 9), col('Volumen m³', 'numero', 10), col('% volumen', 'porcentaje', 10), col('Horas en ruta', 'numero', 10), col('Manejo h', 'numero', 9), col('Atención h', 'numero', 9), col('Tiempo muerto h', 'numero', 10), col('Causa', 'texto', 36)], graficas: [] }
      };
    }
  });

  // ===================== Costo logístico =====================
  const RUBROS = [['comb', 'Combustible'], ['uso', 'Uso del vehículo'], ['pers', 'Personal'], ['via', 'Viáticos'], ['pea', 'Peajes estimados']];
  window.PANTALLAS['dr-rep-costos'] = (cont) => reporte(cont, {
    titulo: 'Costo logístico', icono: 'ti-coins', archivo: 'costo_logistico', productos: true,
    vistas: [['resumen', 'Resumen', 'ti-coins'], ['viajes', 'Por viaje', 'ti-route']],
    agrupar: [['VEHICULO', 'Vehículo'], ['RUTA', 'Ruta'], ['RUTERO', 'Piloto'], ['MES', 'Mes']],
    filtros: (f) => `<label class="campo" title="Costo de una hora de cada persona del viaje (piloto y ayudante). Vacío: no se incluye el personal."><span>Personal por hora (Q)</span><input type="number" name="mano" min="0" step="0.01" placeholder="No incluir" value="${esc(f.mano)}"></label>`,
    calcular: async ({ ctx, B, rutas, viajes, det, f }) => {
      const { sb } = ctx, R = D.reglas, vs = viajes.filter((v) => v.estado === 'CERRADO'), abiertos = viajes.filter((v) => v.estado === 'EN RUTA').length, mano = Math.max(0, num(f.mano)), parDe = por(det.paradas, 'viaje_id'), ppDe = por(det.pprods, 'parada_id');
      const [E, geo, puntos] = await Promise.all([ejecutado(ctx, vs), leerTodo(() => sb.from('dr_geocercas').select('*').eq('localidad_id', ctx.sel.loc).eq('activo', true).eq('tipo', 'PEAJE').order('id')).catch(nulo),
        lotes([...new Set(det.paradas.map((p) => p.punto_id).filter(Boolean))], (l) => sb.from('dr_puntos').select('id, latitud, longitud').in('id', l).order('id'))]);
      const punto = new Map(puntos.map((p) => [p.id, p])), memo = new Map(), g = vs.reduce((s, v) => (num(v.combustible_galones) > 0 && num(v.combustible_valor) > 0 ? { g: s.g + num(v.combustible_galones), q: s.q + num(v.combustible_valor) } : s), { g: 0, q: 0 }), galon = g.g ? g.q / g.g : 0;
      // Combustible que falta anotar por vehículo: lo que debió gastar por sus kilómetros menos lo anotado. Un tanque lleno puede cubrir varios viajes.
      const porAnotar = new Map([...por(vs, 'vehiculo_id').entries()].map(([id, l]) => {
        const rend = num(B.vehiculos.find((x) => x.id === id)?.rendimiento_km_galon), sin = l.filter((v) => !num(v.combustible_valor)).reduce((t, v) => t + num(E.get(v.id).km), 0); if (!rend || !galon || !sin) return [id, null];
        const debe = l.reduce((t, v) => t + num(E.get(v.id).km), 0) / rend, anotado = l.reduce((t, v) => t + (num(v.combustible_galones) || num(v.combustible_valor) / galon), 0);
        return [id, (Math.min(sin / rend, Math.max(0, debe - anotado)) * galon) / sin]; // Q por km de los viajes sin combustible
      }));
      const xs = vs.map((v) => {
        const ve = B.vehiculos.find((x) => x.id === v.vehiculo_id), e = E.get(v.id), ps = (parDe.get(v.id) || []).slice().sort((a, b) => a.orden - b.orden), falta = [];
        let comb = num(v.combustible_valor), est = false;
        if (!comb) { const q = porAnotar.get(v.vehiculo_id); if (e.km && q != null) { comb = e.km * q; est = true; } else falta.push('Combustible'); }
        if (e.km == null) falta.push('Kilómetros');
        const gente = [v.piloto_id, v.ayudante_id].filter(Boolean).length; if (mano && e.min == null) falta.push('Horas');
        // Peajes: los del catálogo que cruza la línea entre las paradas visitadas, en orden, con ida y regreso a la bodega.
        let pea = 0; const bod = B.bodegas.find((b) => b.id === v.bodega_id), camino = [conGps(bod) ? { g: D.pt(bod), t: 480 } : null, ...ps.filter((p) => p.estado !== 'NO VISITADA' && conGps(punto.get(p.punto_id))).map((p) => ({ g: D.pt(punto.get(p.punto_id)), t: p.llegada_en ? R.aMin(horaGt(p.llegada_en).slice(-5)) : 720 })), conGps(bod) && (rutas.find((r) => r.id === v.ruta_id)?.regresa_a_bodega ?? true) ? { g: D.pt(bod), t: 1020 } : null].filter(Boolean);
        if (geo.length) { const gs = R.aplican(geo, ve, [D.diaDe(dia(v.fecha))]); camino.slice(1).forEach((x, i) => { pea += R.toca(camino[i].g, x.g, gs, x.t, 0, memo).peaje; }); if (gs.length !== geo.length) memo.clear(); }
        const ent = ps.filter(bien), un = ent.reduce((s, p) => s + (ppDe.get(p.id) || []).reduce((t, x) => t + num(x.entregada), 0), 0);
        const c = { comb, uso: num(e.km) * num(ve?.costo_km), pers: mano && e.min != null ? (e.min / 60) * gente * mano : 0, via: num(v.viaticos), pea };
        return { v, ve, c, est, km: e.km, ent: ent.length, un, conProd: ps.some((p) => ppDe.has(p.id)), falta, tot: RUBROS.reduce((s, [k]) => s + c[k], 0) };
      });
      // El costo por km solo divide lo gastado en los viajes con kilómetros, y el costo por unidad, en los que tienen productos.
      const S = (ls) => { const ck = ls.filter((x) => x.km > 0), a = { n: ls.length, km: ck.reduce((s, x) => s + x.km, 0), qk: ck.reduce((s, x) => s + x.tot, 0), ent: ls.reduce((s, x) => s + x.ent, 0), un: ls.reduce((s, x) => s + x.un, 0), qu: ls.filter((x) => x.conProd).reduce((s, x) => s + x.tot, 0), tot: ls.reduce((s, x) => s + x.tot, 0), c: {} }; RUBROS.forEach(([k]) => { a.c[k] = ls.reduce((s, x) => s + x.c[k], 0); }); return a; };
      const div = (a, b) => (b ? r2(a / b) : ''), clave = (x) => ({ RUTA: () => nomRuta(rutas, x.v.ruta_id), RUTERO: () => persona(B, x.v.piloto_id), MES: () => mes(x.v.fecha) }[f.agrupar] || (() => (x.ve ? `${x.ve.codigo} · ${x.ve.placa}` : 'Sin vehículo')))();
      const T = S(xs), gs = [...por(xs, clave).entries()].map(([k, ls]) => ({ k, ...S(ls) })).sort((a, b) => (f.agrupar === 'MES' ? a.k.slice(3).localeCompare(b.k.slice(3)) || a.k.localeCompare(b.k) : b.tot - a.tot));
      const cola = (a) => [...RUBROS.map(([k]) => r2(a.c[k])), r2(a.tot)], fila = (k, a) => [k, a.n, r2(a.km), a.ent, r2(a.un), ...cola(a), div(a.qk, a.km), div(a.tot, a.ent), div(a.qu, a.un)];
      const filas = gs.map((a) => ({ valores: fila(a.k, a) })); if (filas.length) filas.push({ valores: fila('Total', T), tipo: 'total' });
      const agr = { VEHICULO: 'Vehículo', RUTA: 'Ruta', RUTERO: 'Piloto', MES: 'Mes' }[f.agrupar], Q = (a, b) => (b ? `Q ${fmt.monto(a / b)}` : '—'), inc = xs.filter((x) => x.falta.length).length, ests = xs.filter((x) => x.est && x.c.comb).length;
      const kpis = [['Costo total', `Q ${fmt.monto(T.tot)}`], ['Costo por km', Q(T.qk, T.km)], ['Costo por entrega', Q(T.tot, T.ent)], ['Costo por unidad', Q(T.qu, T.un)], ['Viajes con datos faltantes', inc, inc ? 'ec-alerta' : ''], ...(abiertos ? [['Viajes sin cerrar', abiertos, 'ec-alerta']] : [])];
      const rub = RUBROS.map(([k, t]) => col(`${t.replace(' estimados', '')} Q`, 'monto', 11)), montoG = (t, a, b) => { const l = gs.filter((x) => x[b]).sort((x, y) => (f.agrupar === 'MES' ? 0 : y[a] / y[b] - x[a] / x[b])); return G().barras(`${t}${tope(l.length)}`, l.slice(0, MAX).map((x) => ({ etiqueta: x.k, valor: r2(x[a] / x[b]), texto: `Q ${fmt.monto(x[a] / x[b])}` }))); };
      const parametros = [mano ? `Personal: Q ${fmt.monto(mano)} por hora y persona` : 'Sin costo de personal'];
      const nota = `Solo viajes cerrados. «Uso del vehículo»: el «Costo por km» de su ficha (llantas, servicios, depreciación) por los kilómetros recorridos. La unidad es la del inventario: caja o pieza, según el producto. Los peajes se estimaron con las geocercas del catálogo.${ests ? ` Combustible estimado por kilómetros y rendimiento en ${ests} viaje(s) sin combustible anotado.` : ''}`;
      return {
        resumen: { titulo: 'Costo logístico', parametros: [...parametros, `Agrupado por ${agr.toLowerCase()}`], kpis, filas, nota,
          columnas: [col(agr, 'texto', 28), col('Viajes', 'entero', 7), col('Km', 'numero', 10), col('Entregas', 'entero', 9), col('Unidades', 'numero', 10), ...rub, col('Total Q', 'monto', 12), col('Q por km', 'monto', 10), col('Q por entrega', 'monto', 11), col('Q por unidad', 'monto', 11)],
          graficas: [montoG(`Costo por kilómetro por ${agr.toLowerCase()} (Q)`, 'qk', 'km'), montoG(`Costo por entrega por ${agr.toLowerCase()} (Q)`, 'tot', 'ent'), G().barras('En qué se gasta (Q)', RUBROS.map(([k, t]) => ({ etiqueta: t, valor: r2(T.c[k]), texto: `Q ${fmt.monto(T.c[k])} (${pct(T.c[k], T.tot)} %)` })).sort((a, b) => b.valor - a.valor), Z().NARANJA)] },
        viajes: { titulo: 'Costo logístico · Por viaje', parametros, kpis, nota,
          filas: [...xs.map((x) => ({ valores: [fmt.fechaDia(x.v.fecha), x.v.numero, x.ve?.placa || '', nomRuta(rutas, x.v.ruta_id), x.km == null ? '' : r2(x.km), x.ent, r2(x.un), ...cola(x), div(x.tot, x.km), div(x.tot, x.ent), div(x.tot, x.un), [x.est ? (x.c.comb ? 'Combustible estimado' : 'Combustible cubierto por otro viaje') : '', x.falta.length ? `Falta: ${x.falta.join(', ')}` : ''].filter(Boolean).join('; ')] })), ...(xs.length ? [{ valores: ['Total', '', '', '', r2(T.km), T.ent, r2(T.un), ...cola(T), div(T.qk, T.km), div(T.tot, T.ent), div(T.qu, T.un), ''], tipo: 'total' }] : [])],
          columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 6), col('Vehículo', 'texto', 10), col('Ruta', 'texto', 22), col('Km', 'numero', 9), col('Entregas', 'entero', 9), col('Unidades', 'numero', 9), ...rub, col('Total Q', 'monto', 11), col('Q por km', 'monto', 9), col('Q por entrega', 'monto', 10), col('Q por unidad', 'monto', 10), col('Observación', 'texto', 28)], graficas: [] }
      };
    }
  });
})();
