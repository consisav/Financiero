// Marcaje desde el celular (script 619). La clave del enlace va después de «#»: no viaja en la dirección que ven los servidores.
(function () {
  const $ = (id) => document.getElementById(id), C = window.FIN_CONFIG, clave = location.hash.slice(1);
  const T = { 'EN EL LUGAR': ['En el lugar', 'ok'], 'FUERA DEL LUGAR': ['Fuera del lugar', 'mal'], 'SIN RUTA': ['Ubicación guardada', 'av'], 'GPS IMPRECISO': ['GPS impreciso', 'av'] };
  const TIPO = { ENTRADA: 'Entrada', SALIDA: 'Salida' }, tipoDe = (m) => (TIPO[m.tipo] ? `${TIPO[m.tipo]} · ` : '');
  const hora = (v) => new Date(v).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Guatemala' });
  const metros = (n) => (n == null ? '' : Number(n) >= 1000 ? `${(Number(n) / 1000).toFixed(1)} km` : `${Math.round(Number(n))} m`);
  const nodo = (t, texto) => { const e = document.createElement(t); e.textContent = texto; return e; };
  async function llamar(fn, datos) {
    let r; try { r = await fetch(`${C.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: C.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }); } catch (_) { throw new Error('No hay conexión a internet. Inténtalo de nuevo.'); }
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.code === 'P0001' ? d.message : 'No se pudo completar. Avisa a tu administrador.');
    return d;
  }
  function mostrar(clase, titulo, ...lineas) { const e = $('res'); e.className = `r ${clase}`; e.replaceChildren(nodo('b', titulo), ...lineas.filter(Boolean).map((x) => nodo('div', x))); e.hidden = false; }
  function pintar(d) {
    if (!d?.ok) { $('sub').textContent = 'Este enlace no es válido o fue anulado. Pide uno nuevo a tu administrador.'; $('botones').hidden = $('aviso').hidden = $('nota').hidden = $('hoy').hidden = $('redactar').hidden = true; verViaje(null, false); return; }
    $('nombre').textContent = `Hola, ${d.nombre}`; $('sub').textContent = `Celular terminado en ${d.celular}`;
    $('botones').hidden = $('aviso').hidden = $('nota').hidden = false; $('hoy').hidden = !d.marcajes.length; verViaje(d.viaje);
    dibujar(d.marcajes); recibirMensajes(); redactarMensajes();
    $('lista').replaceChildren(...d.marcajes.map((m) => { const li = document.createElement('li'); li.append(nodo('b', hora(m.en)), nodo('span', m.cliente || 'Sin ruta'), nodo('span', `${tipoDe(m)}${T[m.resultado]?.[0] || m.resultado}${m.distancia != null ? ` · ${metros(m.distancia)}` : ''}`)); return li; }));
  }
  // Mensajes de la oficina (script 645): aparecen encima de esta página y quedan aquí para leerlos de nuevo.
  let buzon = null;
  function recibirMensajes() {
    if (buzon) return;
    buzon = window.MENSAJES_PILOTO({
      leer: async () => { const d = await llamar('dr_marcaje_mensajes', { p_token: clave }); if (!d?.ok) { buzon = null; $('mensajes').hidden = true; } return d?.ok ? d : null; },
      avisos: { anotar: (d) => llamar('dr_marcaje_avisos', { p_token: clave, ...d }), panel: $('avisos'), destino: () => location.href },
      responder: (id, r) => llamar('dr_marcaje_mensaje_leido', { p_token: clave, p_id: id, p_respuesta: r }),
      alLeer: (ms) => { const l = ms.filter((m) => m.leido).slice(0, 5); $('mensajes').hidden = !l.length; $('m-lista').replaceChildren(...l.map((m) => { const li = document.createElement('li'); if (m.prioridad === 'EMERGENCIA') li.className = 'eme'; li.append(nodo('b', hora(m.en)), nodo('div', m.de ? `${m.de}: ${m.texto}` : m.texto)); return li; })); },
    });
  }
  // El piloto escribe a la oficina, a todos los pilotos o a un cliente de su viaje (script 648). Se carga al abrir la tarjeta.
  let redactar = null;
  function redactarMensajes() {
    const e = $('redactar'); e.hidden = false; if (redactar) return;
    redactar = window.REDACTAR_PILOTO($('r-cuerpo'), { leer: () => llamar('dr_marcaje_redactar_datos', { p_token: clave }), enviar: (d) => llamar('dr_marcaje_redactar', { p_token: clave, ...d }), cambiar: (d) => llamar('dr_marcaje_cambiar', { p_token: clave, ...d }) });
    e.addEventListener('toggle', () => { if (e.open) redactar.leer(); else redactar.cerrar(); });
  }
  // Mapa con los marcajes de hoy; el último queda al centro con su hora.
  const COLOR = { ok: '#1f9d74', mal: '#c92a2a', av: '#b7791f' };
  let carga = null, mapa = null, capa = null;
  const leaflet = () => carga || (carga = new Promise((si, no) => {
    const b = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet', c = document.createElement('link'), s = document.createElement('script');
    Object.assign(c, { rel: 'stylesheet', href: `${b}.css`, crossOrigin: 'anonymous', integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=' });
    Object.assign(s, { src: `${b}.js`, crossOrigin: 'anonymous', integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=', onload: () => si(window.L), onerror: () => { carga = null; no(new Error('mapa')); } });
    document.head.append(c, s);
  }));
  async function dibujar(ms) {
    ms = ms.filter((m) => m.latitud != null && m.longitud != null); if (!ms.length && mapa) return;
    const el = $('mapa'); el.hidden = false; $('sinmapa').hidden = true;
    try {
      const L = await leaflet();
      if (!mapa) { mapa = L.map(el); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(mapa); capa = L.layerGroup().addTo(mapa); }
      const ll = (m) => [Number(m.latitud), Number(m.longitud)]; mapa.invalidateSize();
      // Sin marcajes todavía: el mapa se ve igual, sobre la ciudad de Guatemala.
      if (!ms.length) { if (!capa.getLayers().length) mapa.setView([14.6349, -90.5069], 11); return; }
      mapa.setView(ll(ms[0]), 17); capa.clearLayers();
      [...ms].reverse().forEach((m) => { const c = L.circleMarker(ll(m), { radius: m === ms[0] ? 11 : 7, color: '#fff', weight: 3, fillColor: COLOR[T[m.resultado]?.[1]] || '#1d5fc2', fillOpacity: 1 }).bindPopup(m.en ? `<b>${hora(m.en)}</b> · ${tipoDe(m)}${T[m.resultado]?.[0] || ''}` : '<b>Estás aquí</b>').addTo(capa); if (m === ms[0]) c.openPopup(); });
    } catch (_) { if (!mapa) { el.hidden = true; $('sinmapa').hidden = false; } }
  }
  // Ubicación continua durante el viaje (script 627): la persona la activa y la puede detener. Termina sola al cerrar el viaje.
  const RECUERDO = 'marcaje-compartir'; let viaje = null, vigia = null, latido = null, candado = null, enviando = false, intento = 0, ultima = null, enviada = null, aviso = '';
  const recordado = () => { try { return localStorage.getItem(RECUERDO); } catch (_) { return null; } };
  const recordar = (v) => { try { if (v) localStorage.setItem(RECUERDO, v); else localStorage.removeItem(RECUERDO); } catch (_) { /* sin memoria: se activa a mano */ } };
  const avance = (a, b) => { const r = Math.PI / 180; return Math.hypot((b.lat - a.lat) * r, (b.lng - a.lng) * r * Math.cos(a.lat * r)) * 6371000; };
  function verViaje(v, avisar = true) {
    // Cada viaje se autoriza por separado: al terminar o cambiar de viaje se deja de compartir.
    if (viaje && viaje.id !== v?.id) { const activo = vigia != null; parar(); recordar(null); if (activo && avisar) mostrar('ok', 'Viaje terminado', 'Ya no se comparte tu ubicación.'); }
    viaje = v || null;
    if (viaje && vigia == null && recordado() === String(viaje.id)) compartir();
    pintarViaje();
  }
  function pintarViaje() {
    const e = $('viaje'), si = vigia != null; e.hidden = !viaje || !navigator.geolocation; if (e.hidden) return;
    e.className = `v${si ? ' on' : ''}${si && (aviso || !enviada) ? ' esp' : ''}`;
    $('v-tit').textContent = si ? 'Compartiendo tu ubicación' : `Viaje ${viaje.numero} en ruta`;
    $('v-txt').textContent = si ? `${aviso || (enviada ? `Última señal enviada a las ${hora(enviada)}.` : 'Buscando tu ubicación…')} Deja esta página abierta; si usas otra aplicación, el envío se detiene hasta que regreses.`
      : aviso || 'Tu empresa verá en el mapa dónde vas, solo durante este viaje. Puedes detenerlo cuando quieras.';
    $('v-boton').textContent = si ? 'Dejar de compartir' : 'Compartir mi ubicación';
  }
  // Pantalla encendida mientras comparte: apagada, el navegador deja de dar la ubicación.
  async function despierto() {
    if (vigia == null || candado || document.hidden || !navigator.wakeLock) return;
    try { const c = await navigator.wakeLock.request('screen'); if (vigia == null || candado) return c.release(); candado = c; c.addEventListener('release', () => { if (candado === c) candado = null; }); } catch (_) { /* ahorro de batería: sigue sin bloquear la pantalla */ }
  }
  const pedir = () => navigator.geolocation.getCurrentPosition(alUbicar, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  function compartir() {
    if (vigia != null) return;
    aviso = ''; ultima = null; intento = 0; recordar(viaje.id);
    vigia = navigator.geolocation.watchPosition(alUbicar, (e) => {
      if (e.code === 1) { parar(); recordar(null); aviso = 'Permite el acceso a tu ubicación en el navegador y toca el botón de nuevo.'; } else aviso = 'Sin señal del GPS.';
      pintarViaje();
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 60000 });
    // Detenido, algunos teléfonos no avisan: se pide la ubicación si pasó un minuto sin enviar.
    latido = setInterval(() => { if (!document.hidden && Date.now() - (ultima?.t || 0) >= 60000) pedir(); }, 20000);
    despierto();
  }
  function parar() { if (vigia != null) navigator.geolocation.clearWatch(vigia); clearInterval(latido); vigia = null; enviada = null; aviso = ''; candado?.release(); candado = null; }
  // Cada 15 segundos si avanzó más de 50 m y cada minuto si está detenido.
  async function alUbicar(p) {
    if (vigia == null || enviando) return;
    const t = Date.now(), u = { lat: p.coords.latitude, lng: p.coords.longitude, t };
    if (t - intento < 15000 || (ultima && t - ultima.t < 60000 && avance(ultima, u) < 50)) return;
    intento = t; enviando = true;
    try {
      const d = await llamar('dr_marcaje_posicion', { p_token: clave, p_viaje: viaje.id, p_latitud: u.lat, p_longitud: u.lng, p_precision: Math.round(p.coords.accuracy * 10) / 10, p_velocidad: p.coords.speed == null ? null : Math.round(p.coords.speed * 36) / 10 });
      if (!d.ok) pintar(d); else if (!d.viaje) verViaje(null); else if (d.viaje !== viaje?.id) revisar(); else if (vigia != null) { if (d.guardado) { ultima = u; enviada = t; aviso = ''; } else aviso = p.coords.accuracy > 200 ? 'GPS impreciso: no se envió la última señal.' : ''; }
    } catch (_) { aviso = 'No se pudo enviar; se intenta de nuevo.'; }
    enviando = false; pintarViaje();
  }
  $('v-boton').addEventListener('click', () => { if (vigia != null) { parar(); recordar(null); } else compartir(); pintarViaje(); });
  // El viaje puede salir o terminar con la página abierta.
  async function revisar() { if (document.hidden) return; try { const d = await llamar('dr_marcaje_datos', { p_token: clave }); if (!d?.ok) return pintar(d); verViaje(d.viaje); } catch (_) { /* se revisa de nuevo en un minuto */ } }
  setInterval(revisar, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; despierto(); if (vigia != null) pedir(); revisar(); });
  $('botones').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tipo]'); if (!b || b.disabled) return;
    const todos = [...$('botones').children], texto = b.textContent, tipo = b.dataset.tipo; todos.forEach((x) => { x.disabled = true; }); b.textContent = 'Buscando tu ubicación…'; $('res').hidden = true;
    try {
      const u = await window.UBICAR(); b.textContent = 'Guardando…';
      dibujar([{ latitud: u.latitude, longitud: u.longitude }]);
      const d = await llamar('dr_marcaje_registrar', { p_token: clave, p_latitud: u.latitude, p_longitud: u.longitude, p_precision: Math.round(u.accuracy * 10) / 10, p_tipo: tipo }), t = T[d.resultado] || [d.resultado, 'av'];
      mostrar(t[1], `${hora(d.en)} · ${tipoDe(d)}${t[0]}`, d.cliente ? `${d.resultado === 'EN EL LUGAR' ? '' : 'Cliente más cercano: '}${d.cliente}, a ${metros(d.distancia)}` : 'No tienes un viaje en ruta en este momento.', d.resultado === 'GPS IMPRECISO' ? 'Sal a un lugar abierto y marca de nuevo.' : '', `Precisión del GPS: ±${Math.round(u.accuracy)} m`, d.siguiente?.llegada ? `Siguiente: ${d.siguiente.cliente}, llegada estimada ${hora(d.siguiente.llegada)}` : '');
      dibujar([{ ...d, latitud: u.latitude, longitud: u.longitude }]);
      if (navigator.vibrate) navigator.vibrate(120);
      try { pintar(await llamar('dr_marcaje_datos', { p_token: clave })); $('mapa').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) { /* el marcaje ya quedó guardado */ }
    } catch (e) { mostrar('mal', 'No se marcó', e.message); }
    todos.forEach((x) => { x.disabled = false; }); b.textContent = texto;
  });
  // Un problema va a la bitácora de incidencias (script 633); un atraso recalcula la llegada.
  $('inc-tipo').addEventListener('change', () => { const p = $('inc-tipo').value.startsWith('P:'); $('inc-des').hidden = !p; $('inc-atr').hidden = p; });
  async function enviarProblema(tipo) {
    if (!$('inc-txt').value.trim()) return mostrar('mal', 'No se envió', 'Describe el problema.');
    let u = null; try { u = await window.UBICAR(); } catch (_) { /* sin GPS: se envía sin ubicación */ }
    try { await llamar('dr_marcaje_bitacora', { p_token: clave, p_tipo: tipo, p_descripcion: $('inc-txt').value.trim(), p_latitud: u?.latitude ?? null, p_longitud: u?.longitude ?? null }); $('inc-txt').value = ''; $('aviso').open = false; mostrar('ok', 'Aviso enviado', 'Tu empresa ya puede verlo.'); } catch (e) { mostrar('mal', 'No se envió', e.message); }
  }
  $('inc-enviar').addEventListener('click', async () => {
    const b = $('inc-enviar'); b.disabled = true;
    if ($('inc-tipo').value.startsWith('P:')) { await enviarProblema($('inc-tipo').value.slice(2)); b.disabled = false; return $('res').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    try { const d = await llamar('dr_marcaje_incidente', { p_token: clave, p_tipo: $('inc-tipo').value, p_minutos: Number($('inc-min').value) }); $('aviso').open = false; mostrar('ok', 'Aviso enviado', `Nueva llegada estimada a ${d.cliente}: ${hora(d.llegada)}`); } catch (e) { mostrar('mal', 'No se envió', e.message); }
    b.disabled = false; $('res').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  addEventListener('hashchange', () => location.reload());
  llamar('dr_marcaje_datos', { p_token: clave }).then(pintar).catch((e) => { $('sub').textContent = e.message; });
})();
