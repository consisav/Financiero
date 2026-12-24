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
    if (!d?.ok) { $('sub').textContent = 'Este enlace no es válido o fue anulado. Pide uno nuevo a tu administrador.'; $('botones').hidden = $('aviso').hidden = $('nota').hidden = $('hoy').hidden = true; return; }
    $('nombre').textContent = `Hola, ${d.nombre}`; $('sub').textContent = `Celular terminado en ${d.celular}`;
    $('botones').hidden = $('aviso').hidden = $('nota').hidden = false; $('hoy').hidden = !d.marcajes.length;
    dibujar(d.marcajes);
    $('lista').replaceChildren(...d.marcajes.map((m) => { const li = document.createElement('li'); li.append(nodo('b', hora(m.en)), nodo('span', m.cliente || 'Sin ruta'), nodo('span', `${tipoDe(m)}${T[m.resultado]?.[0] || m.resultado}${m.distancia != null ? ` · ${metros(m.distancia)}` : ''}`)); return li; }));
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
  $('inc-enviar').addEventListener('click', async () => {
    const b = $('inc-enviar'); b.disabled = true;
    try { const d = await llamar('dr_marcaje_incidente', { p_token: clave, p_tipo: $('inc-tipo').value, p_minutos: Number($('inc-min').value) }); $('aviso').open = false; mostrar('ok', 'Aviso enviado', `Nueva llegada estimada a ${d.cliente}: ${hora(d.llegada)}`); } catch (e) { mostrar('mal', 'No se envió', e.message); }
    b.disabled = false; $('res').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  addEventListener('hashchange', () => location.reload());
  llamar('dr_marcaje_datos', { p_token: clave }).then(pintar).catch((e) => { $('sub').textContent = e.message; });
})();
