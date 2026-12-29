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
  // Dos notas cortas: avisan que la llamada empieza a grabarse.
  function pitido() { const c = audio(); if (!c) return; [0, 0.35].forEach((d) => { const o = c.createOscillator(), g = c.createGain(), a = c.currentTime + d; o.frequency.value = 1400; g.gain.setValueAtTime(0.08, a); g.gain.setValueAtTime(0, a + 0.2); o.connect(g); g.connect(c.destination); o.start(a); o.stop(a + 0.25); }); }
  // Graba juntas las dos voces: el micrófono propio y lo que llega por cada enlace (cambia al transferir o al reconectar).
  const FORMATO = [['audio/webm;codecs=opus', 'webm'], ['audio/mp4', 'mp4'], ['audio/ogg;codecs=opus', 'ogg'], ['audio/webm', 'webm']];
  const formato = () => (window.MediaRecorder && FORMATO.find(([m]) => MediaRecorder.isTypeSupported(m))) || null;
  function grabadora(mic) {
    const c = audio(), f = formato(); if (!c || !f) throw new Error('Este navegador no puede grabar la llamada.');
    const mezcla = c.createMediaStreamDestination(), m = c.createMediaStreamSource(mic), partes = [], r = new MediaRecorder(mezcla.stream, { mimeType: f[0], audioBitsPerSecond: 32000 }), ini = Date.now(); mezcla.channelCount = 1; m.connect(mezcla);
    r.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); }; const fin = new Promise((s) => { r.onstop = s; }); r.start(5000);
    return { mezcla, ini, async parar() { const seg = Math.round((Date.now() - ini) / 1000); if (r.state !== 'inactive') r.stop(); await fin; m.disconnect(); return { audio: new Blob(partes, { type: `audio/${f[1]}` }), segundos: seg }; } };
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
  // Voz por el servidor cuando la conexión directa no pasa: paquetes de 100 ms a 16 kHz, cifrados con una clave que solo viaja
  // en la oferta de la llamada. En silencio no se envía nada.
  const HZ = 16000, B64 = (u) => btoa(String.fromCharCode(...u)), DE64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), MARCA = /a=x-relevo:([\w-]+)\.([\w+/=]+)\r?\n?/;
  const CAPTA = `registerProcessor('capta',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1600);this.i=0;this.a=0;this.n=0;this.p=0;this.r=sampleRate/${HZ}}process(e){const x=e[0][0];if(x)for(const s of x){this.a+=s;this.n++;this.p++;if(this.p>=this.r){this.p-=this.r;this.b[this.i++]=this.a/this.n;this.a=0;this.n=0;if(this.i===1600){this.port.postMessage(this.b.slice());this.i=0}}}return true}})`;
  const aLey = (x) => { let s = Math.max(-1, Math.min(1, x)) * 32635; const g = s < 0 ? 0x80 : 0; s = Math.abs(s) + 132; let e = 7; for (let m = 0x4000; e > 0 && !(s & m); m >>= 1) e -= 1; return ~(g | (e << 4) | ((s >> (e + 3)) & 15)) & 255; };
  const LEY = Float32Array.from({ length: 256 }, (_, k) => { const b = ~k & 255, e = (b >> 4) & 7, s = ((((b & 15) << 3) + 132) << e) - 132; return (b & 0x80 ? -s : s) / 32768; });
  let modulo = null; const preparar = (c) => { modulo = modulo || c.audioWorklet.addModule(URL.createObjectURL(new Blob([CAPTA], { type: 'text/javascript' }))).catch((e) => { modulo = null; throw e; }); return modulo; };
  // Un enlace por ronda. Se espera a reunir las rutas de red para mandar una sola oferta y una sola respuesta.
  class Enlace {
    constructor(ice, mic, { alEstado, alDato, red, soloVoz } = {}) {
      Object.assign(this, { mic, alEstado, alDato, red, oye: true, recibidos: 0, fila: Promise.resolve(), llegada: Promise.resolve() });
      this.pc = new RTCPeerConnection({ iceServers: servidores(ice) });
      this.salida = document.createElement('audio'); this.salida.autoplay = true; this.salida.setAttribute('playsinline', ''); this.salida.hidden = true; document.body.append(this.salida);
      mic.getAudioTracks().forEach((t) => this.pc.addTrack(t, mic));
      this.pc.ontrack = (e) => { if (this.relevo) return; this.salida.srcObject = e.streams[0] || new MediaStream([e.track]); this.salida.play().catch(() => {}); this.mezclar(); };
      // WhatsApp solo admite una pista de voz: sin canal de datos.
      this.dc = soloVoz ? null : this.pc.createDataChannel('control', { negotiated: true, id: 0 });
      if (this.dc) this.dc.onmessage = (e) => { try { alDato?.(JSON.parse(e.data)); } catch (_) { /* mensaje ajeno */ } };
      this.pc.onconnectionstatechange = () => { if (this.cerrado || this.relevo) return; const e = this.pc.connectionState; if (e === 'failed' && this.canal) this.relevar(); else alEstado?.(e); };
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
    async ofrecer() {
      const sdp = await this.local(await this.pc.createOffer()); if (!this.red || !crypto.subtle) return sdp;
      const id = crypto.randomUUID(), clave = crypto.getRandomValues(new Uint8Array(32)); this.abrir(id, clave); return `${sdp}a=x-relevo:${id}.${B64(clave)}\r\n`;
    }
    async responder(oferta) {
      const m = oferta.match(MARCA); if (m && this.red && crypto.subtle) this.abrir(m[1], DE64(m[2]));
      await this.pc.setRemoteDescription({ type: 'offer', sdp: oferta.replace(MARCA, '') }); const sdp = await this.local(await this.pc.createAnswer()); this.vigilar(4000); return sdp;
    }
    async aceptar(sdp) { if (this.pc.signalingState === 'have-local-offer') { await this.pc.setRemoteDescription({ type: 'answer', sdp }); this.vigilar(3000); } }
    vigilar(ms) { this.reloj = luego(() => { if (this.canal && this.pc.connectionState !== 'connected') this.relevar(); }, ms); }
    abrir(id, clave) {
      if (this.cerrado) return; this.llave = crypto.subtle.importKey('raw', clave, 'AES-GCM', false, ['encrypt', 'decrypt']);
      this.canal = this.red.channel(`voz:${id}`, { config: { broadcast: { self: false, ack: false } } }).on('broadcast', { event: 'v' }, (m) => { this.llegada = this.llegada.then(() => this.llega(m.payload?.d)).catch(() => {}); }).subscribe((e) => { this.unido = e === 'SUBSCRIBED'; if (this.unido && this.relevo) this.enviar(1, new TextEncoder().encode('{}')); });
    }
    async relevar() {
      if (this.cerrado || this.relevo || !this.canal) return; this.relevo = true; olvida(this.reloj);
      try {
        const c = audio(); if (!c?.audioWorklet) throw new Error('Este navegador no puede retransmitir la voz.'); await preparar(c); if (this.cerrado) return;
        try { this.pc.close(); } catch (_) { /* ya cerrado */ } this.salida.srcObject = null;
        this.gan = c.createGain(); this.gan.gain.value = this.oye ? 1 : 0; this.gan.connect(c.destination); this.sigue = 0; this.mezclar();
        this.fuente = c.createMediaStreamSource(this.mic); this.capta = new AudioWorkletNode(c, 'capta'); this.nulo = c.createGain(); this.nulo.gain.value = 0; this.fuente.connect(this.capta); this.capta.connect(this.nulo); this.nulo.connect(c.destination);
        let piso = 0.004, cola = 0;
        this.capta.port.onmessage = ({ data }) => { let s = 0; for (const x of data) s += x * x; const r = Math.sqrt(s / data.length); piso = r < piso ? Math.max(r, 0.0008) : Math.min(piso * 1.01, 0.01); cola = r > Math.max(0.003, piso * 2.5) ? 5 : cola - 1; if (cola > 0) this.enviar(0, Uint8Array.from(data, aLey)); };
        this.enviar(1, new TextEncoder().encode('{}')); this.alEstado?.('connected');
      } catch (e) { console.error(e); this.relevo = false; this.quitar(); this.alEstado?.('failed'); }
    }
    // Tipo (0 voz, 1 dato), hora y contenido; todo cifrado.
    enviar(tipo, u) {
      const b = new Uint8Array(5 + u.length); b[0] = tipo; new DataView(b.buffer).setUint32(1, Date.now() % 4294967296); b.set(u, 5);
      this.fila = this.fila.then(async () => { if (this.cerrado || !this.unido) return; const iv = crypto.getRandomValues(new Uint8Array(12)), x = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.llave, b)), t = new Uint8Array(12 + x.length); t.set(iv); t.set(x, 12); if (!this.cerrado) this.canal.send({ type: 'broadcast', event: 'v', payload: { d: B64(t) } }); }).catch((e) => console.error(e));
    }
    async llega(d) {
      if (this.cerrado || typeof d !== 'string' || d.length > 8000) return; const t = DE64(d), b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: t.subarray(0, 12) }, await this.llave, t.subarray(12)));
      if (!this.relevo) await this.relevar(); if (this.cerrado || !this.gan) return; // el otro lado ya cambió al servidor
      if (b[0] === 1) { this.alDato?.(JSON.parse(new TextDecoder().decode(b.subarray(5)))); return; }
      this.recibidos += 1; this.hora = new DataView(b.buffer).getUint32(1); const c = audio(), n = b.length - 5; if (!c || !n) return;
      if (this.sigue < c.currentTime + 0.02) this.sigue = c.currentTime + 0.2; else if (this.sigue > c.currentTime + 0.7) return;
      const m = c.createBuffer(1, n, HZ), y = m.getChannelData(0); for (let k = 0; k < n; k += 1) y[k] = LEY[b[k + 5]]; const s = c.createBufferSource(); s.buffer = m; s.connect(this.gan); s.start(this.sigue); this.sigue += n / HZ;
    }
    dato(x) {
      if (this.relevo) { this.enviar(1, new TextEncoder().encode(JSON.stringify(x))); return; }
      if (!this.dc) return; const d = () => { try { this.dc.send(JSON.stringify(x)); } catch (_) { /* ya cerrado */ } }; if (this.dc.readyState === 'open') d(); else if (this.dc.readyState === 'connecting') this.dc.addEventListener('open', d, { once: true });
    }
    // Envía a la grabación lo que se oye por este enlace; en espera no se graba a la otra persona.
    grabar(mezcla) { this.mezcla = mezcla; this.mezclar(); }
    mezclar() {
      try { this.copia?.disconnect(); this.paso?.disconnect(); } catch (_) { /* suelto */ } this.copia = this.paso = null; if (!this.mezcla || this.cerrado) return;
      if (this.relevo) { this.gan?.connect(this.mezcla); return; } const s = this.salida.srcObject, c = audio(); if (!s || !c) return;
      this.copia = c.createMediaStreamSource(s); this.paso = c.createGain(); this.paso.gain.value = this.oye ? 1 : 0; this.copia.connect(this.paso); this.paso.connect(this.mezcla);
    }
    oir(si) { this.oye = si; if (this.paso) this.paso.gain.value = si ? 1 : 0; this.salida.muted = !si; if (this.gan) this.gan.gain.value = si ? 1 : 0; }
    quitar() { if (this.capta) this.capta.port.onmessage = null; [this.fuente, this.capta, this.nulo, this.gan, this.copia, this.paso].forEach((x) => { try { x?.disconnect(); } catch (_) { /* suelto */ } }); }
    cerrar() { this.cerrado = true; olvida(this.reloj); this.quitar(); if (this.canal) this.red.removeChannel(this.canal); try { this.pc.close(); } catch (_) { /* ya cerrado */ } this.salida.srcObject = null; this.salida.remove(); }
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
  window.VOZ = { pitido, formato, grabadora, probarTurn, bloqueada, luego, olvida, Enlace, tono, audio, microfono, soltar, reloj, despierta };
})();
