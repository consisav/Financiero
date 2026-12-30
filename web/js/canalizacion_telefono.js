// Canalización Clientes: softphone de la central telefónica simulada (script 720). Cada celular o computadora es una
// extensión. Tablero de canales, historial y configuración: canalizacion_central.js. Voz y tonos: canalizacion_voz.js.
(function () {
  const C = window.CAN, VOZ = window.VOZ, { S, sb, $, esc, icono, boton, ok, aviso, texto, intentar, de } = C;
  const rpc = async (f, p) => ok(await sb.rpc(f, p)), K = 'can.telefono';
  const T = { on: false, loc: null, emp: '', disp: crypto.randomUUID(), ext: null, dat: null, act: null, entra: null, ultima: null, abierto: false, pasa: false, marca: '', yo: null, falla: '', oculta: new Set(), rpc };
  let rtExt = null, rtAct = null, ciclo = 0, corriendo = false, otra = false, notif = null, firma = '';
  const caja = document.createElement('section'); caja.id = 'softphone'; caja.className = 'soft'; caja.setAttribute('aria-label', 'Teléfono'); caja.hidden = true; document.body.append(caja);
  const escuchar = (tema) => sb.channel(`tel:${tema}`).on('broadcast', { event: 'cambio' }, () => latir()).subscribe();
  const guardado = (v) => { try { if (v === undefined) return localStorage.getItem(K) || ''; if (v) localStorage.setItem(K, v); else localStorage.removeItem(K); } catch (_) { /* sin almacenamiento */ } return ''; };
  const enCentral = () => { if (C.ruta() === 'central') C.rutear(); };
  const callar = () => { VOZ.tono(null); notif?.close(); notif = null; };

  // Llamadas por WhatsApp (script 722): la Edge Function habla con Meta.
  async function wa(accion, body) {
    const { data, error } = await sb.functions.invoke('canalizacion-whatsapp', { body: { accion, ...body } });
    if (error) { const d = await error.context?.json?.().catch(() => null); throw new Error(d?.error || 'No se pudo comunicar con WhatsApp. Inténtalo de nuevo.'); } if (data?.error) throw new Error(data.error); return data;
  }
  async function conectar(loc = S.loc, callado = false) {
    if (T.act) { aviso('Termina la llamada antes de cambiar de empresa'); return; }
    if (!callado) { VOZ.audio(); VOZ.soltar(await VOZ.microfono()); if (window.Notification?.permission === 'default') Notification.requestPermission().catch(() => {}); }
    if (T.on) await desconectar(true);
    T.ext = await rpc('can_tel_conectar', { p_loc: loc });
    Object.assign(T, { on: true, loc, yo: S.perfil.id, emp: S.empresas.find((e) => e.id === loc)?.codigo || '', abierto: !callado && window.innerWidth > 860, dat: null, falla: '' });
    guardado(`${S.perfil.id}|${loc}`); rtExt = escuchar(T.ext.tema); pintar(); latir(); enCentral(); if (!callado) aviso(`Teléfono conectado: extensión ${T.ext.numero}`);
  }
  async function desconectar(cambio) {
    if (T.act) await colgar(); const loc = T.loc; T.on = false; VOZ.olvida(ciclo); callar(); if (rtExt) sb.removeChannel(rtExt); rtExt = null; T.dat = null; T.entra = null; pintar(); if (!cambio) guardado('');
    if (loc) await rpc('can_tel_ajustar', { p_loc: loc, p: { salir: true } }).catch(() => {});
  }

  // Consulta la central: cada 5 segundos en reposo, más seguido al conectar una llamada y de inmediato al recibir un aviso.
  async function latir() {
    if (!T.on) return; if (corriendo) { otra = true; return; } corriendo = true; VOZ.olvida(ciclo);
    try { const d = await rpc('can_tel_latido', { p_loc: T.loc, p_disp: T.disp }); if (T.on) { T.dat = d; T.falla = ''; await procesar(d); } } catch (e) { console.error(e); T.falla = texto(e); if (/no permite/.test(T.falla)) { T.on = false; callar(); } pintar(); }
    corriendo = false; VOZ.olvida(ciclo); if (!T.on) return; if (otra) { otra = false; latir(); return; }
    ciclo = VOZ.luego(latir, T.act ? (T.act.voz === 'connected' && T.act.estado === 'EN_CURSO' ? 4000 : 1200) : T.entra ? 2000 : 5000);
  }
  async function procesar(d) {
    const a = T.act;
    if (a) {
      if (!a.id || a.preparando) return; const m = d.mia;
      if (!m || m.id !== a.id) { terminar(a.contestada ? 'Llamada terminada' : 'No contestaron'); return; }
      Object.assign(a, { rol: m.rol, estado: m.estado, con: m.con || a.con, canal: m.canal, contacto: m.contacto_id, trato: m.trato_id, opcion: m.opcion, contestada: m.contestada_en });
      if (m.rol === 'ORIGEN') {
        if (m.ronda > a.ronda) { Object.assign(a, { ronda: m.ronda, aceptada: false, enEspera: false }); await enlazar(a); } else if (m.respuesta && !a.aceptada && a.enlace) { a.aceptada = true; await a.enlace.aceptar(m.respuesta); }
      } else if (m.oferta && m.ronda > a.ronda) { a.ronda = m.ronda; a.enEspera = false; await enlazar(a, m.oferta); }
      automatica(a); if (T.act === a) VOZ.tono(a.estado !== 'EN_CURSO' ? 'llamando' : a.enEspera ? 'espera' : null);
    } else {
      T.entra = (d.entrantes || []).find((x) => !T.oculta.has(x.id)) || null;
      if (!T.entra) { if (notif || !T.ultima) callar(); } else {
        VOZ.tono('timbre');
        if (document.hidden && !notif && window.Notification?.permission === 'granted') try { notif = new Notification(`Llamada de ${T.entra.de || 'un visitante'}`, { body: T.entra.opcion || 'Central telefónica', icon: 'img/icono-192.png', tag: 'can-tel', requireInteraction: true }); notif.onclick = () => { window.focus(); notif?.close(); }; } catch (_) { /* Android solo las permite en aplicaciones instaladas */ }
      }
    }
    pintar();
  }
  async function enlazar(a, oferta) {
    a.enlace?.cerrar(); a.voz = 'new'; a.meGraban = false; const r = a.ronda;
    a.enlace = new VOZ.Enlace(T.ext.ice, a.mic, {
      red: a.wa ? null : sb, soloVoz: !!a.wa,
      alEstado: (e) => {
        if (T.act !== a || a.ronda !== r) return; a.voz = e;
        if (e === 'connected') { a.fallos = 0; if (a.espera) a.enlace.dato({ espera: true }); if (a.graba) a.enlace.dato({ graba: true }); else automatica(a); }
        if (e === 'failed' && a.rol === 'ORIGEN') { a.fallos = (a.fallos || 0) + 1; if (a.fallos <= 3 && !a.wa) { a.ronda += 1; a.aceptada = false; enlazar(a).catch((x) => console.error(x)); } }
        if (e === 'disconnected') latir(); pintar();
      },
      alDato: (x) => { if (T.act === a && 'graba' in x) { if (x.graba && !a.meGraban) VOZ.pitido(); a.meGraban = !!x.graba; pintar(); } if (T.act === a && 'espera' in x) { a.enEspera = !!x.espera; VOZ.tono(a.enEspera ? 'espera' : null); pintar(); } }
    });
    a.enlace.oir(!a.espera); if (a.graba) a.enlace.grabar(a.graba.rec.mezcla); const sdp = oferta ? await a.enlace.responder(oferta) : await a.enlace.ofrecer();
    if (T.act !== a || a.ronda !== r) return; if (a.wa) await wa('llamar', { id: a.id, disp: T.disp, sdp }); else await rpc('can_tel_senal', { p_id: a.id, p_disp: T.disp, p_ronda: r, p_sdp: sdp });
  }
  async function iniciar(a, abrir) {
    if (T.act) return; Object.assign(a, { ronda: a.rol === 'ORIGEN' ? 1 : 0, voz: 'new', preparando: true, estado: 'TIMBRANDO' }); T.act = a; T.entra = null; T.ultima = null; T.pasa = false; callar(); pintar();
    try {
      const [mic, ext, modo] = await Promise.all([VOZ.microfono(), rpc('can_tel_conectar', { p_loc: T.loc }), rpc('can_grab_modo', { p_loc: T.loc }).catch((e) => { console.error(e); return 'NO'; })]); a.mic = mic; a.modo = VOZ.formato() ? modo : 'NO'; T.ext = ext; const d = await abrir(); if (d.error) throw Object.assign(new Error(d.error), { ocupado: /ocupad/.test(d.error) });
      a.id = d.id; if (d.token) rtAct = escuchar(d.token); if (d.con) a.con = d.con; if (d.canal) a.canal = d.canal; VOZ.despierta(true);
      if (a.colgada) { await rpc('can_tel_colgar', { p_id: a.id, p_disp: T.disp }); limpiarAct(a); return; }
      if (a.rol === 'ORIGEN') { VOZ.tono('llamando'); await enlazar(a); }
    } catch (e) { if (a.id) await rpc('can_tel_colgar', { p_id: a.id, p_disp: T.disp }).catch(() => {}); limpiarAct(a); VOZ.tono(e.ocupado ? 'ocupado' : null); aviso(texto(e)); } finally { a.preparando = false; pintar(); latir(); }
  }
  function llamar(n) {
    n = Number(n); if (!T.on) { aviso('Primero conecta tu teléfono'); return; } if (!n) { aviso('Marca una extensión'); return; } T.marca = '';
    iniciar({ rol: 'ORIGEN', con: `Extensión ${n}` }, () => rpc('can_tel_llamar', { p_loc: T.loc, p_disp: T.disp, p_numero: n }));
  }
  function contestar() { const x = T.entra; if (x) iniciar({ rol: 'DESTINO', tipo: x.tipo, con: x.de, canal: x.canal, opcion: x.opcion }, () => rpc('can_tel_contestar', { p_id: x.id, p_disp: T.disp })); }
  // A un contacto ({ contacto, trato }) o a alguien del equipo ({ perfil, telefono }).
  const llamarWa = (destino, con) => iniciar({ rol: 'ORIGEN', con, wa: true }, () => rpc('can_wa_iniciar', { p_loc: T.loc, p_disp: T.disp, p: destino }));
  function limpiarAct(a) { pararGrab(a); a.enlace?.cerrar(); VOZ.soltar(a.mic); if (rtAct) sb.removeChannel(rtAct); rtAct = null; if (T.act === a) T.act = null; VOZ.despierta(false); }
  function terminar(m, propia) {
    const a = T.act; if (!a) return; callar(); limpiarAct(a); if (a.wa && a.id && !propia) wa('colgar', { id: a.id, disp: T.disp }).catch((e) => console.error(e)); const u = { m, con: a.con, dur: a.contestada ? VOZ.reloj(a.contestada) : '', contacto: a.contacto, trato: a.trato, dir: a.rol === 'DESTINO' ? 'ENTRANTE' : 'SALIENTE' }; T.ultima = u; if (!propia) VOZ.tono('ocupado'); pintar();
    if (!u.contacto) setTimeout(() => { if (T.ultima === u) { T.ultima = null; pintar(); } }, 5000); else C.cargar('contactos', 'tratos', 'pendientes').then(pintar).catch(() => {});
  }
  async function colgar() {
    const a = T.act; if (!a) return; if (!a.id) { a.colgada = true; return; } const id = a.id; terminar(a.contestada ? 'Llamada terminada' : 'Llamada cancelada', true);
    await rpc('can_tel_colgar', { p_id: id, p_disp: T.disp }).catch((e) => console.error(e)); if (a.wa) wa('colgar', { id, disp: T.disp }).catch((e) => console.error(e)); latir();
  }
  async function transferir(n) {
    const a = T.act; await rpc('can_tel_transferir', { p_id: a.id, p_disp: T.disp, p_numero: Number(n) }); if (T.act === a) terminar('Llamada transferida', true); latir();
  }
  function micro(a) { a.mic?.getAudioTracks().forEach((t) => { t.enabled = !a.mudo && !a.espera; }); pintar(); }

  // ---------- Grabación (script 724) ----------
  // Graba este navegador y sube el audio al terminar. Si falla la subida se reintenta mientras la página siga abierta.
  const subir = []; let subiendo = false;
  async function enviarGrab() {
    if (subiendo || !subir.length) return; subiendo = true; const g = subir[0];
    try {
      const { error } = await sb.storage.from('canalizacion-llamadas').upload(g.ruta, g.audio, { contentType: g.audio.type }); if (error && !/exist|duplicate/i.test(error.message)) throw error;
      await rpc('can_grab_cerrar', { p_id: g.id, p_segundos: g.segundos }); subir.shift(); g.fallo = 0; aviso('Grabación guardada en Llamadas'); if (!$('dialogo').open) enCentral();
    } catch (e) { console.error(e); g.fallo = (g.fallo || 0) + 1; if (g.fallo === 1) aviso('La grabación no se pudo guardar todavía. No cierres esta página: se intentará de nuevo.'); VOZ.luego(enviarGrab, Math.min(60000, g.fallo * 5000)); subiendo = false; return; }
    subiendo = false; enviarGrab();
  }
  async function pararGrab(a) {
    const g = a.graba; if (!g) return; a.graba = null; VOZ.olvida(g.tope); if (T.act === a) a.enlace?.dato({ graba: false }); T.cerrando = (T.cerrando || 0) + 1;
    try { const r = await g.rec.parar(); if (r.audio.size) { subir.push({ id: g.id, ruta: g.ruta, ...r }); enviarGrab(); } } catch (e) { console.error(e); aviso('No se pudo guardar la grabación'); } finally { T.cerrando -= 1; }
  }
  async function grabar(a) {
    if (a.graba || a.pidiendo || a.modo === 'NO' || T.act !== a) return; a.pidiendo = true;
    try {
      const d = await rpc('can_grab_iniciar', { p_id: a.id, p_disp: T.disp, p_tipo: VOZ.formato()[1] }); if (T.act !== a) return;
      const rec = VOZ.grabadora(a.mic); a.graba = { ...d, rec, tope: VOZ.luego(() => { if (T.act === a) { aviso('La grabación llegó a tres horas y se guardó'); pararGrab(a); pintar(); } }, 108e5) }; a.enlace.grabar(rec.mezcla); a.enlace.dato({ graba: true }); VOZ.pitido();
    } finally { a.pidiendo = false; pintar(); }
  }
  // En automático graba un solo lado: quien llama entre extensiones, o quien atiende al visitante de la web.
  function automatica(a) { if (a.modo === 'AUTO' && !a.wa && !a.auto && a.estado === 'EN_CURSO' && a.voz === 'connected' && (a.rol === 'ORIGEN' || a.tipo === 'WEB')) { a.auto = true; grabar(a).catch((e) => { console.error(e); aviso(texto(e)); }); } }
  // WhatsApp no muestra ningún aviso a la otra persona: hay que decírselo antes.
  function botonGrabar() {
    const a = T.act; if (!a) return; if (a.graba) { pararGrab(a); pintar(); return; }
    if (a.wa) C.confirmar('Grabar la llamada', `WhatsApp no le avisa a ${a.con || 'la otra persona'}. Dile que la llamada se va a grabar y espera su respuesta.`, 'Aceptó, grabar', () => grabar(a)); else intentar(() => grabar(a));
  }

  // ---------- Teléfono en pantalla ----------
  const EST = { LIBRE: ['c-verde', 'Libre'], OCUPADA: ['c-rojo', 'Ocupada'], NO_MOLESTAR: ['c-ambar', 'No molestar'], DESCONECTADA: ['c-pizarra', 'Sin conexión'] };
  const red = (a) => (a.estado === 'COLA' ? 'En cola…' : a.estado !== 'EN_CURSO' ? 'Timbrando…' : a.voz === 'connected' ? (a.enEspera ? 'Te pusieron en espera' : a.espera ? 'En espera' : VOZ.reloj(a.contestada)) : VOZ.bloqueada(a.voz, a.fallos, a.contestada) ? 'La voz no pasa entre sus redes' : 'Conectando la voz…');
  const tecla = (k, i, t, p, a) => `<button type="button" data-a="${k}" aria-pressed="${!!p}" ${a.estado === 'EN_CURSO' ? '' : 'disabled'}>${icono(i)}<span>${t}</span></button>`;
  function htmlLlamada(a) {
    const c = a.contacto && de('contactos', a.contacto), otros = (T.dat?.personas || []).filter((p) => p.id !== T.yo && p.estado === 'LIBRE');
    return `<div class="soft-quien"><b>${esc(a.con || 'Llamando')}</b><small>${esc([a.wa ? 'Por WhatsApp' : a.opcion, c?.telefono, a.canal && `Canal ${a.canal}`].filter(Boolean).join(' · '))}</small><span id="soft-red" role="status"></span>${a.graba || a.meGraban ? `<em class="et c-rojo" role="status">${icono('player-record')} ${a.graba ? 'Grabando' : 'Esta llamada se está grabando'}</em>` : ''}</div><p id="soft-ayuda" class="lleno" hidden>Revisen su internet, recarguen la página en los dos equipos y vuelvan a llamar.</p>`
      + (T.pasa && a.estado === 'EN_CURSO' ? `<div class="soft-lista">${otros.map((p) => `<button type="button" data-a="tel-pasar" data-n="${p.numero}"><b>${p.numero}</b> <span>${esc(p.nombre)}</span></button>`).join('') || '<p class="suave">No hay otra extensión libre.</p>'}</div>${boton('tel-pasa', 'arrow-left', 'Regresar', {}, 'chico')}`
        : `<div class="soft-teclas">${tecla('tel-mudo', a.mudo ? 'microphone-off' : 'microphone', a.mudo ? 'Hablar' : 'Silenciar', a.mudo, a)}${tecla('tel-espera', a.espera ? 'player-play' : 'player-pause', a.espera ? 'Retomar' : 'Espera', a.espera, a)}${a.wa ? '' : tecla('tel-pasa', 'phone-outgoing', 'Transferir', false, a)}${a.modo && a.modo !== 'NO' ? tecla('tel-grabar', a.graba ? 'player-stop' : 'player-record', a.graba ? 'Detener' : 'Grabar', a.graba, a) : ''}</div>${a.trato && de('tratos', a.trato) ? boton('ficha', 'external-link', 'Ver ficha', { id: a.trato }) : ''}`)
      + boton('tel-colgar', 'phone-off', 'Colgar', {}, 'cuelga');
  }
  function htmlReposo() {
    const ps = (T.dat?.personas || []).filter((p) => p.id !== T.yo);
    return `<div class="soft-marca"><input id="soft-num" inputmode="numeric" maxlength="4" placeholder="Extensión" aria-label="Extensión" value="${esc(T.marca)}"><button type="button" class="b icono" data-a="tel-borra" aria-label="Borrar">${icono('backspace')}</button></div>
      <div class="soft-num">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-a="tel-tecla" data-n="${n}">${n}</button>`).join('')}<span></span><button type="button" data-a="tel-tecla" data-n="0">0</button><button type="button" class="atiende" data-a="tel-marcar" aria-label="Llamar">${icono('phone')}</button></div>
      <div class="soft-lista">${ps.map((p) => `<button type="button" data-a="tel-llamar" data-n="${p.numero}" ${p.estado === 'LIBRE' ? '' : 'disabled'}><b>${p.numero}</b> <span>${esc(p.nombre)}</span> <em class="et ${EST[p.estado][0]}">${EST[p.estado][1]}</em></button>`).join('') || '<p class="suave">Cuando otra persona conecte su teléfono aparecerá aquí.</p>'}</div>
      <label class="casilla"><input type="checkbox" data-tel="cola" ${T.dat?.cola ?? T.ext.cola ? 'checked' : ''}> Atender llamadas de la web</label><label class="casilla"><input type="checkbox" data-tel="no_molestar" ${T.dat?.no_molestar ? 'checked' : ''}> No molestar</label>${T.falla ? `<p class="error">${esc(T.falla)}</p>` : ''}${boton('tel-salir', 'plug-off', 'Desconectar teléfono', {}, 'chico')}`;
  }
  function pintar() {
    const a = T.act, e = T.entra, u = T.ultima; caja.hidden = !T.on; document.body.classList.toggle('con-tel', T.on); if (!T.on) { firma = ''; document.body.classList.remove('tel-ab'); return; }
    const ab = T.abierto || a || e || u, est = a ? ['c-rojo', 'En llamada'] : T.falla ? ['c-ambar', 'Sin conexión'] : T.dat?.no_molestar ? ['c-ambar', 'No molestar'] : ['c-verde', 'Disponible'];
    const nueva = `<button type="button" class="soft-cab" data-a="tel-abrir" aria-expanded="${!!ab}">${icono('phone')} <b>Ext. ${T.ext.numero}</b> <span>${esc(T.emp)}</span> <span class="et ${est[0]}">${est[1]}</span></button>${ab ? `<div class="soft-cuerpo">${a ? htmlLlamada(a)
      : e ? `<div class="soft-quien"><small>${e.transferida ? 'Te transfieren una llamada' : e.tipo === 'WEB' ? 'Llamada desde la web' : 'Llamada interna'}</small><b>${esc(e.de || 'Visitante')}</b><small>${esc([e.opcion, e.telefono, `Canal ${e.canal}`].filter(Boolean).join(' · '))}</small></div><div class="soft-dos">${boton('tel-rechazar', 'phone-off', 'Rechazar', { id: e.id }, 'cuelga')}${boton('tel-contestar', 'phone', 'Contestar', {}, 'atiende')}</div>`
        : u ? `<div class="soft-quien"><small>${esc(u.m)}</small><b>${esc(u.con || '')}</b><span>${u.dur}</span></div>${u.contacto && T.loc === S.loc && de('contactos', u.contacto) && S.editar ? boton('tel-notas', 'wand', 'Registrar con el asistente', {}, 'primario') : ''}${boton('tel-listo', 'check', 'Listo')}` : htmlReposo()}</div>` : ''}`;
    if (nueva !== firma) {
      const f = caja.contains(document.activeElement) ? document.activeElement : null, sel = f?.id ? `#${f.id}` : f?.dataset.a ? `[data-a="${f.dataset.a}"]${f.dataset.n ? `[data-n="${f.dataset.n}"]` : ''}` : f?.dataset.tel ? `[data-tel="${f.dataset.tel}"]` : null, pos = f?.id === 'soft-num' ? f.selectionStart : null, y = caja.querySelector('.soft-lista')?.scrollTop;
      firma = nueva; caja.innerHTML = nueva; caja.classList.toggle('viva', !!(a || e)); document.body.classList.toggle('tel-ab', !!ab); if (y && caja.querySelector('.soft-lista')) caja.querySelector('.soft-lista').scrollTop = y;
      if (sel) { const x = caja.querySelector(sel); x?.focus({ preventScroll: true }); if (pos != null && x) x.setSelectionRange(pos, pos); }
    }
    if (a) poner(a);
  }
  function poner(a) { const z = $('soft-red'), y = $('soft-ayuda'); if (!z) return; const t = red(a); if (z._t !== t) z.textContent = z._t = t; if (y) y.hidden = !(a.estado === 'EN_CURSO' && VOZ.bloqueada(a.voz, a.fallos, a.contestada)); }
  setInterval(() => { if (T.act) poner(T.act); }, 1000);
  caja.addEventListener('input', (e) => { if (e.target.id === 'soft-num') { e.target.value = e.target.value.replace(/\D/g, ''); T.marca = e.target.value; firma = ''; } });
  caja.addEventListener('keydown', (e) => { if (e.target.id === 'soft-num' && e.key === 'Enter') { e.preventDefault(); llamar(T.marca); } });
  caja.addEventListener('change', (e) => { const k = e.target.dataset.tel; if (k) intentar(async () => { await rpc('can_tel_ajustar', { p_loc: T.loc, p: { [k]: e.target.checked } }); latir(); }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && T.on) { latir(); if (T.act) VOZ.despierta(true); } });
  document.addEventListener('pointerdown', () => { if (T.on) VOZ.audio(); });
  window.addEventListener('online', () => { latir(); enviarGrab(); });
  window.addEventListener('beforeunload', (e) => { if (T.act || T.cerrando || subir.length) { e.preventDefault(); e.returnValue = ''; } });

  // Al entrar, el teléfono que estaba conectado en este equipo se vuelve a conectar solo.
  const limpiar = C.limpiar;
  C.limpiar = () => {
    limpiar?.(); if (T.on && T.yo !== S.perfil?.id) desconectar(true); if (T.on) return;
    const [u, l] = guardado().split('|'); if (u === S.perfil?.id && S.empresas.some((e) => e.id === Number(l))) conectar(Number(l), true).catch((e) => console.error(e));
  };
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && T.on) { T.on = false; if (T.act) limpiarAct(T.act); VOZ.olvida(ciclo); callar(); if (rtExt) sb.removeChannel(rtExt); rtExt = null; pintar(); } });
  Object.assign(C.ACC, {
    'tel-conectar': () => intentar(() => conectar()), 'tel-salir': () => intentar(async () => { await desconectar(); enCentral(); }),
    'tel-abrir': () => { if (T.act || T.entra) return; T.abierto = T.ultima ? false : !T.abierto; T.ultima = null; pintar(); }, 'tel-tecla': (d) => { T.marca = (T.marca + d.n).slice(0, 4); pintar(); }, 'tel-borra': () => { T.marca = T.marca.slice(0, -1); firma = ''; pintar(); }, 'tel-marcar': () => llamar(T.marca), 'tel-llamar': (d) => llamar(d.n),
    'tel-grabar': botonGrabar, 'tel-contestar': contestar, 'tel-colgar': colgar, 'tel-rechazar': (d) => { T.oculta.add(Number(d.id)); T.entra = null; callar(); pintar(); rpc('can_tel_colgar', { p_id: Number(d.id), p_disp: T.disp }).catch((e) => console.error(e)).finally(latir); },
    'tel-mudo': () => { if (T.act) { T.act.mudo = !T.act.mudo; micro(T.act); } }, 'tel-espera': () => { const a = T.act; if (!a) return; a.espera = !a.espera; a.enlace?.oir(!a.espera); a.enlace?.dato({ espera: a.espera }); micro(a); },
    'tel-pasa': () => { T.pasa = !T.pasa; pintar(); }, 'tel-pasar': (d) => intentar(() => transferir(d.n)), 'tel-listo': () => { T.ultima = null; pintar(); }, 'tel-notas': () => { const u = T.ultima; T.ultima = null; pintar(); C.ACC.asistente({ id: u.contacto, trato: u.trato, dir: u.dir }); }
  });
  Object.assign(T, { EST, conectar, pintar, wa, llamarWa }); C.tel = T;
})();
