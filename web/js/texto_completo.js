// Ningún dato sale cortado (se aplica solo en todas las pantallas y ventanas; no hay que llamarlo).
//   Cuando un texto, una celda, un campo o una lista no cabe en su espacio:
//     1. se reduce un poco la letra;
//     2. si aún no cabe, el texto pasa a dos o más renglones, siempre que el bloque donde está tenga lugar;
//     3. si de verdad no hay espacio, queda lo más grande que quepa y el dato completo se lee al poner el cursor encima.
//   Para dejar un elemento como está: clase «sin-ajuste».
(function () {
  const D = document, AJENO = '.sin-ajuste, .sin-ajuste *, .leaflet-container *, svg, svg *, .portada *, [aria-hidden="true"], option, script, style';
  const CHICA = 0.84, RENGLON = 0.9, MINIMA = 9.5, CAMPO = 0.76;
  const hechos = new Map();   // elemento -> lo que se le puso, para poder quitarlo
  const lapiz = D.createElement('canvas').getContext('2d');
  let espera = 0;

  const tactil = () => matchMedia('(hover: none)').matches;
  const sobra = (e) => e.scrollWidth > e.clientWidth + 1;
  const letra = (e) => parseFloat(getComputedStyle(e).fontSize) || 13;
  function poner(e, estilos) {
    const h = hechos.get(e) || {}; hechos.set(e, h);
    for (const k in estilos) { if (!(k in h)) h[k] = [e.style.getPropertyValue(k), e.style.getPropertyPriority(k)]; e.style.setProperty(k, estilos[k], 'important'); }
  }
  function quitar(e) {
    const h = hechos.get(e); if (!h) return; hechos.delete(e);
    for (const k in h) { if (k === 'title') { if (e.title === h.title) e.removeAttribute('title'); } else if (h[k][0]) e.style.setProperty(k, h[k][0], h[k][1]); else e.style.removeProperty(k); }
  }
  const rotular = (e, t) => { if (e.title || e.closest('[title]')) return; e.title = t; const h = hechos.get(e) || {}; h.title = t; hechos.set(e, h); };

  // ---------- Campos y listas para elegir ----------
  function campos(raiz) {
    if (tactil()) return;   // en el teléfono una letra menor de 16 px hace que la página se acerque al tocar el campo
    const xs = [];
    raiz.querySelectorAll('select, input').forEach((e) => {
      if (hechos.has(e) || e.multiple || e.size > 20 && e.tagName === 'SELECT' || /^(checkbox|radio|date|datetime-local|time|month|file|color|range|hidden|button|submit|password)$/.test(e.type) || !e.clientWidth || e.matches(AJENO)) return;
      const lista = e.tagName === 'SELECT', t = lista ? e.selectedOptions[0]?.textContent.trim() : e.value || e.placeholder; if (!t) return;
      const g = getComputedStyle(e); lapiz.font = `${g.fontWeight} ${g.fontSize} ${g.fontFamily}`;
      const hay = e.clientWidth - parseFloat(g.paddingLeft) - parseFloat(g.paddingRight) - (lista && g.appearance !== 'none' ? 18 : 0), pide = lapiz.measureText(t).width + (parseFloat(g.letterSpacing) || 0) * t.length;
      if (hay > 12 && pide > hay) xs.push([e, t, Math.max(CAMPO, (hay / pide) * 0.985), parseFloat(g.fontSize), hay / pide]);
    });
    xs.forEach(([e, t, f, px, r]) => { poner(e, { 'font-size': `${Math.max(MINIMA, px * f).toFixed(2)}px` }); if (r < CAMPO || px * f < MINIMA) rotular(e, t); });
  }

  // ---------- Textos y celdas ----------
  // Bloques de alrededor que recortan: si el texto en renglones los desborda, no se puede.
  function cajas(e) {
    const r = []; let p = e.parentElement;
    for (let i = 0; p && i < 5 && !p.matches('#vista, .modal, table, .aj-scroll'); p = p.parentElement, i++) {
      if (p.matches('tr, tbody, thead, tfoot')) continue;
      const o = getComputedStyle(p); if (/auto|scroll/.test(o.overflowY)) break;
      r.push([p, p.scrollHeight - p.clientHeight]);
    }
    return r;
  }
  function textos(raiz) {
    // Primero se mide todo y después se cambia, para no recalcular la página en cada texto.
    let xs = [];
    raiz.querySelectorAll('*').forEach((e) => {
      if (e.clientWidth < 12 || !sobra(e) || hechos.has(e) || /^(INPUT|SELECT|TEXTAREA|TABLE|TR|TBODY|IFRAME|CANVAS|IMG)$/.test(e.tagName)) return;
      const g = getComputedStyle(e); if (!/hidden|clip/.test(g.overflowX)) return;
      const propio = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
      if (g.textOverflow !== 'ellipsis' && !(propio && /nowrap|pre$/.test(g.whiteSpace)) || !e.textContent.trim() || e.matches(AJENO) || e.querySelector('input, select, textarea, table')) return;
      const n = e.scrollWidth / e.clientWidth, px = parseFloat(g.fontSize), celda = /^(TD|TH)$/.test(e.tagName) || !!e.closest('td, th');
      const falta = celda ? 0.9 : CHICA;
      xs.push({ e, px, n, celda, cabe: n * falta < 0.995 && px * falta >= MINIMA, f: Math.max(falta, 0.985 / n), ancho: e.offsetWidth, texto: e.textContent.replace(/\s+/g, ' ').trim(), td: /^(TD|TH)$/.test(e.tagName) });
    });
    if (!xs.length) return;
    xs.filter((x) => x.cabe).forEach((x) => poner(x.e, { 'font-size': `${(x.px * x.f).toFixed(2)}px` }));
    // Lo que sigue sin caber (o tiene partes con su propio tamaño de letra) pasa a renglones.
    xs = xs.filter((x) => !x.cabe || sobra(x.e)); if (!xs.length) return;
    xs.forEach((x) => { x.cajas = x.celda ? [] : cajas(x.e); });
    const renglones = (x, px) => poner(x.e, { 'font-size': `${Math.max(MINIMA, px).toFixed(2)}px`, 'white-space': 'normal', 'overflow-wrap': 'anywhere', 'line-height': '1.12', 'text-overflow': 'clip', ...(x.td ? { width: `${x.ancho}px` } : { height: 'auto' }) });
    xs.forEach((x) => renglones(x, x.px * RENGLON));
    const apretado = (x) => x.cajas.some(([p, antes]) => p.scrollHeight - p.clientHeight > Math.max(antes, 0) + 1);
    let mal = xs.filter(apretado); mal.forEach((x) => renglones(x, Math.max(MINIMA, x.px * 0.78)));
    mal = mal.filter(apretado);
    mal.forEach((x) => { quitar(x.e); poner(x.e, { 'font-size': `${Math.max(MINIMA, x.px * Math.max(0.78, 0.985 / x.n)).toFixed(2)}px` }); });
    xs.forEach((x) => { if (sobra(x.e)) rotular(x.e, x.texto); });
  }

  const raices = () => [D.getElementById('vista'), ...D.querySelectorAll('.modal')].filter(Boolean);
  function revisar() {
    espera = 0;
    for (const e of hechos.keys()) if (!e.isConnected) hechos.delete(e);
    raices().forEach((r) => { campos(r); textos(r); });
  }
  const pedir = () => { if (!espera) espera = setTimeout(revisar, 90); };
  // Lo que se vuelve a escribir se mide de nuevo desde su tamaño original.
  const soltar = (e) => { for (let p = e?.nodeType === 1 ? e : e?.parentElement, i = 0; p && i < 4; p = p.parentElement, i++) quitar(p); };
  const todo = () => { [...hechos.keys()].forEach(quitar); pedir(); };
  function empezar() {
    new MutationObserver((ms) => { ms.forEach((m) => { if (hechos.size) soltar(m.target); }); pedir(); }).observe(D.body, { childList: true, characterData: true, subtree: true });
    ['input', 'change'].forEach((t) => D.addEventListener(t, (e) => { if (e.target.matches?.('input, select')) { quitar(e.target); pedir(); } }, true));
    ['click', 'toggle', 'keyup'].forEach((t) => D.addEventListener(t, pedir, true));
    let r = 0; addEventListener('resize', () => { clearTimeout(r); r = setTimeout(todo, 120); });
    D.fonts?.ready.then(todo); pedir();
  }
  if (D.body) empezar(); else D.addEventListener('DOMContentLoaded', empezar);
  window.TEXTO_COMPLETO = { revisar, todo };
})();
