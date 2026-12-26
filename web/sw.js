// Notificaciones de la oficina al piloto (script 646). Solo recibe avisos: no guarda páginas ni datos del sistema para usarlos sin conexión.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const paginas = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => c.url.startsWith(self.registration.scope));
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch (_) { /* aviso sin texto */ }
  const eme = m.prioridad === 'EMERGENCIA';
  e.waitUntil(Promise.all([
    self.registration.showNotification(`${eme ? 'EMERGENCIA' : 'Mensaje'} de ${m.de || 'la oficina'}`, { body: m.texto || 'Toca para leerlo.', tag: `mensaje-${m.id || ''}`, renotify: true, requireInteraction: eme, timestamp: m.en ? Date.parse(m.en) : Date.now(),
      vibrate: eme ? [600, 200, 600, 200, 600, 200, 1000] : [300, 150, 300], icon: 'img/icono-192.png', lang: 'es', data: { id: m.id } }),
    paginas().then((ps) => ps.forEach((c) => c.postMessage({ tipo: 'mensaje-piloto' }))),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const r = await (await caches.open('avisos-piloto')).match('destino'), destino = r ? await r.text() : `${self.registration.scope}index.html`;
    const ps = await paginas(), c = ps.find((x) => x.url.split('#')[0] === destino.split('#')[0]) || ps[0];
    if (c) { try { await c.focus(); return c.postMessage({ tipo: 'mensaje-piloto' }); } catch (_) { /* la página se cerró */ } }
    return self.clients.openWindow(destino);
  })());
});
