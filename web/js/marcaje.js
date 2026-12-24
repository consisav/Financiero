// Marcaje desde el celular (script 619). La clave del enlace va después de «#»: no viaja en la dirección que ven los servidores.
(function () {
  const $ = (id) => document.getElementById(id), C = window.FIN_CONFIG, clave = location.hash.slice(1);
  const T = { 'EN EL LUGAR': ['En el lugar', 'ok'], 'FUERA DEL LUGAR': ['Fuera del lugar', 'mal'], 'SIN RUTA': ['Ubicación guardada', 'av'], 'GPS IMPRECISO': ['GPS impreciso', 'av'] };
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
    if (!d?.ok) { $('sub').textContent = 'Este enlace no es válido o fue anulado. Pide uno nuevo a tu administrador.'; $('marcar').hidden = $('nota').hidden = $('hoy').hidden = true; return; }
    $('nombre').textContent = `Hola, ${d.nombre}`; $('sub').textContent = `Celular terminado en ${d.celular}`;
    $('marcar').hidden = $('nota').hidden = false; $('hoy').hidden = !d.marcajes.length;
    $('lista').replaceChildren(...d.marcajes.map((m) => { const li = document.createElement('li'); li.append(nodo('b', hora(m.en)), nodo('span', m.cliente || 'Sin ruta'), nodo('span', `${T[m.resultado]?.[0] || m.resultado}${m.distancia != null ? ` · ${metros(m.distancia)}` : ''}`)); return li; }));
  }
  // Toma la mejor lectura del GPS durante 12 segundos; termina antes si ya es buena (25 m o menos).
  const ubicar = () => new Promise((si, no) => {
    if (!navigator.geolocation) return no(new Error('Este teléfono no permite obtener la ubicación.'));
    let mejor = null, error = null, fin = false, id = null;
    const cerrar = () => { if (fin) return; fin = true; clearTimeout(reloj); navigator.geolocation.clearWatch(id); if (mejor) si(mejor); else no(error || new Error('No se recibió señal del GPS. Sal a un lugar abierto e inténtalo de nuevo.')); };
    const reloj = setTimeout(cerrar, 12000);
    id = navigator.geolocation.watchPosition((p) => { if (!mejor || p.coords.accuracy < mejor.accuracy) mejor = p.coords; if (mejor.accuracy <= 25) cerrar(); },
      (e) => { if (e.code === 1) { error = new Error('Permite el acceso a tu ubicación en el navegador y toca el botón de nuevo.'); cerrar(); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  });
  $('marcar').addEventListener('click', async () => {
    const b = $('marcar'); b.disabled = true; b.textContent = 'Buscando tu ubicación…'; $('res').hidden = true;
    try {
      const u = await ubicar(); b.textContent = 'Guardando…';
      const d = await llamar('dr_marcaje_registrar', { p_token: clave, p_latitud: u.latitude, p_longitud: u.longitude, p_precision: Math.round(u.accuracy * 10) / 10 }), t = T[d.resultado] || [d.resultado, 'av'];
      mostrar(t[1], `${hora(d.en)} · ${t[0]}`, d.cliente ? `${d.resultado === 'EN EL LUGAR' ? '' : 'Cliente más cercano: '}${d.cliente}, a ${metros(d.distancia)}` : 'No tienes un viaje en ruta en este momento.', d.resultado === 'GPS IMPRECISO' ? 'Sal a un lugar abierto y marca de nuevo.' : '', `Precisión del GPS: ±${Math.round(u.accuracy)} m`);
      if (navigator.vibrate) navigator.vibrate(120);
      try { pintar(await llamar('dr_marcaje_datos', { p_token: clave })); } catch (_) { /* el marcaje ya quedó guardado */ }
    } catch (e) { mostrar('mal', 'No se marcó', e.message); }
    b.disabled = false; b.textContent = 'Marcar mi ubicación';
  });
  addEventListener('hashchange', () => location.reload());
  llamar('dr_marcaje_datos', { p_token: clave }).then(pintar).catch((e) => { $('sub').textContent = e.message; });
})();
