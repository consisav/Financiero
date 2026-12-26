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
  // leer(): lista de mensajes, o null si esta persona no recibe (se deja de consultar). responder(id, respuesta). alLeer(lista): para mostrarlos en la página.
  window.MENSAJES_PILOTO = function ({ leer, responder, alLeer }) {
    let vivo = true, reloj = null, ocupado = false, fallos = 0, caja = null, actual = null, repite = null, lista = [];
    const respondidos = new Map(); // id → respuesta que aún no confirma el servidor
    function cerrar() { clearInterval(repite); callar(); caja?.remove(); caja = null; actual = null; }
    function mostrar(m) {
      cerrar(); actual = m; const eme = m.prioridad === 'EMERGENCIA';
      if (!document.getElementById('mp-estilo')) { const s = nodo('style', '', ESTILO); s.id = 'mp-estilo'; document.head.append(s); }
      caja = nodo('div', `mp${eme ? ' eme' : ''}`); caja.setAttribute('role', 'alertdialog'); caja.setAttribute('aria-modal', 'true'); caja.setAttribute('aria-labelledby', 'mp-tit'); caja.setAttribute('aria-describedby', 'mp-txt');
      const c = nodo('div', 'mp-c'), tt = nodo('div'), ti = nodo('b', '', eme ? 'Emergencia' : 'Mensaje de la oficina'); ti.id = 'mp-tit';
      c.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 16.5v.01"/><path d="M10.4 3.6 2.3 17.1A1.9 1.9 0 0 0 3.9 20h16.2a1.9 1.9 0 0 0 1.6-2.9L13.6 3.6a1.9 1.9 0 0 0-3.2 0z"/></svg>';
      tt.append(ti, nodo('span', '', `De la oficina, a las ${hora(m.en)}`)); c.append(tt);
      const t = nodo('div', 'mp-t'), p = nodo('p', '', m.texto); p.id = 'mp-txt'; t.append(p);
      const boton = (cls, texto, fn) => { const b = nodo('button', cls, texto); b.type = 'button'; b.addEventListener('click', fn); return b; };
      const si = boton('mp-si', 'Entendido', () => contestar(m, 'ENTENDIDO')), f = nodo('div', 'mp-f'); f.append(boton('', 'Llámenme', () => contestar(m, 'LLÁMENME')), boton('', 'Escuchar', () => leerEnVoz(m)));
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
      alLeer?.(lista.map((m) => ({ ...m, leido: m.leido || respondidos.has(m.id) })));
    }
    async function consultar() {
      if (!vivo || ocupado || document.hidden) return; ocupado = true; clearTimeout(reloj);
      try { await enviar(); const d = await leer(); if (!vivo) return; if (!d) return detener(); lista = d; fallos = 0; repasar(); } catch (_) { fallos += 1; } finally { ocupado = false; if (vivo) reloj = setTimeout(consultar, fallos > 3 ? 30000 : CADA); }
    }
    const alVolver = () => { if (!document.hidden) consultar(); };
    function detener() { vivo = false; clearTimeout(reloj); cerrar(); document.removeEventListener('visibilitychange', alVolver); window.removeEventListener('online', alVolver); }
    document.addEventListener('visibilitychange', alVolver); window.addEventListener('online', alVolver); consultar();
    return { detener, consultar };
  };

  // Dentro del sistema: solo si el usuario es piloto o ayudante. En el enlace personal lo inicia marcaje.js.
  if (!window.FIN?.perfil) return;
  let quien = null, servicio = null;
  setInterval(() => {
    const p = window.FIN.perfil(), id = p?.activo ? p.id : null; if (id === quien) return;
    quien = id; servicio?.detener(); servicio = null; if (!id) return;
    const pedir = async (fn, d) => { const { data, error } = await window.FIN.sb.rpc(fn, d); if (error) { if (error.code === 'PGRST202') return null; throw error; } return data; };
    servicio = window.MENSAJES_PILOTO({ leer: async () => { const d = await pedir('dr_mis_mensajes'); return d?.ok ? d.mensajes : null; }, responder: (m, r) => pedir('dr_mi_mensaje_leido', { p_id: m, p_respuesta: r }) });
  }, 2000);
})();
