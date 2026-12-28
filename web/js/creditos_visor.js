// (El visor también lo usan otros módulos: con «bucket» y «grupo» en cada documento, por ejemplo Hospital › Documentos de ingreso.)
// Créditos Cooperativa: todos los documentos de cada asociado, solicitud o crédito y visor para verlos sin salir de la pantalla.
//   C.leerDocumentos: documentos del asociado con el código de su solicitud y crédito, y el evento o recibo que respaldan.
//   C.expediente: paletas Todos, Papelería, Respaldos, Otros del asociado y Pendientes, con la cantidad de cada una.
//   C.verDocumentos: visor con la lista a la izquierda y el documento a la derecha (PDF, imágenes, video y texto; lo demás se descarga).
(function () {
  const C = window.CRE, { esc, fmt, icono, boton, movil } = C;
  const dia = (f) => (f ? fmt.fechaDia(String(f).slice(0, 10)) : '');
  const carpetaDe = (p) => (/MUTUO|INFORNET/.test(p || '') ? 'FINANCIERA' : /PRIVADO|MANDATO|COMPRA ?VENTA|CARTA DE|ARRENDAMIENTO/.test(p || '') ? 'CONFIDENCIAL' : 'COOPERATIVA');
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';

  C.leerDocumentos = async (ctx, asociado) => (await C.leerTodo(() => ctx.sb.from('cre_documentos')
    .select('*, cre_creditos(codigo), cre_solicitudes(codigo), cre_eventos(evento, fecha, descripcion), cre_recibos(serie, numero)').eq('asociado_id', asociado).order('id')))
    .map(({ cre_creditos: c, cre_solicitudes: s, cre_eventos: e, cre_recibos: r, ...x }) => ({ ...x, credito: c?.codigo || '', solicitud: s?.codigo || '', evento: e, recibo: r ? `${r.serie}-${r.numero}` : '' }));
  const dueno = (x) => x.credito || x.solicitud || '';
  const respalda = (x) => (x.evento ? `${x.evento.evento} · ${dia(x.evento.fecha)}` : x.recibo);
  const esRespaldo = (x) => !!(x.evento_id || x.recibo_id);
  C.cuantos = (n) => (n ? ` <span class="cre-cta notranslate">${n}</span>` : '');

  // s: { docs, ed, propio(x): es de este elemento, faltan: mostrar la papelería pendiente }
  C.expediente = (caja, B, s) => {
    const mios = s.docs.filter(s.propio).sort((a, b) => esRespaldo(a) - esRespaldo(b) || a.id - b.id), otros = s.docs.filter((x) => !s.propio(x));
    const hay = new Set([...mios, ...otros.filter((x) => !x.credito_id && !x.solicitud_id)].map((x) => x.papeleria));
    const faltan = s.faltan === false ? [] : B.nombres('PAPELERÍA').filter((p) => p !== 'OTROS' && !/^RESPALDO/.test(p) && !hay.has(p)).map((p) => ({ id: `f-${p}`, falta: true, papeleria: p, carpeta: carpetaDe(p) }));
    const G = { todos: ['Todos', mios], expediente: ['Papelería', mios.filter((x) => !esRespaldo(x))], respaldos: ['Respaldos', mios.filter(esRespaldo)], otros: ['Otros del asociado', otros], faltan: ['Pendientes', faltan] };
    if (!G[C._exf]?.[1].length) C._exf = 'todos';
    caja.classList.add('cre-exp');
    caja.innerHTML = `<div class="cre-exp-b"><div class="cre-chips" role="group" aria-label="Documentos">${Object.entries(G).filter(([k, [, xs]]) => k === 'todos' || xs.length).map(([k, [t, xs]]) => `<button type="button" data-exf="${k}">${t}${C.cuantos(xs.length) || ' <span class="cre-cta">0</span>'}</button>`).join('')}</div><button type="button" class="boton secundario-sm" data-exv>${icono('ti-photo-search')} Ver documentos</button></div><div class="cre-hueco"></div>`;
    const hueco = caja.querySelector('.cre-hueco'), ver = caja.querySelector('[data-exv]'), filas = () => G[C._exf][1];
    const dibujar = () => {
      const xs = filas(), falta = C._exf === 'faltan';
      caja.querySelectorAll('[data-exf]').forEach((b) => { const si = b.dataset.exf === C._exf; b.classList.toggle('activa', si); b.setAttribute('aria-pressed', si); });
      ver.hidden = falta || !xs.length;
      C.tabla(hueco, falta ? [['Papelería', 'texto', (x) => x.papeleria], ['Carpeta', 'texto', (x) => x.carpeta], ['Estado', 'texto', () => 'PENDIENTE', () => C.marca('PENDIENTE')], ['', 'texto', () => '', (x) => (s.ed ? `<button type="button" class="icono-boton" data-a="doc_subir" data-p="${esc(x.papeleria)}" aria-label="Agregar ${esc(x.papeleria)}" title="Agregar">${icono('ti-upload')}</button>` : '')]]
        : [['Papelería', 'texto', (x) => x.papeleria || x.carpeta], ['Documento', 'texto', (x) => x.nombre, (x) => `<button type="button" class="rp-enlace" data-exd="${x.id}" title="${esc(x.nombre)}">${esc(x.nombre)}</button>`], ['Solicitud', 'texto', (x) => x.solicitud], ['Crédito', 'texto', (x) => x.credito], ['Respalda', 'texto', respalda], ['Carpeta', 'texto', (x) => x.carpeta], ['Agregado', 'texto', (x) => dia(x.creado_en)],
          ['', 'texto', () => '', (x) => `<button type="button" class="icono-boton" data-exd="${x.id}" aria-label="Ver" title="Ver">${icono('ti-eye')}</button>${s.ed && s.foto !== false && /^image\//.test(x.tipo || '') ? `<button type="button" class="icono-boton" data-a="doc_foto" data-i="${x.id}" aria-label="Usar como fotografía del asociado" title="Usar como fotografía del asociado">${icono('ti-user-square')}</button>` : ''}${s.ed && !x.evento_id ? `<button type="button" class="icono-boton rp-peligro" data-a="doc_quitar" data-i="${x.id}" aria-label="Quitar" title="Quitar">${icono('ti-trash')}</button>` : ''}`]],
      xs, { vacio: 'Sin documentos.' });
    };
    caja.onclick = (e) => {
      const f = e.target.closest('[data-exf]'); if (f) { C._exf = f.dataset.exf; return dibujar(); }
      if (e.target.closest('[data-exv]')) return C.verDocumentos(s.sb, filas());
      const d = e.target.closest('[data-exd]'); if (d) C.verDocumentos(s.sb, filas(), Number(d.dataset.exd));
    };
    dibujar();
  };

  // ---------------- Visor ----------------
  const urls = new Map();
  async function firmada(sb, ruta, bucket = 'creditos') {
    if (!(urls.get(ruta)?.hasta > Date.now())) { const r = await sb.storage.from(bucket).createSignedUrl(ruta, 3600); if (r.error) throw r.error; urls.set(ruta, { url: r.data.signedUrl, hasta: Date.now() + 3000000 }); }
    return urls.get(ruta).url;
  }
  const claseDe = (x) => { const t = x.tipo || ''; return /^image\//.test(t) ? 'imagen' : t === 'application/pdf' ? 'pdf' : /^video\//.test(t) ? 'video' : /^text\/plain/.test(t) ? 'texto' : 'otro'; };
  const ICO = { imagen: 'ti-photo', pdf: 'ti-file-type-pdf', video: 'ti-video', texto: 'ti-file-text', otro: 'ti-file-download' };
  // Los teléfonos no muestran el PDF dentro de la página: se dibuja hoja por hoja.
  async function hojas(caja, url, vigente) {
    const pdfjs = await import(`${PDFJS}pdf.min.mjs`); pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`;
    const pdf = await pdfjs.getDocument({ url }).promise; if (!vigente()) return pdf.destroy();
    caja.innerHTML = '<div class="cre-vis-hojas"></div>'; const div = caja.firstElementChild;
    for (let i = 1; i <= pdf.numPages && vigente(); i++) {
      const p = await pdf.getPage(i), v = p.getViewport({ scale: 1 }), e = Math.min(2, (div.clientWidth * Math.min(2, devicePixelRatio || 1)) / v.width), w = p.getViewport({ scale: e }), c = document.createElement('canvas');
      c.width = w.width; c.height = w.height; div.appendChild(c); await p.render({ canvasContext: c.getContext('2d'), viewport: w }).promise;
    }
    pdf.destroy();
  }
  C.verDocumentos = (sb, docs, id) => {
    const xs = docs.filter((x) => x?.ruta); if (!xs.length) return;
    let i = Math.max(0, xs.findIndex((x) => x.id === id)), turno = 0;
    const foco = document.activeElement, velo = document.createElement('div'); velo.className = 'modal-velo cre-velo cre-vis-velo';
    let grupo = null;
    const items = xs.map((x, n) => { const g = x.grupo || dueno(x), cab = g !== grupo ? `<h4>${x.grupo ? esc(x.grupo) : g ? `<span>${x.credito ? 'Crédito' : 'Solicitud'}</span> ${esc(g)}` : 'Expediente del asociado'}</h4>` : ''; grupo = g; return `${cab}<button type="button" data-n="${n}">${icono(ICO[claseDe(x)])}<span><b>${esc(x.nombre)}</b><small>${esc(respalda(x) || x.papeleria || x.carpeta || '')}</small></span></button>`; }).join('');
    velo.innerHTML = `<section class="modal cre-vis" role="dialog" aria-modal="true" aria-label="Documentos"><header class="modal-cab"><div class="modal-titulo"><h2></h2><small></small></div><span class="cre-vis-n notranslate"></span>
      <button type="button" class="icono-boton" data-v="-1" aria-label="Documento anterior" title="Anterior">${icono('ti-chevron-left')}</button><button type="button" class="icono-boton" data-v="1" aria-label="Documento siguiente" title="Siguiente">${icono('ti-chevron-right')}</button><button type="button" class="icono-boton" data-v="bajar" aria-label="Descargar" title="Descargar">${icono('ti-download')}</button><button type="button" class="icono-boton" data-v="abrir" aria-label="Abrir en otra pestaña" title="Abrir en otra pestaña">${icono('ti-external-link')}</button><button type="button" class="icono-boton" data-v="cerrar" aria-label="Cerrar" title="Cerrar">${icono('ti-x')}</button></header>
      <div class="cre-vis-c"><nav aria-label="Lista de documentos">${items}</nav><div class="cre-vis-d"></div></div></section>`;
    const $ = (q) => velo.querySelector(q), lienzo = $('.cre-vis-d');
    const cerrar = () => { turno = -1; document.removeEventListener('keydown', teclas, true); velo.remove(); if (foco?.isConnected) foco.focus(); };
    const ir = (n) => { if (n >= 0 && n < xs.length) { i = n; mostrar(); } };
    async function descargar(x) { const ext = x.ruta.split('.').pop(), r = await sb.storage.from(x.bucket || 'creditos').createSignedUrl(x.ruta, 600, { download: /\.\w{2,4}$/.test(x.nombre) ? x.nombre : `${x.nombre}.${ext}` }); if (r.error) throw r.error; window.location.assign(r.data.signedUrl); }
    async function mostrar() {
      const x = xs[i], t = ++turno, k = claseDe(x), vigente = () => t === turno;
      $('h2').textContent = x.nombre; $('.modal-titulo small').textContent = [x.papeleria, x.solicitud && `Solicitud ${x.solicitud}`, x.credito && `Crédito ${x.credito}`, respalda(x), dia(x.creado_en)].filter(Boolean).join(' · ');
      $('.cre-vis-n').textContent = `${i + 1} / ${xs.length}`; $('[data-v="-1"]').disabled = !i; $('[data-v="1"]').disabled = i === xs.length - 1;
      velo.querySelectorAll('nav button').forEach((b, n) => { b.classList.toggle('actual', n === i); if (n === i) { b.setAttribute('aria-current', 'true'); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else b.removeAttribute('aria-current'); });
      lienzo.className = `cre-vis-d ${k}`; lienzo.innerHTML = '<p class="tk-vacio">Cargando…</p>';
      const falla = () => { if (vigente()) lienzo.innerHTML = `<p class="tk-vacio">${icono('ti-file-alert')} No se pudo mostrar el documento. ${boton('', 'Descargar', 'ti-download').replace('data-a=""', 'data-v="bajar"')}</p>`; };
      try {
        if (k === 'otro') { lienzo.innerHTML = `<p class="tk-vacio">${icono('ti-file-download')} Este tipo de archivo se abre con su programa. ${boton('', 'Descargar', 'ti-download').replace('data-a=""', 'data-v="bajar"')}</p>`; return; }
        const url = await firmada(sb, x.ruta, x.bucket); if (!vigente()) return;
        if (k === 'pdf' && (movil() || navigator.pdfViewerEnabled === false)) return await hojas(lienzo, url, vigente);
        const el = document.createElement(k === 'imagen' ? 'img' : k === 'video' ? 'video' : 'iframe');
        if (k === 'imagen') { el.alt = x.nombre; el.title = 'Clic para ampliar'; el.onclick = () => lienzo.classList.toggle('grande'); } else if (k === 'video') el.controls = true; else el.title = x.nombre;
        el.onerror = falla; el.src = url; lienzo.replaceChildren(el);
      } catch { falla(); }
    }
    const teclas = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return cerrar(); }
      if (e.target.tagName !== 'VIDEO' && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); return ir(i + (/Left|Up/.test(e.key) ? -1 : 1)); }
      if (e.key !== 'Tab') return; const ys = [...velo.querySelectorAll('button:not(:disabled), video, iframe')];
      if (e.shiftKey && document.activeElement === ys[0]) { e.preventDefault(); ys.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === ys.at(-1)) { e.preventDefault(); ys[0].focus(); }
    };
    velo.addEventListener('click', async (e) => {
      e.stopPropagation(); if (e.target === velo) return cerrar();
      const n = e.target.closest('[data-n]'); if (n) return ir(Number(n.dataset.n));
      const a = e.target.closest('[data-v]')?.dataset.v; if (!a) return;
      if (a === 'cerrar') return cerrar(); if (a === '1' || a === '-1') return ir(i + Number(a));
      try { if (a === 'bajar') await descargar(xs[i]); if (a === 'abrir') await C.abrirDocumento(sb, xs[i]); } catch (x) { C.aviso(C.texto(x)); }
    });
    document.body.appendChild(velo); document.addEventListener('keydown', teclas, true); $('[data-v="cerrar"]').focus(); mostrar();
  };
})();
