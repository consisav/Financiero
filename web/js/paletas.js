// Paletas «Registros» y «Gráficas»: cuando un reporte trae su tabla y sus gráficas (.pr-graficas), se muestran en
// pestañas separadas en la misma pantalla. Vale para todos los módulos sin que cada reporte tenga que dibujarlas.
(function () {
  const PALETAS = [['REGISTROS', 'Registros', 'ti-list-details'], ['GRAFICAS', 'Gráficas', 'ti-chart-bar']];
  const elegidas = new Map(), secciones = document.getElementsByClassName('pr-graficas');
  const clave = () => location.hash || location.search;
  const actual = () => elegidas.get(clave()) || (/grafica-de/.test(clave()) ? 'GRAFICAS' : 'REGISTROS'); // «Gráfica de ventas/compras» abre en su gráfica
  const barra = () => `<div class="rp-pestanas pal-barra" role="tablist">${PALETAS.map(([k, t, i]) => `<button type="button" role="tab" data-pal-ver="${k}"><i class="ti ${i}" aria-hidden="true"></i> ${t}</button>`).join('')}</div>`;
  // La tabla puede envolver a la sección de gráficas o ser su hermana.
  function anfitrion(s) {
    const p = s.parentElement; if (!p || s.closest('.pn-graf')) return null;
    if (p.matches('.pr-tabla, .cx-tabla')) return { caja: p, antes: p };
    const t = [...p.children].find((x) => x !== s && x.matches('.pr-tabla, .cx-tabla'));
    return t ? { caja: p, antes: t } : null;
  }
  // En el teléfono puede haber otro botón («Ver como tarjetas») entre la barra y la tabla.
  const tablaDe = (b) => { let t = b.nextElementSibling; while (t && !t.matches('.pr-tabla, .cx-tabla')) t = t.nextElementSibling; return t; };
  // Alto máximo de cada gráfica para que todas se vean sin desplazarse.
  function medir(caja) {
    const s = caja.querySelector(':scope > .pr-graficas'); if (!s || caja.dataset.pal !== 'GRAFICAS') return;
    const n = s.querySelectorAll('svg').length, c = n < 2 ? 1 : n < 5 ? 2 : 3, f = Math.ceil(n / c);
    s.style.setProperty('--n', c); s.style.setProperty('--alto', `${Math.max(230, Math.floor((window.innerHeight - s.getBoundingClientRect().top - window.scrollY - 98) / f) - 10)}px`);
  }
  addEventListener('resize', () => document.querySelectorAll('[data-pal]').forEach(medir));
  document.addEventListener('graficas:tipo', () => document.querySelectorAll('[data-pal]').forEach(medir));
  const marcar = (caja, b) => { const k = actual(); caja.dataset.pal = k; b.querySelectorAll('button').forEach((x) => { const si = x.dataset.palVer === k; x.classList.toggle('activa', si); x.setAttribute('aria-selected', si); }); medir(caja); };
  function acomodar() {
    [...secciones].forEach((s) => {
      if (s.dataset.palLista) return; const a = anfitrion(s); if (!a) return;
      if (!s.querySelector('svg')) return;
      s.dataset.palLista = '1';
      let b = a.antes.parentElement.querySelector(':scope > .pal-barra');
      if (!b) { a.antes.insertAdjacentHTML('beforebegin', barra()); b = a.antes.previousElementSibling; }
      marcar(a.caja, b);
    });
    // Si el reporte se volvió a pintar sin gráficas, la barra sobra.
    document.querySelectorAll('.pal-barra').forEach((b) => { const t = tablaDe(b); if (!t?.querySelector('.pr-graficas') && !t?.parentElement.querySelector(':scope > .pr-graficas')) { delete t?.dataset.pal; delete b.parentElement.dataset.pal; b.remove(); } });
  }
  // Consultas (lista arriba y ficha abajo): «Registros» y «Detalle» en paletas, cada una con todo el alto. Al tocar un registro se abre su detalle.
  const CON = '.bk-consultar, .bk-generacion, .pp-espacio, .tg-espacio, .tq-espacio', espacios = document.getElementsByClassName('ta-espacio');
  const DOS = (e) => [['LISTA', 'Registros', 'ti-list-details'], e.matches('.bk-generacion') ? ['DETALLE', 'Generación', 'ti-file-dollar'] : ['DETALLE', 'Detalle', 'ti-file-description']];
  // En el teléfono, lo que estaba oculto se acomoda al mostrarse.
  let espera = null;
  const acomodarMovil = () => { clearTimeout(espera); espera = setTimeout(() => { window.MOVIL?.ajustar(); window.MOVIL_APP?.ajustar(); }, 60); };
  function ver(esp, k) {
    esp.dataset.con = k; esp.querySelectorAll(':scope > .ta-cuerpo > .con-barra button').forEach((x) => { const si = x.dataset.conVer === k; x.classList.toggle('activa', si); x.setAttribute('aria-selected', si); }); acomodarMovil();
  }
  function acomodarConsultas() {
    [...espacios].filter((x) => x.matches(CON)).forEach((esp) => {
      const c = esp.querySelector(':scope > .ta-cuerpo'); if (!c || c.querySelector(':scope > .con-barra') || !c.querySelector(':scope > :is(.ta-maestro, .bk-maestro)') || !c.querySelector(':scope > :is(.ta-detalle, .bk-detalle)')) return;
      c.insertAdjacentHTML('afterbegin', `<div class="con-barra"><div class="rp-pestanas" role="tablist">${DOS(esp).map(([k, t, i]) => `<button type="button" role="tab" data-con-ver="${k}"><i class="ti ${i}" aria-hidden="true"></i> ${t}</button>`).join('')}</div></div>`);
      ver(esp, esp.dataset.con || (location.hash.split('/')[3] ? 'DETALLE' : 'LISTA')); // con un registro en la dirección, abre su detalle
    });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-con-ver]'); if (b) return ver(b.closest('[data-con]'), b.dataset.conVer);
    const nuevo = e.target.closest?.('[data-con] button'); if (nuevo && !nuevo.closest('.ta-detalle, .bk-detalle') && /^(Nuev|New |Neu)/.test(nuevo.textContent.trim())) return ver(nuevo.closest('[data-con]'), 'DETALLE');
    const tr = e.target.closest?.('[data-con] > .ta-cuerpo > :is(.ta-maestro, .bk-maestro) tbody tr'); if (!tr || !tr.attributes.length || e.target.closest('button, a, input, select, label')) return;
    ver(tr.closest('[data-con]'), 'DETALLE');
  }, true);
  // Formularios largos: <form data-secciones> con [data-sec="Nombre"] donde empieza cada paleta y [data-sec=""] donde termina la última.
  const formularios = document.getElementsByClassName('pal-form'), seccion = new Map();
  function verSeccion(f, i) {
    let n = -1; [...f.children].forEach((x) => { if (x.dataset.sec) n++; else if (x.dataset.sec === '') n = -1; if (x.classList.contains('sec-barra')) return; x.classList.toggle('pal-oculta', n >= 0 && n !== i); });
    f.querySelectorAll(':scope > .sec-barra button').forEach((b, k) => { b.classList.toggle('activa', k === i); b.setAttribute('aria-selected', k === i); });
  }
  function acomodarFormularios() {
    [...formularios].forEach((f) => {
      if (f.querySelector(':scope > .sec-barra')) return; const s = [...f.children].filter((x) => x.dataset.sec); if (s.length < 2) return;
      s[0].insertAdjacentHTML('beforebegin', `<div class="rp-pestanas sec-barra" role="tablist">${s.map((x, i) => `<button type="button" role="tab" data-sec-ver="${i}"><i class="ti ${x.dataset.icono || 'ti-list-details'}" aria-hidden="true"></i> ${x.dataset.sec}</button>`).join('')}</div>`);
      verSeccion(f, Math.min(seccion.get(clave()) || 0, s.length - 1));
    });
  }
  document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-sec-ver]'); if (!b) return; seccion.set(clave(), Number(b.dataset.secVer)); verSeccion(b.closest('.pal-form'), Number(b.dataset.secVer)); acomodarMovil(); });
  document.addEventListener('keydown', (e) => { const tr = e.key === 'Enter' && e.target.closest?.('[data-con="LISTA"] tbody tr'); if (tr === e.target) ver(tr.closest('[data-con]'), 'DETALLE'); }, true);
  new MutationObserver(() => { if (formularios.length) acomodarFormularios(); if (espacios.length) acomodarConsultas(); if (secciones.length || document.querySelector('.pal-barra')) acomodar(); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('click', (e) => {
    const x = e.target.closest?.('[data-pal-ver]'); if (!x) return;
    elegidas.set(clave(), x.dataset.palVer);
    const b = x.closest('.pal-barra'), t = tablaDe(b), caja = t.dataset.pal ? t : b.parentElement;
    marcar(caja, b); t.scrollTop = 0; acomodarMovil();
  });
})();
