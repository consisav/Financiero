// Ajuste automático a la resolución del monitor (se carga en <head>, después de los estilos).
//   La aplicación está diseñada para una ventana de 1900×940 (monitor 1920×1080). En monitores más pequeños se reduce para que quepa lo
//   mismo y en los más grandes (2K, 4K, ultra anchos) se amplía para aprovechar el espacio. El zoom del navegador (Ctrl + y Ctrl −) se respeta.
//   Teléfonos, tabletas (también acostadas) y ventanas de menos de 900 px no se tocan: usan su propio diseño (movil.js).
//   Todo el código sigue trabajando en «píxeles de diseño»: aquí se convierten las medidas de la ventana, de los elementos y del ratón, y las
//   reglas @media. En los CSS las alturas de ventana se escriben calc(100vh / var(--z, 1)).
(function () {
  const ANCHO = 1900, ALTO = 940, MIN = 0.8, MAX = 2, DESDE = 901, MINIMO = 1512;
  const R = document.documentElement, W = window, D = Object.getOwnPropertyDescriptor;
  // Solo navegadores con el zoom CSS estándar (Chrome y Edge 128+, Firefox 126+); en los demás todo queda como antes.
  if (!('currentCSSZoom' in Element.prototype)) return;
  const ancho0 = D(W, 'innerWidth')?.get, alto0 = D(W, 'innerHeight')?.get;
  if (!ancho0 || !alto0) return;
  let z = 1;
  const PASOS = [0.5, 0.67, 0.75, 0.8, 0.9, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const zoomNavegador = (w) => { const r = W.outerWidth / w; return PASOS.find((p) => Math.abs(r / p - 1) < 0.025) || 1; };
  function escala() {
    const w0 = ancho0.call(W), n = zoomNavegador(w0), w = w0 * n, h = alto0.call(W) * n;
    if (w0 < DESDE || w < DESDE || W.matchMedia('(hover: none)').matches) return 1;
    // En ventanas angostas (o con el zoom del navegador aumentado) se reduce un poco más para que las columnas no se encimen.
    const cabe = Math.max(0.66, w0 / MINIMO);
    const e = Math.floor(Math.min(cabe, Math.max(MIN, Math.min(MAX, w / ANCHO, h / ALTO))) * 100) / 100;
    return e > 0.97 && e < 1.05 ? 1 : e;
  }

  // ---------- Reglas @media: el límite se compara con el ancho y el alto de diseño ----------
  const REGLAS = [];
  function juntar(lista) { for (const r of lista) { if (r.media && /(width|height)\s*:/.test(r.media.mediaText)) REGLAS.push([r, r.media.mediaText]); if (r.cssRules) juntar(r.cssRules); } }
  for (const s of document.styleSheets) { try { juntar(s.cssRules); } catch (e) { /* hoja de otro sitio */ } }
  const px = (t) => t.replace(/((?:width|height)\s*:\s*)([\d.]+)px/g, (_, a, n) => `${a}${+(n * z).toFixed(3)}px`);

  function aplicar() {
    const n = escala(); if (n === z) return;
    z = n; R.style.setProperty('--z', z);
    REGLAS.forEach(([r, t]) => { r.media.mediaText = z === 1 ? t : px(t); });
  }

  // ---------- Medidas en píxeles de diseño ----------
  const dividir = (obj, prop, entero) => {
    let p = obj, d; while (p && !(d = D(p, prop))) p = Object.getPrototypeOf(p);
    if (!d?.get) return;
    Object.defineProperty(obj, prop, { ...d, configurable: true, get() { const v = d.get.call(this); return z === 1 ? v : entero ? entero(v) : v / z; } });
  };
  // Lo que hay disponible se redondea hacia abajo y lo que ocupa la página hacia arriba, para no dejar un desplazamiento de 1 píxel.
  const abajo = (v) => Math.floor(v / z + 0.01), arriba = (v) => Math.ceil(v / z - 0.01);
  ['innerWidth', 'innerHeight'].forEach((p) => dividir(W, p, abajo));
  ['scrollY', 'scrollX', 'pageYOffset', 'pageXOffset'].forEach((p) => dividir(W, p));
  ['clientWidth', 'clientHeight'].forEach((p) => dividir(R, p, abajo));
  dividir(R, 'scrollWidth', (v) => (v <= ancho0.call(W) ? abajo : arriba)(v));
  dividir(R, 'scrollHeight', (v) => (v <= alto0.call(W) ? abajo : arriba)(v));
  ['clientX', 'clientY', 'pageX', 'pageY', 'x', 'y'].forEach((p) => dividir(MouseEvent.prototype, p));
  if (W.Touch) ['clientX', 'clientY', 'pageX', 'pageY'].forEach((p) => dividir(Touch.prototype, p));
  [Element, Range].forEach((C) => { const f = C.prototype.getBoundingClientRect; C.prototype.getBoundingClientRect = function () { const r = f.call(this); return z === 1 ? r : new DOMRect(r.x / z, r.y / z, r.width / z, r.height / z); }; });

  aplicar();
  W.addEventListener('resize', aplicar);   // primero que las pantallas: ellas vuelven a medir con la escala nueva
  W.RESOLUCION = { escala: () => z };
})();
