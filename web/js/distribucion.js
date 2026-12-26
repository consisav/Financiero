// Distribución y Rutas (script 454): utilidades comunes (window.DR), catálogos y diseño de rutas.
//   Catálogos: zonas (departamento, municipio y zonas), vehículos (cada uno con su bodega móvil), ruteros (pilotos,
//     ayudantes y vendedores ligados a su usuario) y puntos de entrega de los clientes con su georreferencia.
//   Diseño de rutas: paradas de la ruta en el mapa (OpenStreetMap), recorrido óptimo calculado (vecino más cercano
//     + mejora 2-opt sobre la distancia geográfica), distancia y tiempo estimados.
(function () {
  const { esc } = window.UI;
  const { fmt } = window.BANCOS;
  // Igual que la de bancos, pero la pantalla nunca queda en blanco: título y «Cargando…» desde el inicio, y el error a la vista si la carga falla.
  function montar(cont, op) {
    const ctx = window.BANCOS.montar(cont, op), cargarBase = ctx.cargarBase;
    ctx.pFil.innerHTML = `<div class="ta-titulo"><span class="tk-icono"><i class="ti ${op.icono}" aria-hidden="true"></i></span><div><small>${esc(op.grupo)}</small><h2>${esc(op.titulo)}</h2></div></div>`;
    ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
    ctx.cargarBase = async () => {
      try { return await cargarBase(); } catch (e) {
        ctx.pDet.innerHTML = `<section class="panel"><p class="vacio">No se pudo cargar la información: ${esc(err(e))}</p></section>`; return false;
      }
    };
    return ctx;
  }
  window.PANTALLAS = window.PANTALLAS || {};

  // ---------------- Utilidades comunes ----------------
  const num = (v) => Number(v) || 0;
  const r2 = (n) => Math.round(num(n) * 100) / 100;
  const cant = (n) => num(n).toLocaleString('es-GT', { maximumFractionDigits: 4 });
  const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b></div>`;
  const hoy = () => fmt.hoy();
  const horaGt = (v) => (v ? new Date(v).toLocaleString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : '');
  const err = (e) => window.UI.traducirError(e);
  const aviso = (t) => window.FIN.aviso(t);
  const empresaDe = (ctx) => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await hacer().range(i, i + 999);
      if (error) throw error;
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  const falta = (ctx, e, texto) => { ctx.pDet.innerHTML = `<section class="panel"><p class="vacio">${texto && ['42P01', 'PGRST205'].includes(e?.code) ? esc(texto) : /dr_[a-z_]+/.test(e?.message || '') ? 'Falta instalar el script 454 (Distribución y Rutas) en Supabase.' : esc(err(e))}</p></section>`; };

  // Distancia en km entre dos puntos (fórmula del semiverseno) y la estimada por calles (factor de rodeo).
  const RODEO = 1.35;
  function km(a, b) {
    const R = 6371, rad = (x) => (x * Math.PI) / 180;
    const dLa = rad(b.lat - a.lat), dLo = rad(b.lng - a.lng);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const kmCalle = (a, b) => km(a, b) * RODEO;
  const conGps = (p) => p && p.latitud != null && p.longitud != null;
  const pt = (p) => ({ lat: Number(p.latitud), lng: Number(p.longitud) });
  // Largo de un recorrido (origen → paradas → origen si regresa).
  function largo(origen, paradas, regresa) {
    let t = 0, prev = origen;
    for (const p of paradas) { if (prev) t += kmCalle(prev, p); prev = p; }
    if (regresa && origen && paradas.length) t += kmCalle(prev, origen);
    return t;
  }
  // Recorrido óptimo: vecino más cercano desde la bodega y mejora 2-opt (invierte tramos mientras acorte).
  function optimizar(origen, items, regresa = true) {
    const pend = items.slice(); const ruta = [];
    let actual = origen || (pend.length ? pend[0] : null);
    while (pend.length) {
      let mejor = 0, d = Infinity;
      pend.forEach((p, i) => { const x = km(actual, p); if (x < d) { d = x; mejor = i; } });
      actual = pend.splice(mejor, 1)[0]; ruta.push(actual);
    }
    let mejora = true, vueltas = 0;
    while (mejora && vueltas++ < 200) {
      mejora = false;
      for (let i = 0; i < ruta.length - 1; i++) {
        for (let k = i + 1; k < ruta.length; k++) {
          const nueva = ruta.slice(0, i).concat(ruta.slice(i, k + 1).reverse(), ruta.slice(k + 1));
          if (largo(origen, nueva, regresa) + 1e-9 < largo(origen, ruta, regresa)) { ruta.splice(0, ruta.length, ...nueva); mejora = true; }
        }
      }
    }
    return ruta;
  }
  // Tiempo estimado en minutos: velocidad promedio urbana + tiempo de servicio en cada parada.
  const VELOCIDAD = 25;
  const minutos = (kmTotal, paradas) => Math.round((kmTotal / VELOCIDAD) * 60 + paradas.reduce((t, p) => t + num(p.servicio_min ?? 10), 0));
  const horas = (m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;

  // Mapa: Leaflet y OpenStreetMap, cargados solo cuando una pantalla los necesita.
  let cargaLeaflet = null;
  function leaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!cargaLeaflet) {
      cargaLeaflet = new Promise((ok, mal) => {
        const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
        const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
        s.onload = () => ok(window.L); s.onerror = () => { cargaLeaflet = null; mal(new Error('No se pudo cargar el mapa (revisa la conexión a internet).')); };
        document.head.appendChild(s);
      });
    }
    return cargaLeaflet;
  }
  const GUATE = [14.6349, -90.5069];
  async function mapa(el, { centro = GUATE, zoom = 12 } = {}) {
    const L = await leaflet();
    if (el._mapa) { el._mapa.remove(); el._mapa = null; }
    const m = L.map(el, { zoomControl: true, attributionControl: true }).setView(centro, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
    el._mapa = m;
    setTimeout(() => m.invalidateSize(), 50);
    return m;
  }
  // Marcador numerado (círculo con el número de la parada) o de la bodega (cuadro).
  function marcador(L, latlng, texto, { color = '#2f6fd6', bodega = false, titulo = '' } = {}) {
    const html = `<div class="dr-pin${bodega ? ' dr-pin-bod' : ''}" style="--c:${color}">${esc(String(texto))}</div>`;
    return L.marker(latlng, { icon: L.divIcon({ html, className: 'dr-pin-caja', iconSize: [26, 26], iconAnchor: [13, 13] }), title: titulo });
  }
  // Ubicación del celular (o de la computadora) con su precisión.
  function ubicacion({ alta = true, espera = 20000 } = {}) {
    return new Promise((ok, mal) => {
      if (!navigator.geolocation) return mal(new Error('Este dispositivo no permite tomar la ubicación.'));
      navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy, velocidad: p.coords.speed }),
        (e) => mal(new Error(e.code === 1 ? 'Permite el acceso a la ubicación en el navegador para georreferenciar.' : 'No se pudo obtener la ubicación. Sal a un lugar abierto e intenta de nuevo.')),
        { enableHighAccuracy: alta, timeout: espera, maximumAge: 15000 });
    });
  }
  const DIAS = [['LUN', 'Lun'], ['MAR', 'Mar'], ['MIE', 'Mié'], ['JUE', 'Jue'], ['VIE', 'Vie'], ['SAB', 'Sáb'], ['DOM', 'Dom']].map(([k, t]) => [k, window.IDIOMA?.dia?.(k, t) ?? t]);
  const diaDe = (fecha) => ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'][new Date(`${fecha}T12:00:00`).getDay()];
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  function salida(formato, cfg, graficas = []) {
    const gs = graficas.filter(Boolean);
    if (!cfg.filas.length) return aviso('No hay información para imprimir');
    if (formato === 'PDF') return window.CUENTAS_XLSX.pdf({ ...cfg, graficas: gs.join('') });
    return Promise.all(gs.map((g) => window.GRAFICAS.png(g))).then((imagenes) => window.REPORTE_XLSX.generar({ ...cfg, imagenes })).catch((e) => aviso(e.message || 'No se pudo generar el Excel'));
  }
  const ESTADO_VIAJE = { PLANIFICADO: ['Planificado', ''], CARGANDO: ['Cargando', 'pendiente'], 'EN RUTA': ['En ruta', 'pendiente'], CERRADO: ['Cerrado', 'aprobada'], ANULADO: ['Anulado', 'anulada'] };
  const marcaViaje = (e) => `<span class="pc-marca ${ESTADO_VIAJE[e]?.[1] || ''}">${ESTADO_VIAJE[e]?.[0] || esc(e)}</span>`;
  // Catálogos de la empresa que usan varias pantallas.
  async function base(ctx) {
    const loc = ctx.sel.loc, sb = ctx.sb;
    const [z, v, r, b, d, m] = await Promise.all([
      sb.from('dr_zonas').select('*').eq('localidad_id', loc).order('codigo'),
      sb.from('dr_vehiculos').select('*').eq('localidad_id', loc).order('codigo'),
      sb.from('dr_ruteros').select('*').eq('localidad_id', loc).order('nombre'),
      sb.from('bodegas').select('id, codigo, nombre, estado, latitud, longitud').eq('localidad_id', loc).order('codigo'),
      sb.from('departamentos').select('id, pais_id, codigo, nombre').order('nombre'),
      leerTodo(() => sb.from('municipios').select('id, departamento_id, codigo, nombre').order('nombre'))
    ]);
    for (const x of [z, v, r]) if (x.error) throw x.error;
    if (b.error) { const b2 = await sb.from('bodegas').select('id, codigo, nombre, estado').eq('localidad_id', loc).order('codigo'); b.data = b2.data; }
    return { zonas: z.data || [], vehiculos: v.data || [], ruteros: r.data || [], bodegas: b.data || [], deptos: d.data || [], munis: m || [] };
  }
  // Clientes con «Aplica Ruta» desmarcado (script 628): no se ofrecen al armar rutas ni viajes. Sin el script, todos aplican.
  async function sinRuta(ctx) {
    try { return new Set((await leerTodo(() => ctx.sb.from('clientes').select('id').eq('localidad_id', ctx.sel.loc).eq('aplica_ruta', false).order('id'))).map((c) => c.id)); } catch (_) { return new Set(); }
  }
  // Filas (o tarjetas en columnas) de la misma altura: se muestran las que caben y el resto pasa a otra página. pag null: la página donde está la fila «ver».
  function paginarFilas(caja, pie, cual, pag, ver) {
    const fs = [...caja.children]; fs.forEach((f) => { f.hidden = false; }); pie.hidden = true;
    if (caja.scrollHeight <= caja.clientHeight + 1) return pag == null ? null : 0;
    pie.hidden = false; const col = fs.filter((f) => f.offsetTop === fs[0].offsetTop).length, alto = fs[col] ? fs[col].offsetTop - fs[0].offsetTop : fs[0].offsetHeight, c = col * Math.max(1, Math.floor((caja.clientHeight + alto - fs[0].offsetHeight) / alto)), n = Math.ceil(fs.length / c);
    if (pag == null) pag = Math.floor(Math.max(0, ver) / c); pag = Math.max(0, Math.min(pag, n - 1));
    fs.forEach((f, i) => { f.hidden = Math.floor(i / c) !== pag; });
    pie.innerHTML = `<span>${pag * c + 1}–${Math.min(fs.length, (pag + 1) * c)} de ${fs.length}</span>${[[-1, 'left', 'Página anterior', pag > 0], [1, 'right', 'Página siguiente', pag < n - 1]].map(([d, i, tx, ok]) => `<button type="button" class="icono-boton" data-pag="${cual}:${d}" ${ok ? '' : 'disabled'} aria-label="${tx}"><i class="ti ti-chevron-${i}" aria-hidden="true"></i></button>`).join('')}`;
    return pag;
  }
  // En teléfono y tableta la pantalla ocupa justo el alto libre; en computadora ya lo da el espacio de trabajo.
  function altoFijo(el) {
    el.style.height = '';
    if (!matchMedia('(max-width: 900px), (max-width: 1000px) and (max-height: 500px), (max-width: 1366px) and (hover: none)').matches) return;
    const r = el.getBoundingClientRect(), z = r.width / el.offsetWidth || 1, vis = el.closest('.vista');
    el.style.height = `${Math.max(440, Math.floor((innerHeight - r.top - scrollY - (vis?.scrollTop || 0)) / z - (parseFloat(getComputedStyle(vis || document.body).paddingBottom) || 0) - 14))}px`;
  }
  // ---------------- Detalle de los totales (window.DETALLE) ----------------
  // Ventana con los registros que integran un valor. cols: [[título, tipo, (x) => valor]]; tipo: texto, monto, suma (cantidad que se
  // totaliza), numero (sin total) o porcentaje (fracción). El total suma los valores sin redondear, igual que los reportes.
  const ventana = (titulo, cols, xs, { sub = '', nota = '', abre, total, vacio } = {}) => () => ({
    titulo, sub, nota, vacio, columnas: cols.map(([t, k = 'texto']) => window.DETALLE.col(t, k === 'suma' ? 'numero' : k)),
    filas: xs.map((x) => ({ valores: cols.map(([, k, v]) => { const n = v(x); return typeof n === 'number' && k !== 'porcentaje' ? r2(n) : n ?? ''; }), det: abre?.(x) })),
    total: xs.length ? total || cols.map(([, k, v], i) => (k === 'monto' || k === 'suma' ? r2(xs.reduce((t, x) => t + num(v(x)), 0)) : i ? '' : `Total (${xs.length})`)) : null
  });
  const legible = (e) => (e ? `${e[0]}${e.slice(1).toLowerCase()}` : '');
  const uno = async (q) => { const { data, error } = await q.maybeSingle(); if (error) throw error; if (!data) throw new Error('El registro ya no existe o tu usuario no puede verlo.'); return data; };
  const nomProducto = (x) => `${x.productos?.codigo_producto || x.productos?.codigo || ''} · ${x.productos?.nombre || ''}`;
  const det = {
    ventana, legible,
    // Un viaje: sus entregas, su carga y sus gastos.
    viaje: (id) => (id ? async () => {
      const sb = window.FIN.sb, v = await uno(sb.from('dr_viajes').select('*, dr_rutas(nombre), dr_vehiculos(placa)').eq('id', id));
      const [ps, cs, pi] = await Promise.all([leerTodo(() => sb.from('dr_viaje_paradas').select('*, dr_puntos(nombre)').eq('viaje_id', id).order('orden').order('id')),
        leerTodo(() => sb.from('dr_viaje_productos').select('*, productos(codigo, codigo_producto, nombre)').eq('viaje_id', id).order('id')),
        v.piloto_id ? sb.from('dr_ruteros').select('nombre').eq('id', v.piloto_id).maybeSingle() : { data: null }]);
      const gastos = [['Combustible', num(v.combustible_valor)], ['Viáticos', num(v.viaticos)]].filter(([, q]) => q);
      return { titulo: `Viaje No. ${v.numero}`, sub: [fmt.fechaDia(v.fecha), v.dr_rutas?.nombre, v.dr_vehiculos?.placa, pi.data?.nombre, legible(v.estado)].filter(Boolean).join(' · '), vacio: 'El viaje no tiene paradas ni carga.',
        secciones: [ventana('Entregas', [['Cliente', 'texto', (p) => p.dr_puntos?.nombre || 'Sin punto'], ['Documento', 'texto', (p) => p.documento], ['Resultado', 'texto', (p) => legible(p.estado)], ['Motivo', 'texto', (p) => p.motivo], ['Pago', 'texto', (p) => legible(p.forma_pago)], ['Por cobrar Q', 'monto', (p) => num(p.cobro_valor)]], ps, { abre: (p) => det.parada(p.id) })(),
          ventana('Productos cargados', [['Producto', 'texto', nomProducto], ['Pedido', 'suma', (x) => num(x.pedido)], ['Cargado', 'suma', (x) => num(x.cargado)], ['Entregado', 'suma', (x) => num(x.entregado)], ['Devuelto', 'suma', (x) => num(x.devuelto)], ['Valor cargado', 'monto', (x) => num(x.cargado) * num(x.costo_unitario)]], cs)(),
          ventana('Gastos del viaje', [['Gasto', 'texto', (x) => x[0]], ['Valor Q', 'monto', (x) => x[1]]], gastos)()] };
    } : null),
    // Una parada: los productos pedidos y entregados, y su factura.
    parada: (id) => (id ? async () => {
      const sb = window.FIN.sb, [p, ps] = await Promise.all([uno(sb.from('dr_viaje_paradas').select('*, dr_puntos(nombre)').eq('id', id)), leerTodo(() => sb.from('dr_parada_productos').select('*, productos(codigo, codigo_producto, nombre)').eq('parada_id', id).order('id'))]);
      return { titulo: p.dr_puntos?.nombre || 'Entrega', sub: [p.documento, legible(p.estado), p.motivo, p.llegada_en ? `Llegada ${horaGt(p.llegada_en)}` : '', num(p.cobro_valor) ? `Por cobrar Q ${fmt.monto(p.cobro_valor)}` : ''].filter(Boolean).join(' · '),
        secciones: [ventana('Productos', [['Producto', 'texto', nomProducto], ['Pedido', 'suma', (x) => num(x.cantidad)], ['Entregado', 'suma', (x) => num(x.entregada)], ['Precio', 'numero', (x) => num(x.precio)], ['Valor entregado', 'monto', (x) => num(x.entregada) * num(x.precio)]], ps)(),
          { titulo: 'Origen', columnas: [window.DETALLE.col('Viaje y factura')], filas: [{ valores: ['Ver el viaje'], det: det.viaje(p.viaje_id) }, ...(p.factura_id ? [{ valores: ['Ver la factura'], det: window.DETALLE.doc.venta(p.factura_id) }] : [])] }] };
    } : null),
    // El efectivo que debía entregar el rutero, parada por parada; si una parada cambió después del cierre, la diferencia va en su propia línea.
    efectivo: (v, ps, esperado) => () => {
      const c = det.paradas(`Efectivo esperado · Viaje No. ${v.numero}`, ps.filter((p) => p.forma_pago === 'EFECTIVO' && ['ENTREGADA', 'PARCIAL'].includes(p.estado)), [v], [['Cobrado Q', 'monto', (p) => num(p.cobro_valor)]], v.estado === 'CERRADO' ? { nota: `Recibido Q ${fmt.monto(v.efectivo_recibido)} · Diferencia Q ${fmt.monto(v.diferencia)}` } : {})();
      const falta = r2(num(esperado) - c.filas.reduce((t, x) => t + num(x.valores.at(-1)), 0));
      if (falta) c.filas.push({ valores: ['', '', 'Cambios después del cierre', '', '', '', falta] });
      if (c.filas.length) c.total = ['Total', '', '', '', '', '', r2(esperado)];
      return c;
    },
    // Listas de viajes y de paradas con las columnas que se agreguen. de: cómo llegar al viaje cuando la lista trae otra cosa.
    viajes: (titulo, xs, { B, rutas, de = (x) => x, abre, ...op }, extra = []) => ventana(titulo, [['Fecha', 'texto', (x) => fmt.fechaDia(de(x).fecha)], ['Viaje', 'texto', (x) => String(de(x).numero)], ...(rutas ? [['Ruta', 'texto', (x) => rutas.find((r) => r.id === de(x).ruta_id)?.nombre || 'Sin ruta']] : []),
      ['Vehículo', 'texto', (x) => B.vehiculos.find((y) => y.id === de(x).vehiculo_id)?.placa || ''], ['Piloto', 'texto', (x) => B.ruteros.find((y) => y.id === de(x).piloto_id)?.nombre || ''], ...extra, ['Estado', 'texto', (x) => legible(de(x).estado)]], xs, { abre: abre || ((x) => det.viaje(de(x).id)), ...op }),
    paradas: (titulo, ps, viajes, extra = [], op = {}) => { const vj = new Map(viajes.map((v) => [v.id, v])); return ventana(titulo, [['Fecha', 'texto', (p) => fmt.fechaDia(vj.get(p.viaje_id)?.fecha)], ['Viaje', 'texto', (p) => String(vj.get(p.viaje_id)?.numero ?? '')],
      ['Cliente', 'texto', (p) => p.dr_puntos?.nombre || 'Sin punto'], ['Documento', 'texto', (p) => p.documento], ['Resultado', 'texto', (p) => legible(p.estado)], ['Motivo', 'texto', (p) => p.motivo], ...extra], ps, { abre: (p) => det.parada(p.id), ...op }); }
  };
  window.DR = { det, paginarFilas, altoFijo, sinRuta, montar, num, r2, cant, kpi, hoy, horaGt, err, aviso, empresaDe, leerTodo, falta, km, kmCalle, conGps, pt, largo, optimizar, minutos, horas, leaflet, mapa, marcador, ubicacion, DIAS, diaDe, col, salida, marcaViaje, ESTADO_VIAJE, base, GUATE };

  // ---------------- Catálogo genérico: lista + ficha ----------------
  // op: { titulo, icono, tabla, ayuda, orden, campos: [{ k, t, tipo, req, max, opciones(B, x), ancho, def, ayuda }], columnas: [[titulo, fn(x, B)]],
  //       Sin bloques, se presenta en paletas: tarjeta(x, B) da [segunda línea, dato a la derecha]; grupos: [{ k, t, icono, color, de: [tipos] }] filtran con un clic y, con tablero: true, van uno por columna;
  //       todos: nombre del filtro que muestra todo; mapa: true pone el mapa (extraFicha) en su propia paleta con los campos de la sección que lleva mapa: true; apilado: true pone los registros arriba (maestro) y la ficha debajo (detalle).
  //       bloques: true pone la lista arriba a todo lo ancho y la ficha debajo: franja con los datos clave (resumen(x)) y los botones, y las secciones en 3 columnas (cols: 2 campos por fila, ancho: 2 columnas); con mapa, este va en la tercera columna.
  //       script: { n, campo } oculta los campos con n: true mientras falte ese script; tipo 'multi': varias casillas (columna de arreglo).
  //       buscar(x, B), nuevo(B), antes(datos, B) (valida/ajusta), extraFicha(x, B, ed), alPintar(ctx, x, B), acciones(x, B, ed) }
  function catalogo(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: `bk-movimientos bm-solo cx-rep ${op.bloques ? 'dr-bloq' : 'dr-plan dr-pal'}`, grupo: 'Distribución y Rutas · Catálogos' });
    const { sb } = ctx;
    const f = { buscar: '', estado: 'ACTIVOS', grupo: '' };
    let filas = [], B = null, actual = null, nuevo = false, sinScript = false, paso = 'lista', pags = {}, cambios = false;
    const ed = () => ctx.admin || (op.editaUsuario && window.FIN.perfil());
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros(`<label class="campo cx-prov"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Código, nombre…" autocomplete="off"></label>
        <label class="campo"><span>Mostrar</span><select name="estado">${['ACTIVOS', 'INACTIVOS', 'TODOS'].map((x) => `<option ${f.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${op.bloques ? '<div class="ec-kpis dr-bloq-k"></div>' : ''}`,
        `${ed() ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo</button>' : ''}${op.botones ? op.botones(ed()) : ''}
         <button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
      try {
        B = await base(ctx);
        filas = await leerTodo(() => sb.from(op.tabla).select(op.select || '*').eq('localidad_id', ctx.sel.loc).order(op.orden || 'codigo'));
        if (op.alCargar) await op.alCargar(ctx, filas);
        if (op.script) sinScript = !!(await sb.from(op.tabla).select(op.script.campo).limit(1)).error;
      } catch (e) { return falta(ctx, e, op.falta); }
      actual = filas.find((x) => x.id === id) || null;
      if (!actual && !nuevo) { const ls = visibles(); actual = (op.tablero && op.grupos.map((g) => ls.find((y) => g.de.includes(y.tipo))).find(Boolean)) || ls[0] || null; }
      // Sin registros: abre de una vez la ficha nueva con lo sugerido (p. ej. la ciudad de Guatemala).
      if (op.sugerirVacio && ed()) nuevo = !filas.length;
      pintar();
    }
    const activo = (x) => (op.campoEstado ? x[op.campoEstado] === 'ACTIVO' || x[op.campoEstado] === 'TALLER' : x.activo !== false);
    const visibles = () => { const q = f.buscar.trim().toLowerCase();
      return filas.filter((x) => (f.estado === 'TODOS' || (f.estado === 'ACTIVOS') === activo(x)) && (!q || (op.buscar ? op.buscar(x, B) : `${x.codigo} ${x.nombre}`).toLowerCase().includes(q))); };
    function control(c, x) {
      if (c.tipo === 'multi') {
        const van = (x?.[c.k] || []).map(String);
        return `<div class="dr-multi">${c.opciones(B, x).map(([val, tx]) => `<label><input type="checkbox" name="${c.k}" value="${esc(String(val))}" ${van.includes(String(val)) ? 'checked' : ''} ${ed() ? '' : 'disabled'}> ${esc(tx)}</label>`).join('') || `<small class="tk-tenue">${c.sin || ''}</small>`}</div>`;
      }
      const v = x?.[c.k] ?? c.def ?? '', dis = ed() && !(c.fijo && x?.id) ? '' : 'disabled', req = c.req ? 'required' : '';
      if (c.tipo === 'select') { const ops = c.opciones(B, x); return `<select name="${c.k}" ${dis} ${req}>${c.vacio !== false ? `<option value="">${esc(c.vacioTexto || '')}</option>` : ''}${ops.map(([val, tx]) => `<option value="${esc(String(val))}" ${String(v) === String(val) ? 'selected' : ''}>${esc(tx)}</option>`).join('')}</select>`; }
      if (c.tipo === 'check') return `<input type="checkbox" name="${c.k}" ${(x ? x[c.k] : c.def) ? 'checked' : ''} ${dis}>`;
      if (c.tipo === 'area') return `<textarea name="${c.k}" rows="2" maxlength="${c.max || 500}" ${dis}>${esc(v)}</textarea>`;
      const t = { numero: 'type="number" step="any"', fecha: 'type="date"', hora: 'type="time"', color: 'type="color"' }[c.tipo] || 'type="text"';
      const vv = c.tipo === 'hora' ? String(v).slice(0, 5) : v;
      return `<input name="${c.k}" ${t} value="${esc(String(vv))}" ${c.max ? `maxlength="${c.max}"` : ''} ${c.ph ? `placeholder="${esc(c.ph)}"` : ''} ${dis} ${req}>`;
    }
    const campo = (c, x) => (c.n && sinScript ? '' : c.tipo === 'multi' ? `<div class="campo ${c.ancho || ''}" role="group" aria-label="${c.t}"><span>${c.t}</span>${control(c, x)}</div>` : campoUno(c, x));
    const campoUno = (c, x) => `<label class="campo ${c.ancho || ''}${c.tipo === 'check' ? ' pc-check' : ''}"${c.ayuda && op.secciones ? ` title="${esc(c.ayuda)}"` : ''}>${c.tipo === 'check' ? `${control(c, x)} ${c.t}` : `<span>${c.t}${c.req ? ' *' : ''}</span>${control(c, x)}`}${c.ayuda && !op.secciones ? `<small class="tk-tenue">${c.ayuda}</small>` : ''}</label>`;
    // Catálogos en paletas: los registros en tarjetas (por grupo, si los hay), el mapa si lleva y la ficha; todo a la vista, sin desplazar. En el teléfono, por secciones.
    const enGrupo = (x) => { const g = op.grupos?.find((y) => y.k === f.grupo); return !g || g.de.includes(x.tipo); };
    function pintarPaletas() {
      const x = nuevo ? (op.nuevo ? op.nuevo(B, filas) : {}) : actual, puede = ed(); cambios = false;
      const secs = (op.secciones || []).filter((g) => !g.mapa), delMapa = (op.secciones || []).find((g) => g.mapa);
      const pasos = [['lista', 'Lista', 'ti-list'], ...(secs.length ? secs.map((g, i) => [`s${i}`, g.corto, g.icono]) : [['s0', 'Ficha', 'ti-edit']]), ...(op.mapa ? [['mapa', 'Mapa', 'ti-map-2']] : [])];
      if (!x) paso = 'lista';
      const grupo = (g, i, dentro) => `<section class="dct-sec" data-p="s${i}"><h4><i class="ti ${g.icono}" aria-hidden="true"></i> ${g.t}</h4><div class="dct-g4">${dentro}</div></section>`;
      ctx.pDet.innerHTML = `<div class="den dct${op.mapa ? ' dct-m' : ''}${op.apilado ? ' dct-v' : ''}" data-ver="${paso}">
        <nav class="den-pasos" style="--n:${pasos.length}" aria-label="Secciones del catálogo">${pasos.map(([k, t, ic]) => `<button type="button" data-paso="${k}" aria-current="${k === paso ? 'step' : 'false'}" ${x || k === 'lista' ? '' : 'disabled'}><i class="ti ${ic}" aria-hidden="true"></i><span>${t}</span></button>`).join('')}</nav>
        <section class="den-p dct-lista">${op.mapa ? '' : `<p class="dct-guia"><i class="ti ti-info-circle" aria-hidden="true"></i><span>${op.ayuda}</span></p>`}
          <div class="dct-chips" role="group" aria-label="Filtrar por tipo"></div><div class="dct-reg"></div></section>
        ${x ? `<form class="dr-ficha dct-ficha" novalidate>
          ${op.mapa ? `<section class="den-p dct-mapa" data-p="mapa"><h3 class="den-h"><i class="ti ti-map-2" aria-hidden="true"></i> Ubicación en el mapa <i class="ti ti-info-circle dct-i" role="img" tabindex="0" aria-label="${esc(op.ayuda)}" title="${esc(op.ayuda)}"></i></h3>
            <div class="dct-g4">${delMapa.campos.map((k) => campo(op.campos.find((c) => c.k === k), x)).join('')}</div><div class="dct-lienzo">${op.extraFicha(x, B, puede, nuevo)}</div></section>` : ''}
          <section class="den-p dct-datos"${op.apilado && x.color ? ` style="--c:${esc(x.color)}"` : ''}><header class="den-quien"><b><i class="ti ${op.icono}" aria-hidden="true"></i></b><span><strong>${nuevo ? `Nuevo · ${esc(op.singular)}` : esc(x.nombre)}</strong><small>${nuevo ? 'Llena los datos y guarda' : esc(x.codigo)}</small></span>${nuevo ? '' : `<span class="dr-chip${activo(x) ? '' : ' dr-chip-inactivo'}">${activo(x) ? 'ACTIVO' : 'INACTIVO'}</span>`}</header>
            ${secs.length ? secs.map((g, i) => grupo(g, i, g.campos.map((k) => campo(op.campos.find((c) => c.k === k), x)).join(''))).join('') : `<div class="dct-campos" data-p="s0">${op.campos.map((c) => campo(c, x)).join('')}</div>`}
            <p class="modal-error tk-error" role="alert"></p>
            ${puede ? `<div class="dct-acc">${nuevo ? '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>' : '<button type="button" class="boton secundario-sm" data-accion="quitar"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar</button>'}<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button></div>` : ''}</section></form>`
        : `<section class="den-p den-nada"><p class="ck-elige"><i class="ti ${op.icono}" aria-hidden="true"></i> Elige un registro de la lista${puede ? ' o crea uno nuevo' : ''}.</p></section>`}
      </div>`;
      pintarLista();
      if (op.alPintar && x) op.alPintar(ctx, x, B, puede, nuevo);
      if (op.cascada) op.cascada(ctx.pDet.querySelector('.dr-ficha'), B, x);
    }
    function pintarLista() {
      const caja = ctx.pDet.querySelector('.dct-reg'); if (!caja) return;
      const ls = visibles(), gs = op.grupos || [], de = (g) => ls.filter((y) => g.de.includes(y.tipo)), ver = op.tablero && !f.grupo ? gs.flatMap(de) : ls.filter(enGrupo);
      const color = (y) => gs.find((g) => g.de.includes(y.tipo))?.color;
      ctx.pDet.querySelector('.dct-chips').innerHTML = [{ k: '', t: op.todos, n: ls.length }, ...gs.map((g) => ({ ...g, n: de(g).length }))].map((g) => `<button type="button" data-grupo="${g.k}" aria-pressed="${g.k === f.grupo}" style="--c:${g.color || 'var(--acento)'}"><span>${g.t}</span><b>${g.n}</b></button>`).join('');
      const tarjeta = (y) => { const [sub, der] = op.tarjeta(y, B); return `<button type="button" class="den-par dct-t${activo(y) ? '' : ' dr-inactivo'}" data-id="${y.id}" style="--c:${esc(y.color || color(y) || '')}" title="${esc([`${y.codigo} · ${y.nombre}`, sub].filter(Boolean).join('\n'))}" ${y.id === actual?.id && !nuevo ? 'aria-current="true"' : ''}><b>${esc(y.codigo)}</b><span><span class="den-nom">${esc(y.nombre)}</span><small>${esc(sub)}</small></span>${der ? `<em>${esc(der)}</em>` : ''}</button>`; };
      const bloque = (k, xs) => `<div class="den-lista">${xs.map(tarjeta).join('')}</div><div class="af3-pg" data-pie="${k}" hidden></div>`;
      const tablero = op.tablero && !f.grupo && ver.length && !matchMedia('(max-width: 900px), (max-width: 1000px) and (max-height: 500px)').matches;
      caja.classList.toggle('dct-tab', !!tablero);
      caja.innerHTML = tablero ? gs.map((g) => `<section class="dct-col" style="--c:${g.color}"><h4><i class="ti ${g.icono}" aria-hidden="true"></i> ${g.t}</h4>${bloque(g.k, de(g))}</section>`).join('')
        : ver.length ? `<section class="dct-col">${bloque('T', ver)}</section>` : `<p class="ck-elige">${filas.length ? 'Ninguno con ese filtro.' : (nuevo && op.sugerirVacio) || 'Aún no hay registros: crea el primero con «Nuevo».'}</p>`;
      acomodar();
    }
    function acomodar() {
      const el = ctx.pDet.querySelector('.dct'); if (!el) return;
      altoFijo(el);
      el.querySelectorAll('.dct-col').forEach((c) => {
        const l = c.querySelector('.den-lista'), pie = c.querySelector('[data-pie]'); if (!l.clientHeight || !l.children.length) return;
        pags[pie.dataset.pie] = paginarFilas(l, pie, pie.dataset.pie, pags[pie.dataset.pie] ?? null, [...l.children].findIndex((b) => b.hasAttribute('aria-current')));
      });
    }
    function irPaso(k) { const el = ctx.pDet.querySelector('.dct'); if (!el) return; paso = k; el.dataset.ver = k; el.querySelectorAll('[data-paso]').forEach((b) => b.setAttribute('aria-current', b.dataset.paso === k ? 'step' : 'false')); acomodar(); if (k === 'mapa') { el.querySelector('.dr-mapa-ficha')?._mapa?.invalidateSize(); op.alVerMapa?.(); } }
    const descartar = () => !cambios || confirm('Hay cambios sin guardar. ¿Descartarlos?');
    function pintar() {
      if (!op.bloques) return pintarPaletas();
      const ls = visibles(), x = nuevo ? (op.nuevo ? op.nuevo(B, filas) : {}) : actual;
      const kpis = op.kpis ? op.kpis(filas, B).map(([t, v, c, d]) => kpi(t, v, c, d)).join('') : '';
      const acciones = !x || !ed() ? '' : `<div class="dr-ficha-acc">${!nuevo && op.quitar !== false ? '<button type="button" class="boton secundario-sm" data-accion="quitar"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar</button>' : ''}${op.acciones && !nuevo ? op.acciones(x, B, ed()) : ''}
              <span class="dr-esp"></span>${nuevo ? '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>' : ''}<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button></div>`;
      const arriba = ctx.pDet.querySelector('.dr-lista')?.scrollTop || 0;
      ctx.pFil.querySelector('.dr-bloq-k').innerHTML = kpis;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c">
        <p class="pr-guia"${sinScript ? '' : ' hidden'}><i class="ti ti-info-circle" aria-hidden="true"></i>${sinScript ? ` <b class="dr-ambar">Falta instalar el script ${op.script.n} para ver todos los datos.</b>` : ''}</p>
        <div class="dr-cat-g">
          <div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-lista"><table><thead><tr>${op.columnas.map(([t, , cls]) => `<th${cls === 'num' ? ' class="num"' : ''}>${t}</th>`).join('')}</tr></thead>
            <tbody>${ls.map((y) => `<tr data-id="${y.id}" class="dr-fila${y.id === actual?.id && !nuevo ? ' actual' : ''}${activo(y) ? '' : ' dr-inactivo'}">${op.columnas.map(([, fn, cls]) => `<td class="${cls || ''}">${fn(y, B)}</td>`).join('')}</tr>`).join('')
              || `<tr><td colspan="${op.columnas.length}" class="tk-vacio">${filas.length ? 'Ninguno con ese filtro.' : nuevo && op.sugerirVacio ? op.sugerirVacio : 'Aún no hay registros: crea el primero con «Nuevo».'}</td></tr>`}</tbody></table></div>
          <form class="dr-ficha" novalidate>${x ? `
            <div class="cl-banda">${op.secciones ? `<i class="ti ${op.icono}" aria-hidden="true"></i>` : ''}<span>${nuevo ? `Nuevo · ${esc(op.singular)}` : esc(op.titular ? op.titular(x, B) : `${x.codigo} · ${x.nombre}`)}</span>${op.chip ? op.chip(x) : ''}${nuevo || !op.resumen ? '<span class="dr-esp"></span>' : op.resumen(x, B)}${acciones}</div>
            <p class="modal-error tk-error" role="alert"></p><div class="dr-bloq-s${op.mapa ? ' dr-bloq-cm' : ''}">
            ${op.secciones ? op.secciones.filter((g) => !(g.n && sinScript)).map((g) => `<fieldset class="dr-sec${g.cols === 2 ? ' dr-sec-2' : ''}${g.ancho ? ' dr-sec-a2' : ''}"><legend><i class="ti ${g.icono}" aria-hidden="true"></i> ${g.t}</legend><div class="dr-sec-g">${g.campos.map((k) => (typeof k === 'function' ? k(x, B) : campo(op.campos.find((c) => c.k === k), x))).join('')}</div></fieldset>`).join('')
              : `<div class="dr-campos">${op.campos.map((c) => campo(c, x)).join('')}</div>`}
            ${op.extraFicha && !op.mapa ? op.extraFicha(x, B, ed(), nuevo) : ''}
            ${op.mapa ? `<fieldset class="dr-sec dr-bloq-mapa"><legend><i class="ti ti-map-2" aria-hidden="true"></i> Ubicación en el mapa</legend>${op.extraFicha(x, B, ed(), nuevo)}</fieldset>` : ''}
            </div>`
            : `<p class="ck-elige"><i class="ti ${op.icono}" aria-hidden="true"></i> Elige un registro de la lista${ed() ? ' o crea uno nuevo' : ''}.</p>`}</form>
        </div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); ajustarCat();
      // En bloques la lista queda donde estaba al elegir otro registro.
      { const l = ctx.pDet.querySelector('.dr-lista'); l.scrollTop = arriba; const a = l.querySelector('tr.actual'); if (a && (a.offsetTop + a.offsetHeight > l.scrollTop + l.clientHeight || a.offsetTop - 28 < l.scrollTop)) l.scrollTop = a.offsetTop - 28; }
      if (op.alPintar && x) op.alPintar(ctx, x, B, ed(), nuevo);
      if (op.cascada) op.cascada(ctx.pDet.querySelector('.dr-ficha'), B, x);
    }
    // La lista y la ficha ocupan el alto de la ventana: la lista se desplaza sola y la ficha queda siempre a la vista.
    function ajustarCat() {
      const c = ctx.pDet.querySelector('.dr-cat-c'); if (!c) return;
      if (innerWidth < 1100) { c.style.height = ''; return; }
      c.style.height = `${Math.max(420, innerHeight - c.getBoundingClientRect().top - 14)}px`;
    }
    window.addEventListener('resize', () => { if (cont.isConnected) { if (op.bloques) ajustarCat(); else setTimeout(pintarLista); } });
    async function guardar(form) {
      const el = form.elements, error = form.querySelector('.modal-error'); error.textContent = '';
      const d = {};
      for (const c of op.campos) {
        if (c.fijo && actual?.id && !nuevo) continue;
        if (c.tipo === 'multi') { if (!(c.n && sinScript)) d[c.k] = [...form.querySelectorAll(`[name="${c.k}"]:checked`)].map((y) => (c.texto ? y.value : Number(y.value))); continue; }
        const i = el[c.k]; if (!i) continue;
        let v = c.tipo === 'check' ? i.checked : i.value.trim();
        if (c.tipo === 'numero') v = v === '' ? (c.nulo ? null : 0) : Number(v);
        else if (c.tipo === 'select') v = v === '' ? null : (c.texto ? v : Number(v));
        else if (c.tipo !== 'check') v = v === '' ? null : (c.mayus === false || ['fecha', 'hora', 'color'].includes(c.tipo) ? v : v.toUpperCase());
        if (c.req && (v == null || v === '')) { error.textContent = `Escribe ${c.t.toLowerCase()}.`; if (i.closest('.dct')) irPaso(i.closest('[data-p]').dataset.p); i.focus(); return; }
        d[c.k] = v;
      }
      try { if (op.antes) await op.antes(d, B, actual, nuevo, form); } catch (e) { error.textContent = e.message; return; }
      const boton = form.querySelector('[type=submit]'); if (boton) boton.disabled = true;
      const r = nuevo ? await sb.from(op.tabla).insert({ ...d, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc }).select('id').single()
        : await sb.from(op.tabla).update(d).eq('id', actual.id).select('id').single();
      if (boton) boton.disabled = false;
      if (r.error) { error.textContent = /duplicate|unique/i.test(r.error.message) ? 'Ya existe un registro con ese código.' : err(r.error); return; }
      nuevo = false; aviso('Guardado'); await cargar(r.data.id);
    }
    function exportar(formato) {
      const ls = visibles();
      salida(formato, { titulo: op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: [`Empresa: ${empresaDe(ctx)}`, `Mostrar: ${f.estado.toLowerCase()}`],
        columnas: op.columnas.map(([t, , cls]) => col(t, cls === 'num' ? 'numero' : 'texto', 16)),
        filas: ls.map((y) => ({ valores: op.columnas.map(([, fn, cls]) => { const t = String(fn(y, B)).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'); return cls === 'num' ? num(t.replace(/[^0-9.-]/g, '')) : t; }) })) });
    }
    cont.addEventListener('change', async (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { actual = null; nuevo = false; pags = {}; return cargar(); }
      if (e.target.name === 'estado' && e.target.closest('.bk-filtros')) { f.estado = e.target.value; pags = {}; return op.bloques ? pintar() : pintarLista(); }
      if (e.target.closest('.dct-ficha')) cambios = true;
      if (op.alCambiar) op.alCambiar(e, ctx, B);
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar' && e.target.closest('.bk-filtros')) { f.buscar = e.target.value; if (op.bloques) return pintar(); pags = {}; if (paso !== 'lista') irPaso('lista'); return pintarLista(); } if (e.target.closest('.dct-ficha')) cambios = true; });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.dr-ficha')) { e.preventDefault(); guardar(e.target); } });
    cont.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr.dr-fila'); if (tr) { nuevo = false; actual = filas.find((x) => String(x.id) === tr.dataset.id); return pintar(); }
      const t = e.target.closest('.dct-t');
      if (t) {
        if (String(actual?.id) === t.dataset.id && !nuevo) return irPaso('s0');
        if (!descartar()) return;
        nuevo = false; actual = filas.find((x) => String(x.id) === t.dataset.id); paso = 's0'; pintar(); return ctx.pDet.querySelector(`.dct-t[data-id="${actual.id}"]`)?.focus({ preventScroll: true });
      }
      const g = e.target.closest('[data-grupo]'); if (g) { f.grupo = g.dataset.grupo; pags = {}; pintarLista(); return ctx.pDet.querySelector(`[data-grupo="${f.grupo}"]`).focus(); }
      const pg = e.target.closest('[data-pag]'); if (pg) { const [c, d] = pg.dataset.pag.split(':'); pags[c] = (pags[c] || 0) + Number(d); return acomodar(); }
      const pz = e.target.closest('[data-paso]'); if (pz) return irPaso(pz.dataset.paso);
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nuevo') { if (!descartar()) return; nuevo = true; paso = 's0'; return pintar(); }
      if (a === 'cancelar') { nuevo = false; paso = 'lista'; return pintar(); }
      if (a === 'pdf' || a === 'excel') return exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
      if (a === 'quitar') {
        if (!confirm(`¿Eliminar ${op.titular ? op.titular(actual, B) : actual.nombre}? No se puede deshacer.`)) return;
        const { error } = await sb.from(op.tabla).delete().eq('id', actual.id);
        if (error) return aviso(/foreign key|violates/i.test(error.message) ? 'Tiene movimientos: márcalo como inactivo en lugar de eliminarlo.' : err(error));
        actual = null; paso = 'lista'; aviso('Eliminado'); return cargar();
      }
      if (op.accion) { const r = await op.accion(a, e, { ctx, actual, B, recargar: cargar, pintar }); if (r !== undefined) return r; }
    });
    iniciar();
    return ctx;
  }
  // Cascada departamento → municipio en la ficha.
  function cascadaGeo(form, B) {
    if (!form) return;
    const dep = form.elements.departamento_id, mun = form.elements.municipio_id; if (!dep || !mun) return;
    const llenar = () => { const v = mun.dataset.v || mun.value; mun.innerHTML = `<option value=""></option>${B.munis.filter((m) => String(m.departamento_id) === dep.value).map((m) => `<option value="${m.id}" ${String(m.id) === v ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}`; mun.dataset.v = ''; };
    mun.dataset.v = mun.value; llenar(); dep.addEventListener('change', llenar);
  }
  const deptoOps = (B) => B.deptos.filter((d) => !B.deptos.some((y) => y.nombre === d.nombre && y.id < d.id)).map((d) => [d.id, d.nombre]);
  const muniOps = (B, x) => B.munis.filter((m) => m.departamento_id === x?.departamento_id).map((m) => [m.id, m.nombre]);
  // Ciudad de Guatemala (departamento y municipio Guatemala): lugar propuesto por omisión, se puede cambiar.
  const normGeo = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
  function guatemala(B) {
    const deps = B.deptos.filter((d) => normGeo(d.nombre) === 'GUATEMALA').sort((a, b) => a.id - b.id);
    for (const d of deps) { const m = B.munis.find((x) => x.departamento_id === d.id && normGeo(x.nombre) === 'GUATEMALA'); if (m) return { departamento_id: d.id, municipio_id: m.id }; }
    return deps[0] ? { departamento_id: deps[0].id, municipio_id: null } : {};
  }
  const nomMuni = (B, id) => B.munis.find((m) => m.id === id)?.nombre || '';
  const nomDepto = (B, id) => B.deptos.find((m) => m.id === id)?.nombre || '';
  // Horario «07:00 a 17:00»; las dos horas van juntas.
  const horario = (a, b) => (a && b ? `${String(a).slice(0, 5)} a ${String(b).slice(0, 5)}` : '');
  const parHoras = (d, a, b, t) => { if (!d[a] !== !d[b]) throw new Error(`${t}: escribe las dos horas o deja ambas vacías.`); if (d[a] && d[a] === d[b]) throw new Error(`${t}: las dos horas son iguales.`); };
  const TIPOS_VEH = ['CAMIÓN', 'PANEL', 'PICKUP', 'FURGÓN', 'MOTOCICLETA', 'OTRO'];
  const vence = (f) => { if (!f) return ''; const d = (new Date(`${f}T12:00:00`) - new Date()) / 864e5; return `<span class="${d < 0 ? 'pc-rojo' : d < 30 ? 'dr-ambar' : ''}">${esc(fmt.fechaDia(f))}</span>`; };

  // ---------------- Zonas y sectores ----------------
  // Distribución sugerida del departamento de Guatemala: la capital en 6 sectores con sus 22 zonas
  // (no existen las zonas 20, 22 ni 23) y los otros 16 municipios agrupados en 4 sectores metropolitanos.
  const SECTORES_GT = [
    { c: 'GC01', n: 'CAPITAL · CENTRO HISTÓRICO', z: [1, 2, 3], color: '#2f6fd6' },
    { c: 'GC02', n: 'CAPITAL · CENTRO SUR Y FINANCIERO', z: [4, 9, 10, 13, 14], color: '#0e9f6e' },
    { c: 'GC03', n: 'CAPITAL · ORIENTE', z: [5, 15, 16], color: '#d97706' },
    { c: 'GC04', n: 'CAPITAL · NORTE', z: [6, 17, 18, 24, 25], color: '#7c3aed' },
    { c: 'GC05', n: 'CAPITAL · OCCIDENTE', z: [7, 8, 11, 19], color: '#db2777' },
    { c: 'GC06', n: 'CAPITAL · SUR', z: [12, 21], color: '#0891b2' },
  ];
  const METRO_GT = [
    ['AM-OCC', 'ÁREA METROPOLITANA · OCCIDENTE', '#9333ea', ['MIXCO', 'SAN JUAN SACATEPEQUEZ', 'SAN PEDRO SACATEPEQUEZ', 'SAN RAYMUNDO']],
    ['AM-SUR', 'ÁREA METROPOLITANA · SUR', '#16a34a', ['VILLA NUEVA', 'SAN MIGUEL PETAPA', 'VILLA CANALES', 'AMATITLAN']],
    ['AM-ORI', 'ÁREA METROPOLITANA · ORIENTE', '#ea580c', ['SANTA CATARINA PINULA', 'SAN JOSE PINULA', 'FRAIJANES', 'PALENCIA']],
    ['AM-NOR', 'ÁREA METROPOLITANA · NORTE', '#475569', ['CHINAUTLA', 'SAN PEDRO AYAMPUC', 'SAN JOSE DEL GOLFO', 'CHUARRANCHO']],
  ];
  function zonasGuatemala(B) {
    const g = guatemala(B); if (!g.departamento_id) return { filas: [], faltan: ['departamento Guatemala'] };
    const munis = B.munis.filter((m) => m.departamento_id === g.departamento_id);
    const muni = (n) => munis.find((m) => normGeo(m.nombre) === n) || munis.find((m) => normGeo(m.nombre).startsWith(n));
    const filas = SECTORES_GT.map((x) => ({ codigo: x.c, nombre: x.n, departamento_id: g.departamento_id, municipio_id: g.municipio_id, zonas: `ZONAS ${x.z.join(', ')}`, color: x.color, activo: true,
      observaciones: `Sector de la ciudad de Guatemala con las zonas ${x.z.join(', ')}.` }));
    const faltan = [];
    METRO_GT.forEach(([pre, sector, color, nombres]) => nombres.forEach((n, i) => {
      const m = muni(n); if (!m) { faltan.push(n); return; }
      filas.push({ codigo: `${pre}${i + 1}`, nombre: `${m.nombre.toUpperCase()} (${sector.replace('ÁREA METROPOLITANA · ', '').toLowerCase()})`.toUpperCase(), departamento_id: g.departamento_id, municipio_id: m.id,
        zonas: 'TODO EL MUNICIPIO', color, activo: true, observaciones: `${sector}.` });
    }));
    return { filas, faltan };
  }
  window.PANTALLAS['dr-zonas'] = (cont) => catalogo(cont, {
    titulo: 'Zonas y sectores', singular: 'zona', icono: 'ti-map-2', tabla: 'dr_zonas', apilado: true,
    todos: 'Zonas', tarjeta: (x, B) => [[nomDepto(B, x.departamento_id), nomMuni(B, x.municipio_id), x.zonas].filter(Boolean).join(' · ')],
    ayuda: 'Divide el territorio de distribución por departamento, municipio y zonas (p. ej. Guatemala · Mixco · zonas 1, 4 y 7). Las rutas y los puntos de entrega se agrupan por zona.',
    columnas: [['Código', (x) => esc(x.codigo), 'fuerte'], ['Zona', (x) => `<span class="dr-color" style="--c:${esc(x.color)}"></span>${esc(x.nombre)}`], ['Departamento', (x, B) => esc(nomDepto(B, x.departamento_id))], ['Municipio', (x, B) => esc(nomMuni(B, x.municipio_id))], ['Zonas', (x) => esc(x.zonas || '')]],
    buscar: (x, B) => `${x.codigo} ${x.nombre} ${nomMuni(B, x.municipio_id)} ${x.zonas || ''}`,
    nuevo: (B, fs) => ({ codigo: `Z${String(fs.length + 1).padStart(2, '0')}`, color: '#2f6fd6', activo: true, ...guatemala(B), nombre: fs.length ? '' : 'Ciudad de Guatemala' }),
    campos: [{ k: 'codigo', t: 'Código', req: true, max: 12 }, { k: 'nombre', t: 'Nombre', req: true, max: 80, ancho: 'dr-2' },
      { k: 'departamento_id', t: 'Departamento', tipo: 'select', opciones: deptoOps }, { k: 'municipio_id', t: 'Municipio', tipo: 'select', opciones: muniOps },
      { k: 'zonas', t: 'Zonas / colonias', max: 120, ph: '1, 4, 7 · Col. El Naranjo', ancho: 'dr-2' }, { k: 'color', t: 'Color en el mapa', tipo: 'color', def: '#2f6fd6' },
      { k: 'observaciones', t: 'Observaciones', tipo: 'area', ancho: 'dr-3' }, { k: 'activo', t: 'Activa', tipo: 'check', def: true }],
    cascada: (form, B) => cascadaGeo(form, B),
    sugerirVacio: 'Aún no hay zonas. En la ficha está la sugerida, Ciudad de Guatemala: ajústala y presiona Guardar, o use «Generar zonas de Guatemala» para crear todos los sectores del departamento.',
    botones: (ed) => ed ? '<button type="button" class="boton secundario-sm" data-accion="generar-gt" title="Crea los 6 sectores de la capital (22 zonas) y los 16 municipios del departamento de Guatemala"><i class="ti ti-map-pins" aria-hidden="true"></i> Generar zonas de Guatemala</button>' : '',
    accion: async (a, e, { ctx, B, recargar }) => {
      if (a !== 'generar-gt') return undefined;
      const { filas, faltan } = zonasGuatemala(B);
      const ya = new Set((await ctx.sb.from('dr_zonas').select('codigo').eq('localidad_id', ctx.sel.loc)).data?.map((x) => x.codigo) || []);
      const nuevas = filas.filter((x) => !ya.has(x.codigo));
      if (!nuevas.length) return aviso(faltan.length ? `No encontré en el catálogo: ${faltan.join(', ')}` : 'Las zonas de Guatemala ya están creadas');
      const cap = nuevas.filter((x) => x.codigo.startsWith('GC')).length;
      if (!confirm(`Se crearán ${nuevas.length} zonas: ${cap} sectores de la capital y ${nuevas.length - cap} municipios del área metropolitana.${filas.length - nuevas.length ? ` ${filas.length - nuevas.length} ya existían y no se tocan.` : ''}${faltan.length ? `
No están en el catálogo de municipios: ${faltan.join(', ')}.` : ''}

¿Continuar?`)) return null;
      const r = await ctx.sb.from('dr_zonas').insert(nuevas.map((x) => ({ ...x, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc })));
      if (r.error) { aviso(err(r.error)); return null; }
      aviso(`${nuevas.length} zonas creadas`); await recargar(); return null;
    }
  });

  // ---------------- Geocercas, peajes y restricciones viales (script 632) ----------------
  const FALTA_632 = 'Falta instalar el script 632 (catálogos de Distribución) en Supabase.';
  const COLOR_GEO = { 'ZONA ROJA': '#dc2626', 'ZONA URBANA': '#2f6fd6', 'ZONA RURAL': '#16a34a', PEAJE: '#7c3aed', 'RESTRICCIÓN VIAL': '#d97706', OTRA: '#475569' };
  // Círculo (centro y radio) o polígono ([[lat, lng], …]) de una geocerca; null si aún no tiene ubicación.
  function figura(L, g, op = {}) {
    const st = { color: g.color || '#dc2626', weight: 2, fillOpacity: 0.18, ...op };
    if (g.forma === 'POLÍGONO') return (g.poligono || []).length > 2 ? L.polygon(g.poligono, st) : (g.poligono || []).length ? L.polyline(g.poligono, st) : null;
    return conGps(g) ? L.circle([num(g.latitud), num(g.longitud)], { ...st, radius: num(g.radio_m) || 300 }) : null;
  }
  window.PANTALLAS['dr-geocercas'] = (cont) => {
    let poli = [], todas = [], redibujar = null;
    const cuando = (x) => [horario(x.hora_desde, x.hora_hasta), (x.dias || []).map((k) => DIAS.find((y) => y[0] === k)?.[1]).filter(Boolean).join(', ')].filter(Boolean).join(' · ') || 'Siempre';
    catalogo(cont, {
      titulo: 'Geocercas, peajes y restricciones viales', singular: 'geocerca', icono: 'ti-polygon', tabla: 'dr_geocercas', mapa: true, falta: FALTA_632,
      ayuda: 'Áreas del mapa que importan al planificar: zonas rojas o peligrosas, urbanas y rurales, peajes con su tarifa y restricciones viales con su horario. Haz clic en el mapa para ubicar el centro del círculo o marcar cada esquina del polígono.',
      alCargar: (c, fs) => { todas = fs; }, todos: 'Todas',
      grupos: [{ k: 'ROJA', t: 'Rojas', de: ['ZONA ROJA'] }, { k: 'URBANA', t: 'Urbanas y rurales', de: ['ZONA URBANA', 'ZONA RURAL'] }, { k: 'PEAJE', t: 'Peajes', de: ['PEAJE'] }, { k: 'RESTRICCION', t: 'Restricciones', de: ['RESTRICCIÓN VIAL'] }, { k: 'OTRA', t: 'Otras', de: ['OTRA'] }].map((g) => ({ ...g, color: COLOR_GEO[g.de[0]] })),
      tarjeta: (x) => [[x.tipo, cuando(x)].join(' · '), num(x.costo_peaje) ? `Q ${fmt.monto(x.costo_peaje)}` : ''],
      columnas: [['Código', (x) => esc(x.codigo), 'fuerte'], ['Nombre', (x) => `<span class="dr-color" style="--c:${esc(x.color)}"></span>${esc(x.nombre)}`], ['Tipo', (x) => esc(x.tipo)],
        ['Horario', (x) => esc(cuando(x))],
        ['Tarifa Q', (x) => (num(x.costo_peaje) ? fmt.monto(x.costo_peaje) : ''), 'num']],
      buscar: (x) => `${x.codigo} ${x.nombre} ${x.tipo}`,
      nuevo: (B, fs) => ({ codigo: `G${String(fs.length + 1).padStart(2, '0')}`, tipo: 'ZONA ROJA', forma: 'CÍRCULO', radio_m: 300, color: COLOR_GEO['ZONA ROJA'], activo: true }),
      campos: [{ k: 'codigo', t: 'Código', req: true, max: 12 }, { k: 'nombre', t: 'Nombre', req: true, max: 100, ancho: 'dr-2' },
        { k: 'tipo', t: 'Tipo', tipo: 'select', texto: true, vacio: false, opciones: () => Object.keys(COLOR_GEO).map((x) => [x, x]) },
        { k: 'costo_peaje', t: 'Tarifa del peaje (Q)', tipo: 'numero' }, { k: 'zona_id', t: 'Zona de distribución', tipo: 'select', opciones: (B) => B.zonas.map((z) => [z.id, `${z.codigo} · ${z.nombre}`]) },
        { k: 'color', t: 'Color en el mapa', tipo: 'color', def: '#dc2626' }, { k: 'activo', t: 'Activa', tipo: 'check', def: true },
        { k: 'hora_desde', t: 'Aplica desde', tipo: 'hora', ayuda: 'Vacío: todo el día.' }, { k: 'hora_hasta', t: 'Aplica hasta', tipo: 'hora' }, { k: 'observaciones', t: 'Observaciones', max: 300, ancho: 'dr-2' },
        { k: 'dias', t: 'Días en que aplica (ninguno: todos)', tipo: 'multi', texto: true, ancho: 'dr-4', opciones: () => DIAS },
        { k: 'vehiculos', t: 'Vehículos a los que aplica (ninguno: todos)', tipo: 'multi', texto: true, ancho: 'dr-4', opciones: () => TIPOS_VEH.map((x) => [x, x]) },
        { k: 'forma', t: 'Forma', tipo: 'select', texto: true, vacio: false, opciones: () => ['CÍRCULO', 'POLÍGONO'].map((x) => [x, x]) }, { k: 'radio_m', t: 'Radio (metros)', tipo: 'numero', def: 300 },
        { k: 'latitud', t: 'Latitud', tipo: 'numero', nulo: true }, { k: 'longitud', t: 'Longitud', tipo: 'numero', nulo: true }],
      secciones: [{ t: 'Identificación', corto: 'Datos', icono: 'ti-polygon', campos: ['codigo', 'nombre', 'tipo', 'costo_peaje', 'zona_id', 'color', 'activo'] },
        { t: 'Cuándo y a quién aplica', corto: 'Aplica', icono: 'ti-calendar-time', campos: ['hora_desde', 'hora_hasta', 'observaciones', 'dias', 'vehiculos'] },
        { t: 'Ubicación', mapa: true, icono: 'ti-map', campos: ['forma', 'radio_m', 'latitud', 'longitud'] }],
      extraFicha: (x, B, ed) => `<div class="dr-geo">${ed ? '<button type="button" class="boton secundario-sm" data-accion="deshacer"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Quitar último punto</button><button type="button" class="boton secundario-sm" data-accion="borrar"><i class="ti ti-eraser" aria-hidden="true"></i> Borrar figura</button>' : ''}<span class="dr-geo-info tk-tenue" role="status"></span></div><div class="dr-mapa dr-mapa-ficha"></div>`,
      antes: (d) => {
        parHoras(d, 'hora_desde', 'hora_hasta', 'Horario');
        if (d.costo_peaje < 0) throw new Error('La tarifa no puede ser negativa.');
        d.radio_m = Math.round(num(d.radio_m));
        if (d.forma === 'POLÍGONO') {
          if (poli.length < 3) throw new Error('Marca al menos 3 esquinas del polígono en el mapa.');
          d.poligono = poli; d.latitud = null; d.longitud = null; if (d.radio_m < 10) d.radio_m = 300;
        } else {
          if (d.latitud == null || d.longitud == null) throw new Error('Haz clic en el mapa para ubicar el centro.');
          if (d.radio_m < 10 || d.radio_m > 100000) throw new Error('El radio va de 10 a 100,000 metros.');
          d.poligono = null;
        }
      },
      alPintar: async (c, x, B, ed) => {
        poli = (x.poligono || []).map((p) => [num(p[0]), num(p[1])]); redibujar = null;
        const el = c.pDet.querySelector('.dr-mapa-ficha'), E = c.pDet.querySelector('.dr-ficha').elements; if (!el) return;
        const lee = () => ({ forma: E.forma.value, latitud: E.latitud.value === '' ? null : E.latitud.value, longitud: E.longitud.value === '' ? null : E.longitud.value, radio_m: E.radio_m.value, color: E.color.value, poligono: poli });
        const info = () => { const p = E.forma.value === 'POLÍGONO'; [E.latitud, E.longitud, E.radio_m].forEach((i) => { i.closest('.campo').style.visibility = p ? 'hidden' : ''; }); const t = el.parentNode.querySelector('.dr-geo-info'); if (t) t.textContent = p ? `Esquinas marcadas: ${poli.length}` : 'Haz clic en el mapa para ubicar el centro.'; };
        info();
        try {
          const L = await leaflet(), m = await mapa(el, { zoom: 11 }); let fig = null, esquinas = [];
          todas.filter((g) => g.id !== x.id && g.activo !== false).forEach((g) => figura(L, g, { weight: 1, fillOpacity: 0.07, dashArray: '4 4' })?.bindTooltip(esc(g.nombre)).addTo(m));
          redibujar = (centrar) => {
            fig?.remove(); esquinas.forEach((k) => k.remove()); esquinas = [];
            const g = lee(); fig = figura(L, g); fig?.addTo(m);
            if (g.forma === 'POLÍGONO') esquinas = poli.map((p) => L.circleMarker(p, { radius: 4, color: '#fff', weight: 1, fillColor: g.color, fillOpacity: 1 }).addTo(m));
            if (centrar && fig) m.fitBounds(fig.getBounds().pad(0.4), { maxZoom: 16 });
            info();
          };
          redibujar(true);
          if (ed) m.on('click', (ev) => {
            const la = Number(ev.latlng.lat.toFixed(7)), lo = Number(ev.latlng.lng.toFixed(7));
            if (E.forma.value === 'POLÍGONO') poli.push([la, lo]); else { E.latitud.value = la; E.longitud.value = lo; }
            redibujar();
          });
        } catch (e) { el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; }
      },
      // En el teléfono el mapa nace oculto: al mostrarlo se vuelve a encuadrar la figura.
      alVerMapa: () => redibujar?.(true),
      alCambiar: (e) => {
        const f = e.target.closest('.dr-ficha'); if (!f) return;
        if (e.target.name === 'tipo' && Object.values(COLOR_GEO).includes(f.elements.color.value)) f.elements.color.value = COLOR_GEO[e.target.value];
        if (['tipo', 'forma', 'radio_m', 'latitud', 'longitud', 'color'].includes(e.target.name)) redibujar?.();
      },
      accion: async (a, e, { ctx: c }) => {
        if (a !== 'deshacer' && a !== 'borrar') return undefined;
        const E = c.pDet.querySelector('.dr-ficha').elements;
        if (E.forma.value === 'POLÍGONO') { if (a === 'borrar') poli = []; else poli.pop(); } else { E.latitud.value = ''; E.longitud.value = ''; }
        redibujar?.(); return null;
      }
    });
  };

  // ---------------- Incidencias y motivos (script 632) ----------------
  const TIPOS_MOT = [['ENTREGA FALLIDA', 'Entrega fallida'], ['DEVOLUCIÓN', 'Devolución'], ['RETRASO', 'Retraso'], ['DESVÍO', 'Desvío']];
  // Motivos activos de la empresa; sin el script (o sin motivos) devuelve una lista vacía.
  async function motivos(ctx, tipos) {
    const r = await ctx.sb.from('dr_motivos').select('codigo, nombre, tipo').eq('localidad_id', ctx.sel.loc).eq('activo', true).in('tipo', tipos).order('codigo');
    return r.error ? [] : r.data || [];
  }
  window.DR.motivos = motivos;
  window.DR.horario = horario;
  window.PANTALLAS['dr-motivos'] = (cont) => catalogo(cont, {
    titulo: 'Incidencias y motivos', singular: 'motivo', icono: 'ti-alert-triangle', tabla: 'dr_motivos', falta: FALTA_632,
    ayuda: 'Códigos estándar de lo que sale mal. Los de <b>entrega fallida</b> y <b>devolución</b> se eligen en «Entregas (celular)»; los de <b>retraso</b> y <b>desvío</b>, al agregar un incidente en «Tiempos de recorrido».',
    todos: 'Todos', tablero: true,
    grupos: TIPOS_MOT.map(([k, t], i) => ({ k, t, de: [k], icono: ['ti-package-off', 'ti-arrow-back-up', 'ti-clock-exclamation', 'ti-route-off'][i], color: ['#b42318', '#7c3aed', '#b45309', '#1f5fa8'][i] })),
    tarjeta: (x) => [[`Responsable: ${String(x.responsable || '').toLowerCase()}`, x.descripcion].filter(Boolean).join(' · ')],
    columnas: [['Código', (x) => esc(x.codigo), 'fuerte'], ['Motivo', (x) => esc(x.nombre)], ['Tipo', (x) => esc(x.tipo)], ['Responsable', (x) => esc(x.responsable)], ['Descripción', (x) => esc(x.descripcion || '')]],
    buscar: (x) => `${x.codigo} ${x.nombre} ${x.tipo} ${x.responsable}`,
    nuevo: () => ({ tipo: 'ENTREGA FALLIDA', responsable: 'EXTERNO', activo: true }),
    campos: [{ k: 'codigo', t: 'Código', req: true, max: 12, ph: 'EF10' }, { k: 'tipo', t: 'Tipo', tipo: 'select', texto: true, vacio: false, opciones: () => TIPOS_MOT.map(([x]) => [x, x]) },
      { k: 'nombre', t: 'Motivo', req: true, max: 60, ancho: 'dr-2' }, { k: 'responsable', t: 'Responsable', tipo: 'select', texto: true, vacio: false, opciones: () => ['CLIENTE', 'EMPRESA', 'EXTERNO'].map((x) => [x, x]) },
      { k: 'activo', t: 'Activo', tipo: 'check', def: true }, { k: 'descripcion', t: 'Descripción', tipo: 'area', max: 300, ancho: 'dr-3' }],
    botones: (ed) => (ed ? '<button type="button" class="boton secundario-sm" data-accion="sugeridos" title="Agrega los motivos comunes que aún no tengas"><i class="ti ti-list-check" aria-hidden="true"></i> Cargar sugeridos</button>' : ''),
    accion: async (a, e, { ctx, recargar }) => {
      if (a !== 'sugeridos') return undefined;
      const r = await ctx.sb.rpc('dr_motivos_sugeridos', { p_loc: ctx.sel.loc }); if (r.error) { aviso(err(r.error)); return null; }
      aviso(r.data ? `${r.data} motivos agregados` : 'Ya tienes todos los motivos sugeridos'); await recargar(); return null;
    }
  });

  // ---------------- Vehículos ----------------
  const dato = (t, v) => `<span class="dr-dato"><small>${t}</small><b>${v || '—'}</b></span>`;
  const meta = (t) => `<span class="dr-bloq-m">${esc(t)}</span><span class="dr-esp"></span>`;
  const chipAct = (x) => `<span class="dr-chip${x.activo === false ? ' dr-chip-inactivo' : ''}">${x.activo === false ? 'INACTIVO' : 'ACTIVO'}</span>`;
  const chipVeh = (x) => `<span class="dr-chip dr-chip-${String(x.estado || 'ACTIVO').toLowerCase()}">${esc(x.estado || 'ACTIVO')}</span>`;
  // Kilómetros que faltan para el próximo servicio.
  const faltan = (x) => num(x.proximo_servicio_km) - num(x.km_actual);
  window.PANTALLAS['dr-vehiculos'] = (cont) => catalogo(cont, {
    titulo: 'Vehículos de distribución', singular: 'vehículo', icono: 'ti-truck', tabla: 'dr_vehiculos', campoEstado: 'estado', bloques: true, script: { n: 632, campo: 'costo_km' },
    ayuda: 'Cada vehículo tiene su <b>bodega móvil</b> (se crea sola como «VEHÍCULO + placa»): el despacho traslada ahí lo cargado y el cierre regresa lo que no se entregó. Las fechas en ámbar vencen en menos de 30 días.',
    titular: (x) => `${x.codigo} · ${x.placa}`,
    resumen: (x) => { const d = dato, f = faltan(x);
      return `<span class="dr-bloq-m">${esc([x.tipo, [x.marca, x.modelo, x.anio].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}</span><span class="dr-esp"></span>${d('Próximo servicio', num(x.proximo_servicio_km) ? `<span class="${f <= 0 ? 'pc-rojo' : f < 1000 ? 'dr-ambar' : ''}">${f <= 0 ? 'Vencido' : `${cant(f)} km`}</span>` : '')}${d('Seguro vence', vence(x.seguro_vence))}${d('Tarjeta vence', vence(x.circulacion_vence))}`; },
    kpis: (fs) => [['Vehículos', fs.length], ['Activos', fs.filter((x) => x.estado === 'ACTIVO').length], ['En taller', fs.filter((x) => x.estado === 'TALLER').length, fs.some((x) => x.estado === 'TALLER') ? 'ec-alerta' : ''],
      ['Docs. por vencer', fs.filter((x) => [x.seguro_vence, x.circulacion_vence].some((f) => f && (new Date(`${f}T12:00:00`) - new Date()) / 864e5 < 30)).length]],
    columnas: [['Código', (x) => esc(x.codigo), 'fuerte'], ['Placa', (x) => esc(x.placa)], ['Tipo', (x) => esc([x.tipo, x.tipo_carga].filter(Boolean).join(' · '))], ['Marca / modelo', (x) => esc([x.marca, x.modelo, x.anio].filter(Boolean).join(' '))],
      ['Capacidad', (x) => (num(x.capacidad_kg) ? `${cant(x.capacidad_kg)} kg` : ''), 'num'], ['Km', (x) => cant(x.km_actual), 'num'], ['Servicio en (km)', (x) => (num(x.proximo_servicio_km) ? `<span class="${faltan(x) <= 0 ? 'pc-rojo' : faltan(x) < 1000 ? 'dr-ambar' : ''}">${cant(faltan(x))}</span>` : ''), 'num'],
      ['Seguro', (x) => vence(x.seguro_vence)], ['Tarjeta', (x) => vence(x.circulacion_vence)], ['Estado', (x) => chipVeh(x)]],
    buscar: (x) => `${x.codigo} ${x.placa} ${x.marca || ''} ${x.modelo || ''}`,
    nuevo: (B, fs) => ({ codigo: `V${String(fs.length + 1).padStart(2, '0')}`, tipo: 'CAMIÓN', tipo_carga: 'SECA', combustible: 'DIÉSEL', estado: 'ACTIVO' }),
    campos: [{ k: 'codigo', t: 'Código', req: true, max: 12 }, { k: 'placa', t: 'Placa', req: true, max: 12, ph: 'C-123BCD' },
      { k: 'tipo', t: 'Tipo', tipo: 'select', texto: true, vacio: false, opciones: () => TIPOS_VEH.map((x) => [x, x]) },
      { k: 'tipo_carga', t: 'Tipo de carga', tipo: 'select', texto: true, vacio: false, n: true, opciones: () => ['SECA', 'REFRIGERADA', 'CONGELADA', 'MIXTA', 'PELIGROSA'].map((x) => [x, x]) },
      { k: 'capacidad_tarimas', t: 'Tarimas', tipo: 'numero', n: true, ayuda: 'Cuántas tarimas caben.' },
      { k: 'costo_km', t: 'Costo por km (Q)', tipo: 'numero', n: true, ayuda: 'Costo operativo por kilómetro sin combustible: llantas, mantenimiento, seguro y depreciación.' },
      { k: 'circula_desde', t: 'Circula desde', tipo: 'hora', n: true, ayuda: 'Horario en que puede circular o cargar. Vacío: sin restricción.' }, { k: 'circula_hasta', t: 'Circula hasta', tipo: 'hora', n: true },
      { k: 'restricciones', t: 'Otras restricciones', max: 200, ph: 'Placa, zonas, peso máximo…', ancho: 'dr-2', n: true },
      { k: 'marca', t: 'Marca', max: 40 }, { k: 'modelo', t: 'Modelo', max: 40 }, { k: 'anio', t: 'Año', tipo: 'numero', nulo: true }, { k: 'color', t: 'Color', max: 30 },
      { k: 'capacidad_kg', t: 'Capacidad (kg)', tipo: 'numero' }, { k: 'capacidad_m3', t: 'Capacidad (m³)', tipo: 'numero' },
      { k: 'combustible', t: 'Combustible', tipo: 'select', texto: true, vacio: false, opciones: () => ['DIÉSEL', 'GASOLINA', 'GAS', 'ELÉCTRICO'].map((x) => [x, x]) },
      { k: 'rendimiento_km_galon', t: 'Rendimiento (km/galón)', tipo: 'numero', ancho: 'dr-2' }, { k: 'km_actual', t: 'Kilometraje actual', tipo: 'numero' }, { k: 'proximo_servicio_km', t: 'Próximo servicio (km)', tipo: 'numero', nulo: true },
      { k: 'bodega_id', t: 'Bodega móvil', tipo: 'select', ancho: 'dr-2', opciones: (B) => B.bodegas.map((b) => [b.id, `${b.codigo} · ${b.nombre}`]), vacioTexto: 'Automática', ayuda: 'Vacía: se crea sola al guardar, como «VEHÍCULO + placa».' },
      { k: 'seguro_aseguradora', t: 'Aseguradora', max: 60, ancho: 'dr-2' }, { k: 'seguro_poliza', t: 'Póliza', max: 40, ancho: 'dr-2' }, { k: 'seguro_vence', t: 'Seguro vence', tipo: 'fecha' }, { k: 'circulacion_vence', t: 'Tarjeta circulación vence', tipo: 'fecha' },
      { k: 'gps_dispositivo', t: 'Dispositivo GPS / celular', max: 60, ancho: 'dr-2' },
      { k: 'estado', t: 'Estado', tipo: 'select', texto: true, vacio: false, opciones: () => ['ACTIVO', 'TALLER', 'INACTIVO'].map((x) => [x, x]) },
      { k: 'observaciones', t: 'Observaciones', tipo: 'area', ancho: 'dr-2' }],
    // Ficha en seis bloques: todos los datos a la vista sin desplazarse.
    chip: chipVeh,
    secciones: [
      { t: 'Identificación', icono: 'ti-id', campos: ['codigo', 'placa', 'tipo', 'estado', 'marca', 'modelo', 'anio', 'color'] },
      { t: 'Capacidad y consumo', icono: 'ti-package', campos: ['capacidad_kg', 'capacidad_m3', 'capacidad_tarimas', 'tipo_carga', 'combustible', 'rendimiento_km_galon', 'costo_km'] },
      { t: 'Kilometraje y mantenimiento', cols: 2, icono: 'ti-gauge', campos: ['km_actual', 'proximo_servicio_km', (x) => {
        const act = num(x.km_actual), prox = num(x.proximo_servicio_km), falta = prox - act;
        if (!prox) return '<div class="campo dr-2 dr-km"><span>Faltan para el servicio</span><p class="tk-tenue">Escribe el próximo servicio para ver cuánto falta.</p></div>';
        const pct = Math.max(0, Math.min(100, prox ? (act / prox) * 100 : 0)), cls = falta <= 0 ? ' dr-km-vencido' : falta < 1000 ? ' dr-km-pronto' : '';
        return `<div class="campo dr-2 dr-km${cls}"><span>Faltan para el servicio</span><div class="dr-km-b"><div class="dr-km-barra"><b style="width:${pct.toFixed(0)}%"></b></div><strong>${falta <= 0 ? `Vencido hace ${cant(-falta)} km` : `${cant(falta)} km`}</strong></div></div>`;
      }] },
      { t: 'Seguro y documentos', cols: 2, icono: 'ti-shield-check', campos: ['seguro_aseguradora', 'seguro_poliza', 'seguro_vence', 'circulacion_vence'] },
      { t: 'Restricciones de circulación', cols: 2, icono: 'ti-traffic-lights', n: true, campos: ['circula_desde', 'circula_hasta', 'restricciones'] },
      { t: 'Bodega móvil y rastreo', cols: 2, icono: 'ti-building-warehouse', campos: ['bodega_id', 'gps_dispositivo', 'observaciones'] }],
    antes: (d) => {
      if (d.anio != null && (d.anio < 1950 || d.anio > 2100)) throw new Error('Revisa el año del vehículo.');
      if (!('costo_km' in d)) return;
      if (d.costo_km < 0 || d.capacidad_tarimas < 0) throw new Error('El costo y las tarimas no pueden ser negativos.');
      d.capacidad_tarimas = Math.round(d.capacidad_tarimas); parHoras(d, 'circula_desde', 'circula_hasta', 'Circulación');
    }
  });

  // ---------------- Ruteros y pilotos ----------------
  window.PANTALLAS['dr-ruteros'] = (cont) => {
    let usuarios = [], empleados = [];
    catalogo(cont, {
      titulo: 'Ruteros y pilotos', singular: 'rutero', icono: 'ti-steering-wheel', tabla: 'dr_ruteros', orden: 'nombre', bloques: true, script: { n: 632, campo: 'habilidades' },
      ayuda: 'Personal de los vehículos. Liga a cada uno con su <b>usuario del sistema</b>: al entrar desde su celular a «Entregas (celular)» verá solo sus viajes del día. La licencia en ámbar vence en menos de 30 días.',
      columnas: [['Código', (x) => esc(x.codigo), 'fuerte'], ['Nombre', (x) => esc(x.nombre)], ['Rol', (x) => esc(x.rol)], ['Teléfono', (x) => esc(x.telefono || '')], ['Turno', (x) => esc(horario(x.turno_desde, x.turno_hasta))],
        ['Licencia', (x) => esc([x.licencia_tipo, x.licencia_numero].filter(Boolean).join(' · '))], ['Vence', (x) => vence(x.licencia_vence)],
        ['Vehículo', (x, B) => esc(B.vehiculos.find((v) => v.id === x.vehiculo_id)?.placa || '')], ['Usuario', (x) => esc(usuarios.find((u) => u.id === x.perfil_id)?.usuario || '—')]],
      kpis: (fs) => { const s = fs.filter((x) => x.activo !== false && !x.perfil_id).length, v = fs.filter((x) => x.activo !== false && x.licencia_vence && (new Date(`${x.licencia_vence}T12:00:00`) - new Date()) / 864e5 < 30).length;
        return [['Personal', fs.length], ['Activos', fs.filter((x) => x.activo !== false).length], ['Licencias por vencer', v, v ? 'ec-alerta' : ''], ['Sin usuario', s, s ? 'ec-alerta' : '']]; },
      resumen: (x, B) => `${meta([x.rol, x.telefono].filter(Boolean).join(' · '))}${dato('Vehículo', esc(B.vehiculos.find((v) => v.id === x.vehiculo_id)?.placa || ''))}${dato('Turno', esc(horario(x.turno_desde, x.turno_hasta)))}${dato('Licencia vence', vence(x.licencia_vence))}`,
      buscar: (x) => `${x.codigo} ${x.nombre} ${x.rol} ${x.dpi || ''}`,
      nuevo: (B, fs) => ({ codigo: `R${String(fs.length + 1).padStart(2, '0')}`, rol: 'PILOTO', activo: true }),
      campos: [{ k: 'codigo', t: 'Código', req: true, max: 12 }, { k: 'nombre', t: 'Nombre completo', req: true, max: 120, ancho: 'dr-2' },
        { k: 'rol', t: 'Rol', tipo: 'select', texto: true, vacio: false, opciones: () => ['PILOTO', 'AYUDANTE', 'VENDEDOR', 'SUPERVISOR'].map((x) => [x, x]) },
        { k: 'empleado_id', t: 'Empleado (Nóminas)', tipo: 'select', opciones: () => empleados.map((e) => [e.id, e.txt]), ancho: 'dr-2' },
        { k: 'perfil_id', t: 'Usuario del sistema', tipo: 'select', texto: true, mayus: false, opciones: () => usuarios.map((u) => [u.id, `${u.usuario} · ${u.nombre || ''}`]), ancho: 'dr-2' },
        { k: 'dpi', t: 'DPI', max: 20 }, { k: 'telefono', t: 'Teléfono', max: 30 },
        { k: 'licencia_tipo', t: 'Tipo de licencia', tipo: 'select', texto: true, opciones: () => [['A', 'A · transporte pesado'], ['B', 'B · hasta 3.5 t'], ['C', 'C · vehículos livianos'], ['M', 'M · motocicleta'], ['E', 'E · maquinaria']] },
        { k: 'licencia_numero', t: 'No. de licencia', max: 30 }, { k: 'licencia_vence', t: 'Licencia vence', tipo: 'fecha' },
        { k: 'vehiculo_id', t: 'Vehículo asignado', tipo: 'select', opciones: (B) => B.vehiculos.map((v) => [v.id, `${v.codigo} · ${v.placa}`]) },
        { k: 'comision_pct', t: 'Comisión (%)', tipo: 'numero' }, { k: 'activo', t: 'Activo', tipo: 'check', def: true },
        { k: 'turno_desde', t: 'Turno desde', tipo: 'hora', n: true }, { k: 'turno_hasta', t: 'Turno hasta', tipo: 'hora', n: true },
        { k: 'habilidades', t: 'Habilidades especiales', tipo: 'multi', texto: true, n: true, ancho: 'dr-4', opciones: (_, x) => [...new Set(['MATERIALES PELIGROSOS', 'CADENA DE FRÍO', 'CARGA PESADA', 'MONTACARGAS', 'MANEJO DE EFECTIVO', 'PRIMEROS AUXILIOS', ...(x?.habilidades || [])])].map((h) => [h, h]) },
        { k: 'zonas_ids', t: 'Zonas en las que reparte', tipo: 'multi', n: true, ancho: 'dr-4', sin: 'Crea primero las zonas en «Zonas y sectores».', opciones: (B, x) => B.zonas.filter((z) => z.activo !== false || (x?.zonas_ids || []).includes(z.id)).map((z) => [z.id, z.nombre]) }],
      chip: chipAct,
      secciones: [
        { t: 'Identificación', icono: 'ti-id', campos: ['codigo', 'nombre', 'rol', 'dpi', 'telefono', 'comision_pct', 'activo'] },
        { t: 'Empleado y usuario', icono: 'ti-user-check', cols: 2, campos: ['empleado_id', 'perfil_id'] },
        { t: 'Licencia y vehículo', icono: 'ti-license', cols: 2, campos: ['licencia_tipo', 'licencia_numero', 'licencia_vence', 'vehiculo_id'] },
        { t: 'Turno y habilidades', icono: 'ti-clock-hour-8', cols: 2, n: true, campos: ['turno_desde', 'turno_hasta', 'habilidades'] },
        { t: 'Zonas asignadas', icono: 'ti-map-2', ancho: 2, n: true, campos: ['zonas_ids'] }],
      antes: (d) => { if ('turno_desde' in d) parHoras(d, 'turno_desde', 'turno_hasta', 'Turno'); if (d.empleado_id) { const e = empleados.find((x) => x.id === d.empleado_id); if (e && !d.dpi) d.dpi = e.dpi || null; } },
      // Usuarios y empleados de la empresa para las listas.
      alCargar: async (c) => {
        const [u, e] = await Promise.all([c.sb.from('perfiles').select('id, usuario, nombre').order('usuario'),
          c.sb.from('nom_empleados').select('id, codigo, persona_id, personas(nombres, apellidos, dpi)').eq('localidad_id', c.sel.loc).eq('estado', 'ACTIVO').order('codigo')]);
        usuarios = u.data || [];
        empleados = (e.data || []).map((x) => ({ id: x.id, dpi: x.personas?.dpi, txt: `${x.codigo} · ${[x.personas?.nombres, x.personas?.apellidos].filter(Boolean).join(' ')}` }));
      }
    });
  };

  // ---------------- Puntos de entrega y georreferencia ----------------
  window.PANTALLAS['dr-puntos'] = (cont) => {
    let clientes = [], excluidos = new Set();
    catalogo(cont, {
      titulo: 'Puntos de entrega y georreferencia', singular: 'punto de entrega', icono: 'ti-map-pin', tabla: 'dr_puntos', orden: 'nombre', editaUsuario: true, bloques: true, mapa: true, script: { n: 632, campo: 'prioridad' },
      ayuda: 'Lugares donde se entrega a cada cliente (uno puede tener varios). La ubicación se toma con el celular en el lugar («Tomar ubicación aquí») o se marca con un clic en el mapa. Sin ubicación, la ruta los ordena por zona.',
      titular: (x) => x.nombre,
      kpis: (fs) => { const g = fs.filter(conGps).length; return [['Puntos', fs.length], ['Con ubicación', `${g} de ${fs.length}`, g === fs.length ? 'ec-fin' : ''], ['Sin ubicación', fs.length - g, fs.length - g ? 'ec-alerta' : '']]; },
      columnas: [['Cliente / punto', (x) => esc(x.nombre)], ['GPS', (x) => (conGps(x) ? `<span class="dr-ok"><i class="ti ti-map-pin-check" aria-hidden="true"></i> ±${Math.round(num(x.precision_m)) || '?'} m</span>` : '<span class="dr-ambar"><i class="ti ti-map-pin-off" aria-hidden="true"></i> falta</span>')], ['Recibe', (x) => esc(horario(x.horario_desde, x.horario_hasta))], ['Prioridad', (x) => (x.prioridad === 'ALTA' ? '<b class="pc-rojo">ALTA</b>' : esc(x.prioridad || ''))],
        ['Dirección', (x) => esc(x.direccion || '')], ['Municipio', (x, B) => esc(nomMuni(B, x.municipio_id))], ['Zona', (x, B) => esc(B.zonas.find((z) => z.id === x.zona_id)?.nombre || x.zona || '')],
        ['Referencia', (x) => esc(x.referencia || '')]],
      chip: chipAct,
      resumen: (x, B) => `${meta([x.direccion, nomMuni(B, x.municipio_id)].filter(Boolean).join(' · '))}${dato('Recibe', esc([horario(x.horario_desde, x.horario_hasta), horario(x.horario2_desde, x.horario2_hasta)].filter(Boolean).join(' y ')))}${dato('Descarga', `${num(x.servicio_min ?? 10)} min`)}${dato('Prioridad', x.prioridad === 'ALTA' ? '<span class="pc-rojo">ALTA</span>' : esc(x.prioridad || ''))}`,
      buscar: (x) => `${x.nombre} ${x.direccion || ''} ${x.zona || ''} ${x.contacto || ''}`,
      nuevo: (B) => ({ activo: true, servicio_min: 10, prioridad: 'MEDIA', ...guatemala(B) }),
      botones: (ed) => (ed ? '<button type="button" class="boton secundario-sm" data-accion="importar" title="Crea un punto de entrega por cada cliente activo que aún no tiene"><i class="ti ti-users-plus" aria-hidden="true"></i> Desde clientes</button>' : ''),
      campos: [{ k: 'cliente_id', t: 'Cliente', tipo: 'select', opciones: (_, x) => clientes.filter((c) => !excluidos.has(c.id) || c.id === x?.cliente_id).map((c) => [c.id, `${c.codigo} · ${c.nombre}`]), ancho: 'dr-2' },
        { k: 'nombre', t: 'Nombre del punto', req: true, max: 150, ancho: 'dr-2' }, { k: 'direccion', t: 'Dirección', max: 250, ancho: 'dr-2' }, { k: 'referencia', t: 'Referencia', max: 200, ph: 'Frente al parque, portón verde', ancho: 'dr-2' },
        { k: 'departamento_id', t: 'Departamento', tipo: 'select', opciones: deptoOps, ancho: 'dr-2' }, { k: 'municipio_id', t: 'Municipio', tipo: 'select', opciones: muniOps, ancho: 'dr-2' }, { k: 'zona', t: 'Zona', max: 30, ph: '7', ancho: 'dr-2' },
        { k: 'zona_id', t: 'Zona de distribución', tipo: 'select', opciones: (B) => B.zonas.map((z) => [z.id, `${z.codigo} · ${z.nombre}`]), ancho: 'dr-2' },
        { k: 'latitud', t: 'Latitud', tipo: 'numero', nulo: true }, { k: 'longitud', t: 'Longitud', tipo: 'numero', nulo: true },
        { k: 'contacto', t: 'Contacto', max: 80 }, { k: 'telefono', t: 'Teléfono', max: 30 },
        { k: 'horario_desde', t: 'Recibe desde', tipo: 'hora' }, { k: 'horario_hasta', t: 'Recibe hasta', tipo: 'hora' }, { k: 'servicio_min', t: 'Minutos de descarga', tipo: 'numero', def: 10, ayuda: 'Tiempo promedio para descargar y entregar; se usa al calcular el tiempo de la ruta.' },
        { k: 'horario2_desde', t: 'También desde', tipo: 'hora', n: true, ayuda: 'Segundo horario del día, si cierra al mediodía.' }, { k: 'horario2_hasta', t: 'También hasta', tipo: 'hora', n: true },
        { k: 'tipo_acceso', t: 'Tipo de acceso', tipo: 'select', texto: true, n: true, opciones: () => ['MUELLE', 'CALLE AMPLIA', 'CALLE ESTRECHA', 'PARQUEO', 'SÓTANO', 'GARITA', 'OTRO'].map((x) => [x, x]) },
        { k: 'prioridad', t: 'Prioridad', tipo: 'select', texto: true, vacio: false, n: true, opciones: () => ['ALTA', 'MEDIA', 'BAJA'].map((x) => [x, x]) },
        { k: 'activo', t: 'Activo', tipo: 'check', def: true }],
      secciones: [
        { t: 'Cliente y lugar', icono: 'ti-map-pin', campos: ['cliente_id', 'nombre', 'direccion', 'referencia', 'departamento_id', 'municipio_id', 'zona', 'zona_id'] },
        { t: 'Recepción', icono: 'ti-clock', campos: ['horario_desde', 'horario_hasta', 'horario2_desde', 'horario2_hasta', 'servicio_min', 'tipo_acceso', 'prioridad', 'activo'] },
        { t: 'Contacto y coordenadas', icono: 'ti-gps', ancho: 2, campos: ['contacto', 'telefono', 'latitud', 'longitud'] }],
      cascada: (form, B) => cascadaGeo(form, B),
      alCargar: async (c) => { excluidos = await sinRuta(c); clientes = await leerTodo(() => c.sb.from('clientes').select('id, codigo, nombre, direccion, departamento_id, municipio_id, contacto, telefono, estado').eq('localidad_id', c.sel.loc).order('nombre')).catch(() => []); },
      extraFicha: (x, B, ed) => `<div class="dr-geo">${ed ? `<button type="button" class="boton secundario-sm" data-accion="aqui"><i class="ti ti-current-location" aria-hidden="true"></i> Tomar ubicación aquí</button>
        <span class="tk-tenue">o haz clic en el mapa para marcar el lugar</span>` : ''}<span class="dr-geo-info tk-tenue">${conGps(x) ? `Ubicado ${x.georef_por ? `por ${esc(x.georef_por)} ` : ''}${x.georef_en ? horaGt(x.georef_en) : ''}` : ''}</span></div><div class="dr-mapa dr-mapa-ficha"></div>`,
      antes: (d, B, actual) => {
        if ((d.latitud == null) !== (d.longitud == null)) throw new Error('Escribe la latitud y la longitud, o deja ambas vacías.');
        if ('horario2_desde' in d) parHoras(d, 'horario2_desde', 'horario2_hasta', 'Segundo horario');
        if (d.latitud != null && (num(d.latitud) !== num(actual?.latitud) || num(d.longitud) !== num(actual?.longitud))) { d.georef_en = new Date().toISOString(); d.georef_por = (window.FIN.perfil()?.usuario || '').toUpperCase(); if (d.precision_m == null && !actual?.precision_m) d.precision_m = null; }
        if (d.cliente_id && !d.nombre) d.nombre = clientes.find((c) => c.id === d.cliente_id)?.nombre;
      },
      alPintar: async (c, x, B, ed) => {
        const el = c.pDet.querySelector('.dr-mapa-ficha'); if (!el) return;
        try {
          const L = await leaflet(); const m = await mapa(el, { centro: conGps(x) ? [num(x.latitud), num(x.longitud)] : GUATE, zoom: conGps(x) ? 16 : 11 });
          let mk = conGps(x) ? marcador(L, [num(x.latitud), num(x.longitud)], '●', { titulo: x.nombre }).addTo(m) : null;
          if (ed) m.on('click', (ev) => {
            const f = c.pDet.querySelector('.dr-ficha'); f.elements.latitud.value = ev.latlng.lat.toFixed(7); f.elements.longitud.value = ev.latlng.lng.toFixed(7);
            if (mk) mk.remove(); mk = marcador(L, ev.latlng, '●').addTo(m);
            c.pDet.querySelector('.dr-geo-info').textContent = 'Ubicación marcada en el mapa: pulsa Guardar.';
          });
        } catch (e) { el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; }
      },
      accion: async (a, e, { ctx: c, actual, recargar }) => {
        if (a === 'aqui') {
          const info = c.pDet.querySelector('.dr-geo-info'); info.textContent = 'Tomando la ubicación…';
          try {
            const u = await ubicacion();
            const f = c.pDet.querySelector('.dr-ficha'); f.elements.latitud.value = u.lat.toFixed(7); f.elements.longitud.value = u.lng.toFixed(7);
            info.textContent = `Ubicación tomada (±${Math.round(u.precision)} m): pulsa Guardar.`;
            if (actual?.id) { await c.sb.from('dr_puntos').update({ latitud: u.lat, longitud: u.lng, precision_m: r2(u.precision), georef_en: new Date().toISOString(), georef_por: (window.FIN.perfil()?.usuario || '').toUpperCase() }).eq('id', actual.id); aviso(`Ubicación guardada (±${Math.round(u.precision)} m)`); return recargar(actual.id); }
          } catch (x) { info.textContent = x.message; }
          return null;
        }
        if (a === 'importar') {
          const { data: ya } = await c.sb.from('dr_puntos').select('cliente_id').eq('localidad_id', c.sel.loc).not('cliente_id', 'is', null);
          const tiene = new Set((ya || []).map((x) => x.cliente_id));
          const nuevos = clientes.filter((x) => x.estado !== 'INACTIVO' && !excluidos.has(x.id) && !tiene.has(x.id));
          if (!nuevos.length) return aviso('Todos los clientes activos que aplican ruta ya tienen su punto de entrega');
          if (!confirm(`¿Crear ${nuevos.length} punto(s) de entrega con la dirección de los clientes?`)) return null;
          for (let i = 0; i < nuevos.length; i += 200) {
            const r = await c.sb.from('dr_puntos').insert(nuevos.slice(i, i + 200).map((x) => ({ organizacion_id: c.sel.org, localidad_id: c.sel.loc, cliente_id: x.id, nombre: x.nombre, direccion: x.direccion || null, departamento_id: x.departamento_id || null, municipio_id: x.municipio_id || null, contacto: x.contacto || null, telefono: x.telefono || null })));
            if (r.error) return aviso(err(r.error));
          }
          aviso(`${nuevos.length} punto(s) de entrega creados`); return recargar();
        }
        return undefined;
      }
    });
  };

  // ---------------- Diseño de rutas ----------------
  window.PANTALLAS['dr-rutas'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Diseño de rutas', icono: 'ti-route', clase: 'bk-movimientos bm-solo cx-rep dr-rutas', grupo: 'Distribución y Rutas · Operación' });
    const { sb } = ctx;
    let B = null, rutas = [], puntos = [], excluidos = new Set(), ia = new Map(), guardadas = '', calculando = false, actual = null, paradas = [], nueva = false, kmAntes = null, filtroZona = '', buscarP = '', agregando = false, verAvisos = false, arrastra = null, mapaEl = null, G = { geocercas: [], galon: 0 };
    const R = () => window.DR.reglas;
    const ed = () => ctx.admin;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-route'); return; }
      try {
        B = await base(ctx);
        const [r, p, x] = await Promise.all([sb.from('dr_rutas').select('*').eq('localidad_id', ctx.sel.loc).order('codigo'),
          leerTodo(() => sb.from('dr_puntos').select('*').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('nombre')), sinRuta(ctx)]);
        if (r.error) throw r.error;
        rutas = r.data || []; puntos = p; excluidos = x; G = await R().cargar(ctx);
        ia = G.ia;
      } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      await abrir(rutas.find((x) => x.id === id) || rutas[0] || null);
    }
    function pintarFiltros() {
      ctx.filtros(`<label class="campo"><span>Ruta</span><select name="ruta">${nueva ? '<option value="" selected>Ruta nueva</option>' : ''}${rutas.map((r) => `<option value="${r.id}" ${actual?.id === r.id && !nueva ? 'selected' : ''}>${esc(`${r.codigo} · ${r.nombre}`)}</option>`).join('')}</select></label>`,
        `${ed() ? (nueva ? '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>' : '<button type="button" class="boton secundario-sm" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Nueva ruta</button>') : ''}
         <button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>
         ${ed() && (nueva || actual) ? '<button type="button" class="boton primario-sm" data-accion="guardar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar ruta</button>' : ''}`);
    }
    async function abrir(r) {
      actual = r; nueva = false; agregando = false; verAvisos = false; paradas = []; kmAntes = null; ctx.pDet.querySelector('.dr-ruta')?.remove();
      if (r) {
        const { data } = await sb.from('dr_ruta_puntos').select('punto_id, orden').eq('ruta_id', r.id).order('orden');
        paradas = (data || []).map((x) => puntos.find((p) => p.id === x.punto_id)).filter(Boolean);
      }
      guardadas = huella();
      pintarFiltros(); pintar();
    }
    const bodegaDe = () => B.bodegas.find((b) => b.id === Number(ctx.pDet.querySelector('[name=bodega_id]')?.value || (nueva ? nuevaTmp : actual)?.bodega_id));
    const origen = () => { const b = bodegaDe(); return conGps(b) ? pt(b) : null; };
    const regresa = () => ctx.pDet.querySelector('[name=regresa_a_bodega]')?.checked ?? actual?.regresa_a_bodega ?? true;
    const huella = () => `${actual?.bodega_id || 0}|${actual?.regresa_a_bodega !== false}|${paradas.map((p) => p.id).join()}`;
    // Tiempo de un punto al siguiente (IA si ya se calculó; si no, por distancia) y hora de llegada desde la salida de la bodega.
    function tramos(ps = paradas) {
      const b = bodegaDe(), v = (k) => { const x = ctx.pDet.querySelector(`[name=${k}]`); return x ? x.value : (nueva ? nuevaTmp : actual)?.[k]; }, pers = (id) => B.ruteros.find((x) => String(x.id) === String(id || ''));
      return R().evaluar({ origen: origen(), paradas: ps, regresa: regresa(), salida: v('hora_salida') || '07:00', minutos: R().minutosIa(ia, b?.id), ...reglas(),
        personal: [pers(v('piloto_id')), pers(v('ayudante_id'))], zona_id: v('zona_id') });
    }
    // Vehículo, días y geocercas que se toman en cuenta al ordenar y revisar la ruta.
    function reglas() {
      const v = (k) => { const x = ctx.pDet.querySelector(`[name=${k}]`); return x ? x.value : (nueva ? nuevaTmp : actual)?.[k]; }, f = ctx.pDet.querySelector('.dr-ruta');
      return { vehiculo: B.vehiculos.find((x) => String(x.id) === String(v('vehiculo_id') || '')), dias: f ? [...f.querySelectorAll('[name=dia]:checked')].map((x) => x.value) : (nueva ? nuevaTmp : actual)?.dias || [], geocercas: G.geocercas, galon: G.galon };
    }
    function medidas() {
      const g = paradas.filter(conGps).map((p) => ({ ...pt(p), servicio_min: p.servicio_min }));
      return { km: r2(largo(origen(), g, regresa())), min: tramos().total, sinGps: paradas.length - g.length };
    }
    function pintar() {
      const r = nueva ? nuevaTmp || { codigo: `R${String(rutas.length + 1).padStart(2, '0')}`, nombre: '', dias: [], hora_salida: '07:00', regresa_a_bodega: true, color: '#2f6fd6' } : actual;
      if (!r) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="ck-elige"><i class="ti ti-route" aria-hidden="true"></i> No hay rutas.${ed() ? ' Crea la primera con «Nueva ruta».' : ''}</p></div>`; return; }
      const dis = ed() ? '' : 'disabled', m = medidas(), T = tramos(), tr = (x) => `<span class="drr-min" title="${esc(x.nota || 'Calculado por la distancia a 25 km/h')}">${x.ia ? '<i class="ti ti-sparkles" aria-hidden="true"></i> ' : ''}${x.min} min</span><time>${x.llega}</time>`;
      const asignados = new Set(paradas.map((p) => p.id));
      const q = buscarP.trim().toLowerCase();
      const libres = puntos.filter((p) => !asignados.has(p.id) && !excluidos.has(p.cliente_id) && (!filtroZona || String(p.zona_id) === filtroZona) && (!q || `${p.nombre} ${p.direccion || ''} ${p.zona || ''}`.toLowerCase().includes(q))).slice(0, 300);
      const opt = (lista, v) => `<option value=""></option>${lista.map(([id, t]) => `<option value="${id}" ${String(v ?? '') === String(id) ? 'selected' : ''}>${esc(t)}</option>`).join('')}`;
      const op = (n, et, lista, v, extra = '') => `<label class="campo"><span>${et}</span><select name="${n}" ${dis}>${opt(lista, v)}</select></label>${extra}`, activos = B.ruteros.filter((x) => x.activo).map((x) => [x.id, x.nombre]);
      const chk = (n, et, v) => `<label class="pc-check"><input type="checkbox" name="${n}" ${v !== false ? 'checked' : ''} ${dis}> ${et}</label>`, posLista = ctx.pDet.querySelector('.dr-libres')?.scrollTop || 0;
      ctx.pDet.innerHTML = `<form class="bm-form cx-form cl-clasico dr-ruta" style="--c:${esc(r.color || '#2f6fd6')}" novalidate>
        <p class="modal-error tk-error" role="alert"></p>
        <div class="drr-g">
          <section class="drr-datos">
            <label class="campo drr-1"><span>Código *</span><input name="codigo" value="${esc(r.codigo || '')}" maxlength="12" ${dis}></label>
            <label class="campo drr-1"><span>Color</span><input type="color" name="color" value="${esc(r.color || '#2f6fd6')}" ${dis}></label>
            <label class="campo"><span>Nombre *</span><input name="nombre" value="${esc(r.nombre || '')}" maxlength="80" placeholder="Zona 10-14 mañana" ${dis}></label>
            ${op('zona_id', 'Zona', B.zonas.map((z) => [z.id, `${z.codigo} · ${z.nombre}`]), r.zona_id)}
            ${op('bodega_id', 'Bodega de salida *', B.bodegas.filter((b) => !B.vehiculos.some((v) => v.bodega_id === b.id)).map((b) => [b.id, `${b.codigo} · ${b.nombre}${conGps(b) ? '' : ' (sin ubicar)'}`]), r.bodega_id, !ed() || conGps(bodegaDe()) ? '' : '<button type="button" class="boton secundario-sm" data-accion="ubicar-bodega" title="Haz clic en el mapa donde está la bodega"><i class="ti ti-building-warehouse" aria-hidden="true"></i> Ubicar la bodega</button>')}
            ${op('vehiculo_id', 'Vehículo', B.vehiculos.filter((v) => v.estado !== 'INACTIVO').map((v) => [v.id, `${v.codigo} · ${v.placa}`]), r.vehiculo_id)}
            ${op('piloto_id', 'Piloto', activos, r.piloto_id)}${op('ayudante_id', 'Ayudante', activos, r.ayudante_id)}
            <div class="campo drr-dias" role="group" aria-label="Días de visita"><span>Días de visita</span><div>${DIAS.map(([k, t]) => `<label><input type="checkbox" name="dia" value="${k}" ${(r.dias || []).includes(k) ? 'checked' : ''} ${dis}><span>${t}</span></label>`).join('')}</div></div>
            <label class="campo drr-1"><span>Hora de salida</span><input type="time" name="hora_salida" value="${esc(String(r.hora_salida || '07:00').slice(0, 5))}" ${dis}></label>
            <div class="drr-1 drr-chk">${chk('activo', 'Activa', r.activo)}</div>
            ${chk('regresa_a_bodega', 'Regresa a la bodega', r.regresa_a_bodega)}
            ${ed() && !nueva ? '<button type="button" class="drr-eliminar" data-accion="quitar-ruta"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar ruta</button>' : ''}
          </section>
          <section class="drr-centro">
            <div class="ec-kpis">${kpi('Paradas', paradas.length)}${kpi('Distancia estimada', `${fmt.monto(m.km)} km`)}${kpi('Tiempo estimado', horas(m.min))}${kpi(T.vuelta ? 'Regreso a la bodega' : 'Última llegada', T.vuelta?.llega || T.ls.at(-1)?.llega || '—')}
              ${T.costo.total ? `<div class="ec-kpi" title="${esc(R().detalle(T.costo))}"><small>Costo estimado</small><b>Q ${fmt.monto(T.costo.total)}</b></div>` : ''}
              ${paradas.length ? `<button type="button" class="ec-kpi drr-kpi ${T.avisos.some((x) => x.grave) ? 'ec-alerta' : ''}" data-accion="avisos" aria-expanded="${verAvisos}"><small>Avisos</small><b>${T.avisos.length} <i class="ti ti-chevron-down" aria-hidden="true"></i></b></button>` : ''}
              ${m.sinGps ? kpi('Sin ubicación', m.sinGps, 'ec-alerta') : ''}${kmAntes != null && kmAntes - m.km > 0.05 ? kpi('Ahorro de la optimización', `${fmt.monto(kmAntes - m.km)} km`, 'ec-fin') : ''}</div>
            <div class="drr-mapa"><div class="dr-mapa dr-mapa-ruta"></div>
              ${verAvisos ? `<div class="drr-agregar drr-avisos" role="dialog" aria-label="Avisos de la ruta"><header><b>Avisos de la ruta</b><button type="button" class="icono-boton" data-accion="avisos" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>${R().lista(T)}</div>` : ''}
              ${ed() && agregando ? `<div class="drr-agregar" role="dialog" aria-label="Agregar clientes"><header><b>Agregar clientes</b><button type="button" class="icono-boton" data-accion="agregar" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
                <input type="search" name="buscar_p" value="${esc(buscarP)}" placeholder="Buscar cliente…" autocomplete="off"><div><select name="filtro_zona" aria-label="Zona"><option value="">Todas las zonas</option>${B.zonas.map((z) => `<option value="${z.id}" ${filtroZona === String(z.id) ? 'selected' : ''}>${esc(z.nombre)}</option>`).join('')}</select><button type="button" class="boton secundario-sm" data-accion="todos" title="Agrega todos los de la lista">Todos</button></div>
                <ul class="dr-libres">${libres.map((p) => `<li><button type="button" data-agregar="${p.id}"><i class="ti ti-plus" aria-hidden="true"></i><span>${esc(p.nombre)}</span><small>${esc(p.zona ? `zona ${p.zona}` : nomMuni(B, p.municipio_id))}</small></button></li>`).join('') || '<li class="tk-tenue">No hay más puntos con ese filtro.</li>'}</ul></div>` : ''}</div>
          </section>
          <section class="drr-it">
            <header><h3>Itinerario</h3>${ed() ? `<button type="button" class="boton secundario-sm" data-accion="agregar" aria-expanded="${agregando}"><i class="ti ti-plus" aria-hidden="true"></i> Agregar clientes</button>` : ''}</header>
            <div class="drr-fijo"><i class="ti ti-building-warehouse" aria-hidden="true"></i><span>Salida de la bodega</span><time>${esc(String(ctx.pDet.querySelector('[name=hora_salida]')?.value || r.hora_salida || '07:00').slice(0, 5))}</time></div>
            <ol>${paradas.map((p, i) => `<li data-i="${i}" ${ed() ? 'draggable="true"' : ''}><b>${i + 1}</b><span class="drr-nom"><span title="${esc(p.nombre)}">${R().icono(T.ls[i].avisos)}${p.prioridad === 'ALTA' ? '<i class="ti ti-flag pc-rojo" role="img" aria-label="Prioridad alta" title="Prioridad alta"></i> ' : ''}${esc(p.nombre)}</span><small>${conGps(p) ? '' : '<span class="dr-ambar">Sin ubicación</span> · '}${T.ls[i].espera ? `<span class="dr-ambar">Espera ${T.ls[i].espera} min</span> · ` : ''}${excluidos.has(p.cliente_id) ? '<span class="dr-ambar" title="El cliente tiene desmarcado «Aplica Ruta»">No aplica ruta</span> · ' : ''}${esc([p.direccion, p.zona ? `zona ${p.zona}` : ''].filter(Boolean).join(' · '))}</small></span>${tr(T.ls[i])}
              ${ed() ? `<span class="drr-acc"><button type="button" class="icono-boton" data-subir="${i}" aria-label="Subir"><i class="ti ti-chevron-up" aria-hidden="true"></i></button><button type="button" class="icono-boton" data-bajar="${i}" aria-label="Bajar"><i class="ti ti-chevron-down" aria-hidden="true"></i></button><button type="button" class="icono-boton" data-quitar="${i}" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button></span>` : ''}</li>`).join('') || '<li class="drr-vacio">Agrega los puntos de entrega de la ruta.</li>'}</ol>
            ${T.vuelta ? `<div class="drr-fijo"><i class="ti ti-building-warehouse" aria-hidden="true"></i><span>Regreso a la bodega</span>${tr(T.vuelta)}</div>` : ''}
            ${ed() ? `<footer><button type="button" class="boton secundario-sm" data-accion="optimizar" title="Ordena las paradas para tardar menos, respetando horarios, prioridad, zonas rojas, restricciones y peajes"><i class="ti ti-route" aria-hidden="true"></i> Optimizar recorrido</button>
              ${nueva || !paradas.length ? '' : `<button type="button" class="boton secundario-sm" data-accion="tiempos-ia" title="Estima con IA los minutos de un punto a otro según la hora y el día" ${calculando ? 'disabled' : ''}><i class="ti ${calculando ? 'ti-loader-2 mm-gira' : 'ti-sparkles'}" aria-hidden="true"></i> ${calculando ? 'Calculando… (1 a 2 min)' : 'Tiempos con IA'}</button>`}</footer>` : ''}
          </section>
        </div>
      </form>`;
      const ol = ctx.pDet.querySelector('.drr-it ol'), lista = ctx.pDet.querySelector('.dr-libres'); if (lista) lista.scrollTop = posLista;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      // Si las paradas no caben con su dirección, cada una pasa a ocupar una sola línea.
      if (ol.scrollHeight > ol.clientHeight + 1) ol.classList.add('drr-compacto');
      dibujar();
    }
    let ubicandoBodega = false, nuevaTmp = null;
    async function dibujar() {
      const el = ctx.pDet.querySelector('.dr-mapa-ruta'); if (!el) return;
      mapaEl = el;
      try {
        const L = await leaflet();
        const o = origen(), color = ctx.pDet.querySelector('[name=color]')?.value || '#2f6fd6';
        const m = await mapa(el, { centro: o ? [o.lat, o.lng] : GUATE, zoom: 12 });
        const capas = [];
        R().capas(L, m, G.geocercas);
        if (o) capas.push(marcador(L, [o.lat, o.lng], 'B', { bodega: true, color: '#d9480f', titulo: bodegaDe()?.nombre }).addTo(m));
        const linea = [];
        if (o) linea.push([o.lat, o.lng]);
        paradas.forEach((p, i) => { if (!conGps(p)) return; const ll = [num(p.latitud), num(p.longitud)]; linea.push(ll); capas.push(marcador(L, ll, i + 1, { color, titulo: p.nombre }).bindPopup(`<b>${i + 1}. ${esc(p.nombre)}</b><br>${esc(p.direccion || '')}`).addTo(m)); });
        if (o && regresa() && linea.length > 1) linea.push([o.lat, o.lng]);
        if (linea.length > 1) L.polyline(linea, { color, weight: 4, opacity: 0.8 }).addTo(m);
        if (capas.length > 1) m.fitBounds(L.featureGroup(capas).getBounds().pad(0.15));
        m.on('click', async (ev) => {
          if (!ubicandoBodega) return;
          ubicandoBodega = false; el.classList.remove('dr-apuntar');
          const b = bodegaDe(); if (!b) return aviso('Elige la bodega de salida');
          const { error } = await sb.from('bodegas').update({ latitud: Number(ev.latlng.lat.toFixed(7)), longitud: Number(ev.latlng.lng.toFixed(7)) }).eq('id', b.id);
          if (error) return aviso(/latitud/.test(error.message) ? 'Falta instalar el script 454 en Supabase.' : err(error));
          b.latitud = ev.latlng.lat; b.longitud = ev.latlng.lng; aviso(`Bodega ${b.nombre} ubicada`); leerForm(); pintar();
        });
      } catch (e) { el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; }
    }
    // Conserva lo escrito en el encabezado al repintar.
    function leerForm() {
      const f = ctx.pDet.querySelector('.dr-ruta'); if (!f) return;
      const el = f.elements, n = (k) => Number(el[k].value) || null;
      const base0 = nueva ? {} : actual;
      const d = { codigo: el.codigo.value.trim().toUpperCase(), nombre: el.nombre.value.trim().toUpperCase(), zona_id: n('zona_id'), bodega_id: n('bodega_id'), vehiculo_id: n('vehiculo_id'), piloto_id: n('piloto_id'), ayudante_id: n('ayudante_id'),
        dias: [...f.querySelectorAll('[name=dia]:checked')].map((x) => x.value), hora_salida: el.hora_salida.value || '07:00', color: el.color.value, regresa_a_bodega: el.regresa_a_bodega.checked, activo: el.activo.checked };
      if (nueva) { nuevaTmp = d; } else Object.assign(base0, d);
      return d;
    }
    async function guardar() {
      const d = leerForm(), error = ctx.pDet.querySelector('.modal-error');
      if (!d.codigo || !d.nombre) { error.textContent = 'Escribe el código y el nombre de la ruta.'; return; }
      if (!d.bodega_id) { error.textContent = 'Elige la bodega de salida.'; return; }
      const m = medidas();
      const datos = { ...d, distancia_km: m.km, tiempo_min: m.min, ...(kmAntes != null ? { optimizada_en: new Date().toISOString() } : {}) };
      const r = nueva ? await sb.from('dr_rutas').insert({ ...datos, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc }).select('*').single() : await sb.from('dr_rutas').update(datos).eq('id', actual.id).select('*').single();
      if (r.error) { error.textContent = /duplicate|unique/i.test(r.error.message) ? 'Ya existe una ruta con ese código.' : err(r.error); return; }
      const id = r.data.id;
      const del = await sb.from('dr_ruta_puntos').delete().eq('ruta_id', id); if (del.error) { error.textContent = err(del.error); return; }
      if (paradas.length) { const ins = await sb.from('dr_ruta_puntos').insert(paradas.map((p, i) => ({ ruta_id: id, punto_id: p.id, orden: i + 1 }))); if (ins.error) { error.textContent = err(ins.error); return; } }
      aviso(`Ruta ${d.codigo} guardada · ${paradas.length} parada(s) · ${fmt.monto(m.km)} km`);
      await cargar(id);
    }
    function exportar(formato) {
      if (!actual) return aviso('Elige una ruta');
      const m = medidas(), b = bodegaDe();
      const T = tramos(); let acum = 0;
      const filas = paradas.map((p, i) => {
        const x = T.ls[i]; acum += x.km;
        return { valores: [i + 1, p.nombre, p.direccion || '', p.zona || '', nomMuni(B, p.municipio_id), r2(x.km), r2(acum), x.min || '', x.min ? x.llega : '', p.telefono || '', x.avisos.map(R().frase).join('. ')] };
      });
      salida(formato, { titulo: `Ruta ${actual.codigo} · ${actual.nombre}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Ruta', archivo: `ruta_${actual.codigo}`,
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Salida: ${b ? `${b.codigo} · ${b.nombre}` : '—'} a las ${String(actual.hora_salida || '').slice(0, 5)}`, `Días: ${(actual.dias || []).join(', ') || '—'}`, `Distancia estimada: ${fmt.monto(m.km)} km · tiempo ${horas(m.min)}`, ...(T.costo.total ? [`Costo estimado: Q ${fmt.monto(T.costo.total)} (${R().detalle(T.costo)})`] : []), ...T.avisos.filter((x) => x.i == null).map((x) => `Aviso: ${R().frase(x)}`)],
        columnas: [col('No.', 'entero', 5), col('Cliente / punto', 'texto', 34), col('Dirección', 'texto', 34), col('Zona', 'texto', 7), col('Municipio', 'texto', 14), col('Km tramo', 'numero', 9), col('Km acum.', 'numero', 9), col('Min tramo', 'entero', 8), col('Llegada est.', 'texto', 9), col('Teléfono', 'texto', 12), col('Avisos', 'texto', 34)], filas });
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargar(null);
      if (e.target.name === 'ruta') return abrir(rutas.find((r) => String(r.id) === e.target.value));
      if (e.target.name === 'filtro_zona') { filtroZona = e.target.value; leerForm(); return pintar(); }
      if (['bodega_id', 'regresa_a_bodega', 'color', 'hora_salida', 'vehiculo_id', 'piloto_id', 'ayudante_id', 'zona_id', 'dia'].includes(e.target.name)) { leerForm(); return pintar(); }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar_p') { buscarP = e.target.value; leerForm(); pintar(); const i = ctx.pDet.querySelector('[name=buscar_p]'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); } });
    // Arrastrar una parada para cambiarla de lugar.
    const mover = (i, j) => { leerForm(); paradas.splice(j, 0, paradas.splice(i, 1)[0]); kmAntes = null; pintar(); };
    const fila = (e) => e.target.closest?.('.drr-it li[data-i]');
    cont.addEventListener('dragstart', (e) => { const li = fila(e); if (!li) return; arrastra = Number(li.dataset.i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); li.classList.add('drr-mueve'); });
    cont.addEventListener('dragover', (e) => { const li = fila(e); if (arrastra == null || !li) return; e.preventDefault(); cont.querySelectorAll('.drr-aqui').forEach((x) => x.classList.remove('drr-aqui')); li.classList.add('drr-aqui'); });
    cont.addEventListener('drop', (e) => { const li = fila(e); if (arrastra == null || !li) return; e.preventDefault(); const i = arrastra, j = Number(li.dataset.i); arrastra = null; if (i !== j) mover(i, j); });
    cont.addEventListener('dragend', () => { arrastra = null; cont.querySelectorAll('.drr-aqui, .drr-mueve').forEach((x) => x.classList.remove('drr-aqui', 'drr-mueve')); });
    const verAgregar = (si) => { leerForm(); agregando = si; if (si) verAvisos = false; pintar(); ctx.pDet.querySelector(si ? '[name=buscar_p]' : '[data-accion=agregar]')?.focus(); };
    cont.addEventListener('keydown', (e) => { if (e.key === 'Escape' && agregando) verAgregar(false); else if (e.key === 'Escape' && verAvisos) { leerForm(); verAvisos = false; pintar(); } });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.dr-ruta')) { e.preventDefault(); guardar(); } });
    cont.addEventListener('click', async (e) => {
      const ag = e.target.closest('[data-agregar]'); if (ag) { leerForm(); paradas.push(puntos.find((p) => String(p.id) === ag.dataset.agregar)); kmAntes = null; return pintar(); }
      const sube = e.target.closest('[data-subir]'), baja = e.target.closest('[data-bajar]'), quita = e.target.closest('[data-quitar]');
      if (sube || baja || quita) {
        leerForm(); const i = Number((sube || baja || quita).dataset[sube ? 'subir' : baja ? 'bajar' : 'quitar']);
        if (quita) paradas.splice(i, 1); else { const j = sube ? i - 1 : i + 1; if (j >= 0 && j < paradas.length) [paradas[i], paradas[j]] = [paradas[j], paradas[i]]; }
        kmAntes = null; return pintar();
      }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nueva') { nueva = true; nuevaTmp = null; paradas = []; kmAntes = null; agregando = false; ctx.pDet.querySelector('.dr-ruta')?.remove(); pintarFiltros(); return pintar(); }
      if (a === 'guardar') return guardar();
      if (a === 'agregar') return verAgregar(!agregando);
      if (a === 'avisos') { leerForm(); verAvisos = !verAvisos; if (verAvisos) agregando = false; pintar(); return ctx.pDet.querySelector('.drr-kpi')?.focus(); }
      if (a === 'cancelar') { nueva = false; return abrir(actual); }
      if (a === 'pdf' || a === 'excel') return exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
      if (a === 'todos') { leerForm(); const asig = new Set(paradas.map((p) => p.id)); const q = buscarP.trim().toLowerCase();
        paradas.push(...puntos.filter((p) => !asig.has(p.id) && !excluidos.has(p.cliente_id) && (!filtroZona || String(p.zona_id) === filtroZona) && (!q || `${p.nombre} ${p.direccion || ''} ${p.zona || ''}`.toLowerCase().includes(q)))); kmAntes = null; return pintar(); }
      if (a === 'ubicar-bodega') { if (!bodegaDe()) return aviso('Elige la bodega de salida'); ubicandoBodega = true; mapaEl?.classList.add('dr-apuntar'); return aviso('Haz clic en el mapa donde está la bodega'); }
      if (a === 'tiempos-ia') {
        leerForm(); if (calculando) return null;
        if (huella() !== guardadas) return aviso('Guarda la ruta antes de calcular sus tiempos');
        const id = actual.id; calculando = true; pintar();
        let msj; try { const d = await window.DR.tiemposRuta(sb, { accion: 'ia', ruta: id }); msj = `Tiempos calculados con IA: ${d.tramos} tramos`; } catch (x) { msj = x.message; }
        calculando = false; if (!cont.isConnected) return null;
        aviso(msj); return cargar();
      }
      if (a === 'optimizar') {
        leerForm();
        const con = paradas.filter(conGps), sin = paradas.filter((p) => !conGps(p));
        if (con.length < 2) return aviso('Se necesitan al menos dos puntos con ubicación para optimizar');
        const o = origen(); if (!o) aviso('La bodega no tiene ubicación: se optimiza desde la primera parada. Ubícala para un resultado exacto.');
        const T0 = tramos(), antes = paradas.map((p) => p.id).join(); kmAntes = medidas().km;
        const orden = R().optimizar({ origen: o, paradas: con, regresa: regresa(), salida: ctx.pDet.querySelector('[name=hora_salida]')?.value || '07:00', minutos: R().minutosIa(ia, bodegaDe()?.id), ...reglas() });
        // Los que no tienen ubicación van al final, agrupados por zona.
        sin.sort((x, y) => String(x.zona || '').localeCompare(String(y.zona || ''), 'es', { numeric: true }) || x.nombre.localeCompare(y.nombre));
        paradas = orden.concat(sin);
        pintar();
        if (antes === paradas.map((p) => p.id).join()) return aviso('El orden ya era el mejor');
        const ah = kmAntes - medidas().km, n0 = T0.avisos.length, n1 = tramos().avisos.length;
        return aviso(`Recorrido optimizado: ${fmt.monto(Math.abs(ah))} km ${ah >= 0 ? 'menos' : 'más, para cumplir horarios, prioridad y restricciones'}${n0 === n1 ? '' : ` · avisos: ${n0} → ${n1}`}. Pulsa «Guardar ruta».`);
      }
      if (a === 'quitar-ruta') {
        if (!confirm(`¿Eliminar la ruta ${actual.codigo} · ${actual.nombre}? No se puede deshacer (los viajes ya hechos se conservan).`)) return;
        const { error } = await sb.from('dr_rutas').delete().eq('id', actual.id);
        if (error) return aviso(/foreign key|violates/i.test(error.message) ? 'La ruta tiene viajes: márcala como inactiva en lugar de eliminarla.' : err(error));
        actual = null; aviso('Ruta eliminada'); return cargar(null);
      }
    });
    iniciar();
  };
})();
