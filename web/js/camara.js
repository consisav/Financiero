// Fotografías en todo el sistema: cada botón o campo que acepta imágenes pregunta si se toma la fotografía con la cámara
// (celular, tableta, laptop o computadora con cámara) o si se elige un archivo ya guardado. La fotografía se revisa antes
// de adjuntarla y llega a la pantalla igual que un archivo elegido, así que ninguna pantalla tiene que programarlo.
(function () {
  const LADO = 2400, PESO = 1.9 * 1048576; // la foto se reduce para que suba rápido y quepa en el límite más bajo del sistema (2 MB)
  const movil = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const conImagen = (i) => { const a = (i.accept || '').toLowerCase(); return !a || /image\/(\*|jpeg|jpg)|\.jpe?g/.test(a); };
  // Adjuntos que solo aceptan PDF: la fotografía se guarda como PDF, una hoja por foto. (La DUCA no: su PDF se lee para llenar la póliza.)
  const soloPdf = (i) => /^\s*(application\/pdf|\.pdf)\s*$/i.test(i.accept || '') && !i.hasAttribute('data-duca-archivo');
  const sirve = (i) => !i.hasAttribute('data-sin-camara') && (conImagen(i) || soloPdf(i));
  const boton = (a, icono, t, cls = 'secundario') => `<button type="button" class="boton ${cls}" data-cam="${a}"><i class="ti ${icono}" aria-hidden="true"></i> <span>${t}</span></button>`;
  let directo = null;

  // Entrega los archivos al campo original, como si se hubieran elegido en él.
  function entregar(campo, archivos) {
    if (!archivos.length) return; const d = new DataTransfer(); archivos.forEach((x) => d.items.add(x)); campo.files = d.files;
    campo.dispatchEvent(new Event('input', { bubbles: true })); campo.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function elegir(campo) {
    const c = campo.getAttribute('capture'); campo.removeAttribute('capture'); // para que el teléfono muestre la galería y no solo la cámara
    directo = campo; try { campo.click(); } finally { directo = null; if (c !== null) campo.setAttribute('capture', c); }
  }
  const nombre = () => { const d = new Date(), n = (x) => String(x).padStart(2, '0'); return `foto_${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}_${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}.jpg`; };
  async function aPdf(fotos) {
    const partes = [], pos = [], txt = new TextEncoder(); let n = 0;
    const poner = (x) => { const b = typeof x === 'string' ? txt.encode(x) : x; partes.push(b); n += b.length; };
    const obj = (i, x) => { pos[i] = n; poner(`${i} 0 obj\n${x}`); };
    poner('%PDF-1.4\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    obj(2, `<< /Type /Pages /Count ${fotos.length} /Kids [${fotos.map((_, k) => `${3 + k * 3} 0 R`).join(' ')}] >>\nendobj\n`);
    for (const [k, f] of fotos.entries()) {
      const m = await createImageBitmap(f), w = m.width, h = m.height, b = new Uint8Array(await f.arrayBuffer()), i = 3 + k * 3; m.close();
      const [pw, ph] = w > h ? [792, 612] : [612, 792], e = Math.min((pw - 36) / w, (ph - 36) / h);
      const c = `q ${(w * e).toFixed(2)} 0 0 ${(h * e).toFixed(2)} ${((pw - w * e) / 2).toFixed(2)} ${((ph - h * e) / 2).toFixed(2)} cm /F Do Q`;
      obj(i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /F ${i + 2} 0 R >> >> /Contents ${i + 1} 0 R >>\nendobj\n`);
      obj(i + 1, `<< /Length ${c.length} >>\nstream\n${c}\nendstream\nendobj\n`);
      obj(i + 2, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.length} >>\nstream\n`); poner(b); poner('\nendstream\nendobj\n');
    }
    const x = n; poner(`xref\n0 ${pos.length}\n0000000000 65535 f \n${pos.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${pos.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`);
    return new File(partes, nombre().replace('.jpg', '.pdf'), { type: 'application/pdf' });
  }
  async function aJpg(origen, w, h) {
    const e = Math.min(1, LADO / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * e); c.height = Math.round(h * e);
    c.getContext('2d').drawImage(origen, 0, 0, c.width, c.height); let b = null;
    for (const q of [0.88, 0.75, 0.6, 0.45]) { b = await new Promise((si) => c.toBlob(si, 'image/jpeg', q)); if (!b) throw new Error('Sin imagen'); if (b.size < PESO) break; }
    return new File([b], nombre(), { type: 'image/jpeg' });
  }
  // Teléfonos y tabletas: la cámara propia del equipo da mejor calidad, enfoque y luz.
  function camaraDelEquipo(campo, dlg) {
    const t = document.createElement('input'); t.type = 'file'; t.accept = 'image/*'; t.setAttribute('capture', 'environment'); t.hidden = true; dlg.append(t);
    t.addEventListener('change', async () => {
      const a = t.files?.[0]; if (!a) return; let f = a;
      try { const m = await createImageBitmap(a, { imageOrientation: 'from-image' }); f = await aJpg(m, m.width, m.height); m.close(); } catch { if (soloPdf(campo)) return; /* si no se puede leer, se adjunta tal como llegó */ }
      revisar(campo, dlg, f, () => camaraDelEquipo(campo, dlg));
    });
    directo = t; try { t.click(); } finally { directo = null; }
  }

  // ---------- Ventana ----------
  function abrir(campo) {
    document.querySelector('.cam-dlg')?.remove();
    const dlg = document.createElement('dialog'); dlg.className = 'cam-dlg'; dlg.setAttribute('aria-label', 'Adjuntar imagen'); dlg.fotos = [];
    document.body.append(dlg); inicio(campo, dlg); dlg.showModal();
    dlg.addEventListener('close', () => { dlg.cerrada = true; apagar(dlg); dlg.remove(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) return dlg.close(); const b = e.target.closest('[data-cam]'); if (b) dlg.acciones?.[b.dataset.cam]?.(b); });
  }
  const apagar = (dlg) => { dlg.flujo?.getTracks().forEach((t) => t.stop()); dlg.flujo = null; if (dlg.url) { URL.revokeObjectURL(dlg.url); dlg.url = null; } };
  function pintar(dlg, titulo, cuerpo, pie, acciones) {
    dlg.innerHTML = `<header><i class="ti ti-camera" aria-hidden="true"></i><b>${titulo}</b><button type="button" class="cam-x" data-cam="cerrar" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>${cuerpo}${pie ? `<footer>${pie}</footer>` : ''}`;
    dlg.acciones = { cerrar: () => dlg.close(), ...acciones };
  }
  function inicio(campo, dlg) {
    const pdf = !campo.accept || /pdf|xls|csv|xml|zip/i.test(campo.accept);
    pintar(dlg, 'Adjuntar imagen', `<div class="cam-op"><button type="button" data-cam="tomar"><i class="ti ti-camera" aria-hidden="true"></i><b>Tomar fotografía</b><small>Con la cámara de este equipo</small></button>
      <button type="button" data-cam="elegir"><i class="ti ${pdf ? 'ti-folder-open' : 'ti-photo'}" aria-hidden="true"></i><b>${pdf ? 'Elegir archivo' : 'Elegir imagen'}</b><small>${pdf ? 'Imagen o documento ya guardado' : 'De la galería o de una carpeta'}</small></button></div>`, '',
    { tomar: () => (movil() ? camaraDelEquipo(campo, dlg) : camara(campo, dlg)), elegir: () => { elegir(campo); dlg.close(); } });
  }
  async function camara(campo, dlg, id = null) {
    apagar(dlg);
    pintar(dlg, 'Tomar fotografía', '<div class="cam-v"><video autoplay playsinline muted></video><p role="status">Encendiendo la cámara…</p></div>', '', {});
    const aviso = (t) => pintar(dlg, 'Tomar fotografía', `<p class="cam-n" role="alert"><i class="ti ti-camera-off" aria-hidden="true"></i> <span>${t}</span></p>`, `${boton('elegir', 'ti-folder-open', 'Elegir archivo')}${boton('otra', 'ti-refresh', 'Intentar de nuevo', 'primario')}`, { elegir: () => { elegir(campo); dlg.close(); }, otra: () => camara(campo, dlg) });
    if (!navigator.mediaDevices?.getUserMedia) return aviso('Este navegador no permite usar la cámara. Abre el sistema con https en Edge, Chrome o Safari.');
    let flujo;
    try { flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1920 }, height: { ideal: 1080 }, ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'environment' } }) } }); } catch (e) {
      return dlg.cerrada ? null : aviso({ NotAllowedError: 'Permite el uso de la cámara en el navegador para tomar la fotografía.', NotFoundError: 'No se encontró una cámara en este equipo.', NotReadableError: 'Otro programa está usando la cámara: ciérralo e intenta de nuevo.' }[e.name] || 'No se pudo encender la cámara.');
    }
    if (dlg.cerrada) return flujo.getTracks().forEach((t) => t.stop());
    dlg.flujo = flujo; const v = dlg.querySelector('video'); v.srcObject = flujo; await v.play().catch(() => {}); dlg.querySelector('[role=status]')?.remove();
    const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((x) => x.kind === 'videoinput'), usa = flujo.getVideoTracks()[0]?.getSettings().deviceId;
    if (dlg.cerrada) return;
    dlg.insertAdjacentHTML('beforeend', `<footer>${cams.length > 1 ? boton('cambiar', 'ti-camera-rotate', 'Cambiar cámara') : ''}${boton('disparar', 'ti-camera', 'Tomar fotografía', 'primario')}</footer>`);
    dlg.acciones.cambiar = () => camara(campo, dlg, cams[(cams.findIndex((x) => x.deviceId === usa) + 1) % cams.length].deviceId);
    dlg.acciones.disparar = async () => { if (!v.videoWidth) return; const f = await aJpg(v, v.videoWidth, v.videoHeight); revisar(campo, dlg, f, () => camara(campo, dlg, usa)); };
    dlg.querySelector('[data-cam=disparar]').focus();
  }
  function revisar(campo, dlg, foto, repetir) {
    apagar(dlg); dlg.url = URL.createObjectURL(foto); const n = dlg.fotos.length;
    pintar(dlg, n ? `Fotografía ${n + 1}` : 'Revisa la fotografía', `<div class="cam-v"><img src="${dlg.url}" alt="Fotografía tomada"></div>`,
      `${boton('repetir', 'ti-refresh', 'Repetir')}${campo.multiple || soloPdf(campo) ? boton('otra', 'ti-camera-plus', 'Tomar otra') : ''}${boton('usar', 'ti-paperclip', 'Adjuntar fotografía', 'primario')}`,
      { repetir, otra: () => { dlg.fotos.push(foto); repetir(); }, usar: async () => { const fs = [...dlg.fotos, foto], ar = soloPdf(campo) ? [await aPdf(fs)] : fs; dlg.close(); entregar(campo, ar); } });
    dlg.querySelector('[data-cam=usar]').focus();
  }

  document.addEventListener('click', (e) => {
    const i = e.target; if (!(i instanceof HTMLInputElement) || i.type !== 'file' || i === directo || i.disabled || !sirve(i)) return;
    e.preventDefault(); e.stopImmediatePropagation(); abrir(i);
  }, true);
  // Campos creados al momento, que aún no están en la página.
  const clic = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { return this.type === 'file' && !this.isConnected && this !== directo && sirve(this) ? abrir(this) : clic.call(this); };
  window.CAMARA = { abrir };
})();
