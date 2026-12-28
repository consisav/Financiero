// Facturación · Procesos · Ventas Inteligentes · Cálculo de la ganancia neta (script 689).
//   Uso gerencial: por cliente, producto o servicio, factura y período, separa equipos, accesorios, repuestos y servicios, y resta
//   IVA, costo, bonificación de ventas, comisión del técnico, combustible y viáticos, la parte de los gastos de la empresa y el ISR.
//   Las tasas, las cuentas y la clase de cada tipo de producto se guardan por empresa (ganancia_parametros): aquí no hay cifras de nadie.
//   Pestañas = hojas del reporte: Ganancia, Impuestos, Empresa, Reglas del sistema, Datos y tasas, Registro de OT y Pendientes.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, pestanas } = window.BANCOS;
  const r2 = (n) => { const x = Number(n) || 0; return Math.sign(x) * Math.round((Math.abs(x) + 1e-9) * 100) / 100 || 0; };
  const suma = (xs, k) => r2(xs.reduce((t, x) => t + (Number(typeof k === 'function' ? k(x) : x[k]) || 0), 0));
  const CLASES = [['EQUIPO', 'Equipos'], ['ACCESORIO', 'Accesorios'], ['REPUESTO', 'Repuestos'], ['SERVICIO', 'Servicios']];
  const NOMBRE = Object.fromEntries(CLASES);
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const VISITAS = ['SERVICIO COBRADO', 'INSTALACIÓN', 'GARANTÍA', 'OTRO'];
  // Tasas de ley como punto de partida; las comisiones de la empresa empiezan en cero hasta que se capturan.
  const TASAS = [
    ['iva', 'IVA (%)', 12, 'Solo para estimar el IVA ya pagado en la compra. El de la venta sale de cada factura.'],
    ['comision_ventas', 'Bonificación de ventas (%)', 0, 'Sobre la venta sin IVA de equipos y accesorios.'],
    ['comision_tecnico', 'Comisión del técnico (%)', 0, 'Sobre la venta sin IVA de servicios. Los repuestos no pagan.'],
    ['prestaciones', 'Prestaciones e IGSS sobre la comisión del técnico (%)', 0, 'Cero si solo reciben comisión.'],
    ['isr', 'ISR sobre utilidades (%)', 25, 'Solo si la utilidad es positiva.'],
    ['iso', 'ISO (%)', 1, 'Referencia: se acredita al ISR y no se resta.'],
    ['parte_tecnica', 'Parte del gasto fijo técnico que es de servicios (%)', 100, 'Sale del tiempo en servicios cobrados del Registro de OT.'],
    ['costo_estimado', 'Costo estimado de lo vendido sin costo (% de la venta)', 0, 'Se aplica a los productos sin costo en inventario. En cero solo se avisa.']
  ];
  const CUENTAS = [
    ['ventas', 'Ventas'], ['costo', 'Costo de lo vendido'], ['administracion', 'Gastos de administración'], ['tecnico', 'Departamento técnico'], ['gastos_ventas', 'Gastos de ventas'], ['otros_operacion', 'Otros gastos de operación'],
    ['financieros', 'Banco e intereses'], ['otros_ingresos', 'Otros ingresos'], ['otros_gastos', 'Otros gastos'], ['multas', 'Multas y recargos'], ['no_deducibles', 'Gastos no deducibles'],
    ['bonificacion_ventas', 'Bonificación de ventas (en gastos de ventas)'], ['comision_tecnico', 'Comisión de técnicos (en el técnico)'], ['viajes_tecnico', 'Combustible y viáticos de técnicos'],
    ['venta_equipo', 'Venta de equipos'], ['venta_repuesto', 'Venta de repuestos'], ['venta_accesorio', 'Venta de accesorios'], ['venta_servicio', 'Venta de servicios']
  ];
  const pct = (n, d = 2) => `${(Number(n) || 0).toLocaleString('es-GT', { minimumFractionDigits: 0, maximumFractionDigits: d })} %`;
  const razon = (a, b) => (b ? pct((a / b) * 100) : '—');
  const prefijos = (t) => String(t || '').split(/[\s,;]+/).filter(Boolean);
  const esCuenta = (codigo, t) => prefijos(t).some((p) => String(codigo).startsWith(p));
  const finMes = (a, m) => `${a}-${String(m).padStart(2, '0')}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`;
  // Número de OT escrito en la descripción: «OT.1877» o con serie, «OT. 1-382».
  const claveOT = (t) => { const d = String(t || '').match(/\d+/g); return d ? d.slice(0, 2).map(Number).join('-') : String(t || '').trim().toUpperCase(); };
  const nOT = (t) => { const m = /\bO\.?\s?T\.?\s*(?:No\.?)?\s*[:#-]?\s*(\d+(?:\s*-\s*\d+)?)/i.exec(String(t || '')); return m ? claveOT(m[1]) : ''; };
  const horas = (a, b) => { if (!a || !b) return null; const m = (x) => { const [h, n] = x.split(':').map(Number); return h * 60 + n; }; let d = m(b) - m(a); if (d < 0) d += 1440; return d / 60; };
  const claveMes = (m) => `${m.anio}-${String(m.mes).padStart(2, '0')}`;

  // ---------- Motor (sin pantalla) ----------
  const completar = (d) => ({ ...Object.fromEntries(TASAS.map(([k, , v]) => [k, v])), sin_producto: 'ACCESORIO', ...(d || {}), tipos: d?.tipos || {}, cuentas: d?.cuentas || {} });
  // Clase de una línea: servicio, tipo de su producto, cuenta contable de la factura o, si no hay con qué, la indicada en los datos.
  function clasificar(l, P) {
    if (l.tipo === 'SERVICIO') return ['SERVICIO', 'servicio'];
    const t = l.tipo_producto_id && P.tipos[l.tipo_producto_id]; if (t) return [t, 'tipo'];
    let cs = ['EQUIPO', 'REPUESTO', 'ACCESORIO'].filter((c) => { const p = P.cuentas[`venta_${c.toLowerCase()}`]; return p && (l.cuentas || []).some((x) => esCuenta(x, p)); });
    if (cs.length === 2 && cs[0] === 'EQUIPO') cs = [cs[1]];
    return cs.length === 1 ? [cs[0], 'cuenta'] : [P.sin_producto, 'omision'];
  }
  // Costo de cada OT: kilómetros por el costo por kilómetro de su mes, más viáticos, repartidos entre las OT del mismo viaje.
  function costosOT(ots, meses) {
    const filas = ots.map((o) => { const n = Math.max(1, Number(o.ot_viaje) || 1), h = horas(o.hora_salida, o.hora_regreso); return { ...o, mes: o.fecha.slice(0, 7), km: o.km_salida != null && o.km_regreso != null ? (o.km_regreso - o.km_salida) / n : null, horas: h == null ? null : h / n, viat: (Number(o.viaticos) || 0) / n }; });
    const km = {}; filas.forEach((o) => { km[o.mes] = (km[o.mes] || 0) + (o.km || 0); });
    const porKm = {}; meses.forEach((m) => { const k = claveMes(m); if (km[k] > 0) porKm[k] = Number(m.gasolina) / km[k]; });
    filas.forEach((o) => { o.costo = o.km ? (porKm[o.mes] == null ? null : r2(o.km * porKm[o.mes] + o.viat)) : r2(o.viat); });
    return { filas, km, porKm };
  }
  // Porcentajes de los gastos de la empresa sobre sus ventas en el período contable.
  function porcentajes(G, P) {
    const S = Object.fromEntries(CUENTAS.map(([k]) => [k, P.cuentas[k] ? suma(G.filter((x) => esCuenta(x.codigo, P.cuentas[k])), 'saldo') : 0]));
    const ventas = -S.ventas, servicios = -S.venta_servicio, parte = (Number(P.parte_tecnica) || 0) / 100;
    // Lo que ya se resta en cada venta (bonificación y comisión) no se vuelve a cargar con los gastos.
    const gv = S.gastos_ventas - (Number(P.comision_ventas) ? S.bonificacion_ventas : 0), tec = S.tecnico - (Number(P.comision_tecnico) ? S.comision_tecnico : 0);
    const p = (a, b) => (b > 0 ? a / b : 0);
    return { S, ventas, servicios, adm: p(S.administracion, ventas), gv: p(gv, ventas), ban: p(S.financieros, ventas), tec100: p(tec, servicios), tec: p(tec, servicios) * parte, tecSinViajes: p(tec - S.viajes_tecnico, servicios) * parte };
  }
  const CAMPOS = ['total', 'iva', 'neto', 'costo', 'bono', 'comision', 'viaje', 'bruta', 'adm', 'gv', 'ban', 'tec', 'antes'];
  function calcular(lineas, P, Q, ots) {
    const porOT = new Map(); ots.forEach((o) => { if (o.costo) porOT.set(claveOT(o.ot), (porOT.get(claveOT(o.ot)) || 0) + o.costo); });
    const xs = lineas.map((l) => { const [clase, claseDe] = clasificar(l, P); return { ...l, clase, claseDe, ot: clase === 'SERVICIO' ? nOT(l.descripcion) : '', total: Number(l.total), neto: Number(l.neto) }; });
    const netoOT = {}; xs.forEach((x) => { if (x.ot) netoOT[x.ot] = (netoOT[x.ot] || 0) + x.neto; });
    xs.forEach((x) => {
      const serv = x.clase === 'SERVICIO';
      x.sinCosto = !serv && !(Number(x.costo) > 0);
      x.iva = r2(x.total - x.neto);
      x.costo = x.sinCosto ? r2(x.neto * (Number(P.costo_estimado) || 0) / 100) : r2(x.costo);
      x.bono = x.clase === 'EQUIPO' || x.clase === 'ACCESORIO' ? r2(x.neto * (Number(P.comision_ventas) || 0) / 100) : 0;
      x.comision = serv ? r2(x.neto * (Number(P.comision_tecnico) || 0) / 100 * (1 + (Number(P.prestaciones) || 0) / 100)) : 0;
      x.viaje = x.ot && porOT.has(x.ot) && netoOT[x.ot] ? r2(porOT.get(x.ot) * x.neto / netoOT[x.ot]) : 0;
      x.bruta = r2(x.neto - x.costo - x.bono - x.comision - x.viaje);
      // La parte de los gastos se redondea por clase (en totales), no por línea, para no acumular centavos.
      x.adm = x.neto * Q.adm; x.gv = x.neto * Q.gv; x.ban = x.neto * Q.ban;
      x.tec = serv ? x.neto * (x.viaje ? Q.tecSinViajes : Q.tec) : 0;
      x.antes = x.bruta - x.adm - x.gv - x.ban - x.tec;
    });
    return xs;
  }
  function totales(xs, P) {
    const clases = CLASES.map(([c]) => { const ys = xs.filter((x) => x.clase === c), t = Object.fromEntries(CAMPOS.map((k) => [k, suma(ys, k)])); t.antes = r2(t.bruta - t.adm - t.gv - t.ban - t.tec); return t; });
    const T = Object.fromEntries(CAMPOS.map((k) => [k, suma(clases, k)])); T.clases = clases;
    clases.forEach((c) => { c.isr = T.antes > 0 ? r2(c.antes * (Number(P.isr) || 0) / 100) : 0; });
    T.isr = suma(clases, 'isr'); T.neta = r2(T.antes - T.isr);
    return T;
  }

  // ---------- Pantalla ----------
  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS['ganancia-neta'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Cálculo de la ganancia neta', icono: 'ti-coins', clase: 'bk-movimientos bm-solo cx-rep pr-rep gn-pantalla', grupo: 'Ventas Inteligentes' });
    const { sb } = ctx, D = window.DETALLE, hoy = fmt.hoy();
    const f = { desde: `${hoy.slice(0, 4)}-01-01`, fecha: hoy, cliente: '', producto: '', factura: '', facId: null, aviso: '', antes: null, base: 'ANIO', ver: 'LINEA', sub: 'RESUMEN', graf: 0, clase: '', orden: 'MAS', pag: 0, sel: null, pagOT: 0, tab: 'ganancia', mes: hoy.slice(0, 7) };
    const TABS = [['ganancia', 'Ganancia', 'ti-coins'], ['graficas', 'Gráficas', 'ti-chart-bar'], ['impuestos', 'Impuestos', 'ti-receipt-tax'], ['empresa', 'Empresa', 'ti-building'], ['reglas', 'Reglas del sistema', 'ti-list-check'], ['datos', 'Datos y tasas', 'ti-adjustments'], ['ot', 'Registro de OT', 'ti-tool'], ['pendientes', 'Pendientes', 'ti-alert-circle']].map(([id, texto, icono]) => ({ id, texto, icono }));
    let lineas = [], gastos = [], anterior = [], P = completar(), guardado = false, tipos = [], ots = [], mesesOT = [], todas = [], xs = [], Q = null, OT = null, T = null, otSel = null, vez = 0;
    const edita = () => (window.FIN.puedeEditarModulo ? window.FIN.puedeEditarModulo('facturacion') : true);
    const empresa = () => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
    const dia = fmt.fechaDia, Qm = (n) => `Q ${fmt.monto(n)}`;
    const ok = ({ data, error }) => { if (error) throw error; return data; };

    // Período contable de donde salen los porcentajes: por omisión, el año hasta el último mes completo.
    function base() {
      if (f.base === 'PERIODO') return [f.desde, f.fecha];
      const a = Number(f.fecha.slice(0, 4)), m = Number(f.fecha.slice(5, 7));
      return m === 1 ? [`${a - 1}-01-01`, `${a - 1}-12-31`] : [`${a}-01-01`, finMes(a, m - 1)];
    }
    const menosAnio = (d) => { const a = Number(d.slice(0, 4)) - 1; return d.slice(5) >= '02-28' && d.slice(5) <= '02-29' ? finMes(a, 2) : `${a}${d.slice(4)}`; };
    const periodo = ([a, b]) => { const A = MESES[Number(a.slice(5, 7)) - 1], B = MESES[Number(b.slice(5, 7)) - 1]; return a.slice(0, 7) === b.slice(0, 7) ? `${A} ${a.slice(0, 4)}` : a.slice(0, 4) === b.slice(0, 4) ? `${A} a ${B.toLowerCase()} ${a.slice(0, 4)}` : `${A} ${a.slice(0, 4)} a ${B.toLowerCase()} ${b.slice(0, 4)}`; };

    async function iniciar() { if (await ctx.cargarBase()) await cargarLocalidad(); }
    async function cargarLocalidad() {
      f.cliente = f.producto = f.factura = f.aviso = ''; f.facId = f.antes = null; otSel = null;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = '<p class="vacio">Elige la empresa.</p>'; return; }
      await consultar();
    }
    const leerMeses = async (loc) => ok(await sb.from('ganancia_ot_mes').select('id, anio, mes, gasolina').eq('localidad_id', loc).order('anio').order('mes')) || [];
    async function leerOT(loc) {
      const out = [];
      for (let i = 0; ; i += 1000) { const d = ok(await sb.from('ganancia_ot').select('id, fecha, ot, cliente, tipo_visita, km_salida, km_regreso, hora_salida, hora_regreso, viaticos, ot_viaje').eq('localidad_id', loc).order('fecha').order('id').range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; }
    }
    async function consultar() {
      const n = ++vez, loc = ctx.sel.loc, b = base(), ant = b.map(menosAnio), gasto = (p) => sb.rpc('ganancia_gastos', { p_localidad: loc, p_desde: p[0], p_hasta: p[1] }).then(ok);
      T = null; todas = []; pintarFiltros();
      ctx.pDet.innerHTML = '<p class="vacio">Calculando la ganancia…</p>';
      try {
        const r = await Promise.all([
          sb.rpc('ganancia_lineas', { p_localidad: loc, p_desde: f.desde, p_hasta: f.fecha }).then(ok), gasto(b), gasto(ant), sb.from('ganancia_parametros').select('datos').eq('localidad_id', loc).maybeSingle().then(ok),
          sb.from('tipos_producto').select('id, codigo, nombre').eq('localidad_id', loc).eq('activo', true).order('codigo').then(ok), leerOT(loc), leerMeses(loc)]);
        if (n !== vez) return;
        lineas = r[0] || []; gastos = r[1] || []; anterior = r[2] || []; guardado = !!r[3]; P = completar(r[3]?.datos); tipos = r[4] || []; ots = r[5]; mesesOT = r[6];
      } catch (e) {
        if (n === vez) ctx.pDet.innerHTML = `<p class="vacio">${esc(/ganancia_/.test(e.message || '') && /not find|does not exist/.test(e.message) ? 'Falta instalar el script 689 (cálculo de la ganancia neta) en Supabase.' : window.UI.traducirError(e))}</p>`;
        return;
      }
      const hay = new Set(lineas.map((x) => String(x.numero))); lineas = lineas.concat(porCargar().filter((x) => !hay.has(String(x.numero)) && x.fecha >= f.desde && x.fecha <= f.fecha));
      if (f.facId && !lineas.some((x) => x.factura_id === f.facId)) { f.factura = ''; f.facId = null; }
      recalcular(); pintarFiltros(); pintar();
    }
    // Una factura se busca por su número FEL, número interno, serie, número de DTE o autorización, en cualquier fecha y en cualquier estado.
    const fel = (x) => (Number(x.numero) > 0 ? `FEL-${x.numero}` : '');
    const abierta = () => (f.facId ? xs[0] : null);
    // Facturas emitidas que aún no están cargadas en Facturación (ganancia_parametros.datos.facturas): cuentan como venta hasta que se carga la registrada, que tiene prioridad.
    const porCargar = () => (P.facturas || []).flatMap((a) => a.lineas.map((l, i) => ({ ...l, id: `P-${a.numero}-${i}`, factura_id: `P-${a.numero}`, numero: a.numero, doc: String(a.numero), fecha: a.fecha, cliente: a.cliente, cliente_codigo: a.cliente_codigo, cliente_id: a.cliente_id, porCargar: true, origen_costo: l.costo ? 'COSTEO' : null })));
    const dVenta = (x) => (x.porCargar ? null : D.doc.venta(x.factura_id));
    let busca = 0;
    async function buscarFactura(t) {
      const n = ++busca, loc = ctx.sel.loc, vuelve = f.antes, txt = t.split(' — ')[0].trim().toUpperCase();
      f.factura = txt; f.facId = null; f.aviso = ''; f.pag = 0; f.sel = null;
      const listo = async (rango) => { if (rango && (rango[0] !== f.desde || rango[1] !== f.fecha)) { [f.desde, f.fecha] = rango; f.mes = f.fecha.slice(0, 7); await consultar(); } else { filtrar(); pintarFiltros(); pintar(); } };
      if (!txt) { f.antes = null; return listo(vuelve); }
      const num = txt.match(/^(?:F[A-Z]*)?[^0-9A-Z]*(\d+)$/)?.[1], conF = /^F[A-Z]*[^0-9A-Z]*\d+$/.test(txt), interno = /^(FE|FX|FCAM)[^0-9A-Z]/.test(txt), dte = txt.match(/^([0-9A-Z]{8})\s*-\s*(\d+)$/), aut = /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/.test(txt);
      const abrir = async (id, fecha, x) => {
        f.facId = id; f.factura = fel(x) || x.doc || txt; f.cliente = f.producto = f.clase = ''; f.tab = 'ganancia'; f.sub = 'RESUMEN';
        if (fecha >= f.desde && fecha <= f.fecha) return listo();
        f.antes = f.antes || [f.desde, f.fecha]; const a = fecha.slice(0, 4), fin = `${a}-12-31`; return listo([`${a}-01-01`, fin < hoy ? fin : hoy]);
      };
      const aqui = todas.find((x) => (num && !interno && String(x.numero) === num) || x.doc === txt || (num && !conF && x.doc.endsWith(`-${num}`)));
      if (aqui) return abrir(aqui.factura_id, aqui.fecha, aqui);
      try {
        const campos = 'id, numero, serie, numero_dte, no_interno, estado, nombre, motivo_anulacion, fecha_emision', leer = (q) => q.eq('localidad_id', loc).order('fecha_emision', { ascending: false }).limit(5).then(ok), de = () => sb.from('facturas_venta').select(campos);
        const qs = [leer(de().eq('no_interno', txt))];
        if (num && Number(num) <= 2147483647) qs.push(leer(de().eq('numero', Number(num))));
        if (num && !conF) qs.push(leer(de().eq('numero_dte', num)));
        if (dte) qs.push(leer(de().eq('serie', dte[1]).eq('numero_dte', dte[2])));
        if (aut) qs.push(leer(de().eq('autorizacion', txt)));
        const [r, ult] = await Promise.all([Promise.all(qs).then((y) => y.flat()), leer(de().gt('numero', 0).neq('estado', 'ANULADA'))]);
        if (n !== busca || loc !== ctx.sel.loc || !T) return;
        const local = (z) => new Date(z).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }), x = r.find((y) => y.estado !== 'ANULADA'), u = ult[0], ultima = u ? ` La última registrada es la ${fel(u)}, del ${dia(local(u.fecha_emision))}.` : '';
        if (x) return abrir(x.id, local(x.fecha_emision), { ...x, doc: [x.serie, x.numero_dte].filter(Boolean).join('-') });
        const pend = num && porCargar().find((y) => String(y.numero) === num); if (pend) return abrir(pend.factura_id, pend.fecha, pend);
        if (r[0]) f.aviso = `La factura ${fel(r[0]) || txt} está anulada: ${[r[0].nombre, dia(local(r[0].fecha_emision)), r[0].motivo_anulacion].filter(Boolean).join(', ')}. Las facturas anuladas no tienen ganancia.${ultima}`;
        else if (num || dte || aut) f.aviso = `La factura ${txt} no está registrada en ${empresa()}.${ultima}`;
      } catch (e) { f.aviso = window.UI.traducirError(e); }
      f.antes = null; return listo(vuelve);
    }
    function recalcular() { OT = costosOT(ots, mesesOT); Q = porcentajes(gastos, P); todas = calcular(lineas, P, Q, OT.filas); filtrar(); }
    const nomCli = (x) => `${x.cliente || 'Sin nombre'}${x.cliente_codigo ? ` — ${x.cliente_codigo}` : ''}`;
    const nomPro = (x) => (x.producto_id ? `${x.producto || x.descripcion} — ${x.codigo || x.producto_id}` : x.clase === 'SERVICIO' ? 'Servicios' : x.descripcion || 'Sin descripción');
    // Un texto que coincide exacto con la lista filtra ese renglón; si no, busca lo que lo contenga.
    function filtrar() {
      const n = (t) => String(t ?? '').trim().toUpperCase();
      const por = (ys, t, exacto, parte) => { if (!n(t)) return ys; const e = ys.filter((x) => exacto(x).some((v) => n(v) === n(t))); return e.length ? e : ys.filter((x) => parte(x).some((v) => n(v).includes(n(t)))); };
      xs = por(todas, f.cliente, (x) => [nomCli(x), x.cliente_codigo], (x) => [nomCli(x)]);
      xs = por(xs, f.producto, (x) => [nomPro(x), x.codigo], (x) => [nomPro(x), x.descripcion]);
      xs = f.facId ? xs.filter((x) => x.factura_id === f.facId) : f.aviso ? [] : por(xs, f.factura, (x) => [x.doc], (x) => [x.doc, fel(x)]);
      T = totales(xs, P);
    }
    function pintarFiltros() {
      const op = (v) => [...new Set(v)].sort((a, b) => a.localeCompare(b, 'es')).map((t) => `<option value="${esc(t)}"></option>`).join('');
      ctx.filtros(`<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}" max="${f.fecha}"></label>
        <label class="campo"><span>Al</span><input type="date" name="fecha" value="${f.fecha}"></label>
        <label class="campo cx-prov gn-f"><span>Cliente</span><input name="cliente" list="gn-cli" value="${esc(f.cliente)}" placeholder="Todos los clientes" autocomplete="off"></label>
        <label class="campo cx-prov gn-f"><span>Producto o servicio</span><input name="producto" list="gn-pro" value="${esc(f.producto)}" placeholder="Todos los productos" autocomplete="off"></label>
        <label class="campo gn-fac"><span>Factura</span><input name="factura" list="gn-facs" value="${esc(f.factura)}" placeholder="Todas" title="Número FEL, serie o número de DTE" autocomplete="off"></label>
        <label class="campo"><span>Gastos de la empresa</span><select name="base">${[['ANIO', 'Año, meses completos'], ['PERIODO', 'Mismo período']].map(([k, t]) => `<option value="${k}" ${f.base === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <datalist id="gn-cli">${op(todas.map(nomCli))}</datalist><datalist id="gn-pro">${op(todas.map(nomPro))}</datalist><datalist id="gn-facs">${[...new Map(todas.map((x) => [x.factura_id, x])).values()].sort((a, b) => b.numero - a.numero).map((x) => `<option value="${esc(`${fel(x) || x.doc} — ${x.cliente || ''}`)}"></option>`).join('')}</datalist>`,
        `<button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button>
         <button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
    }

    // ---------- Hojas del reporte ----------
    const col = (titulo, tipo = 'texto', ancho = 14) => ({ titulo, tipo, ancho });
    const dLineas = (titulo, ys, campo, nombre) => () => {
      const con = campo && campo !== 'neto';
      return { titulo, sub: empresa(), columnas: [D.col('FEL'), D.col('Fecha'), D.col('Factura'), D.col('Cliente'), D.col('Descripción'), D.col('Clase'), D.col('Venta sin IVA', 'monto'), ...(con ? [D.col(nombre, 'monto')] : [])],
        filas: ys.map((x) => ({ valores: [fel(x), dia(x.fecha), x.doc, x.cliente || '', x.descripcion || '', NOMBRE[x.clase], x.neto, ...(con ? [r2(x[campo])] : [])], det: dVenta(x) })),
        total: [`Total (${ys.length})`, '', '', '', '', '', suma(ys, 'neto'), ...(con ? [suma(ys, campo)] : [])] };
    };
    const dCuentas = (titulo, clave, G, per) => () => { const ys = G.filter((x) => esCuenta(x.codigo, P.cuentas[clave])); return { titulo, sub: `${empresa()} · ${periodo(per)}`, vacio: 'No hay saldos en las cuentas de este grupo.', columnas: [D.col('Cuenta'), D.col('Nombre'), D.col('Saldo', 'monto')], filas: ys.map((x) => ({ valores: [x.codigo, x.nombre, Number(x.saldo)] })), total: ['Total', '', suma(ys, 'saldo')] }; };
    const parametros = () => [empresa(), `Del ${dia(f.desde)} al ${dia(f.fecha)}`, f.cliente ? `Cliente: ${f.cliente}` : 'Todos los clientes', ...(f.producto ? [`Producto: ${f.producto}`] : []), ...(f.factura ? [`Factura: ${f.factura}`] : []), `Gastos: ${periodo(base()).toLowerCase()}`, 'En quetzales'];

    function hGanancia() {
      const porClase = CLASES.map(([c]) => xs.filter((x) => x.clase === c)), per = periodo(base()).toLowerCase(), s = { tipo: 'subtotal' };
      const fila = (t, campo, signo, como, extra = {}) => { const n = t.replace('Menos: ', ''); return { valores: [t, ...T.clases.map((c) => r2(signo * c[campo])), r2(signo * T[campo]), como], dets: [null, ...porClase.map((ys, i) => (ys.length ? dLineas(`${n} · ${CLASES[i][1]}`, ys, campo, n) : null)), dLineas(n, xs, campo, n)], ...extra }; };
      const isr = T.clases.map((c) => c.isr);
      const margen = (t, a, b, como) => ({ valores: [t, ...T.clases.map((c, i) => (c.neto ? razon(a(c, i), c.neto) : '')), razon(b, T.neto), como], tenue: true });
      const filas = [
        fila('Facturado con IVA', 'total', 1, 'Lo que dicen las facturas.'), fila('Menos: IVA', 'iva', -1, 'El de cada factura. Se entrega a la SAT.'),
        fila('Venta sin IVA', 'neto', 1, 'Aquí empieza la ganancia.', s),
        fila('Menos: Costo de lo vendido', 'costo', -1, 'Costo unitario del costeo × cantidad.'),
        fila('Menos: Bonificación de ventas', 'bono', -1, `${pct(P.comision_ventas)} de la venta de equipos y accesorios.`),
        fila('Menos: Comisión del técnico', 'comision', -1, `${pct(P.comision_tecnico)} de la venta de servicios${Number(P.prestaciones) ? `, más ${pct(P.prestaciones)} de prestaciones` : ''}.`),
        fila('Menos: Combustible y viáticos', 'viaje', -1, 'Costo de cada OT según el Registro de OT.'),
        fila('Ganancia bruta', 'bruta', 1, 'Lo facturado menos sus costos directos.', s), margen('Margen bruto', (c) => c.bruta, T.bruta, 'Ganancia bruta ÷ venta sin IVA.'),
        fila('Menos: Parte de administración', 'adm', -1, `Estimado: ${pct(Q.adm * 100)} de la venta, de ${per}.`),
        fila('Menos: Gastos de ventas', 'gv', -1, `Estimado: ${pct(Q.gv * 100)} de la venta${Number(P.comision_ventas) && Q.S.bonificacion_ventas ? ', sin bonificaciones' : ''}.`),
        fila('Menos: Banco e intereses', 'ban', -1, `Estimado: ${pct(Q.ban * 100)} de la venta.`),
        fila('Menos: Gasto fijo del área técnica', 'tec', -1, `Estimado: ${pct(Q.tec * 100)} del servicio, sin comisiones${xs.some((x) => x.viaje) ? ' ni los viajes ya restados' : ''}.`),
        fila('Utilidad antes de ISR', 'antes', 1, 'Ganancia bruta – gastos de la empresa.', s),
        { valores: [`Menos: ISR (${pct(P.isr)})`, ...isr.map((x) => -x || 0), -T.isr || 0, 'Solo si el total es positivo.'] },
        { valores: ['Ganancia neta estimada', ...T.clases.map((c, i) => r2(c.antes - isr[i])), T.neta, 'Lo que queda después de gastos e ISR.'], tipo: 'total' },
        margen('Margen neto', (c, i) => c.antes - isr[i], T.neta, 'Ganancia neta ÷ venta sin IVA.')];
      const notas = [], sin = xs.filter((x) => x.sinCosto), ult = xs.filter((x) => x.origen_costo === 'ULTIMO');
      if (sin.length) notas.push(`${sin.length} línea(s) por ${Qm(suma(sin, 'neto'))} sin IVA no tienen costo registrado${Number(P.costo_estimado) ? `: se les estimó ${pct(P.costo_estimado)} de la venta` : ': su ganancia sale más alta de lo real'}.`);
      if (ult.length) notas.push(`${ult.length} línea(s) usan el costo de su último ingreso al inventario, porque la venta no registró costo.`);
      if (abierta()?.porCargar) notas.push('Factura emitida que aún no está cargada en Facturación: se muestra con los datos de su archivo de cálculo y suma en los totales de esta pantalla.');
      notas.push('Es un estimado con promedios. La ganancia y el ISR reales se ven en la hoja Empresa.');
      const h = { hoja: 'Ganancia', titulo: 'Ganancia neta por venta', parametros: parametros(), filas, notas, columnas: [col('Paso', 'texto', 34), ...CLASES.map(([, t]) => col(t, 'monto', 15)), col('Total', 'monto', 16), col('Cómo se calcula', 'texto', 74)] };
      const x = abierta(); if (!x) return h;
      // Una sola factura: solo las clases que vendió, como en el archivo de cálculo por factura.
      const van = CLASES.map(([, t], i) => (T.clases[i].total ? i + 1 : 0)).filter(Boolean), deja = [0, ...(van.length > 1 ? van : []), CLASES.length + 1, CLASES.length + 2], solo = (v) => v && deja.map((i) => v[i]);
      return { ...h, titulo: `Ganancia de la factura ${f.factura}`, columnas: solo(h.columnas), filas: filas.map((r) => ({ ...r, valores: solo(r.valores), dets: solo(r.dets) })) };
    }
    function hEscenarios() {
      const sinTec = r2(T.antes + T.tec), parte = Number(P.parte_tecnica), tec100 = parte ? T.tec / (parte / 100) : suma(xs.filter((x) => x.clase === 'SERVICIO'), 'neto') * Q.tec100;
      const filas = [[0, 'Nada del gasto fijo es de servicios', 'El técnico solo cuesta su comisión.'], [0.5, 'La mitad es de servicios', 'La otra mitad es de instalaciones y garantías.'], [1, 'Todo es de servicios', parte === 100 ? 'Es lo que usa la tabla de pasos.' : 'Todo el gasto fijo del área se carga a servicios.']]
        .map(([p, t, q]) => { const a = r2(sinTec - tec100 * p); return { valores: [t, `${p * 100} %`, a, r2(a - (a > 0 ? r2(a * P.isr / 100) : 0)), q] }; });
      return { hoja: 'Escenarios', titulo: '¿Cuánto cambia según el gasto técnico?', parametros: parametros(), filas, columnas: [col('Escenario', 'texto', 38), col('Parte de servicios', 'texto', 18), col('Antes de ISR', 'monto', 16), col('Ganancia neta', 'monto', 16), col('Qué significa', 'texto', 52)] };
    }
    const VER = { LINEA: ['Línea'], FACTURA: ['Factura', (x) => [x.factura_id, `${x.doc} · ${x.cliente || ''}`]], CLIENTE: ['Cliente', (x) => [x.cliente_id || x.cliente, nomCli(x)]], PRODUCTO: ['Producto o servicio', (x) => [x.producto_id || nomPro(x), nomPro(x)]] };
    function grupos(ver, de = xs) { const g = new Map(); de.forEach((x) => { const [k, t] = VER[ver][1](x), a = g.get(k) || { k, t, xs: [] }; a.xs.push(x); g.set(k, a); }); return [...g.values()].map((a) => ({ ...a, neto: suma(a.xs, 'neto'), bruta: suma(a.xs, 'bruta'), antes: suma(a.xs, 'antes') })).sort((a, b) => b.neto - a.neto); }
    const TIT = { total: 'Con IVA', iva: 'IVA', neto: 'Sin IVA', costo: 'Costo', bono: 'Bonificación ventas', comision: 'Comisión técnico', viaje: 'Combustible y viáticos', bruta: 'Ganancia bruta', adm: 'Administración', gv: 'Gastos de ventas', ban: 'Banco', tec: 'Técnico fijo', antes: 'Antes de ISR', costoD: 'Costo y comisión' };
    function hDetalle(ver, completo) {
      if (ver !== 'LINEA') {
        const g = grupos(ver), t = VER[ver][0];
        return { hoja: `Por ${t.toLowerCase()}`, titulo: `Ganancia por ${t.toLowerCase()}`, parametros: parametros(), columnas: [col(t, 'texto', 56), col('Líneas', 'entero', 9), col('Sin IVA', 'monto', 15), col('Ganancia bruta', 'monto', 15), col('Antes de ISR', 'monto', 15), col('Margen', 'texto', 11)],
          filas: [...g.map((a) => ({ valores: [a.t, a.xs.length, a.neto, a.bruta, a.antes, razon(a.antes, a.neto)], det: dLineas(a.t, a.xs, 'antes', 'Antes de ISR'), alerta: a.antes < 0 })), { valores: [`Total (${g.length})`, xs.length, T.neto, T.bruta, T.antes, razon(T.antes, T.neto)], tipo: 'total' }] };
      }
      const montos = completo ? CAMPOS : ['neto', 'costoD', 'antes'], val = (x, k) => (k === 'costoD' ? r2(x.costo + x.bono + x.comision + x.viaje) : x[k]);
      const textos = (x) => [...(completo ? [fel(x), dia(x.fecha), x.doc, x.cliente || ''] : []), `${x.descripcion || ''}${x.sinCosto ? ' · SIN COSTO' : x.origen_costo === 'ULTIMO' ? ' · último costo' : ''}`, NOMBRE[x.clase]];
      return { hoja: 'Detalle por línea', titulo: 'Detalle por línea', parametros: parametros(), columnas: [...(completo ? [col('FEL', 'texto', 11), col('Fecha', 'texto', 12), col('Factura', 'texto', 22), col('Cliente', 'texto', 38)] : []), col('Descripción', 'texto', completo ? 52 : 40), col('Clase', 'texto', 12), ...montos.map((k) => col(TIT[k], 'monto', 14))],
        filas: [...xs.map((x) => ({ valores: [...textos(x), ...montos.map((k) => r2(val(x, k)))], det: dVenta(x), alerta: x.sinCosto })), { valores: [`Total (${xs.length})`, ...Array(completo ? 5 : 1).fill(''), ...montos.map((k) => (k === 'costoD' ? r2(T.neto - T.bruta) : T[k]))], tipo: 'total' }] };
    }
    function hImpuestos() {
      const cred = r2(T.costo * P.iva / 100), iso = r2(T.neto * P.iso / 100);
      return { hoja: 'Impuestos', titulo: 'Todos los impuestos de esta venta', parametros: parametros(), columnas: [col('Impuesto', 'texto', 44), col('Base', 'texto', 28), col('Tasa', 'texto', 9), col('Monto', 'monto', 15), col('¿Te quita ganancia?', 'texto', 24), col('Explicación', 'texto', 80)],
        filas: [{ valores: ['IVA de la venta (débito)', 'Venta sin IVA', pct(P.iva), T.iva, 'No. Lo paga el cliente', 'Es el IVA que aparece en las facturas.'], det: dLineas('IVA de la venta', xs, 'iva', 'IVA') },
          { valores: ['Menos: IVA ya pagado en la compra (crédito)', 'Costo de lo vendido', pct(P.iva), -cred || 0, 'No. Se recupera', 'Estimado sobre el costo. El exacto sale de la DUCA y de las facturas de los gastos de importación.'] },
          { valores: ['IVA por entregar a la SAT', 'Débito – crédito', '', r2(T.iva - cred), 'No', 'Se declara cada mes con todas las ventas y compras juntas. Aquí solo se ve la parte de esta selección.'], tipo: 'subtotal' },
          { valores: ['DAI (arancel de importación)', 'Valor de aduana', '', 'En el costo', 'Sí, cuando aplica', 'Si la importación pagó DAI, ya va dentro del costo del producto: no se suma otra vez.'] },
          { valores: ['ISR sobre utilidades', 'Utilidad antes de ISR', pct(P.isr), T.isr, 'Sí', 'Se adelanta cada trimestre y se liquida al año. Es cero si la utilidad estimada no es positiva.'] },
          { valores: ['ISO', 'Venta sin IVA (referencia)', pct(P.iso), iso, 'No se suma al ISR', 'Se paga cada trimestre sobre ingresos o activos netos, el que sea mayor. Se acredita al ISR.'], tenue: true },
          { valores: ['Impuestos que salen de tu bolsillo', '', '', T.isr, '', 'El ISR. El DAI ya está en el costo.'], tipo: 'total' }, { valores: ['IVA que solo pasa por tus manos', '', '', r2(T.iva - cred), '', 'Se le entrega a la SAT.'], tipo: 'total' }],
        notas: ['Si la empresa reparte utilidades a los socios, ese pago lleva aparte un 5 % de ISR sobre dividendos.', 'Las multas y recargos no son impuestos: son gasto no deducible.'] };
    }
    function hEmpresa() {
      const b = base(), ant = b.map(menosAnio), G = [[gastos, b], [anterior, ant]].map(([g, per]) => ({ g, per, S: porcentajes(g, P).S }));
      const R = G.map(({ S }) => { const v = -S.ventas, c = -S.costo, op = r2(v + c - S.administracion - S.tecnico - S.gastos_ventas - S.otros_operacion), res = r2(op - S.financieros - S.otros_ingresos - S.otros_gastos), bi = r2(res + S.multas + S.no_deducibles), isr = bi > 0 ? r2(bi * P.isr / 100) : 0; return { ub: r2(v + c), op, res, bi, isr, neta: r2(res - isr), iso: r2(v * P.iso / 100) }; });
      const cta = (t, k, signo, que) => ({ valores: [t, ...G.map(({ S }) => r2(signo * S[k])), que], dets: [null, ...G.map(({ g, per }) => (P.cuentas[k] ? dCuentas(t.replace(/^(Menos|Más): /, ''), k, g, per) : null))] });
      const cal = (t, k, que, signo = 1, extra = { tipo: 'subtotal' }) => ({ valores: [t, ...R.map((x) => r2(signo * x[k])), que], ...extra });
      return { hoja: 'Empresa', titulo: 'Ganancia neta de toda la empresa', parametros: [empresa(), 'Según la contabilidad', 'En quetzales'], columnas: [col('Paso', 'texto', 50), col(periodo(b), 'monto', 26), col(periodo(ant), 'monto', 26), col('Qué es', 'texto', 74)],
        filas: [cta('Ventas sin IVA', 'ventas', -1, 'Equipos, repuestos, servicios y accesorios.'), cta('Menos: Costo de lo vendido', 'costo', -1, 'Costo de lo que se vendió, no de todo lo que se compró.'), cal('Utilidad bruta', 'ub', 'Ventas – costo.'),
          cta('Menos: Gastos de administración', 'administracion', -1, 'Incluye multas y gastos no deducibles.'), cta('Menos: Departamento técnico', 'tecnico', -1, 'Incluye las comisiones de los técnicos.'), cta('Menos: Gastos de ventas', 'gastos_ventas', -1, 'Incluye las bonificaciones de ventas.'), cta('Menos: Otros gastos de operación', 'otros_operacion', -1, 'Gastos de operación que no están en los grupos anteriores.'),
          cal('Resultado de operación', 'op', 'Lo que deja el negocio antes del banco.'), cta('Menos: Banco, intereses y otros financieros', 'financieros', -1, 'Comisiones bancarias, intereses y diferencial cambiario.'), cta('Más: Otros ingresos', 'otros_ingresos', -1, 'Ingresos que no son de la venta.'), cta('Menos: Otros gastos', 'otros_gastos', -1, 'Gastos ajenos a la operación.'),
          cal('Resultado contable', 'res', 'Es el resultado del período en la contabilidad.'), cta('Más: Multas y recargos', 'multas', 1, 'La SAT no los acepta como gasto, así que se suman de regreso.'), cta('Más: Gastos no deducibles', 'no_deducibles', 1, 'Igual que las multas.'),
          cal('Base para ISR', 'bi', 'Puede haber otros ajustes: los confirma el contador.'), cal(`Menos: ISR estimado (${pct(P.isr)})`, 'isr', 'Solo si la base es positiva.', -1, {}), cal('Ganancia neta estimada', 'neta', 'Resultado contable – ISR.', 1, { tipo: 'total' }), cal(`ISO de referencia (${pct(P.iso)} de ventas)`, 'iso', 'No está restado. Si es mayor que el ISR, es lo que en la práctica se desembolsa.', 1, { tenue: true })] };
    }
    function hReglas() {
      const c = (k) => P.cuentas[k] || 'sin definir';
      return { hoja: 'Reglas del sistema', titulo: 'Lo que hace el sistema para calcular la ganancia', parametros: [empresa()], columnas: [col('Paso', 'texto', 7), col('Qué hace', 'texto', 34), col('Fórmula o regla', 'texto', 92), col('De dónde sale el dato', 'texto', 52)],
        filas: [['Separa cada línea de la factura', 'Equipo, accesorio o repuesto según el tipo del producto; sin producto, según la cuenta de venta de la factura. Servicio, si la línea es un servicio.', 'Facturas y Datos y tasas'],
          ['Quita el IVA', 'Venta sin IVA = total – IVA de la factura. Las facturas exentas no llevan IVA.', 'Facturas'], ['Costo de lo vendido', 'Cantidad × costo unitario con que salió del inventario. Si la venta no lo tiene, el de su último ingreso anterior.', 'Inventario, con el costeo de importación'],
          ['Bonificación de ventas', `Venta sin IVA de equipos y accesorios × ${pct(P.comision_ventas)}.`, 'Datos y tasas'], ['Comisión del técnico', `Venta sin IVA del servicio × ${pct(P.comision_tecnico)}. En repuestos siempre es 0.`, 'Datos y tasas'],
          ['Combustible y viáticos', 'Km de la OT × costo por km del mes + viáticos, según el número de OT escrito en la línea.', 'Registro de OT'], ['Ganancia bruta', 'Venta sin IVA – costo – bonificación – comisión – combustible y viáticos.', 'Pasos 2 a 6'],
          ['Gastos del período', 'Administración + ventas + banco, como % de la venta; técnico fijo, como % del servicio. No se repiten la bonificación, la comisión ni los viajes ya restados.', `Contabilidad de ${periodo(base()).toLowerCase()}`],
          ['Resultado contable', 'Ventas – costo – gastos + otros ingresos de toda la empresa.', 'Hoja Empresa'], ['Base del ISR', 'Resultado contable + multas + gastos no deducibles.', `Cuentas ${c('multas')} y ${c('no_deducibles')}`], ['ISR', `Base × ${pct(P.isr)}, si es positiva.`, 'Paso 10'], ['Ganancia neta', 'Utilidad – ISR.', 'Pasos 8 y 11'],
          ['IVA del mes, aparte', 'IVA de ventas – IVA de compras e importaciones. Nunca entra en la ganancia.', 'Hoja Impuestos']].map((v, i) => ({ valores: [String(i + 1), ...v] })) };
    }
    function filasCalculo() {
      const S = Q.S, m = fmt.monto;
      return [{ valores: ['Administración como % de ventas', pct(Q.adm * 100), `${m(S.administracion)} ÷ ${m(Q.ventas)}`] },
        { valores: ['Gastos de ventas como % de ventas', pct(Q.gv * 100), `(${m(S.gastos_ventas)}${Number(P.comision_ventas) && S.bonificacion_ventas ? ` – ${m(S.bonificacion_ventas)} de bonificaciones` : ''}) ÷ ${m(Q.ventas)}`] },
        { valores: ['Banco e intereses como % de ventas', pct(Q.ban * 100), `${m(S.financieros)} ÷ ${m(Q.ventas)}`] },
        { valores: ['Gasto técnico fijo como % del servicio', pct(Q.tec * 100), `(${m(S.tecnico)}${Number(P.comision_tecnico) && S.comision_tecnico ? ` – ${m(S.comision_tecnico)} de comisiones` : ''}) ÷ ${m(Q.servicios)} de servicios × ${pct(P.parte_tecnica)}`] }];
    }
    const COLS_DATOS = [col('Dato', 'texto', 58), col('Valor', 'texto', 18), col('De dónde sale', 'texto', 90)];
    function hDatos() {
      return { hoja: 'Datos y tasas', titulo: 'Datos y tasas', parametros: [empresa(), `Gastos de ${periodo(base()).toLowerCase()}`], columnas: COLS_DATOS,
        filas: [...TASAS.map(([k, t, , q]) => ({ valores: [t.replace(/ \(%.*\)$/, ''), pct(P[k]), q] })), { valores: ['Porcentajes calculados con la contabilidad', '', ''], tipo: 'grupo' }, ...filasCalculo()] };
    }
    function resumenOT() {
      const ys = OT.filas.filter((o) => o.mes === f.mes), cob = ys.filter((o) => o.tipo_visita === 'SERVICIO COBRADO'), h = ys.reduce((t, o) => t + (o.horas || 0), 0), con = cob.filter((o) => o.costo != null), g = mesesOT.find((m) => claveMes(m) === f.mes);
      return { ys, gasolina: g ? Number(g.gasolina) : null, km: r2(OT.km[f.mes] || 0), porKm: OT.porKm[f.mes], promedio: con.length ? r2(suma(con, 'costo') / con.length) : null, parte: h > 0 ? r2(cob.reduce((t, o) => t + (o.horas || 0), 0) / h * 100) : null };
    }
    function hOT() {
      const R = resumenOT(), [a, m] = f.mes.split('-').map(Number), v = (x) => (x == null ? 'pendiente' : Qm(x));
      return { hoja: 'Registro de OT', titulo: 'Registro de OT: combustible, viáticos y tiempo', parametros: [empresa(), `${MESES[m - 1]} ${a}`, `Gasolina ${v(R.gasolina)}`, `Km del mes ${fmt.monto(R.km)}`, `Costo por km ${v(R.porKm)}`, `Promedio por servicio cobrado ${v(R.promedio)}`, `Tiempo en servicios cobrados ${R.parte == null ? 'pendiente' : pct(R.parte)}`],
        columnas: [col('Cliente', 'texto', 36), col('OT', 'texto', 10), col('Fecha', 'texto', 12), col('Tipo de visita', 'texto', 19), col('Km al salir', 'numero', 12), col('Km al regresar', 'numero', 14), col('Salida', 'texto', 9), col('Regreso', 'texto', 9), col('Viáticos del viaje', 'monto', 15), col('OT en el viaje', 'entero', 12), col('Km de la OT', 'numero', 12), col('Horas', 'numero', 9), col('Costo de la OT', 'monto', 14)],
        filas: [...R.ys.map((o) => ({ id: o.id, valores: [o.cliente || '', o.ot, dia(o.fecha), o.tipo_visita, o.km_salida == null ? '' : Number(o.km_salida), o.km_regreso == null ? '' : Number(o.km_regreso), (o.hora_salida || '').slice(0, 5), (o.hora_regreso || '').slice(0, 5), r2(o.viaticos), o.ot_viaje, o.km == null ? '' : r2(o.km), o.horas == null ? '' : r2(o.horas), o.costo ?? ''] })),
          ...(R.ys.length ? [{ valores: [`Total (${R.ys.length})`, '', '', '', '', '', '', '', '', '', r2(R.ys.reduce((t, o) => t + (o.km || 0), 0)), r2(R.ys.reduce((t, o) => t + (o.horas || 0), 0)), suma(R.ys, 'costo')], tipo: 'total' }] : [{ valores: ['No hay OT registradas en este mes.', ...Array(12).fill('')] }])] };
    }
    function hPendientes() {
      const filas = [], pon = (dato, provisional, como, cambia, det) => filas.push({ valores: [dato, provisional, como, cambia], det, alerta: true });
      if (!guardado) pon('Datos y tasas de la empresa', 'Solo las tasas de ley', 'Un administrador los captura en la hoja Datos y tasas.', 'Sin cuentas ni comisiones no se restan los gastos de la empresa.');
      const falta = CUENTAS.filter(([k]) => ['ventas', 'costo', 'administracion', 'tecnico', 'gastos_ventas', 'financieros', 'venta_servicio'].includes(k) && !P.cuentas[k]);
      if (guardado && falta.length) pon('Cuentas contables sin definir', falta.map(([, t]) => t).join(', '), 'Se escriben en Datos y tasas.', 'Esos gastos salen en cero.');
      if (guardado && !Q.ventas) pon(`Contabilidad de ${periodo(base()).toLowerCase()}`, 'Sin ventas registradas', 'Se contabilizan las ventas del período o se elige otro.', 'Los gastos de la empresa salen en cero.');
      const sin = xs.filter((x) => x.sinCosto); if (sin.length) pon(`Productos vendidos sin costo (${sin.length} líneas)`, `${pct(P.costo_estimado)} de ${Qm(suma(sin, 'neto'))}`, 'Se factura con el código del producto que está en inventario, o se define un costo estimado en Datos y tasas.', 'Baja la ganancia bruta de accesorios y repuestos.', dLineas('Productos vendidos sin costo', sin));
      const ult = xs.filter((x) => x.origen_costo === 'ULTIMO'); if (ult.length) pon(`Ventas con el último costo de compra (${ult.length})`, Qm(suma(ult, 'costo')), 'Se revisa por qué la venta no rebajó el inventario.', 'El costo puede cambiar un poco.', dLineas('Ventas con el último costo de compra', ult, 'costo', 'Costo'));
      const om = xs.filter((x) => x.claseDe === 'omision'); if (om.length) pon(`Líneas sin clase clara (${om.length})`, `${NOMBRE[P.sin_producto]} · ${Qm(suma(om, 'neto'))}`, 'Se factura con código de producto, o se cambia la clase por omisión en Datos y tasas.', 'Los accesorios pagan bonificación de ventas y los repuestos no.', dLineas('Líneas sin clase clara', om));
      // Con todas las ventas del período contable a la vista, el costo del inventario se compara con el de la contabilidad.
      const b = base(), delPer = todas.filter((x) => x.fecha >= b[0] && x.fecha <= b[1]), cInv = suma(delPer, 'costo');
      if (xs.length === todas.length && f.desde <= b[0] && f.fecha >= b[1] && Q.S.costo && Math.abs(Q.S.costo - cInv) > Q.S.costo * 0.01) pon(`Costo de la contabilidad contra el del inventario, ${periodo(b).toLowerCase()}`, `${Qm(Q.S.costo)} contra ${Qm(cInv)}`, 'El contador revisa qué lleva la cuenta de costo además de lo vendido (ajustes, importaciones o ventas sin inventario).', `Hay ${Qm(r2(Q.S.costo - cInv))} de costo que no está en ninguna venta de esta pantalla.`, dCuentas('Costo de lo vendido en la contabilidad', 'costo', gastos, b));
      const serv = xs.filter((x) => x.clase === 'SERVICIO'), sinOT = serv.filter((x) => !x.ot), sinViaje = serv.filter((x) => x.ot && !x.viaje);
      if (sinViaje.length) pon(`Combustible y viáticos por OT (${sinViaje.length} servicios)`, 'Van dentro del gasto fijo técnico', 'Se llena el Registro de OT y la gasolina del mes.', 'Cada servicio carga su propio viaje, sin restarlo dos veces.', dLineas('Servicios sin costo de OT registrado', sinViaje));
      if (sinOT.length) pon(`Servicios sin número de OT (${sinOT.length})`, Qm(suma(sinOT, 'neto')), 'Se escribe el número de OT en la descripción de la factura.', 'Sin él no se le puede cargar su viaje.', dLineas('Servicios sin número de OT', sinOT));
      if (serv.length && Number(P.parte_tecnica) === 100) { const e = hEscenarios().filas; pon('Parte del gasto fijo técnico que es de servicios', '100 %', 'Sale de las horas por tipo de visita en el Registro de OT.', `La ganancia neta va de ${Qm(e[2].valores[3])} (100 %) a ${Qm(e[0].valores[3])} (0 %).`); }
      if (!filas.length) filas.push({ valores: ['No hay datos pendientes con esta selección.', '', '', ''] });
      return { hoja: 'Pendientes', titulo: 'Datos pendientes para afinar la ganancia neta', parametros: parametros(), filas, columnas: [col('Dato', 'texto', 52), col('Valor provisional', 'texto', 40), col('Cómo se obtiene', 'texto', 66), col('Qué cambia', 'texto', 66)] };
    }

    // ---------- Dibujo ----------
    const TOPE = 1500;
    const celda = (v, c, det) => {
      const num = c.tipo !== 'texto', t = `data-t="${esc(c.titulo)}"`;
      if (v === '' || v == null) return `<td ${t}></td>`;
      if (typeof v !== 'number') return `<td ${t} class="${num ? 'num' : ''}">${esc(String(v))}</td>`;
      return `<td ${t} class="num${v < 0 ? ' gn-menos' : ''}"${D.attr(det)}>${c.tipo === 'monto' ? fmt.monto(v) : v.toLocaleString('es-GT', { maximumFractionDigits: 2 })}</td>`;
    };
    function tabla(h, clase = '', tit = true) {
      const n = h.columnas.length, largo = h.filas.length > TOPE, ver = largo ? [...h.filas.slice(0, TOPE), ...h.filas.filter((r) => r.tipo === 'total')] : h.filas;
      const reng = (r) => (r.tipo === 'grupo' ? `<tr class="pr-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>`
        : `<tr class="${r.tipo === 'subtotal' ? 'pr-s' : r.tipo === 'total' ? 'pr-t' : ''}${r.tenue ? ' gn-tenue' : ''}${r.alerta ? ' gn-alerta' : ''}"${r.id ? ` data-ot="${r.id}" tabindex="0" title="Modificar"` : D.attr(r.det)}>${h.columnas.map((c, i) => celda(r.valores[i], c, r.dets?.[i])).join('')}</tr>`);
      return `<section class="gn-sec ${clase}">${tit ? `<h3>${esc(h.titulo)}</h3>` : ''}<div class="pc-lineas cx-tabla pr-tabla gn-tabla"><table><thead><tr>${h.columnas.map((c) => `<th class="${c.tipo === 'texto' ? '' : 'num'}">${esc(c.titulo)}</th>`).join('')}</tr></thead><tbody>${ver.map(reng).join('')}${largo ? `<tr><td colspan="${n}" class="tk-vacio">Vista previa de ${TOPE} renglones: el PDF y el Excel llevan todos.</td></tr>` : ''}</tbody></table></div>${(h.notas || []).map((t) => `<p class="gn-nota">${esc(t)}</p>`).join('')}</section>`;
    }
    const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${D.attr(det)}><small>${t}</small><b>${v}</b></div>`;
    function vista() {
      if (f.tab === 'datos') return formDatos();
      if (f.tab === 'ot') return formOT();
      if (f.tab === 'reglas') return tabla(hReglas(), '', false);
      if (f.tab === 'empresa') return tabla(hEmpresa(), '', false);
      if (!xs.length && f.aviso) return `<p class="vacio">${esc(f.aviso)}</p><button type="button" class="boton secundario-sm gn-abrir" data-accion="todas"><i class="ti ti-arrow-left" aria-hidden="true"></i> Ver todas las facturas</button>`;
      if (!xs.length) return '<p class="vacio">No hay ventas con esos datos. Revisa las fechas, el cliente, el producto o la factura.</p>';
      if (f.tab === 'impuestos') return tabla(hImpuestos(), '', false);
      if (f.tab === 'pendientes') return tabla(hPendientes(), '', false);
      if (f.tab === 'graficas') return `<div class="gn-barra"><div class="rp-pestanas" role="group" aria-label="Gráfica">${GRAFS.map(([t, ic], k) => `<button type="button" data-graf="${k}" class="${f.graf === k ? 'activa' : ''}" aria-pressed="${f.graf === k}"><i class="ti ${ic}" aria-hidden="true"></i> ${t}</button>`).join('')}</div><div data-gr-aqui></div></div>
        <div class="gn-graf">${graficas()[f.graf] || '<p class="vacio">No hay ganancia para graficar con los filtros elegidos.</p>'}</div>`;
      return `<div class="gn-barra"><div class="rp-pestanas" role="group" aria-label="Partes de la ganancia">${SUBS.map(([k, t, ic]) => `<button type="button" data-sub="${k}" class="${f.sub === k ? 'activa' : ''}" aria-pressed="${f.sub === k}"><i class="ti ${ic}" aria-hidden="true"></i> ${t}</button>`).join('')}</div>${f.sub === 'DETALLE' ? barraDetalle() : ''}</div>
        ${f.sub === 'DETALLE' ? panelDetalle() : f.sub === 'ESCENARIOS' ? panelEscenarios() : abierta() ? panelFactura() : tabla(hGanancia(), 'gn-pasos', false)}`;
    }
    // ---------- Ganancia: paletas Resumen, Detalle y Escenarios ----------
    const GRAFS = [['En qué se va la venta', 'ti-chart-bar'], ['Clientes', 'ti-users'], ['Productos y servicios', 'ti-package']];
    const SUBS = [['RESUMEN', 'Resumen', 'ti-list-numbers'], ['DETALLE', 'Detalle', 'ti-list-details'], ['ESCENARIOS', 'Escenarios', 'ti-git-compare']];
    const ORDEN = { MAS: ['Más ganancia', (a, b) => b.antes - a.antes], MENOS: ['Menos ganancia', (a, b) => a.antes - b.antes], VENTA: ['Mayor venta', (a, b) => b.neto - a.neto], FECHA: ['Fecha', null], FEL: ['FEL, de mayor a menor', (a, b) => b.xs[0].numero - a.xs[0].numero] };
    const TONO = { EQUIPO: 'azul', ACCESORIO: 'violeta', REPUESTO: 'turquesa', SERVICIO: 'ambar' };
    const signo = (n) => (n < 0 ? ' gn-neg' : '');
    function barraDetalle() {
      const orden = Object.entries(ORDEN).filter(([k]) => (k !== 'FECHA' || f.ver === 'LINEA') && (k !== 'FEL' || f.ver === 'FACTURA' || f.ver === 'LINEA'));
      return `<div class="gn-opciones"><div class="rp-pestanas" role="group" aria-label="Ver la ganancia por">${Object.entries(VER).map(([k, [t]]) => `<button type="button" data-ver="${k}" class="${f.ver === k ? 'activa' : ''}" aria-pressed="${f.ver === k}">${t}</button>`).join('')}</div>
        <label class="gn-orden"><span>Orden</span><select name="orden">${orden.map(([k, [t]]) => `<option value="${k}" ${f.orden === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>`;
    }
    function panelDetalle() {
      const tarjetas = [['', 'Todas', T], ...CLASES.map(([k, t], n) => [k, t, T.clases[n]])];
      return `<div class="gn-det"><div class="gn-det-lista"><div class="gn-clases" role="group" aria-label="Clase">${tarjetas.map(([k, t, c]) => `<button type="button" data-clase="${k}" class="${f.clase === k ? 'activa' : ''}" aria-pressed="${f.clase === k}"><small>${t}</small><b class="${signo(c.antes)}">${Qm(c.antes)}</b><span>${c.neto ? `${razon(c.antes, c.neto)} de margen` : 'Sin ventas'}</span></button>`).join('')}</div><div class="gn-lista"></div><div class="gn-pag"></div></div><aside class="gn-ficha rp-seccion" aria-live="polite"></aside></div>`;
    }
    // Renglones de la lista: una línea de factura o un grupo (factura, cliente o producto).
    function renglones() {
      const ys = f.clase ? xs.filter((x) => x.clase === f.clase) : xs;
      const r = f.ver === 'LINEA' ? ys.map((x) => ({ k: String(x.id), t: x.descripcion || 'Sin descripción', neto: x.neto, bruta: x.bruta, antes: x.antes, xs: [x] })) : grupos(f.ver, ys).map((a) => ({ ...a, k: String(a.k) }));
      const o = ORDEN[f.orden][1]; return o ? r.sort(o) : r;
    }
    let lista = [], porPagina = 10;
    const margenBarra = (a, n) => { const p = n ? (a / n) * 100 : 0; return `<span class="gn-margen"><em>${n ? pct(p, 1) : '—'}</em><i class="${p < 0 ? 'gn-rojo' : ''}" style="--p:${Math.min(100, Math.abs(p)).toFixed(1)}%"></i></span>`; };
    function pintarLista() {
      const caja = ctx.pDet.querySelector('.gn-lista'); if (!caja) return;
      const linea = f.ver === 'LINEA', fac = f.ver === 'FACTURA', cg = linea ? 'gn-lin' : fac ? 'gn-facs' : '', paginas = Math.max(1, Math.ceil(lista.length / porPagina)); f.pag = Math.min(Math.max(0, f.pag), paginas - 1);
      const ver = lista.slice(f.pag * porPagina, (f.pag + 1) * porPagina); if (!ver.some((r) => r.k === f.sel)) f.sel = ver[0]?.k ?? null;
      const cel = (t, v, cls = '') => `<span class="gn-c ${cls}" data-t="${t}">${v}</span>`;
      caja.innerHTML = `<div class="gn-r gn-cab ${cg}">${fac ? '<span>FEL</span>' : ''}<span>${linea ? 'Descripción' : VER[f.ver][0]}</span>${linea ? '<span>Clase</span><span class="gn-ocu">Cliente</span>' : '<span class="n">Líneas</span>'}<span class="n">Sin IVA</span><span class="n">Costo y comisión</span><span class="n">Margen</span><span class="n">Antes de ISR</span></div>${ver.map((r) => { const x = r.xs[0];
        return `<button type="button" class="gn-r ${cg} ${r.k === f.sel ? 'activa' : ''}" data-ren="${esc(r.k)}" aria-pressed="${r.k === f.sel}">${fac ? `<span class="gn-fel">${fel(x) || '—'}</span>` : ''}<span class="gn-tx sin-ajuste" title="${esc(r.t)}">${esc(r.t)}</span>${linea ? `<span><u class="gn-chip" style="--f:var(--${TONO[x.clase]}-f);--t:var(--${TONO[x.clase]}-t)">${NOMBRE[x.clase]}</u></span><span class="gn-tx gn-ocu sin-ajuste" title="${esc(x.cliente || '')}">${esc(x.cliente || '')}</span>` : cel('Líneas', r.xs.length, 'n')}${cel('Sin IVA', fmt.monto(r.neto), 'n')}${cel('Costo y comisión', fmt.monto(r2(r.neto - r.bruta)), 'n')}${margenBarra(r.antes, r.neto)}${cel('Antes de ISR', fmt.monto(r2(r.antes)), `n gn-fin${signo(r2(r.antes))}`)}</button>`; }).join('')}${ver.length ? '' : '<p class="vacio">No hay ventas de esta clase con los filtros elegidos.</p>'}`;
      const b = (p, ic, t, no) => `<button type="button" class="boton secundario-sm" data-pag="${p}" aria-label="${t}" title="${t}" ${no ? 'disabled' : ''}><i class="ti ${ic}" aria-hidden="true"></i></button>`;
      ctx.pDet.querySelector('.gn-pag').innerHTML = `<span>${lista.length ? `${(f.pag * porPagina + 1).toLocaleString('es-GT')} a ${Math.min(lista.length, (f.pag + 1) * porPagina).toLocaleString('es-GT')} de ${lista.length.toLocaleString('es-GT')}` : ''}</span><b>Total antes de ISR: ${Qm(f.clase ? T.clases[CLASES.findIndex(([k]) => k === f.clase)].antes : T.antes)}</b><span class="gn-pag-b">${b(0, 'ti-chevrons-left', 'Primera página', !f.pag)}${b(f.pag - 1, 'ti-chevron-left', 'Página anterior', !f.pag)}<em>${(f.pag + 1).toLocaleString('es-GT')} / ${paginas.toLocaleString('es-GT')}</em>${b(f.pag + 1, 'ti-chevron-right', 'Página siguiente', f.pag >= paginas - 1)}${b(paginas - 1, 'ti-chevrons-right', 'Última página', f.pag >= paginas - 1)}</span>`;
      pintarFicha();
    }
    function pintarFicha() {
      const caja = ctx.pDet.querySelector('.gn-ficha'), r = lista.find((x) => x.k === f.sel); if (!caja) return;
      if (!r) { caja.innerHTML = ''; return; }
      const linea = f.ver === 'LINEA', x = r.xs[0], S = (k) => r2(r.xs.reduce((t, y) => t + (Number(y[k]) || 0), 0)), sin = r.xs.filter((y) => y.sinCosto).length;
      const pasos = [['Venta sin IVA', S('neto'), 1], ['Costo de lo vendido', -S('costo')], ['Bonificación de ventas', -S('bono')], ['Comisión del técnico', -S('comision')], ['Combustible y viáticos', -S('viaje')], ['Ganancia bruta', S('bruta'), 1], ['Administración', -S('adm')], ['Gastos de ventas', -S('gv')], ['Banco e intereses', -S('ban')], ['Gasto fijo técnico', -S('tec')], ['Antes de ISR', r2(r.antes), 1]].filter(([, v, t]) => t || v);
      const dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '');
      caja.innerHTML = `<h3>${esc(r.t)}</h3>
        <dl>${linea ? `${dato('FEL', fel(x))}${dato('Factura', `${x.doc} · ${dia(x.fecha)}`)}${dato('Cliente', x.cliente)}` : `${f.ver === 'FACTURA' ? `${dato('FEL', fel(x))}${dato('Fecha', dia(x.fecha))}` : ''}${dato('Líneas', String(r.xs.length))}`}</dl>
        <div class="gn-cifra"><div><small>Antes de ISR</small><b class="${signo(r2(r.antes))}">${Qm(r2(r.antes))}</b></div>${margenBarra(r.antes, r.neto)}</div>
        <div class="gn-pasitos">${pasos.map(([t, v, tot]) => `<div class="${tot ? 'gn-tot' : ''}"><span>${t}</span><span class="n${tot ? signo(v) : ''}">${fmt.monto(v || 0)}</span></div>`).join('')}</div>
        ${sin ? `<p class="gn-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${linea ? 'Sin costo registrado: la ganancia sale más alta de lo real.' : `${sin} línea(s) sin costo registrado.`}</p>` : ''}
        <button type="button" class="boton secundario-sm gn-abrir"${linea && x.porCargar ? ' hidden' : ''}${D.attr(linea ? dVenta(x) : dLineas(r.t, r.xs, 'antes', 'Antes de ISR'))}><i class="ti ti-external-link" aria-hidden="true"></i> ${linea ? 'Ver la factura' : 'Ver sus líneas'}</button>${(linea || f.ver === 'FACTURA') && !f.facId ? `<button type="button" class="boton secundario-sm gn-calc-f" data-calcular="${esc(fel(x) || x.doc)}"><i class="ti ti-calculator" aria-hidden="true"></i> Calcular esta factura</button>` : ''}`;
      // Una descripción muy larga reduce su letra hasta que toda la ficha quepa.
      const h = caja.querySelector('h3'), sobra = () => !natural() && caja.scrollHeight > caja.clientHeight + 1;
      caja.classList.remove('gn-junta'); if (sobra()) caja.classList.add('gn-junta');
      for (let px = 13; px >= 10 && sobra(); px -= 0.5) h.style.fontSize = `${px}px`;
    }
    function panelFactura() {
      const x = abierta(), TOP = 12, ver = xs.length > TOP + 1 ? xs.slice(0, TOP) : xs, c = (y) => r2(y.costo + y.bono + y.comision + y.viaje), m = (v, k = '') => `<span class="n ${k}">${fmt.monto(v)}</span>`;
      return `<div class="gn-fcab"><div><h3>Ganancia de la factura ${esc(f.factura)}</h3><p class="gn-nota">${esc([x.cliente, dia(x.fecha), x.doc === String(x.numero) ? "" : x.doc].filter(Boolean).join(' · '))}</p></div>
          <span>${x.porCargar ? '' : `<button type="button" class="boton secundario-sm"${D.attr(dVenta(x))}><i class="ti ti-external-link" aria-hidden="true"></i> Ver la factura</button>`}<button type="button" class="boton secundario-sm" data-accion="todas"><i class="ti ti-arrow-left" aria-hidden="true"></i> Ver todas las facturas</button></span></div>
        <div class="gn-fdos">${tabla(hGanancia(), 'gn-pasos', false)}
          <section class="gn-flin"><h3>Detalle por línea</h3><div class="gn-caja${xs.length <= 6 ? " gn-amplia" : ""}"><div class="gn-r gn-cab gn-fl"><span>Línea</span><span>Clase</span><span class="n">Con IVA</span><span class="n">IVA</span><span class="n">Sin IVA</span><span class="n">Costo o comisión</span></div>${ver.map((y) => `<div class="gn-r gn-fl${y.sinCosto ? ' gn-alerta' : ''}"><span class="gn-tx sin-ajuste" title="${esc(y.descripcion || '')}">${esc(y.descripcion || 'Sin descripción')}</span><span><u class="gn-chip" style="--f:var(--${TONO[y.clase]}-f);--t:var(--${TONO[y.clase]}-t)">${NOMBRE[y.clase]}</u></span>${m(y.total)}${m(y.iva)}${m(y.neto)}${y.sinCosto && !y.costo ? '<span class="n">Sin costo</span>' : m(c(y))}</div>`).join('')}<div class="gn-r gn-fl gn-ftot"><span>Total (${xs.length})</span><span></span>${m(T.total)}${m(T.iva)}${m(T.neto)}${m(r2(T.neto - T.bruta))}</div></div>
          ${ver.length < xs.length ? `<button type="button" class="boton secundario-sm gn-abrir" data-accion="ver-lineas"><i class="ti ti-list-details" aria-hidden="true"></i> Ver las ${xs.length} líneas</button>` : ''}</section></div>`;
    }
    function panelEscenarios() {
      if (!xs.some((x) => x.clase === 'SERVICIO')) return '<p class="vacio">Esta selección no tiene servicios: el gasto técnico no la cambia.</p>';
      const parte = Number(P.parte_tecnica), sinTec = r2(T.antes + T.tec), tec100 = parte ? T.tec / (parte / 100) : suma(xs.filter((x) => x.clase === 'SERVICIO'), 'neto') * Q.tec100;
      const base3 = [[0, 'Nada es de servicios', 'El técnico solo cuesta su comisión.'], [50, 'La mitad es de servicios', 'La otra mitad es de instalaciones y garantías.'], [100, 'Todo es de servicios', 'Todo el gasto fijo del área se carga a servicios.']];
      const es = [...base3, ...(base3.some(([p]) => p === parte) ? [] : [[parte, 'Lo que usa la empresa', 'Sale de Datos y tasas.']])].sort((a, b) => a[0] - b[0]).map(([p, t, q]) => { const tec = p === parte ? T.tec : r2(tec100 * p / 100), a = r2(sinTec - tec), isr = p === parte ? T.isr : a > 0 ? r2(a * P.isr / 100) : 0; return { p, t, q, tec, a, isr, neta: r2(a - isr) }; });
      const uso = es.find((e) => e.p === parte), tope = Math.max(...es.map((e) => Math.abs(e.neta)), 1);
      return `<div class="gn-esc-t"><h3>¿Cuánto cambia según el gasto técnico?</h3><p class="gn-nota">Compara la ganancia según qué parte del gasto fijo del área técnica se carga a los servicios.</p></div>
        <div class="gn-escs" style="--n:${es.length}">${es.map((e) => { const d = r2(e.neta - uso.neta); return `<article class="gn-esc-c ${e === uso ? 'activa' : ''}"><header><span class="gn-pc">${pct(e.p)}</span><div><b>${e.t}</b><small>${e.q}</small></div></header>
          <div class="gn-cifra"><div><small>Ganancia neta</small><b class="${signo(e.neta)}">${Qm(e.neta)}</b></div><span class="gn-margen"><em>${razon(e.neta, T.neto)}</em><i class="${e.neta < 0 ? 'gn-rojo' : ''}" style="--p:${(Math.abs(e.neta) / tope * 100).toFixed(1)}%"></i></span></div>
          <div class="gn-pasitos">${[['Antes del gasto fijo técnico', sinTec, 1], ['Gasto fijo técnico', -e.tec], ['Antes de ISR', e.a, 1], ['ISR', -e.isr], ['Ganancia neta', e.neta, 1]].map(([t, v, tot]) => `<div class="${tot ? 'gn-tot' : ''}"><span>${t}</span><span class="n${tot ? signo(v) : ''}">${fmt.monto(v || 0)}</span></div>`).join('')}</div>
          <footer>${e === uso ? '<i class="ti ti-circle-check" aria-hidden="true"></i> En uso' : `${d < 0 ? '' : '+'}${fmt.monto(d)} contra el que está en uso`}</footer></article>`; }).join('')}</div>`;
    }
    // Cuántos renglones caben sin desplazarse: se mide el espacio y lo demás queda en otras páginas.
    const RENGLON = 27, natural = () => window.matchMedia('(max-width: 1100px)').matches;
    const medidor = new ResizeObserver(() => acomodarListas());
    function acomodarListas() {
      const c = ctx.pDet.querySelector('.gn-lista');
      if (c) { const n = natural() ? 10 : Math.max(3, Math.floor((c.clientHeight - 27) / RENGLON)); if (n !== porPagina || !c.childElementCount) { const primero = f.pag * porPagina; porPagina = n; f.pag = Math.floor(primero / n); pintarLista(); } }
      const t = ctx.pDet.querySelector('.gn-ot-t');
      if (t) { const n = natural() ? 10 : Math.max(3, Math.floor((t.clientHeight - 92) / RENGLON)); if (n !== porOT) { porOT = n; pintarOT(); } }
    }
    function prepararListas() {
      medidor.disconnect(); const c = ctx.pDet.querySelector('.gn-lista'), t = ctx.pDet.querySelector('.gn-ot-t');
      if (c) { lista = renglones(); medidor.observe(c); acomodarListas(); if (!c.childElementCount) pintarLista(); }
      if (t) { medidor.observe(t); porOT = 0; acomodarListas(); }
    }
    let porOT = 0;
    function pintarOT() {
      const caja = ctx.pDet.querySelector('.gn-ot-t'), h = hOT(), tot = h.filas.filter((r) => r.tipo === 'total'), ys = h.filas.filter((r) => r.tipo !== 'total'), n = Math.max(1, Math.ceil(ys.length / porOT)); f.pagOT = Math.min(Math.max(0, f.pagOT), n - 1);
      caja.innerHTML = `${tabla({ ...h, filas: [...ys.slice(f.pagOT * porOT, (f.pagOT + 1) * porOT), ...tot] }, '', false)}${n > 1 ? `<div class="gn-pag"><span>${f.pagOT * porOT + 1} a ${Math.min(ys.length, (f.pagOT + 1) * porOT)} de ${ys.length}</span><span class="gn-pag-b"><button type="button" class="boton secundario-sm" data-pagot="${f.pagOT - 1}" aria-label="Página anterior" ${f.pagOT ? '' : 'disabled'}><i class="ti ti-chevron-left" aria-hidden="true"></i></button><em>${f.pagOT + 1} / ${n}</em><button type="button" class="boton secundario-sm" data-pagot="${f.pagOT + 1}" aria-label="Página siguiente" ${f.pagOT < n - 1 ? '' : 'disabled'}><i class="ti ti-chevron-right" aria-hidden="true"></i></button></span></div>` : ''}`;
    }
    function graficas() {
      const G = window.GRAFICAS, top = (v) => grupos(v).sort((a, b) => b.antes - a.antes).filter((a) => a.antes > 0).slice(0, 10).map((a) => ({ etiqueta: a.t, valor: a.antes, texto: `${Qm(a.antes)} · ${razon(a.antes, a.neto)}` }));
      const uso = [['Costo de lo vendido', T.costo], ['Bonificación de ventas', T.bono], ['Comisión del técnico', T.comision], ['Combustible y viáticos', T.viaje], ['Administración', T.adm], ['Gastos de ventas', T.gv], ['Banco e intereses', T.ban], ['Gasto fijo técnico', T.tec], ['ISR', T.isr], ['Ganancia neta', T.neta]].filter(([, v]) => v > 0).map(([etiqueta, valor]) => ({ etiqueta, valor, texto: `${Qm(valor)} · ${razon(valor, T.neto)}` }));
      return [G.barras('En qué se va la venta sin IVA', uso, undefined, 0, true), G.barras('Clientes que más ganancia dejan (antes de ISR)', top('CLIENTE'), G.COLORES.VERDE, 0, true), G.barras('Productos y servicios que más ganancia dejan (antes de ISR)', top('PRODUCTO'), G.COLORES.VERDE, 0, true)];
    }
    function pintar() {
      const nPend = xs.length ? hPendientes().filas.filter((x) => x.alerta).length : 0, cls = T.neta < 0 ? 'ec-alerta' : 'ec-fin';
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico gn-form">
        <div class="ec-kpis">${kpi('Venta sin IVA', Qm(T.neto), '', xs.length ? dLineas('Venta sin IVA', xs, 'neto') : null)}${kpi('Costo y comisiones', Qm(r2(T.neto - T.bruta)))}${kpi('Ganancia bruta', `${Qm(T.bruta)} · ${razon(T.bruta, T.neto)}`)}${kpi('Gastos de la empresa', Qm(r2(T.bruta - T.antes)))}${kpi('Ganancia neta', Qm(T.neta), cls)}${kpi('Margen neto', razon(T.neta, T.neto), cls)}</div>
        ${pestanas(TABS.map((t) => (t.id === 'pendientes' && nPend ? { ...t, texto: `Pendientes (${nPend})` } : t)), f.tab)}
        <div class="gn-vista" data-tab="${f.tab}">${vista()}</div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); prepararListas();
    }

    // ---------- Datos y tasas ----------
    const propio = () => ({ organizacion_id: ctx.localidad(ctx.sel.loc).organizacion_id, localidad_id: ctx.sel.loc });
    const administra = () => window.FIN.puedeEditarCatalogos() && edita();
    async function guardar(q, aviso) {
      const { data, error } = await q;
      if (error || !data?.length) { window.FIN.aviso(error ? window.UI.traducirError(error) : 'No se guardó: tu usuario no tiene permiso.'); return false; }
      window.FIN.aviso(aviso); return true;
    }
    async function guardarParametros(datos, aviso) {
      if (!(await guardar(sb.from('ganancia_parametros').upsert({ ...propio(), datos }, { onConflict: 'localidad_id' }).select('id'), aviso))) return;
      P = completar(datos); guardado = true; recalcular(); pintar();
    }
    function formDatos() {
      const dis = administra() ? '' : 'disabled', clase = (n, v) => `<select name="${n}" ${dis}>${CLASES.slice(0, 3).map(([k, t]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
      return `<form class="gn-datos"><fieldset class="rp-seccion"><legend>Tasas</legend>${TASAS.map(([k, t, , q]) => `<label class="campo gn-tasa" title="${esc(q)}"><span>${esc(t)}</span><input type="number" step="any" min="0" max="100" name="t_${k}" value="${esc(String(P[k]))}" required ${dis}></label>`).join('')}</fieldset>
        <fieldset class="rp-seccion"><legend>Clase de cada tipo de producto</legend>${tipos.map((t) => `<label class="campo gn-tasa"><span>${esc(`${t.codigo} · ${t.nombre}`)}</span>${clase(`p_${t.id}`, P.tipos[t.id] || P.sin_producto)}</label>`).join('')}<label class="campo gn-tasa"><span>Líneas sin producto ni cuenta clara</span>${clase('sin_producto', P.sin_producto)}</label>${dis ? '<p class="gn-nota">Solo un administrador puede cambiar estos datos.</p>' : '<button class="boton gn-guardar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar datos y tasas</button>'}</fieldset>
        <fieldset class="rp-seccion"><legend>Cuentas contables (código o su inicio, separados por coma)</legend><div class="gn-cuentas">${CUENTAS.map(([k, t]) => `<label class="campo"><span>${esc(t)}</span><input name="c_${k}" value="${esc(P.cuentas[k] || '')}" autocomplete="off" ${dis}></label>`).join('')}</div></fieldset>
        <div class="gn-calc">${tabla({ titulo: `Porcentajes calculados con la contabilidad de ${periodo(base()).toLowerCase()}`, columnas: COLS_DATOS, filas: filasCalculo() })}</div></form>`;
    }
    function guardarDatos(form) {
      const v = (n) => form.elements[n]?.value.trim() ?? '';
      return guardarParametros({ ...Object.fromEntries(TASAS.map(([k]) => [k, Number(v(`t_${k}`)) || 0])), sin_producto: v('sin_producto'), tipos: { ...P.tipos, ...Object.fromEntries(tipos.map((t) => [t.id, v(`p_${t.id}`)])) }, cuentas: Object.fromEntries(CUENTAS.map(([k]) => [k, prefijos(v(`c_${k}`)).join(', ')])), ...(P.facturas ? { facturas: P.facturas } : {}) }, 'Datos y tasas guardados');
    }

    // ---------- Registro de OT ----------
    function formOT() {
      const R = resumenOT(), o = ots.find((x) => x.id === otSel) || { ot_viaje: 1, viaticos: 0, fecha: f.mes === hoy.slice(0, 7) ? hoy : `${f.mes}-01` }, dis = edita() ? '' : 'disabled';
      const i = (n, t, tipo, extra = '', todo = '') => `<label class="campo ${todo}"><span>${t}</span><input name="${n}" type="${tipo}" value="${esc(tipo === 'time' ? String(o[n] || '').slice(0, 5) : String(o[n] ?? ''))}" ${extra} ${dis}></label>`;
      return `<div class="gn-ot"><div class="gn-ot-lado"><form class="gn-mes rp-seccion"><label class="campo"><span>Mes</span><input type="month" name="mes" value="${f.mes}" required></label><label class="campo"><span>Gasolina sin IVA (Q)</span><input type="number" step="0.01" min="0" name="gasolina" value="${R.gasolina ?? ''}" required ${dis}></label>${dis ? '' : '<button class="boton secundario-sm">Guardar gasolina del mes</button>'}</form>
        <form class="gn-nueva rp-seccion"><h3>${o.id ? `Modificar la OT ${esc(o.ot)}` : 'Agregar una OT'}</h3>${i('ot', 'OT', 'text', 'required maxlength="30"')}${i('fecha', 'Fecha', 'date', 'required')}${i('cliente', 'Cliente', 'text', 'list="gn-cli" maxlength="200"', 'gn-todo')}
          <label class="campo gn-todo"><span>Tipo de visita</span><select name="tipo_visita" ${dis}>${VISITAS.map((v) => `<option ${o.tipo_visita === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          ${i('km_salida', 'Km al salir', 'number', 'step="0.1" min="0"')}${i('km_regreso', 'Km al regresar', 'number', 'step="0.1" min="0"')}${i('hora_salida', 'Hora de salida', 'time')}${i('hora_regreso', 'Hora de regreso', 'time')}${i('viaticos', 'Viáticos del viaje (Q)', 'number', 'step="0.01" min="0" required')}${i('ot_viaje', 'OT en el mismo viaje', 'number', 'step="1" min="1" max="50" required')}
          ${dis ? '' : `<div class="gn-botones gn-todo"><button class="boton">${o.id ? 'Guardar cambios' : 'Agregar OT'}</button>${o.id ? '<button type="button" class="boton secundario-sm" data-accion="ot-nueva">Cancelar</button><button type="button" class="boton secundario-sm" data-accion="ot-quitar">Quitar</button>' : ''}</div>`}</form></div>
        <div class="gn-ot-lista"><div class="ec-kpis">${kpi('Km del mes', fmt.monto(R.km))}${kpi('Costo por km', R.porKm == null ? 'Pendiente' : Qm(R.porKm))}${kpi('Promedio por servicio cobrado', R.promedio == null ? 'Pendiente' : Qm(R.promedio))}${kpi('Tiempo en servicios cobrados', R.parte == null ? 'Pendiente' : pct(R.parte))}</div>
        ${R.parte != null && administra() ? `<button type="button" class="boton secundario-sm gn-usar" data-accion="usar-parte">Usar ${pct(R.parte)} como parte del gasto técnico</button>` : ''}<div class="gn-ot-t"></div></div></div>`;
    }
    async function recargarOT() { ots = await leerOT(ctx.sel.loc); mesesOT = await leerMeses(ctx.sel.loc); recalcular(); pintar(); }
    async function guardarOT(form) {
      const v = (n) => form.elements[n].value.trim(), num = (n) => (v(n) === '' ? null : Number(v(n)));
      const d = { ot: v('ot'), fecha: v('fecha'), cliente: v('cliente').replace(/ — \d+$/, '') || null, tipo_visita: v('tipo_visita'), km_salida: num('km_salida'), km_regreso: num('km_regreso'), hora_salida: v('hora_salida') || null, hora_regreso: v('hora_regreso') || null, viaticos: num('viaticos') || 0, ot_viaje: num('ot_viaje') || 1 };
      if (d.km_salida != null && d.km_regreso != null && d.km_regreso < d.km_salida) return window.FIN.aviso('Los kilómetros al regresar no pueden ser menos que al salir');
      const q = otSel ? sb.from('ganancia_ot').update(d).eq('id', otSel).select('id') : sb.from('ganancia_ot').insert({ ...propio(), ...d }).select('id');
      if (await guardar(q, otSel ? 'OT modificada' : 'OT agregada')) { otSel = null; f.mes = d.fecha.slice(0, 7); await recargarOT(); }
    }

    // ---------- PDF y Excel: todas las hojas ----------
    const hojas = () => [hGanancia(), hEscenarios(), hDetalle('LINEA', true), ...(new Set(xs.map((x) => x.cliente_id || x.cliente)).size > 1 ? [hDetalle('CLIENTE')] : []), hDetalle('PRODUCTO'), hImpuestos(), hEmpresa(), hReglas(), hDatos(), hOT(), hPendientes()];
    function exportar(formato) {
      if (!T || !xs.length) return window.FIN.aviso('No hay información con esos parámetros');
      const hs = hojas(), corto = (t) => t.split(' — ')[0].slice(0, 30);
      if (formato === 'EXCEL') {
        const [p, ...r] = hs.map((h) => { const u = h.columnas.length - 1, envolver = h.columnas[u].tipo === 'texto' && h.columnas[u].ancho > 50 ? { envolver: h.hoja === 'Reglas del sistema' ? 2 : u } : {};
          return { ...h, filas: [...h.filas.map((x) => (x.tipo === 'grupo' ? x : { ...x, ...envolver })), ...(h.notas || []).map((t) => ({ valores: [t, ...Array(u).fill('')], tipo: 'nota', combinar: true }))] }; });
        return window.REPORTE_XLSX.generar({ ...p, orgId: ctx.sel.org, locId: ctx.sel.loc, archivo: `Ganancia_neta_${f.factura ? `factura_${f.factura}` : f.cliente ? corto(f.cliente) : f.producto ? corto(f.producto) : `${f.desde}_${f.fecha}`}`, hojas: r });
      }
      const td = (v, c) => `<td class="${c.tipo === 'texto' ? '' : 'n'}">${v === '' || v == null ? '' : typeof v === 'number' ? (c.tipo === 'monto' ? fmt.monto(v) : v.toLocaleString('es-GT', { maximumFractionDigits: 2 })) : esc(String(v))}</td>`;
      const html = hs.map((h, i) => `<section class="${i > 1 ? 'hj' : ''}${h.columnas.length > 12 ? ' an' : ''}"><h1>${esc(h.titulo)}</h1><h2>${esc(h.parametros.join(' · '))}</h2><table class="cx"><thead><tr>${h.columnas.map((c) => `<th class="${c.tipo === 'texto' ? '' : 'n'}">${esc(c.titulo)}</th>`).join('')}</tr></thead><tbody>${h.filas.map((r) => (r.tipo === 'grupo' ? `<tr class="g"><td colspan="${h.columnas.length}">${esc(r.valores[0])}</td></tr>` : `<tr class="${r.tipo === 'subtotal' ? 's' : r.tipo === 'total' ? 't' : ''}">${h.columnas.map((c, j) => td(r.valores[j], c)).join('')}</tr>`)).join('')}</tbody></table>${(h.notas || []).map((t) => `<p class="nt">${esc(t)}</p>`).join('')}</section>`).join('');
      window.BANCOS.imprimir('Cálculo de la ganancia neta', `<style>table.cx td,table.cx th{font-size:10px;padding:3px 5px}.an table.cx td,.an table.cx th{font-size:7.5px;padding:2px 3px}td.n{white-space:nowrap}tr.g td{background:#dfe7f2;color:#1f3a5f;font-weight:bold}tr.s td{font-weight:bold;background:#f1f4f9}tr.t td{font-weight:bold;background:#eaf0f7;border-top:2px solid #1f3a5f}.nt{font-style:italic;font-size:10px;color:#555;margin:4px 0}.hj{break-before:page}tr{break-inside:avoid}</style>${html}`, { orgId: ctx.sel.org, locId: ctx.sel.loc, horizontal: true });
    }

    // ---------- Eventos ----------
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e); if (cambio === 'org' || cambio === 'loc') return cargarLocalidad();
      const n = e.target.name, v = e.target.value;
      if (e.target.closest('.bk-filtros')) {
        if (n === 'desde' || n === 'fecha') { f[n] = v || f[n]; f.antes = null; f.aviso = ''; if (f.desde > f.fecha) f.desde = `${f.fecha.slice(0, 4)}-01-01`; f.mes = f.fecha.slice(0, 7); return consultar(); }
        if (n === 'base') { f.base = v; return consultar(); }
        if (n === 'factura') return T ? buscarFactura(v) : null;
        if (['cliente', 'producto'].includes(n)) { f[n] = v.trim(); if (f.facId || f.aviso) { f.factura = f.aviso = ''; f.facId = null; } f.pag = 0; f.sel = null; if (T) { filtrar(); pintarFiltros(); pintar(); } }
        return;
      }
      if (n === 'orden') { f.orden = v; f.pag = 0; f.sel = null; lista = renglones(); return pintarLista(); }
      if (n === 'mes' && v) { f.mes = v; f.pagOT = 0; otSel = null; return pintar(); }
    });
    cont.addEventListener('click', async (e) => {
      const p = e.target.closest('[data-pestana]')?.dataset.pestana; if (p) { f.tab = p; return pintar(); }
      const b = e.target.closest('button');
      if (b?.dataset.graf) { f.graf = Number(b.dataset.graf); return pintar(); }
      if (b?.dataset.sub) { f.sub = b.dataset.sub; return pintar(); }
      if (b?.dataset.ver) { f.ver = b.dataset.ver; f.pag = 0; f.sel = null; f.orden = f.ver === 'FACTURA' ? 'FEL' : ['FECHA', 'FEL'].includes(f.orden) ? 'MAS' : f.orden; return pintar(); }
      if (b && 'clase' in b.dataset) { f.clase = b.dataset.clase; f.pag = 0; f.sel = null; return pintar(); }
      if (b?.dataset.pag) { f.pag = Number(b.dataset.pag); f.sel = null; return pintarLista(); }
      if (b?.dataset.pagot) { f.pagOT = Number(b.dataset.pagot); return pintarOT(); }
      if (b?.dataset.ren) {
        f.sel = b.dataset.ren; ctx.pDet.querySelectorAll('[data-ren]').forEach((x) => { const si = x === b; x.classList.toggle('activa', si); x.setAttribute('aria-pressed', si); });
        pintarFicha(); if (natural()) ctx.pDet.querySelector('.gn-ficha').scrollIntoView({ block: 'center' }); return;
      }
      if (b?.dataset.calcular) return buscarFactura(b.dataset.calcular);
      const o = e.target.closest('[data-ot]')?.dataset.ot; if (o) { otSel = Number(o); return pintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'pdf') return exportar('PDF'); if (a === 'excel') return exportar('EXCEL');
      if (a === 'todas') return buscarFactura('');
      if (a === 'ver-lineas') { f.sub = 'DETALLE'; f.ver = 'LINEA'; return pintar(); }
      if (a === 'ot-nueva') { otSel = null; return pintar(); }
      if (a === 'usar-parte') return guardarParametros({ ...P, parte_tecnica: resumenOT().parte }, 'Parte del gasto técnico actualizada');
      if (a === 'ot-quitar' && window.confirm('¿Quitar esta OT del registro?') && await guardar(sb.from('ganancia_ot').delete().eq('id', otSel).select('id'), 'OT quitada')) { otSel = null; await recargarOT(); }
    });
    cont.addEventListener('submit', async (e) => {
      e.preventDefault(); const b = e.target.querySelector('button:not([type=button])'); if (b) b.disabled = true;
      try {
        if (e.target.matches('.gn-datos')) await guardarDatos(e.target);
        if (e.target.matches('.gn-nueva')) await guardarOT(e.target);
        if (e.target.matches('.gn-mes')) { const [anio, mes] = f.mes.split('-').map(Number); if (await guardar(sb.from('ganancia_ot_mes').upsert({ ...propio(), anio, mes, gasolina: Number(e.target.elements.gasolina.value) }, { onConflict: 'localidad_id,anio,mes' }).select('id'), 'Gasolina guardada')) await recargarOT(); }
      } catch (x) { window.FIN.aviso(window.UI.traducirError(x)); } finally { if (b?.isConnected) b.disabled = false; }
    });
    iniciar();
  };
  window.GANANCIA_NETA = { completar, clasificar, porcentajes, costosOT, calcular, totales, nOT };
})();
