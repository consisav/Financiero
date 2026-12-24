// Ayuda · Preguntas frecuentes: ventana con las preguntas del manual escrito del módulo (web/manuales/<módulo>.json,
// lista «preguntas» de { tema, p, r }), con búsqueda y agrupadas por tema. Si el módulo no tiene preguntas, devuelve false.
(function () {
  const { esc } = window.UI;
  const quitarAcentos = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  async function abrir(m) {
    const ver = encodeURIComponent(document.querySelector('script[src*="preguntas_frecuentes.js"]')?.src.split('v=')[1] || '');
    const doc = await fetch(`manuales/${m.id}.json?v=${ver}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const dic = await window.MANUAL_IDIOMA.diccionario(m.id, ver), tx = (t) => window.MANUAL_IDIOMA.texto(t, dic);
    const ps = window.MANUAL_IDIOMA.contenido(doc?.preguntas || [], dic);
    if (!ps.length) return false;
    document.querySelector('.pf-fondo')?.remove();
    const fondo = document.createElement('div');
    fondo.className = 'pf-fondo';
    fondo.innerHTML = `<section class="pf-ventana" role="dialog" aria-modal="true" aria-label="Preguntas frecuentes" data-color="${esc(m.color || '')}">
      <header><span class="pf-ico"><i class="ti ti-message-question" aria-hidden="true"></i></span><div><small>${esc(tx(m.nombre))} · ${esc(tx('Ayuda'))}</small><h2>Preguntas frecuentes</h2></div>
        <button type="button" class="icono-boton" data-cerrar title="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
      <label class="tk-buscar pf-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" placeholder="${esc(tx('Busca una palabra: depreciación, baja, IVA…'))}" autofocus></label>
      <div class="pf-lista"></div></section>`;
    document.body.appendChild(fondo);
    const lista = fondo.querySelector('.pf-lista');
    // Botón a la pantalla de la respuesta: en operación si el rol puede modificar el módulo, si no en consulta.
    const opera = window.FIN.puedeEditarModulo?.(m.id);
    const ir = (x) => (x.pantalla && window.PANTALLAS?.[x.pantalla] ? `<div class="pf-ir"><button type="button" class="boton secundario-sm" data-pf-pantalla="${esc(x.pantalla)}"><i class="ti ${opera ? 'ti-pencil' : 'ti-eye'}" aria-hidden="true"></i> ${esc(tx(opera ? 'Ir a la pantalla para operar' : 'Ir a la pantalla en consulta'))}</button></div>` : '');
    const pintar = (t) => {
      const q = quitarAcentos(t).trim();
      const xs = ps.filter((x) => !q || quitarAcentos(`${x.tema} ${x.p} ${x.r}`).includes(q));
      const temas = [...new Set(xs.map((x) => x.tema || 'General'))];
      lista.innerHTML = temas.map((tm) => `<h3>${esc(tm)}</h3>${xs.filter((x) => (x.tema || 'General') === tm).map((x) => `<details ${q ? 'open' : ''}><summary>${esc(x.p)}</summary><p>${esc(x.r)}</p>${ir(x)}</details>`).join('')}`).join('')
        || `<p class="vacio">${esc(tx('Ninguna pregunta con esa palabra.'))}</p>`;
    };
    pintar('');
    const cerrar = () => { fondo.remove(); document.removeEventListener('keydown', tecla); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    fondo.addEventListener('click', (e) => {
      if (e.target === fondo || e.target.closest('[data-cerrar]')) return cerrar();
      const b = e.target.closest('[data-pf-pantalla]');
      if (b) { cerrar(); location.hash = `#/${m.id}/${b.dataset.pfPantalla}`; }
    });
    fondo.querySelector('input').addEventListener('input', (e) => pintar(e.target.value));
    return true;
  }
  window.PREGUNTAS = { abrir };
})();
