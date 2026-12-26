// Distribución y Rutas · Registros › Datos operativos (script 633). Alimentan la planificación y los tiempos del recorrido.
//   Pedidos y órdenes de entrega: productos con peso, volumen, fragilidad y temperatura, y la fecha y hora comprometidas.
//   Disponibilidad diaria: asistencia de pilotos y ayudantes, y estado mecánico de cada vehículo.
//   Telemetría y GPS: recorrido, velocidad, combustible y avisos automáticos de cada vehículo; límites y conexión del equipo GPS.
//   Pruebas de entrega: firma, foto, códigos escaneados y horas de llegada, salida y sello, con su comprobante en PDF.
//   Bitácora de incidencias: lo que reporta el piloto, la oficina y el sistema.
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS, D = window.DR;
  const { montar, num, r2, cant, kpi, horaGt, err, aviso, empresaDe, leerTodo, falta, conGps, pt, km, col, salida, base } = D;
  window.PANTALLAS = window.PANTALLAS || {};
  const FALTA = 'Falta instalar el script 633 (Registros operativos) en Supabase.', GRUPO = 'Distribución y Rutas · Datos operativos';
  const sinScript = (ctx, e) => (/dr_(pedidos|pedido_lineas|productos|disponibilidad|telemetria_config|dispositivos|bitacora)\b|codigos_escaneados|combustible_pct|salida_en/.test(e?.message || '') ? (ctx.pDet.innerHTML = `<section class="panel"><p class="vacio">${FALTA}</p></section>`) : falta(ctx, e, FALTA));
  const nivel = (v) => ({ ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' }[v] || ''), NIVELES = [['ALTA', 'Alta'], ['MEDIA', 'Media'], ['BAJA', 'Baja']];
  const hora = (v) => (v ? horaGt(v).slice(-5) : ''), fecha = (v) => (v ? fmt.fechaDia(String(v).slice(0, 10)) : ''), h5 = (v) => String(v || '').slice(0, 5);
  const suma = (f, n) => { const d = new Date(`${f}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  // Inicio y fin del día en Guatemala (UTC-6 todo el año).
  const dia = (f) => [`${f}T00:00:00-06:00`, `${suma(f, 1)}T00:00:00-06:00`];
  const usuario = () => (window.FIN.perfil()?.usuario || window.FIN.perfil()?.nombre || '').toUpperCase();
  const opts = (ls, v, vacio) => `${vacio != null ? `<option value="">${vacio}</option>` : ''}${ls.map((x) => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(String(k))}" ${String(v ?? '') === String(k) ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}`;
  const bot = (a, icono, t, cls = 'secundario-sm', extra = '') => `<button type="button" class="boton ${cls}" data-accion="${a}" ${extra}><i class="ti ${icono}" aria-hidden="true"></i> ${t}</button>`;
  const EXPORTA = `${bot('pdf', 'ti-file-type-pdf', 'PDF')}${bot('excel', 'ti-file-spreadsheet', 'Excel')}`;
  const dato = (t, v) => `<span class="dr-dato"><small>${t}</small><b>${v || '—'}</b></span>`;
  const sec = (t, icono, html, cls = '') => `<fieldset class="dr-sec ${cls}"><legend><i class="ti ${icono}" aria-hidden="true"></i> ${t}</legend>${html}</fieldset>`;
  const chip = (t, c) => `<span class="dr-chip dr-ch-${c}">${esc(t)}</span>`;
  const campo = (t, html, cls = '') => `<label class="campo ${cls}"><span>${t}</span>${html}</label>`;
  const rango = (f) => `<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label>`;
  const malRango = (f) => !f.desde || !f.hasta || f.desde > f.hasta;
  const enLotes = async (ids, hacer) => { const out = []; for (let i = 0; i < ids.length; i += 200) out.push(...await leerTodo(() => hacer(ids.slice(i, i + 200)))); return out; };
  const nomR = (B, id) => B.ruteros.find((x) => x.id === id)?.nombre || '', placa = (B, id) => B.vehiculos.find((x) => x.id === id)?.placa || '';

  // Pantalla en bloques: lista arriba (con su propio desplazamiento) y la ficha del elegido debajo.
  function marco(cont, ctx, tabla, ficha) {
    const antes = ctx.pDet.querySelector('.dr-lista')?.scrollTop || 0;
    ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c"><div class="dr-cat-g">${tabla}${ficha}</div></div>`;
    window.CUENTAS_XLSX.ajustarAlto(cont); alto(ctx);
    const l = ctx.pDet.querySelector('.dr-lista'); if (!l) return;
    l.scrollTop = antes; const a = l.querySelector('tr.actual');
    if (a && (a.offsetTop + a.offsetHeight > l.scrollTop + l.clientHeight || a.offsetTop - 28 < l.scrollTop)) l.scrollTop = a.offsetTop - 28;
  }
  function alto(ctx) {
    const c = ctx.pDet.querySelector('.dr-cat-c'); if (!c) return;
    c.style.height = innerWidth < 1100 ? '' : `${Math.max(420, innerHeight - c.getBoundingClientRect().top - 14)}px`;
  }
  const lista = (cols, filas, vacio) => `<div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-lista"><table><thead><tr>${cols.map(([t, c]) => `<th class="${c || ''}">${t}</th>`).join('')}</tr></thead><tbody>${filas || `<tr><td colspan="${cols.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;
  const kpis = (ctx, ks) => { const k = ctx.pFil.querySelector('.dr-bloq-k'); if (k) k.innerHTML = ks.map(([t, v, c, d]) => kpi(t, v, c, d)).join(''); };
  const abrir = (cont, titulo, icono, clase = '', grupo = GRUPO) => {
    const ctx = montar(cont, { titulo, icono, clase: `bk-movimientos bm-solo cx-rep dr-bloq dr-reg ${clase}`, grupo });
    window.addEventListener('resize', () => { if (cont.isConnected) alto(ctx); }); return ctx;
  };
  // Mapa pequeño con un punto.
  async function mapaPunto(el, u) {
    if (!el) return;
    if (!u) { el.innerHTML = '<p class="tk-tenue dr-sin">Sin ubicación registrada.</p>'; return; }
    try { const L = await D.leaflet(); if (!el.isConnected) return; const m = await D.mapa(el, { centro: [u.lat, u.lng], zoom: 15 }); D.marcador(L, [u.lat, u.lng], '!', { color: '#c92a2a' }).addTo(m); } catch (e) { el.innerHTML = `<p class="tk-tenue dr-sin">${esc(e.message)}</p>`; }
  }

  // ===================== Pedidos y órdenes de entrega =====================
  const TEMP = ['AMBIENTE', 'FRESCO', 'REFRIGERADO', 'CONGELADO'];
  const EST_PED = { PENDIENTE: 'amb', PROGRAMADO: 'azul', ENTREGADO: 'ok', PARCIAL: 'amb', 'NO ENTREGADO': 'mal', ANULADO: 'gris' };
  window.PANTALLAS['dr-pedidos'] = function (cont) {
    const ctx = abrir(cont, 'Pedidos y órdenes de entrega', 'ti-clipboard-list'), { sb } = ctx;
    const f = { desde: suma(D.hoy(), -30), hasta: suma(D.hoy(), 30), estado: 'PENDIENTE', buscar: '' };
    let B = null, puntos = [], prods = [], fichas = new Map(), filas = [], viajes = [], actual = null, ed = null, marcados = new Set();
    const punto = (id) => puntos.find((p) => p.id === id), prod = (id) => prods.find((p) => p.id === id), sku = (p) => p?.codigo_producto || p?.codigo || '';
    const limite = (x) => new Date(`${x.entrega_fecha}T${h5(x.entrega_hasta)}:00-06:00`), tarde = (x) => ['PENDIENTE', 'PROGRAMADO'].includes(x.estado) && limite(x) < new Date();
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar(id = actual?.id) {
      marcados = new Set(); ed = null;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-clipboard-list'); return; }
      const loc = ctx.sel.loc;
      try {
        [B, puntos, prods] = await Promise.all([base(ctx), leerTodo(() => sb.from('dr_puntos').select('*').eq('localidad_id', loc).order('nombre').order('id')), leerTodo(() => sb.from('productos').select('id, codigo, codigo_producto, codigo_barras, nombre, estado').eq('localidad_id', loc).order('id'))]);
        fichas = new Map((await leerTodo(() => sb.from('dr_productos').select('*').eq('localidad_id', loc).order('producto_id'))).map((x) => [x.producto_id, x]));
      } catch (e) { ctx.filtros(''); return sinScript(ctx, e); }
      ctx.filtros(`${rango(f)}<label class="campo"><span>Estado</span><select name="estado">${opts([['PENDIENTE', 'Pendientes'], ['PROGRAMADO', 'Programados'], ['ENTREGADO', 'Entregados'], ['PARCIAL', 'Parciales'], ['NO ENTREGADO', 'No entregados'], ['ANULADO', 'Anulados'], ['', 'Todos']], f.estado)}</select></label>
        <label class="campo cx-prov"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="No., documento, cliente…" autocomplete="off"></label><div class="ec-kpis dr-bloq-k"></div>`, `${ctx.admin ? bot('nuevo', 'ti-plus', 'Nuevo', 'primario-sm') : ''}${EXPORTA}`);
      await consultar(id);
    }
    async function consultar(id = actual?.id) {
      if (malRango(f)) return aviso('Revisa las fechas: la inicial no puede ser posterior a la final.');
      const loc = ctx.sel.loc;
      try {
        filas = await leerTodo(() => { let q = sb.from('dr_pedidos').select('*, dr_viaje_paradas(viaje_id, dr_viajes(numero, fecha))').eq('localidad_id', loc).gte('entrega_fecha', f.desde).lte('entrega_fecha', f.hasta); if (f.estado) q = q.eq('estado', f.estado); return q.order('entrega_fecha').order('entrega_hasta').order('id'); });
        const v = await sb.from('dr_viajes').select('id, numero, fecha, vehiculo_id, ruta_id').eq('localidad_id', loc).in('estado', ['PLANIFICADO', 'CARGANDO']).order('fecha').order('numero'); viajes = v.data || [];
      } catch (e) { return sinScript(ctx, e); }
      marcados = new Set([...marcados].filter((x) => filas.some((y) => y.id === x && y.estado === 'PENDIENTE')));
      const x = filas.find((y) => y.id === id) || visibles()[0] || null; await elegir(x);
    }
    const visibles = () => { const q = f.buscar.trim().toLowerCase(); return filas.filter((x) => !q || `${x.numero} ${x.documento || ''} ${punto(x.punto_id)?.nombre || ''}`.toLowerCase().includes(q)); };
    async function elegir(x) {
      actual = x; ed = null;
      if (x) { const { data, error } = await sb.from('dr_pedido_lineas').select('*').eq('pedido_id', x.id).order('id'); if (error) aviso(err(error)); ed = { ...x, lineas: (data || []).map((l) => ({ ...l })) }; }
      pintar();
    }
    const nuevo = (extra = {}) => { actual = null; ed = { entrega_fecha: D.hoy(), entrega_hasta: '17:00', prioridad: 'MEDIA', lineas: [], ...extra }; pintar(); };
    const editable = () => ctx.admin && ed && (!ed.id || ed.estado === 'PENDIENTE');
    const viajeDe = (x) => x.dr_viaje_paradas?.dr_viajes;
    const horario = (x) => `${x.entrega_desde ? `${h5(x.entrega_desde)} a ` : ''}${h5(x.entrega_hasta)}`;
    const totales = (ls) => ls.reduce((t, l) => ({ peso: t.peso + num(l.cantidad) * num(l.peso_kg), vol: t.vol + num(l.cantidad) * num(l.volumen_m3) }), { peso: 0, vol: 0 });
    function pintar() {
      const ls = visibles(), h = D.hoy(), pend = filas.filter((x) => ['PENDIENTE', 'PROGRAMADO'].includes(x.estado)), atr = pend.filter(tarde).length;
      // Los pedidos de cada total; cada uno abre sus productos.
      const detL = (x) => async () => { const ps = await leerTodo(() => sb.from('dr_pedido_lineas').select('*, productos(codigo, codigo_producto, nombre)').eq('pedido_id', x.id).order('id'));
        return D.det.ventana(`Pedido ${x.numero}`, [['Producto', 'texto', (l) => `${sku(l.productos)} · ${l.productos?.nombre || ''}`], ['Cantidad', 'suma', (l) => num(l.cantidad)], ['Peso kg', 'suma', (l) => num(l.cantidad) * num(l.peso_kg)], ['Volumen m³', 'suma', (l) => num(l.cantidad) * num(l.volumen_m3)]], ps, { sub: [punto(x.punto_id)?.nombre, x.documento, fecha(x.entrega_fecha)].filter(Boolean).join(' · ') })(); };
      const detK = (t, xs) => D.det.ventana(t, [['Pedido', 'texto', (x) => String(x.numero)], ['Documento', 'texto', (x) => x.documento], ['Cliente', 'texto', (x) => punto(x.punto_id)?.nombre], ['Entrega', 'texto', (x) => fecha(x.entrega_fecha)], ['Horario', 'texto', horario], ['Peso kg', 'suma', (x) => num(x.peso_kg)], ['Volumen m³', 'suma', (x) => num(x.volumen_m3)], ['Estado', 'texto', (x) => D.det.legible(x.estado)]], xs, { abre: detL });
      kpis(ctx, [['Pedidos', filas.length, '', detK('Pedidos', filas)], ['Para hoy', pend.filter((x) => x.entrega_fecha === h).length, '', detK('Para hoy', pend.filter((x) => x.entrega_fecha === h))], ['Atrasados', atr, atr ? 'ec-alerta' : '', detK('Atrasados', pend.filter(tarde))], ['Peso', `${cant(r2(filas.reduce((t, x) => t + num(x.peso_kg), 0)))} kg`, '', detK('Peso', filas)]]);
      const elige = ctx.admin && filas.some((x) => x.estado === 'PENDIENTE');
      const tabla = lista([...(elige ? [['<input type="checkbox" data-todos aria-label="Elegir todos los pendientes">', 'dr-ck']] : []), ['No.', 'num'], ['Documento'], ['Cliente / punto'], ['Entrega'], ['Hora'], ['Prioridad'], ['Peso kg', 'num'], ['Volumen m³', 'num'], ['Temperatura'], ['Frágil'], ['Viaje'], ['Estado']],
        ls.map((x) => { const v = viajeDe(x); return `<tr class="dr-fila${x.id === actual?.id ? ' actual' : ''}" data-id="${x.id}">${elige ? `<td class="dr-ck">${x.estado === 'PENDIENTE' ? `<input type="checkbox" data-marca="${x.id}" ${marcados.has(x.id) ? 'checked' : ''} aria-label="Elegir pedido ${x.numero}">` : ''}</td>` : ''}<td class="num">${x.numero}</td><td>${esc(x.documento || '')}</td><td>${esc(punto(x.punto_id)?.nombre || '')}</td>
          <td class="${tarde(x) ? 'pc-rojo' : ''}">${fecha(x.entrega_fecha)}</td><td class="${tarde(x) ? 'pc-rojo' : ''}">${horario(x)}</td><td>${x.prioridad === 'ALTA' ? '<b class="pc-rojo">Alta</b>' : nivel(x.prioridad)}</td><td class="num">${cant(x.peso_kg)}</td><td class="num">${cant(x.volumen_m3)}</td><td>${esc(x.temperatura)}</td><td>${x.fragil ? 'Sí' : ''}</td><td>${v ? `No. ${v.numero} · ${fecha(v.fecha)}` : ''}</td><td>${chip(x.estado, EST_PED[x.estado])}</td></tr>`; }).join(''), filas.length ? 'Ninguno con ese filtro.' : 'No hay pedidos con esas fechas y estado.');
      marco(cont, ctx, tabla, ficha());
      totalizar();
    }
    function ficha() {
      const x = ed; if (!x) return `<form class="dr-ficha" novalidate><p class="ck-elige"><i class="ti ti-clipboard-list" aria-hidden="true"></i> Elige un pedido de la lista${ctx.admin ? ' o crea uno nuevo' : ''}.</p></form>`;
      const e = editable(), dis = e ? '' : 'disabled', p = punto(x.punto_id), fr = x.lineas.some((l) => l.fragil), v = x.id ? viajeDe(x) : null;
      const acc = !ctx.admin ? '' : `<div class="dr-ficha-acc">${x.id && x.estado === 'PENDIENTE' ? bot('anular', 'ti-ban', 'Anular') : ''}${x.estado === 'ANULADO' ? bot('reactivar', 'ti-rotate', 'Reactivar') : ''}${x.estado === 'NO ENTREGADO' ? bot('reprogramar', 'ti-calendar-repeat', 'Volver a programar') : ''}${!x.id ? '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>' : ''}${e ? '<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>' : ''}</div>`;
      const marc = marcados.size;
      return `<form class="dr-ficha" novalidate><div class="cl-banda"><i class="ti ti-clipboard-list" aria-hidden="true"></i><span>${x.id ? `Pedido ${x.numero}` : 'Nuevo pedido'}</span>${x.id ? chip(x.estado, EST_PED[x.estado]) : ''}<span class="dr-bloq-m">${esc(p?.nombre || '')}</span><span class="dr-esp"></span>${dato('Peso', '<span data-tp></span>')}${dato('Volumen', '<span data-tv></span>')}${dato('Frágil', `<span data-tf>${fr ? 'Sí' : 'No'}</span>`)}${acc}</div>
        <p class="modal-error tk-error" role="alert"></p><div class="dr-bloq-s">
        ${sec('Cliente y documento', 'ti-map-pin', `<div class="dr-sec-g">${campo('Cliente o punto de entrega *', `<input name="punto" list="dr-ped-puntos" value="${esc(p ? `${p.nombre} — #${p.id}` : '')}" autocomplete="off" ${dis}>`, 'dr-4')}${campo('Orden o documento', `<input name="documento" value="${esc(x.documento || '')}" maxlength="60" ${dis}>`, 'dr-2')}${campo('Prioridad', `<select name="prioridad" ${dis}>${opts(NIVELES, x.prioridad)}</select>`, 'dr-2')}</div><datalist id="dr-ped-puntos">${e ? puntos.filter((q) => q.activo !== false).map((q) => `<option value="${esc(`${q.nombre} — #${q.id}`)}">${esc(q.direccion || '')}</option>`).join('') : ''}</datalist>`)}
        ${sec('Entrega comprometida', 'ti-calendar-time', `<div class="dr-sec-g">${campo('Fecha *', `<input type="date" name="entrega_fecha" value="${x.entrega_fecha || ''}" ${dis}>`, 'dr-2')}${campo('Desde', `<input type="time" name="entrega_desde" value="${h5(x.entrega_desde)}" ${dis}>`)}${campo('A más tardar *', `<input type="time" name="entrega_hasta" value="${h5(x.entrega_hasta)}" ${dis}>`)}${campo('Observaciones', `<input name="observaciones" value="${esc(x.observaciones || '')}" maxlength="300" ${dis}>`, 'dr-4')}</div>`)}
        ${v ? sec('Viaje', 'ti-truck-delivery', `<div class="dr-ped-v"><p>${dato('Viaje', `No. ${v.numero}`)}${dato('Fecha', fecha(v.fecha))}</p><small class="tk-tenue">Para cambiarlo, quita su parada en «Planificación del día»: el pedido vuelve a quedar pendiente.</small></div>`)
          : sec('Programar en un viaje', 'ti-truck-delivery', `<div class="dr-sec-g">${campo('Viaje planificado', `<select name="viaje" ${ctx.admin ? '' : 'disabled'}>${opts(viajes.map((y) => [y.id, `${fecha(y.fecha)} · No. ${y.numero} · ${placa(B, y.vehiculo_id)}`]), '', viajes.length ? 'Elige el viaje' : 'No hay viajes planificados')}</select>`, 'dr-4')}</div>
            <div class="dr-ped-v"><small class="tk-tenue">Marca en la lista los pedidos que van en el viaje; se suman a la parada de su cliente.</small>${ctx.admin ? bot('programar', 'ti-calendar-plus', `Programar <b data-nm>${marc}</b>`, 'secundario-sm', marc ? '' : 'disabled') : ''}</div>`)}
        ${sec('Productos', 'ti-package', `<div class="dr-ped-l"><table><thead><tr><th>SKU</th><th>Producto</th><th class="num">Cantidad</th><th class="num">Peso kg c/u</th><th class="num">Volumen m³ c/u</th><th>Temperatura</th><th>Frágil</th><th class="num">Peso total kg</th><th class="num">Volumen total m³</th><th></th></tr></thead><tbody>${x.lineas.map((l, i) => { const y = prod(l.producto_id), n = (k, t) => `<input type="number" min="0" step="any" data-l="${k}" value="${num(l[k]) || ''}" aria-label="${t}" ${dis}>`; return `<tr data-i="${i}"><td>${esc(sku(y))}</td><td>${esc(y?.nombre || '')}</td><td class="num">${n('cantidad', 'Cantidad')}</td><td class="num">${n('peso_kg', 'Peso')}</td><td class="num">${n('volumen_m3', 'Volumen')}</td>
              <td><select data-l="temperatura" aria-label="Temperatura" ${dis}>${opts(TEMP, l.temperatura)}</select></td><td><input type="checkbox" data-l="fragil" ${l.fragil ? 'checked' : ''} aria-label="Frágil" ${dis}></td><td class="num" data-lp></td><td class="num" data-lv></td><td>${e ? `<button type="button" class="icono-boton" data-quita="${i}" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="10" class="tk-vacio">Agrega los productos del pedido.</td></tr>'}</tbody></table></div>
            ${e ? `<div class="dr-pp-ag"><input list="dr-ped-prods" data-ag placeholder="Escanea o escribe el producto + Enter" autocomplete="off" aria-label="Agregar producto">${x.id ? '' : '<input data-fact placeholder="Traer de la factura No. + Enter" autocomplete="off" aria-label="Número de factura">'}</div><datalist id="dr-ped-prods">${prods.filter((q) => q.estado === 'ACTIVO').map((q) => `<option value="${esc(`${q.nombre} — ${sku(q)}`)}"></option>`).join('')}</datalist>` : ''}`, 'dr-sec-a3')}
        </div></form>`;
    }
    function totalizar() {
      if (!ed) return; const t = totales(ed.lineas), q = (s) => ctx.pDet.querySelector(s);
      if (q('[data-tp]')) { q('[data-tp]').textContent = `${cant(r2(t.peso))} kg`; q('[data-tv]').textContent = `${cant(t.vol)} m³`; q('[data-tf]').textContent = ed.lineas.some((l) => l.fragil) ? 'Sí' : 'No'; }
      ctx.pDet.querySelectorAll('[data-i]').forEach((tr) => { const l = ed.lineas[tr.dataset.i]; tr.querySelector('[data-lp]').textContent = cant(r2(num(l.cantidad) * num(l.peso_kg))); tr.querySelector('[data-lv]').textContent = cant(num(l.cantidad) * num(l.volumen_m3)); });
    }
    // Lo escrito se conserva al volver a dibujar la ficha.
    function leer() {
      const el = ctx.pDet.querySelector('.dr-ficha')?.elements; if (!el?.punto || !editable()) return;
      ['documento', 'prioridad', 'entrega_fecha', 'entrega_desde', 'entrega_hasta', 'observaciones'].forEach((k) => { ed[k] = el[k].value.trim() || null; });
      const t = el.punto.value.trim(), id = Number((t.match(/#(\d+)$/) || [])[1]); ed.punto_id = (puntos.find((p) => p.id === id) || puntos.find((p) => p.nombre.toUpperCase() === t.toUpperCase()))?.id || null;
    }
    const linea = (p, q = 1) => { const y = fichas.get(p.id) || {}; return { producto_id: p.id, cantidad: q, peso_kg: num(y.peso_kg), volumen_m3: num(y.volumen_m3), fragil: !!y.fragil, temperatura: y.temperatura || 'AMBIENTE' }; };
    function agregar(t) {
      const cod = t.includes(' — ') ? t.slice(t.lastIndexOf(' — ') + 3) : t, p = prods.find((x) => `${x.nombre} — ${sku(x)}`.toUpperCase() === t.toUpperCase()) || window.LECTOR.buscar(prods, cod);
      if (!p) return aviso('Ese producto no está en el catálogo');
      leer(); const ya = ed.lineas.find((l) => l.producto_id === p.id); if (ya) ya.cantidad = num(ya.cantidad) + 1; else ed.lineas.push(linea(p));
      pintar(); ctx.pDet.querySelector('[data-ag]')?.focus();
    }
    async function traerFactura(t) {
      const m = t.toUpperCase().match(/^(?:([A-Z0-9]+)\s*-\s*)?(\d+)$/); if (!m) return aviso('Escribe el número de factura (o serie-número)');
      let q = sb.from('facturas_venta').select('id, serie, numero, cliente_id, estado').eq('localidad_id', ctx.sel.loc).eq('numero', Number(m[2])); if (m[1]) q = q.eq('serie', m[1]);
      const { data, error } = await q; if (error) return aviso(err(error));
      const fs = (data || []).filter((x) => x.estado !== 'ANULADA'); if (!fs.length) return aviso('No se encontró esa factura'); if (fs.length > 1) return aviso('Hay varias facturas con ese número: escribe serie-número');
      const { data: ls, error: e2 } = await sb.from('factura_venta_lineas').select('*').eq('factura_id', fs[0].id); if (e2) return aviso(err(e2));
      const sum = new Map(); (ls || []).filter((l) => l.producto_id && l.inventario !== false && prod(l.producto_id)).forEach((l) => sum.set(l.producto_id, (sum.get(l.producto_id) || 0) + num(l.cantidad)));
      if (!sum.size) return aviso('La factura no tiene productos de inventario');
      leer(); const pu = puntos.filter((p) => p.cliente_id === fs[0].cliente_id && p.activo !== false);
      ed.factura_id = fs[0].id; ed.documento = `FACT ${[fs[0].serie, fs[0].numero].filter((x) => x != null && x !== '').join('-')}`; ed.punto_id = pu[0]?.id || ed.punto_id; ed.lineas = [...sum].map(([id, c]) => linea(prod(id), c));
      pintar(); aviso(pu.length ? `Factura agregada: ${sum.size} producto(s)` : 'Factura agregada; el cliente no tiene punto de entrega: elígelo o créalo en «Puntos de entrega»');
    }
    async function guardar() {
      leer(); const er = ctx.pDet.querySelector('.dr-ficha .modal-error'); er.textContent = '';
      if (!ed.punto_id) { er.textContent = 'Elige el cliente o punto de entrega de la lista.'; return; }
      if (!ed.entrega_fecha || !ed.entrega_hasta) { er.textContent = 'Escribe la fecha y la hora comprometidas de entrega.'; return; }
      if (ed.entrega_desde && h5(ed.entrega_desde) >= h5(ed.entrega_hasta)) { er.textContent = 'La hora «Desde» debe ser anterior a «A más tardar».'; return; }
      if (!ed.lineas.length) { er.textContent = 'Agrega al menos un producto.'; return; }
      if (ed.lineas.some((l) => !(num(l.cantidad) > 0))) { er.textContent = 'Escribe la cantidad de cada producto.'; return; }
      const b = ctx.pDet.querySelector('.dr-ficha [type=submit]'); b.disabled = true;
      const p = { id: ed.id || null, punto_id: ed.punto_id, factura_id: ed.factura_id || null, documento: ed.documento, prioridad: ed.prioridad, entrega_fecha: ed.entrega_fecha, entrega_desde: ed.entrega_desde, entrega_hasta: ed.entrega_hasta, observaciones: ed.observaciones, lineas: ed.lineas.map((l) => ({ producto_id: l.producto_id, cantidad: num(l.cantidad), peso_kg: num(l.peso_kg), volumen_m3: num(l.volumen_m3), fragil: !!l.fragil, temperatura: l.temperatura })) };
      const { data, error } = await sb.rpc('dr_pedido_guardar', { p }); b.disabled = false; if (error) { er.textContent = err(error); return; }
      p.lineas.forEach((l) => fichas.set(l.producto_id, l)); aviso('Pedido guardado');
      if (ed.entrega_fecha < f.desde) f.desde = ed.entrega_fecha; if (ed.entrega_fecha > f.hasta) f.hasta = ed.entrega_fecha; if (f.estado && f.estado !== 'PENDIENTE') f.estado = 'PENDIENTE';
      for (const k of ['desde', 'hasta', 'estado']) { const i = ctx.pFil.querySelector(`[name=${k}]`); if (i) i.value = f[k]; }
      await consultar(data);
    }
    async function hacer(fn, args, ok) { const { data, error } = await sb.rpc(fn, args); if (error) return aviso(err(error)); aviso(typeof ok === 'function' ? ok(data) : ok); await consultar(); }
    function exportar(formato) {
      const ls = visibles();
      salida(formato, { titulo: 'Pedidos y órdenes de entrega', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Pedidos', archivo: 'pedidos_entrega', parametros: [`Empresa: ${empresaDe(ctx)}`, `Entrega del ${fecha(f.desde)} al ${fecha(f.hasta)}`, `Estado: ${(f.estado || 'todos').toLowerCase()}`],
        columnas: [col('No.', 'entero', 6), col('Documento', 'texto', 16), col('Cliente', 'texto', 30), col('Entrega', 'texto', 11), col('Hora', 'texto', 13), col('Prioridad', 'texto', 9), col('Peso kg', 'numero', 10), col('Volumen m³', 'numero', 10), col('Temperatura', 'texto', 12), col('Frágil', 'texto', 7), col('Viaje', 'texto', 8), col('Estado', 'texto', 13)],
        filas: ls.map((x) => ({ valores: [x.numero, x.documento || '', punto(x.punto_id)?.nombre || '', fecha(x.entrega_fecha), horario(x), nivel(x.prioridad), num(x.peso_kg), num(x.volumen_m3), x.temperatura, x.fragil ? 'Sí' : '', viajeDe(x) ? String(viajeDe(x).numero) : '', x.estado] })) });
    }
    const contar = () => { const b = ctx.pDet.querySelector('[data-accion=programar]'); if (b) { b.disabled = !marcados.size; b.querySelector('[data-nm]').textContent = marcados.size; } };
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { actual = null; return cargar(); }
      const t = e.target;
      if (t.closest('.bk-filtros') && ['desde', 'hasta', 'estado'].includes(t.name)) { f[t.name] = t.value; return consultar(); }
      if (t.matches('[data-marca]')) { marcados[t.checked ? 'add' : 'delete'](Number(t.dataset.marca)); return contar(); }
      if (t.matches('[data-todos]')) { visibles().filter((x) => x.estado === 'PENDIENTE').forEach((x) => marcados[t.checked ? 'add' : 'delete'](x.id)); ctx.pDet.querySelectorAll('[data-marca]').forEach((i) => { i.checked = marcados.has(Number(i.dataset.marca)); }); return contar(); }
      if (t.matches('select[data-l], [type=checkbox][data-l]')) { ed.lineas[t.closest('[data-i]').dataset.i][t.dataset.l] = t.type === 'checkbox' ? t.checked : t.value; totalizar(); }
    });
    cont.addEventListener('input', (e) => { const t = e.target; if (t.name === 'buscar') { f.buscar = t.value; leer(); return pintar(); } if (t.matches('[type=number][data-l]')) { ed.lineas[t.closest('[data-i]').dataset.i][t.dataset.l] = num(t.value); totalizar(); } });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.dr-ficha')) { e.preventDefault(); if (editable()) guardar(); } });
    cont.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !e.target.matches('[data-ag], [data-fact]')) return; e.preventDefault(); const t = e.target.value.trim(); e.target.value = ''; if (t) { if (e.target.matches('[data-ag]')) agregar(t); else traerFactura(t); } });
    cont.addEventListener('click', async (e) => {
      if (e.target.closest('.dr-ck')) return;
      const tr = e.target.closest('tr.dr-fila'); if (tr) return elegir(filas.find((x) => String(x.id) === tr.dataset.id));
      const q = e.target.closest('[data-quita]'); if (q) { leer(); ed.lineas.splice(Number(q.dataset.quita), 1); return pintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nuevo') return nuevo();
      if (a === 'cancelar') return elegir(visibles()[0] || null);
      if (a === 'pdf' || a === 'excel') return exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
      if (a === 'programar') { const v = Number(ctx.pDet.querySelector('[name=viaje]').value); if (!v) return aviso('Elige el viaje'); return hacer('dr_pedidos_programar', { p_viaje: v, p_pedidos: [...marcados] }, (n) => `${n} pedido(s) programados. Sigue en «Planificación del día» para calcular la carga.`); }
      if (a === 'anular' && !confirm(`¿Anular el pedido ${ed.numero}?`)) return;
      if (['anular', 'reactivar', 'reprogramar'].includes(a)) return hacer('dr_pedido_accion', { p_pedido: ed.id, p_accion: a.toUpperCase() }, 'Pedido actualizado');
    });
    iniciar();
  };

  // ===================== Disponibilidad diaria =====================
  const EST_R = [['PRESENTE', 'Presente'], ['TARDE', 'Llegó tarde'], ['AUSENTE', 'Ausente'], ['PERMISO', 'Con permiso'], ['VACACIONES', 'Vacaciones'], ['SUSPENDIDO', 'Suspendido']];
  const EST_V = [['DISPONIBLE', 'Disponible'], ['EN RUTA', 'En ruta'], ['EN TALLER', 'En taller'], ['FUERA DE SERVICIO', 'Fuera de servicio']];
  const TRABAJA = ['PRESENTE', 'TARDE'];
  window.PANTALLAS['dr-disponibilidad'] = function (cont) {
    const ctx = abrir(cont, 'Disponibilidad diaria', 'ti-user-check'), { sb } = ctx;
    const f = { fecha: D.hoy() };
    let B = null, regs = [], viajes = [], entradas = new Map();
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-user-check'); return; }
      const loc = ctx.sel.loc, [d1, d2] = dia(f.fecha);
      try {
        B = await base(ctx);
        const [r, v, m] = await Promise.all([sb.from('dr_disponibilidad').select('*').eq('localidad_id', loc).eq('fecha', f.fecha), sb.from('dr_viajes').select('id, numero, estado, vehiculo_id, piloto_id, ayudante_id').eq('localidad_id', loc).eq('fecha', f.fecha).neq('estado', 'ANULADO').order('numero'),
          sb.from('dr_marcajes').select('rutero_id, marcado_en, tipo').eq('localidad_id', loc).gte('marcado_en', d1).lt('marcado_en', d2).order('marcado_en')]);
        if (r.error) throw r.error; regs = r.data || []; viajes = v.data || [];
        entradas = new Map(); (m.data || []).forEach((x) => { if (x.rutero_id && x.tipo !== 'SALIDA' && !entradas.has(x.rutero_id)) entradas.set(x.rutero_id, x.marcado_en); });
      } catch (e) { ctx.filtros(''); return sinScript(ctx, e); }
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label><div class="ec-kpis dr-bloq-k"></div>`, `${ctx.admin ? bot('personal', 'ti-users', 'Completar personal', 'secundario-sm', 'title="Registra a quienes faltan: con marcaje, su hora; sin marcaje, la hora de su turno"') + bot('vehiculos', 'ti-truck', 'Completar vehículos', 'secundario-sm', 'title="Registra los vehículos que faltan según su ficha y sus viajes"') : ''}${EXPORTA}`);
      pintar();
    }
    const gente = () => B.ruteros.filter((x) => x.activo !== false || regs.some((r) => r.rutero_id === x.id)), carros = () => B.vehiculos.filter((x) => x.estado !== 'INACTIVO' || regs.some((r) => r.vehiculo_id === x.id));
    const reg = (k, id) => regs.find((r) => r[k] === id), viajeR = (id) => viajes.filter((v) => v.piloto_id === id || v.ayudante_id === id), viajeV = (id) => viajes.filter((v) => v.vehiculo_id === id);
    const nums = (vs) => vs.map((v) => `No. ${v.numero}`).join(', ');
    // Asignado a un viaje de ese día sin estar disponible.
    const choque = (vs, r, bien) => vs.some((v) => v.estado !== 'CERRADO') && r && !bien.includes(r.estado);
    function pintar() {
      const gs = gente(), vs = carros(), dis = ctx.admin ? '' : 'disabled', R = (id) => reg('rutero_id', id), V = (id) => reg('vehiculo_id', id), sin = gs.filter((x) => !R(x.id)).length + vs.filter((x) => !V(x.id)).length;
      const cs = gs.filter((x) => choque(viajeR(x.id), R(x.id), TRABAJA)).length + vs.filter((x) => choque(viajeV(x.id), V(x.id), ['DISPONIBLE', 'EN RUTA'])).length;
      const deG = (xs) => xs.map((x) => ({ n: x.nombre, r: R(x.id), vj: viajeR(x.id) })), deV = (xs) => xs.map((x) => ({ n: x.placa, r: V(x.id), vj: viajeV(x.id) })), detK = (t, xs) => D.det.ventana(t, [['Persona o vehículo', 'texto', (x) => x.n], ['Estado', 'texto', (x) => D.det.legible(x.r?.estado) || 'Sin registrar'], ['Viajes', 'texto', (x) => nums(x.vj)], ['Observaciones', 'texto', (x) => x.r?.observaciones]], xs);
      kpis(ctx, [['Personal presente', `${gs.filter((x) => TRABAJA.includes(R(x.id)?.estado)).length} de ${gs.length}`, '', detK('Personal presente', deG(gs.filter((x) => TRABAJA.includes(R(x.id)?.estado))))], ['Vehículos disponibles', `${vs.filter((x) => ['DISPONIBLE', 'EN RUTA'].includes(V(x.id)?.estado)).length} de ${vs.length}`, '', detK('Vehículos disponibles', deV(vs.filter((x) => ['DISPONIBLE', 'EN RUTA'].includes(V(x.id)?.estado))))], ['En taller', vs.filter((x) => ['EN TALLER', 'FUERA DE SERVICIO'].includes(V(x.id)?.estado)).length, '', detK('En taller', deV(vs.filter((x) => ['EN TALLER', 'FUERA DE SERVICIO'].includes(V(x.id)?.estado))))], ['Sin registrar', sin, '', detK('Sin registrar', [...deG(gs.filter((x) => !R(x.id))), ...deV(vs.filter((x) => !V(x.id)))])], ['Con viaje y no disponible', cs, cs ? 'ec-alerta' : '', detK('Con viaje y no disponible', [...deG(gs.filter((x) => choque(viajeR(x.id), R(x.id), TRABAJA))), ...deV(vs.filter((x) => choque(viajeV(x.id), V(x.id), ['DISPONIBLE', 'EN RUTA'])))])]]);
      const cls = (e) => (!e ? '' : ['PRESENTE', 'DISPONIBLE'].includes(e) ? 'dr-e-ok' : ['EN RUTA'].includes(e) ? 'dr-e-azul' : ['TARDE', 'PERMISO', 'VACACIONES'].includes(e) ? 'dr-e-amb' : 'dr-e-mal');
      const fila = (tipo, x, r, es, vj, ch, medio) => `<tr data-t="${tipo}" data-id="${x.id}"${ch ? ' class="dr-choque"' : ''}>${medio}<td>${esc(nums(vj))}${ch ? ' <i class="ti ti-alert-triangle pc-rojo" role="img" aria-label="Tiene viaje y no está disponible" title="Tiene viaje y no está disponible"></i>' : ''}</td><td><select data-k="estado" class="${cls(r?.estado)}" aria-label="Estado de ${esc(x.nombre || x.placa)}" ${dis}>${opts(es, r?.estado, 'Sin registrar')}</select></td>
        ${tipo === 'R' ? `<td><input type="time" data-k="hora_entrada" value="${h5(r?.hora_entrada)}" aria-label="Entrada" ${r ? dis : 'disabled'}></td><td><input type="time" data-k="hora_salida" value="${h5(r?.hora_salida)}" aria-label="Salida" ${r ? dis : 'disabled'}></td>` : ''}<td><input data-k="observaciones" value="${esc(r?.observaciones || '')}" maxlength="200" placeholder="${tipo === 'R' ? 'Motivo' : 'Falla o motivo'}" aria-label="Observaciones" ${r ? dis : 'disabled'}></td></tr>`;
      const tab = (cols, filas, vacio) => `<div class="dr-ped-l dr-dis-t"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${filas || `<tr><td colspan="${cols.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;
      const arr = [...ctx.pDet.querySelectorAll('.dr-dis-t')].map((x) => x.scrollTop);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c"><div class="dr-cat-g dr-dis">
        ${sec('Asistencia de pilotos y ayudantes', 'ti-steering-wheel', tab(['Nombre', 'Primer marcaje', 'Viaje', 'Estado', 'Hora de entrada', 'Hora de salida', 'Observaciones'], gs.map((x) => { const m = entradas.get(x.id); return fila('R', x, R(x.id), EST_R, viajeR(x.id), choque(viajeR(x.id), R(x.id), TRABAJA), `<td class="fuerte">${esc(x.nombre)}<small>${esc([x.rol, x.turno_desde ? `${h5(x.turno_desde)} a ${h5(x.turno_hasta)}` : ''].filter(Boolean).join(' · '))}</small></td><td>${hora(m)}</td>`); }).join(''), 'No hay personal activo: regístralo en «Ruteros y pilotos».'))}
        ${sec('Estado mecánico de los vehículos', 'ti-truck', tab(['Placa', 'Tipo', 'Próximo servicio', 'Viaje', 'Estado', 'Observaciones'], vs.map((x) => { const s = x.proximo_servicio_km != null ? num(x.proximo_servicio_km) - num(x.km_actual) : null; return fila('V', x, V(x.id), EST_V, viajeV(x.id), choque(viajeV(x.id), V(x.id), ['DISPONIBLE', 'EN RUTA']), `<td class="fuerte">${esc(x.placa)}</td><td>${esc(x.tipo)}</td><td class="${s != null && s < 500 ? 'pc-rojo' : ''}">${s == null ? '' : s < 0 ? 'Vencido' : `en ${cant(Math.round(s))} km`}</td>`); }).join(''), 'No hay vehículos activos.'))}
      </div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); alto(ctx); ctx.pDet.querySelectorAll('.dr-dis-t').forEach((x, i) => { x.scrollTop = arr[i] || 0; });
    }
    const fila = (t, id, datos) => ({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, fecha: f.fecha, [t === 'R' ? 'rutero_id' : 'vehiculo_id']: id, ...datos });
    async function guardar(tr, k, v) {
      const t = tr.dataset.t, id = Number(tr.dataset.id), r = reg(t === 'R' ? 'rutero_id' : 'vehiculo_id', id); let q;
      if (k === 'estado' && !v) { if (!r) return; q = await sb.from('dr_disponibilidad').delete().eq('id', r.id); if (!q.error) regs = regs.filter((x) => x !== r); }
      else {
        const d = { [k]: k === 'observaciones' ? v.trim().toUpperCase() || null : v || null };
        if (k === 'estado' && t === 'R') { if (!TRABAJA.includes(v)) { d.hora_entrada = null; d.hora_salida = null; } else if (!r?.hora_entrada) d.hora_entrada = hora(entradas.get(id)) || null; }
        q = r ? await sb.from('dr_disponibilidad').update(d).eq('id', r.id).select('*').single() : await sb.from('dr_disponibilidad').insert(fila(t, id, d)).select('*').single();
        if (!q.error) { if (r) Object.assign(r, q.data); else regs.push(q.data); }
      }
      if (q.error) aviso(err(q.error)); const foco = q.error ? null : [t, id, k]; pintar();
      if (foco) ctx.pDet.querySelector(`tr[data-t="${foco[0]}"][data-id="${foco[1]}"] [data-k="${foco[2]}"]`)?.focus({ preventScroll: true });
    }
    const aMin = (h) => { const [a, b] = h5(h).split(':').map(Number); return a * 60 + b; };
    async function completar(t) {
      const xs = t === 'R' ? gente().filter((x) => !reg('rutero_id', x.id)).map((x) => { const m = hora(entradas.get(x.id)), e = m || h5(x.turno_desde) || null; return fila('R', x.id, { estado: m && x.turno_desde && aMin(m) > aMin(x.turno_desde) + 10 ? 'TARDE' : 'PRESENTE', hora_entrada: e }); })
        : carros().filter((x) => !reg('vehiculo_id', x.id)).map((x) => fila('V', x.id, { estado: viajeV(x.id).some((v) => v.estado === 'EN RUTA') ? 'EN RUTA' : x.estado === 'TALLER' ? 'EN TALLER' : 'DISPONIBLE' }));
      if (!xs.length) return aviso('Ya están todos registrados');
      if (t === 'R' && !confirm(`¿Registrar como presentes a ${xs.length} persona(s)? Después puedes cambiar a quien faltó.`)) return;
      const { error } = await sb.from('dr_disponibilidad').insert(xs); if (error) return aviso(err(error));
      aviso(`${xs.length} registro(s) guardados`); await cargar();
    }
    function exportar(formato) {
      const nom = (l, v) => l.find((x) => x[0] === v)?.[1] || 'Sin registrar', de = (t, xs, k, l, nm) => [{ tipo: 'grupo', valores: [t] }, ...xs.map((x) => { const r = reg(k, x.id); return { valores: [nm(x), x.rol || x.tipo || '', nums(k === 'rutero_id' ? viajeR(x.id) : viajeV(x.id)), nom(l, r?.estado), h5(r?.hora_entrada), h5(r?.hora_salida), r?.observaciones || ''] }; })];
      salida(formato, { titulo: 'Disponibilidad diaria', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Disponibilidad', archivo: 'disponibilidad_diaria', parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fecha(f.fecha)}`],
        columnas: [col('Nombre o placa', 'texto', 28), col('Rol o tipo', 'texto', 14), col('Viaje', 'texto', 14), col('Estado', 'texto', 16), col('Entrada', 'texto', 9), col('Salida', 'texto', 9), col('Observaciones', 'texto', 34)], filas: [...de('Pilotos y ayudantes', gente(), 'rutero_id', EST_R, (x) => x.nombre), ...de('Vehículos', carros(), 'vehiculo_id', EST_V, (x) => x.placa)] });
    }
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return cargar();
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); return cargar(); }
      const tr = e.target.closest('tr[data-t]'); if (tr && e.target.dataset.k) guardar(tr, e.target.dataset.k, e.target.value);
    });
    cont.addEventListener('click', (e) => { const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'personal') completar('R'); else if (a === 'vehiculos') completar('V'); else if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL'); });
    iniciar();
  };

  // ===================== Bitácora: tipos y textos comunes =====================
  const T_PILOTO = ['FALLA MECÁNICA', 'ACCIDENTE', 'ROBO O ASALTO', 'BLOQUEO', 'TRÁFICO', 'CLIMA', 'PROBLEMA CON EL CLIENTE', 'PROBLEMA CON EL PRODUCTO', 'OTRO'];
  const T_SISTEMA = ['PARADA NO AUTORIZADA', 'EXCESO DE VELOCIDAD', 'ZONA ROJA', 'SIN SEÑAL', 'BAJA DE COMBUSTIBLE', 'ENTREGA FALLIDA', 'ENTREGA TARDÍA', 'DESVÍO DE RUTA', 'RETRASO', 'PARADA PROLONGADA'];
  const GRAV = { ALTA: 'mal', MEDIA: 'amb', BAJA: 'gris' }, EST_B = { ABIERTA: 'mal', 'EN ATENCIÓN': 'amb', CERRADA: 'ok' };
  const medida = (x) => (x.valor == null ? '' : x.tipo === 'EXCESO DE VELOCIDAD' ? `${Math.round(num(x.valor))} km/h` : x.tipo === 'DESVÍO DE RUTA' ? `${num(x.valor)} km` : x.tipo === 'BAJA DE COMBUSTIBLE' ? `${Math.round(num(x.valor))} %` : num(x.valor) >= 1440 ? `${Math.round(num(x.valor) / 1440)} d` : num(x.valor) >= 60 ? D.horas(Math.round(num(x.valor))) : `${Math.round(num(x.valor))} min`);

  // ===================== Telemetría y GPS =====================
  window.PANTALLAS['dr-telemetria'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Telemetría y GPS', icono: 'ti-gauge', clase: 'bk-movimientos bm-solo cx-rep dr-gl dr-tv dr-tm', grupo: GRUPO }), { sb } = ctx;
    const f = { fecha: D.hoy() }, LIM = { velocidad_max: 90, parada_min: 10, radio_m: 150, sin_senal_min: 15 };
    let B = null, viajes = [], equipos = [], conf = LIM, sel = null, pos = [], evs = [], puntos = [], vista = 'eventos', panel = '', clave = null, turno = 0, reloj = null, mapa = null, capa = null, L = null, encuadra = true;
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      clearInterval(reloj); const mio = ++turno; mapa = null; capa = null; pos = []; evs = [];
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-gauge'); return; }
      const loc = ctx.sel.loc;
      try {
        B = await base(ctx);
        const [v, d, c] = await Promise.all([sb.from('dr_viajes').select('*').eq('localidad_id', loc).eq('fecha', f.fecha).neq('estado', 'ANULADO').order('numero'), sb.from('dr_dispositivos').select('vehiculo_id, localidad_id, creado_por_nombre, creado_en, ultima_en').eq('localidad_id', loc), sb.from('dr_telemetria_config').select('*').eq('localidad_id', loc)]);
        if (v.error) throw v.error; if (d.error) throw d.error; if (c.error) throw c.error;
        viajes = v.data || []; equipos = d.data || []; if (!(await sb.from('dr_telemetria_config').select('desvio_km').limit(1)).error) Object.assign(LIM, { desvio_km: 2, retraso_min: 15, atencion_extra_min: 15 });
        conf = { ...LIM, ...((c.data || [])[0] || {}) };
      } catch (e) { if (mio === turno) { ctx.filtros(''); sinScript(ctx, e); } return; }
      if (mio !== turno) return;
      const es = entradas(); if (!es.some((x) => x.k === sel)) sel = es[0]?.k || null;
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label>`, `<span class="dr-tv-vivo" data-reloj></span>${ctx.admin ? bot('limites', 'ti-adjustments', 'Límites de aviso') + bot('equipo', 'ti-satellite', 'Equipo GPS') : ''}${EXPORTA}`);
      ctx.pDet.innerHTML = '<div class="bm-form cx-form cl-clasico dr-gl-p"><div class="ec-kpis"></div><div class="dr-tm-pn"></div><div class="dr-gl-g"><aside class="dr-vivo-l"></aside><section class="dr-gl-d"><div class="dr-mapa dr-gl-mapa"></div><div class="dr-tm-g"></div><div class="rp-pestanas" role="tablist"></div><div class="dr-gl-tabla pc-lineas cx-tabla iv-tabla pr-tabla"></div></section></div></div>';
      window.CUENTAS_XLSX.ajustarAlto(cont); encuadra = true; panelar();
      await leer(mio); if (mio !== turno) return; pintar();
      try { L = await D.leaflet(); if (mio !== turno) return; mapa = await D.mapa(ctx.pDet.querySelector('.dr-gl-mapa'), { zoom: 11 }); dibujar(); } catch (e) { const el = ctx.pDet.querySelector('.dr-gl-mapa'); if (el) el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; }
      if (f.fecha === D.hoy()) reloj = setInterval(async () => { if (!cont.isConnected || mio !== turno) return clearInterval(reloj); if (document.hidden) return; try { await leer(mio); if (mio === turno) pintar(); } catch (_) { pintar(false); } }, 15000);
    }
    // Un renglón por viaje del día y por vehículo con equipo GPS que no tiene viaje.
    const entradas = () => [...viajes.map((v) => ({ k: `v${v.id}`, v, veh: v.vehiculo_id })), ...equipos.filter((d) => !viajes.some((v) => v.vehiculo_id === d.vehiculo_id)).map((d) => ({ k: `e${d.vehiculo_id}`, v: null, veh: d.vehiculo_id }))];
    const elegido = () => entradas().find((x) => x.k === sel);
    async function leer(mio) {
      const x = elegido(); if (!x) { pos = []; evs = []; return; }
      const [d1, d2] = dia(f.fecha), campos = 'id, viaje_id, latitud, longitud, precision_m, velocidad_kmh, combustible_pct, odometro_km, origen, registrado_en';
      const ult = pos.length ? pos.at(-1).id : 0;
      const nuevas = await leerTodo(() => { let q = sb.from('dr_posiciones').select(campos).gt('id', ult); q = x.v ? q.eq('viaje_id', x.v.id) : q.eq('vehiculo_id', x.veh).gte('registrado_en', d1).lt('registrado_en', d2); return q.order('id'); });
      const e = x.v ? await sb.from('dr_bitacora').select('*').eq('viaje_id', x.v.id).order('inicio_en', { ascending: false }) : { data: [] };
      if (!pos.length && x.v) { const p = await sb.from('dr_viaje_paradas').select('orden, estado, dr_puntos(nombre, latitud, longitud)').eq('viaje_id', x.v.id).order('orden'); if (mio !== turno || x.k !== sel) return; puntos = p.data || []; } else if (!x.v) puntos = [];
      if (mio !== turno || x.k !== sel) return;
      pos = [...pos, ...nuevas.filter((y) => y.id > (pos.at(-1)?.id || 0))]; evs = e.data || [];
    }
    const ordenadas = () => [...pos].sort((a, b) => new Date(a.registrado_en) - new Date(b.registrado_en));
    function resumen() {
      const ps = ordenadas().filter((p) => num(p.precision_m) <= 200), x = elegido(), veh = B.vehiculos.find((v) => v.id === x?.veh);
      const kms = ps.slice(1).reduce((t, p, i) => t + km(pt(ps[i]), pt(p)), 0), od = ps.filter((p) => p.odometro_km != null), comb = ps.filter((p) => p.combustible_pct != null), rend = num(veh?.rendimiento_km_galon);
      const recorrido = od.length > 1 ? num(od.at(-1).odometro_km) - num(od[0].odometro_km) : kms;
      return { ps, od, rend, km: recorrido, max: Math.max(0, ...ps.map((p) => num(p.velocidad_kmh))), comb, gal: rend ? recorrido / rend : null };
    }
    function pintar(bien = true) {
      const k = ctx.pDet.querySelector('.ec-kpis'), l = ctx.pDet.querySelector('.dr-vivo-l'); if (!k || !l) return;
      const R = resumen(), par = evs.filter((e) => e.tipo === 'PARADA NO AUTORIZADA'), u = R.comb.at(-1);
      // Los km entre señal y señal: del odómetro del equipo o, sin él, de la posición.
      const detKm = (t, nota) => { const xs = R.od.length > 1 ? R.od : R.ps, o = R.od.length > 1; return D.det.ventana(t, [['Hora', 'texto', (x) => horaGt(x.p.registrado_en)], ...(o ? [['Odómetro km', 'numero', (x) => num(x.p.odometro_km)]] : []), ['Km desde la anterior', 'suma', (x) => (!x.i ? 0 : o ? num(x.p.odometro_km) - num(xs[x.i - 1].odometro_km) : km(pt(xs[x.i - 1]), pt(x.p)))]], xs.map((p, i) => ({ p, i })), { nota }); };
      k.innerHTML = `${kpi('Señales', R.ps.length)}${kpi('Recorrido', `${cant(r2(R.km))} km`, '', detKm('Recorrido'))}${kpi('Velocidad máxima', `${Math.round(R.max)} km/h`, R.max > conf.velocidad_max ? 'ec-alerta' : '')}${kpi('Paradas no autorizadas', par.length, par.length ? 'ec-alerta' : '', D.det.ventana('Paradas no autorizadas', [['Desde', 'texto', (e) => hora(e.inicio_en)], ['Hasta', 'texto', (e) => hora(e.fin_en)], ['Detalle', 'texto', (e) => e.descripcion], ['Minutos', 'suma', (e) => num(e.valor)], ['Estado', 'texto', (e) => D.det.legible(e.estado)]], par))}${kpi('Nivel de combustible', u ? `${Math.round(num(u.combustible_pct))} %` : '—')}${kpi('Consumo estimado', R.gal == null ? '—' : `${cant(r2(R.gal))} gal`, '', R.gal == null ? null : detKm('Consumo estimado', `Recorrido ÷ ${cant(R.rend)} km por galón de la ficha del vehículo.`))}`;
      l.innerHTML = entradas().map((x) => { const eq = equipos.find((d) => d.vehiculo_id === x.veh); return `<div class="dr-vivo-v${x.k === sel ? ' elegido' : ''}" role="button" tabindex="0" aria-pressed="${x.k === sel}" data-k="${x.k}"><b><span translate="no" class="notranslate">${esc(placa(B, x.veh))}</span>${x.v ? D.marcaViaje(x.v.estado) : '<span class="pc-marca">Sin viaje</span>'}</b><small>${x.v ? `No. ${x.v.numero} · ${esc(nomR(B, x.v.piloto_id) || 'Sin piloto')}` : 'Solo con su equipo GPS'}</small>${eq ? `<small><i class="ti ti-satellite" aria-hidden="true"></i> <span>Equipo GPS</span> ${eq.ultima_en ? horaGt(eq.ultima_en) : '<span>sin señales todavía</span>'}</small>` : ''}</div>`; }).join('') || '<p class="tk-vacio">No hay viajes en esta fecha.</p>';
      const r = cont.querySelector('[data-reloj]'); if (r) { r.classList.toggle('mal', !bien); r.innerHTML = f.fecha !== D.hoy() ? '' : bien ? '<i aria-hidden="true"></i> <span>En vivo</span>' : '<i aria-hidden="true"></i> <span>Sin conexión, reintentando…</span>'; }
      ctx.pDet.querySelector('.rp-pestanas').innerHTML = [['eventos', 'Avisos del sistema y del piloto', evs.length], ['senales', 'Señales', R.ps.length]].map(([v, t, n]) => `<button type="button" role="tab" aria-selected="${v === vista}" class="${v === vista ? 'activa' : ''}" data-vista="${v}"><span>${t}</span> <b>${n}</b></button>`).join('');
      const c = ctx.pDet.querySelector('.dr-gl-tabla'), arr = c.scrollTop;
      c.innerHTML = vista === 'eventos' ? `<table><thead><tr><th>Desde</th><th>Hasta</th><th>Aviso</th><th>Valor medido</th><th>Gravedad</th><th>Detalle</th><th>Estado</th></tr></thead><tbody>${evs.map((e, i) => `<tr class="dr-fila" data-ev="${i}"><td>${hora(e.inicio_en)}</td><td>${hora(e.fin_en)}</td><td class="fuerte">${esc(e.tipo)}</td><td>${medida(e)}</td><td>${chip(nivel(e.gravedad), GRAV[e.gravedad])}</td><td>${esc(e.descripcion || '')}</td><td>${chip(e.estado, EST_B[e.estado])}</td></tr>`).join('') || '<tr><td colspan="7" class="tk-vacio">Sin avisos en este viaje.</td></tr>'}</tbody></table>`
        : `<table><thead><tr><th>Hora</th><th class="num">Velocidad km/h</th><th class="num">Combustible %</th><th class="num">Odómetro km</th><th class="num">Precisión m</th><th>Origen</th><th>Ubicación</th></tr></thead><tbody>${[...R.ps].reverse().slice(0, 300).map((p) => `<tr><td>${horaGt(p.registrado_en)}</td><td class="num${num(p.velocidad_kmh) > conf.velocidad_max ? ' pc-rojo' : ''}">${p.velocidad_kmh == null ? '' : Math.round(num(p.velocidad_kmh))}</td><td class="num">${p.combustible_pct ?? ''}</td><td class="num">${p.odometro_km == null ? '' : cant(p.odometro_km)}</td><td class="num">${p.precision_m == null ? '' : Math.round(num(p.precision_m))}</td><td>${p.origen === 'EQUIPO GPS' ? 'Equipo GPS' : 'Celular'}</td><td>${num(p.latitud).toFixed(5)}, ${num(p.longitud).toFixed(5)}</td></tr>`).join('') || '<tr><td colspan="7" class="tk-vacio">Aún no hay señales GPS.</td></tr>'}</tbody></table>`;
      c.scrollTop = arr; graficar(R); dibujar();
    }
    // Velocidad y nivel de combustible durante el día, cada uno en su propia gráfica.
    function graficar(R) {
      const el = ctx.pDet.querySelector('.dr-tm-g'), uno = (t, ps, k, max, tope, color) => {
        if (ps.length < 2) return ''; const a = +new Date(ps[0].registrado_en), z = +new Date(ps.at(-1).registrado_en) || a + 1, W = 600, H = 60, x = (p) => ((new Date(p.registrado_en) - a) / Math.max(1, z - a)) * W, y = (v) => H - (Math.min(max, v) / max) * H;
        return `<figure><figcaption><span>${t}</span> <small>${hora(ps[0].registrado_en)} – ${hora(ps.at(-1).registrado_en)}</small></figcaption><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${t}">${tope ? `<line x1="0" x2="${W}" y1="${y(tope)}" y2="${y(tope)}" stroke="#c92a2a" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>` : ''}<polyline fill="none" stroke="${color}" stroke-width="1.8" vector-effect="non-scaling-stroke" points="${ps.map((p) => `${x(p).toFixed(1)},${y(num(p[k])).toFixed(1)}`).join(' ')}"/></svg></figure>`; };
      const v = R.ps.filter((p) => p.velocidad_kmh != null);
      el.innerHTML = uno(`Velocidad (km/h), límite ${conf.velocidad_max}`, v, 'velocidad_kmh', Math.max(conf.velocidad_max * 1.2, R.max * 1.05), conf.velocidad_max, '#2f6fd6') + uno('Nivel de combustible (%)', R.comb, 'combustible_pct', 100, 0, '#b7791f');
    }
    function dibujar() {
      if (!mapa) return; if (capa) mapa.removeLayer(capa); capa = L.featureGroup().addTo(mapa);
      const ps = ordenadas().filter((p) => num(p.precision_m) <= 200), ll = (p) => [num(p.latitud), num(p.longitud)];
      if (ps.length) { L.polyline(ps.map(ll), { color: '#2f6fd6', weight: 3 }).addTo(capa); const u = ps.at(-1); L.circleMarker(ll(u), { radius: 8, color: '#fff', weight: 2, fillColor: '#2f6fd6', fillOpacity: 1 }).bindTooltip(horaGt(u.registrado_en)).addTo(capa); }
      puntos.forEach((p, i) => { if (conGps(p.dr_puntos)) D.marcador(L, ll(p.dr_puntos), i + 1, { color: p.estado === 'PENDIENTE' ? '#6b7280' : '#1f9d74', titulo: p.dr_puntos.nombre }).addTo(capa); });
      evs.filter(conGps).forEach((e) => L.circleMarker(ll(e), { radius: 7, color: '#fff', weight: 2, fillColor: e.gravedad === 'BAJA' ? '#7a8699' : '#c92a2a', fillOpacity: 1 }).bindTooltip(esc(`${e.tipo} · ${hora(e.inicio_en)} ${medida(e)}`)).addTo(capa));
      mapa.invalidateSize(); if (encuadra && capa.getLayers().length) { mapa.fitBounds(capa.getBounds().pad(0.1), { maxZoom: 15 }); encuadra = false; }
    }
    function panelar() {
      const el = ctx.pDet.querySelector('.dr-tm-pn'); if (!el) return;
      const n = (k, t, a, b, s = 1) => campo(t, `<input type="number" name="${k}" min="${a}" max="${b}" step="${s}" value="${num(conf[k])}" required>`);
      const vs = B.vehiculos.filter((v) => v.estado !== 'INACTIVO');
      el.innerHTML = panel === 'limites' ? `<form class="dr-tm-f" data-f="limites">${n('velocidad_max', 'Velocidad máxima (km/h)', 20, 200)}${n('parada_min', 'Parada no autorizada desde (min)', 2, 240)}${n('radio_m', 'Radio del cliente o bodega (m)', 30, 2000)}${n('sin_senal_min', 'Sin señal desde (min)', 3, 240)}${'desvio_km' in LIM ? `${n('desvio_km', 'Desvío de ruta desde (km)', 0.5, 100, 0.5)}${n('retraso_min', 'Retraso desde (min)', 1, 600)}${n('atencion_extra_min', 'Con el cliente de más (min)', 1, 600)}` : ''}<button type="submit" class="boton primario-sm">Guardar</button><button type="button" class="boton secundario-sm" data-accion="cerrar">Cerrar</button></form>`
        : panel === 'equipo' ? `<form class="dr-tm-f" data-f="equipo">${campo('Vehículo con equipo GPS', `<select name="vehiculo">${opts(vs.map((v) => [v.id, `${v.placa}${equipos.some((d) => d.vehiculo_id === v.id) ? ' · conectado' : ''}`]), elegido()?.veh)}</select>`)}<button type="submit" class="boton primario-sm">Crear clave</button>${bot('desconectar', 'ti-plug-off', 'Desconectar')}<button type="button" class="boton secundario-sm" data-accion="cerrar">Cerrar</button>
          ${clave ? `<div class="dr-tm-cl"><p>Comparte estos datos con el proveedor del GPS. La clave se muestra solo esta vez.</p>${[['Dirección (POST)', `${window.FIN_CONFIG?.supabaseUrl || ''}/rest/v1/rpc/dr_telemetria_recibir`], ['Encabezado apikey', window.FIN_CONFIG?.supabaseAnonKey || ''], ['Contenido (JSON)', JSON.stringify({ p_clave: clave, p_latitud: 14.6349, p_longitud: -90.5069, p_velocidad: 45, p_combustible: 70, p_odometro: 12500 })]].map(([t, v]) => campo(t, `<input readonly value="${esc(v)}">`)).join('')}${bot('copiar', 'ti-copy', 'Copiar todo')}</div>` : '<small class="tk-tenue">El equipo envía ubicación, velocidad, nivel de combustible (0 a 100 %) y odómetro. Crear otra clave anula la anterior.</small>'}</form>` : '';
    }
    async function enviar(form) {
      if (form.dataset.f === 'limites') {
        if (!form.reportValidity()) return; const d = Object.fromEntries(Object.keys(LIM).map((k) => [k, k === 'desvio_km' ? num(form.elements[k].value) : Math.round(num(form.elements[k].value))]));
        const { error } = await sb.from('dr_telemetria_config').upsert({ localidad_id: ctx.sel.loc, ...d, modificado_en: new Date().toISOString() }, { onConflict: 'localidad_id' }); if (error) return aviso(err(error));
        conf = { ...conf, ...d }; panel = ''; panelar(); pintar(); return aviso('Límites guardados: se aplican a las señales nuevas');
      }
      const veh = Number(form.elements.vehiculo.value); if (!veh) return aviso('Elige el vehículo');
      if (equipos.some((d) => d.vehiculo_id === veh) && !confirm('Ese vehículo ya tiene un equipo conectado. ¿Crear otra clave y anular la anterior?')) return;
      const { data, error } = await sb.rpc('dr_dispositivo_clave', { p_vehiculo: veh }); if (error) return aviso(err(error));
      clave = data; const ya = equipos.find((d) => d.vehiculo_id === veh); if (ya) ya.ultima_en = null; else equipos.push({ vehiculo_id: veh, ultima_en: null }); panelar(); pintar();
    }
    function exportar(formato) {
      const x = elegido(); if (!x) return aviso('No hay información para imprimir'); const R = resumen();
      const p = [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fecha(f.fecha)}`, `Vehículo: ${placa(B, x.veh)}`, ...(x.v ? [`Viaje: No. ${x.v.numero}`, `Piloto: ${nomR(B, x.v.piloto_id) || '—'}`] : []), `Recorrido: ${cant(r2(R.km))} km`, `Velocidad máxima: ${Math.round(R.max)} km/h`];
      salida(formato, vista === 'eventos' ? { titulo: 'Telemetría · Avisos del viaje', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Avisos', archivo: 'telemetria_avisos', parametros: p, columnas: [col('Desde', 'texto', 9), col('Hasta', 'texto', 9), col('Aviso', 'texto', 24), col('Medida', 'texto', 14), col('Gravedad', 'texto', 10), col('Detalle', 'texto', 40), col('Estado', 'texto', 12)], filas: evs.map((e) => ({ valores: [hora(e.inicio_en), hora(e.fin_en), e.tipo, medida(e), nivel(e.gravedad), e.descripcion || '', e.estado] })) }
        : { titulo: 'Telemetría · Señales GPS', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Señales', archivo: 'telemetria_senales', parametros: p, columnas: [col('Hora', 'texto', 13), col('Velocidad km/h', 'numero', 11), col('Combustible %', 'numero', 11), col('Odómetro km', 'numero', 12), col('Precisión m', 'numero', 10), col('Origen', 'texto', 12), col('Latitud', 'texto', 11), col('Longitud', 'texto', 11)], filas: R.ps.map((q) => ({ valores: [horaGt(q.registrado_en), ...['velocidad_kmh', 'combustible_pct', 'odometro_km', 'precision_m'].map((c) => (q[c] == null ? '' : num(q[c]))), q.origen === 'EQUIPO GPS' ? 'Equipo GPS' : 'Celular', num(q.latitud).toFixed(6), num(q.longitud).toFixed(6)] })) });
    }
    async function elegir(k) { if (k === sel) return; sel = k; pos = []; evs = []; puntos = []; encuadra = true; const mio = turno; pintar(); try { await leer(mio); } catch (e) { aviso(err(e)); } if (mio === turno && k === sel) pintar(); }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { sel = null; clave = null; return cargar(); } if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); sel = null; cargar(); } });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.dr-tm-f')) { e.preventDefault(); enviar(e.target); } });
    cont.addEventListener('keydown', (e) => { const v = e.target.closest('.dr-vivo-v[data-k]'); if (v && ['Enter', ' '].includes(e.key)) { e.preventDefault(); elegir(v.dataset.k); } });
    cont.addEventListener('click', async (e) => {
      const v = e.target.closest('.dr-vivo-v[data-k]'); if (v) return elegir(v.dataset.k);
      const t = e.target.closest('[data-vista]'); if (t) { vista = t.dataset.vista; pintar(); return cont.querySelector(`[data-vista="${vista}"]`)?.focus(); }
      const ev = e.target.closest('[data-ev]'); if (ev) { const x = evs[ev.dataset.ev]; if (mapa && conGps(x)) mapa.setView([num(x.latitud), num(x.longitud)], 16); return; }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'limites' || a === 'equipo') { panel = panel === a ? '' : a; clave = null; return panelar(); }
      if (a === 'cerrar') { panel = ''; clave = null; return panelar(); }
      if (a === 'copiar') { try { await navigator.clipboard.writeText([...ctx.pDet.querySelectorAll('.dr-tm-cl .campo')].map((c) => `${c.querySelector('span').textContent}: ${c.querySelector('input').value}`).join('\n')); aviso('Copiado'); } catch (_) { aviso('No se pudo copiar: selecciona el texto y cópialo'); } return; }
      if (a === 'desconectar') { const veh = Number(ctx.pDet.querySelector('.dr-tm-f [name=vehiculo]').value); if (!equipos.some((d) => d.vehiculo_id === veh)) return aviso('Ese vehículo no tiene equipo conectado'); if (!confirm(`¿Desconectar el equipo GPS de ${placa(B, veh)}? Sus señales dejarán de guardarse.`)) return; const { error } = await sb.rpc('dr_dispositivo_clave', { p_vehiculo: veh, p_quitar: true }); if (error) return aviso(err(error)); clave = null; aviso('Equipo desconectado'); return cargar(); }
      if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
    });
    iniciar();
  };

  // ===================== Pruebas de entrega =====================
  const EST_P = { ENTREGADA: ['Entregada', 'ok'], PARCIAL: ['Parcial', 'amb'], RECHAZADA: ['Rechazada', 'mal'], 'NO VISITADA': ['No visitada', 'gris'], PENDIENTE: ['Pendiente', 'gris'] };
  window.PANTALLAS['dr-pod'] = function (cont) {
    const ctx = abrir(cont, 'Pruebas de entrega', 'ti-signature', 'dr-pod'), { sb } = ctx;
    const f = { desde: suma(D.hoy(), -7), hasta: D.hoy(), estado: '', buscar: '' }, urls = new Map();
    let B = null, viajes = [], filas = [], actual = null, prods = [], turno = 0;
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-signature'); return; }
      try { B = await base(ctx); } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      ctx.filtros(`${rango(f)}<label class="campo"><span>Resultado</span><select name="estado">${opts([['', 'Todos'], ['ENTREGADA', 'Entregada'], ['PARCIAL', 'Parcial'], ['RECHAZADA', 'Rechazada'], ['INCOMPLETA', 'Prueba incompleta']], f.estado)}</select></label><label class="campo cx-prov"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Cliente, documento…" autocomplete="off"></label><div class="ec-kpis dr-bloq-k"></div>`, `${bot('comprobante', 'ti-printer', 'Comprobante', 'primario-sm')}${EXPORTA}`);
      await consultar();
    }
    async function consultar() {
      if (malRango(f)) return aviso('Revisa las fechas: la inicial no puede ser posterior a la final.');
      const mio = ++turno;
      try {
        const vs = await leerTodo(() => sb.from('dr_viajes').select('id, numero, fecha, vehiculo_id, piloto_id').eq('localidad_id', ctx.sel.loc).gte('fecha', f.desde).lte('fecha', f.hasta).neq('estado', 'ANULADO').order('fecha', { ascending: false }).order('id'));
        const ps = await enLotes(vs.map((v) => v.id), (ids) => sb.from('dr_viaje_paradas').select('*, dr_puntos(nombre, direccion, latitud, longitud)').in('viaje_id', ids).in('estado', ['ENTREGADA', 'PARCIAL', 'RECHAZADA']).order('id'));
        const sello = await sb.from('dr_viaje_paradas').select('codigos_escaneados').limit(1); if (sello.error) throw sello.error;
        if (mio !== turno) return; viajes = vs; filas = ps.sort((a, b) => new Date(b.llegada_en || 0) - new Date(a.llegada_en || 0));
      } catch (e) { return sinScript(ctx, e); }
      await elegir(filas.find((x) => x.id === actual?.id) || visibles()[0] || null);
    }
    const viaje = (x) => viajes.find((v) => v.id === x.viaje_id) || {}, codigos = (x) => (Array.isArray(x.codigos_escaneados) ? x.codigos_escaneados : []);
    // En un rechazo no se pide firma.
    const completa = (x) => !!((x.firma_ruta || x.estado === 'RECHAZADA') && x.foto_ruta && x.latitud != null);
    const atencion = (x) => { const m = x.salida_en && x.llegada_en ? Math.round((new Date(x.salida_en) - new Date(x.llegada_en)) / 60000) : null; return m > 0 ? m : null; };
    const visibles = () => { const q = f.buscar.trim().toLowerCase(); return filas.filter((x) => (!f.estado || (f.estado === 'INCOMPLETA' ? !completa(x) : x.estado === f.estado)) && (!q || `${x.dr_puntos?.nombre || ''} ${x.documento || ''} ${x.recibio_nombre || ''} ${viaje(x).numero}`.toLowerCase().includes(q))); };
    async function elegir(x) {
      actual = x; prods = [];
      if (x) {
        const mio = turno, { data } = await sb.from('dr_parada_productos').select('id, producto_id, cantidad, entregada').eq('parada_id', x.id).order('id'), ids = [...new Set((data || []).map((y) => y.producto_id))];
        const p = ids.length ? await sb.from('productos').select('id, codigo, codigo_producto, codigo_barras, nombre').in('id', ids) : { data: [] };
        for (const r of [x.foto_ruta, x.firma_ruta]) if (r && !(urls.get(r)?.t > Date.now())) { const u = await sb.storage.from('distribucion').createSignedUrl(r, 3600); if (u.data?.signedUrl) urls.set(r, { u: u.data.signedUrl, t: Date.now() + 3300000 }); }
        if (mio !== turno || actual !== x) return; prods = (data || []).map((y) => ({ ...y, p: (p.data || []).find((z) => z.id === y.producto_id) }));
      }
      pintar();
    }
    const si = (v, t) => (v ? `<i class="ti ti-check dr-tr-ok" role="img" aria-label="${t}"></i>` : '<span class="tk-tenue">—</span>');
    function pintar() {
      const ls = visibles(), n = filas.length, c = (fn) => filas.filter(fn).length, inc = c((x) => !completa(x));
      const detK = (t, ok) => D.det.paradas(t, filas.filter(ok), viajes, [['Firma', 'texto', (x) => (x.firma_ruta ? 'Sí' : 'No')], ['Foto', 'texto', (x) => (x.foto_ruta ? 'Sí' : 'No')], ['Con ubicación', 'texto', (x) => (x.latitud != null ? 'Sí' : 'No')]]);
      kpis(ctx, [['Entregas', n, '', detK('Entregas', () => true)], ['Con firma', `${c((x) => x.firma_ruta)} de ${n}`, '', detK('Con firma', (x) => x.firma_ruta)], ['Con foto', `${c((x) => x.foto_ruta)} de ${n}`, '', detK('Con foto', (x) => x.foto_ruta)], ['Incompletas', inc, inc ? 'ec-alerta' : '', detK('Incompletas', (x) => !completa(x))]]);
      const tabla = lista([['Fecha'], ['Viaje', 'num'], ['Cliente'], ['Documento'], ['Resultado'], ['Llegada'], ['Hora de salida'], ['Atención'], ['Recibió'], ['Firma', 'dr-c'], ['Foto', 'dr-c'], ['Códigos', 'num'], ['A metros', 'num']],
        ls.map((x) => { const v = viaje(x), m = atencion(x); return `<tr class="dr-fila${x.id === actual?.id ? ' actual' : ''}" data-id="${x.id}"><td>${fecha(v.fecha)}</td><td class="num">${v.numero}</td><td>${esc(x.dr_puntos?.nombre || '')}</td><td>${esc(x.documento || '')}</td><td>${chip(EST_P[x.estado][0], EST_P[x.estado][1])}</td><td>${hora(x.llegada_en)}</td><td>${hora(x.salida_en)}</td><td>${m ? `${m} min` : ''}</td><td>${esc(x.recibio_nombre || '')}</td><td class="dr-c">${si(x.firma_ruta, 'Con firma')}</td><td class="dr-c">${si(x.foto_ruta, 'Con foto')}</td><td class="num">${codigos(x).length || ''}</td><td class="num${num(x.distancia_m) > 300 ? ' pc-rojo' : ''}">${x.distancia_m == null ? '' : cant(Math.round(num(x.distancia_m)))}</td></tr>`; }).join(''), filas.length ? 'Ninguna con ese filtro.' : 'No hay entregas confirmadas en estas fechas.');
      const x = actual, v = x && viaje(x), img = (r, t) => (r ? (urls.get(r) ? `<a href="${esc(urls.get(r).u)}" target="_blank" rel="noopener" title="Abrir en grande"><img src="${esc(urls.get(r).u)}" alt="${t}"></a>` : '<p class="tk-tenue dr-sin">No se pudo abrir la imagen.</p>') : `<p class="tk-tenue dr-sin">Sin ${t.toLowerCase()}.</p>`);
      const d = (t, val) => `<div><small>${t}</small><b>${val || '—'}</b></div>`;
      const ficha = !x ? '<form class="dr-ficha"><p class="ck-elige"><i class="ti ti-signature" aria-hidden="true"></i> Elige una entrega de la lista.</p></form>' : `<form class="dr-ficha" novalidate><div class="cl-banda"><i class="ti ti-signature" aria-hidden="true"></i><span>${esc(x.dr_puntos?.nombre || 'Parada')}</span>${chip(EST_P[x.estado][0], EST_P[x.estado][1])}${completa(x) ? '' : chip('PRUEBA INCOMPLETA', 'amb')}<span class="dr-bloq-m">${esc(x.documento || '')}</span><span class="dr-esp"></span>${dato('Viaje', `No. ${v.numero}`)}${dato('Vehículo', esc(placa(B, v.vehiculo_id)))}${dato('Piloto', esc(nomR(B, v.piloto_id)))}</div>
        <div class="dr-bloq-s">${sec('Tiempos y ubicación', 'ti-clock-check', `<div class="dr-pod-d">${d('Llegada', horaGt(x.llegada_en))}${d('Hora de salida', horaGt(x.salida_en))}${d('Tiempo de atención', atencion(x) ? `${atencion(x)} min` : '')}${d('Sello del servidor', horaGt(x.sellado_en))}${d('Distancia al punto', x.distancia_m == null ? '' : `${cant(Math.round(num(x.distancia_m)))} m`)}${d('Precisión del GPS', x.precision_m == null ? '' : `±${Math.round(num(x.precision_m))} m`)}${d('Recibió', esc(x.recibio_nombre || ''))}${d('Motivo', esc(x.motivo || ''))}${d('Observaciones', esc(x.observaciones || ''))}</div>`)}
        ${sec('Firma', 'ti-signature', `<div class="dr-pod-i">${img(x.firma_ruta, 'Firma')}</div>`)}${sec('Fotografía', 'ti-camera', `<div class="dr-pod-i">${img(x.foto_ruta, 'Fotografía')}</div>`)}
        ${sec('Productos entregados', 'ti-package', `<div class="dr-ped-l"><table><thead><tr><th>SKU</th><th>Producto</th><th class="num">Pedido</th><th class="num">Entregado</th></tr></thead><tbody>${prods.map((y) => `<tr><td>${esc(y.p?.codigo_producto || y.p?.codigo || '')}</td><td>${esc(y.p?.nombre || '')}</td><td class="num">${cant(y.cantidad)}</td><td class="num${num(y.entregada) < num(y.cantidad) ? ' pc-rojo' : ''}">${cant(y.entregada)}</td></tr>`).join('') || '<tr><td colspan="4" class="tk-vacio">Sin productos.</td></tr>'}</tbody></table></div>`, 'dr-sec-a2')}
        ${sec('Códigos escaneados', 'ti-barcode', `<div class="dr-ped-l"><table><thead><tr><th>Código</th><th>Hora</th></tr></thead><tbody>${codigos(x).map((y) => `<tr><td>${esc(y.c)}</td><td>${hora(y.t)}</td></tr>`).join('') || '<tr><td colspan="2" class="tk-vacio">No se escanearon códigos.</td></tr>'}</tbody></table></div>`)}</div></form>`;
      marco(cont, ctx, tabla, ficha);
    }
    // Las imágenes van dentro del documento: así ya están listas al imprimir.
    const enLinea = async (r) => { try { const b = await (await fetch(urls.get(r).u)).blob(); if (!/^image/.test(b.type)) return ''; return await new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = mal; l.readAsDataURL(b); }); } catch (_) { return ''; } };
    async function comprobante() {
      const x = actual; if (!x) return aviso('Elige una entrega'); const v = viaje(x), [fo, fi] = await Promise.all([x.foto_ruta, x.firma_ruta].map((r) => (r && urls.get(r) ? enLinea(r) : ''))), t = (a, b) => `<td><b>${a}</b><br>${b || '—'}</td>`;
      window.BANCOS.imprimir('Comprobante de entrega', `<h1>Comprobante de entrega</h1><h2>Empresa: ${esc(empresaDe(ctx))} · Viaje: No. ${v.numero} · Fecha: ${fecha(v.fecha)}</h2>
        <table><tr>${t('Cliente', esc(x.dr_puntos?.nombre || ''))}${t('Dirección', esc(x.dr_puntos?.direccion || ''))}${t('Documento', esc(x.documento || ''))}</tr><tr>${t('Resultado', EST_P[x.estado][0])}${t('Motivo', esc(x.motivo || ''))}${t('Recibió', esc(x.recibio_nombre || ''))}</tr><tr>${t('Llegada', horaGt(x.llegada_en))}${t('Salida', horaGt(x.salida_en))}${t('Sello del servidor', horaGt(x.sellado_en))}</tr><tr>${t('Vehículo', esc(placa(B, v.vehiculo_id)))}${t('Piloto', esc(nomR(B, v.piloto_id)))}${t('Ubicación GPS', x.latitud == null ? '' : `${num(x.latitud).toFixed(6)}, ${num(x.longitud).toFixed(6)}${x.distancia_m == null ? '' : ` · a ${Math.round(num(x.distancia_m))} m del punto`}`)}</tr></table>
        <h3>Productos</h3><table><tr><th>SKU</th><th>Producto</th><th>Pedido</th><th>Entregado</th></tr>${prods.map((y) => `<tr><td>${esc(y.p?.codigo_producto || y.p?.codigo || '')}</td><td>${esc(y.p?.nombre || '')}</td><td>${cant(y.cantidad)}</td><td>${cant(y.entregada)}</td></tr>`).join('')}</table>
        ${codigos(x).length ? `<h3>Códigos escaneados</h3><p>${codigos(x).map((y) => `${esc(y.c)} (${hora(y.t)})`).join(' · ')}</p>` : ''}
        <table style="margin-top:14px"><tr><th style="width:50%">Firma</th><th>Fotografía</th></tr><tr><td style="text-align:center;height:220px">${fi ? `<img src="${fi}" style="max-width:100%;max-height:200px">` : 'Sin firma'}</td><td style="text-align:center">${fo ? `<img src="${fo}" style="max-width:100%;max-height:260px">` : 'Sin fotografía'}</td></tr></table>`, { orgId: ctx.sel.org, locId: ctx.sel.loc });
    }
    function exportar(formato) {
      salida(formato, { titulo: 'Pruebas de entrega', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Pruebas de entrega', archivo: 'pruebas_entrega', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fecha(f.desde)} al ${fecha(f.hasta)}`],
        columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 6), col('Cliente', 'texto', 28), col('Documento', 'texto', 16), col('Resultado', 'texto', 11), col('Llegada', 'texto', 8), col('Salida', 'texto', 8), col('Atención min', 'numero', 9), col('Recibió', 'texto', 20), col('Firma', 'texto', 6), col('Foto', 'texto', 6), col('Códigos', 'entero', 8), col('Distancia m', 'numero', 9)],
        filas: visibles().map((x) => ({ valores: [fecha(viaje(x).fecha), viaje(x).numero, x.dr_puntos?.nombre || '', x.documento || '', EST_P[x.estado][0], hora(x.llegada_en), hora(x.salida_en), atencion(x) ?? '', x.recibio_nombre || '', x.firma_ruta ? 'Sí' : 'No', x.foto_ruta ? 'Sí' : 'No', codigos(x).length, x.distancia_m == null ? '' : Math.round(num(x.distancia_m))] })) });
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { actual = null; return cargar(); } const t = e.target; if (!t.closest('.bk-filtros') || !(t.name in f) || t.name === 'buscar') return; f[t.name] = t.value; if (t.name === 'estado') { if (!visibles().includes(actual)) return elegir(visibles()[0] || null); return pintar(); } consultar(); });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar') { f.buscar = e.target.value; pintar(); } });
    cont.addEventListener('submit', (e) => e.preventDefault());
    cont.addEventListener('click', (e) => { const tr = e.target.closest('tr.dr-fila'); if (tr) return elegir(filas.find((x) => String(x.id) === tr.dataset.id)); const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'comprobante') comprobante(); else if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL'); });
    iniciar();
  };

  // ===================== Bitácora de incidencias =====================
  window.PANTALLAS['dr-bitacora'] = function (cont) {
    const ctx = abrir(cont, 'Bitácora de incidencias', 'ti-notebook'), { sb } = ctx;
    const f = { desde: suma(D.hoy(), -7), hasta: D.hoy(), origen: '', estado: '', buscar: '' };
    let B = null, filas = [], viajes = [], actual = null, nuevo = false, reloj = null, turno = 0;
    const ORIGEN = { PILOTO: 'Piloto', OFICINA: 'Oficina', SISTEMA: 'Sistema', IA: 'IA' };
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      clearInterval(reloj); nuevo = false;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-notebook'); return; }
      try { B = await base(ctx); } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      ctx.filtros(`${rango(f)}<label class="campo"><span>Origen</span><select name="origen">${opts([['', 'Todos'], ['PILOTO', 'Piloto'], ['OFICINA', 'Oficina'], ['SISTEMA', 'Sistema']], f.origen)}</select></label><label class="campo"><span>Estado</span><select name="estado">${opts([['', 'Todos'], ['ABIERTA', 'Abiertas'], ['EN ATENCIÓN', 'En atención'], ['CERRADA', 'Cerradas']], f.estado)}</select></label><label class="campo cx-prov"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Tipo, placa, piloto…" autocomplete="off"></label><div class="ec-kpis dr-bloq-k"></div>`, `${ctx.admin ? bot('nuevo', 'ti-plus', 'Nuevo', 'primario-sm') : ''}${EXPORTA}`);
      const mio = ++turno; if (!(await consultar())) return;
      // Las nuevas aparecen solas; no se interrumpe lo que se está escribiendo.
      reloj = setInterval(() => { if (!cont.isConnected || mio !== turno) return clearInterval(reloj); if (!document.hidden && !nuevo && f.hasta >= D.hoy() && !ctx.pDet.querySelector('.dr-ficha')?.contains(document.activeElement) && !ctx.pDet.querySelector('.dr-ficha[data-tocada]')) consultar(true); }, 30000);
    }
    async function consultar(callado) {
      if (malRango(f)) { aviso('Revisa las fechas: la inicial no puede ser posterior a la final.'); return false; }
      const loc = ctx.sel.loc, d1 = dia(f.desde)[0], d2 = dia(f.hasta)[1];
      try {
        const [b, i] = await Promise.all([leerTodo(() => sb.from('dr_bitacora').select('*').eq('localidad_id', loc).gte('inicio_en', d1).lt('inicio_en', d2).order('inicio_en', { ascending: false }).order('id')),
          leerTodo(() => sb.from('dr_incidentes').select('*').eq('localidad_id', loc).gte('creado_en', d1).lt('creado_en', d2).neq('estado', 'DESCARTADO').order('id')).catch(() => [])]);
        // Los atrasos con minutos se registran y se cierran en «Tiempos de recorrido»: aquí solo se consultan.
        const at = i.map((x) => ({ ...x, id: `i${x.id}`, ajeno: true, gravedad: num(x.minutos) >= 45 ? 'ALTA' : num(x.minutos) >= 20 ? 'MEDIA' : 'BAJA', inicio_en: x.creado_en, valor: x.minutos, estado: x.estado === 'TERMINADO' ? 'CERRADA' : x.estado === 'CONFIRMADO' ? 'EN ATENCIÓN' : 'ABIERTA', atendido_por: x.revisado_por, atendido_en: x.revisado_en }));
        const ids = [...new Set([...b, ...at].map((x) => x.viaje_id).filter(Boolean))], vs = await enLotes(ids, (l) => sb.from('dr_viajes').select('id, numero, fecha, vehiculo_id, piloto_id').in('id', l).order('id'));
        if (callado && nuevo) return true;
        viajes = vs; at.forEach((x) => { const v = viajes.find((y) => y.id === x.viaje_id); x.vehiculo_id = v?.vehiculo_id; x.rutero_id = v?.piloto_id; });
        filas = [...b, ...at].sort((x, y) => new Date(y.inicio_en) - new Date(x.inicio_en));
      } catch (e) { if (!callado) sinScript(ctx, e); return false; }
      actual = filas.find((x) => x.id === actual?.id) || visibles()[0] || null; pintar(); return true;
    }
    const visibles = () => { const q = f.buscar.trim().toLowerCase(); return filas.filter((x) => (!f.origen || x.origen === f.origen) && (!f.estado || x.estado === f.estado) && (!q || `${x.tipo} ${x.descripcion || ''} ${placa(B, x.vehiculo_id)} ${nomR(B, x.rutero_id)}`.toLowerCase().includes(q))); };
    const nViaje = (x) => { const v = viajes.find((y) => y.id === x.viaje_id); return v ? `No. ${v.numero}` : ''; };
    function pintar() {
      const ls = visibles(), c = (fn) => filas.filter(fn).length, ab = c((x) => x.estado === 'ABIERTA'), al = c((x) => x.gravedad === 'ALTA' && x.estado !== 'CERRADA');
      const detK = (t, ok) => D.det.ventana(t, [['Fecha y hora', 'texto', (x) => horaGt(x.inicio_en)], ['Tipo', 'texto', (x) => x.tipo], ['Valor medido', 'texto', medida], ['Gravedad', 'texto', (x) => nivel(x.gravedad)], ['Viaje', 'texto', nViaje], ['Vehículo', 'texto', (x) => placa(B, x.vehiculo_id)], ['Piloto', 'texto', (x) => nomR(B, x.rutero_id)], ['Descripción', 'texto', (x) => x.descripcion], ['Estado', 'texto', (x) => D.det.legible(x.estado)]], filas.filter(ok), { abre: (x) => D.det.viaje(x.viaje_id) });
      kpis(ctx, [['Abiertas', ab, ab ? 'ec-alerta' : '', detK('Abiertas', (x) => x.estado === 'ABIERTA')], ['Graves sin cerrar', al, al ? 'ec-alerta' : '', detK('Graves sin cerrar', (x) => x.gravedad === 'ALTA' && x.estado !== 'CERRADA')], ['Del piloto', c((x) => x.origen === 'PILOTO'), '', detK('Del piloto', (x) => x.origen === 'PILOTO')], ['Del sistema', c((x) => x.origen === 'SISTEMA'), '', detK('Del sistema', (x) => x.origen === 'SISTEMA')]]);
      const tabla = lista([['Fecha y hora'], ['Tipo'], ['Valor medido'], ['Gravedad'], ['Origen'], ['Viaje'], ['Vehículo'], ['Piloto'], ['Descripción'], ['Estado']], ls.map((x) => `<tr class="dr-fila${x === actual && !nuevo ? ' actual' : ''}" data-id="${x.id}"><td>${horaGt(x.inicio_en)}</td><td class="fuerte">${esc(x.tipo)}</td><td>${medida(x)}</td><td>${chip(nivel(x.gravedad), GRAV[x.gravedad])}</td><td>${ORIGEN[x.origen] || ''}</td><td>${nViaje(x)}</td><td>${esc(placa(B, x.vehiculo_id))}</td><td>${esc(nomR(B, x.rutero_id))}</td><td>${esc(x.descripcion || '')}</td><td>${chip(x.estado, EST_B[x.estado])}</td></tr>`).join(''), filas.length ? 'Ninguna con ese filtro.' : 'Sin incidencias en estas fechas.');
      marco(cont, ctx, tabla, ficha()); mapaPunto(ctx.pDet.querySelector('.dr-mapa-ficha'), !nuevo && conGps(actual) ? pt(actual) : null);
    }
    function ficha() {
      const x = nuevo ? { origen: 'OFICINA', tipo: 'OTRO', gravedad: 'MEDIA', estado: 'ABIERTA', inicio_en: new Date().toISOString() } : actual;
      if (!x) return '<form class="dr-ficha"><p class="ck-elige"><i class="ti ti-notebook" aria-hidden="true"></i> Elige una incidencia de la lista.</p></form>';
      const e = ctx.admin && !x.ajeno, dis = e ? '' : 'disabled', fijo = e && x.origen === 'OFICINA' ? '' : 'disabled';
      return `<form class="dr-ficha" novalidate><div class="cl-banda"><i class="ti ti-notebook" aria-hidden="true"></i><span>${nuevo ? 'Nueva incidencia' : esc(x.tipo)}</span>${chip(x.estado, EST_B[x.estado])}<span class="dr-bloq-m">${nuevo ? '' : [nViaje(x), placa(B, x.vehiculo_id), nomR(B, x.rutero_id)].filter(Boolean).map(esc).join(' · ')}</span><span class="dr-esp"></span>${nuevo ? '' : `${dato('Empezó', horaGt(x.inicio_en))}${dato('Terminó', hora(x.fin_en))}${dato('Valor medido', medida(x))}`}
          ${e ? `<div class="dr-ficha-acc">${nuevo ? '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>' : ''}<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button></div>` : ''}</div><p class="modal-error tk-error" role="alert"></p>
        <div class="dr-bloq-s">${sec('Qué pasó', 'ti-alert-triangle', `<div class="dr-sec-g">${campo('Tipo', `<select name="tipo" ${fijo}>${opts(T_PILOTO.includes(x.tipo) ? T_PILOTO : [x.tipo, ...T_PILOTO], x.tipo)}</select>`, 'dr-2')}${campo('Gravedad', `<select name="gravedad" ${dis}>${opts(NIVELES, x.gravedad)}</select>`)}${campo('Origen', `<input value="${ORIGEN[x.origen] || ''}" disabled>`)}
            ${nuevo ? campo('Vehículo', `<select name="vehiculo_id">${opts(B.vehiculos.filter((v) => v.estado !== 'INACTIVO').map((v) => [v.id, v.placa]), '', '')}</select>`, 'dr-2') + campo('Piloto', `<select name="rutero_id">${opts(B.ruteros.filter((v) => v.activo !== false).map((v) => [v.id, v.nombre]), '', '')}</select>`, 'dr-2') : ''}${campo('Descripción', `<textarea name="descripcion" rows="3" maxlength="300" ${fijo}>${esc(x.descripcion || '')}</textarea>`, 'dr-4')}</div>`)}
          ${sec('Seguimiento', 'ti-checks', `<div class="dr-sec-g">${campo('Estado', `<select name="estado_b" ${dis}>${opts([['ABIERTA', 'Abierta'], ['EN ATENCIÓN', 'En atención'], ['CERRADA', 'Cerrada']], x.estado)}</select>`, 'dr-2')}${campo('Atendió', `<input value="${esc([x.atendido_por, x.atendido_en ? horaGt(x.atendido_en) : ''].filter(Boolean).join(' · '))}" disabled>`, 'dr-2')}${campo('Qué se hizo', `<textarea name="resolucion" rows="3" maxlength="300" ${dis}>${esc(x.resolucion || '')}</textarea>`, 'dr-4')}</div>${x.ajeno ? '<small class="tk-tenue">Es un atraso con minutos: se confirma o se termina en «Tiempos de recorrido».</small>' : ''}`)}
          ${sec('Lugar', 'ti-map-2', '<div class="dr-mapa dr-mapa-ficha"></div>', 'dr-bloq-mapa')}</div></form>`;
    }
    async function guardar(form) {
      const el = form.elements, er = form.querySelector('.modal-error'); er.textContent = ''; const x = nuevo ? {} : actual, mayus = (k) => el[k].value.trim().toUpperCase() || null, d = { gravedad: el.gravedad.value, estado: el.estado_b.value, resolucion: mayus('resolucion') };
      if (d.estado === 'CERRADA' && !d.resolucion) { er.textContent = 'Escribe qué se hizo antes de cerrar la incidencia.'; el.resolucion.focus(); return; }
      if (nuevo || x.origen === 'OFICINA') { d.tipo = el.tipo.value; d.descripcion = mayus('descripcion'); if (!d.descripcion) { er.textContent = 'Describe la incidencia.'; el.descripcion.focus(); return; } }
      if (d.estado !== (x.estado || 'ABIERTA')) { d.atendido_por = usuario(); d.atendido_en = new Date().toISOString(); if (d.estado === 'CERRADA' && !x.fin_en) d.fin_en = d.atendido_en; }
      if (nuevo) Object.assign(d, { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, origen: 'OFICINA', vehiculo_id: Number(el.vehiculo_id.value) || null, rutero_id: Number(el.rutero_id.value) || null });
      const b = form.querySelector('[type=submit]'); b.disabled = true;
      const r = nuevo ? await sb.from('dr_bitacora').insert(d).select('id').single() : await sb.from('dr_bitacora').update(d).eq('id', x.id).select('id').single(); b.disabled = false;
      if (r.error) { er.textContent = err(r.error); return; }
      nuevo = false; actual = { id: r.data.id }; aviso('Incidencia guardada'); await consultar();
    }
    function exportar(formato) {
      salida(formato, { titulo: 'Bitácora de incidencias', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Bitácora', archivo: 'bitacora_incidencias', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fecha(f.desde)} al ${fecha(f.hasta)}`],
        columnas: [col('Fecha y hora', 'texto', 13), col('Tipo', 'texto', 22), col('Medida', 'texto', 12), col('Gravedad', 'texto', 9), col('Origen', 'texto', 9), col('Viaje', 'texto', 8), col('Vehículo', 'texto', 10), col('Piloto', 'texto', 22), col('Descripción', 'texto', 34), col('Estado', 'texto', 12), col('Qué se hizo', 'texto', 30)], filas: visibles().map((x) => ({ valores: [horaGt(x.inicio_en), x.tipo, medida(x), nivel(x.gravedad), ORIGEN[x.origen] || '', nViaje(x), placa(B, x.vehiculo_id), nomR(B, x.rutero_id), x.descripcion || '', x.estado, x.resolucion || ''] })) });
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { actual = null; return cargar(); } const t = e.target; if (t.closest('.dr-ficha')) t.form.dataset.tocada = '1'; if (!t.closest('.bk-filtros') || !(t.name in f) || t.name === 'buscar') return; f[t.name] = t.value; if (['desde', 'hasta'].includes(t.name)) return consultar(); if (!visibles().includes(actual)) actual = visibles()[0] || null; pintar(); });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar') { f.buscar = e.target.value; pintar(); } });
    cont.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('.dr-ficha') && (nuevo || (actual && !actual.ajeno)) && ctx.admin) guardar(e.target); });
    cont.addEventListener('click', (e) => { const tr = e.target.closest('tr.dr-fila'); if (tr) { nuevo = false; actual = filas.find((x) => String(x.id) === tr.dataset.id); return pintar(); } const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'nuevo') { nuevo = true; pintar(); } else if (a === 'cancelar') { nuevo = false; pintar(); } else if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL'); });
    iniciar();
  };
  // Lo usan Entregas (celular) y Planificación.
  D.registros = { T_PILOTO, TRABAJA };
  // Piezas de pantalla que comparte el motor (distribucion_procesos.js).
  D.piezas = { nivel, hora, fecha, h5, suma, dia, opts, bot, EXPORTA, dato, sec, chip, campo, rango, malRango, enLotes, nomR, placa, marco, lista, kpis, abrir, medida, GRAV, EST_B };
})();
