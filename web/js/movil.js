// Vista móvil (teléfonos, también acostados, y tabletas verticales: hasta 900 px de ancho): ajusta las pantallas que no caben en un teléfono, sin tocar su código.
// Cada vez que cambia la pantalla (o el tamaño de la ventana) revisa los bloques de #vista y #modales; a los que se
// salen del ancho les pone una clase de css/movil.css:
//   rejilla de varias columnas (o de una, si su contenido la ensancha), o con columnas muy angostas para sus tablas → dos columnas si son campos de un formulario, o una sola; si aún no cabe, una sola;
//   fila flexible que no se envuelve → se envuelve; si deja un bloque de campos muy angosto → se apila;
//   caja que recorta lo que no cabe (overflow hidden) → se desliza de lado;
//   caja que esconde su contenido hacia abajo (alto fijo de escritorio) → crece a la altura de su contenido;
//   tabla más ancha que su caja → la caja se desliza de lado;
//   texto en una sola línea que no cabe → pasa a varias líneas;
//   elemento con ancho fijo mayor que la pantalla → se ajusta al ancho.
// En pantallas anchas quita esas clases: el escritorio queda igual.
(function () {
  const MQ = window.matchMedia('(max-width: 900px), (max-width: 1000px) and (max-height: 500px), (max-width: 1366px) and (hover: none)');
  const CLASES = ['mv-dos', 'mv-una', 'mv-envolver', 'mv-desliza', 'mv-ajustar', 'mv-texto', 'mv-alto', 'mv-lista', 'mv-columna'];
  const SALTAR = new Set(['TABLE', 'SVG', 'svg', 'SELECT', 'OPTION', 'SCRIPT', 'STYLE', 'CANVAS', 'IFRAME', 'TEMPLATE']);
  let espera = null, ajustando = false;

  const raices = () => [document.getElementById('vista'), ...document.querySelectorAll('.modal-velo, .menu-modulo')].filter(Boolean);
  // Todos los elementos visibles de una raíz, de afuera hacia adentro, sin entrar a tablas, gráficas ni cajas que deslizan una tabla.
  function elementos(raiz) {
    const lista = [];
    const andar = (e) => {
      for (const h of e.children) {
        if (SALTAR.has(h.tagName)) continue;
        lista.push(h);
        const ov = getComputedStyle(h).overflowX;
        // No entra a las cajas que deslizan una tabla (la tabla conserva sus columnas); sí a las demás cajas con desplazamiento.
        if ((ov === 'auto' || ov === 'scroll') && h.querySelector(':scope > table')) continue;
        andar(h);
      }
    };
    andar(raiz);
    return lista;
  }
  const columnas = (cs) => cs.gridTemplateColumns.split(' ').filter((x) => x && x !== 'none').length;
  // ¿Son campos de formulario (etiqueta + campo)? Entonces caben dos por fila.
  const sonCampos = (e) => {
    const h = [...e.children].filter((x) => getComputedStyle(x).display !== 'none');
    return h.length > 1 && h.filter((x) => x.matches('label, .campo, .campo-linea') || x.querySelector(':scope > input, :scope > select')).length >= h.length * 0.6;
  };

  // Antes de pasar una rejilla a una o dos columnas: conserva el orden en que se veían los bloques (de arriba abajo y de
  // izquierda a derecha), aunque en el código estén en otro orden y la rejilla los acomode por fila y columna.
  function conservarOrden(e) {
    const hijos = [...e.children].map((h) => ({ h, r: h.getBoundingClientRect() })).filter((x) => x.r.width || x.r.height);
    hijos.sort((a, b) => (Math.abs(a.r.top - b.r.top) > 4 ? a.r.top - b.r.top : a.r.left - b.r.left));
    hijos.forEach((x, i) => { if (!x.h.style.order) { x.h.style.order = String(i); x.h.dataset.mvOrden = '1'; } });
  }

  function ajustar() {
    if (ajustando) return;
    ajustando = true;
    try {
      if (!MQ.matches) {
        document.querySelectorAll(CLASES.map((c) => '.' + c).join(',')).forEach((e) => e.classList.remove(...CLASES));
        document.querySelectorAll('[data-mv-orden]').forEach((e) => { e.style.order = ''; delete e.dataset.mvOrden; });
        return;
      }
      const W = document.documentElement.clientWidth;
      for (const raiz of raices()) {
        // Varias vueltas: al reacomodar un bloque, el de adentro puede quedar más angosto.
        for (let vuelta = 0; vuelta < 4; vuelta++) {
          let cambio = false;
          for (const e of elementos(raiz)) {
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || cs.position === 'fixed' || cs.position === 'absolute') continue;
            const r = e.getBoundingClientRect();
            if (!r.width) continue;
            const ov = cs.overflowX;
            // Se sale si él o uno de sus hijos pasa el borde derecho o el izquierdo (filas alineadas a la derecha que no caben
            // se salen por la izquierda), o si su contenido es más ancho que él.
            const fuera = (b) => b.width && (b.left < -1 || b.right > W + 1);
            const recorta = ov === 'hidden' || ov === 'clip';
            const ancho = e.scrollWidth > e.clientWidth + 2 || [...e.children].some((h) => fuera(h.getBoundingClientRect()));
            const sale = fuera(r) || ((ov === 'visible' || recorta) && ancho);
            // Rejilla que cabe pero deja columnas muy angostas para tablas o paneles (p. ej. dos tarjetas de detalle lado a lado).
            const pistas = cs.display.includes('grid') ? cs.gridTemplateColumns.split(' ').map(parseFloat).filter((x) => x >= 0) : [];
            const angosta = pistas.length > 1 && Math.min(...pistas) < 150 && [...e.children].some((h) => h.matches('table, section, article') || h.querySelector('table, h2, h3, textarea'));
            // Fila flexible que deja un bloque de campos muy angosto (p. ej. campos junto a un cuadro de totales): se apila.
            const angostaFlex = cs.display.includes('flex') && cs.flexDirection.startsWith('row') && !e.classList.contains('mv-columna') && e.children.length > 1 &&
              [...e.children].some((h) => { const b = h.getBoundingClientRect(); return b.width > 0 && b.width < 110 && h.querySelector('input:not([type=checkbox]):not([type=radio]), select, textarea, table'); });
            if (angostaFlex) { e.classList.add('mv-columna'); cambio = true; continue; }
            if (!sale && !angosta) continue;
            if (cs.display.includes('grid') && (columnas(cs) > 1 || !e.classList.contains('mv-una'))) {
              if (!e.classList.contains('mv-dos') && !e.classList.contains('mv-una')) conservarOrden(e);
              if (!e.classList.contains('mv-dos') && !e.classList.contains('mv-una') && columnas(cs) > 2 && sonCampos(e)) e.classList.add('mv-dos');
              else if (!e.classList.contains('mv-una')) e.classList.add('mv-una');
              else continue;
              cambio = true;
            } else if (cs.display.includes('flex') && cs.flexWrap === 'nowrap' && cs.flexDirection.startsWith('row') && !e.classList.contains('mv-envolver')) {
              e.classList.add('mv-envolver'); cambio = true;
            } else if (recorta && ancho && cs.textOverflow !== 'ellipsis' && !e.classList.contains('mv-desliza')) {
              // Caja que recorta su contenido (overflow hidden): en vez de cortarlo, se desliza de lado.
              e.classList.add('mv-desliza'); cambio = true;
            } else if (recorta) {
              continue;
            } else if (cs.whiteSpace === 'nowrap' && !cs.display.startsWith('table') && !e.classList.contains('mv-texto')) {
              e.classList.add('mv-texto'); cambio = true;
            } else if (r.width > W - 8 && !e.classList.contains('mv-ajustar') && (parseFloat(cs.minWidth) > W || /px$/.test(cs.width))) {
              e.classList.add('mv-ajustar'); cambio = true;
            }
          }
          if (!cambio) break;
        }
        // Alto: en el escritorio muchos formularios llenan la ventana (flex: 1 y overflow hidden). Apilados en el teléfono
        // quedan aplastados y esconden su contenido: si una caja recorta su contenido hacia abajo, o deja un espacio de
        // desplazamiento muy bajo, crece a la altura de su contenido y la página se desplaza.
        for (let vuelta = 0; vuelta < 6; vuelta++) {
          let cambio = false;
          for (const e of elementos(raiz)) {
            if (e.classList.contains('mv-alto') || e.classList.contains('mv-lista') || e.closest('.modal')) continue;
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || cs.position === 'fixed' || cs.position === 'absolute') continue;
            const oy = cs.overflowY, falta = e.scrollHeight - e.clientHeight;
            if ((oy === 'hidden' || oy === 'clip') && falta > 16) { e.classList.add('mv-alto'); cambio = true; }
            else if ((oy === 'auto' || oy === 'scroll') && e.clientHeight < 140 && falta > 40) {
              // Una lista larga (tabla o muchos renglones) conserva su desplazamiento con un alto cómodo; lo demás crece.
              e.classList.add(e.querySelector('table, ul, ol') || e.children.length > 20 ? 'mv-lista' : 'mv-alto'); cambio = true;
            }
          }
          if (!cambio) break;
        }
        // Tablas más anchas que su caja: la caja se desliza (la tabla conserva sus columnas).
        raiz.querySelectorAll('table').forEach((t) => {
          const p = t.parentElement;
          // Si la caja la recorta (overflow hidden) o la deja salir (visible), pasa a deslizarse.
          if (p && !p.closest('table') && Math.max(t.offsetWidth, p.scrollWidth) > p.clientWidth + 2 && ['visible', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX)) p.classList.add('mv-desliza');
        });
      }
    } finally {
      ajustando = false;
    }
  }

  const programar = () => { clearTimeout(espera); espera = setTimeout(ajustar, 150); };
  new MutationObserver((cambios) => { if (!ajustando && cambios.some((c) => c.addedNodes.length || c.removedNodes.length)) programar(); })
    .observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', programar);
  window.addEventListener('hashchange', programar);
  MQ.addEventListener('change', programar);
  document.addEventListener('DOMContentLoaded', programar);
  window.MOVIL = { ajustar };
})();
