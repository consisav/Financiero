// Distribución y Rutas (script 454) · Seguimiento y reportes:
//   Mapa en vivo: última posición de cada vehículo en ruta, su recorrido del día y el estado de cada parada.
//   Tablero: avance del día por viaje, efectividad, kilómetros y cobros, con gráficas.
//   Reportes (PDF, Excel y gráficas): hoja de ruta, manifiesto de carga del período, entregas por cliente o ruta,
//   devoluciones y no entregas por motivo, kilómetros y combustible por vehículo, productividad por rutero y
//   liquidación diaria de efectivo.
(function () {
  const { esc } = window.UI;
  const { fmt } = window.BANCOS, { montar } = window.DR;
  const D = window.DR;
  const { num, r2, cant, kpi, horaGt, err, aviso, empresaDe, leerTodo, falta, conGps, col, salida, marcaViaje, base } = D;
  const G = () => window.GRAFICAS;
  window.PANTALLAS = window.PANTALLAS || {};
  const COLOR_PARADA = { PENDIENTE: '#6b7280', ENTREGADA: '#1f9d74', PARCIAL: '#e07b39', RECHAZADA: '#c92a2a', 'NO VISITADA': '#c92a2a' };
  const { ventana, legible } = D.det;
  const cobroOk = (p) => ['ENTREGADA', 'PARCIAL'].includes(p.estado);
  const cobro = ['Cobrado Q', 'monto', (p) => (cobroOk(p) ? num(p.cobro_valor) : 0)];
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  // Paradas, productos y carga de un grupo de viajes (de 200 en 200 ids).
  async function detalle(sb, viajes, { productos = false, carga = false } = {}) {
    const ids = viajes.map((v) => v.id), out = { paradas: [], pprods: [], carga: [] };
    for (let i = 0; i < ids.length; i += 200) {
      const lote = ids.slice(i, i + 200);
      out.paradas.push(...await leerTodo(() => sb.from('dr_viaje_paradas').select('*, dr_puntos(nombre, cliente_id)').in('viaje_id', lote).order('id')));
      if (carga) out.carga.push(...await leerTodo(() => sb.from('dr_viaje_productos').select('*').in('viaje_id', lote).order('id')));
    }
    if (productos) for (let i = 0; i < out.paradas.length; i += 300) out.pprods.push(...await leerTodo(() => sb.from('dr_parada_productos').select('*').in('parada_id', out.paradas.slice(i, i + 300).map((p) => p.id)).order('id')));
    return out;
  }

  // ===================== Mapa en vivo =====================
  window.PANTALLAS['dr-mapa'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Mapa en vivo', icono: 'ti-map-route', clase: 'bk-movimientos bm-solo cx-rep dr-vivo', grupo: 'Distribución y Rutas · Seguimiento' });
    const { sb } = ctx;
    // «Recorrido GPS» del cierre abre el mapa en la fecha y el viaje elegidos.
    let pedido = null; try { pedido = JSON.parse(sessionStorage.getItem('dr-mapa') || 'null'); sessionStorage.removeItem('dr-mapa'); } catch { /* sin pedido */ }
    if (pedido?.loc) { ctx.sel.org = pedido.org; ctx.sel.loc = pedido.loc; }
    const f = { fecha: pedido?.fecha || D.hoy(), viaje: pedido?.viaje || null };
    let B = null, rutas = [], reloj = null, primera = true;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-map-route'); return; }
      try { B = await base(ctx); const r = await sb.from('dr_rutas').select('id, codigo, nombre, color').eq('localidad_id', ctx.sel.loc); rutas = r.data || []; } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label>`, '<span class="tk-tenue" data-reloj></span><button type="button" class="boton secundario-sm" data-accion="actualizar"><i class="ti ti-refresh" aria-hidden="true"></i> Actualizar</button>');
      ctx.pDet.innerHTML = '<div class="bm-form cx-form cl-clasico dr-vivo-g"><div class="dr-mapa dr-mapa-vivo"></div><aside class="dr-vivo-l"></aside></div>';
      window.CUENTAS_XLSX.ajustarAlto(cont);
      primera = true; await refrescar();
      clearInterval(reloj);
      reloj = setInterval(() => { if (!cont.isConnected) return clearInterval(reloj); if (f.fecha === D.hoy()) refrescar(); }, 30000);
    }
    async function refrescar() {
      const el = ctx.pDet.querySelector('.dr-mapa-vivo'), lista = ctx.pDet.querySelector('.dr-vivo-l'); if (!el) return;
      const { data: vs } = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', f.fecha).in('estado', ['EN RUTA', 'CERRADO', 'CARGANDO']).order('numero');
      const viajes = vs || [];
      const { paradas } = await detalle(sb, viajes);
      const pIds = [...new Set(paradas.map((p) => p.punto_id).filter(Boolean))];
      const pts = pIds.length ? (await sb.from('dr_puntos').select('id, nombre, latitud, longitud').in('id', pIds)).data || [] : [];
      const pos = viajes.length ? await leerTodo(() => sb.from('dr_posiciones').select('viaje_id, latitud, longitud, velocidad_kmh, registrado_en').in('viaje_id', viajes.map((v) => v.id)).order('registrado_en')) : [];
      try {
        const L = await D.leaflet();
        let m = el._mapa;
        if (!m || primera) m = await D.mapa(el, { zoom: 11 });
        m.eachLayer((c) => { if (!(c instanceof L.TileLayer)) m.removeLayer(c); });
        const todas = [], bods = new Set(); if (f.viaje && !viajes.some((v) => v.id === f.viaje)) f.viaje = null;
        viajes.filter((v) => !f.viaje || v.id === f.viaje).forEach((v) => {
          const persona = B.ruteros.find((x) => x.id === v.piloto_id)?.nombre || '', bod = B.bodegas.find((x) => x.id === v.bodega_id);
          if (conGps(bod) && (f.viaje || !bods.has(bod.id))) { bods.add(bod.id);
            const sale = (f.viaje ? [v] : viajes.filter((x) => x.bodega_id === bod.id)).map((x) => `${esc(horaGt(x.salida_en).slice(-5) || '—')} · ${esc(B.ruteros.find((y) => y.id === x.piloto_id)?.nombre || `Viaje ${x.numero}`)}`).join('<br>');
            todas.push(D.marcador(L, [num(bod.latitud), num(bod.longitud)], 'B', { bodega: true, color: '#d9480f', titulo: bod.nombre }).bindPopup(`<b>${esc(bod.nombre)}</b><br>Despacho<br>${sale}`).addTo(m)); }
          const color = rutas.find((r) => r.id === v.ruta_id)?.color || '#2f6fd6';
          const ps = paradas.filter((p) => p.viaje_id === v.id).sort((a, b) => a.orden - b.orden);
          ps.forEach((p, i) => { const pu = pts.find((x) => x.id === p.punto_id); const ll = conGps(p) && p.estado !== 'PENDIENTE' ? [num(p.latitud), num(p.longitud)] : conGps(pu) ? [num(pu.latitud), num(pu.longitud)] : null; if (!ll) return;
            const mk = D.marcador(L, ll, i + 1, { color: COLOR_PARADA[p.estado], titulo: pu?.nombre }).bindPopup(`<b>${esc(pu?.nombre || '')}</b><br>${esc(p.estado)}${p.llegada_en ? ` · ${esc(horaGt(p.llegada_en))}` : ''}${p.motivo ? `<br>${esc(p.motivo)}` : ''}`).addTo(m); todas.push(mk); });
          const rec = pos.filter((x) => x.viaje_id === v.id).map((x) => [num(x.latitud), num(x.longitud)]);
          if (rec.length > 1) L.polyline(rec, { color, weight: 3, opacity: 0.75, dashArray: '6 6' }).addTo(m);
          // Con un viaje elegido, cada señal del celular con su hora y velocidad.
          if (f.viaje) pos.filter((x) => x.viaje_id === v.id).forEach((x) => L.circleMarker([num(x.latitud), num(x.longitud)], { radius: 4, color: '#fff', weight: 1, fillColor: color, fillOpacity: 1 }).bindTooltip(`${esc(persona)} · ${esc(horaGt(x.registrado_en).slice(-5))}${x.velocidad_kmh != null ? ` · ${Math.round(num(x.velocidad_kmh))} km/h` : ''}`).addTo(m));
          if (rec.length) { const u = pos.filter((x) => x.viaje_id === v.id).at(-1); const mk = L.marker(rec.at(-1), { icon: L.divIcon({ html: `<div class="dr-camion" style="--c:${color}"><i class="ti ti-truck" aria-hidden="true"></i><span>${esc(persona.split(' ').slice(0, 2).join(' ') || B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || '')}</span></div>`, className: 'dr-pin-caja', iconSize: [90, 28], iconAnchor: [14, 14] }) })
            .bindPopup(`<b>Viaje ${v.numero}</b>${persona ? `<br>${esc(persona)}` : ''}<br>${esc(B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || '')} · ${esc(horaGt(u.registrado_en))}${u.velocidad_kmh != null ? ` · ${Math.round(num(u.velocidad_kmh))} km/h` : ''}`).addTo(m); todas.push(mk); }
        });
        if (primera && todas.length) m.fitBounds(L.featureGroup(todas).getBounds().pad(0.15));
        primera = false;
      } catch (e) { el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; }
      lista.innerHTML = viajes.map((v) => { const ps = paradas.filter((p) => p.viaje_id === v.id), h = ps.filter((p) => p.estado !== 'PENDIENTE').length; const u = pos.filter((x) => x.viaje_id === v.id).at(-1);
        const min = u ? Math.round((Date.now() - new Date(u.registrado_en)) / 60000) : null;
        return `<div class="dr-vivo-v${v.id === f.viaje ? ' elegido' : ''}" role="button" tabindex="0" aria-pressed="${v.id === f.viaje}" data-viaje="${v.id}" title="Ver solo el recorrido de esta persona"><b><span class="dr-color" style="--c:${esc(rutas.find((r) => r.id === v.ruta_id)?.color || '#2f6fd6')}"></span>${esc(rutas.find((r) => r.id === v.ruta_id)?.nombre || `Viaje ${v.numero}`)}</b> ${marcaViaje(v.estado)}
          <small>${esc(B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || '')} · ${esc(B.ruteros.find((x) => x.id === v.piloto_id)?.nombre || '')}</small>
          <div class="dr-m-prog"><div style="width:${ps.length ? Math.round((h / ps.length) * 100) : 0}%"></div></div><small>${h} de ${ps.length} paradas · ${u ? `GPS hace ${min < 1 ? 'menos de 1' : min} min` : 'sin GPS'}${min != null && min > 15 && v.estado === 'EN RUTA' ? ' <span class="dr-ambar">(sin señal)</span>' : ''}</small>${v.salida_en ? `<small>Despacho ${esc(horaGt(v.salida_en).slice(-5))}</small>` : ''}</div>`; }).join('') || '<p class="tk-vacio">No hay viajes despachados en esta fecha.</p>';
      const r = cont.querySelector('[data-reloj]'); if (r) r.textContent = `Actualizado ${new Date().toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' })}${f.fecha === D.hoy() ? ' · cada 30 s' : ''}`;
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargar();
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); f.viaje = null; primera = true; return refrescar(); }
    });
    const elegir = async (el) => { const id = Number(el.dataset.viaje); f.viaje = f.viaje === id ? null : id; primera = true; await refrescar(); cont.querySelector(`.dr-vivo-v[data-viaje="${id}"]`)?.focus(); };
    cont.addEventListener('click', (e) => { if (e.target.closest('[data-accion=actualizar]')) return refrescar(); const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v) elegir(v); });
    cont.addEventListener('keydown', (e) => { const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v && ['Enter', ' '].includes(e.key)) { e.preventDefault(); elegir(v); } });
    iniciar();
  };

  // ===================== Tablero =====================
  window.PANTALLAS['dr-tablero'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Tablero de distribución', icono: 'ti-layout-dashboard', clase: 'bk-movimientos bm-solo cx-rep dr-tab', grupo: 'Distribución y Rutas · Seguimiento' });
    const { sb } = ctx;
    const f = { fecha: D.hoy() };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-layout-dashboard'); return; }
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label>`, '<button type="button" class="boton secundario-sm" data-accion="actualizar"><i class="ti ti-refresh" aria-hidden="true"></i> Actualizar</button>');
      let B, rutas, viajes, det, sem;
      try {
        B = await base(ctx);
        rutas = (await sb.from('dr_rutas').select('id, codigo, nombre, tiempo_min, hora_salida').eq('localidad_id', ctx.sel.loc)).data || [];
        const v = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', f.fecha).neq('estado', 'ANULADO').order('numero'); if (v.error) throw v.error;
        viajes = v.data || []; det = await detalle(sb, viajes);
        const d7 = new Date(`${f.fecha}T12:00:00`); d7.setDate(d7.getDate() - 6);
        const s = await sb.from('dr_viajes').select('id, fecha, ruta_id').eq('localidad_id', ctx.sel.loc).gte('fecha', d7.toISOString().slice(0, 10)).lte('fecha', f.fecha).neq('estado', 'ANULADO');
        sem = { viajes: s.data || [] }; sem.det = await detalle(sb, sem.viajes);
      } catch (e) { return falta(ctx, e); }
      const ps = det.paradas, hechas = ps.filter((p) => p.estado !== 'PENDIENTE'), ok = ps.filter((p) => ['ENTREGADA', 'PARCIAL'].includes(p.estado));
      const kmDia = viajes.reduce((t, v) => t + (v.km_final != null && v.km_inicial != null ? num(v.km_final) - num(v.km_inicial) : 0), 0);
      const cobrado = ps.filter((p) => p.forma_pago === 'EFECTIVO' && ['ENTREGADA', 'PARCIAL'].includes(p.estado)).reduce((t, p) => t + num(p.cobro_valor), 0);
      const ahora = new Date();
      const fila = (v) => { const pv = ps.filter((p) => p.viaje_id === v.id), h = pv.filter((p) => p.estado !== 'PENDIENTE').length, r = rutas.find((x) => x.id === v.ruta_id);
        // Atraso: avance real contra el esperado según la hora de salida y el tiempo estimado de la ruta.
        let estado = marcaViaje(v.estado);
        if (v.estado === 'EN RUTA' && r?.tiempo_min && v.salida_en && f.fecha === D.hoy()) { const trans = (ahora - new Date(v.salida_en)) / 60000, esperado = Math.min(1, trans / r.tiempo_min), real = pv.length ? h / pv.length : 1;
          const atraso = Math.round((esperado - real) * r.tiempo_min); estado = atraso > 20 ? `<span class="pc-marca anulada">Atraso ${atraso} min</span>` : '<span class="pc-marca aprobada">En ruta · a tiempo</span>'; }
        return `<tr${window.DETALLE.attr(D.det.viaje(v.id))}><td class="num fuerte">${v.numero}</td><td>${esc(r?.nombre || 'Sin ruta')}</td><td>${esc(B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || '')}</td><td>${esc(B.ruteros.find((x) => x.id === v.piloto_id)?.nombre || '')}</td>
          <td class="num">${h} / ${pv.length}</td><td><div class="dr-m-prog dr-prog-t"><div style="width:${pv.length ? Math.round((h / pv.length) * 100) : 0}%"></div></div></td><td>${estado}</td></tr>`; };
      const porRuta = new Map(); sem.det.paradas.forEach((p) => { const v = sem.viajes.find((x) => x.id === p.viaje_id); const k = rutas.find((r) => r.id === v?.ruta_id)?.nombre || 'Sin ruta'; const a = porRuta.get(k) || { t: 0, ok: 0 }; a.t++; if (['ENTREGADA', 'PARCIAL'].includes(p.estado)) a.ok++; porRuta.set(k, a); });
      const motivos = new Map(); sem.det.paradas.filter((p) => p.motivo).forEach((p) => motivos.set(p.motivo, (motivos.get(p.motivo) || 0) + 1));
      const dv = (t, xs, extra) => D.det.viajes(t, xs, { B, rutas }, extra), kmDe = (v) => (v.km_final != null && v.km_inicial != null ? num(v.km_final) - num(v.km_inicial) : 0);
      const conCobro = ps.filter((p) => p.forma_pago === 'EFECTIVO' && cobroOk(p));
      const g1 = G().barras('Efectividad de entrega por ruta · últimos 7 días (%)', [...porRuta.entries()].map(([k, a]) => ({ etiqueta: k, valor: pct(a.ok, a.t), texto: `${pct(a.ok, a.t)} % (${a.ok}/${a.t})` })).sort((a, b) => b.valor - a.valor));
      const g2 = G().barras('Motivos de no entrega · últimos 7 días', [...motivos.entries()].map(([k, n]) => ({ etiqueta: k, valor: n, texto: String(n) })).sort((a, b) => b.valor - a.valor), G().COLORES.NARANJA);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">
        <div class="ec-kpis">${kpi('Viajes', viajes.length, '', dv('Viajes', viajes))}${kpi('En ruta', viajes.filter((v) => v.estado === 'EN RUTA').length, '', dv('En ruta', viajes.filter((v) => v.estado === 'EN RUTA')))}${kpi('Entregas', `${hechas.length} / ${ps.length}`, ps.length && hechas.length === ps.length ? 'ec-fin' : '', D.det.paradas('Entregas', ps, viajes))}
          ${kpi('Efectividad', `${pct(ok.length, hechas.length || 0)} %`, '', D.det.paradas('Efectividad', hechas, viajes, [], { nota: `Entregadas o parciales: ${ok.length} de ${hechas.length} visitas cerradas.` }))}${kpi('Km recorridos', cant(r2(kmDia)), '', dv('Km recorridos', viajes, [['Km inicial', 'numero', (v) => v.km_inicial ?? ''], ['Km final', 'numero', (v) => v.km_final ?? ''], ['Km', 'suma', kmDe]]))}${kpi('Efectivo cobrado', `Q ${fmt.monto(cobrado)}`, '', D.det.paradas('Efectivo cobrado', conCobro, viajes, [cobro]))}</div>
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th class="num">No.</th><th>Ruta</th><th>Vehículo</th><th>Piloto</th><th class="num">Avance</th><th></th><th>Estado</th></tr></thead>
          <tbody>${viajes.map(fila).join('') || '<tr><td colspan="7" class="tk-vacio">No hay viajes en esta fecha.</td></tr>'}</tbody></table></div>
        <section class="pr-graficas dr-graf">${g1 || ''}${g2 || ''}</section>
      </div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargar();
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); return cargar(); }
    });
    cont.addEventListener('click', (e) => { if (e.target.closest('[data-accion=actualizar]')) cargar(); });
    iniciar();
  };

  // ===================== Reportes =====================
  // op.calcular({ ctx, B, rutas, prods, viajes, det, f }) -> { columnas, filas, graficas, parametros }
  // Con op.vistas ([[clave, título, icono]]) calcular devuelve un resultado por clave y la pantalla los muestra en pestañas.
  // Sin op.vistas, los datos y las gráficas van en dos paletas (pestañas): cada una usa toda la pantalla y lo que no cabe
  // pasa a otra página, sin desplazar. R.paleta: título de la paleta de datos; R.barras: { titulo, items } para verlas todas por páginas.
  function reporte(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep dr-rep', grupo: `Distribución y Rutas · ${op.grupo || 'Reportes'}` });
    const { sb } = ctx;
    const h = D.hoy(), ini = `${h.slice(0, 8)}01`;
    const f = { desde: op.unDia || op.unViaje ? h : ini, hasta: h, ruta: '', vehiculo: '', rutero: '', agrupar: op.agrupar?.[0]?.[0] || '', viaje: '', precio: '', tolerancia: '15', mano: '' };
    let B = null, rutas = [], prods = [], R = null, V = null, vista = op.vistas?.[0][0], viajesDia = [], abre = true, turno = 0, paleta = 'DATOS', pag = 0, pagG = 0;
    const delDia = async () => { const { data, error } = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', f.desde).neq('estado', 'ANULADO').order('numero'); if (error) throw error; return data || []; };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      try {
        B = await base(ctx);
        rutas = (await sb.from('dr_rutas').select('*').eq('localidad_id', ctx.sel.loc).order('codigo')).data || [];
        if (op.unViaje) {
          viajesDia = await delDia();
          // Al abrir o cambiar de empresa, si hoy no hay viajes se muestra el último día que sí tiene.
          if (abre && !viajesDia.length) {
            const u = await sb.from('dr_viajes').select('fecha').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADO').order('fecha', { ascending: false }).limit(1);
            if (u.error) throw u.error;
            if (u.data?.length) { f.desde = String(u.data[0].fecha).slice(0, 10); viajesDia = await delDia(); }
          }
          abre = false;
        }
      } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      const sel = (n, t, lista, v) => `<label class="campo"><span>${t}</span><select name="${n}"><option value="">Todos</option>${lista.map(([id, tx]) => `<option value="${id}" ${String(v) === String(id) ? 'selected' : ''}>${esc(tx)}</option>`).join('')}</select></label>`;
      ctx.filtros(op.unViaje
        ? `<label class="campo"><span>Fecha</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo dr-2"><span>Viaje</span><select name="viaje">${viajesDia.map((v) => `<option value="${v.id}" ${String(f.viaje) === String(v.id) ? 'selected' : ''}>No. ${v.numero} · ${esc(rutas.find((r) => r.id === v.ruta_id)?.nombre || 'sin ruta')} · ${esc(B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || '')}</option>`).join('')}</select></label>`
        : `<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label>${op.filtros ? op.filtros(f) : ''}
          ${op.soloFechas ? '' : `${sel('ruta', 'Ruta', rutas.map((r) => [r.id, `${r.codigo} · ${r.nombre}`]), f.ruta)}${sel('vehiculo', 'Vehículo', B.vehiculos.map((v) => [v.id, `${v.codigo} · ${v.placa}`]), f.vehiculo)}${sel('rutero', 'Rutero', B.ruteros.map((r) => [r.id, r.nombre]), f.rutero)}`}
          ${op.agrupar ? `<label class="campo"><span>Agrupar por</span><select name="agrupar">${op.agrupar.map(([k, t]) => `<option value="${k}" ${f.agrupar === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}`,
        '<button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>');
      await consultar();
    }
    async function consultar() {
      const mio = ++turno; // si cambian los filtros mientras consulta, solo se muestra la última consulta
      if (!op.unViaje && (!f.desde || !f.hasta || f.desde > f.hasta)) { R = V = null; ctx.pDet.innerHTML = ctx.vacio('Revisa las fechas: la inicial no puede ser posterior a la final.', 'ti-calendar-exclamation'); return; }
      ctx.pDet.innerHTML = '<p class="vacio">Consultando…</p>';
      let viajes;
      try {
        if (op.unViaje) { f.viaje = f.viaje && viajesDia.some((v) => String(v.id) === String(f.viaje)) ? f.viaje : viajesDia[0]?.id || ''; viajes = viajesDia.filter((v) => String(v.id) === String(f.viaje)); }
        else {
          const q = () => {
            let x = sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).gte('fecha', f.desde).lte('fecha', f.hasta).neq('estado', 'ANULADO').order('fecha').order('numero');
            if (f.ruta) x = x.eq('ruta_id', Number(f.ruta)); if (f.vehiculo) x = x.eq('vehiculo_id', Number(f.vehiculo));
            if (f.rutero) x = x.or(`piloto_id.eq.${Number(f.rutero)},ayudante_id.eq.${Number(f.rutero)}`);
            return x;
          };
          viajes = await leerTodo(q);
        }
        const det = await detalle(sb, viajes, { productos: op.productos, carga: op.carga });
        // Solo los productos de estos viajes (no todo el catálogo de la empresa).
        if (op.productos) {
          const ids = [...new Set([...det.pprods, ...det.carga].map((x) => x.producto_id).filter(Boolean))], suyos = [];
          for (let i = 0; i < ids.length; i += 200) suyos.push(...await leerTodo(() => sb.from('productos').select('id, codigo, codigo_producto, nombre').in('id', ids.slice(i, i + 200)).order('id')));
          if (mio !== turno) return; prods = suyos;
        }
        const res = await op.calcular({ ctx, B, rutas, prods, viajes, det, f }); if (mio !== turno) return; pag = pagG = 0;
        R = op.vistas ? (V = res)[vista] : res;
      } catch (e) { return mio === turno ? falta(ctx, e) : null; }
      pintar();
    }
    const apilado = () => matchMedia('(max-width: 900px), (max-width: 1000px) and (max-height: 500px), (max-width: 1366px) and (hover: none)').matches;
    const paginador = (attr, p, ps, txt) => `<div class="af3-pg dr-pg"><span>${txt}</span>${[[-1, 'left', 'Página anterior', p > 0], [1, 'right', 'Página siguiente', p < ps - 1]].map(([d, i, t, ok]) => `<button type="button" class="icono-boton" ${attr}="${d}" ${ok ? '' : 'disabled'} aria-label="${t}"><i class="ti ti-chevron-${i}" aria-hidden="true"></i></button>`).join('')}</div>`;
    // Filas que caben (cada una puede medir distinto); el total queda siempre a la vista.
    function paginarDatos() {
      const caja = ctx.pDet.querySelector('.dr-datos'); if (!caja) return;
      caja.parentElement.querySelector('.dr-pg')?.remove();
      const trs = [...caja.querySelectorAll('tbody tr')], tot = trs.at(-1)?.classList.contains('pr-t') ? trs.pop() : null; trs.forEach((r) => { r.hidden = false; });
      if (apilado() || trs.length < 2) return;
      const hs = trs.map((r) => r.getBoundingClientRect().height), z = caja.getBoundingClientRect().height / caja.offsetHeight || 1, fijo = caja.querySelector('thead').offsetHeight + (tot?.offsetHeight || 0) + 3;
      if (hs.reduce((a, h) => a + h, 0) / z <= caja.clientHeight - fijo) return;
      caja.insertAdjacentHTML('afterend', paginador('data-dr-pg', 0, 1, ''));
      const libre = Math.max(60, caja.clientHeight - fijo), ini = [0]; let alto = 0;
      hs.forEach((h, i) => { const x = h / z; if (i > ini.at(-1) && alto + x > libre) { const g = trs[i - 1].classList.contains('pr-g') && i - 1 > ini.at(-1); ini.push(g ? i - 1 : i); alto = g ? hs[i - 1] / z : 0; } alto += x; });
      pag = Math.max(0, Math.min(pag, ini.length - 1)); const a = ini[pag], b = ini[pag + 1] ?? trs.length;
      trs.forEach((r, i) => { r.hidden = i < a || i >= b; });
      caja.parentElement.querySelector('.dr-pg').outerHTML = paginador('data-dr-pg', pag, ini.length, `${a + 1}–${b} de ${trs.length}`); caja.scrollTop = 0;
    }
    function pintarGraficas() {
      const caja = ctx.pDet.querySelector('.dr-gp'); if (!caja) return; caja.parentElement.querySelector('.dr-pg')?.remove();
      let gs = (R.graficas || []).filter(Boolean); const xs = (R.barras?.items || []).filter((i) => Number(i.valor) > 0);
      if (R.barras && (apilado() || G().tipo() !== 'BARRAS') && xs.length) gs = [G().barras(R.barras.titulo, xs, R.barras.color)];
      else if (R.barras && xs.length > 8) {
        const tope = Math.max(...xs.map((i) => Number(i.valor))), n = () => Math.max(6, Math.min(18, Math.floor((caja.clientHeight * 900 / ((caja.clientWidth - 12) / 2) - 50) / 24)));
        let c = n(); if (xs.length > c * 2) { caja.insertAdjacentHTML('afterend', paginador('data-dr-pgg', 0, 1, '')); c = n(); const ps = Math.ceil(xs.length / (c * 2)); pagG = Math.max(0, Math.min(pagG, ps - 1)); caja.parentElement.querySelector('.dr-pg').outerHTML = paginador('data-dr-pgg', pagG, ps, `${pagG * c * 2 + 1}–${Math.min(xs.length, (pagG + 1) * c * 2)} de ${xs.length}`); } else { pagG = 0; c = Math.max(8, Math.ceil(xs.length / 2)); }
        const ver = xs.slice(pagG * c * 2, (pagG + 1) * c * 2); gs = [ver.slice(0, c), ver.slice(c)].filter((g) => g.length).map((g, i) => G().barras(i ? `${R.barras.titulo} · continuación` : R.barras.titulo, g, R.barras.color, tope));
      }
      caja.style.setProperty('--n', Math.min(2, gs.length)); caja.innerHTML = gs.join(''); caja.querySelectorAll('svg').forEach((s) => s.setAttribute('preserveAspectRatio', 'xMidYMin meet'));
    }
    const acomodar = () => { if (paleta === 'GRAFICAS') pintarGraficas(); else paginarDatos(); };
    const alRedimensionar = () => { if (!cont.isConnected) return removeEventListener('resize', alRedimensionar); if (R && !op.vistas) setTimeout(acomodar); };
    addEventListener('resize', alRedimensionar);
    const alElegir = () => { if (!cont.isConnected) return document.removeEventListener('graficas:tipo', alElegir); if (R && !op.vistas && paleta === 'GRAFICAS') pintarGraficas(); };
    document.addEventListener('graficas:tipo', alElegir);
    function pintar() {
      const n = R.columnas.length;
      const celda = (v, c) => (v === '' || v == null ? '<td></td>' : typeof v === 'number' ? `<td class="num${(c.excesoMalo ? v > 0 : v < 0) ? ' pc-rojo' : ''}">${c.tipo === 'monto' ? fmt.monto(v) : c.tipo === 'porcentaje' ? `${v.toFixed(1)} %` : cant(v)}</td>` : `<td>${esc(v)}</td>`);
      const gs = (R.graficas || []).filter(Boolean), dos = !op.vistas && gs.length > 0 && R.filas.length > 0, verG = dos && paleta === 'GRAFICAS'; if (!dos) paleta = 'DATOS';
      const cuantas = R.filas.filter((r) => !['total', 'grupo', 'subtotal'].includes(r.tipo)).length;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">${dos ? `<div class="rp-pestanas" role="tablist">${[['DATOS', `${R.paleta || 'Datos'} (${cuantas})`, 'ti-list-details'], ['GRAFICAS', 'Gráficas', 'ti-chart-bar']].map(([k, t, i]) => `<button type="button" role="tab" aria-selected="${k === paleta}" class="${k === paleta ? 'activa' : ''}" data-paleta="${k}"><i class="ti ${i}" aria-hidden="true"></i> ${t}</button>`).join('')}${verG ? '<span data-gr-aqui></span>' : ''}</div>` : ''}${op.vistas ? `<div class="rp-pestanas" role="tablist">${op.vistas.map(([k, t, i]) => `<button type="button" role="tab" aria-selected="${k === vista}" class="${k === vista ? 'activa' : ''}" data-vista="${k}"><i class="ti ${i}" aria-hidden="true"></i> ${t}</button>`).join('')}</div>` : ''}${R.kpis ? `<div class="ec-kpis">${R.kpis.map(([t, v, c, d]) => kpi(t, v, c, d)).join('')}</div>` : ''}
        ${verG ? '<section class="dr-gp"></section>' : `<div class="pc-lineas cx-tabla iv-tabla pr-tabla${op.vistas ? '' : ' dr-datos'}"><table><thead><tr>${R.columnas.map((c) => `<th class="${c.tipo === 'texto' ? '' : 'num'}">${esc(c.titulo)}</th>`).join('')}</tr></thead>
        <tbody>${R.filas.map((r) => (r.tipo === 'grupo' ? `<tr class="pr-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>` : `<tr class="${r.tipo === 'total' ? 'pr-t' : ''}"${window.DETALLE.attr(r.det)}>${r.valores.map((v, i) => celda(v, R.columnas[i])).join('')}</tr>`)).join('') || `<tr><td colspan="${n}" class="tk-vacio">${op.unViaje ? 'No hay viajes en esta fecha: elige otra en «Fecha».' : 'Sin información en el período.'}</td></tr>`}</tbody></table></div>`}
        ${R.nota ? `<small class="tk-tenue">${esc(R.nota)}</small>` : ''}
        ${op.vistas && gs.length && R.filas.length ? `<section class="pr-graficas dr-graf dr-graf-v">${gs.join('')}</section>` : ''}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); if (!op.vistas) acomodar();
    }
    function exportar(formato) {
      if (!R) return;
      const per = op.unViaje ? `Fecha: ${fmt.fechaDia(f.desde)}` : `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`;
      const cfg = { titulo: R.titulo || op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.archivo, columnas: R.columnas, filas: R.filas,
        parametros: [`Empresa: ${empresaDe(ctx)}`, per, ...(R.parametros || []), ...(f.ruta ? [`Ruta: ${rutas.find((r) => String(r.id) === String(f.ruta))?.nombre || ''}`] : []), ...(f.vehiculo ? [`Vehículo: ${B.vehiculos.find((v) => String(v.id) === String(f.vehiculo))?.placa || ''}`] : []), ...(f.rutero ? [`Rutero: ${B.ruteros.find((r) => String(r.id) === String(f.rutero))?.nombre || ''}`] : [])] };
      if (formato === 'PDF' && R.firmas) cfg.firmas = R.firmas;
      salida(formato, cfg, R.graficas || []);
    }
    cont.addEventListener('change', async (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { if (op.unViaje) { abre = true; f.desde = h; f.viaje = ''; } return cargar(); }
      if (!e.target.closest('.bk-filtros') || !(e.target.name in f)) return;
      f[e.target.name] = e.target.value;
      if (op.unViaje && e.target.name === 'desde') { f.viaje = ''; return cargar(); }
      consultar();
    });
    cont.addEventListener('click', (e) => {
      const pl = e.target.closest('[data-paleta]'); if (pl && R) { paleta = pl.dataset.paleta; pintar(); return cont.querySelector(`[data-paleta="${paleta}"]`)?.focus(); }
      const pd = e.target.closest('[data-dr-pg]'), pg = e.target.closest('[data-dr-pgg]'); if (pd) { pag += Number(pd.dataset.drPg); return paginarDatos(); } if (pg) { pagG += Number(pg.dataset.drPgg); return pintarGraficas(); }
      const p = e.target.closest('[data-vista]'); if (p && V) { vista = p.dataset.vista; R = V[vista]; pintar(); return cont.querySelector(`[data-vista="${vista}"]`)?.focus(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL'); });
    iniciar();
  }
  const nomRuta = (rutas, id) => rutas.find((r) => r.id === id)?.nombre || 'Sin ruta';
  const nomProd = (prods, id) => { const p = prods.find((x) => x.id === id); return p ? `${p.codigo_producto || p.codigo} · ${p.nombre}` : ''; };
  // Lo ejecutado de cada viaje: tramos, kilómetros (odómetro o, sin él, GPS) y minutos (marca de regreso u hora del cierre).
  async function ejecutado({ sb }, vs) {
    const ids = vs.map((v) => v.id), tramos = [], pos = [], de = (xs) => { const m = new Map(); xs.forEach((x) => { if (!m.has(x.viaje_id)) m.set(x.viaje_id, []); m.get(x.viaje_id).push(x); }); return m; };
    try { for (let i = 0; i < ids.length; i += 200) tramos.push(...await leerTodo(() => sb.from('dr_tramos').select('*').in('viaje_id', ids.slice(i, i + 200)).order('id'))); }
    catch (e) { if (!['42P01', 'PGRST205'].includes(e.code)) throw e; }
    const odo = (v) => (v.km_final != null && v.km_inicial != null && num(v.km_final) > num(v.km_inicial) ? num(v.km_final) - num(v.km_inicial) : null), sinOdo = vs.filter((v) => v.estado === 'CERRADO' && odo(v) == null).map((v) => v.id);
    for (let i = 0; i < sinOdo.length; i += 100) pos.push(...await leerTodo(() => sb.from('dr_posiciones').select('viaje_id, latitud, longitud, registrado_en').in('viaje_id', sinOdo.slice(i, i + 100)).order('registrado_en').order('id')));
    const tramosDe = de(tramos), posDe = de(pos);
    return new Map(vs.map((v) => {
      const ts = (tramosDe.get(v.id) || []).sort((a, b) => a.plan_orden - b.plan_orden), cerrado = v.estado === 'CERRADO', g = posDe.get(v.id) || [], vuelta = ts.find((t) => t.regreso)?.real_llegada_en, kmO = odo(v);
      const km = !cerrado ? null : kmO ?? (g.length > 1 ? g.slice(1).reduce((t, x, i) => t + D.km(D.pt(g[i]), D.pt(x)), 0) : null);
      // La hora del cierre solo sirve si fue el mismo día de la salida.
      const mismo = v.regreso_en && v.salida_en && horaGt(v.regreso_en).slice(0, 5) === horaGt(v.salida_en).slice(0, 5), fin = vuelta || (cerrado && mismo ? v.regreso_en : null), m = fin && v.salida_en ? Math.round((new Date(fin) - new Date(v.salida_en)) / 60000) : null;
      const min = m != null && m >= 0 ? m : null;
      return [v.id, { ts, km, min, fuente: [km == null ? '' : kmO != null ? 'Odómetro' : 'GPS', min == null ? '' : vuelta ? 'Marca de regreso' : 'Hora de cierre'].filter(Boolean).join(' · ') }];
    }));
  }
  const EST = { PENDIENTE: 'Pendiente', ENTREGADA: 'Entregada', PARCIAL: 'Parcial', RECHAZADA: 'Rechazada', 'NO VISITADA': 'No visitada' };
  D.rep = { reporte, pct, nomRuta, nomProd, EST, ejecutado }; // para distribucion_indicadores.js

  // 1. Hoja de ruta: paradas del viaje en orden, con lo que se entrega y espacio para la firma.
  window.PANTALLAS['dr-rep-hoja-ruta'] = (cont) => reporte(cont, {
    titulo: 'Hoja de ruta', icono: 'ti-route-2', archivo: 'hoja_de_ruta', unViaje: true, productos: true,
    calcular: ({ B, rutas, prods, viajes, det }) => {
      const v = viajes[0]; if (!v) return { columnas: [col('Parada', 'texto', 10)], filas: [] };
      const ps = det.paradas.sort((a, b) => a.orden - b.orden);
      const filas = ps.map((p, i) => ({ valores: [i + 1, p.dr_puntos?.nombre || '', p.documento || '', det.pprods.filter((x) => x.parada_id === p.id).map((x) => `${cant(x.cantidad)} ${prods.find((y) => y.id === x.producto_id)?.nombre || ''}`).join('; '), p.forma_pago, num(p.cobro_valor), EST[p.estado], ''], det: D.det.parada(p.id) }));
      const porCobrar = [['Por cobrar Q', 'monto', (p) => num(p.cobro_valor)]], efectivo = ps.filter((p) => p.forma_pago === 'EFECTIVO');
      return { titulo: `Hoja de ruta · Viaje No. ${v.numero}`, parametros: [`Ruta: ${nomRuta(rutas, v.ruta_id)}`, `Vehículo: ${B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || ''}`, `Piloto: ${B.ruteros.find((x) => x.id === v.piloto_id)?.nombre || '—'} · Ayudante: ${B.ruteros.find((x) => x.id === v.ayudante_id)?.nombre || '—'}`],
        columnas: [col('#', 'entero', 4), col('Cliente', 'texto', 28), col('Documento', 'texto', 16), col('Productos', 'texto', 46), col('Pago', 'texto', 11), col('Cobrar Q', 'monto', 11), col('Estado', 'texto', 11), col('Firma / sello', 'texto', 18)],
        filas, firmas: ['Piloto', 'Despachó', 'Recibió liquidación'], kpis: [['Paradas', ps.length, '', D.det.paradas('Paradas', ps, viajes, porCobrar)], ['A cobrar en efectivo', `Q ${fmt.monto(efectivo.reduce((t, p) => t + num(p.cobro_valor), 0))}`, '', D.det.paradas('A cobrar en efectivo', efectivo, viajes, porCobrar)]] };
    }
  });

  // 2. Manifiesto de carga del período: por producto, cargado, entregado y devuelto.
  window.PANTALLAS['dr-rep-carga'] = (cont) => reporte(cont, {
    titulo: 'Manifiesto de carga del período', icono: 'ti-truck-loading', archivo: 'carga_periodo', productos: true, carga: true,
    calcular: ({ prods, det, viajes }) => {
      const vj = new Map(viajes.map((v) => [v.id, v]));
      // Un producto (o todos) viaje por viaje.
      const porViaje = (titulo, xs, todos) => ventana(titulo, [['Fecha', 'texto', (x) => fmt.fechaDia(vj.get(x.viaje_id)?.fecha)], ['Viaje', 'texto', (x) => String(vj.get(x.viaje_id)?.numero ?? '')], ...(todos ? [['Producto', 'texto', (x) => nomProd(prods, x.producto_id)]] : []), ['Lote', 'texto', (x) => x.lote],
        ['Pedido', 'suma', (x) => num(x.pedido)], ['Cargado', 'suma', (x) => num(x.cargado)], ['Entregado', 'suma', (x) => num(x.entregado)], ['Devuelto', 'suma', (x) => num(x.devuelto)], ['Costo', 'numero', (x) => num(x.costo_unitario)], ['Valor cargado', 'monto', (x) => num(x.cargado) * num(x.costo_unitario)]], xs, { abre: (x) => D.det.viaje(x.viaje_id) });
      const g = new Map(); det.carga.forEach((x) => { const a = g.get(x.producto_id) || { ped: 0, car: 0, ent: 0, dev: 0, val: 0 }; a.ped += num(x.pedido); a.car += num(x.cargado); a.ent += num(x.entregado); a.dev += num(x.devuelto); a.val += num(x.cargado) * num(x.costo_unitario); g.set(x.producto_id, a); });
      const ls = [...g.entries()].sort((a, b) => b[1].car - a[1].car);
      const filas = ls.map(([pid, a]) => ({ valores: [nomProd(prods, pid), r2(a.ped), r2(a.car), r2(a.ent), r2(a.dev), pct(a.dev, a.car), r2(a.val)], det: porViaje(nomProd(prods, pid), det.carga.filter((x) => x.producto_id === pid)) }));
      const t = ls.reduce((s, [, a]) => ({ ped: s.ped + a.ped, car: s.car + a.car, ent: s.ent + a.ent, dev: s.dev + a.dev, val: s.val + a.val }), { ped: 0, car: 0, ent: 0, dev: 0, val: 0 });
      if (filas.length) filas.push({ valores: ['Total', r2(t.ped), r2(t.car), r2(t.ent), r2(t.dev), pct(t.dev, t.car), r2(t.val)], tipo: 'total', det: porViaje('Carga del período', det.carga, true) });
      return { columnas: [col('Producto', 'texto', 46), col('Pedido', 'numero', 11), col('Cargado', 'numero', 11), col('Entregado', 'numero', 11), col('Devuelto', 'numero', 11), col('% devolución', 'porcentaje', 11), col('Valor cargado', 'monto', 14)], filas,
        graficas: [G().barras('Productos más cargados (unidades)', ls.slice(0, 15).map(([pid, a]) => ({ etiqueta: nomProd(prods, pid), valor: r2(a.car), texto: cant(r2(a.car)) }))), G().barras('Productos con más devolución (unidades)', ls.filter(([, a]) => a.dev > 0).sort((a, b) => b[1].dev - a[1].dev).slice(0, 15).map(([pid, a]) => ({ etiqueta: nomProd(prods, pid), valor: r2(a.dev), texto: cant(r2(a.dev)) })), G().COLORES.NARANJA)] };
    }
  });

  // 3. Entregas por cliente o por ruta: efectividad y cobros.
  window.PANTALLAS['dr-rep-entregas'] = (cont) => reporte(cont, {
    titulo: 'Entregas por cliente y ruta', icono: 'ti-package-export', archivo: 'entregas', agrupar: [['CLIENTE', 'Cliente'], ['RUTA', 'Ruta'], ['FECHA', 'Fecha']],
    calcular: ({ B, rutas, viajes, det, f }) => {
      const clave = (p) => { const v = viajes.find((x) => x.id === p.viaje_id); return f.agrupar === 'RUTA' ? nomRuta(rutas, v?.ruta_id) : f.agrupar === 'FECHA' ? fmt.fechaDia(v?.fecha) : p.dr_puntos?.nombre || 'Sin punto'; };
      const g = new Map(); det.paradas.forEach((p) => { const k = clave(p); const a = g.get(k) || { n: 0, ent: 0, par: 0, rec: 0, nv: 0, cob: 0, ps: [] }; a.n++; a.ps.push(p); if (p.estado === 'ENTREGADA') a.ent++; else if (p.estado === 'PARCIAL') a.par++; else if (p.estado === 'RECHAZADA') a.rec++; else a.nv++; if (!['RECHAZADA', 'NO VISITADA', 'PENDIENTE'].includes(p.estado)) a.cob += num(p.cobro_valor); g.set(k, a); });
      const ls = [...g.entries()].sort((a, b) => (f.agrupar === 'FECHA' ? 0 : b[1].n - a[1].n));
      const filas = ls.map(([k, a]) => ({ valores: [k, a.n, a.ent, a.par, a.rec, a.nv, pct(a.ent + a.par, a.n), r2(a.cob)], det: D.det.paradas(k, a.ps, viajes, [cobro]) }));
      const t = det.paradas.length, ok = det.paradas.filter((p) => ['ENTREGADA', 'PARCIAL'].includes(p.estado)).length;
      if (filas.length) filas.push({ valores: ['Total', t, ls.reduce((s, [, a]) => s + a.ent, 0), ls.reduce((s, [, a]) => s + a.par, 0), ls.reduce((s, [, a]) => s + a.rec, 0), ls.reduce((s, [, a]) => s + a.nv, 0), pct(ok, t), r2(ls.reduce((s, [, a]) => s + a.cob, 0))], tipo: 'total', det: D.det.paradas('Visitas', det.paradas, viajes, [cobro]) });
      const titulo = { CLIENTE: 'Cliente', RUTA: 'Ruta', FECHA: 'Fecha' }[f.agrupar];
      return { paleta: { CLIENTE: 'Clientes', RUTA: 'Rutas', FECHA: 'Fechas' }[f.agrupar], barras: { titulo: `Efectividad de entrega por ${titulo.toLowerCase()} (%)`, items: ls.map(([k, a]) => ({ etiqueta: k, valor: pct(a.ent + a.par, a.n), texto: `${pct(a.ent + a.par, a.n)} %` })) }, parametros: [`Agrupado por ${titulo.toLowerCase()}`], kpis: [['Visitas', t, '', D.det.paradas('Visitas', det.paradas, viajes, [cobro])], ['Efectividad', `${pct(ok, t)} %`, pct(ok, t) >= 95 ? 'ec-fin' : '', D.det.paradas('Efectividad', det.paradas, viajes, [], { nota: `Entregadas o parciales: ${ok} de ${t} visitas.` })], ['Viajes', viajes.length, '', D.det.viajes('Viajes', viajes, { B, rutas })]],
        columnas: [col(titulo, 'texto', 36), col('Visitas', 'entero', 9), col('Entregadas', 'entero', 10), col('Parciales', 'entero', 9), col('Rechazadas', 'entero', 10), col('No visitadas', 'entero', 10), col('Efectividad', 'porcentaje', 10), col('Cobrado Q', 'monto', 13)], filas,
        graficas: [G().barras(`Efectividad de entrega por ${titulo.toLowerCase()} (%)`, ls.slice(0, 20).map(([k, a]) => ({ etiqueta: k, valor: pct(a.ent + a.par, a.n), texto: `${pct(a.ent + a.par, a.n)} %` })))] };
    }
  });

  // 4. Devoluciones y causa raíz: Pareto de motivos con su responsable, y las visitas, los clientes y los productos afectados.
  const RESPONSABLE = { CLIENTE: 'Cliente', EMPRESA: 'Empresa (almacén, ventas o ruta)', EXTERNO: 'Externo' };
  // Responsable de los motivos de la lista fija, para las empresas sin el catálogo «Incidencias y motivos».
  const DE_QUIEN = { 'CLIENTE CERRADO': 'CLIENTE', 'NO TIENE DINERO': 'CLIENTE', 'NO HIZO EL PEDIDO': 'CLIENTE', 'PRODUCTO DAÑADO': 'EMPRESA', 'PRODUCTO EQUIVOCADO': 'EMPRESA', 'PRECIO NO ACORDADO': 'EMPRESA', 'DIRECCIÓN NO ENCONTRADA': 'EMPRESA', 'FUERA DE HORARIO': 'EMPRESA', 'NO SE VISITÓ': 'EMPRESA', OTRO: 'EXTERNO' };
  window.PANTALLAS['dr-rep-devoluciones'] = (cont) => reporte(cont, {
    titulo: 'Devoluciones y causa raíz', icono: 'ti-truck-return', archivo: 'devoluciones', productos: true,
    vistas: [['pareto', 'Pareto de motivos', 'ti-chart-bar'], ['detalle', 'Visita por visita', 'ti-list-details'], ['clientes', 'Por cliente', 'ti-users'], ['productos', 'Por producto', 'ti-package']],
    calcular: async ({ ctx, rutas, prods, viajes, det }) => {
      const mr = await ctx.sb.from('dr_motivos').select('nombre, responsable').eq('localidad_id', ctx.sel.loc), cat = new Map((mr.data || []).map((m) => [m.nombre, m.responsable]));
      const SIN = 'SIN MOTIVO', quien = (m) => RESPONSABLE[cat.get(m) || DE_QUIEN[m]] || 'Sin clasificar', cerradas = det.paradas.filter((p) => p.estado !== 'PENDIENTE').length;
      const malas = det.paradas.filter((p) => ['PARCIAL', 'RECHAZADA', 'NO VISITADA'].includes(p.estado)).map((p) => { const dev = det.pprods.filter((x) => x.parada_id === p.id).map((x) => ({ id: x.producto_id, n: num(x.cantidad) - (p.estado === 'PARCIAL' ? num(x.entregada) : 0), q: num(x.precio) })).filter((x) => x.n > 0);
        return { p, v: viajes.find((x) => x.id === p.viaje_id), m: p.motivo || SIN, c: p.dr_puntos?.nombre || 'Sin punto', dev, un: dev.reduce((t, x) => t + x.n, 0), q: dev.reduce((t, x) => t + x.n * x.q, 0) }; });
      const juntar = (xs, k) => { const g = new Map(); xs.forEach((x) => { const a = g.get(x[k]) || { k: x[k], n: 0, un: 0, q: 0, xs: [] }; a.n++; a.un += x.un; a.q += x.q; a.xs.push(x); g.set(x[k], a); }); return [...g.values()].sort((a, b) => b.n - a.n || b.q - a.q || a.k.localeCompare(b.k)); };
      const mayor = (xs, k) => { const a = juntar(xs, k)[0]; return a ? `${a.k} (${a.n})` : ''; }, N = malas.length, UN = malas.reduce((t, x) => t + x.un, 0), QT = malas.reduce((t, x) => t + x.q, 0);
      // Pareto: los motivos «A» son los que juntan el primer 80 % de los casos.
      let ac = 0; const ms = juntar(malas, 'm').map((a) => { const antes = pct(ac, N); ac += a.n; return { ...a, quien: quien(a.k), ac: pct(ac, N), clase: antes < 80 ? 'A' : antes < 95 ? 'B' : 'C' }; });
      const deQuien = (t) => ms.filter((a) => a.quien === t).reduce((s, a) => s + a.n, 0), vital = ms.filter((a) => a.clase === 'A').length;
      // Visitas con problema que integran un valor (o los productos no entregados, que traen su propia visita).
      const casos = (titulo, xs, op) => ventana(titulo, [['Fecha', 'texto', (x) => fmt.fechaDia(x.v?.fecha)], ['Viaje', 'texto', (x) => String(x.v?.numero ?? '')], ['Ruta', 'texto', (x) => nomRuta(rutas, x.v?.ruta_id)], ['Cliente', 'texto', (x) => x.c], ['Resultado', 'texto', (x) => legible(x.p.estado)], ['Motivo', 'texto', (x) => x.m], ['Unidades', 'suma', (x) => x.un], ['Valor Q', 'monto', (x) => x.q]], xs, { abre: (x) => D.det.parada(x.p.id), ...op });
      const deResp = (r) => malas.filter((x) => quien(x.m) === r), detMotivos = (xs) => ventana('Motivos que suman 80 %', [['Motivo', 'texto', (a) => a.k], ['Responsable', 'texto', (a) => a.quien], ['Casos', 'suma', (a) => a.n], ['% acumulado', 'porcentaje', (a) => a.ac / 100], ['Valor Q', 'monto', (a) => a.q]], xs, { abre: (a) => casos(a.k, a.xs) });
      const kpis = [['Visitas con problema', cerradas ? `${N} de ${cerradas} (${pct(N, cerradas)} %)` : N, '', casos('Visitas con problema', malas)], ['Motivos que suman 80 %', vital ? `${vital} de ${ms.length}` : '—', '', detMotivos(ms.filter((a) => a.clase === 'A'))], ['Por el cliente', `${pct(deQuien(RESPONSABLE.CLIENTE), N)} %`, '', casos('Por el cliente', deResp(RESPONSABLE.CLIENTE), { nota: `${deQuien(RESPONSABLE.CLIENTE)} de ${N} casos.` })], ['Por la empresa', `${pct(deQuien(RESPONSABLE.EMPRESA), N)} %`, '', casos('Por la empresa', deResp(RESPONSABLE.EMPRESA), { nota: `${deQuien(RESPONSABLE.EMPRESA)} de ${N} casos.` })], ['Valor no entregado', `Q ${fmt.monto(QT)}`, '', casos('Valor no entregado', malas)]];
      const total = (xs, n, d = malas) => (xs.length ? [...xs, { valores: ['Total', ...n], tipo: 'total', det: casos('Visitas con problema', d) }] : xs);
      const cl = juntar(malas, 'c'), vis = new Map(); det.paradas.forEach((p) => { if (p.estado !== 'PENDIENTE') { const k = p.dr_puntos?.nombre || 'Sin punto'; vis.set(k, (vis.get(k) || 0) + 1); } });
      const pr = juntar(malas.flatMap((x) => x.dev.map((d) => ({ k: nomProd(prods, d.id), m: x.m, c: x.c, v: x.v, p: x.p, un: d.n, q: d.n * d.q }))), 'k').sort((a, b) => b.un - a.un), bar = (t, xs, f, tx) => G().barras(t, xs.slice(0, 8).map((a) => ({ etiqueta: a.k, valor: f(a), texto: tx(a) })), G().COLORES.NARANJA);
      const quienes = juntar(ms.flatMap((a) => a.xs.map((x) => ({ ...x, r: a.quien }))), 'r');
      return {
        pareto: { titulo: 'Devoluciones y causa raíz · Pareto de motivos', kpis, nota: 'Clase A: los motivos que juntan el primer 80 % de los casos; corrígelos primero. El responsable se define en «Incidencias y motivos».',
          columnas: [col('Motivo', 'texto', 28), col('Responsable', 'texto', 28), col('Casos', 'entero', 8), col('% del total', 'porcentaje', 10), col('% acumulado', 'porcentaje', 11), col('Clase', 'texto', 7), col('Unidades', 'numero', 10), col('Valor Q', 'monto', 12), col('Cliente más afectado', 'texto', 28), col('Ruta más afectada', 'texto', 24)],
          filas: total(ms.map((a) => ({ valores: [a.k, a.quien, a.n, pct(a.n, N), a.ac, a.clase, r2(a.un), r2(a.q), mayor(a.xs, 'c'), mayor(a.xs.map((x) => ({ ...x, r: nomRuta(rutas, x.v?.ruta_id) })), 'r')], det: casos(a.k, a.xs) })), ['', N, 100, '', '', r2(UN), r2(QT), '', '']),
          graficas: [G().pareto('Pareto de motivos (% de los casos)', ms.map((a) => ({ etiqueta: a.k, valor: a.n }))), bar('Quién debe corregirlo (casos)', quienes, (a) => a.n, (a) => `${a.n} (${pct(a.n, N)} %)`)] },
        detalle: { titulo: 'Devoluciones y causa raíz · Visita por visita', kpis,
          columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 7), col('Ruta', 'texto', 18), col('Cliente', 'texto', 28), col('Documento', 'texto', 14), col('Resultado', 'texto', 11), col('Motivo', 'texto', 20), col('Responsable', 'texto', 18), col('No entregado', 'texto', 40), col('Valor Q', 'monto', 11)],
          filas: total(malas.map((x) => ({ valores: [fmt.fechaDia(x.v?.fecha), x.v?.numero ?? '', nomRuta(rutas, x.v?.ruta_id), x.c, x.p.documento || '', EST[x.p.estado], x.p.motivo || '', quien(x.m), x.dev.map((d) => `${cant(d.n)} ${prods.find((y) => y.id === d.id)?.nombre || ''}`).join('; '), r2(x.q)], det: D.det.parada(x.p.id) })), ['', '', '', '', '', '', '', '', r2(QT)]), graficas: [] },
        clientes: { titulo: 'Devoluciones y causa raíz · Por cliente', kpis,
          columnas: [col('Cliente', 'texto', 34), col('Visitas', 'entero', 9), col('Con problema', 'entero', 10), col('% con problema', 'porcentaje', 11), col('Motivo principal', 'texto', 28), col('Responsable', 'texto', 28), col('Unidades', 'numero', 10), col('Valor Q', 'monto', 12)],
          filas: total(cl.map((a) => { const m = juntar(a.xs, 'm')[0]; return { valores: [a.k, vis.get(a.k) || a.n, a.n, pct(a.n, vis.get(a.k) || a.n), `${m.k} (${m.n})`, quien(m.k), r2(a.un), r2(a.q)], det: casos(a.k, a.xs) }; }), [cl.reduce((t, a) => t + (vis.get(a.k) || a.n), 0), N, pct(N, cl.reduce((t, a) => t + (vis.get(a.k) || a.n), 0)), '', '', r2(UN), r2(QT)]),
          graficas: [bar('Clientes con más problemas (casos)', cl, (a) => a.n, (a) => String(a.n)), bar('Clientes con más valor no entregado (Q)', [...cl].sort((a, b) => b.q - a.q), (a) => r2(a.q), (a) => `Q ${fmt.monto(a.q)}`)] },
        productos: { titulo: 'Devoluciones y causa raíz · Por producto', kpis,
          columnas: [col('Producto', 'texto', 46), col('Casos', 'entero', 8), col('Unidades', 'numero', 11), col('% de unidades', 'porcentaje', 11), col('Valor Q', 'monto', 12), col('Motivo principal', 'texto', 28), col('Cliente más afectado', 'texto', 28)],
          filas: total(pr.map((a) => ({ valores: [a.k, a.n, r2(a.un), pct(a.un, UN), r2(a.q), mayor(a.xs, 'm'), mayor(a.xs, 'c')], det: casos(a.k, a.xs) })), ['', r2(UN), UN ? 100 : '', r2(QT), '', '']),
          graficas: [bar('Productos con más unidades no entregadas', pr, (a) => r2(a.un), (a) => cant(r2(a.un))), bar('Productos con más valor no entregado (Q)', [...pr].sort((x, y) => y.q - x.q), (a) => r2(a.q), (a) => `Q ${fmt.monto(a.q)}`)] }
      };
    }
  });

  // 5. Kilómetros y combustible por vehículo: rendimiento real contra el de la ficha y costo por km.
  window.PANTALLAS['dr-rep-vehiculos'] = (cont) => reporte(cont, {
    titulo: 'Kilómetros y combustible por vehículo', icono: 'ti-gas-station', archivo: 'vehiculos_km',
    calcular: ({ B, rutas, viajes }) => {
      const dv = (t, xs) => D.det.viajes(t, xs, { B, rutas }, [['Km', 'suma', (v) => (v.km_final != null && v.km_inicial != null ? Math.max(0, num(v.km_final) - num(v.km_inicial)) : 0)], ['Galones', 'suma', (v) => num(v.combustible_galones)], ['Combustible Q', 'monto', (v) => num(v.combustible_valor)], ['Viáticos Q', 'monto', (v) => num(v.viaticos)]]);
      const g = new Map(); viajes.forEach((v) => { const a = g.get(v.vehiculo_id) || { n: 0, km: 0, gal: 0, q: 0, via: 0 }; a.n++; if (v.km_final != null && v.km_inicial != null) a.km += Math.max(0, num(v.km_final) - num(v.km_inicial)); a.gal += num(v.combustible_galones); a.q += num(v.combustible_valor); a.via += num(v.viaticos); g.set(v.vehiculo_id, a); });
      const ls = [...g.entries()].map(([id, a]) => ({ id, ve: B.vehiculos.find((x) => x.id === id), ...a })).sort((a, b) => b.km - a.km);
      const filas = ls.map((a) => ({ valores: [a.ve ? `${a.ve.codigo} · ${a.ve.placa}` : '', a.n, r2(a.km), r2(a.gal), a.gal ? r2(a.km / a.gal) : '', num(a.ve?.rendimiento_km_galon) || '', r2(a.q), a.km ? r2(a.q / a.km) : '', r2(a.via)], det: dv(a.ve ? `${a.ve.codigo} · ${a.ve.placa}` : 'Sin vehículo', viajes.filter((v) => v.vehiculo_id === a.id)) }));
      const t = ls.reduce((s, a) => ({ km: s.km + a.km, gal: s.gal + a.gal, q: s.q + a.q, via: s.via + a.via, n: s.n + a.n }), { km: 0, gal: 0, q: 0, via: 0, n: 0 });
      if (filas.length) filas.push({ valores: ['Total', t.n, r2(t.km), r2(t.gal), t.gal ? r2(t.km / t.gal) : '', '', r2(t.q), t.km ? r2(t.q / t.km) : '', r2(t.via)], tipo: 'total', det: dv('Viajes del período', viajes) });
      return { kpis: [['Km recorridos', cant(r2(t.km)), '', dv('Km recorridos', viajes)], ['Combustible', `Q ${fmt.monto(t.q)}`, '', dv('Combustible', viajes)], ['Costo por km', t.km ? `Q ${fmt.monto(t.q / t.km)}` : '—', '', dv('Costo por km', viajes)]],
        columnas: [col('Vehículo', 'texto', 22), col('Viajes', 'entero', 8), col('Km', 'numero', 10), col('Galones', 'numero', 10), col('Km/galón real', 'numero', 12), col('Km/galón ficha', 'numero', 12), col('Combustible Q', 'monto', 13), col('Q por km', 'monto', 10), col('Viáticos Q', 'monto', 12)], filas,
        graficas: [G().barras('Kilómetros recorridos por vehículo', ls.map((a) => ({ etiqueta: a.ve?.placa || '', valor: r2(a.km), texto: cant(r2(a.km)) }))), G().barras('Costo de combustible por km (Q)', ls.filter((a) => a.km).map((a) => ({ etiqueta: a.ve?.placa || '', valor: r2(a.q / a.km), texto: fmt.monto(a.q / a.km) })), G().COLORES.NARANJA)] };
    }
  });

  // 6. Productividad por rutero: viajes, visitas, efectividad, cobros y diferencias de caja.
  window.PANTALLAS['dr-rep-ruteros'] = (cont) => reporte(cont, {
    titulo: 'Productividad por rutero', icono: 'ti-users', archivo: 'productividad_ruteros',
    calcular: ({ B, rutas, viajes, det }) => {
      const g = new Map();
      const sumar = (rid, v, rol) => { if (!rid) return; const a = g.get(rid) || { n: 0, vis: 0, ok: 0, cob: 0, dif: 0, rol, vs: [] }; const ps = det.paradas.filter((p) => p.viaje_id === v.id); a.vs.push({ v, ps, rol });
        a.n++; a.vis += ps.length; a.ok += ps.filter((p) => ['ENTREGADA', 'PARCIAL'].includes(p.estado)).length; a.cob += ps.filter((p) => p.forma_pago === 'EFECTIVO' && !['RECHAZADA', 'NO VISITADA', 'PENDIENTE'].includes(p.estado)).reduce((t, p) => t + num(p.cobro_valor), 0); if (rol === 'PILOTO' && v.estado === 'CERRADO') a.dif += num(v.diferencia); g.set(rid, a); };
      viajes.forEach((v) => { sumar(v.piloto_id, v, 'PILOTO'); sumar(v.ayudante_id, v, 'AYUDANTE'); });
      const ls = [...g.entries()].map(([id, a]) => ({ r: B.ruteros.find((x) => x.id === id), ...a })).sort((a, b) => b.ok - a.ok);
      const filas = ls.map((a) => ({ valores: [a.r?.nombre || '', a.r?.rol || a.rol, a.n, a.vis, a.ok, pct(a.ok, a.vis), a.n ? r2(a.ok / a.n) : 0, r2(a.cob), r2(a.dif), r2(a.cob * num(a.r?.comision_pct) / 100)],
        det: D.det.viajes(a.r?.nombre || 'Sin piloto', a.vs, { B, rutas, de: (x) => x.v, nota: num(a.r?.comision_pct) ? `Comisión: ${num(a.r.comision_pct)} % de lo cobrado en efectivo.` : '' }, [['Visitas', 'suma', (x) => x.ps.length], ['Entregas', 'suma', (x) => x.ps.filter(cobroOk).length], ['Cobrado Q', 'monto', (x) => x.ps.filter((p) => p.forma_pago === 'EFECTIVO' && cobroOk(p)).reduce((t, p) => t + num(p.cobro_valor), 0)], ['Diferencia de caja Q', 'monto', (x) => (x.rol === 'PILOTO' && x.v.estado === 'CERRADO' ? num(x.v.diferencia) : 0)]]) }));
      return { columnas: [col('Rutero', 'texto', 28), col('Rol', 'texto', 11), col('Viajes', 'entero', 8), col('Visitas', 'entero', 8), col('Entregas', 'entero', 9), col('Efectividad', 'porcentaje', 10), col('Entregas por viaje', 'numero', 11), col('Cobrado Q', 'monto', 13), col('Diferencias caja Q', 'monto', 13), col('Comisión Q', 'monto', 12)], filas,
        graficas: [G().barras('Entregas por rutero', ls.map((a) => ({ etiqueta: a.r?.nombre || '', valor: a.ok, texto: `${a.ok} (${pct(a.ok, a.vis)} %)` })))] };
    }
  });

  // 7. Recorrido GPS por rutero: hora del despacho, señales del celular, km del GPS contra el odómetro y velocidad.
  window.PANTALLAS['dr-rep-gps'] = (cont) => reporte(cont, {
    titulo: 'Recorrido GPS por rutero', icono: 'ti-map-pin-2', archivo: 'recorrido_gps',
    calcular: async ({ ctx, B, rutas, viajes, det }) => {
      const vs = viajes.filter((v) => v.salida_en), pos = [];
      for (let i = 0; i < vs.length; i += 100) pos.push(...await leerTodo(() => ctx.sb.from('dr_posiciones').select('viaje_id, latitud, longitud, velocidad_kmh, registrado_en').in('viaje_id', vs.slice(i, i + 100).map((v) => v.id)).order('registrado_en').order('id')));
      const de = new Map(); pos.forEach((x) => { if (!de.has(x.viaje_id)) de.set(x.viaje_id, []); de.get(x.viaje_id).push(x); });
      const nom = (v) => B.ruteros.find((x) => x.id === v.piloto_id)?.nombre || 'Sin piloto';
      const ls = vs.map((v) => { const g = de.get(v.id) || [], ps = det.paradas.filter((p) => p.viaje_id === v.id);
        const kmG = g.slice(1).reduce((t, x, i) => t + D.km(D.pt(g[i]), D.pt(x)), 0), min = g.length ? Math.round((new Date(g.at(-1).registrado_en) - new Date(v.salida_en)) / 60000) : 0;
        return { v, g, n: g.length, kmG, min, ult: g.at(-1)?.registrado_en, max: Math.max(0, ...g.map((x) => num(x.velocidad_kmh))), odo: v.km_final != null && v.km_inicial != null ? num(v.km_final) - num(v.km_inicial) : null, ps, hechas: ps.filter((p) => p.estado !== 'PENDIENTE').length, lejos: ps.filter((p) => num(p.distancia_m) > 300).length }; });
      const hm = (m) => (m > 0 ? D.horas(m) : '');
      // Las señales de un viaje con los km de cada tramo, y los viajes que suman un total.
      const senales = (a) => (a.n ? ventana(`Viaje No. ${a.v.numero} · ${nom(a.v)}`, [['Hora', 'texto', (x) => horaGt(x.x.registrado_en)], ['Velocidad km/h', 'numero', (x) => (x.x.velocidad_kmh == null ? '' : num(x.x.velocidad_kmh))], ['Km desde la anterior', 'suma', (x) => (x.i ? D.km(D.pt(a.g[x.i - 1]), D.pt(x.x)) : 0)]], a.g.map((x, i) => ({ x, i }))) : D.det.viaje(a.v.id));
      const dv = (t, xs) => D.det.viajes(t, xs, { B, rutas, de: (a) => a.v, abre: senales }, [['Puntos GPS', 'suma', (a) => a.n], ['Km GPS', 'suma', (a) => a.kmG], ['Km odómetro', 'suma', (a) => a.odo ?? ''], ['Vel. máx. km/h', 'numero', (a) => Math.round(a.max)], ['A más de 300 m', 'suma', (a) => a.lejos]]);
      const filas = ls.map((a) => ({ det: senales(a), valores: [fmt.fechaDia(a.v.fecha), a.v.numero, nom(a.v), nomRuta(rutas, a.v.ruta_id), B.vehiculos.find((x) => x.id === a.v.vehiculo_id)?.placa || '', horaGt(a.v.salida_en).slice(-5), a.ult ? horaGt(a.ult).slice(-5) : 'Sin GPS', hm(a.min), a.n, r2(a.kmG), a.odo == null ? '' : r2(a.odo), Math.round(a.max), `${a.hechas} de ${a.ps.length}`, a.lejos] }));
      const t = ls.reduce((s, a) => ({ n: s.n + a.n, km: s.km + a.kmG, odo: s.odo + num(a.odo), h: s.h + a.hechas, p: s.p + a.ps.length, l: s.l + a.lejos }), { n: 0, km: 0, odo: 0, h: 0, p: 0, l: 0 });
      if (filas.length) filas.push({ valores: ['Total', '', '', '', '', '', '', '', t.n, r2(t.km), r2(t.odo), '', `${t.h} de ${t.p}`, t.l], tipo: 'total', det: dv('Viajes despachados', ls) });
      const por = new Map(); ls.forEach((a) => { const k = nom(a.v), x = por.get(k) || { km: 0, max: 0 }; x.km += a.kmG; x.max = Math.max(x.max, a.max); por.set(k, x); });
      const pr = [...por.entries()].sort((a, b) => b[1].km - a[1].km);
      return { kpis: [['Viajes despachados', ls.length, '', dv('Viajes despachados', ls)], ['Con GPS', `${ls.filter((a) => a.n).length} de ${ls.length}`, ls.length && ls.every((a) => a.n) ? 'ec-fin' : '', dv('Con GPS', ls.filter((a) => a.n))], ['Km por GPS', cant(r2(t.km)), '', dv('Km por GPS', ls)], ['Velocidad máxima', `${Math.round(Math.max(0, ...ls.map((a) => a.max)))} km/h`, '', dv('Velocidad máxima', [...ls].sort((a, b) => b.max - a.max))]],
        columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 6), col('Rutero', 'texto', 24), col('Ruta', 'texto', 26), col('Vehículo', 'texto', 10), col('Despacho', 'texto', 9), col('Última señal', 'texto', 10), col('Tiempo', 'texto', 12), col('Puntos GPS', 'entero', 9), col('Km GPS', 'numero', 9), col('Km odómetro', 'numero', 10), col('Vel. máx. km/h', 'entero', 10), col('Paradas', 'texto', 9), col('A más de 300 m', 'entero', 10)], filas,
        graficas: [G().barras('Kilómetros recorridos por rutero (GPS)', pr.map(([k, x]) => ({ etiqueta: k, valor: r2(x.km), texto: cant(r2(x.km)) }))), G().barras('Velocidad máxima por rutero (km/h)', pr.map(([k, x]) => ({ etiqueta: k, valor: Math.round(x.max), texto: String(Math.round(x.max)) })), G().COLORES.NARANJA)] };
    }
  });

  // Procesos › Evaluación · Planificado versus Real: rutas por fecha, productos entregados y kilómetros, tiempos y costos.
  //   Plan: el recorrido calculado por el algoritmo (tramos fijados al despachar; sin ellos, las paradas del viaje; sin GPS, la ficha de la ruta).
  //   Real: odómetro (o GPS del celular), marcas de Entrada y Salida (o la hora del cierre) y combustible anotado en el cierre.
  window.PANTALLAS['dr-plan-real'] = (cont) => reporte(cont, {
    titulo: 'Planificado versus Real', icono: 'ti-arrows-diff', archivo: 'planificado_vs_real', grupo: 'Procesos', soloFechas: true, productos: true, carga: true,
    vistas: [['rutas', 'Rutas por fecha', 'ti-route'], ['productos', 'Productos entregados', 'ti-package'], ['comparativa', 'Kilómetros, tiempos y costos', 'ti-scale']],
    filtros: (f) => `<label class="campo" title="Para calcular el costo proyectado. Vacío: el promedio pagado en el período."><span>Precio por galón (Q)</span><input type="number" name="precio" min="0" step="0.01" placeholder="Promedio" value="${esc(f.precio)}"></label>`,
    calcular: async ({ ctx, B, rutas, prods, viajes, det, f }) => {
      const { sb } = ctx, hoy = D.hoy(), dia = (x) => String(x).slice(0, 10), por = (xs, k) => { const m = new Map(); xs.forEach((x) => { if (!m.has(x[k])) m.set(x[k], []); m.get(x[k]).push(x); }); return m; };
      const paradasDe = por(det.paradas, 'viaje_id'), placa = (v) => B.vehiculos.find((x) => x.id === v?.vehiculo_id)?.placa || '', piloto = (v) => B.ruteros.find((x) => x.id === v?.piloto_id)?.nombre || '';
      const salio = (v) => ['EN RUTA', 'CERRADO'].includes(v.estado), bien = (p) => ['ENTREGADA', 'PARCIAL'].includes(p.estado), ruta = (v) => rutas.find((r) => r.id === v.ruta_id);
      const Z = G().COLORES, MAX = 12, mayores = (n) => (n > MAX ? ` · ${MAX} de ${n}` : '');
      const dos = (titulo, xs, a, b, formato) => (xs.length ? G().columnas(titulo + mayores(xs.length), xs.slice(0, MAX).map((x) => x.cod), [{ nombre: 'Planificado', color: Z.AZUL, valores: xs.slice(0, MAX).map((x) => r2(x[a])) }, { nombre: 'Real', color: Z.VERDE, valores: xs.slice(0, MAX).map((x) => r2(x[b])) }], formato) : '');

      // a) Rutas por fecha: las programadas por día de la semana contra los viajes que salieron.
      const items = [], usados = new Set();
      for (const d = new Date(`${f.desde}T12:00:00Z`); dia(d.toISOString()) <= f.hasta; d.setUTCDate(d.getUTCDate() + 1)) {
        const fecha = dia(d.toISOString()), delDia = viajes.filter((v) => dia(v.fecha) === fecha);
        rutas.filter((r) => r.activo && (r.dias || []).includes(D.diaDe(fecha)) && (delDia.some((v) => v.ruta_id === r.id) || !r.creado_en || new Date(r.creado_en).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }) <= fecha)).forEach((r) => {
          const vs = delDia.filter((v) => v.ruta_id === r.id); if (vs.length) vs.forEach((v) => { usados.add(v.id); items.push({ fecha, r, v, prog: true }); }); else items.push({ fecha, r, prog: true });
        });
        delDia.filter((v) => !usados.has(v.id)).forEach((v) => items.push({ fecha, r: ruta(v), v, prog: false }));
      }
      const estado = ({ fecha, v }) => (!v ? (fecha < hoy ? 'No realizada' : 'Programada') : v.estado === 'CERRADO' ? 'Ejecutada' : v.estado === 'EN RUTA' ? 'En ruta' : fecha < hoy ? 'No salió' : 'Por salir');
      // Lo que todavía está a tiempo de salir (hoy o después) no cuenta como incumplido.
      const vence = (x) => x.fecha < hoy || (x.v && salio(x.v)), T = { pl: 0, vi: 0, en: 0 }, C = { pl: 0, en: 0 }, rs = new Map(), clave = (x) => `${x.fecha}|${x.r?.id}`;
      const fr = items.map((x) => {
        const ps = x.v ? paradasDe.get(x.v.id) || [] : [], vi = ps.filter((p) => !['PENDIENTE', 'NO VISITADA'].includes(p.estado)).length, en = ps.filter(bien).length;
        T.pl += ps.length; T.vi += vi; T.en += en;
        if (vence(x)) { const k = x.r?.id || 0, a = rs.get(k) || { cod: x.r?.codigo || 'Sin ruta', p: new Set(), h: new Set(), pl: 0, en: 0 }; a.p.add(x.fecha); if (x.v && salio(x.v)) a.h.add(x.fecha); a.pl += ps.length; a.en += en; C.pl += ps.length; C.en += en; rs.set(k, a); }
        return { valores: [fmt.fechaDia(x.fecha), x.r ? `${x.r.codigo} · ${x.r.nombre}` : 'Sin ruta', x.prog ? 'Sí' : 'No', x.v?.numero ?? '', placa(x.v), piloto(x.v), String(x.r?.hora_salida || '').slice(0, 5), x.v?.salida_en ? horaGt(x.v.salida_en).slice(-5) : '', x.v ? ps.length : '', x.v ? vi : '', x.v ? en : '', x.v && ps.length ? pct(en, ps.length) : '', estado(x)], det: x.v ? D.det.paradas(`Viaje No. ${x.v.numero}`, ps, viajes) : null };
      });
      // Una línea por ruta y fecha, como se cuentan en las tarjetas.
      const detRutas = (t, ks) => ventana(t, [['Fecha', 'texto', (x) => fmt.fechaDia(x.fecha)], ['Ruta', 'texto', (x) => (x.r ? `${x.r.codigo} · ${x.r.nombre}` : 'Sin ruta')], ['Viaje', 'texto', (x) => String(x.v?.numero ?? '')], ['Estado', 'texto', estado]],
        [...ks].map((k) => { const xs = items.filter((x) => x.prog && clave(x) === k); return xs.find((x) => x.v && salio(x.v)) || xs[0]; }), { abre: (x) => D.det.viaje(x.v?.id) });
      const psVence = items.filter((x) => x.v && vence(x)).flatMap((x) => paradasDe.get(x.v.id) || []);
      if (fr.length) fr.push({ valores: ['Total', '', '', '', '', '', '', '', T.pl, T.vi, T.en, T.pl ? pct(T.en, T.pl) : '', ''], tipo: 'total', det: D.det.paradas('Paradas del período', items.flatMap((x) => (x.v ? paradasDe.get(x.v.id) || [] : [])), viajes) });
      const progs = new Set(items.filter((x) => x.prog && vence(x)).map(clave)), hechas = new Set(items.filter((x) => x.prog && x.v && salio(x.v)).map(clave));
      const xr = [...rs.values()].map((a) => ({ cod: a.cod, p: a.p.size, h: a.h.size, pl: a.pl, en: a.en })).sort((a, b) => b.p - a.p);
      const R1 = { titulo: 'Planificado versus Real · Rutas por fecha', filas: fr,
        kpis: [['Rutas programadas', progs.size, '', detRutas('Rutas programadas', progs)], ['Rutas realizadas', hechas.size, '', detRutas('Rutas realizadas', hechas)], ['Cumplimiento', `${pct(hechas.size, progs.size)} %`, progs.size && hechas.size === progs.size ? 'ec-fin' : '', detRutas('Cumplimiento', progs)], ['No realizadas', progs.size - hechas.size, progs.size > hechas.size ? 'ec-alerta' : '', detRutas('No realizadas', [...progs].filter((k) => !hechas.has(k)))], ['Paradas entregadas', `${C.en} de ${C.pl}`, '', D.det.paradas('Paradas entregadas', psVence, viajes)]],
        columnas: [col('Fecha', 'texto', 10), col('Ruta', 'texto', 30), col('Programada', 'texto', 10), col('Viaje', 'entero', 7), col('Vehículo', 'texto', 10), col('Piloto', 'texto', 24), col('Salida plan', 'texto', 9), col('Salida real', 'texto', 9), col('Paradas plan', 'entero', 9), col('Visitadas', 'entero', 9), col('Entregadas', 'entero', 10), col('% entregado', 'porcentaje', 10), col('Estado', 'texto', 13)],
        nota: 'Programadas: rutas activas según sus días de la semana en el catálogo actual. Las tarjetas y gráficas no cuentan lo que aún está por salir.',
        graficas: [dos('Días planificados y realizados por ruta', xr, 'p', 'h'), dos('Paradas planificadas y entregadas por ruta', [...xr].sort((a, b) => b.pl - a.pl), 'pl', 'en')] };

      // b) Productos: lo pedido en las paradas contra lo cargado y lo entregado.
      const gp = new Map(), pr = (id) => { if (!gp.has(id)) gp.set(id, { id, ped: 0, car: 0, ent: 0, vp: 0, ve: 0 }); return gp.get(id); }, parada = new Map(det.paradas.map((p) => [p.id, p])), cuenta = new Set(viajes.filter((v) => vence({ fecha: dia(v.fecha), v })).map((v) => v.id));
      det.pprods.filter((x) => cuenta.has(parada.get(x.parada_id)?.viaje_id)).forEach((x) => { const a = pr(x.producto_id), e = bien(parada.get(x.parada_id) || {}) ? num(x.entregada) : 0; a.ped += num(x.cantidad); a.ent += e; a.vp += num(x.cantidad) * num(x.precio); a.ve += e * num(x.precio); });
      det.carga.filter((x) => cuenta.has(x.viaje_id)).forEach((x) => { pr(x.producto_id).car += num(x.cargado); });
      const lp = [...gp.values()].sort((a, b) => b.ped - a.ped || b.ent - a.ent), t2 = lp.reduce((s, a) => ({ ped: s.ped + a.ped, car: s.car + a.car, ent: s.ent + a.ent, vp: s.vp + a.vp, ve: s.ve + a.ve }), { ped: 0, car: 0, ent: 0, vp: 0, ve: 0 });
      const fila2 = (n, a) => [n, r2(a.ped), r2(a.car), r2(a.ent), r2(a.ent - a.ped), a.ped ? pct(a.ent, a.ped) : '', r2(a.vp), r2(a.ve), r2(a.ve - a.vp)];
      // Lo planificado y entregado parada por parada y, aparte, lo cargado viaje por viaje.
      const vj = new Map(viajes.map((v) => [v.id, v])), deParada = (x) => parada.get(x.parada_id) || {}, entr = (x) => (bien(deParada(x)) ? num(x.entregada) : 0), lineas2 = det.pprods.filter((x) => cuenta.has(deParada(x).viaje_id)), carga2 = det.carga.filter((x) => cuenta.has(x.viaje_id));
      const detProd = (titulo, id) => () => { const suyo = (x) => id === undefined || x.producto_id === id, cp = id === undefined ? [['Producto', 'texto', (x) => nomProd(prods, x.producto_id)]] : [], fecha = (g) => ['Fecha', 'texto', (x) => fmt.fechaDia(vj.get(g(x))?.fecha)], via = (g) => ['Viaje', 'texto', (x) => String(vj.get(g(x))?.numero ?? '')], dp = (x) => deParada(x).viaje_id, dc = (x) => x.viaje_id;
        return { titulo, secciones: [ventana('Planificado y entregado por cliente', [fecha(dp), via(dp), ['Cliente', 'texto', (x) => deParada(x).dr_puntos?.nombre || 'Sin punto'], ...cp, ['Planificado', 'suma', (x) => num(x.cantidad)], ['Entregado', 'suma', entr], ['Valor plan Q', 'monto', (x) => num(x.cantidad) * num(x.precio)], ['Valor entregado Q', 'monto', (x) => entr(x) * num(x.precio)]], lineas2.filter(suyo), { abre: (x) => D.det.parada(x.parada_id) })(),
          ventana('Cargado por viaje', [fecha(dc), via(dc), ...cp, ['Cargado', 'suma', (x) => num(x.cargado)]], carga2.filter(suyo), { abre: (x) => D.det.viaje(x.viaje_id) })()] }; };
      const conFalta = lp.filter((a) => r2(a.ent) < r2(a.ped));
      const fp = lp.map((a) => ({ valores: fila2(nomProd(prods, a.id), a), det: detProd(nomProd(prods, a.id), a.id) })); if (fp.length) fp.push({ valores: fila2('Total', t2), tipo: 'total', det: detProd('Productos del período') });
      const lc = lp.map((a) => { const p = prods.find((y) => y.id === a.id); return { ...a, cod: String(p?.codigo_producto || p?.codigo || '') }; });
      const R2 = { titulo: 'Planificado versus Real · Productos entregados', filas: fp,
        kpis: [['Unidades planificadas', cant(r2(t2.ped)), '', detProd('Unidades planificadas')], ['Unidades entregadas', cant(r2(t2.ent)), '', detProd('Unidades entregadas')], ['Cumplimiento', `${pct(t2.ent, t2.ped)} %`, t2.ped && t2.ent >= t2.ped ? 'ec-fin' : '', detProd('Cumplimiento')], ['Productos con faltante', conFalta.length, '', ventana('Productos con faltante', [['Producto', 'texto', (a) => nomProd(prods, a.id)], ['Planificado', 'suma', (a) => a.ped], ['Entregado', 'suma', (a) => a.ent], ['Faltante', 'suma', (a) => a.ped - a.ent], ['Valor faltante Q', 'monto', (a) => a.vp - a.ve]], conFalta, { abre: (a) => detProd(nomProd(prods, a.id), a.id) })], ['Valor entregado', `Q ${fmt.monto(t2.ve)}`, '', detProd('Valor entregado')]],
        columnas: [col('Producto', 'texto', 46), col('Planificado', 'numero', 12), col('Cargado', 'numero', 12), col('Entregado', 'numero', 12), col('Diferencia', 'numero', 12), col('% entregado', 'porcentaje', 11), col('Valor plan Q', 'monto', 14), col('Valor entregado Q', 'monto', 14), col('Diferencia Q', 'monto', 13)],
        nota: 'Entregado: lo confirmado en paradas entregadas o parciales. No incluye los viajes que aún están por salir.',
        graficas: [dos('Unidades planificadas y entregadas por producto', lc, 'ped', 'ent'), dos('Valor planificado y entregado por producto (Q)', [...lc].sort((a, b) => b.vp - a.vp), 'vp', 've', (x) => fmt.monto(x))] };

      // c) Kilómetros, tiempos y costos de los viajes que salieron: algoritmo contra ejecutado.
      const vs = viajes.filter(salio), E = await ejecutado(ctx, vs), tramos = [...E.values()].flatMap((e) => e.ts), puntos = new Map();
      const pIds = [...new Set([...tramos.map((t) => t.hasta_punto_id), ...det.paradas.map((p) => p.punto_id)].filter(Boolean))];
      for (let i = 0; i < pIds.length; i += 200) (await leerTodo(() => sb.from('dr_puntos').select('id, latitud, longitud, servicio_min').in('id', pIds.slice(i, i + 200)).order('id'))).forEach((p) => puntos.set(p.id, p));
      const gal = viajes.reduce((s, v) => (num(v.combustible_galones) > 0 && num(v.combustible_valor) > 0 ? { g: s.g + num(v.combustible_galones), q: s.q + num(v.combustible_valor) } : s), { g: 0, q: 0 });
      const precio = num(f.precio) > 0 ? num(f.precio) : gal.g ? gal.q / gal.g : 0;
      const campo = cont.querySelector('[name=precio]'); if (campo) campo.placeholder = gal.g ? fmt.monto(gal.q / gal.g) : 'Escríbelo aquí';
      const min = (a, b) => { const m = Math.round((new Date(b) - new Date(a)) / 60000); return m >= 0 ? m : null; };
      const ls = vs.map((v) => {
        const r = ruta(v), ts = E.get(v.id).ts, bod = B.bodegas.find((b) => b.id === v.bodega_id);
        const orden = ts.length ? ts.filter((t) => !t.regreso).map((t) => t.hasta_punto_id) : [...new Set((paradasDe.get(v.id) || []).slice().sort((a, b) => a.orden - b.orden).map((p) => p.punto_id))];
        const ps = orden.map((id) => puntos.get(id)), regresa = ts.length ? ts.some((t) => t.regreso) : r?.regresa_a_bodega ?? true;
        let kmP = null, minP = null;
        if (ps.length && conGps(bod) && ps.every(conGps)) { kmP = D.largo(D.pt(bod), ps.map(D.pt), regresa); minP = D.minutos(kmP, ps); }
        else if (r && num(r.distancia_km) > 0) { kmP = num(r.distancia_km); minP = num(r.tiempo_min) || null; }
        if (ts.length && ts[0].plan_salida_en && ts.at(-1).plan_llegada_en) minP = min(ts[0].plan_salida_en, ts.at(-1).plan_llegada_en) || minP;
        const cerrado = v.estado === 'CERRADO', { km: kmR, min: minR, fuente } = E.get(v.id);
        const ve = B.vehiculos.find((x) => x.id === v.vehiculo_id), rend = num(ve?.rendimiento_km_galon), ck = num(ve?.costo_km), cP = kmP != null && rend > 0 && precio > 0 ? (kmP / rend) * precio + kmP * ck : null, cR = cerrado && num(v.combustible_valor) > 0 && (!ck || kmR != null) ? num(v.combustible_valor) + num(kmR) * ck : null;
        return { v, r, km: [kmP, kmR], min: [minP, minR], q: [cP, cR], cq: [cP == null ? [null, null] : [(kmP / rend) * precio, kmP * ck], cR == null ? [null, null] : [num(v.combustible_valor), num(kmR) * ck]], via: cerrado ? num(v.viaticos) : 0, fuente: fuente || (cerrado ? 'Sin datos reales' : 'En ruta') };
      });
      // Los totales y las diferencias comparan solo los viajes que tienen los dos datos.
      const sum = (k, xs = ls) => { const c = xs.filter((a) => a[k][0] != null && a[k][1] != null); return { n: c.length, p: c.reduce((s, a) => s + a[k][0], 0), r: c.reduce((s, a) => s + a[k][1], 0) }; };
      const S = { km: sum('km'), min: sum('min'), q: sum('q') }, n2 = (x) => (x == null ? '' : r2(x)), hm = (m) => (m == null ? '' : D.horas(Math.round(m))), dif = (a) => (a[0] == null || a[1] == null ? '' : r2(r2(a[1]) - r2(a[0]))), dHm = (a) => (a[0] == null || a[1] == null ? '' : `${a[1] < a[0] ? '−' : '+'}${D.horas(Math.abs(Math.round(a[1] - a[0])))}`);
      const desvio = (s) => (s.p ? `${s.r >= s.p ? '+' : '−'}${Math.abs(Math.round((s.r / s.p - 1) * 1000) / 10)} %` : '—'), par = (s) => (s.n ? [s.p, s.r] : [null, null]);
      const fila3 = (cab, a, via, fuente) => [...cab, n2(a.km[0]), n2(a.km[1]), dif(a.km), hm(a.min[0]), hm(a.min[1]), dHm(a.min), n2(a.q[0]), n2(a.q[1]), dif(a.q), r2(via), fuente];
      // De un viaje, en qué consiste su costo; del total, los viajes que se comparan.
      const detViaje = (a) => () => ({ titulo: `Viaje No. ${a.v.numero}`, sub: [fmt.fechaDia(a.v.fecha), a.r?.nombre, a.fuente].filter(Boolean).join(' · '), secciones: [
        ventana('Costo', [['Concepto', 'texto', (x) => x[0]], ['Plan Q', 'monto', (x) => x[1]], ['Real Q', 'monto', (x) => x[2]]], ['Combustible', 'Uso del vehículo'].map((t, i) => [t, a.cq[0][i], a.cq[1][i]]), { total: ['Costo', n2(a.q[0]), n2(a.q[1])] })(),
        { titulo: 'Recorrido', columnas: [window.DETALLE.col('Concepto'), window.DETALLE.col('Plan', 'numero'), window.DETALLE.col('Real', 'numero')], filas: [{ valores: ['Kilómetros', n2(a.km[0]), n2(a.km[1])] }, { valores: ['Tiempo', hm(a.min[0]), hm(a.min[1])] }, { valores: ['Ver el viaje', '', ''], det: D.det.viaje(a.v.id) }] }] });
      const amb = (k, i) => (a) => (a[k][0] != null && a[k][1] != null ? a[k][i] : ''), detComp = (t) => D.det.viajes(t, ls, { B, rutas, de: (a) => a.v, abre: detViaje, nota: 'Solo se llenan los viajes que tienen plan y real, que son los que se comparan.' }, [['Km plan', 'suma', amb('km', 0)], ['Km real', 'suma', amb('km', 1)], ['Min. plan', 'suma', amb('min', 0)], ['Min. real', 'suma', amb('min', 1)], ['Costo plan Q', 'monto', amb('q', 0)], ['Costo real Q', 'monto', amb('q', 1)], ['Viáticos Q', 'monto', (a) => a.via]]);
      const fc = ls.map((a) => ({ det: detViaje(a), valores: fila3([fmt.fechaDia(a.v.fecha), a.v.numero, a.r ? `${a.r.codigo} · ${a.r.nombre}` : 'Sin ruta', placa(a.v)], a, a.via, a.fuente) }));
      if (fc.length) fc.push({ valores: fila3(['Total comparable', '', '', ''], { km: par(S.km), min: par(S.min), q: par(S.q) }, ls.reduce((s, a) => s + a.via, 0), ''), tipo: 'total', det: detComp('Total comparable') });
      const xs = [...por(ls.map((a) => ({ ...a, k: a.r?.id || 0 })), 'k').values()].map((g) => { const k = sum('km', g), m = sum('min', g), q = sum('q', g); return { cod: g[0].r?.codigo || 'Sin ruta', kp: k.p, kr: k.r, mp: m.p / 60, mr: m.r / 60, qp: q.p, qr: q.r }; }), de = (k) => xs.filter((x) => x[k + 'p'] || x[k + 'r']).sort((a, b) => b[k + 'p'] - a[k + 'p']);
      const malo = (t, tipo, w) => ({ ...col(t, tipo, w), excesoMalo: true }), kp = (t, s, txt) => [t, s.n ? `${txt(s.p)} → ${txt(s.r)}` : '—', '', detComp(t)];
      const R3 = { titulo: 'Planificado versus Real · Kilómetros, tiempos y costos', filas: fc,
        kpis: [kp('Km: plan → real', S.km, (x) => cant(r2(x))), ['Desvío en km', desvio(S.km), S.km.r > S.km.p ? 'ec-alerta' : '', detComp('Desvío en km')], kp('Tiempo: plan → real', S.min, hm), ['Desvío en tiempo', desvio(S.min), S.min.r > S.min.p ? 'ec-alerta' : '', detComp('Desvío en tiempo')], kp('Costo: plan → real', S.q, (x) => `Q ${fmt.monto(x)}`), ['Desvío en costo', desvio(S.q), S.q.r > S.q.p ? 'ec-alerta' : '', detComp('Desvío en costo')]],
        columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 6), col('Ruta', 'texto', 26), col('Vehículo', 'texto', 10), col('Km plan', 'numero', 9), col('Km real', 'numero', 9), malo('Dif. km', 'numero', 9), col('Tiempo plan', 'texto', 11), col('Tiempo real', 'texto', 11), col('Dif. tiempo', 'texto', 12), col('Costo plan Q', 'monto', 11), col('Costo real Q', 'monto', 11), malo('Dif. costo Q', 'monto', 11), col('Viáticos Q', 'monto', 10), col('Fuente del dato real', 'texto', 24)],
        parametros: [precio ? `Precio por galón: Q ${fmt.monto(precio)}${num(f.precio) > 0 ? '' : ' (promedio del período)'}` : 'Precio por galón: sin dato'],
        nota: 'Costo plan: km del algoritmo ÷ rendimiento del vehículo × precio por galón (vacío usa el promedio pagado en el período). Costo real: combustible del cierre. Si el vehículo tiene «Costo por km», se suma en ambos según sus km; los viáticos y peajes van aparte. El total solo suma los viajes con plan y real.',
        graficas: [dos('Kilómetros por ruta', de('k'), 'kp', 'kr'), dos('Horas por ruta', de('m'), 'mp', 'mr'), dos('Costo por ruta (Q)', de('q'), 'qp', 'qr', (x) => fmt.monto(x))] };
      return { rutas: R1, productos: R2, comparativa: R3 };
    }
  });

  // 8. Liquidación diaria: efectivo esperado contra recibido por viaje cerrado.
  window.PANTALLAS['dr-rep-liquidacion'] = (cont) => reporte(cont, {
    titulo: 'Liquidación diaria', icono: 'ti-cash', archivo: 'liquidacion_diaria',
    calcular: ({ B, rutas, viajes, det }) => {
      const cs = viajes.filter((v) => v.estado === 'CERRADO');
      const dv = (t, xs) => D.det.viajes(t, xs, { B, rutas, abre: cobros }, [['Esperado Q', 'monto', (v) => num(v.efectivo_esperado)], ['Recibido Q', 'monto', (v) => num(v.efectivo_recibido)], ['Diferencia Q', 'monto', (v) => num(v.diferencia)]]);
      const cobros = (v) => D.det.efectivo(v, det.paradas.filter((p) => p.viaje_id === v.id), v.efectivo_esperado);
      const filas = cs.map((v) => ({ valores: [fmt.fechaDia(v.fecha), v.numero, nomRuta(rutas, v.ruta_id), B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || '', B.ruteros.find((x) => x.id === v.piloto_id)?.nombre || '', r2(v.efectivo_esperado), r2(v.efectivo_recibido), r2(v.diferencia), v.cerrado_por || ''], resaltar: num(v.diferencia) < 0, det: cobros(v) }));
      const t = cs.reduce((s, v) => ({ e: s.e + num(v.efectivo_esperado), r: s.r + num(v.efectivo_recibido), d: s.d + num(v.diferencia) }), { e: 0, r: 0, d: 0 });
      if (filas.length) filas.push({ valores: ['Total', '', '', '', '', r2(t.e), r2(t.r), r2(t.d), ''], tipo: 'total', det: dv('Viajes liquidados', cs) });
      const dias = new Map(); cs.forEach((v) => dias.set(v.fecha, (dias.get(v.fecha) || 0) + num(v.diferencia)));
      const abiertos = viajes.filter((v) => v.estado === 'EN RUTA').length;
      return { kpis: [['Viajes liquidados', cs.length, '', dv('Viajes liquidados', cs)], ['Efectivo esperado', `Q ${fmt.monto(t.e)}`, '', dv('Efectivo esperado', cs)], ['Diferencia neta', `Q ${fmt.monto(t.d)}`, t.d < 0 ? 'ec-alerta' : '', dv('Diferencia neta', cs)], ['Sin cerrar', abiertos, abiertos ? 'ec-alerta' : '', D.det.viajes('Sin cerrar', viajes.filter((v) => v.estado === 'EN RUTA'), { B, rutas })]],
        columnas: [col('Fecha', 'texto', 10), col('Viaje', 'entero', 7), col('Ruta', 'texto', 22), col('Vehículo', 'texto', 11), col('Piloto', 'texto', 24), col('Esperado Q', 'monto', 13), col('Recibido Q', 'monto', 13), col('Diferencia Q', 'monto', 12), col('Cerró', 'texto', 12)], filas,
        graficas: [G().columnas ? G().columnas('Efectivo esperado contra recibido por día', [...new Set(cs.map((v) => fmt.fechaDia(v.fecha)))], [{ nombre: 'Esperado', color: G().COLORES.AZUL, valores: [...new Set(cs.map((v) => v.fecha))].map((d) => r2(cs.filter((v) => v.fecha === d).reduce((s, v) => s + num(v.efectivo_esperado), 0))) }, { nombre: 'Recibido', color: G().COLORES.VERDE, valores: [...new Set(cs.map((v) => v.fecha))].map((d) => r2(cs.filter((v) => v.fecha === d).reduce((s, v) => s + num(v.efectivo_recibido), 0))) }], (x) => fmt.monto(x)) : ''] };
    }
  });
})();
