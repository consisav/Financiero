// El celular como pistola de la computadora (inventario_lector.html): lee el código y lo envía por el canal del enlace.
// No inicia sesión ni consulta datos: solo recibe de la computadora el nombre del producto y el resultado.
(function () {
  const $ = (i) => document.getElementById(i), token = location.hash.slice(1), C = window.LECTOR_CODIGOS, conf = window.FIN_CONFIG;
  let yo = ''; try { yo = sessionStorage.getItem('lector_id') || ''; } catch { /* sin memoria del navegador */ } if (!yo) { yo = [...crypto.getRandomValues(new Uint8Array(9))].map((x) => x.toString(36)).join(''); try { sessionStorage.setItem('lector_id', yo); } catch { /* sin memoria del navegador */ } }
  let n = Date.now(), ultimo = '', visto = 0, control = null, luz = false, cams = [], fin = false; const pend = new Map();
  const estado = (t, c = '') => { if ($('estado').textContent !== t) $('estado').textContent = t; $('estado').className = c; }, muestra = (t, s, c = '') => { $('t').textContent = t; $('s').textContent = s; $('r').className = c; };
  const termina = (t, s) => { fin = true; control?.fin(); control = null; $('mira').hidden = true; $('empezar').hidden = true; $('repetir').disabled = true; estado('Sin enlace', 'no'); muestra(t, s, 'mal'); };
  if (!/^[\w-]{20,24}$/.test(token)) return termina('Este enlace no es válido', 'En la computadora abre Inventarios › Procesos › Celular como lector y escanea el código QR.');
  const sb = window.supabase.createClient(conf.supabaseUrl, conf.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const canal = sb.channel(`lector:${token}`, { config: { broadcast: { self: false } } }), enviar = (d) => canal.send({ type: 'broadcast', event: 'm', payload: { de: 'cel', id: yo, ...d } });
  canal.on('broadcast', { event: 'm' }, ({ payload: m }) => {
    if (!m || m.de !== 'pc' || m.para !== yo || fin) return; visto = Date.now();
    if (m.t === 'ocupado') return termina('Otro celular ya usa este enlace', 'En la computadora presiona «Desenlazar» y escanea el código QR nuevo.'); if (m.t === 'fin') return termina('La computadora terminó el enlace', 'Para seguir, escanea el código QR nuevo.');
    estado('Enlazado', 'si'); if (m.t === 'ok' && !ultimo) muestra('Listo para leer', control ? 'Apunta al código de barras: se lee solo' : 'Presiona «Empezar a leer»');
    const p = pend.get(m.n); if (!p) return; if (m.t === 'rec') p.rec = true; if (m.t === 'res') { pend.delete(m.n); window.LECTOR.pitar(!!m.ok); if (!m.ok) navigator.vibrate?.([90, 60, 90]); muestra(String(m.texto || ''), p.c, m.ok ? 'bien' : 'mal'); }
  }).subscribe((e) => { if (e === 'SUBSCRIBED') enviar({ t: 'hola' }); else if (!fin && e !== 'CLOSED') estado('Sin conexión', 'no'); });
  // Si la computadora no confirma que recibió, se repite con el mismo número: nunca cuenta dos veces.
  function leido(c) {
    if (fin) return; ultimo = c; $('repetir').disabled = false; const k = String(++n), p = { c, rec: false }; pend.set(k, p); navigator.vibrate?.(60); muestra('Enviando…', c); enviar({ t: 'lee', n: k, c });
    [2000, 4500, 8000].forEach((ms) => setTimeout(() => pend.has(k) && !p.rec && enviar({ t: 'lee', n: k, c }), ms)); setTimeout(() => { if (pend.has(k) && !p.rec) { pend.delete(k); window.LECTOR.pitar(false); muestra('La computadora no respondió', `${c} · revisa que Inventarios siga abierto y vuelve a leerlo`, 'mal'); } }, 11000);
  }
  setInterval(() => { if (fin) return; enviar({ t: 'hola' }); if (visto && Date.now() - visto > 25000) estado('Sin respuesta', 'no'); }, 8000);
  let despierta = null; const despertar = async () => { try { if (control && document.visibilityState === 'visible') despierta = await navigator.wakeLock?.request('screen'); } catch { /* el equipo no lo permite */ } };
  async function abrir(id) {
    try { control = await C.camara($('v'), leido, id); $('empezar').hidden = true; $('mira').hidden = false; $('luz').hidden = !control.luz; cams = await control.camaras(); $('cambiar').hidden = cams.length < 2; despertar(); if (!ultimo && visto) muestra('Listo para leer', 'Apunta al código de barras: se lee solo'); }
    catch (e) { muestra('No se pudo usar la cámara', e.message, 'mal'); }
  }
  $('empezar').onclick = () => { window.LECTOR.pitar(null); abrir(); }; $('repetir').onclick = () => ultimo && leido(ultimo); $('luz').onclick = () => { luz = !luz; control?.encender(luz); };
  $('cambiar').onclick = () => { const i = cams.indexOf(control?.id); control?.fin(); abrir(cams[(i + 1) % cams.length]); };
  $('f').onsubmit = (e) => { e.preventDefault(); const c = $('c').value.trim().toUpperCase(); if (!/^[\x20-\x7e]{1,64}$/.test(c)) return; $('c').value = ''; window.LECTOR.pitar(null); leido(c); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; enviar({ t: 'hola' }); despertar(); if (control && $('v').paused) $('v').play().catch(() => {}); }); addEventListener('pagehide', (e) => { if (!e.persisted) enviar({ t: 'adios' }); });
})();
