// Ningún bloque se queda cortado (se carga en <head>, después de resolucion.js).
//   Las pantallas miden sus paneles para que todo quepa. Si en un equipo no alcanza el alto (monitor bajo, barra de marcadores, otro interlineado
//   de letra, etc.), el bloque que quedaría cortado recibe su propio desplazamiento, y lo pierde en cuanto vuelve a caber.
//   En computadora la página tampoco se desplaza: si una pantalla es más alta que la ventana, se desplaza solo el área de la pantalla.
(function () {
  const D = document, R = D.documentElement;
  const BLOQUES = 'section, article, aside, main, form, fieldset, div';
  const AJENO = '.leaflet-container, .leaflet-container *, svg *, [aria-hidden="true"], [aria-hidden="true"] *, .sin-ajuste, .sin-ajuste *';
  let espera = 0, repaso = 0;

  const soltar = (e) => { e.classList.remove('aj-scroll'); e.style.removeProperty('overflow-y'); };
  function bloques(raiz) {
    // Primero se mide todo y después se cambia, para no recalcular la página en cada bloque.
    const poner = [], quitar = [];
    raiz.querySelectorAll(BLOQUES).forEach((e) => {
      const alto = e.clientHeight, dentro = e.scrollHeight, tiene = e.classList.contains('aj-scroll');
      if (tiene) { if (dentro <= alto) quitar.push(e); return; }
      if (alto < 90 || dentro <= alto + 4 || e.matches(AJENO)) return;
      if (/hidden|clip/.test(getComputedStyle(e).overflowY)) poner.push(e);
    });
    quitar.forEach(soltar);
    poner.forEach((e) => { e.classList.add('aj-scroll'); e.style.setProperty('overflow-y', 'auto', 'important'); });
  }

  const libre = (v) => { v.scrollTop = 0; v.classList.remove('aj-vista'); v.style.paddingBottom = ''; };
  function pantalla(vista) {
    const compu = innerWidth >= 1100 && !matchMedia('(hover: none)').matches;
    if (vista.classList.contains('aj-vista')) {
      if (!compu || (vista.scrollHeight <= vista.clientHeight && vista.scrollWidth <= vista.clientWidth)) vista.classList.remove('aj-vista');
      return;
    }
    const ancha = R.scrollWidth > R.clientWidth + 1;
    if (!compu || (R.scrollHeight <= innerHeight + 1 && !ancha)) return;
    const arriba = vista.getBoundingClientRect().top + scrollY, alto = innerHeight - arriba;
    if (alto < 300 || !ancha && Math.max(vista.offsetHeight, vista.scrollHeight) <= alto) return;   // lo que sobra no es de la pantalla
    // Si solo sobran unos píxeles, salen del margen de abajo.
    const g = getComputedStyle(vista), pie = parseFloat(g.paddingBottom) || 0, sobra = R.scrollHeight - innerHeight;
    if (sobra <= pie - 6 && !ancha) { vista.style.paddingBottom = `${Math.floor(pie - sobra)}px`; if (R.scrollHeight <= innerHeight + 1) return; vista.style.paddingBottom = ''; }
    const y = scrollY;
    vista.style.setProperty('--aj-pad', g.paddingTop);
    vista.style.setProperty('--aj-alto', `${Math.floor(alto)}px`); vista.classList.add('aj-vista');
    scrollTo(0, 0); vista.scrollTop = y;
  }

  function revisar() {
    const vista = D.getElementById('vista'); if (!vista) return;
    bloques(vista); D.querySelectorAll('.modal').forEach(bloques);
    pantalla(vista);
  }
  function pedir() {
    if (!espera) espera = setTimeout(() => { espera = 0; revisar(); }, 100);
    clearTimeout(repaso); repaso = setTimeout(revisar, 450);   // cuando ya terminaron las transiciones
  }
  function empezar() {
    new MutationObserver(pedir).observe(D.body, { childList: true, subtree: true });
    ['click', 'change', 'keyup', 'toggle'].forEach((t) => D.addEventListener(t, pedir, true));
    // Al cambiar de tamaño las pantallas vuelven a medirse: se parte de cero.
    window.addEventListener('resize', () => {
      const v = D.getElementById('vista'); if (v) libre(v);
      D.querySelectorAll('.aj-scroll').forEach(soltar); pedir();
    }, true);
    window.addEventListener('hashchange', () => { const v = D.getElementById('vista'); if (v) libre(v); });
    D.fonts?.ready.then(pedir); pedir();
  }
  if (D.body) empezar(); else D.addEventListener('DOMContentLoaded', empezar);
})();
