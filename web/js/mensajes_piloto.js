// Mensajes de la oficina en el celular del piloto (script 645). Aparecen encima de lo que esté haciendo, sin salir de la página.
//   Lo usan el enlace personal (marcaje.js) y el sistema, si el usuario está ligado a un piloto o ayudante.
(function () {
  const CADA = 8000, ESTILO = `
    .mp { position: fixed; inset: 0; z-index: 2147483000; display: flex; flex-direction: column; gap: 14px; padding: max(22px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom)); background: #0c2340; color: #fff; font: 16px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .mp.eme { background: #a61b1b; } .mp-c { display: flex; align-items: center; gap: 12px; } .mp-c svg { width: 40px; height: 40px; flex: none; }
    .mp-c b { display: block; font-size: 21px; line-height: 1.2; } .mp-c span { font-size: 15px; opacity: .9; }
    .mp-t { flex: 1; min-height: 0; overflow-y: auto; display: flex; } .mp-t p { margin: auto 0; width: 100%; font-size: clamp(25px, 7.4vw, 38px); font-weight: 700; line-height: 1.28; overflow-wrap: anywhere; white-space: pre-line; }
    .mp button { display: block; width: 100%; flex: none; min-height: 58px; margin: 0 auto; padding: 8px 14px; border: 2px solid #fff; border-radius: 16px; background: transparent; color: #fff; font: inherit; font-size: 19px; font-weight: 700; cursor: pointer; }
    .mp button.mp-si { min-height: 84px; background: #fff; color: #0c2340; font-size: 25px; } .mp.eme button.mp-si { color: #a61b1b; } .mp button:focus-visible { outline: 4px solid #ffd666; outline-offset: 2px; }
    .mp-f { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .mp > * { width: 100%; max-width: 560px; margin-inline: auto; }
    .mp-av { position: fixed; z-index: 2147482000; left: 12px; right: 12px; bottom: calc(76px + env(safe-area-inset-bottom)); max-width: 460px; margin: auto; padding: 14px 16px; border: 1px solid #b9c4d4; border-radius: 14px; background: #fff; color: #0c2340; box-shadow: 0 10px 30px rgb(0 0 0 / .25); font: 15px/1.4 system-ui, sans-serif; } .mp-av p { margin: 4px 0 12px; font-size: 14px; } .mp-av button { min-height: 44px; padding: 8px 16px; border: 0; border-radius: 10px; background: #1d5fc2; color: #fff; font: inherit; font-weight: 600; } .mp-av button + button { margin-left: 8px; background: none; color: #0c2340; }
    @media (max-height: 460px) { .mp { gap: 8px; padding-block: 10px; } .mp button.mp-si { min-height: 58px; } .mp button { min-height: 46px; } .mp-t p { font-size: 24px; } }`;
  const hora = (v) => new Date(v).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Guatemala' });
  const nodo = (t, c, texto) => { const e = document.createElement(t); if (c) e.className = c; if (texto != null) e.textContent = texto; return e; };
  // El navegador solo deja sonar después de que la persona tocó la página una vez.
  let audio = null;
  document.addEventListener('pointerdown', () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (_) { /* sin sonido */ } }, { passive: true });
  function sonar(eme) {
    try { navigator.vibrate?.(eme ? [500, 150, 500, 150, 700] : [300]); } catch (_) { /* sin vibración */ }
    if (!audio || audio.state !== 'running') return;
    (eme ? [880, 660, 880, 660] : [660, 880]).forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.28; o.frequency.value = f; o.type = eme ? 'square' : 'sine'; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.27); });
  }
  const callar = () => { try { window.speechSynthesis?.cancel(); } catch (_) { /* sin voz */ } };
  function leerEnVoz(m) {
    if (!window.speechSynthesis) return; callar();
    const u = new SpeechSynthesisUtterance(`${m.prioridad === 'EMERGENCIA' ? 'Mensaje de emergencia' : 'Mensaje de la oficina'}. ${m.texto}`); u.lang = 'es-MX'; u.rate = 0.95; window.speechSynthesis.speak(u);
  }
  const estilo = () => { if (document.getElementById('mp-estilo')) return; const s = nodo('style', '', ESTILO); s.id = 'mp-estilo'; document.head.append(s); };

  // ---------- Avisos con el celular bloqueado (script 646) ----------
  // anotar(datos): guarda o quita este aparato en el servidor. panel: dónde se muestra; sin él aparece una tarjeta flotante.
  function avisosDe({ anotar, panel, destino }) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const puede = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, LUEGO = 'avisos-luego';
    let clave = null, estado = '', nota = '', tarjeta = null, ocupado = false;
    const registro = async () => { await navigator.serviceWorker.register('sw.js'); return navigator.serviceWorker.ready; };
    const deB64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const misma = (s) => { const a = s?.options?.applicationServerKey, b = deB64(clave); if (!s) return false; if (!a) return true; const x = new Uint8Array(a); return x.length === b.length && x.every((n, i) => n === b[i]); };
    async function guardar(s) {
      const j = s.toJSON(); (await caches.open('avisos-piloto')).put('destino', new Response(destino()));
      const d = await anotar({ p_endpoint: s.endpoint, p_p256dh: j.keys.p256dh.replace(/=+$/, ''), p_auth: j.keys.auth.replace(/=+$/, '') }); if (!d?.ok) throw new Error('No se pudo guardar.');
    }
    // Con cada clave se revisa una vez; si ya estaba activo se renueva en el servidor.
    async function revisar(k) {
      if (!k || k === clave) return; clave = k;
      if (!puede) { estado = ios ? 'iphone' : ''; return pintar(); }
      if (Notification.permission === 'denied') { estado = 'bloqueado'; return pintar(); }
      try { const s = await (await navigator.serviceWorker.getRegistration('sw.js'))?.pushManager.getSubscription(); if (s && Notification.permission === 'granted' && misma(s)) { await registro(); await guardar(s); estado = 'activo'; } else estado = 'pedir'; } catch (_) { estado = 'pedir'; }
      pintar();
    }
    async function activar() {
      if (ocupado) return; ocupado = true; nota = ''; pintar();
      try {
        const p = await Notification.requestPermission(); if (p !== 'granted') { estado = p === 'denied' ? 'bloqueado' : 'pedir'; return; }
        const r = await registro(); let s = await r.pushManager.getSubscription(); if (s && !misma(s)) { await s.unsubscribe(); s = null; }
        s = s || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64(clave) }); await guardar(s); estado = 'activo'; if (!panel) { tarjeta?.remove(); tarjeta = null; }
      } catch (_) { nota = 'No se pudieron activar. Revisa tu conexión e inténtalo de nuevo.'; } finally { ocupado = false; pintar(); }
    }
    async function quitar() {
      if (ocupado) return; ocupado = true; nota = ''; pintar();
      try { const s = await (await navigator.serviceWorker.getRegistration('sw.js'))?.pushManager.getSubscription(); if (s) { await anotar({ p_endpoint: s.endpoint, p_quitar: true }); await s.unsubscribe(); } estado = 'pedir'; } catch (_) { nota = 'No se pudieron quitar. Inténtalo de nuevo.'; } finally { ocupado = false; pintar(); }
    }
    const TEXTO = { pedir: ['Recibe los mensajes con el celular bloqueado', 'Te avisamos aunque uses otra aplicación. Puedes quitarlo cuando quieras.', 'Activar avisos', activar], activo: ['Avisos activados', 'Los mensajes de la oficina te llegan aunque el celular esté bloqueado.', 'Quitar avisos', quitar],
      bloqueado: ['Avisos bloqueados', 'Permite las notificaciones de esta página en los ajustes del navegador y ábrela de nuevo.'], iphone: ['Avisos en iPhone', 'En Safari toca Compartir, luego «Agregar a pantalla de inicio», y abre la página desde ese ícono.'] };
    function pintar() {
      const t = TEXTO[estado]; let e = panel;
      if (!panel) {
        let luego = 0; try { luego = Number(localStorage.getItem(LUEGO)) || 0; } catch (_) { /* sin memoria */ }
        if (estado !== 'pedir' || Date.now() < luego) { tarjeta?.remove(); tarjeta = null; return; }
        estilo(); if (!tarjeta) { tarjeta = nodo('div', 'mp-av'); tarjeta.setAttribute('role', 'region'); tarjeta.setAttribute('aria-label', 'Avisos de la oficina'); document.body.append(tarjeta); } e = tarjeta;
      }
      if (!t) { e.hidden = true; return; } e.hidden = false; if (panel) panel.className = `v${estado === 'activo' ? ' on' : ''}`;
      const ps = [nodo('b', '', t[0]), nodo('p', '', nota || t[1])]; ps[1].setAttribute('role', 'status');
      if (t[2]) { const b = nodo('button', '', ocupado ? 'Un momento…' : t[2]); b.type = 'button'; b.disabled = ocupado; b.addEventListener('click', t[3]); ps.push(b); }
      if (!panel && !ocupado) { const b = nodo('button', '', 'Ahora no'); b.type = 'button'; b.addEventListener('click', () => { try { localStorage.setItem(LUEGO, String(Date.now() + 7 * 864e5)); } catch (_) { /* sin memoria */ } tarjeta?.remove(); tarjeta = null; }); ps.push(b); }
      e.replaceChildren(...ps);
    }
    // Las notificaciones de mensajes ya contestados o anulados se quitan de la barra del teléfono.
    async function limpiar(faltan) { if (!puede) return; try { const r = await navigator.serviceWorker.getRegistration('sw.js'); (await r?.getNotifications() || []).forEach((n) => { if (n.data?.id && !faltan.includes(n.data.id)) n.close(); }); } catch (_) { /* sin notificaciones */ } }
    return { revisar, limpiar, cerrar: () => { tarjeta?.remove(); tarjeta = null; } };
  }

  // leer(): { mensajes, clave }, o null si esta persona no recibe (se deja de consultar). responder(id, respuesta). alLeer(lista): para mostrarlos en la página.
  window.MENSAJES_PILOTO = function ({ leer, responder, alLeer, avisos }) {
    let vivo = true, reloj = null, ocupado = false, fallos = 0, caja = null, actual = null, repite = null, lista = [];
    const av = avisos && avisosDe(avisos), alAviso = (e) => { if (e.data?.tipo === 'mensaje-piloto') consultar(); };
    const respondidos = new Map(); // id → respuesta que aún no confirma el servidor
    function cerrar() { clearInterval(repite); callar(); caja?.remove(); caja = null; actual = null; }
    function mostrar(m) {
      cerrar(); actual = m; const eme = m.prioridad === 'EMERGENCIA';
      estilo();
      caja = nodo('div', `mp${eme ? ' eme' : ''}`); caja.setAttribute('role', 'alertdialog'); caja.setAttribute('aria-modal', 'true'); caja.setAttribute('aria-labelledby', 'mp-tit'); caja.setAttribute('aria-describedby', 'mp-txt');
      const c = nodo('div', 'mp-c'), tt = nodo('div'), ti = nodo('b', '', eme ? 'Emergencia' : m.de ? 'Mensaje de un compañero' : 'Mensaje de la oficina'); ti.id = 'mp-tit';
      c.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 16.5v.01"/><path d="M10.4 3.6 2.3 17.1A1.9 1.9 0 0 0 3.9 20h16.2a1.9 1.9 0 0 0 1.6-2.9L13.6 3.6a1.9 1.9 0 0 0-3.2 0z"/></svg>';
      tt.append(ti, nodo('span', '', `De ${m.de || 'la oficina'}, a las ${hora(m.en)}`)); c.append(tt);
      const t = nodo('div', 'mp-t'), p = nodo('p', '', m.texto); p.id = 'mp-txt'; t.append(p);
      const boton = (cls, texto, fn) => { const b = nodo('button', cls, texto); b.type = 'button'; b.addEventListener('click', fn); return b; };
      const si = boton('mp-si', 'Entendido', () => contestar(m, 'ENTENDIDO')), f = nodo('div', 'mp-f'); f.append(...(m.de ? [] : [boton('', 'Llámenme', () => contestar(m, 'LLÁMENME'))]), boton('', 'Escuchar', () => leerEnVoz(m)));
      caja.append(c, t, si, f); document.body.append(caja); caja.tabIndex = -1; caja.focus({ preventScroll: true });
      sonar(eme); if (eme) { setTimeout(() => { if (actual === m) leerEnVoz(m); }, 1300); repite = setInterval(() => { if (!document.hidden && !window.speechSynthesis?.speaking) sonar(true); }, 7000); }
    }
    function contestar(m, r) { respondidos.set(m.id, r); cerrar(); repasar(); enviar(); }
    // La confirmación se reintenta en cada consulta hasta que haya conexión.
    async function enviar() { for (const [id, r] of [...respondidos]) { if (r === true) continue; try { await responder(id, r); if (respondidos.get(id) === r) respondidos.set(id, true); } catch (_) { return; } } }
    function repasar() {
      const faltan = lista.filter((m) => !m.leido && !respondidos.has(m.id));
      if (actual && !faltan.some((m) => m.id === actual.id)) cerrar(); // la oficina lo anuló o ya se leyó en otro aparato
      const sig = faltan.filter((m) => m.prioridad === 'EMERGENCIA').at(-1) || faltan.at(-1);
      if (sig && (!actual || (sig.prioridad === 'EMERGENCIA' && actual.prioridad !== 'EMERGENCIA'))) mostrar(sig);
      av?.limpiar(faltan.map((m) => m.id));
      alLeer?.(lista.map((m) => ({ ...m, leido: m.leido || respondidos.has(m.id) })));
    }
    async function consultar() {
      if (!vivo || ocupado || document.hidden) return; ocupado = true; clearTimeout(reloj);
      try { await enviar(); const d = await leer(); if (!vivo) return; if (!d) return detener(); lista = d.mensajes; fallos = 0; repasar(); av?.revisar(d.clave); } catch (_) { fallos += 1; } finally { ocupado = false; if (vivo) reloj = setTimeout(consultar, fallos > 3 ? 30000 : CADA); }
    }
    const alVolver = () => { if (!document.hidden) consultar(); };
    function detener() { vivo = false; clearTimeout(reloj); cerrar(); av?.cerrar(); navigator.serviceWorker?.removeEventListener('message', alAviso); document.removeEventListener('visibilitychange', alVolver); window.removeEventListener('online', alVolver); }
    document.addEventListener('visibilitychange', alVolver); window.addEventListener('online', alVolver); navigator.serviceWorker?.addEventListener('message', alAviso); consultar();
    return { detener, consultar };
  };

  window.MENSAJES_PILOTO.sonar = sonar;

  // Dentro del sistema: solo si el usuario es piloto o ayudante. En el enlace personal lo inicia marcaje.js.
  if (!window.FIN?.perfil) return;
  // En un celular, quien no está ligado a un piloto recibe lo de la persona de la demo, igual que al marcar (script 647).
  const p_demo = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && innerWidth < 900);
  let quien = null, servicio = null, revisar = 0;
  setInterval(() => {
    const p = window.FIN.perfil(), id = p?.activo ? p.id : null; if (id === quien && !(id && !servicio && p_demo && !document.hidden && Date.now() > revisar)) return;
    quien = id; servicio?.detener(); servicio = null; if (!id) return; revisar = Date.now() + 60000;
    const pedir = async (fn, d) => { let { data, error } = await window.FIN.sb.rpc(fn, p_demo ? { ...d, p_demo } : d); if (p_demo && error?.code === 'PGRST202') ({ data, error } = await window.FIN.sb.rpc(fn, d)); if (error) { if (error.code === 'PGRST202') return null; throw error; } return data; };
    servicio = window.MENSAJES_PILOTO({ leer: async () => { const d = await pedir('dr_mis_mensajes'); if (!d?.ok) servicio = null; return d?.ok ? d : null; }, responder: (m, r) => pedir('dr_mi_mensaje_leido', { p_id: m, p_respuesta: r }),
      avisos: { anotar: (d) => pedir('dr_mis_avisos', d), destino: () => `${location.origin}${location.pathname}#/distribucion/dr-entregas` } });
  }, 2000);
})();
