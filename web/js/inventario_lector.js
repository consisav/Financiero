// Inventarios · Procesos: Celular como lector. Solo en la empresa 1-01 (EMPRESAS; el menú usa la misma lista: soloEmpresa).
//   En el celular, la cámara lee los códigos de barras ahí mismo, uno tras otro. En la computadora se muestra un código QR:
//   el celular lo escanea y desde ese momento es la «pistola» de la computadora (inventario_lector.html, sin iniciar sesión:
//   por el canal solo viajan el código leído y el nombre del producto; cada enlace lleva una clave al azar).
//   Lo leído cae en la pantalla de Inventarios que esté abierta: toma física, traslados, ajustes, kardex, existencias…
//   En esta pantalla se acumula una lista con la existencia de cada producto.
(function () {
  const EMPRESAS = [1], CLAVE = 'inv_lector', { esc } = window.UI, { fmt, seleccion } = window.BANCOS, { pantalla, cant, suma } = window.GESTION, C = window.LECTOR_CODIGOS, sb = () => window.FIN.sb;
  const movil = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`, sub = () => /^#\/inventarios\/([^/]+)/.exec(location.hash)?.[1] || '';
  const habil = () => !!sub() && EMPRESAS.includes(window.FIN.perfil()?.localidad_id) && EMPRESAS.includes(seleccion.loc), propia = () => sub() === 'lector-celular';
  const E = { token: '', equipo: '', canal: null, estado: 'SIN', visto: 0, hechos: new Map(), lista: [], malos: 0 }; let alCambiar = null, fila = Promise.resolve();
  try { const g = JSON.parse(sessionStorage.getItem(CLAVE)); if (g) Object.assign(E, { token: g.token || '', equipo: g.equipo || '', lista: g.lista || [], malos: g.malos || 0 }); } catch { /* sin memoria del navegador */ }
  const recordar = () => { try { sessionStorage.setItem(CLAVE, JSON.stringify({ token: E.token, equipo: E.equipo, lista: E.lista, malos: E.malos })); } catch { /* sin memoria del navegador */ } };
  const cambia = () => { recordar(); alCambiar?.(); marcar(); };

  // ---------- Código QR del enlace (versión 5, corrección L: hasta 106 letras), dibujado aquí mismo ----------
  function qr(texto) {
    const N = 37, b = [...new TextEncoder().encode(texto)]; if (b.length > 106) throw new Error('Enlace demasiado largo');
    const bits = [], pon = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); }; pon(4, 4); pon(b.length, 8); b.forEach((x) => pon(x, 8)); pon(0, Math.min(4, 864 - bits.length)); while (bits.length % 8) bits.push(0);
    const d = []; for (let i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; d.length < 108; i++) d.push(i % 2 ? 17 : 236);
    const ex = [], lg = []; for (let i = 0, x = 1; i < 255; i++) { ex[i] = x; lg[x] = i; x <<= 1; if (x > 255) x ^= 285; } const por = (x, y) => (x && y ? ex[(lg[x] + lg[y]) % 255] : 0);
    let g = [1]; for (let i = 0; i < 26; i++) { const s = [...g, 0]; g.forEach((x, j) => { s[j + 1] ^= por(x, ex[i]); }); g = s; }
    const r = [...d, ...Array(26).fill(0)]; for (let i = 0; i < 108; i++) { const k = r[i]; if (k) g.forEach((x, j) => { r[i + j] ^= por(x, k); }); } const todo = [...d, ...r.slice(108)];
    const m = Array.from({ length: N }, () => Array(N).fill(null)), fijo = (y, x, v) => { if (y >= 0 && x >= 0 && y < N && x < N) m[y][x] = v ? 1 : 0; };
    for (const [y0, x0] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) { const k = Math.max(Math.abs(y - 3), Math.abs(x - 3)); fijo(y0 + y, x0 + x, k !== 2 && k < 4); }
    for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) fijo(30 + y, 30 + x, Math.max(Math.abs(y), Math.abs(x)) !== 1); for (let i = 8; i < N - 8; i++) { fijo(6, i, i % 2 === 0); fijo(i, 6, i % 2 === 0); }
    const M = [(y, x) => (y + x) % 2, (y) => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2, (y, x) => ((y * x) % 2) + ((y * x) % 3), (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2];
    const arma = (k) => {
      const q = m.map((f) => [...f]); let f = (8 | k) << 10; for (let i = 14; i > 9; i--) if (f & (1 << i)) f ^= 1335 << (i - 10); f = (((8 | k) << 10) | f) ^ 21522; const z = (i) => (f >> i) & 1;
      for (let i = 0; i < 15; i++) { if (i < 6) q[i][8] = z(i); else if (i < 8) q[i + 1][8] = z(i); else q[N - 15 + i][8] = z(i); if (i < 8) q[8][N - 1 - i] = z(i); else q[8][i < 9 ? 7 : 14 - i] = z(i); } q[N - 8][8] = 1;
      let n = 0; for (let x = N - 1, sube = true; x > 0; x -= 2, sube = !sube) { if (x === 6) x--; for (let i = 0; i < N; i++) { const y = sube ? N - 1 - i : i; for (const c of [x, x - 1]) if (q[y][c] === null) { const v = n < 1072 ? (todo[n >> 3] >> (7 - (n % 8))) & 1 : 0; n++; q[y][c] = v ^ (M[k](y, c) === 0 ? 1 : 0); } } }
      let p = 0; for (let i = 0; i < N; i++) for (const s of [q[i].join(''), q.map((h) => h[i]).join('')]) (s.match(/0{5,}|1{5,}/g) || []).forEach((h) => { p += h.length - 2; }); for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) if (q[y][x] === q[y - 1][x] && q[y][x] === q[y][x - 1] && q[y][x] === q[y - 1][x - 1]) p += 3; return [p, q];
    };
    const q = M.map((_, k) => arma(k)).sort((x, y) => x[0] - y[0])[0][1];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" shape-rendering="crispEdges" role="img" aria-label="Código QR para enlazar el celular"><rect width="45" height="45" fill="#fff"/><path fill="#0b1522" d="${q.flatMap((h, y) => h.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')}"/></svg>`;
  }
  const enlace = () => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}inventario_lector.html#${E.token}`;

  // ---------- Producto de un código leído (código de barras, código del producto o número interno) ----------
  async function producto(codigo) {
    const c = window.LECTOR.limpio(codigo), v = [...new Set([c, ...(/^0\d{12}$/.test(c) ? [c.slice(1)] : []), ...(/^\d{12}$/.test(c) ? [`0${c}`] : []), ...(/^\d{13}$/.test(c) ? [c.slice(0, 12)] : [])])];
    const q = () => sb().from('productos').select('id, codigo, codigo_producto, codigo_barras, nombre').eq('localidad_id', seleccion.loc); let r = await q().in('codigo_barras', v).limit(5); if (r.error) throw r.error;
    if (!r.data.length) { r = await q().ilike('codigo_producto', c.replace(/[%_\\]/g, '\\$&')).limit(2); if (r.error) throw r.error; } if (!r.data.length && /^\d{1,9}$/.test(c)) { r = await q().eq('codigo', Number(c)).limit(2); if (r.error) throw r.error; }
    return v.map((x) => r.data.find((p) => window.LECTOR.limpio(p.codigo_barras) === x)).find(Boolean) || r.data[0] || null;
  }
  async function existencia(id) { const { data, error } = await sb().from('existencias').select('bodega_id, existencia').eq('localidad_id', seleccion.loc).eq('producto_id', id); if (error) throw error; return data.map((x) => [x.bodega_id, Number(x.existencia)]).filter((x) => Math.abs(x[1]) > 0.00001); }

  // ---------- Entrega en la pantalla abierta: llega igual que con una pistola ----------
  const CAMPOS = ['input[data-escanear]', '.ck-docs-acc input[data-agregar]', 'input[data-prod]', '.bk-filtros [name=producto]', 'input[data-buscar]', '.bk-filtros [name=buscar]', '.bk-filtros [name=q]'], CON_BARRAS = ['kardex-con-costos', 'kardex-sin-costos', 'minimos-y-maximos'];
  const visible = (e) => !e.disabled && e.getClientRects().length > 0;
  function campo() { if (!habil() || propia()) return null; const r = document.getElementById('pantalla'); for (const s of CAMPOS) { const e = [...(r?.querySelectorAll(s) || [])].find(visible); if (e) return e; } return null; }
  const pausa = (ms) => new Promise((z) => setTimeout(z, ms));
  async function entregar(codigo) {
    if (!sub()) return { ok: false, t: 'Abre una pantalla de Inventarios en la computadora' }; if (!habil()) return { ok: false, t: 'El lector solo funciona en la empresa 1-01' };
    const p = await producto(codigo), e = campo(), no = { ok: false, t: `El código ${codigo} no está en el catálogo de productos` }, enter = (i) => i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    if (propia()) return anotar(codigo, p);
    if (e?.matches('[data-escanear]')) {
      const m = () => document.querySelector('#pantalla [data-escanear-msg]'); if (m()) m().textContent = ''; e.value = p ? p.codigo_barras || p.codigo_producto || String(p.codigo) : codigo; enter(e);
      for (let i = 0; i < 100; i++) { await pausa(80); const x = m(); if (x?.textContent.trim()) { const y = x.cloneNode(true); y.querySelectorAll('button').forEach((b) => b.remove()); return { ok: x.classList.contains('lb-ok'), t: y.textContent.trim(), suena: true }; } } return { ok: false, t: 'La computadora no respondió: revisa la lectura en la pantalla' };
    }
    if (!p) return no; if (!e) { const ex = await existencia(p.id); return { ok: true, t: `${p.nombre} · existencia ${cant(suma(ex, (x) => x[1]))}` }; }
    if (e.matches('[data-agregar], [data-prod]')) { e.value = p.codigo_barras || p.codigo_producto || String(p.codigo); enter(e); }
    else { e.value = e.name === 'producto' ? `${p.nombre} — ${p.codigo_producto || p.codigo}` : CON_BARRAS.includes(sub()) && p.codigo_barras ? p.codigo_barras : p.nombre; e.dispatchEvent(new Event('input', { bubbles: true })); if (e.isConnected) { e.dispatchEvent(new Event('change', { bubbles: true })); if (e.matches('[data-buscar]')) enter(e); } }
    return { ok: true, t: p.nombre };
  }
  async function anotar(codigo, p) {
    if (!p) { E.malos++; cambia(); return { ok: false, t: `El código ${codigo} no está en el catálogo de productos` }; }
    const ex = await existencia(p.id), i = E.lista.findIndex((x) => x.id === p.id), x = { ...(i < 0 ? { n: 0 } : E.lista.splice(i, 1)[0]), id: p.id, codigo: p.codigo_producto || String(p.codigo), barras: p.codigo_barras || '', nombre: p.nombre, ex, hora: new Date().toISOString() };
    x.n++; E.lista.unshift(x); cambia(); return { ok: true, t: `${p.nombre} · existencia ${cant(suma(ex, (y) => y[1]))} · leído ${cant(x.n)}` };
  }
  // Una lectura espera a la anterior, para que no se pisen los conteos.
  const recibir = (codigo) => (fila = fila.then(async () => { let r; try { r = await entregar(codigo); } catch (e) { r = { ok: false, t: window.UI.traducirError(e) }; } if (!r.suena) window.LECTOR.pitar(r.ok); return r; }));

  // ---------- Enlace con el celular ----------
  const enviar = (d) => E.canal?.send({ type: 'broadcast', event: 'm', payload: { de: 'pc', ...d } });
  const saludo = () => enviar({ t: 'ok', para: E.equipo, empresa: '1-01', listo: habil() });
  async function llega(m) {
    if (!m || m.de !== 'cel' || typeof m.id !== 'string' || m.id.length > 40) return; if (!E.equipo) E.equipo = m.id; if (m.id !== E.equipo) return enviar({ t: 'ocupado', para: m.id });
    E.visto = Date.now(); const antes = E.estado; E.estado = 'ENLAZADO'; if (antes !== 'ENLAZADO') { cambia(); window.LECTOR.pitar(true); cerrarEnlace(); }
    if (m.t === 'hola') return saludo(); if (m.t === 'adios') { E.estado = 'ESPERA'; E.equipo = ''; return cambia(); }
    if (m.t !== 'lee' || !/^[\x20-\x7e]{1,64}$/.test(m.c || '')) return; const n = String(m.n).slice(0, 20), ya = E.hechos.get(n); enviar({ t: 'rec', para: E.equipo, n }); if (ya) return ya.t && enviar({ t: 'res', para: E.equipo, n, ...ya });
    E.hechos.set(n, {}); if (E.hechos.size > 200) E.hechos.delete(E.hechos.keys().next().value); const r = await recibir(m.c), x = { ok: r.ok, texto: r.t.slice(0, 200), t: 1 }; E.hechos.set(n, x); enviar({ ...x, t: 'res', para: E.equipo, n });
  }
  function enlazar() {
    if (E.canal) return; if (!E.token) { E.token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); E.equipo = ''; } E.estado = 'ESPERA';
    E.canal = sb().channel(`lector:${E.token}`, { config: { broadcast: { self: false } } }).on('broadcast', { event: 'm' }, (x) => llega(x.payload)).subscribe((e) => { if (e === 'SUBSCRIBED' && E.equipo) saludo(); }); cambia();
  }
  function soltar() { enviar({ t: 'fin', para: E.equipo }); const c = E.canal; setTimeout(() => c && sb().removeChannel(c), 400); Object.assign(E, { canal: null, token: '', equipo: '', estado: 'SIN' }); cambia(); }
  setInterval(() => { if (E.estado === 'ENLAZADO' && Date.now() - E.visto > 25000) { E.estado = 'ESPERA'; cambia(); } }, 5000);

  // ---------- Ventanas: cámara de este equipo y código QR ----------
  function ventana(titulo, cuerpo, clase = '') {
    document.querySelector('.lc-dlg')?.close(); const d = document.createElement('dialog'); d.className = `cam-dlg lc-dlg ${clase}`; d.setAttribute('aria-label', titulo);
    d.innerHTML = `<header>${ico('ti-device-mobile')}<b>${titulo}</b><button type="button" class="cam-x" data-lc="cerrar" aria-label="Cerrar">${ico('ti-x')}</button></header>${cuerpo}`; document.body.append(d); d.addEventListener('close', () => { d.cerrada = true; d.control?.fin(); d.remove(); });
    d.addEventListener('click', (e) => { const a = e.target === d ? 'cerrar' : e.target.closest('[data-lc]')?.dataset.lc; if (a === 'cerrar') d.close(); else if (a) d.acciones?.[a]?.(e.target.closest('[data-lc]')); }); d.showModal(); return d;
  }
  const bot = (a, i, t, cl = 'secundario') => `<button type="button" class="boton ${cl}" data-lc="${a}">${ico(i)} <span>${t}</span></button>`;
  async function camara() {
    window.LECTOR.pitar(null); const d = ventana('Leer códigos con la cámara', `<div class="cam-v lc-v"><video autoplay playsinline muted></video><i class="lc-mira" aria-hidden="true"></i></div><p class="lc-res" role="status">Encendiendo la cámara…</p><footer>${bot('repetir', 'ti-plus', 'Repetir el último')}</footer>`), v = d.querySelector('video'), res = d.querySelector('.lc-res'), pie = d.querySelector('footer'), rep = pie.querySelector('button'); let ultimo = '', luz = false; rep.disabled = true;
    const leido = async (c) => { ultimo = c; res.className = 'lc-res'; res.textContent = `Leyendo ${c}…`; navigator.vibrate?.(60); const r = await recibir(c); if (d.cerrada) return; rep.disabled = false; res.className = `lc-res ${r.ok ? 'bien' : 'mal'}`; res.innerHTML = `${ico(r.ok ? 'ti-check' : 'ti-alert-circle')} <span>${esc(r.t)}</span>`; if (!r.ok) navigator.vibrate?.([90, 60, 90]); };
    const abrir = async (id) => { try { const k = await C.camara(v, leido, id); if (d.cerrada) return k.fin(); d.control = k; res.textContent = 'Apunta al código de barras: se lee solo'; if (k.luz && !pie.querySelector('[data-lc=luz]')) pie.insertAdjacentHTML('afterbegin', bot('luz', 'ti-bulb', 'Luz')); const cs = await k.camaras(); if (cs.length > 1 && !pie.querySelector('[data-lc=cambiar]')) pie.insertAdjacentHTML('afterbegin', bot('cambiar', 'ti-camera-rotate', 'Cambiar cámara')); d.camaras = cs; } catch (e) { if (!d.cerrada) { res.className = 'lc-res mal'; res.textContent = e.message; } } };
    d.acciones = { repetir: () => ultimo && leido(ultimo), luz: () => { luz = !luz; d.control?.encender(luz); }, cambiar: () => { const i = d.camaras.indexOf(d.control.id); d.control.fin(); abrir(d.camaras[(i + 1) % d.camaras.length]); } }; await abrir();
  }
  const cuadroQr = () => `<div class="lc-qr">${qr(enlace())}</div>`, PASOS = '<ol class="lc-pasos"><li>Abre la cámara del celular y apunta a este código.</li><li>Toca el enlace que aparece y presiona «Empezar a leer».</li><li>Cada producto que leas aparece aquí, en la pantalla abierta.</li></ol>';
  const cerrarEnlace = () => document.querySelector('.lc-enlace-dlg')?.close();
  function ventanaEnlace() {
    enlazar(); const si = E.estado === 'ENLAZADO', d = ventana('Celular como lector', si ? `<p class="lc-estado si">${ico('ti-device-mobile-check')} <span>Celular enlazado: lo que leas aparece en esta pantalla</span></p><footer>${bot('soltar', 'ti-unlink', 'Desenlazar')}${bot('cerrar', 'ti-check', 'Listo', 'primario')}</footer>` : `<div class="lc-dos">${cuadroQr()}${PASOS}</div><footer>${bot('aqui', 'ti-camera', 'Usar la cámara de este equipo')}</footer>`, 'lc-enlace-dlg');
    d.acciones = { soltar: () => { soltar(); d.close(); }, aqui: () => { d.close(); camara(); } };
  }

  // ---------- Botón junto al campo de búsqueda de cada pantalla ----------
  let reloj = 0;
  function marcar() {
    const e = campo(), b = document.querySelector('#pantalla .lc-boton'); if (!e) return b?.remove(); const si = E.estado === 'ENLAZADO', t = movil() ? 'Leer con la cámara' : si ? 'Celular enlazado como lector' : 'Usar el celular como lector';
    let x = b; if (!b || b.previousElementSibling !== e) { b?.remove(); x = document.createElement('button'); x.type = 'button'; x.className = 'lc-boton'; x.innerHTML = ico('ti-device-mobile'); x.addEventListener('click', (v) => { v.preventDefault(); v.stopPropagation(); (movil() ? camara : ventanaEnlace)(); }); e.after(x); e.closest('label.campo')?.classList.add('lc-campo'); }
    if (x.title !== t) { x.title = t; x.setAttribute('aria-label', t); } x.classList.toggle('si', si);
  }
  const vigilar = () => { const v = document.getElementById('vista') || document.body; new MutationObserver(() => { if (!/^#\/inventarios\//.test(location.hash)) return; clearTimeout(reloj); reloj = setTimeout(() => { retomar(); marcar(); }, 60); }).observe(v, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', vigilar); else vigilar();
  // Después de recargar la página el celular sigue enlazado.
  function retomar() { if (E.token && E.equipo && !E.canal && habil()) enlazar(); }

  // ---------- Pantalla: Inventarios · Procesos · Celular como lector ----------
  const DESTINOS = [['toma-fisica', 'Toma física', 'ti-clipboard-check'], ['traslados-entre-bodegas', 'Traslados entre bodegas', 'ti-arrows-exchange'], ['ajustes-por-producto', 'Ajustes por producto', 'ti-adjustments-horizontal'], ['kardex-con-costos', 'Kardex con costos', 'ti-report-money'], ['existencias-inventario', 'Existencias', 'ti-packages'], ['ubicaciones', 'Ubicaciones', 'ti-map-pin']];
  const col = (titulo, tipo = 'texto') => ({ titulo, tipo }), texto = (t, a, v, h) => ({ t, tipo: 'texto', a, v, h }), hora = (x) => new Date(x).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' });
  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS['lector-celular'] = (cont) => pantalla(cont, { titulo: 'Celular como lector', icono: 'ti-device-mobile', grupo: 'Inventarios · Procesos', modulo: 'inventarios', clase: 'lc-pantalla', espera: 'Abriendo el lector…' }, (p) => {
    let bod = new Map(); const hay = () => habil(), un = () => suma(E.lista, (x) => x.n), exi = (x) => suma(x.ex, (y) => y[1]), celu = movil();
    alCambiar = () => { if (!cont.isConnected || !propia()) { alCambiar = null; return; } p.pintar(true); };
    const panel = () => { const si = E.estado === 'ENLAZADO';
      return `<section class="av-c lc-panel"><header><h3>${celu ? 'Leer con este celular' : si ? 'Celular enlazado' : 'Enlazar el celular'}</h3></header>${celu ? `<button type="button" class="boton primario lc-grande" data-accion="camara">${ico('ti-scan')} Leer con la cámara</button><p class="ga-nota">Apunta a un código tras otro: cada uno se agrega a la lista.</p>` : si ? `<p class="lc-estado si">${ico('ti-device-mobile-check')} <span>Listo: lee un producto con el celular y aparece en la lista</span></p><button type="button" class="boton secundario" data-accion="soltar">${ico('ti-unlink')} Desenlazar</button>` : `${cuadroQr()}<p class="lc-estado">${ico('ti-loader')} <span>Esperando al celular</span></p>${PASOS}<button type="button" class="boton secundario-sm" data-accion="camara">${ico('ti-camera')} Usar la cámara de este equipo</button>`}
        <div class="lc-ir"><h4>También funciona en</h4>${DESTINOS.map(([id, t, i]) => `<a href="#/inventarios/${id}">${ico(i)} ${t}</a>`).join('')}</div></section>`; };
    return {
      filtros: () => '', acciones: () => (hay() ? `${window.ETIQUETAS.boton()}${p.boton('vaciar', 'ti-eraser', 'Vaciar la lista')}` : ''),
      async cargar() { if (!hay()) return; if (!celu) enlazar(); const { data, error } = await p.sb.from('bodegas').select('id, codigo, nombre').eq('localidad_id', p.ctx.sel.loc); if (error) throw error; bod = new Map(data.map((b) => [b.id, `${b.codigo} · ${b.nombre}`])); },
      kpis: () => (hay() ? [['ti-packages', 'Productos leídos', cant(E.lista.length), 'En la lista'], ['ti-scan', 'Unidades leídas', cant(un()), 'Cada lectura suma 1'], ['ti-stack-2', 'Existencia', cant(suma(E.lista, exi)), 'De los productos leídos'], ['ti-barcode-off', 'No encontrados', cant(E.malos), 'Códigos fuera del catálogo']] : []),
      vista: () => (hay() ? `<div class="lc-dosp">${panel()}${p.hueco('lecturas')}</div>` : '<section class="panel"><p class="vacio">El celular como lector solo está disponible en la empresa 1-01.</p></section>'),
      tablas: { lecturas: (exp) => ({ titulo: 'Productos leídos con el celular', hoja: 'Lecturas', filas: E.lista, vacio: 'Lee un código de barras: el producto aparece aquí con su existencia.', nota: 'La lista es solo de consulta: no cambia el inventario.',
        det: (x) => (x.ex.length ? () => ({ titulo: `Existencia de ${x.nombre}`, columnas: [col('Bodega'), col('Existencia', 'numero')], filas: x.ex.map(([b, q]) => ({ valores: [bod.get(b) || String(b), q] })), total: ['Total', exi(x)] }) : null),
        cols: [texto('Hora', 9, (x) => hora(x.hora)), texto('Código', 13, (x) => x.codigo), texto('Código de barras', 17, (x) => x.barras), texto('Producto', 46, (x) => x.nombre), { t: 'Existencia', tipo: 'num', a: 12, v: exi }, { t: 'Leído', tipo: 'num', a: 10, v: (x) => x.n }, { t: 'Diferencia', tipo: 'num', a: 12, v: (x) => x.n - exi(x) },
          ...(exp ? [] : [texto('Acciones', 10, () => '', (x) => `<span class="ci-acc"><button type="button" class="icono-boton" data-accion="menos" data-id="${x.id}" title="Quitar una unidad" aria-label="Quitar una unidad">${ico('ti-minus')}</button><button type="button" class="icono-boton" data-accion="mas" data-id="${x.id}" title="Agregar una unidad" aria-label="Agregar una unidad">${ico('ti-plus')}</button><button type="button" class="icono-boton" data-accion="quitar" data-id="${x.id}" title="Quitar de la lista" aria-label="Quitar de la lista">${ico('ti-trash')}</button></span>`)])], pie: ['Total', '', '', '', suma(E.lista, exi), un(), un() - suma(E.lista, exi), ''] }) },
      clic: (a, b) => { const i = E.lista.findIndex((x) => x.id === Number(b.dataset.id)), x = E.lista[i]; if (a === 'camara') return camara(); if (a === 'soltar') { soltar(); return enlazar(); }
        if (a === 'etiquetas') return E.lista.length ? window.ETIQUETAS.deLotes(p.ctx.sel.loc, 'Productos leídos con el celular', E.lista.map((y) => ({ producto_id: y.id, existencia: exi(y) }))) : window.FIN.aviso('Todavía no has leído productos.');
        if (a === 'vaciar') { if (!E.lista.length && !E.malos) return; if (!confirm('¿Vaciar la lista de productos leídos?')) return; E.lista = []; E.malos = 0; return cambia(); } if (!x) return; if (a === 'mas') x.n++; if (a === 'menos') x.n = Math.max(1, x.n - 1); if (a === 'quitar') E.lista.splice(i, 1); cambia(); },
      hojas: () => ({ ids: ['lecturas'], archivo: `Lecturas_celular_${p.hoy}`, parametros: [`Empresa: ${p.empresa()}`, `Al ${p.dia(p.hoy)}`] })
    };
  });
  window.LECTOR_CELULAR = { qr, recibir, estado: () => E.estado, enlace };
})();
