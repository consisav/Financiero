// Aplicación móvil (teléfonos, también acostados, y tabletas verticales: hasta 900 px de ancho): estructura de app sobre las mismas pantallas, sin tocar su código.
//   1. Encabezado con regresar, nombre de la pantalla, empresa y logo.
//   2. Barra inferior: Inicio, Módulos, Opciones, Buscar y Cuenta. Cada una abre una hoja desde abajo.
//   3. Portada del módulo con sus grupos como botones grandes.
//   4. En cada pantalla: filtros plegables, acciones como botones con ícono, listas como tarjetas,
//      reportes con la primera columna fija, valores completos (sin «…») y gráficas legibles.
// Complementa a js/movil.js, que acomoda los bloques que no caben. En pantallas anchas no hace nada.
(function () {
  const MQ = window.matchMedia('(max-width: 900px), (max-width: 1000px) and (max-height: 500px), (max-width: 1366px) and (hover: none)');
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plano = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const ico = (n) => `<i class="ti ${n}" aria-hidden="true"></i>`;
  const VISTA_TABLA = 'fin-movil-tabla'; // pantallas que el usuario prefiere ver como tabla
  let hoja = null, espera = null, repaso = null, filtroAbierto = {};

  // ---------------- Datos del menú ----------------
  const ruta = () => { const [m, p] = location.hash.replace(/^#\/?/, '').split('/'); return { m: m || '', p: p || '' }; };
  const modulos = () => { const con = new Set([...document.querySelectorAll('#nav-modulos a')].map((a) => a.dataset.ruta || (a.getAttribute('href') || '').replace(/^#\//, ''))); return (window.MODULOS || []).filter((m) => m.enlace || con.has(m.id) || !con.size); };
  const permitida = (p) => (window.FIN?.pantallaPermitida ? window.FIN.pantallaPermitida(p) : !p.soloGlobal && !p.soloCultivo && !p.soloAvicola);
  const sueltasDe = (m, g) => (window.FIN?.ayudasDe ? window.FIN.ayudasDe(m, g) : m.opciones?.[g] || []);
  const hojas = (l) => l.filter(permitida).flatMap((p) => (p.pantallas ? hojas(p.pantallas) : [p]));
  const gruposDe = (m) => m.grupos || window.GRUPOS || [];
  const subgrupos = (m, g) => [...(g === 'catalogos' && m.comunes ? window.CATALOGOS_COMUNES || [] : []), ...((m.subgrupos || {})[g] || [])].filter(permitida);
  const pantallasDe = (m, g) => hojas(subgrupos(m, g).flatMap((s) => s.pantallas || []));
  const actual = () => { const r = ruta(), m = (window.MODULOS || []).find((x) => x.id === r.m); if (!m) return {}; for (const g of gruposDe(m)) { const p = pantallasDe(m, g.id).find((x) => x.id === r.p); if (p) return { m, g, p }; } return { m }; };

  // ---------------- Hojas (se abren desde abajo) ----------------
  function cerrar() { if (!hoja) return; const h = hoja; hoja = null; h.classList.remove('visible'); document.documentElement.classList.remove('mb-quieto'); marcar(); setTimeout(() => h.remove(), 220); h.volver?.focus?.({ preventScroll: true }); }
  function abrir(tipo, titulo, html, color = '') {
    const misma = hoja?.dataset.tipo === tipo; if (hoja) { hoja.remove(); hoja = null; } if (misma) { document.documentElement.classList.remove('mb-quieto'); marcar(); return null; }
    const h = document.createElement('div'); h.className = 'mb-velo'; h.dataset.tipo = tipo; h.volver = document.activeElement;
    h.innerHTML = `<section class="mb-hoja" role="dialog" aria-modal="true" aria-label="${esc(titulo)}" ${color ? `data-color="${color}"` : ''}><div class="mb-asa" aria-hidden="true"></div><header><h2>${esc(titulo)}</h2><button type="button" class="mb-x" data-mb-cerrar aria-label="Cerrar">${ico('ti-x')}</button></header><div class="mb-cuerpo">${html}</div></section>`;
    h.addEventListener('click', (e) => { if (e.target === h || e.target.closest('[data-mb-cerrar]') || e.target.closest('a[href]')) cerrar(); });
    // Bajar la hoja con el dedo la cierra.
    let y0 = null; const caja = h.firstElementChild, arriba = h.querySelector('header');
    [arriba, h.querySelector('.mb-asa')].forEach((z) => { z.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true }); z.addEventListener('touchmove', (e) => { if (y0 !== null) caja.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - y0)}px)`; }, { passive: true }); z.addEventListener('touchend', (e) => { const d = e.changedTouches[0].clientY - (y0 ?? 0); y0 = null; caja.style.transform = ''; if (d > 80) cerrar(); }); });
    document.body.append(h); hoja = h; document.documentElement.classList.add('mb-quieto'); requestAnimationFrame(() => h.classList.add('visible')); marcar(); return h;
  }
  const opcion = (m, p, act) => `<li><a class="mb-op ${p === act ? 'actual' : ''}" href="#/${m.id}/${p.id}"><span class="mb-op-i">${ico(p.icono || 'ti-file')}</span><span>${esc(p.etiqueta || p.nombre)}</span>${ico('ti-chevron-right')}</a></li>`;
  const lista = (m, l, act) => l.filter(permitida).map((p) => (p.pantallas ? `<li class="mb-sub">${esc(p.subgrupo)}</li>${lista(m, p.pantallas, act)}` : opcion(m, p, act))).join('');

  function verOpciones(grupo) {
    const { m, g, p } = actual(); if (!m || m.enlace) { verModulos(); return; }
    const gs = gruposDe(m).filter((x) => pantallasDe(m, x.id).length || sueltasDe(m, x.id).length);
    const h = abrir('opciones', m.corto || m.nombre, `<div class="mb-grupos" role="tablist">${gs.map((x) => `<button type="button" role="tab" data-g="${x.id}">${ico(x.icono)}<span>${esc(x.nombre)}</span></button>`).join('')}</div><div class="mb-lista"></div>`, m.color);
    if (!h) return;
    const poner = (id) => {
      h.querySelectorAll('[data-g]').forEach((b) => { b.setAttribute('aria-selected', String(b.dataset.g === id)); if (b.dataset.g === id) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
      const ss = subgrupos(m, id), sueltas = sueltasDe(m, id);
      h.querySelector('.mb-lista').innerHTML = ss.map((s) => `${s.plano || ss.length === 1 ? '' : `<h3>${ico(s.icono || 'ti-folder')} ${esc(s.subgrupo)}</h3>`}<ul>${lista(m, s.pantallas || [], p)}</ul>`).join('') + (sueltas.length ? `<ul>${sueltas.map((o) => `<li><button type="button" class="mb-op" data-suelta="${esc(o)}" data-de="${id}"><span class="mb-op-i">${ico(id === 'ayuda' ? 'ti-help' : 'ti-point')}</span><span>${esc(o)}</span>${ico('ti-chevron-right')}</button></li>`).join('')}</ul>` : '');
      h.querySelector('.mb-cuerpo').scrollTop = 0;
    };
    h.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g]'); if (b) { poner(b.dataset.g); return; }
      const s = e.target.closest('[data-suelta]'); if (s) { const o = [...document.querySelectorAll(`#vista [data-panel="${s.dataset.de}"] [data-opcion]`)].find((x) => x.dataset.opcion === s.dataset.suelta); cerrar(); o?.click(); }
    });
    poner(grupo || g?.id || gs[0]?.id);
  }
  function verModulos() {
    const r = ruta();
    abrir('modulos', 'Módulos', `<div class="mb-modulos">${modulos().map((m) => `<a data-color="${m.color}" class="${m.id === r.m ? 'actual' : ''}" ${m.enlace ? `href="${esc(m.enlace)}" target="_blank" rel="noopener"` : `href="#/${m.id}"`}><span class="mb-mod-i">${ico(m.icono)}</span><span>${esc(m.corto || m.nombre)}</span></a>`).join('')}</div>`);
  }
  function verBuscar() {
    const D = window.IDIOMA?.dic?.() || {}, en = (s) => (s && D[s] ? ` ${D[s]}` : ''); // en otro idioma también se busca por el nombre traducido
    const todo = modulos().filter((m) => !m.enlace).flatMap((m) => gruposDe(m).flatMap((g) => pantallasDe(m, g.id).map((p) => ({ m, g, p, t: plano(`${p.nombre} ${m.nombre} ${m.corto} ${g.nombre} ${p.descripcion || ''}${en(p.nombre)}${en(m.nombre)}${en(g.nombre)}`), n: plano(p.nombre + en(p.nombre)) }))));
    const h = abrir('buscar', 'Buscar una opción', '<label class="mb-buscar">' + ico('ti-search') + '<input type="search" placeholder="Ej. clientes, kardex, planilla" aria-label="Buscar una opción" autocomplete="off"></label><div class="mb-lista" data-r></div>'); if (!h) return;
    const inp = h.querySelector('input'), sal = h.querySelector('[data-r]');
    const pintar = () => {
      const q = plano(inp.value).split(/\s+/).filter(Boolean);
      if (!q.length) { sal.innerHTML = '<p class="mb-vacio">Escribe parte del nombre de la pantalla, el reporte o el catálogo.</p>'; return; }
      const r = todo.filter((x) => q.every((w) => x.t.includes(w))).sort((a, b) => q.every((w) => b.n.includes(w)) - q.every((w) => a.n.includes(w))).slice(0, 40);
      sal.innerHTML = r.length ? `<ul>${r.map(({ m, g, p }) => `<li><a class="mb-op" data-color="${m.color}" href="#/${m.id}/${p.id}"><span class="mb-op-i">${ico(p.icono || 'ti-file')}</span><span>${esc(p.nombre)}<small>${esc(m.corto || m.nombre)} · ${esc(g.nombre)}</small></span>${ico('ti-chevron-right')}</a></li>`).join('')}</ul>` : '<p class="mb-vacio">No hay opciones con ese texto.</p>';
    };
    inp.addEventListener('input', pintar); pintar(); setTimeout(() => inp.focus(), 60);
  }
  function verCuenta() {
    const idiomas = [...document.querySelectorAll('.superior .idiomas button')], sel = document.querySelector('.superior .empresa-activa select');
    const h = abrir('cuenta', 'Mi cuenta', `<div class="mb-quien"><span class="avatar">${esc($('avatar')?.textContent)}</span><span><b>${esc($('quien-nombre')?.textContent)}</b><small>${esc($('quien-rol')?.textContent)}</small></span></div>
      ${sel ? `<label class="mb-campo">Empresa<select data-empresa-mb>${sel.innerHTML}</select></label>` : `<p class="mb-campo">Empresa<b>${esc(document.querySelector('.marca-texto b')?.textContent || '')}</b></p>`}
      ${idiomas.length ? `<div class="mb-campo">Idioma<div class="mb-idiomas notranslate">${idiomas.map((b, i) => `<button type="button" data-idioma-mb="${i}" aria-pressed="${b.getAttribute('aria-pressed') === 'true' || b.classList.contains('activo')}">${b.innerHTML}</button>`).join('')}</div></div>` : ''}
      <ul>${window.MIS_TAREAS?.hay() != null ? `<li><button type="button" class="mb-op" data-mis-act-mb><span class="mb-op-i">${ico('ti-checklist')}</span><span>Mis actividades<small>${window.MIS_TAREAS.hay() ? `${window.MIS_TAREAS.hay()} por registrar` : 'Todo registrado'}</small></span>${ico('ti-chevron-right')}</button></li>` : ''}${document.querySelector('#nav-admin:not([hidden])') ? `<li><a class="mb-op" href="#/usuarios"><span class="mb-op-i">${ico('ti-user-cog')}</span><span>Usuarios</span>${ico('ti-chevron-right')}</a></li>` : ''}
      <li><button type="button" class="mb-op" data-clave-mb><span class="mb-op-i">${ico('ti-key')}</span><span>Cambiar mi clave</span>${ico('ti-chevron-right')}</button></li>
      <li><button type="button" class="mb-op salir" data-salir-mb><span class="mb-op-i">${ico('ti-logout')}</span><span>Cerrar sesión</span></button></li></ul>`); if (!h) return;
    const se = h.querySelector('[data-empresa-mb]'); if (se) { se.selectedIndex = sel.selectedIndex; se.addEventListener('change', () => { sel.selectedIndex = se.selectedIndex; cerrar(); sel.dispatchEvent(new Event('change', { bubbles: true })); }); }
    h.addEventListener('click', (e) => {
      const i = e.target.closest('[data-idioma-mb]'); if (i) { cerrar(); idiomas[+i.dataset.idiomaMb].click(); return; }
      if (e.target.closest('[data-mis-act-mb]')) { cerrar(); window.MIS_TAREAS.abrir(); }
      if (e.target.closest('[data-clave-mb]')) { cerrar(); document.querySelector('.lateral-usuario [data-mi-clave]')?.click(); }
      if (e.target.closest('[data-salir-mb]')) { cerrar(); document.querySelector('.lateral-usuario [data-salir]')?.click(); }
    });
  }

  // ---------------- Encabezado y barra inferior ----------------
  const BOTONES = [['inicio', 'ti-home', 'Inicio'], ['modulos', 'ti-apps', 'Módulos'], ['opciones', 'ti-list-details', 'Opciones'], ['buscar', 'ti-search', 'Buscar'], ['cuenta', 'ti-user-circle', 'Cuenta']];
  function armazon() {
    if ($('mb-barra') || !$('app')) return;
    const b = document.createElement('nav'); b.id = 'mb-barra'; b.className = 'mb-barra'; b.setAttribute('aria-label', 'Navegación principal');
    b.innerHTML = BOTONES.map(([id, i, t]) => `<button type="button" data-mb="${id}"><span class="mb-i">${ico(i)}</span><span>${t}</span></button>`).join(''); $('app').append(b);
    b.addEventListener('click', (e) => { const x = e.target.closest('[data-mb]')?.dataset.mb; if (!x) return; if (x === 'inicio') { cerrar(); location.hash = '#/'; window.scrollTo(0, 0); } else ({ modulos: verModulos, opciones: verOpciones, buscar: verBuscar, cuenta: verCuenta })[x](); });
    const t = document.createElement('div'); t.className = 'mb-titulo'; t.hidden = true; t.innerHTML = `<button type="button" class="mb-atras" aria-label="Regresar">${ico('ti-chevron-left')}</button><span class="mb-t"><b></b><small></small></span>`;
    document.querySelector('.superior')?.prepend(t);
    t.querySelector('button').addEventListener('click', () => { const r = ruta(); location.hash = r.p ? `#/${r.m}` : '#/'; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && hoja) cerrar(); });
    // Al tocar un registro de la lista, la página baja a su detalle.
    document.addEventListener('click', (e) => {
      if (!MQ.matches || !e.isTrusted || e.target.closest('button, a, input, select, label')) return; const ma = e.target.closest('tbody tr')?.closest('.ta-maestro, .bk-maestro'); if (!ma) return;
      setTimeout(() => { const d = [...(ma.isConnected ? ma : document.querySelector('.ta-maestro, .bk-maestro'))?.parentElement.children || []].find((x) => x.matches('.ta-detalle, .bk-detalle')); if (d && visible(d)) window.scrollTo({ top: d.getBoundingClientRect().top + window.scrollY - 68, behavior: 'smooth' }); }, 450);
    });
  }
  function marcar() {
    const b = $('mb-barra'); if (!b) return; const { m, p } = actual(), t = document.querySelector('.mb-titulo');
    const cual = hoja?.dataset.tipo || (p ? 'opciones' : m ? 'modulos' : 'inicio');
    b.querySelectorAll('[data-mb]').forEach((x) => { const s = x.dataset.mb === cual; x.classList.toggle('actual', s); if (s) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    b.dataset.color = m?.color || 'azul'; const dentro = !!m; $('app').classList.toggle('mb-dentro', dentro);
    if (t) { t.hidden = !dentro; if (dentro) { const emp = document.querySelector('.empresa-activa select')?.selectedOptions[0]?.textContent.split(' — ')[0] || document.querySelector('.marca-texto b')?.textContent || ''; const poner = (q, v) => { const e = t.querySelector(q); if (e.textContent !== v) e.textContent = v; }; poner('b', p ? p.nombre : m.corto || m.nombre); poner('small', p ? `${m.corto || m.nombre} · ${emp}` : emp); } }
  }

  // ---------------- Contenido de cada pantalla ----------------
  const visible = (e) => e.getClientRects().length > 0;
  function portada(v) {
    const po = v.querySelector('.portada'), { m } = actual(); if (!po || !m || m.enlace || v.querySelector('.mb-tejas')) return;
    const d = document.createElement('div'); d.className = 'mb-tejas'; d.dataset.color = m.color;
    d.innerHTML = gruposDe(m).map((g) => { const n = pantallasDe(m, g.id).length || sueltasDe(m, g.id).length; return n ? `<button type="button" data-teja="${g.id}"><span class="mb-op-i">${ico(g.icono)}</span><b>${esc(g.nombre)}</b><small>${n} ${n === 1 ? 'opción' : 'opciones'}</small></button>` : ''; }).join('');
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-teja]'); if (b) verOpciones(b.dataset.teja); }); po.after(d);
  }
  const CAMPO = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select';
  const esCampo = (h) => h.matches('label, .campo, .campo-linea, .check, fieldset') || (h.querySelector(CAMPO) && !h.querySelector('h1, h2, h3, table') && h.querySelectorAll(CAMPO).length <= 2 && !h.querySelector('.boton'));
  const GUARDA = /registrar|guardar|grabar|crear|aplicar pago|autorizar/i;
  // Filtros de consultas y reportes: se pliegan en un botón que dice qué está filtrado. Los formularios de captura no se tocan.
  function filtros(v) {
    const z = $('pantalla'); if (!z || z.querySelector('.mb-filtros')) return;
    const res = [...z.querySelectorAll('table, svg:not(.ti)')].filter((t) => visible(t) || t.closest('.mv-lista')); if (!res.length) return;
    const captura = [...z.querySelectorAll('button')].some((b) => /^\s*(registrar|guardar|grabar|emitir)/i.test(b.textContent) && !b.closest('table, .modal'));
    for (const e of z.querySelectorAll('div, section, header, form')) {
      if (captura && e.closest('form')) continue;
      if (e.closest('table, .modal, .mb-tarjetas')) continue; const ds = getComputedStyle(e).display; if (!/grid|flex/.test(ds)) continue;
      const cs = [...e.children].filter((h) => visible(h) && esCampo(h)); if (cs.filter((h) => h.querySelector(CAMPO) || h.matches(CAMPO)).length < 3) continue;
      const caja = e.closest('section, .panel, form') || e; if ([...caja.querySelectorAll('button')].some((b) => GUARDA.test(b.textContent)) || caja.querySelector('[required], textarea')) return;
      if (!res.some((t) => e.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
      e.classList.add('mb-filtros'); cs.forEach((h) => h.classList.add('mb-f'));
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mb-filtro-b';
      const k = location.hash, poner = () => {
        const ab = !!filtroAbierto[k]; e.classList.toggle('mb-abierto', ab); b.setAttribute('aria-expanded', String(ab));
        const vals = cs.map((h) => h.matches(CAMPO) ? h : h.querySelector(CAMPO)).filter((c) => c && c.value).map((c) => (c.tagName === 'SELECT' ? c.selectedOptions[0]?.textContent : c.type === 'date' ? c.value.split('-').reverse().join('/') : c.value).trim()).filter(Boolean).slice(0, 4).join(' · ');
        b.innerHTML = `${ico('ti-adjustments-horizontal')}<span><b>Filtros</b><small>${esc(vals)}</small></span>${ico(ab ? 'ti-chevron-up' : 'ti-chevron-down')}`;
      };
      b.addEventListener('click', () => { filtroAbierto[k] = !filtroAbierto[k]; poner(); }); e.addEventListener('change', poner);
      const pri = cs[0], antes = [...e.children].indexOf(pri); b.style.order = pri.style.order || ''; e.insertBefore(b, e.children[antes]); poner(); return;
    }
  }
  // Fila de botones: ícono arriba y nombre abajo, todos a la vista; lo principal primero.
  function acciones(v) {
    for (const e of v.querySelectorAll('div, span, header, footer, form')) {
      if (e.classList.contains('mb-acciones') || e.closest('table, .menu-modulo, .portada, .mb-tejas, .tk-filtros, [role=tablist], .mb-filtro-b')) continue;
      const hs = [...e.children].filter(visible); if (hs.length < 3) continue;
      const bs = hs.filter((h) => h.matches('button, a.boton, a.btn') && h.querySelector('.ti, svg, img') && h.textContent.trim().length > 2 && h.textContent.trim().length < 34 && !h.querySelector('small, b + *'));
      if (bs.length < 3 || bs.length < hs.length || !bs.some((b) => b.matches('.boton, [class*=pdf], [class*=excel], [class*=primari]'))) continue;
      e.classList.add('mb-acciones'); if (/flex/.test(getComputedStyle(e.parentElement).display)) e.parentElement.classList.add('mb-cab'); bs.forEach((b) => { if (GUARDA.test(b.textContent) || /primario/.test(b.className)) b.style.order = '-1'; });
    }
  }
  const prefiere = () => { try { return JSON.parse(localStorage.getItem(VISTA_TABLA) || '{}'); } catch { return {}; } };
  function tablas(v) {
    const { g } = actual(), rep = g?.id === 'reportes' || g?.id === 'corporativa', k = location.hash.split('/').slice(0, 3).join('/'), pref = prefiere()[k];
    v.querySelectorAll('table').forEach((t) => {
      if (t.closest('.modal, .leaflet-container, .crp-conceptos, .kc-caja') || t.parentElement.closest('table') || !visible(t)) return;
      const filasCab = t.tHead?.rows || [], cab = filasCab.length === 1 ? [...filasCab[0].cells] : [], cuerpo = [...t.tBodies].flatMap((b) => [...b.rows]);
      const con = cuerpo.filter((r) => r.cells.length === cab.length);
      const sirve = !rep && cab.length >= 4 && cab.length <= 14 && !cab.some((c) => c.colSpan > 1 || c.querySelector('input, select')) && con.length && con.length <= 200 && con.length >= cuerpo.length * 0.6;
      const tarj = sirve && !pref;
      if (tarj) con.forEach((r) => { let dado = false; [...r.cells].forEach((c, i) => { const l = cab[i].textContent.trim(); if (c.dataset.l !== l) c.dataset.l = l; const vac = !c.textContent.trim() && !c.querySelector('input, select, button, img, .ti, svg'); c.classList.toggle('mb-nada', vac); const tit = !dado && !vac && !!l && !c.querySelector('input, select') && c.textContent.trim().length > 1; if (tit) dado = true; c.classList.toggle('mb-tit', tit); }); });
      if (t.classList.contains('mb-tarjetas') !== !!tarj) t.classList.toggle('mb-tarjetas', !!tarj);
      if (!tarj && !t.classList.contains('mb-tabla')) t.classList.add('mb-tabla'); if (tarj) t.classList.remove('mb-tabla');
      // La primera columna queda fija si no ocupa demasiado.
      if (!tarj) { const c = (con[0] || filasCab[0])?.cells[0], caja = t.parentElement; const fija = cab.length > 3 && !!c && c.offsetWidth < caja.clientWidth * 0.46 && t.offsetWidth > caja.clientWidth + 4; t.classList.toggle('mb-fija', fija); }
      if (sirve && !t.dataset.mbPref) {
        t.dataset.mbPref = '1'; const caja = t.parentElement; if (caja.previousElementSibling?.classList.contains('mb-ver')) return;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'mb-ver'; b.innerHTML = tarj ? `${ico('ti-table')} Ver como tabla` : `${ico('ti-layout-cards')} Ver como tarjetas`;
        b.addEventListener('click', () => { const p = prefiere(); if (p[k]) delete p[k]; else p[k] = 1; try { localStorage.setItem(VISTA_TABLA, JSON.stringify(p)); } catch { /* sin almacenamiento */ } v.querySelectorAll('.mb-ver').forEach((x) => x.remove()); v.querySelectorAll('[data-mb-pref]').forEach((x) => delete x.dataset.mbPref); programar(0); });
        const d = getComputedStyle(caja.parentElement).display; if (/flex|grid/.test(d)) { b.style.order = caja.style.order || ''; b.classList.add('mb-ver-ancho'); } caja.before(b);
      }
    });
  }
  // El nombre de la pantalla ya sale en el encabezado: se oculta el título repetido.
  function repetido(v) {
    const { p } = actual(), z = $('pantalla'); if (!p || !z) return;
    // Solo se oculta un bloque que no tenga nada más que el título: ni datos ni partes que se llenan después.
    const PARTES = 'button, input, select, table, svg:not(.ti), textarea, canvas, section, article, form, [class*="ta-cuerpo"], .bk-filtros', solo = (e) => !e.matches('section, article, form, .bk-filtros, .ta-espacio') && !e.querySelector(PARTES) && e.textContent.trim().length < p.nombre.length + 70;
    const ya = z.querySelector('.mb-repetido'); if (ya) { if (/^H[1-3]$/.test(ya.tagName) || solo(ya)) return; ya.classList.remove('mb-repetido'); }
    const n = plano(p.nombre).replace(/[^a-z0-9]/g, '');
    const h = [...z.querySelectorAll('h1, h2, h3')].slice(0, 2).find((x) => visible(x) && !x.closest('.modal') && plano(x.textContent).replace(/[^a-z0-9]/g, '') === n); if (!h) return;
    let e = h; while (e.parentElement !== z && solo(e.parentElement)) e = e.parentElement; e.classList.add('mb-repetido');
  }
  // Valores cortados con «…»: se muestran completos.
  // Primero se miden todos y al final se marcan: marcar mientras se mide congelaba el teléfono en listas de miles de renglones.
  function cortados(v) {
    const poner = [];
    v.querySelectorAll('b, small, span, dd, dt, h2, h3, strong, p, td, th, div').forEach((e) => {
      if (e.classList.contains('mb-entero') || e.classList.contains('mb-monto') || e.closest('select, .menu-modulo, .mb-ver, .mb-filtro-b, svg') || (e.tagName === 'DIV' && e.children.length)) return;
      if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0) { const c = getComputedStyle(e); if (c.textOverflow === 'ellipsis' || (c.overflowX !== 'visible' && c.whiteSpace === 'nowrap')) poner.push(e); }
    });
    poner.forEach((e) => e.classList.add('mb-entero'));
    // Un monto nunca se parte: si no cabe, los cuadros de cifras pasan a dos por fila.
    v.querySelectorAll('b, strong').forEach((e) => {
      const t = e.textContent.trim(); if (e.classList.contains('mb-monto') || e.closest('table, svg, button') || !/^(Q|US\$|\$|GTQ|USD)?\s*-?[\d,]+\.\d\d( ?%)?$/.test(t) || !visible(e)) return;
      const alto = parseFloat(getComputedStyle(e).lineHeight) || e.offsetHeight, w = e.offsetHeight > alto * 1.6 || e.scrollWidth > e.clientWidth + 1; e.classList.add('mb-monto'); if (!w || e.closest('.mb-kpi')) return;
      for (let p = e.parentElement; p && p !== v; p = p.parentElement) if (/grid|flex/.test(getComputedStyle(p).display) && p.children.length >= 3 && [...p.children].filter((h) => h.querySelector('b, strong')).length >= 3) { p.classList.add('mb-kpi'); break; }
    });
  }
  // Un monto tan largo que aún no cabe en su cuadro baja un poco el tamaño de la letra.
  function montos(v) {
    v.querySelectorAll('.mb-monto:not([data-mb-letra])').forEach((e) => {
      const p = e.parentElement; if (!visible(e) || !/block|flex|grid/.test(getComputedStyle(p).display)) return; const r = document.createRange(); r.selectNodeContents(e);
      const cs = getComputedStyle(p), cabe = p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), usa = r.getBoundingClientRect().width; if (cabe < 40 || usa <= cabe + 1) return;
      e.dataset.mbLetra = '1'; e.style.fontSize = `${Math.max(11, Math.floor(parseFloat(getComputedStyle(e).fontSize) * cabe / usa * 10) / 10)}px`;
    });
  }
  // Gráficas anchas: conservan un tamaño legible y se deslizan de lado.
  function graficas(v) {
    v.querySelectorAll('svg[viewBox]').forEach((s) => {
      if (s.closest('.portada, .leaflet-container, .mb-graf, button, a, table, .marca-empresa') || !visible(s)) return; const [, , w, h] = s.getAttribute('viewBox').split(/[\s,]+/).map(Number), a = s.getBoundingClientRect().width;
      if (w < 480 || !a || w / a < 1.45 || w / h < 1.3 || !s.querySelector('text')) return; const d = document.createElement('div'); d.className = 'mb-graf'; s.before(d); d.append(s); s.style.minWidth = `${Math.round(Math.min(w * 0.75, 760))}px`;
    });
  }
  // Campos demasiado angostos para leer una fecha o una opción: dos por fila.
  function campos(v) {
    v.querySelectorAll('select, input[type=date], input[type=time], input[type=month], input[type=search], input[type=text], input:not([type])').forEach((i) => {
      if (i.closest('table, .mb-campos, .mb-op')) return; const w = i.getBoundingClientRect().width, min = i.matches('select, [type=date], [type=month]') ? 118 : 74; if (!w || w >= min) return;
      for (let p = i.parentElement, n = 0; p && p !== v && n < 4; p = p.parentElement, n++) if (/grid|flex/.test(getComputedStyle(p).display) && [...p.children].filter((h) => esCampo(h) && visible(h)).length >= 3) { p.classList.add('mb-campos'); break; }
    });
  }
  // Título aplastado por los botones de su fila: el título toma el renglón y los botones bajan.
  function titulos(v) {
    v.querySelectorAll('h1, h2, h3, h4').forEach((h) => {
      if (h.closest('table, .mb-fila') || !visible(h)) return; const alto = parseFloat(getComputedStyle(h).lineHeight) || parseFloat(getComputedStyle(h).fontSize) * 1.25; if (h.offsetWidth > 150 || h.offsetHeight < alto * 2.4) return;
      for (let e = h, n = 0; e.parentElement && e.parentElement !== v && n < 4; e = e.parentElement, n++) { const p = e.parentElement, cs = getComputedStyle(p); if (cs.display.includes('flex') && cs.flexDirection.startsWith('row') && [...p.children].some((x) => x !== e && (x.matches('button, .boton') || x.querySelector('button, .boton')))) { p.classList.add('mb-fila'); e.classList.add('mb-fila-t'); break; } }
    });
  }
  // Bloques lado a lado que quedan muy angostos: los que llevan una tabla pasan a uno por renglón y los cuadros de cifras a dos.
  function rejillas(v) {
    v.querySelectorAll('div, section, form, article, dl').forEach((e) => {
      if (e.matches('.mb-uno, .mb-kpi, .mb-acciones, .mb-tejas, .mb-campos, .leaflet-container *') || e.closest('table')) return; const cs = getComputedStyle(e), grid = cs.display.includes('grid'); if (!grid && !(cs.display.includes('flex') && cs.flexDirection.startsWith('row'))) return;
      const hs = [...e.children].filter(visible), cols = grid ? cs.gridTemplateColumns.split(' ').map(parseFloat).filter((x) => x >= 0) : hs.map((h) => h.offsetWidth); if (cols.length < 2) return;
      if (grid && hs.some((h) => h.offsetWidth < 300 && (h.matches('table') || [...h.querySelectorAll('table')].some(visible)))) { e.classList.add('mb-uno'); return; }
      if (cols.length < 3 || hs.length < 3 || Math.min(...cols) > 84 || (!grid && hs.some((h) => h.matches('button, .boton, .ti, svg, img')))) return;
      const roto = (x) => { const f = parseFloat(getComputedStyle(x).fontSize); return !x.children.length && x.textContent.trim().length > 6 && x.offsetHeight > f * 3.4 && x.offsetWidth > 0 && x.offsetWidth < f * 5; };
      if (hs.some((h) => [...h.querySelectorAll('b, small, span, strong, dt, dd')].some(roto))) e.classList.add('mb-kpi');
    });
  }
  // Botones muy bajos para el dedo: crecen.
  function toque(v) { v.querySelectorAll('button, a.boton, [role=tab]').forEach((b) => { if (b.offsetHeight > 0 && b.offsetHeight < 34 && !b.closest('table, svg, .leaflet-container') && !/placa/.test(b.className)) b.classList.add('mb-toque'); }); }
  function quitar() { cerrar(); const v = $('vista'); if (!v) return; v.querySelectorAll('[data-mb-letra]').forEach((e) => { e.style.fontSize = ''; delete e.dataset.mbLetra; }); v.querySelectorAll('.mb-filtro-b, .mb-ver, .mb-tejas').forEach((e) => e.remove()); v.querySelectorAll('.mb-graf').forEach((d) => { const s = d.firstElementChild; if (s) { s.style.minWidth = ''; d.replaceWith(s); } else d.remove(); }); const C = ['mb-filtros', 'mb-abierto', 'mb-f', 'mb-acciones', 'mb-tarjetas', 'mb-tabla', 'mb-fija', 'mb-entero', 'mb-monto', 'mb-kpi', 'mb-repetido', 'mb-toque', 'mb-campos', 'mb-cab', 'mb-fila', 'mb-fila-t', 'mb-uno']; v.querySelectorAll(C.map((c) => '.' + c).join()).forEach((e) => e.classList.remove(...C)); v.querySelectorAll('[data-mb-pref]').forEach((x) => delete x.dataset.mbPref); }
  let puesto = false;
  function ajustar() {
    if (!MQ.matches) { if (puesto) { quitar(); puesto = false; } return; } puesto = true;
    armazon(); marcar(); const v = $('vista'); if (!v) return;
    for (const f of [portada, repetido, acciones, titulos, tablas, filtros, graficas, campos, rejillas, cortados, montos, toque]) { try { f(v); } catch (e) { console.warn('movil_app', f.name, e); } }
  }
  // Segunda pasada: js/movil.js puede reacomodar bloques después de la primera.
  function programar(t = 190) { clearTimeout(espera); clearTimeout(repaso); espera = setTimeout(ajustar, t); repaso = setTimeout(ajustar, t + 420); }
  new MutationObserver((cs) => { if (cs.some((c) => [...c.addedNodes, ...c.removedNodes].some((n) => n.nodeType === 1 && !/(^|\s)mb-/.test(typeof n.className === 'string' ? n.className : '')))) programar(); }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('hashchange', () => { filtroAbierto = {}; if (hoja) cerrar(); marcar(); programar(60); }); MQ.addEventListener('change', () => programar(0)); window.addEventListener('resize', () => programar()); programar(0);
  window.MOVIL_APP = { ajustar, cerrar };
})();
