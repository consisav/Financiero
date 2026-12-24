// Ubicación del teléfono: toma la mejor lectura del GPS durante 12 segundos; termina antes si ya es buena (25 m o menos).
window.UBICAR = () => new Promise((si, no) => {
  if (!navigator.geolocation) return no(new Error('Este teléfono no permite obtener la ubicación.'));
  let mejor = null, error = null, fin = false, id = null;
  const cerrar = () => { if (fin) return; fin = true; clearTimeout(reloj); navigator.geolocation.clearWatch(id); if (mejor) si(mejor); else no(error || new Error('No se recibió señal del GPS. Sal a un lugar abierto e inténtalo de nuevo.')); };
  const reloj = setTimeout(cerrar, 12000);
  id = navigator.geolocation.watchPosition((p) => { if (!mejor || p.coords.accuracy < mejor.accuracy) mejor = p.coords; if (mejor.accuracy <= 25) cerrar(); },
    (e) => { if (e.code === 1) { error = new Error('Permite el acceso a tu ubicación en el navegador y toca el botón de nuevo.'); cerrar(); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
});
