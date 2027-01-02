// Lector de código de barras (USB o inalámbrico en modo teclado): el lector «escribe» el código y manda Enter.
// Funciones comunes para la toma física, las facturas de compra y las facturas de venta.
(function () {
  let audio = null;
  // Pitido corto al leer bien; dos tonos graves cuando el código no existe o hay que revisar algo.
  function pitar(ok = true) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume();
      if (ok === null) return; // solo prepara el sonido: el iPhone lo exige dentro del toque
      const tono = (frec, ini, dur) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'square'; o.frequency.value = frec; g.gain.value = 0.06;
        o.connect(g); g.connect(audio.destination);
        o.start(audio.currentTime + ini); o.stop(audio.currentTime + ini + dur);
      };
      if (ok) tono(1400, 0, 0.08); else { tono(320, 0, 0.16); tono(260, 0.2, 0.22); }
    } catch { /* sin audio: solo el mensaje */ }
  }
  const limpio = (t) => String(t ?? '').replace(/[\r\n\t]/g, '').trim().toUpperCase();
  // Busca el producto por código de barras, código de producto o código interno (en ese orden).
  function buscar(productos, texto) {
    const t = limpio(texto); if (!t) return null;
    const lista = productos instanceof Map ? [...productos.values()] : productos;
    return lista.find((p) => limpio(p.codigo_barras) === t)
      || lista.find((p) => limpio(p.codigo_producto) === t)
      || lista.find((p) => String(p.codigo ?? '') === t)
      || null;
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Barra de escaneo: campo grande con el ícono, opciones a la derecha y una línea de mensaje debajo.
  function barra({ placeholder = 'Escanee un producto', extra = '' } = {}) {
    return `<div class="lb-lector"><div class="lb-barra"><i class="ti ti-barcode" aria-hidden="true"></i>
      <input data-escanear placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="Código de barras">${extra}</div>
      <p class="lb-msg" data-escanear-msg aria-live="polite"></p></div>`;
  }
  // Mensaje bajo la barra; tipo: ok, error o aviso. El html opcional permite un botón (p. ej. «Crear producto»).
  function mensaje(raiz, texto, tipo = 'ok', html = '') {
    const m = raiz.querySelector('[data-escanear-msg]'); if (!m) return;
    const ic = { ok: 'ti-check', error: 'ti-alert-circle', aviso: 'ti-alert-triangle' }[tipo] || 'ti-info-circle';
    m.className = `lb-msg lb-${tipo}`;
    m.innerHTML = `<i class="ti ${ic}" aria-hidden="true"></i> ${esc(texto)}${html}`;
  }
  // Vuelve a poner el cursor en la barra (después de repintar la pantalla), para seguir escaneando.
  function enfocar(raiz) { const i = raiz.querySelector('[data-escanear]'); if (i) { i.value = ''; i.focus(); } }
  // Cola: si se escanea rápido, cada lectura espera a que termine la anterior (no se pisan los conteos).
  function cola() { let p = Promise.resolve(); return (fn) => (p = p.then(fn).catch((e) => console.error(e))); }
  window.LECTOR = { pitar, buscar, barra, mensaje, enfocar, cola, limpio };
})();
