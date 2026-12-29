// Canalización Clientes: voz por internet entre dos equipos (WebRTC) y tonos de la central. Lo usan el softphone del equipo
// (canalizacion_telefono.js) y la página «Llámanos» (canalizacion_publico.js). La voz no pasa por la base de datos.
(function () {
  let ctx = null, suena = null;
  const audio = () => { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch (_) { ctx = null; } return ctx; };
  // Tonos: [frecuencias, segundos sonando, segundos en silencio, volumen]
  const TONO = { llamando: [[425], 1, 4, 0.05], ocupado: [[425], 0.35, 0.35, 0.05], timbre: [[880, 1108], 0.9, 1.6, 0.16] };
  const NOTAS = [392, 494, 587, 494, 440, 523, 659, 523];
  function tono(n) {
    if ((suena?.n || null) === (n || null)) return;
    clearInterval(suena?.t); suena?.g?.disconnect(); suena = null; if (!n) return; const c = audio(); if (!c) return;
    const g = c.createGain(); g.connect(c.destination); let i = 0;
    const nota = (fs, dur, vol) => fs.forEach((f) => { const o = c.createOscillator(), e = c.createGain(), a = c.currentTime + 0.02; o.frequency.value = f; e.gain.setValueAtTime(0, a); e.gain.linearRampToValueAtTime(vol / fs.length, a + 0.02); e.gain.setValueAtTime(vol / fs.length, a + dur - 0.05); e.gain.linearRampToValueAtTime(0, a + dur); o.connect(e); e.connect(g); o.start(a); o.stop(a + dur + 0.05); });
    const T = TONO[n], paso = n === 'espera' ? () => { nota([NOTAS[i % NOTAS.length]], 0.55, 0.05); i += 1; } : () => { nota(T[0], T[1], T[3]); if (n === 'timbre') navigator.vibrate?.([500, 300, 500]); };
    paso(); suena = { n, g, t: setInterval(paso, n === 'espera' ? 600 : (T[1] + T[2]) * 1000) };
    if (n === 'ocupado') setTimeout(() => { if (suena?.n === 'ocupado') tono(null); }, 2400);
  }
  async function microfono() {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw new Error('Este navegador no permite llamadas. Usa Chrome, Edge o Safari actualizado.');
    try { return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) {
      throw new Error(e.name === 'NotAllowedError' ? 'Permite el micrófono en el navegador para poder hablar.' : e.name === 'NotFoundError' ? 'No se encontró un micrófono en este equipo.' : 'No se pudo usar el micrófono. Ciérralo en otras aplicaciones.');
    }
  }
  // El servidor TURN puede traer varias direcciones separadas por comas.
  const servidores = (ice) => (ice || []).map((x) => ({ ...x, urls: String(x.urls).split(',').map((u) => u.trim()).filter(Boolean) }));
  // Comprueba que el servicio TURN acepte los datos: solo entonces entrega una ruta de tipo «relay».
  async function probarTurn(ice) {
    const xs = servidores(ice).filter((x) => /^turns?:/.test(x.urls[0] || '')); if (!xs.length) return false; const pc = new RTCPeerConnection({ iceServers: xs, iceTransportPolicy: 'relay' });
    try { pc.createDataChannel('x'); const r = new Promise((fin) => { const t = setTimeout(() => fin(false), 10000); pc.onicecandidate = (e) => { if (/ typ relay/.test(e.candidate?.candidate || '')) { clearTimeout(t); fin(true); } else if (!e.candidate) { clearTimeout(t); fin(false); } }; }); await pc.setLocalDescription(await pc.createOffer()); return await r; } finally { pc.close(); }
  }
  // Pasados unos segundos sin voz, la red de alguno de los dos la está bloqueando.
  const bloqueada = (voz, fallos, desde) => voz !== 'connected' && (voz === 'failed' || fallos > 0 || (desde && Date.now() - new Date(desde) > 15000));
  // Un enlace por ronda. Se espera a reunir las rutas de red para mandar una sola oferta y una sola respuesta.
  class Enlace {
    constructor(ice, mic, { alEstado, alDato } = {}) {
      this.pc = new RTCPeerConnection({ iceServers: servidores(ice) });
      this.salida = document.createElement('audio'); this.salida.autoplay = true; this.salida.setAttribute('playsinline', ''); this.salida.hidden = true; document.body.append(this.salida);
      mic.getAudioTracks().forEach((t) => this.pc.addTrack(t, mic));
      this.pc.ontrack = (e) => { this.salida.srcObject = e.streams[0] || new MediaStream([e.track]); this.salida.play().catch(() => {}); };
      this.dc = this.pc.createDataChannel('control', { negotiated: true, id: 0 });
      this.dc.onmessage = (e) => { try { alDato?.(JSON.parse(e.data)); } catch (_) { /* mensaje ajeno */ } };
      this.pc.onconnectionstatechange = () => { if (!this.cerrado) alEstado?.(this.pc.connectionState); };
    }
    async local(d) {
      await this.pc.setLocalDescription(d);
      if (this.pc.iceGatheringState !== 'complete') {
        await new Promise((listo) => {
          let t; const ver = () => { if (this.pc.iceGatheringState === 'complete') fin(); };
          const fin = () => { clearTimeout(t); this.pc.removeEventListener('icegatheringstatechange', ver); listo(); };
          t = setTimeout(fin, 2500); this.pc.addEventListener('icegatheringstatechange', ver);
        });
      }
      return this.pc.localDescription.sdp;
    }
    async ofrecer() { return this.local(await this.pc.createOffer()); }
    async responder(sdp) { await this.pc.setRemoteDescription({ type: 'offer', sdp }); return this.local(await this.pc.createAnswer()); }
    async aceptar(sdp) { if (this.pc.signalingState === 'have-local-offer') await this.pc.setRemoteDescription({ type: 'answer', sdp }); }
    dato(x) { const d = () => { try { this.dc.send(JSON.stringify(x)); } catch (_) { /* ya cerrado */ } }; if (this.dc.readyState === 'open') d(); else if (this.dc.readyState === 'connecting') this.dc.addEventListener('open', d, { once: true }); }
    oir(si) { this.salida.muted = !si; }
    cerrar() { this.cerrado = true; try { this.pc.close(); } catch (_) { /* ya cerrado */ } this.salida.srcObject = null; this.salida.remove(); }
  }
  const soltar = (mic) => mic?.getTracks().forEach((t) => t.stop());
  const duracion = (s) => { const d = (n) => String(n).padStart(2, '0'); return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${d(Math.floor(s / 60) % 60)}:${d(s % 60)}`; };
  const reloj = (desde, hasta) => duracion(Math.max(0, Math.floor(((hasta ? new Date(hasta) : Date.now()) - new Date(desde)) / 1000)));
  // Mantiene encendida la pantalla del celular durante la llamada.
  let vela = null;
  const despierta = async (si) => { try { if (si && !vela) { vela = await navigator.wakeLock?.request('screen'); vela?.addEventListener('release', () => { vela = null; }); } else if (!si) { await vela?.release(); vela = null; } } catch (_) { vela = null; } };
  // Reloj en un hilo aparte: el navegador frena los temporizadores de una pestaña en segundo plano y la llamada tardaría en timbrar.
  let hilo = null, num = 0; const espera = new Map();
  try { hilo = new Worker(URL.createObjectURL(new Blob(['const t={};onmessage=(e)=>{const[i,m]=e.data;if(m<0){clearTimeout(t[i]);delete t[i];}else t[i]=setTimeout(()=>{delete t[i];postMessage(i);},m);}'], { type: 'text/javascript' }))); hilo.onmessage = (e) => { const f = espera.get(e.data); espera.delete(e.data); f?.(); }; } catch (_) { hilo = null; }
  const luego = (f, ms) => { if (!hilo) return setTimeout(f, ms); num += 1; espera.set(num, f); hilo.postMessage([num, ms]); return num; };
  const olvida = (i) => { if (!hilo) clearTimeout(i); else if (espera.delete(i)) hilo.postMessage([i, -1]); };
  window.VOZ = { probarTurn, bloqueada, luego, olvida, Enlace, tono, audio, microfono, soltar, reloj, despierta };
})();
