// Manual de Canalización Clientes: capítulos con tareas paso a paso, buscador e impresión. Se abre en el capítulo de la
// pantalla donde está la persona. El contenido está en manuales/canalizacion.json; en inglés o alemán se aplica el
// diccionario manuales/<idioma>/canalizacion.json ({ texto en español: traducción }).
(function () {
  const C = window.CAN, { $, esc, icono, boton } = C, I = window.IDIOMA;
  const VER = encodeURIComponent((document.currentScript?.src || '').split('v=')[1] || '');
  const llano = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let caps = null, dic = {}, busca = '', anterior = 'inicio';
  const t = (s) => dic[String(s).replace(/\s+/g, ' ').trim()] ?? (I ? I.t(s) : s);
  const traducir = (o, k = '') => (typeof o === 'string' ? (['id', 'ruta', 'icono'].includes(k) ? o : t(o)) : Array.isArray(o) ? o.map((x) => traducir(x)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([q, v]) => [q, traducir(v, q)])) : o);
  async function leer() {
    if (caps) return;
    const pedir = async (r) => { const x = await fetch(`${r}?v=${VER}`); if (!x.ok) throw new Error('No se pudo abrir el manual. Inténtalo de nuevo.'); return x.json(); };
    const [m, d] = await Promise.all([pedir('manuales/canalizacion.json'), I?.otro ? pedir(`manuales/${I.actual()}/canalizacion.json`).catch(() => ({})) : {}]);
    dic = d; caps = traducir(m);
  }
  const textos = (c) => [c.titulo, c.resumen, ...(c.antes || []), ...(c.campos || []).flat(), ...(c.preguntas || []).flat()].join(' ');
  // Todas las palabras escritas, en cualquier orden y sin importar tildes.
  const coincide = (s, q) => { const x = llano(s); return llano(q).split(/\s+/).filter(Boolean).every((w) => x.includes(w)); };
  function hallar(q) {
    return caps.flatMap((c) => {
      const ts = c.tareas.map((k, i) => ({ c, i, k })).filter(({ k }) => coincide(`${c.titulo} ${k.t} ${k.pasos.join(' ')} ${k.nota || ''}`, q));
      return ts.length ? ts : coincide(textos(c), q) ? [{ c, i: -1, k: { t: c.resumen } }] : [];
    });
  }
  const tarea = (k, i) => `<section class="panel man-tarea" id="man-${i}"><h2>${esc(k.t)}</h2><ol>${k.pasos.map((p) => `<li>${rico(p)}</li>`).join('')}</ol>${k.nota ? `<p class="man-nota">${icono('info-circle')}<span>${rico(k.nota)}</span></p>` : ''}</section>`;
  // Los nombres entre « » son botones o campos de la pantalla: se resaltan (en inglés y alemán van entre comillas).
  const rico = (s) => esc(s).replace(/«([^»]+)»/g, '<b>$1</b>').replace(/„([^“]+)“/g, '<b>$1</b>').replace(/“([^”]+)”/g, '<b>$1</b>');
  function cuerpo(c) {
    return `<header class="man-cab"><span class="man-ic">${icono(c.icono)}</span><div><small>${esc(c.grupo || '')}</small><h1>${esc(c.titulo)}</h1><p>${rico(c.resumen)}</p></div></header>
      ${c.antes?.length ? `<section class="man-antes"><h2>${icono('checklist')} ${esc(t('Antes de empezar'))}</h2><ul>${c.antes.map((x) => `<li>${rico(x)}</li>`).join('')}</ul></section>` : ''}
      ${c.tareas.map(tarea).join('')}
      ${c.campos?.length ? `<section class="panel"><h2>${esc(t('Qué significa cada dato'))}</h2><dl class="man-datos">${c.campos.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${rico(b)}</dd>`).join('')}</dl></section>` : ''}
      ${c.preguntas?.length ? `<section class="panel"><h2>${esc(t('Preguntas frecuentes'))}</h2>${c.preguntas.map(([p, r]) => `<details><summary>${esc(p)}</summary><p>${rico(r)}</p></details>`).join('')}</section>` : ''}`;
  }
  const lista = (act) => {
    if (busca.trim()) {
      const xs = hallar(busca);
      return xs.length ? xs.map(({ c, i, k }) => `<a href="#/manual/${c.id}" data-a="man-ir" data-id="${c.id}" data-i="${i}"><b>${esc(k.t)}</b><small>${esc(c.titulo)}</small></a>`).join('') : `<p class="suave" style="padding:12px">${esc(t('No hay resultados. Prueba con otra palabra.'))}</p>`;
    }
    let g = null;
    return caps.map((c) => `${c.grupo !== g && (g = c.grupo) ? `<b class="man-grupo">${esc(g)}</b>` : ''}<a href="#/manual/${c.id}" ${c === act ? 'class="activo" aria-current="page"' : ''}>${icono(c.icono)} ${esc(c.titulo)}</a>`).join('');
  };
  async function pantManual() {
    await leer(); if (C.ruta() !== 'manual') return;
    const id = C.rutaId(), k = Math.max(0, caps.findIndex((c) => c.id === id)), c = caps[k], ant = caps[k - 1], sig = caps[k + 1];
    $('vista').innerHTML = `<div class="man notranslate"><aside class="panel man-lado"><label class="buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" id="man-buscar" value="${esc(busca)}" placeholder="${esc(t('Buscar en el manual'))}" aria-label="${esc(t('Buscar en el manual'))}"></label><nav id="man-lista" aria-label="${esc(t('Capítulos'))}">${lista(c)}</nav></aside>
      <article class="man-hoja" tabindex="-1"><div class="botones man-acc">${boton('man-volver', 'arrow-left', t('Volver'), {}, 'chico')}<a class="b chico primario" href="#/${esc(c.ruta)}">${icono('external-link')} ${esc(t('Ir a la pantalla'))}</a>${boton('man-imprimir', 'printer', t('Imprimir capítulo'), { id: c.id }, 'chico')}${boton('man-imprimir', 'book', t('Imprimir manual completo'), {}, 'chico')}</div>
        ${cuerpo(c)}<footer class="man-pie">${ant ? `<a class="b" href="#/manual/${ant.id}">${icono('arrow-left')} ${esc(ant.titulo)}</a>` : '<span></span>'}${sig ? `<a class="b" href="#/manual/${sig.id}">${esc(sig.titulo)} ${icono('arrow-right')}</a>` : ''}</footer></article></div>`;
    document.querySelector('.man-lado .activo')?.scrollIntoView({ block: 'nearest' });
  }
  function imprimir(id) {
    const v = window.open('', '_blank'); if (!v) return C.aviso('Permite las ventanas emergentes para imprimir');
    const xs = id ? caps.filter((c) => c.id === id) : caps, sinIconos = (h) => h.replace(/<i class="ti[^>]*><\/i>/g, '').replace(/<details>/g, '<details open>');
    v.document.write(`<!doctype html><html lang="${I ? I.actual() : 'es'}"><head><meta charset="utf-8"><title>${esc(t('Manual de Canalización Clientes'))}</title><style>
      @page { margin: 18mm 16mm; } body { font: 11pt/1.5 "Segoe UI", system-ui, sans-serif; color: #14231f; margin: 0; } h1 { font-size: 19pt; margin: 0 0 2pt; color: #0b7258; } h2 { font-size: 12.5pt; margin: 14pt 0 4pt; break-after: avoid; } small { color: #57675f; } ol, ul { margin: 4pt 0; padding-left: 18pt; } li { margin: 3pt 0; break-inside: avoid; }
      article { break-after: page; } article:last-child { break-after: auto; } .man-nota { border-left: 3pt solid #0b7258; padding-left: 8pt; } dt { font-weight: 700; } dd { margin: 0 0 5pt; } summary { font-weight: 700; list-style: none; } .portada { min-height: 80vh; display: grid; align-content: center; } .portada h1 { font-size: 32pt; } .indice li { list-style: decimal; }</style></head><body>
      ${id ? '' : `<article class="portada"><small>CONSISAV</small><h1>${esc(t('Manual de Canalización Clientes'))}</h1><p>${esc(t('Guía paso a paso de cada pantalla'))}</p><ol class="indice">${xs.map((c) => `<li>${esc(c.titulo)}</li>`).join('')}</ol></article>`}
      ${xs.map((c) => `<article>${sinIconos(cuerpo(c))}</article>`).join('')}</body></html>`);
    v.document.close(); v.focus(); setTimeout(() => v.print(), 350);
  }
  document.addEventListener('input', (e) => { if (e.target.id !== 'man-buscar') return; busca = e.target.value; $('man-lista').innerHTML = lista(caps.find((c) => c.id === C.rutaId()) || caps[0]); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'man-buscar') { e.preventDefault(); $('man-lista').querySelector('a')?.click(); } });
  C.PANT.manual = pantManual;
  Object.assign(C.ACC, {
    // Desde cualquier pantalla abre su capítulo; las que no tienen capítulo propio abren el primero.
    manual: () => { const r = C.ruta(); if (r !== 'manual') { anterior = location.hash.replace(/^#\//, '') || 'inicio'; busca = ''; } location.hash = `#/manual/${r === 'manual' || r === 'inicio' ? 'primeros' : r}`; },
    'man-volver': () => { location.hash = `#/${anterior}`; },
    'man-ir': async (d) => { if (C.rutaId() !== d.id) location.hash = `#/manual/${d.id}`; for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 60)); const s = document.querySelector('.man-hoja h1')?.textContent === caps.find((c) => c.id === d.id).titulo; if (s) break; } const z = $(`man-${d.i}`) || document.querySelector('.man-hoja header'); z?.scrollIntoView({ block: 'start', behavior: 'smooth' }); if (z?.classList.contains('man-tarea')) { z.classList.add('ver'); setTimeout(() => z.classList.remove('ver'), 2200); } },
    'man-imprimir': (d) => imprimir(d.id)
  });
})();
