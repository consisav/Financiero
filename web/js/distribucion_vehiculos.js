// Distribución y Rutas · Procesos › Vehículos en tiempo real.
//   Dónde está cada vehículo asignado a una ruta de hoy, según el GPS del celular del rutero (pantalla «Entregas»).
//   Cada 10 segundos se leen solo las señales nuevas; los viajes, paradas y llegadas estimadas, cada 30.
(function () {
  const { esc } = window.UI, D = window.DR;
  const { montar, num, kpi, horaGt, leerTodo, falta, conGps, km, pt, base } = D;
  const SIN_SENAL = 10, ESTADO = { MOVIMIENTO: ['En movimiento', 'aprobada'], DETENIDO: ['Detenido', 'pendiente'], 'SIN SEÑAL': ['Sin señal', 'anulada'], 'SIN SALIR': ['Sin salir', ''], TERMINADO: ['Terminó', ''] };
  const hora = (v) => (v ? horaGt(v).slice(-5) : '—');

  window.PANTALLAS['dr-vehiculos-vivo'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Vehículos en tiempo real', icono: 'ti-current-location', clase: 'bk-movimientos bm-solo cx-rep dr-gl dr-tv', grupo: 'Distribución y Rutas · Procesos' });
    const { sb } = ctx;
    let B = null, rutas = [], viajes = [], paradas = [], tramos = [], puntos = new Map(), pos = new Map(), ultimo = 0, sel = null, turno = 0, reloj = null, leido = 0, leyendo = false, mapa = null, L = null, marcas = new Map(), lineas = new Map(), extra = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      clearInterval(reloj); sel = null; mapa = null; marcas = new Map(); lineas = new Map(); extra = null; pos = new Map(); ultimo = 0; const mio = ++turno;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-current-location'); return; }
      try {
        const [b, r] = await Promise.all([base(ctx), sb.from('dr_rutas').select('id, codigo, nombre, color').eq('localidad_id', ctx.sel.loc)]);
        if (mio !== turno) return; B = b; rutas = r.data || [];
        await leerViajes(mio); await leerSenales(mio);
      } catch (e) { if (mio === turno) { ctx.filtros(''); falta(ctx, e); } return; }
      if (mio !== turno) return;
      ctx.filtros('', `<span class="dr-tv-vivo" data-reloj></span><button type="button" class="boton secundario-sm" data-accion="todos"><i class="ti ti-maximize" aria-hidden="true"></i> Ver todos</button>`);
      ctx.pDet.innerHTML = '<div class="bm-form cx-form cl-clasico dr-gl-p"><div class="ec-kpis"></div><div class="dr-gl-g"><aside class="dr-vivo-l"></aside><section class="dr-gl-d"><div class="dr-mapa dr-gl-mapa"></div></section></div></div>';
      pintar(true); window.CUENTAS_XLSX.ajustarAlto(cont);
      try { L = await D.leaflet(); if (mio !== turno) return; mapa = await D.mapa(ctx.pDet.querySelector('.dr-gl-mapa'), { zoom: 11 }); } catch (e) { const el = ctx.pDet.querySelector('.dr-gl-mapa'); if (el) el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; }
      if (mio !== turno) return;
      pintar(true); encuadrar();
      reloj = setInterval(() => latido(mio), 10000);
    }
    async function latido(mio) {
      if (!cont.isConnected || mio !== turno) return clearInterval(reloj);
      if (document.hidden || leyendo) return;
      leyendo = true; let bien = true;
      try { if (Date.now() - leido >= 29000) await leerViajes(mio); await leerSenales(mio); } catch (_) { bien = false; }
      leyendo = false; if (mio === turno && cont.isConnected) pintar(bien);
    }
    async function leerViajes(mio) {
      const r = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', D.hoy()).neq('estado', 'ANULADO').order('numero');
      if (r.error) throw r.error;
      const vs = r.data || [], ids = vs.map((v) => v.id), enLote = ids.length ? ids : [0];
      const ps = await leerTodo(() => sb.from('dr_viaje_paradas').select('id, viaje_id, punto_id, orden, estado').in('viaje_id', enLote).order('id'));
      // Llegadas estimadas (script 625): si no está instalado se muestra solo la siguiente parada.
      const t = await sb.from('dr_tramos').select('viaje_id, orden, hasta_punto_id, regreso, est_llegada_en, real_llegada_en, salio_en').in('viaje_id', enLote).order('orden');
      const faltan = [...new Set(ps.map((p) => p.punto_id).filter((id) => id && !puntos.has(id)))];
      for (let i = 0; i < faltan.length; i += 200) ((await sb.from('dr_puntos').select('id, nombre, latitud, longitud').in('id', faltan.slice(i, i + 200))).data || []).forEach((p) => puntos.set(p.id, p));
      if (mio !== turno) return;
      viajes = vs; paradas = ps; tramos = t.data || []; leido = Date.now();
      if (sel && !vs.some((v) => v.id === sel)) sel = null;
    }
    async function leerSenales(mio) {
      const ids = viajes.map((v) => v.id); if (!ids.length) return;
      // Un viaje recién agregado se lee completo; de los demás, solo lo nuevo.
      const nuevos = ids.filter((id) => !pos.has(id)), viejos = ids.filter((id) => pos.has(id)), campos = 'id, viaje_id, latitud, longitud, velocidad_kmh, precision_m, registrado_en';
      const xs = [];
      if (nuevos.length) xs.push(...await leerTodo(() => sb.from('dr_posiciones').select(campos).in('viaje_id', nuevos).order('id')));
      if (viejos.length) xs.push(...await leerTodo(() => sb.from('dr_posiciones').select(campos).in('viaje_id', viejos).gt('id', ultimo).order('id')));
      if (mio !== turno) return;
      nuevos.forEach((id) => pos.set(id, []));
      xs.forEach((x) => { const l = pos.get(x.viaje_id); if (l && x.id > (l.at(-1)?.id || 0)) l.push(x); if (viejos.includes(x.viaje_id) || !viejos.length) ultimo = Math.max(ultimo, x.id); });
    }
    const ruta = (v) => rutas.find((r) => r.id === v.ruta_id), color = (v) => ruta(v)?.color || '#2f6fd6';
    const vehiculo = (v) => B.vehiculos.find((x) => x.id === v.vehiculo_id), placa = (v) => vehiculo(v)?.placa || 'Sin vehículo';
    const persona = (v) => B.ruteros.find((r) => r.id === v.piloto_id)?.nombre || 'Sin piloto';
    const senal = (v) => (pos.get(v.id) || []).at(-1), minutos = (x) => Math.max(0, (Date.now() - new Date(x.registrado_en)) / 60000);
    const hace = (x) => { const m = minutos(x); return m < 1 ? `${Math.round(m * 60)} s` : m < 60 ? `${Math.floor(m)} min` : m < 1440 ? `${Math.floor(m / 60)} h ${Math.floor(m % 60)} min` : horaGt(x.registrado_en); };
    // Velocidad: la del celular o, si no la da, la calculada entre las dos últimas señales.
    function velocidad(v) {
      const ps = pos.get(v.id) || [], u = ps.at(-1), a = ps.at(-2); if (!u) return null;
      if (u.velocidad_kmh != null) return num(u.velocidad_kmh);
      const h = a ? (new Date(u.registrado_en) - new Date(a.registrado_en)) / 3600000 : 0;
      return h > 0 && h < 0.2 ? km(pt(a), pt(u)) / h : null;
    }
    function estado(v) {
      if (v.estado === 'CERRADO') return 'TERMINADO';
      if (v.estado !== 'EN RUTA') return 'SIN SALIR';
      const u = senal(v); if (!u || minutos(u) > SIN_SENAL) return 'SIN SEÑAL';
      return (velocidad(v) || 0) >= 5 ? 'MOVIMIENTO' : 'DETENIDO';
    }
    function siguiente(v) {
      if (v.estado !== 'EN RUTA') return null;
      const ts = tramos.filter((t) => t.viaje_id === v.id), t = ts.some((x) => x.regreso && x.real_llegada_en) ? null : ts.find((x) => !x.real_llegada_en && !x.salio_en);
      if (t) return { nombre: t.regreso ? 'Regreso a la bodega' : puntos.get(t.hasta_punto_id)?.nombre || 'Punto', llega: t.est_llegada_en };
      const p = ts.length ? null : paradas.filter((x) => x.viaje_id === v.id && x.estado === 'PENDIENTE').sort((a, b) => a.orden - b.orden)[0];
      return p ? { nombre: puntos.get(p.punto_id)?.nombre || 'Punto', llega: null } : null;
    }
    function pintar(bien) {
      const k = ctx.pDet.querySelector('.ec-kpis'), l = ctx.pDet.querySelector('.dr-vivo-l'); if (!k || !l) return;
      const es = viajes.map(estado), n = (e) => es.filter((x) => x === e).length;
      const dv = (t, e) => D.det.viajes(t, viajes.filter((_, i) => !e || es[i] === e), { B, rutas }, [['Última señal', 'texto', (v) => (senal(v) ? horaGt(senal(v).registrado_en) : 'Sin GPS')], ['Paradas hechas', 'suma', (v) => paradas.filter((p) => p.viaje_id === v.id && p.estado !== 'PENDIENTE').length], ['Paradas', 'suma', (v) => paradas.filter((p) => p.viaje_id === v.id).length]]);
      k.innerHTML = `${kpi('Vehículos del día', new Set(viajes.map((v) => v.vehiculo_id || `v${v.id}`)).size, '', dv('Vehículos del día'))}${kpi('En movimiento', n('MOVIMIENTO'), '', dv('En movimiento', 'MOVIMIENTO'))}${kpi('Detenidos', n('DETENIDO'), '', dv('Detenidos', 'DETENIDO'))}${kpi('Sin señal', n('SIN SEÑAL'), n('SIN SEÑAL') ? 'ec-alerta' : '', dv('Sin señal', 'SIN SEÑAL'))}${kpi('Sin salir', n('SIN SALIR'), '', dv('Sin salir', 'SIN SALIR'))}${kpi('Terminaron', n('TERMINADO'), '', dv('Terminaron', 'TERMINADO'))}`;
      const foco = document.activeElement?.closest?.('.dr-vivo-v[data-viaje]')?.dataset.viaje, sube = l.scrollTop;
      l.innerHTML = viajes.map((v, i) => { const u = senal(v), e = es[i], s = siguiente(v), ps = paradas.filter((p) => p.viaje_id === v.id), h = ps.filter((p) => p.estado !== 'PENDIENTE').length, vel = velocidad(v);
        return `<div class="dr-vivo-v${v.id === sel ? ' elegido' : ''}" role="button" tabindex="0" aria-pressed="${v.id === sel}" data-viaje="${v.id}"><b><span class="dr-color" style="--c:${esc(color(v))}"></span><span translate="no" class="notranslate">${esc(placa(v))}</span><span class="pc-marca ${ESTADO[e][1]}">${ESTADO[e][0]}</span></b>
          <small>${esc(persona(v))} · ${esc(ruta(v)?.nombre || `Viaje No. ${v.numero}`)}</small>
          <div class="dr-m-prog" title="${h} de ${ps.length} paradas"><div style="width:${ps.length ? Math.round((h / ps.length) * 100) : 0}%"></div></div>
          <small>${u ? `<span>Señal hace ${esc(hace(u))}</span>${e === 'MOVIMIENTO' ? ` · ${Math.round(vel)} km/h` : ''}` : '<span>Sin GPS todavía</span>'} · <span>${h} de ${ps.length} paradas</span></small>
          ${s ? `<small><span>Siguiente:</span> ${esc(s.nombre)}${s.llega ? ` · ${hora(s.llega)}` : ''}</small>` : ''}</div>`; }).join('') || '<p class="tk-vacio">No hay vehículos asignados hoy. Los viajes se generan en «Planificación del día».</p>';
      l.scrollTop = sube; if (foco) l.querySelector(`[data-viaje="${foco}"]`)?.focus({ preventScroll: true });
      const r = cont.querySelector('[data-reloj]'); if (r) { r.classList.toggle('mal', !bien); r.innerHTML = bien ? `<i aria-hidden="true"></i> <span>En vivo</span> · ${new Date().toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}` : '<i aria-hidden="true"></i> <span>Sin conexión, reintentando…</span>'; }
      dibujar(es);
    }
    function dibujar(es) {
      if (!mapa) return;
      const vistos = new Set();
      viajes.forEach((v, i) => {
        const ps = pos.get(v.id) || [], u = ps.at(-1); if (!u) return; vistos.add(v.id);
        const ll = [num(u.latitud), num(u.longitud)], viva = ['MOVIMIENTO', 'DETENIDO'].includes(es[i]), c = viva ? color(v) : '#7a8699';
        const icon = L.divIcon({ html: `<div class="dr-camion${es[i] === 'MOVIMIENTO' ? ' dr-anda' : ''}" style="--c:${esc(c)}"><i class="ti ti-truck" aria-hidden="true"></i><span>${esc(placa(v))}</span></div>`, className: 'dr-pin-caja dr-tv-m', iconSize: [90, 28], iconAnchor: [14, 14] });
        const texto = `<b>${esc(placa(v))}</b> · ${ESTADO[es[i]][0]}<br>${esc(persona(v))}<br>${esc(ruta(v)?.nombre || '')}<br>${esc(horaGt(u.registrado_en))}${u.precision_m != null ? ` · ±${Math.round(num(u.precision_m))} m` : ''}`;
        let m = marcas.get(v.id);
        if (!m) { m = L.marker(ll, { icon }).bindPopup(texto).addTo(mapa); m.on('click', () => elegir(v.id, true)); marcas.set(v.id, m); } else { m.setLatLng(ll); if (m._es !== es[i] + c) m.setIcon(icon); m.setPopupContent(texto); }
        m._es = es[i] + c; m.setZIndexOffset(v.id === sel ? 1000 : 0); m.setOpacity(sel && v.id !== sel ? 0.55 : 1);
        const rec = ps.map((x) => [num(x.latitud), num(x.longitud)]), estilo = { color: color(v), weight: v.id === sel ? 4 : 2, opacity: v.id === sel ? 0.9 : sel ? 0.15 : 0.45 };
        if (lineas.has(v.id)) lineas.get(v.id).setLatLngs(rec).setStyle(estilo); else lineas.set(v.id, L.polyline(rec, estilo).addTo(mapa));
      });
      for (const m of [marcas, lineas]) for (const [id, c] of m) if (!vistos.has(id)) { mapa.removeLayer(c); m.delete(id); }
      // Bodegas siempre; paradas solo del vehículo elegido.
      if (extra) mapa.removeLayer(extra); extra = L.layerGroup().addTo(mapa);
      const v = viajes.find((x) => x.id === sel);
      [...new Set((v ? [v] : viajes).map((x) => x.bodega_id))].forEach((id) => { const b = B.bodegas.find((x) => x.id === id); if (conGps(b)) D.marcador(L, [num(b.latitud), num(b.longitud)], 'B', { bodega: true, color: '#d9480f', titulo: b.nombre }).addTo(extra); });
      if (v) paradas.filter((p) => p.viaje_id === v.id).sort((a, b) => a.orden - b.orden).forEach((p, i) => { const pu = puntos.get(p.punto_id); if (conGps(pu)) D.marcador(L, [num(pu.latitud), num(pu.longitud)], i + 1, { color: p.estado === 'PENDIENTE' ? '#6b7280' : p.estado === 'ENTREGADA' ? '#1f9d74' : '#c92a2a', titulo: pu.nombre }).bindPopup(esc(pu.nombre)).addTo(extra); });
      if (v && marcas.has(sel)) { const ll = marcas.get(sel).getLatLng(); if (!mapa.getBounds().pad(-0.15).contains(ll)) mapa.panTo(ll); }
    }
    function encuadrar() {
      if (!mapa) return;
      const v = viajes.find((x) => x.id === sel), u = v && senal(v); if (u) return mapa.setView([num(u.latitud), num(u.longitud)], 15);
      const capas = [...marcas.values(), ...(extra ? extra.getLayers() : [])]; if (capas.length) mapa.fitBounds(L.featureGroup(capas).getBounds().pad(0.15), { maxZoom: 14 });
    }
    function elegir(id, desdeMapa) { sel = sel === id && !desdeMapa ? null : id; pintar(true); if (!desdeMapa) encuadrar(); }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') cargar(); });
    cont.addEventListener('click', (e) => {
      if (e.target.closest('[data-accion=todos]')) { sel = null; pintar(true); return encuadrar(); }
      const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v) elegir(Number(v.dataset.viaje));
    });
    cont.addEventListener('keydown', (e) => { const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v && ['Enter', ' '].includes(e.key)) { e.preventDefault(); elegir(Number(v.dataset.viaje)); } });
    iniciar();
  };
})();
