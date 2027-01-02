// Administración Avícola (scripts 745 a 750): motor (window.AVI), tablero de la granja y parvadas.
//   La «unidad» de trabajo es una parvada en un galpón: de ahí salen postura, consumo, mortalidad y avisos.
//   La meta de cada semana sale de la curva de la raza; si no tiene, de la curva general.
(function () {
  const C = window.CRE, U = window.CUL, Z = window.GRAFICAS, { esc, num, r2, Q, icono, boton, aviso, hoy, sumaDias, diasEntre } = C, { cap, dia, ent, dec, chip, ibtn, segs, kpis, pedir, bancos } = U;
  const G = 'Administración Avícola', MOD = 'avicola', LB = 453.592;
  const suma = (xs, f) => xs.reduce((t, x) => t + num(f(x)), 0), prom = (xs) => (xs.length ? suma(xs, (x) => x) / xs.length : null), grupo = (xs, k) => xs.reduce((m, x) => { const q = k(x); if (!m.has(q)) m.set(q, []); m.get(q).push(x); return m; }, new Map());
  const pct = (n, d = 1) => (n == null || Number.isNaN(n) ? '—' : `${dec(n, d)} %`), corto = (s) => cap(s).replace('Ejemplo · ', '');
  // La planta de concentrados (script 796) abre algunas de estas pantallas con su propio nombre y su propio permiso.
  const enPlanta = () => /^#\/concentrados(\/|$)/.test(location.hash), ir = (p) => { const c = enPlanta() && window.CON?.ALIAS[p]; location.hash = c ? `#/concentrados/${c}` : `#/${MOD}/${p}`; };
  const falta = (e) => (['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code) && /avi_/.test(e.message || '') ? new Error('Falta instalar los scripts 745 a 753 (Administración Avícola) en Supabase.') : e);
  const rpc = (ctx, fn, p) => C.rpc(ctx, fn, p).catch((e) => { throw falta(e); });

  // ================= Datos =================
  const ORD = { galpones: 'codigo', razas: 'nombre', curva: 'semana', fases: 'numero', tamanos: 'orden', gallinas: 'codigo', insumos: 'codigo', concentrado_tipos: 'orden', plan: 'semana', formulas: 'nombre', lotes: 'codigo', documentos: 'fecha', mezclas: 'fecha', diario: 'fecha', clasificaciones: 'fecha', sanidad: 'fecha_plan', ventas: 'fecha', pagos: 'fecha', movs: 'fecha', aves: 'fecha', huevos: 'fecha', equipos: 'codigo', lecturas: 'momento', granjas: 'codigo', procesos: 'numero', enfermedades: 'nombre', registros: 'fecha', casos: 'fecha', muestras: 'fecha', fotos: 'fecha', jornadas: 'fecha', calidad_formatos: 'codigo', calidad_documentos: 'numero', requisitos: 'destino', despachos: 'fecha', cierres: 'desde' };
  const VIG = ['documentos', 'mezclas', 'diario', 'clasificaciones', 'ventas', 'pagos', 'registros', 'casos', 'muestras'], FIJAS = ['parametros', 'galpones', 'razas', 'curva', 'fases', 'tamanos', 'insumos', 'concentrado_tipos', 'gallinas', 'lotes', 'aves'], SIN = ['lotes', 'calidad_documentos', 'despachos'];
  const PAR = { iva_pct: 12, contabiliza_auto: true, huevos_carton: 30, cartones_caja: 12, semana_descarte: 80, valor_residual: 0, postura_aviso: 5, mortalidad_aviso: 0.1, consumo_aviso: 10, dias_alimento: 7, dias_huevo: 7, minutos_sensor: 60, dias_descanso: 21, temp_min: 18, temp_max: 27, humedad_min: 40, humedad_max: 75, amoniaco_max: 20, co2_max: 3000, tara_caja_kg: 1, tara_carton_kg: 0.07, exige_calidad: false };
  const leer = (ctx, t, filtro) => C.leerTodo(() => { const q = ctx.sb.from(`avi_${t}`).select('*').eq('localidad_id', ctx.sel.loc).order(ORD[t] || 'id').order('id'); return filtro ? filtro(q) : q; }).catch((e) => { throw falta(e); });
  // La bitácora crece cada día: se leen los últimos 800 días, o desde la fecha pedida si es anterior.
  async function base(ctx, mas = [], desde) {
    const ks = [...FIJAS, ...mas], h = hoy(), rd = [sumaDias(h, -800), desde || h].sort()[0], xs = await Promise.all(ks.map((k) => leer(ctx, k, k === 'registros' ? (q) => q.eq('estado', 'VIGENTE').gte('fecha', rd) : VIG.includes(k) ? (q) => q.eq('estado', 'VIGENTE') : SIN.includes(k) ? (q) => q.neq('estado', 'ANULADO') : k === 'calidad_archivos' ? (q) => q.eq('retirado', false) : k === 'lecturas' ? (q) => q.gte('momento', `${sumaDias(h, -7)}T00:00:00`) : null)));
    xs.forEach((x) => { if (x.some((p) => p.fecha)) x.sort((p, q) => String(p.fecha || p.fecha_plan || '9').localeCompare(String(q.fecha || q.fecha_plan || '9')) || p.id - q.id); }); const B = { h, rd, ...Object.fromEntries(ks.map((k, i) => [k, xs[i]])) }; B.par = { ...PAR, ...(B.parametros[0] || {}) }; B.listo = B.parametros.length > 0; B.ejemplo = B.lotes.some((l) => l.es_ejemplo);
    B.L = new Map(B.lotes.map((x) => [x.id, x])); B.G = new Map(B.galpones.map((x) => [x.id, x])); B.I = new Map(B.insumos.map((x) => [x.id, x])); B.T = new Map(B.tamanos.map((x) => [x.id, x])); B.GA = new Map(B.gallinas.map((x) => [x.id, x])); B.R = new Map(B.razas.map((x) => [x.id, x])); B.D = new Map((B.documentos || []).map((x) => [x.id, x])); B.V = new Map((B.ventas || []).map((x) => [x.id, x]));
    B._av = grupo(B.aves, (x) => `${x.lote_id}|${x.galpon_id}`); B._di = grupo(B.diario || [], (x) => `${x.lote_id}|${x.galpon_id}`); B._cu = grupo(B.curva, (x) => x.raza_id || 0);
    return B;
  }

  // ================= Aves, edad y metas =================
  // Aves al terminar el día f. Al empezar el día solo cuentan los ingresos y traslados de ese día.
  const aves = (B, l, g, f = B.h) => suma((B._av.get(`${l}|${g}`) || []).filter((x) => x.fecha <= f), (x) => x.cantidad), avesInicio = (B, l, g, f) => suma((B._av.get(`${l}|${g}`) || []).filter((x) => x.fecha < f || (x.fecha === f && ['INGRESO', 'TRASLADO'].includes(x.tipo))), (x) => x.cantidad);
  const unidades = (B, f = B.h, de = aves) => [...B._av.keys()].map((k) => { const [l, g] = k.split('|').map(Number); return { k, l: B.L.get(l), g: B.G.get(g), aves: de(B, l, g, f) }; }).filter((u) => u.l && u.g && u.aves > 0).sort((a, b) => a.g.codigo.localeCompare(b.g.codigo, 'es', { numeric: true }) || a.l.codigo.localeCompare(b.l.codigo));
  const edad = (l, f = hoy()) => Math.max(1, Math.floor(diasEntre(l.fecha_nacimiento, f) / 7) + 1);
  const meta = (B, l, s) => { const c = B._cu.get(l.raza_id) || B._cu.get(0) || []; return c.find((x) => x.semana === s) || c.filter((x) => x.semana < s).at(-1) || { postura_pct: 0, consumo_g: 0, peso_huevo_g: 0, peso_ave_g: 0 }; };
  const fase = (B, s) => B.fases.find((x) => x.activo && s >= x.semana_desde && s <= x.semana_hasta);
  const nomG = (g) => (g ? corto(g.nombre) : ''), nomU = (u) => `${nomG(u.g)} · ${u.l.codigo}`, nomI = (B, id) => corto(B.I.get(id)?.nombre || '');
  // Resumen de un grupo de registros diarios contra su meta.
  function mide(B, xs) {
    const av = suma(xs, (x) => x.aves), hv = suma(xs, (x) => x.huevos), lb = suma(xs, (x) => x.alimento_lb), con = (k) => xs.filter((x) => x[k] != null), M = (k) => (av ? suma(xs, (x) => x.aves * num(meta(B, B.L.get(x.lote_id), edad(B.L.get(x.lote_id), x.fecha))[k])) / av : null), pe = con('peso_huevo_g').filter((x) => x.huevos > 0), ag = con('agua_l').filter((x) => num(x.alimento_lb) > 0), masa = suma(pe, (x) => x.huevos * num(x.peso_huevo_g));
    const alP = suma(pe, (x) => x.alimento_lb);
    return { dias: new Set(xs.map((x) => x.fecha)).size, av, huevos: hv, rotos: suma(xs, (x) => x.rotos), mort: suma(xs, (x) => x.mortalidad), lb, postura: av ? (hv / av) * 100 : null, meta: M('postura_pct'), mortDia: av ? (suma(xs, (x) => x.mortalidad) / av) * 100 : null, consumo: av ? (lb * LB) / av : null, consumoMeta: M('consumo_g'), porDocena: hv ? (lb / hv) * 12 : null, conversion: masa ? (alP * LB) / masa : null, peso: pe.length ? masa / suma(pe, (x) => x.huevos) : null, pesoMeta: M('peso_huevo_g'), agua: ag.length ? suma(ag, (x) => x.agua_l) / ((suma(ag, (x) => x.alimento_lb) * LB) / 1000) : null };
  }
  const dias = (B, u, n, hasta) => { const xs = B._di.get(u.k) || [], h = hasta || xs.at(-1)?.fecha || B.h; return xs.filter((x) => x.fecha <= h && x.fecha > sumaDias(h, -n)); };
  const ficha = (B, u) => { const xs = B._di.get(u.k) || [], s = edad(u.l); return { ...mide(B, dias(B, u, 7)), ultimo: xs.at(-1), semana: s, fase: fase(B, s) }; };
  // Reparto por tamaño según el peso promedio: así se propone la clasificación y se proyecta la venta.
  const segunda = (B) => { const t = B.tamanos.find((x) => x.clase === 'SEGUNDA' && x.activo); if (!t) return [null, 0]; const xs = (B.huevos || []).filter((x) => x.tipo === 'CLASIFICACIÓN' && x.fecha > sumaDias(B.h, -30)), s = suma(xs, (x) => x.cantidad); return [t.id, s ? suma(xs.filter((x) => x.tamano_id === t.id), (x) => x.cantidad) / s : 0.015]; };
  function reparto(B, peso, total) {
    const ts = B.tamanos.filter((x) => x.clase === 'TAMAÑO' && x.activo), [sid, sp] = segunda(B), m = new Map(), f = (x) => 1 / (1 + Math.exp((-1.702 * (x - peso)) / (peso * 0.08))); let ya = sid ? Math.round(total * sp) : 0; if (sid) m.set(sid, ya); const s0 = ya;
    ts.forEach((t, i) => { const h = i === ts.length - 1 ? total : Math.round(s0 + (total - s0) * f(num(t.peso_hasta))); m.set(t.id, Math.max(0, h - ya)); ya = Math.max(ya, h); }); return m;
  }
  const porClasificar = (B, u) => suma(B._di.get(u.k) || [], (x) => x.huevos - x.rotos) - suma((B.clasificaciones || []).filter((x) => x.lote_id === u.l.id && x.galpon_id === u.g.id), (x) => x.total);
  // Existencias
  const stockI = (B, id) => { const xs = (B._mv ||= grupo(B.movs || [], (x) => x.insumo_id)).get(id) || [], c = suma(xs, (x) => x.cantidad), v = suma(xs, (x) => x.valor); return { c: r2(c), v: r2(v), costo: c > 0.0005 ? v / c : num(xs.filter((x) => x.cantidad > 0).at(-1)?.valor) / (num(xs.filter((x) => x.cantidad > 0).at(-1)?.cantidad) || 1) }; };
  function stockH(B) {
    return [...grupo(B.huevos || [], (x) => `${x.tamano_id}|${x.color}`).values()].map((xs) => {
      const c = suma(xs, (x) => x.cantidad), ent_ = xs.filter((x) => x.cantidad > 0).sort((a, b) => b.fecha.localeCompare(a.fecha)); let q = c, desde = null; for (const x of ent_) { if (q <= 0) break; q -= x.cantidad; desde = x.fecha; }
      return { id: `${xs[0].tamano_id}|${xs[0].color}`, t: B.T.get(xs[0].tamano_id), color: xs[0].color, c, desde, dias: desde ? diasEntre(desde, B.h) : 0 };
    }).filter((x) => x.t && x.c > 0).sort((a, b) => a.t.orden - b.t.orden || a.color.localeCompare(b.color));
  }
  const saldo = (B, x, k) => r2(num(x.total) - suma((B.pagos || []).filter((p) => p[k] === x.id), (p) => p.valor));
  // Precio por unidad de cada tamaño: lo vendido en 60 días o, si no hay, el del catálogo.
  const precioH = (B, id) => { const xs = (B.venta_lineas || []).filter((x) => x.tamano_id === id && B.V.get(x.venta_id)?.fecha > sumaDias(B.h, -60)), u = suma(xs, (x) => x.unidades); return u ? suma(xs, (x) => x.valor) / u : num(B.T.get(id)?.precio_carton) / num(B.par.huevos_carton) / (1 + num(B.par.iva_pct) / 100); };

  // ================= Avisos =================
  const lunes = (f) => { const d = new Date(`${f}T12:00:00`); return sumaDias(f, -((d.getDay() + 6) % 7)); };
  const CLIMA = [['temperatura', 'Temperatura', '°C', 'temp_min', 'temp_max'], ['humedad', 'Humedad', '%', 'humedad_min', 'humedad_max'], ['amoniaco', 'Amoníaco', 'ppm', null, 'amoniaco_max'], ['co2', 'CO₂', 'ppm', null, 'co2_max']];
  // Cada galpón puede tener su propio rango; si no, vale el de Parámetros.
  const limite = (B, g, k) => num(B.G.get(g)?.[k] ?? B.par[k]);
  const fuera = (B, x) => CLIMA.filter(([k, , , a, b]) => x[k] != null && ((a && num(x[k]) < limite(B, x.galpon_id, a)) || num(x[k]) > limite(B, x.galpon_id, b))).map(([k, t, un]) => `${t} ${dec(x[k], 1)} ${un}`);
  function avisos(B, todos) {
    const P = B.par, o = [], sem = lunes(B.h), pon = (tipo, id, n, t, sub, p) => o.push({ clave: `${tipo}|${id}|${sem}`, n, t, sub, p });
    const us = unidades(B); us.forEach((u) => {
      const x = ficha(B, u), q = nomU(u), xs = B._di.get(u.k) || [];
      const espera = xs.length ? diasEntre(x.ultimo.fecha, B.h) : diasEntre(u.l.fecha_ingreso, B.h); if (espera > 1) pon('REGISTRO', u.k, 'a', `${q}: ${espera} días sin registro diario`, 'Sin el registro no se ven las caídas a tiempo.', 'avi-diario');
      if (xs.length) {
        const a = mide(B, dias(B, u, 2)), b = mide(B, dias(B, u, 7, sumaDias(x.ultimo.fecha, -2))), cae = num(b.postura) - num(a.postura);
        if (b.dias > 3 && cae > num(P.postura_aviso) && num(a.meta) >= num(b.meta) - 2) pon('CAÍDA', u.k, 'r', `${q}: la postura cayó ${dec(cae, 1)} puntos`, `Pasó de ${pct(b.postura)} a ${pct(a.postura)} en dos días: revisa agua, alimento, luz y salud.`, 'avi-rendimiento');
        else if (x.meta > 5 && x.meta - x.postura > num(P.postura_aviso)) pon('POSTURA', u.k, x.meta - x.postura > 2 * num(P.postura_aviso) ? 'r' : 'a', `${q}: postura ${pct(x.postura)}, meta ${pct(x.meta)}`, `${ent(((x.meta - x.postura) / 100) * u.aves)} huevos menos por día que la curva a las ${x.semana} semanas.`, 'avi-rendimiento');
        if (x.mortDia > num(P.mortalidad_aviso)) pon('MORTALIDAD', u.k, 'r', `${q}: mortalidad de ${dec(x.mortDia, 2)} % al día`, `${ent(x.mort)} aves en los últimos ${x.dias} días.`, 'avi-lotes');
        if (x.consumoMeta && x.lb) { const d = (x.consumo / x.consumoMeta - 1) * 100; if (Math.abs(d) > num(P.consumo_aviso)) pon('CONSUMO', u.k, 'a', `${q}: consumo ${d < 0 ? 'bajo' : 'alto'}, ${dec(x.consumo, 0)} g por ave`, `La curva pide ${dec(x.consumoMeta, 0)} g: ${d < 0 ? 'puede ser calor, enfermedad o falta de agua.' : 'revisa desperdicio o frío.'}`, 'avi-rendimiento'); }
        if (a.agua != null && (a.agua < 1.6 || a.agua > 2.8)) pon('AGUA', u.k, 'a', `${q}: ${dec(a.agua, 1)} litros de agua por kg de alimento`, 'Lo usual es cerca de 2: revisa bebederos, fugas y temperatura.', 'avi-diario');
        if (x.peso && x.pesoMeta && x.peso < x.pesoMeta * 0.95) pon('PESO', u.k, 'a', `${q}: huevo de ${dec(x.peso, 1)} g, meta ${dec(x.pesoMeta, 1)} g`, 'Huevo más pequeño se vende a menor precio: revisa la fórmula y el consumo.', 'avi-formulas');
      }
      if (sumaDias(u.l.fecha_nacimiento, u.l.semana_descarte * 7) <= B.h) pon('DESCARTE', u.k, 'r', `${q}: ${x.semana} semanas, ya pasó su edad de descarte`, 'Compara lo que deja cada ave por día y programa la venta.', 'avi-proyeccion'); else if (x.semana >= u.l.semana_descarte - 4) pon('DESCARTE', u.k, 'a', `${q}: su descarte está previsto para el ${dia(sumaDias(u.l.fecha_nacimiento, u.l.semana_descarte * 7))}`, 'Busca comprador y programa la parvada que la reemplaza.', 'avi-proyeccion');
    });
    grupo(us, (u) => u.g.id).forEach((xs) => { const g = xs[0].g, n = suma(xs, (u) => u.aves); if (g.capacidad && n > g.capacidad) pon('CAPACIDAD', g.id, 'r', `${nomG(g)}: ${ent(n)} aves y capacidad para ${ent(g.capacidad)}`, 'El exceso baja la postura y sube la mortalidad.', 'avi-lotes'); });
    if (B.movs) B.insumos.filter((i) => i.activo).forEach((i) => {
      const s = stockI(B, i.id), us7 = -suma((B._mv.get(i.id) || []).filter((m) => ['CONSUMO', 'MEZCLA'].includes(m.tipo) && m.cantidad < 0 && m.fecha > sumaDias(B.h, i.tipo === 'ALIMENTO' ? -7 : -14)), (m) => m.cantidad) / (i.tipo === 'ALIMENTO' ? 7 : 14);
      if (us7 > 0 && s.c / us7 < num(P.dias_alimento)) pon('EXISTENCIA', i.id, s.c / us7 < 3 ? 'r' : 'a', `${corto(i.nombre)}: alcanza para ${dec(s.c / us7, 1)} días`, i.tipo === 'ALIMENTO' ? 'Programa la mezcla.' : 'Pide la compra: revisa el plan en Proyección.', i.tipo === 'ALIMENTO' ? 'avi-formulas' : 'avi-proyeccion');
      else if (num(i.existencia_min) && s.c < num(i.existencia_min)) pon('EXISTENCIA', i.id, 'a', `${corto(i.nombre)}: ${dec(s.c, 0)} ${{ LIBRA: 'libras', UNIDAD: 'unidades', DOSIS: 'dosis', LITRO: 'litros', 'GALÓN': 'galones', KILO: 'kilos' }[i.unidad] || ''} en bodega`, `El mínimo es ${dec(i.existencia_min, 0)}.`, 'avi-inventario');
    });
    (B.sanidad || []).forEach((s) => {
      const l = B.L.get(s.lote_id); if (!l || l.estado !== 'ACTIVO') return;
      if (s.estado === 'PENDIENTE' && s.fecha_plan <= sumaDias(B.h, 7)) pon('SANIDAD', s.id, s.fecha_plan < B.h ? 'r' : 'a', `${l.codigo}: ${cap(s.nombre)}`, s.fecha_plan < B.h ? `Estaba prevista para el ${dia(s.fecha_plan)}.` : `Toca el ${dia(s.fecha_plan)}.`, 'avi-sanidad');
      if (s.estado === 'HECHO' && s.retiro_hasta >= B.h) pon('RETIRO', s.id, 'a', `${l.codigo}: en retiro hasta el ${dia(s.retiro_hasta)}`, 'No se venden sus gallinas; consulta al veterinario sobre el huevo.', 'avi-sanidad');
    });
    if (B.huevos) stockH(B).filter((x) => x.dias > num(P.dias_huevo)).forEach((x) => pon('HUEVO', x.id, 'a', `Huevo ${cap(x.t.nombre).toLowerCase()} ${cap(x.color).toLowerCase()}: ${x.dias} días en bodega`, `${ent(x.c)} unidades: vende primero el más antiguo.`, 'avi-huevos'));
    if (B.ventas) { const v = B.ventas.filter((x) => x.forma === 'CRÉDITO' && x.vence && x.vence < B.h && saldo(B, x, 'venta_id') > 0); if (v.length) pon('COBRAR', 0, 'a', `${v.length === 1 ? '1 venta vencida' : `${v.length} ventas vencidas`} por cobrar`, `Suman ${Q(suma(v, (x) => saldo(B, x, 'venta_id')))}.`, 'avi-saldos'); }
    if (B.documentos) { const v = B.documentos.filter((x) => x.forma === 'CRÉDITO' && x.vence && x.vence < B.h && saldo(B, x, 'documento_id') > 0); if (v.length) pon('PAGAR', 0, 'a', `${v.length === 1 ? '1 compra vencida' : `${v.length} compras vencidas`} por pagar`, `Suman ${Q(suma(v, (x) => saldo(B, x, 'documento_id')))}.`, 'avi-saldos'); }
    if (B.lecturas) {
      grupo(B.lecturas, (x) => x.galpon_id).forEach((xs, id) => { const x = xs.at(-1), f = fuera(B, x); if (B.G.has(id) && f.length && Date.now() - new Date(x.momento) < 864e5) pon('CLIMA', id, 'r', `${nomG(B.G.get(id))}: ${f.join(', ')}`, 'Fuera del rango de Parámetros: revisa ventilación y cama.', 'avi-ambiente'); });
      (B.equipos || []).filter((e) => e.activo).forEach((e) => { const x = B.lecturas.filter((y) => y.equipo_id === e.id).at(-1), min = x && Math.round((Date.now() - new Date(x.momento)) / 60000); if (x && min > num(P.minutos_sensor)) pon('SENSOR', e.id, 'a', `${corto(e.nombre)}: sin enviar datos hace ${min > 180 ? `${Math.round(min / 60)} horas` : `${min} minutos`}`, 'Revisa energía e internet del galpón.', 'avi-ambiente'); });
    }
    (B.equipos || []).filter((e) => e.activo && e.ultimo_servicio && e.dias_servicio && sumaDias(e.ultimo_servicio, e.dias_servicio) < B.h).forEach((e) => pon('SERVICIO', e.id, 'a', `${corto(e.nombre)}: mantenimiento vencido`, `El último fue el ${dia(e.ultimo_servicio)}.`, 'avi-equipos'));
    A.avisosNave?.(B, pon);
    const at = new Set((B.atendidos || []).map((x) => x.clave)); return o.filter((x) => todos || !at.has(x.clave)).sort((a, b) => (a.n === b.n ? 0 : a.n === 'r' ? -1 : 1));
  }

  // ================= Piezas de pantalla =================
  // Muestra los avisos que caben y deja los demás en la página siguiente.
  function ajustaAvisos(caja) {
    const l = caja.querySelector('.avi-al'), m = caja.querySelector('.avi-mas'), it = [...l.querySelectorAll('.avi-a')]; if (!it.length || C.movil() || l.scrollHeight <= l.clientHeight + 1) return; m.hidden = false;
    const alto = l.clientHeight - 4, hs = it.map((x) => x.offsetHeight), pg = [[]]; let t = 0; hs.forEach((h, i) => { if (t + h > alto && pg.at(-1).length) { pg.push([]); t = 0; } pg.at(-1).push(i); t += h; }); let n = 0; const b = m.firstElementChild;
    const ve = () => { it.forEach((x, i) => { x.hidden = !pg[n].includes(i); }); b.textContent = n < pg.length - 1 ? `Ver los siguientes (${it.length - pg[n].at(-1) - 1})` : 'Volver a los primeros'; }; b.onclick = () => { n = (n + 1) % pg.length; ve(); }; ve();
  }
  const pantalla = (cont, op) => { const p = enPlanta() && window.CON, ctx = C.pantalla(cont, { grupo: G, ...op, ...(p ? { grupo: p.G, titulo: String(op.titulo || '').replace('de la granja', 'de la planta') } : {}) }); ctx.ed = !!window.FIN.puedeEditarModulo?.(p ? p.MOD : MOD); return ctx; };
  const opG = (B, todos) => B.galpones.filter((g) => g.activo || todos).map((g) => [g.id, nomG(g)]), opL = (B, todos) => B.lotes.filter((l) => todos || l.estado === 'ACTIVO').map((l) => [l.id, l.codigo]), opU = (B) => unidades(B).map((u) => [u.k, `${nomU(u)} · ${ent(u.aves)} aves`]), deU = (k) => { const [l, g] = String(k).split('|').map(Number); return { lote_id: l, galpon_id: g }; };
  const opI = (B, ...ts) => B.insumos.filter((i) => i.activo && ts.includes(i.tipo)).map((i) => [i.id, `${i.codigo} · ${corto(i.nombre)}`]);
  function inicio(ctx, B) {
    if (enPlanta() || (B.listo && B.lotes.length)) return false;
    ctx.pDet.innerHTML = `<div class="cul-ini avi-ini">${icono('ti-egg')}<h2>Empieza con tu granja</h2><ol><li>Carga los catálogos base: tamaños de huevo, fases, curva de postura, materias primas y vacunas.</li><li>Registra tus galpones y revisa los catálogos con tu nutricionista y tu veterinario.</li><li>Registra cada parvada: sus vacunas se programan solas.</li></ol>${ctx.ed ? `<div class="cul-acc">${B.listo ? boton('lote', 'Nueva parvada', 'ti-plus', { p: 1 }) + boton('galpones', 'Galpones', 'ti-building-warehouse') : ctx.admin ? boton('base', 'Cargar catálogos base', 'ti-list-check', { p: 1 }) : ''}${ctx.admin ? boton('ejemplo', 'Ver con datos de ejemplo', 'ti-flask') : ''}</div>` : ''}<p class="cul-s">Los datos de ejemplo no llegan a Contabilidad ni a Bancos y se quitan con un botón del tablero.</p></div>`;
    return true;
  }
  async function comunes(a, ctx, B, el) {
    if (a === 'base') { const n = await rpc(ctx, 'avi_catalogos_base', { p_loc: ctx.sel.loc }); aviso(n ? `Se agregaron ${n} registros a los catálogos` : 'Los catálogos base ya estaban cargados'); await ctx.recargar(); return true; }
    if (a === 'ejemplo') { aviso('Preparando los datos de ejemplo…'); await rpc(ctx, 'avi_ejemplo', { p_loc: ctx.sel.loc, p_quitar: false }); aviso('Datos de ejemplo listos'); await ctx.recargar(); return true; }
    if (a === 'quitar_ejemplo') { C.ventana({ titulo: 'Quitar los datos de ejemplo', sub: 'Se borran solo los registros marcados como ejemplo', textoBoton: 'Quitar', html: () => '<p>Se quitan los galpones, parvadas, registros, compras y ventas de ejemplo. Tus catálogos y tus registros se conservan.</p>', guardar: async () => { await rpc(ctx, 'avi_ejemplo', { p_loc: ctx.sel.loc, p_quitar: true }); aviso('Datos de ejemplo quitados'); await ctx.recargar(); } }); return true; }
    if (a === 'lote') { ventanaLote(ctx, B); return true; }
    if (a === 'galpones') { ir('avi-galpones'); return true; }
    if (a === 'ir') { ir(el.dataset.k); return true; }
    return false;
  }
  // El galpón elegido se recuerda al pasar de una pantalla a otra.
  const NAVE = new Map(), traeNave = (ctx, f, B) => { if (!('galpon' in f) || f._nave) return; f._nave = 1; const s = NAVE.get(ctx.sel.loc); if (s && B.G.has(Number(s))) f.galpon = s; }, guardaNave = (ctx, f) => { if ('galpon' in f) NAVE.set(ctx.sel.loc, f.galpon); };
  // Pantalla por fichas: cada una con su tabla, su gráfica y sus botones.
  // P: { titulo, icono, datos, f, tabs, filtros(B,f,ctx), botones(ctx,B,f), kpis(B,f,ctx), arma(B,f,ctx), nota(t), cols(t,B,ctx,f), filas(t,B,f), graf(t,B,f), propia(t,z,ctx,B,f), fila(x,t,ctx,B), accion, cambio, sinDatos }
  function fichas(cont, P) {
    let B, xs = []; const tabs = (f) => (typeof P.tabs === 'function' ? P.tabs(f) : P.tabs), de = (f) => (tabs(f).some(([k]) => k === f.tab) ? f.tab : tabs(f)[0][0]), hayG = (t) => P.graf && (P.conGraf ? P.conGraf.includes(t) : true), MO = P.modos || [['reg', 'Registros'], ['graf', 'Gráficas']];
    return pantalla(cont, { titulo: P.titulo, icono: P.icono, ...(P.grupo ? { grupo: P.grupo } : {}), f: { tab: tabs({})[0][0], mod: MO[0][0], ...(P.f || {}) }, empresa: (ctx, f) => { ['lote', 'galpon', 'prov'].forEach((k) => { if (k in f) f[k] = ''; }); f._nave = 0; P.empresa?.(ctx, f); },
      cargar: async (ctx, f) => { B = await base(ctx, P.datos || [], f.desde); traeNave(ctx, f, B); B.A = P.arma?.(B, f, ctx); await P.despues?.(ctx, B, f); },
      filtros: (ctx, f) => [P.filtros?.(B, f, ctx) || '', `${P.botones?.(ctx, B, f) || ''}${C.EXP}`],
      pintar: (ctx, f) => {
        guardaNave(ctx, f); if (B.registros && f.desde && f.desde < B.rd) return ctx.recargar(); if (!P.sinDatos && inicio(ctx, B)) return null; const TB = tabs(f), t = de(f), g = hayG(t) && f.mod === 'graf';
        ctx.pDet.innerHTML = `<div class="cul avi">${P.kpis ? kpis(P.kpis(B, f, ctx)) : ''}${P.barra ? P.barra(t, B, f) : ''}<div class="cul-acc">${TB.length > 1 && !P.barra ? segs('tab', TB, t) : ''}${hayG(t) ? segs('mod', MO, MO.some(([k]) => k === f.mod) ? f.mod : MO[0][0]) : ''}${P.sub?.(t, ctx, B, f) || ''}${g ? '<span class="cul-der" data-gr-aqui></span>' : `<span class="cul-s cul-der">${P.nota?.(t, B, f) || ''}</span>`}</div><div class="cul-z"></div></div>`;
        const z = ctx.pDet.querySelector('.cul-z'); if (g) { const gs = P.graf(t, B, f).filter(Boolean); z.className = 'cul-graficas'; z.innerHTML = gs.length ? gs.map((x) => `<div>${x}</div>`).join('') : '<p class="tk-vacio">Sin datos para graficar.</p>'; return null; }
        if (P.propia?.(t, z, ctx, B, f)) return null; xs = P.filas(t, B, f); const cs = P.cols(t, B, ctx, f); return C.tabla(z, cs, xs, { total: cs.some((c) => c[1] === 'monto'), clic: !!P.fila, vacio: P.vacio?.(t, f) || 'Sin registros en el periodo.', clase: P.clase });
      },
      cambio: (e, ctx, f) => P.cambio?.(e, ctx, B, f),
      clic: (e, ctx, f) => { const tr = P.fila && e.target.closest('.cul-z tr[data-id]'), x = tr && xs.find((y) => String(y.id) === tr.dataset.id); if (x) P.fila(x, de(f), ctx, B, f); },
      accion: async (a, el, ctx, f) => {
        if (a === 'tab') { f.tab = el.dataset.k; if (P.leeTab) return ctx.recargar(); ctx.filtrosPintar(); return ctx.pintar(); } if (a === 'mod') { f.mod = el.dataset.k; return ctx.pintar(); } if (await comunes(a, ctx, B, el)) return null;
        if (a === 'pdf' || a === 'excel') { const t = de(f), cs = P.cols(t, B, ctx, f).filter(([n]) => n), ps = [tabs(f).find(([k]) => k === t)[1], f.desde ? `Del ${dia(f.desde)} al ${dia(f.hasta)}` : `Al ${dia(B.h)}`, f.galpon ? nomG(B.G.get(Number(f.galpon))) : '', f.lote ? B.L.get(Number(f.lote))?.codigo : '', f.prov ? `Proveedor: ${cap(f.prov)}` : '', P.param?.(t, B, f) || ''].filter(Boolean); return C.exportar(ctx, a, { titulo: P.titulo, parametros: ps, cols: cs, filas: P.filas(t, B, f) }); }
        return P.accion?.(a, el, ctx, B, f);
      } });
  }
  const fPeriodo = () => `${C.fFecha('desde', 'Desde')}${C.fFecha('hasta', 'Hasta')}`, fGL = (B) => `${C.fSel('galpon', 'Galpón', opG(B, true), { todos: 'Todas' })}${C.fSel('lote', 'Parvada', opL(B, true), { todos: 'Todas' })}`, pasa = (f) => (x) => (!f.desde || x.fecha >= f.desde) && (!f.hasta || x.fecha <= f.hasta) && (!f.galpon || String(x.galpon_id) === String(f.galpon)) && (!f.lote || String(x.lote_id) === String(f.lote));
  const fProv = (B) => C.fSel('prov', 'Proveedor', window.PROV.opciones(B.documentos).map((p) => [p, cap(p)]), { todos: 'Todos los proveedores' }), pasaP = (f) => (x) => pasa(f)(x) && (!f.prov || x.proveedor === f.prov);
  const per = (n = 60) => ({ desde: sumaDias(hoy(), -n), hasta: hoy() }), FE = ['Fecha', 'texto', (x) => dia(x.fecha)], GA = (B) => ['Galpón', 'texto', (x) => nomG(B.G.get(x.galpon_id))], PA = (B) => ['Parvada', 'texto', (x) => B.L.get(x.lote_id)?.codigo || ''], ACC = (h) => ['', 'texto', () => '', h], N = (t, v, d = 0) => [t, 'numero', (x) => { const n = v(x); return n == null || n === '' || Number.isNaN(n) ? '' : Number(num(n).toFixed(d)); }];

  // ================= Ventanas de parvada =================
  function ventanaLote(ctx, B, l) {
    if (!B.galpones.some((g) => g.activo)) { aviso('Primero registra un galpón'); return ir('avi-galpones'); }
    if (!l && B.ejemplo) return aviso('Quita primero los datos de ejemplo para registrar tus parvadas');
    return bancos(ctx).then((bs) => C.ventana({ titulo: l ? `Editar la parvada ${l.codigo}` : 'Nueva parvada', sub: l ? '' : 'Sus vacunas se programan según la edad', ancho: 'cre-ancho', textoBoton: l ? 'Guardar' : 'Registrar parvada', valor: l ? { ...l } : { fecha_nacimiento: sumaDias(hoy(), -112), fecha_ingreso: hoy(), raza_id: B.razas.find((r) => r.activo)?.id, galpon_id: B.galpones.find((g) => g.activo && !unidades(B).some((u) => u.g.id === g.id))?.id || null, semana_descarte: B.par.semana_descarte, valor_residual: num(B.par.valor_residual), forma: 'CONTADO', medio: 'EFECTIVO', con_iva: true },
      campos: [{ k: 'codigo', t: 'Código', max: 20, ph: 'Se asigna solo' }, { k: 'raza_id', t: 'Raza', tipo: 'sel', op: B.razas.filter((r) => r.activo || r.id === l?.raza_id).map((r) => [r.id, cap(r.nombre)]), req: true }, { k: 'fecha_nacimiento', t: 'Fecha de nacimiento', tipo: 'fecha', max: hoy(), req: true }, { k: 'fecha_ingreso', t: 'Fecha de ingreso', tipo: 'fecha', max: hoy(), req: true, ro: !!l },
        ...(l ? [] : [{ k: 'aves', t: 'Aves que ingresan', tipo: 'num', req: 'mayor' }, { k: 'galpon_id', t: 'Galpón', tipo: 'sel', op: opG(B), req: true }, { k: 'reposo', tipo: 'info', ancho: 4, html: (v) => { const e = B.G.get(v.galpon_id) && A.estadoNave?.(B, B.G.get(v.galpon_id)); return e?.k === 'DESCANSO' ? `El galpón está en descanso sanitario hasta el <b>${dia(e.libre)}</b>: puedes registrar la parvada, pero conviene esperar.` : ''; } }]), { k: 'semana_descarte', t: 'Semana de descarte', tipo: 'num', req: 'mayor' }, { k: 'valor_residual', t: 'Valor de cada ave al descarte Q', tipo: 'num', dec: 2 }, { k: 'proveedor', t: 'Proveedor', ancho: 2 }, { k: 'observaciones', t: 'Observaciones', ancho: 2 },
        ...(l ? [] : [{ tipo: 'seccion', t: 'Compra de las aves (opcional: si la dejas en cero, el costo se agrega después en Compras y gastos)' }, { k: 'total', t: 'Total de la compra Q', tipo: 'num', dec: 2 }, { k: 'con_iva', t: 'Incluye IVA', tipo: 'check' }, { k: 'forma', t: 'Forma de pago', tipo: 'sel', op: FORMAS, req: true }, { k: 'vence', t: 'Vence', tipo: 'fecha', si: (v) => v.forma === 'CRÉDITO' }, ...camposMedio(bs, (v) => v.forma === 'CONTADO' && num(v.total) > 0), { k: 'documento', t: 'Factura' }]),
        { k: 'vista', tipo: 'info', ancho: 4, html: (v) => (v.fecha_nacimiento ? `Hoy tiene <b>${edad(v)} semanas</b>${fase(B, edad(v)) ? `, fase de ${esc(cap(fase(B, edad(v)).nombre).toLowerCase())}` : ''}. Se descarta cerca del <b>${dia(sumaDias(v.fecha_nacimiento, num(v.semana_descarte) * 7))}</b>.` : '') }],
      cambio: (k) => ['fecha_nacimiento', 'semana_descarte', 'forma', 'medio', 'total'].includes(k),
      guardar: async ({ vista, reposo, con_iva, ...v }) => { if (!l) v.iva = con_iva ? ivaDe(B, v.total) : 0; await rpc(ctx, 'avi_lote_guardar', { p_loc: ctx.sel.loc, p_id: l?.id || null, p: v }); aviso(l ? 'Parvada guardada' : 'Parvada registrada con su calendario de vacunas'); await ctx.recargar(); } }));
  }
  const FORMAS = [['CONTADO', 'Al contado'], ['CRÉDITO', 'Al crédito'], ['TRASLADO', 'Ya registrado en Compras o Nóminas']], ivaDe = (B, t) => r2(num(t) - num(t) / (1 + num(B.par.iva_pct) / 100));
  const MOVA = { DESCARTE: 'Descarte sin venta', TRASLADO: 'Traslado a otro galpón', AJUSTE: 'Ajuste por conteo' }, QUE = { INGRESO: 'Ingreso', MORTALIDAD: 'Mortalidad', DESCARTE: 'Descarte', VENTA: 'Venta', TRASLADO: 'Traslado', AJUSTE: 'Ajuste' };
  function ventanaMover(ctx, B, k) {
    const us = opU(B); if (!us.length) return aviso('No hay aves en los galpones');
    return C.ventana({ titulo: 'Mover o descartar aves', sub: 'La venta de gallinas se registra en Ventas', textoBoton: 'Registrar', valor: { u: k || us[0][0], tipo: 'TRASLADO', fecha: hoy() }, cambio: (q) => q === 'tipo', campos: (v) => [{ k: 'u', t: 'Galpón y parvada', tipo: 'sel', op: us, req: true, ancho: 2 }, { k: 'tipo', t: 'Qué se hace', tipo: 'sel', op: Object.entries(MOVA), req: true }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: hoy(), req: true }, { k: 'destino_id', t: 'Galpón de destino', tipo: 'sel', op: opG(B), req: true, si: (x) => x.tipo === 'TRASLADO' }, v.tipo === 'AJUSTE' ? { k: 'fisico', t: 'Aves contadas', tipo: 'num', nulo: 1, req: true } : { k: 'cantidad', t: 'Aves', tipo: 'num', req: 'mayor' }, { k: 'motivo', t: 'Motivo', ancho: 2, req: v.tipo !== 'TRASLADO' }],
      guardar: async (v) => { const u = deU(v.u), c = v.tipo === 'AJUSTE' ? num(v.fisico) - aves(B, u.lote_id, u.galpon_id, v.fecha) : v.cantidad; if (!c) { aviso('El conteo coincide: no hay nada que ajustar'); return true; } await rpc(ctx, 'avi_aves_mover', { p_loc: ctx.sel.loc, p_lote: u.lote_id, p: { tipo: v.tipo, fecha: v.fecha, galpon_id: u.galpon_id, destino_id: v.destino_id, cantidad: c, motivo: v.motivo } }); aviso('Movimiento registrado'); await ctx.recargar(); return true; } });
  }

  // Con qué se cobra o se paga en la granja.
  const MEDIOS = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['DEPÓSITO', 'Depósito'], ['CHEQUE', 'Cheque'], ['TARJETA DE CRÉDITO', 'Tarjeta de crédito'], ['TARJETA DE DÉBITO', 'Tarjeta de débito'], ['PAGO EN LÍNEA', 'Pago en línea']];
  function camposMedio(...p) { return U.camposMedio(...p).map((c) => (c.k === 'medio' ? { ...c, op: MEDIOS } : c)); }

  const A = window.AVI = { MEDIOS, limite, traeNave, guardaNave, FORMAS, camposMedio, fProv, pasaP, G, MOD, LB, suma, prom, grupo, pct, corto, ir, rpc, leer, base, PAR, aves, avesInicio, unidades, edad, meta, fase, nomG, nomU, nomI, mide, dias, ficha, segunda, reparto, porClasificar, stockI, stockH, saldo, precioH, avisos, CLIMA, fuera, pantalla, fichas, ajustaAvisos, enPlanta, inicio, comunes, opG, opL, opU, deU, opI, fPeriodo, fGL, pasa, per, FE, GA, PA, ACC, N, FORMAS, ivaDe, ventanaLote, ventanaMover, QUE, lunes };

  // ================= Tablero =================
  const TODO = ['diario', 'clasificaciones', 'huevos', 'movs', 'sanidad', 'documentos', 'ventas', 'venta_lineas', 'pagos', 'equipos', 'lecturas', 'atendidos', 'procesos', 'registros', 'enfermedades', 'casos', 'muestras'];
  window.PANTALLAS['avi-tablero'] = (cont) => {
    let B, al = [];
    pantalla(cont, { titulo: 'Tablero de la granja', icono: 'ti-layout-dashboard', f: { area: '', ver: 'pend' },
      cargar: async (ctx) => { B = await base(ctx, TODO); },
      filtros: (ctx) => [`${C.fSel('area', 'Área', [...new Set(B.galpones.map((g) => g.area).filter(Boolean))].map((x) => [x, cap(x)]), { todos: 'Todas' })}${C.fSel('ver', 'Avisos', [['pend', 'Pendientes'], ['todos', 'También los atendidos']])}`, ctx.ed && B.lotes.length ? `${boton('dia', 'Registrar el día', 'ti-clipboard-plus', { p: 1 })}${B.ejemplo ? (ctx.admin ? boton('quitar_ejemplo', 'Quitar ejemplo', 'ti-flask-off') : '') : boton('lote', 'Nueva parvada', 'ti-plus')}` : ''],
      pintar: (ctx, f) => {
        if (inicio(ctx, B)) return; const us = unidades(B).filter((u) => !f.area || u.g.area === f.area), fs = us.map((u) => ({ u, x: ficha(B, u) })), xs = us.flatMap((u) => dias(B, u, 7)), T = mide(B, xs), n = suma(us, (u) => u.aves); al = avisos(B, f.ver === 'todos');
        const pon = fs.filter((q) => q.x.meta > 5), hoyH = suma(us, (u) => (B._di.get(u.k) || []).at(-1)?.huevos), at = new Set(B.atendidos.map((x) => x.clave));
        const alim = B.insumos.filter((i) => i.tipo === 'ALIMENTO'), exA = suma(alim, (i) => stockI(B, i.id).c), usoA = T.dias ? T.lb / T.dias : 0, vEsp = suma(stockH(B), (x) => r2(x.c * precioH(B, x.t.id)));
        ctx.pDet.innerHTML = `<div class="cul avi">${kpis([[ent(n), 'Aves en galpones'], [T.postura == null ? '—' : pct(T.postura), `Postura de 7 días${T.meta ? ` (meta ${pct(T.meta)})` : ''}`, T.meta - T.postura > num(B.par.postura_aviso) ? 'cre-rojo' : ''], [ent(hoyH), 'Huevos del último día'], [T.porDocena ? `${dec(T.porDocena, 2)} lb` : '—', 'Alimento por docena'], [pct(T.mortDia, 2), 'Mortalidad diaria', T.mortDia > num(B.par.mortalidad_aviso) ? 'cre-rojo' : ''], [usoA ? `${dec(exA / usoA, 1)} días` : '—', 'Alimento mezclado', usoA && exA / usoA < num(B.par.dias_alimento) ? 'cre-rojo' : ''], [Q(vEsp), 'Huevo en bodega']])}
          ${B.ejemplo ? `<p class="cul-av">${icono('ti-flask')} Estás viendo datos de ejemplo: no llegan a Contabilidad ni a Bancos. Quítalos para registrar tu granja.</p>` : ''}
          <div class="cul-dos"><div class="avi-iz"><div class="avi-gs">${fs.map(({ u, x }) => tarjeta(u, x)).join('') || '<p class="tk-vacio">No hay aves en los galpones de esta área.</p>'}</div>${fs.length && fs.length < 9 ? `<div class="cul-graficas avi-dg"><span class="avi-pal" data-gr-aqui></span>${graficas(us).map((g) => `<div>${g}</div>`).join('')}</div>` : ''}</div>
          <section class="cul-caja"><h3>${icono('ti-bell')} Qué atender <span class="cul-et ${al.some((x) => x.n === 'r') ? 'r' : al.length ? 'a' : 'v'} der">${al.length}</span></h3><div class="avi-al">${al.length ? al.map((x, i) => `<div class="avi-a ${x.n}"><button type="button" class="avi-at" data-a="ir" data-k="${x.p}">${icono(x.n === 'r' ? 'ti-alert-triangle' : 'ti-alert-circle')}<span><b>${esc(x.t)}</b><small>${esc(x.sub)}</small></span></button>${at.has(x.clave) ? chip('Atendido', 'v') : ctx.ed ? ibtn('atender', i, 'Marcar como atendido', 'ti-check') : ''}</div>`).join('') : `<p class="tk-vacio">${icono('ti-circle-check')} Todo está dentro de lo previsto.</p>`}</div><div class="avi-mas" hidden><button type="button" class="boton secundario-sm"></button></div></section></div></div>`;
        ajustaAvisos(ctx.pDet);
        function graficas(us) {
          const ks = new Set(us.map((u) => u.k)), xs = B.diario.filter((x) => ks.has(`${x.lote_id}|${x.galpon_id}`) && x.fecha > sumaDias(B.h, -30)), ds = [...grupo(xs, (x) => x.fecha)].sort((a, b) => a[0].localeCompare(b[0])), cl = B.huevos.filter((x) => x.tipo === 'CLASIFICACIÓN' && x.fecha > sumaDias(B.h, -30) && ks.has(`${x.lote_id}|${x.galpon_id}`)), tt = suma(cl, (x) => x.cantidad);
          return [ds.length > 1 ? Z.linea('Huevos por día, últimos 30 días', ds.map(([d, ys]) => ({ x: dia(d).slice(0, 5), y: suma(ys, (y) => y.huevos) })), (v) => ent(v), Z.COLORES.AZUL) : '', tt ? Z.barras('Huevo por tamaño, últimos 30 días', B.tamanos.filter((q) => q.activo).map((q) => { const c = suma(cl.filter((x) => x.tamano_id === q.id), (x) => x.cantidad); return { etiqueta: cap(q.nombre), valor: c, texto: `${ent(c)} (${pct((c / tt) * 100)})` }; }), Z.COLORES.VERDE) : ''].filter(Boolean);
        }
        function tarjeta(u, x) {
          const d = x.meta > 5 ? x.postura - x.meta : null, av = al.filter((y) => y.clave.includes(`|${u.k}|`)), ns = [...(B._di.get(u.k) || [])].slice(-14), mx = 100, clima = B.lecturas.filter((y) => y.galpon_id === u.g.id).at(-1), rojo = av.some((y) => y.n === 'r');
          return `<button type="button" class="avi-g ${rojo ? 'r' : av.length ? 'a' : 'v'}" data-a="ficha" data-k="${u.k}"><header><b>${esc(nomG(u.g))}</b>${chip(rojo ? 'Revisar' : av.length ? 'Atención' : 'Bien', rojo ? 'r' : av.length ? 'a' : 'v')}</header><small>${esc(u.l.codigo)} · ${x.semana} semanas · ${ent(u.aves)} aves</small>
            <div class="avi-p"><b>${x.postura == null ? '—' : pct(x.postura)}</b><span>${d == null ? 'de postura' : `${r2(d) > 0.04 ? '+' : ''}${dec(Math.round(d * 10) / 10 || 0, 1)} contra la curva`}</span></div>
            <svg class="avi-l" viewBox="0 0 140 34" preserveAspectRatio="none" aria-hidden="true">${ns.map((y, i) => { const h = (Math.min(mx, (y.huevos / y.aves) * 100) / mx) * 32; return `<rect x="${i * 10 + 1}" y="${34 - h}" width="8" height="${h}" rx="1.5"/>`; }).join('')}</svg>
            <dl><div><dt>Alimento</dt><dd>${x.consumo ? `${dec(x.consumo, 0)} g por ave` : '—'}</dd></div><div><dt>Huevo</dt><dd>${x.peso ? `${dec(x.peso, 1)} g` : '—'}</dd></div><div><dt>Muertas en 7 días</dt><dd>${ent(x.mort)}</dd></div><div><dt>Ambiente</dt><dd>${clima ? `${dec(clima.temperatura, 1)} °C` : '—'}</dd></div></dl></button>`;
        }
      },
      accion: async (a, el, ctx) => {
        if (await comunes(a, ctx, B, el)) return null; if (a === 'dia') return ir('avi-diario'); if (a === 'ficha') { const u = unidades(B).find((x) => x.k === el.dataset.k); return u && verUnidad(B, u); }
        if (a === 'atender') { const x = al[Number(el.dataset.i)]; return C.ventana({ titulo: 'Marcar como atendido', sub: x.t, textoBoton: 'Guardar', nota: 'Si la semana próxima sigue pasando, el aviso vuelve.', campos: [{ k: 'nota', t: 'Qué se hizo', tipo: 'area', req: true, ancho: 4 }], guardar: async (v) => { await C.dato(ctx.sb.from('avi_atendidos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, clave: x.clave, nota: v.nota }).select('id').single()); aviso('Aviso atendido'); await ctx.recargar(); } }); }
        return null;
      } });
  };
  // Semanas de una unidad, con lo real y lo que pide la curva.
  const semanas = (B, xs) => [...grupo(xs, (x) => edad(B.L.get(x.lote_id), x.fecha))].map(([s, ys]) => ({ id: s, s, ...mide(B, ys) })).sort((a, b) => a.s - b.s);
  function verUnidad(B, u) {
    const x = ficha(B, u), ss = semanas(B, B._di.get(u.k) || []).slice(-10), v = suma(B.aves.filter((y) => y.lote_id === u.l.id && y.galpon_id === u.g.id && y.tipo === 'MORTALIDAD'), (y) => -y.cantidad), d = (t, y) => `<div><dt>${t}</dt><dd>${y}</dd></div>`;
    C.ventana({ titulo: nomU(u), sub: `${cap(B.R.get(u.l.raza_id)?.nombre || '')} · ${x.semana} semanas${x.fase ? ` · ${cap(x.fase.nombre)}` : ''}`, ancho: 'cre-ancho', html: () => `<dl class="cca-dl avi-dl">${d('Aves', ent(u.aves))}${d('Viabilidad', pct((1 - v / u.l.aves_iniciales) * 100))}${d('Postura de 7 días', `${pct(x.postura)} de ${pct(x.meta)}`)}${d('Huevo', x.peso ? `${dec(x.peso, 1)} g de ${dec(x.pesoMeta, 1)} g` : '—')}${d('Alimento por ave', x.consumo ? `${dec(x.consumo, 0)} g de ${dec(x.consumoMeta, 0)} g` : '—')}${d('Alimento por docena', x.porDocena ? `${dec(x.porDocena, 2)} lb` : '—')}${d('Conversión', x.conversion ? `${dec(x.conversion, 2)} kg por kg de huevo` : '—')}${d('Agua por kg de alimento', x.agua ? `${dec(x.agua, 1)} litros` : '—')}${d('Descarte previsto', dia(sumaDias(u.l.fecha_nacimiento, u.l.semana_descarte * 7)))}${d('Último registro', x.ultimo ? dia(x.ultimo.fecha) : '—')}</dl>${ss.length ? `<div class="avi-gr">${Z.columnas('Postura por semana de edad (%)', ss.map((y) => `Sem. ${y.s}`), [{ nombre: 'Real', color: Z.COLORES.AZUL, valores: ss.map((y) => r2(y.postura)) }, { nombre: 'Meta', color: Z.COLORES.VERDE, valores: ss.map((y) => r2(y.meta)) }], (y) => dec(y, 0))}</div>` : ''}` });
  }
  Object.assign(window.AVI, { semanas, verUnidad });

  // ================= Parvadas =================
  window.PANTALLAS['avi-lotes'] = (cont) => fichas(cont, { titulo: 'Parvadas y galpones', icono: 'ti-feather', datos: ['diario', 'documentos'], f: { ...per(90), galpon: '', lote: '' }, tabs: [['act', 'Parvadas activas'], ['gal', 'Por galpón'], ['mov', 'Movimiento de aves'], ['cer', 'Cerradas']], conGraf: ['act', 'gal'],
    filtros: (B, f) => (f.tab === 'mov' ? `${fPeriodo()}${fGL(B)}` : ''), botones: (ctx, B) => (ctx.ed && B.lotes.length ? `${boton('lote', 'Nueva parvada', 'ti-plus', { p: 1 })}${boton('mover', 'Mover o descartar', 'ti-arrows-exchange')}` : ''),
    kpis: (B) => { const us = unidades(B), n = suma(us, (u) => u.aves), ini = suma(B.lotes.filter((l) => l.estado === 'ACTIVO'), (l) => l.aves_iniciales), cp = suma(B.galpones.filter((g) => g.activo), (g) => g.capacidad), m = -suma(B.aves.filter((x) => x.tipo === 'MORTALIDAD' && B.L.get(x.lote_id)?.estado === 'ACTIVO'), (x) => x.cantidad), v = -suma(B.aves.filter((x) => ['VENTA', 'DESCARTE'].includes(x.tipo) && B.L.get(x.lote_id)?.estado === 'ACTIVO'), (x) => x.cantidad); return [[ent(n), 'Aves vivas'], [ent(ini), 'Aves ingresadas'], [ent(m), 'Mortalidad acumulada'], [ent(v), 'Vendidas o descartadas'], [pct(ini ? (1 - m / ini) * 100 : null), 'Viabilidad'], [cp ? pct((n / cp) * 100) : '—', 'Ocupación de galpones']]; },
    filas: (t, B, f) => { if (t === 'mov') return B.aves.filter(pasa(f)).reverse(); if (t === 'gal') return B.galpones.filter((g) => g.activo).map((g) => { const us = unidades(B).filter((u) => u.g.id === g.id), xs = us.flatMap((u) => dias(B, u, 7)); return { ...g, us, n: suma(us, (u) => u.aves), m: mide(B, xs) }; });
      return B.lotes.filter((l) => (t === 'cer' ? l.estado === 'CERRADO' : l.estado === 'ACTIVO')).map((l) => { const us = unidades(B).filter((u) => u.l.id === l.id), mv = B.aves.filter((x) => x.lote_id === l.id), xs = B.diario.filter((x) => x.lote_id === l.id), hv = suma(xs, (x) => x.huevos); return { ...l, us, n: suma(us, (u) => u.aves), mort: -suma(mv.filter((x) => x.tipo === 'MORTALIDAD'), (x) => x.cantidad), sal: -suma(mv.filter((x) => ['VENTA', 'DESCARTE'].includes(x.tipo)), (x) => x.cantidad), hv, costo: suma(B.documentos.filter((d) => d.lote_id === l.id && d.tipo === 'AVES'), (d) => d.base), m: mide(B, us.flatMap((u) => dias(B, u, 7))) }; }); },
    cols: (t, B, ctx) => (t === 'mov' ? [FE, PA(B), GA(B), ['Movimiento', 'texto', (x) => QUE[x.tipo]], ['Aves', 'numero', (x) => x.cantidad], ['Motivo', 'texto', (x) => cap(x.motivo || '')]]
      : t === 'gal' ? [['Código', 'texto', (x) => x.codigo], ['Galpón', 'texto', (x) => nomG(x)], ['Área', 'texto', (x) => cap(x.area || '')], ['Sistema', 'texto', (x) => cap(x.sistema)], ['Parvada', 'texto', (x) => x.us.map((u) => u.l.codigo).join(', ') || 'Vacía'], N('Capacidad', (x) => x.capacidad || ''), N('Aves', (x) => x.n), ['Ocupación', 'porcentaje', (x) => (x.capacidad ? x.n / x.capacidad : '')], N('Aves por m²', (x) => (num(x.area_m2) ? x.n / num(x.area_m2) : ''), 1), ['Postura de 7 días', 'porcentaje', (x) => (x.m.postura == null ? '' : x.m.postura / 100)], ACC((x) => (ctx.ed && x.us.length ? ibtn('mover', x.us[0].k, 'Mover o descartar aves', 'ti-arrows-exchange') : ''))]
        : [['Parvada', 'texto', (x) => x.codigo], ['Raza', 'texto', (x) => cap(B.R.get(x.raza_id)?.nombre || '')], ['Galpones', 'texto', (x) => x.us.map((u) => nomG(u.g)).join(', ')], ...(t === 'cer' ? [['Cierre', 'texto', (x) => dia(x.fecha_cierre)]] : [N('Semanas', (x) => edad(x)), ['Fase', 'texto', (x) => cap(fase(B, edad(x))?.nombre || '')]]), N('Ingresaron', (x) => x.aves_iniciales), N('Vivas', (x) => x.n), N('Muertas', (x) => x.mort), N('Vendidas o descartadas', (x) => x.sal), N('Huevos por ave', (x) => x.hv / x.aves_iniciales, 1), ['Costo de las aves Q', 'monto', (x) => r2(x.costo)],
          ACC((x) => (ctx.ed ? (t === 'cer' ? ibtn('reabrir', x.id, 'Reabrir', 'ti-lock-open') : `${ibtn('editar', x.id, 'Editar', 'ti-pencil')}${ibtn('cerrar', x.id, 'Cerrar parvada', 'ti-lock')}${ibtn('anular', x.id, 'Anular', 'ti-ban')}`) : ''))]),
    graf: (t, B) => { const us = unidades(B), a = Z.COLORES; return [Z.columnas('Aves y capacidad por galpón', B.galpones.filter((g) => g.activo).map(nomG), [{ nombre: 'Aves', color: a.AZUL, valores: B.galpones.filter((g) => g.activo).map((g) => suma(us.filter((u) => u.g.id === g.id), (u) => u.aves)) }, { nombre: 'Capacidad', color: a.VERDE, valores: B.galpones.filter((g) => g.activo).map((g) => g.capacidad) }], (v) => ent(v)), Z.barras('Mortalidad acumulada por parvada (%)', B.lotes.filter((l) => l.estado === 'ACTIVO').map((l) => { const m = (-suma(B.aves.filter((x) => x.lote_id === l.id && x.tipo === 'MORTALIDAD'), (x) => x.cantidad) / l.aves_iniciales) * 100; return { etiqueta: l.codigo, valor: r2(m), texto: pct(m, 2) }; }), a.NARANJA), Z.barras('Causas de mortalidad', [...grupo(B.diario.filter((x) => x.mortalidad), (x) => x.causa || 'SIN CAUSA')].map(([k, xs]) => ({ etiqueta: cap(k), valor: suma(xs, (x) => x.mortalidad), texto: ent(suma(xs, (x) => x.mortalidad)) })).sort((x, y) => y.valor - x.valor), a.AZUL), Z.barras('Huevos por ave ingresada', B.lotes.filter((l) => l.estado === 'ACTIVO').map((l) => { const v = suma(B.diario.filter((x) => x.lote_id === l.id), (x) => x.huevos) / l.aves_iniciales; return { etiqueta: l.codigo, valor: r2(v), texto: dec(v, 1) }; }), a.VERDE)]; },
    nota: (t) => ({ act: 'Toca una parvada para ver su ficha.', gal: 'Toca un galpón para ver su ficha.', mov: 'Todo lo que cambia el número de aves de cada galpón.', cer: 'Ya sin aves en la granja.' })[t],
    fila: (x, t, ctx, B) => { const u = x.us?.[0]; if (u) verUnidad(B, u); },
    accion: async (a, el, ctx, B) => {
      const l = B.L.get(Number(el.dataset.i)); if (a === 'mover') return ventanaMover(ctx, B, el.dataset.i); if (a === 'editar') return ventanaLote(ctx, B, l);
      const est = (acc, p) => rpc(ctx, 'avi_lote_estado', { p_id: l.id, p_accion: acc, p }).then(async () => { aviso('Parvada actualizada'); await ctx.recargar(); });
      if (a === 'cerrar') return C.ventana({ titulo: `Cerrar la parvada ${l.codigo}`, sub: 'Se cierra cuando ya no quedan aves', textoBoton: 'Cerrar parvada', valor: { fecha: hoy() }, campos: [{ k: 'fecha', t: 'Fecha de cierre', tipo: 'fecha', max: hoy(), req: true }], guardar: (v) => est('CERRAR', v) });
      if (a === 'reabrir') return est('REABRIR', {}); if (a === 'anular') return pedir(`Anular la parvada ${l.codigo}`, 'Solo si se registró por error', (m) => est('ANULAR', { motivo: m }), 'Anular'); return null;
    } });
})();
