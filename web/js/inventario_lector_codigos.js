// Lectura de códigos de barras con la cámara (celular, tableta o computadora): EAN-13, EAN-8, UPC-A, Code 128 y Code 39.
// Usa el lector del navegador cuando lo trae (Android); si no (iPhone, Windows), el de este archivo, sin servicios externos.
// Un código se da por bueno cuando sale igual dos veces seguidas; el mismo código se vuelve a tomar al alejarlo de la cámara.
(function () {
  const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map((x) => [...x].map(Number));
  const G = L.map((x) => [...x].reverse()), PARIDAD = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232').split(' ').map((x) => [...x].map(Number));
  const C39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn', $: 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn' };
  const DE39 = Object.fromEntries(Object.entries(C39).map(([k, v]) => [v, k]));
  const verificador = (d) => (10 - ([...d].reverse().reduce((t, c, i) => t + Number(c) * (i % 2 ? 1 : 3), 0) % 10)) % 10;

  // Anchos de las barras de un renglón, con el borde calculado entre dos puntos para que sirva un código pequeño o algo borroso.
  // modo 0: normal; 1: código muy cerca (barras anchas); 2: imagen borrosa (se afila antes de medir).
  function anchos(g, paso, ini, n, modo = 0) {
    let v = new Float32Array(n); const ac = new Float64Array(n + 1); for (let i = 0; i < n; i++) v[i] = g[ini + i * paso];
    if (modo === 2) { const o = v; v = new Float32Array(n); for (let i = 0; i < n; i++) { const a = o[Math.max(0, i - 3)], b = o[Math.min(n - 1, i + 3)], c = o[Math.max(0, i - 2)], d = o[Math.min(n - 1, i + 2)]; v[i] = o[i] + 1.9 * (o[i] - (a + b + c + d) / 4); } }
    for (let i = 0; i < n; i++) ac[i + 1] = ac[i] + v[i];
    const w = Math.max(12, modo === 1 ? n >> 3 : modo === 2 ? n >> 4 : n >> 5), r = [], sg = (i) => { const a = Math.max(0, i - w), b = Math.min(n, i + w + 1); return v[i] - (ac[b] - ac[a]) / (b - a); };
    let min = 999, max = -999; for (let i = 0; i < n; i++) { if (v[i] < min) min = v[i]; if (v[i] > max) max = v[i]; } if (max - min < 24) return null;
    const tol = (max - min) * 0.04; let d0 = sg(0), oscuro = d0 < 0, desde = 0; const primero = oscuro;
    for (let i = 1; i < n; i++) { const d = sg(i); if (oscuro ? d > tol : d < -tol) { const c = d === d0 ? i : Math.max(desde, i - d / (d - d0)); r.push(c - desde); desde = c; oscuro = !oscuro; } d0 = d; }
    r.push(n - desde); return { r, k: primero ? 0 : 1 }; // k: primera barra negra
  }
  function digito(r, i, tabla, mod) {
    const s = r[i] + r[i + 1] + r[i + 2] + r[i + 3]; if (s < mod * 5 || s > mod * 9.2) return null; let m = 9, q = null;
    for (const [t, ps] of tabla) for (let d = 0; d < 10; d++) { let e = 0; for (let j = 0; j < 4; j++) e += Math.abs((r[i + j] * 7) / s - ps[d][j]); if (e < m) { m = e; q = [d, t]; } }
    return m < 1.7 ? q : null;
  }
  const igual = (r, i, n, mod) => { for (let j = 0; j < n; j++) if (r[i + j] < mod * 0.35 || r[i + j] > mod * 1.9) return false; return true; };
  function ean(r, i, n) {
    const total = n === 6 ? 59 : 43; if (i + total > r.length) return null; let s = 0; for (let j = 0; j < total; j++) s += r[i + j]; const mod = s / (n === 6 ? 95 : 67);
    if ((r[i - 1] ?? 99) < mod * 4 || (r[i + total] ?? 99) < mod * 4 || !igual(r, i, 3, mod) || !igual(r, i + 3 + n * 4, 5, mod) || !igual(r, i + total - 3, 3, mod)) return null;
    let t = '', p = ''; for (let k = 0; k < n; k++) { const x = digito(r, i + 3 + k * 4, n === 6 ? [['L', L], ['G', G]] : [['L', L]], mod); if (!x) return null; t += x[0]; p += x[1]; }
    for (let k = 0; k < n; k++) { const x = digito(r, i + 8 + n * 4 + k * 4, [['R', L]], mod); if (!x) return null; t += x[0]; }
    if (n === 6) { const a = PARIDAD.indexOf(p); if (a < 0) return null; t = a + t; } return verificador(t.slice(0, -1)) === Number(t.at(-1)) ? t : null;
  }
  function simbolo(r, i, c0 = 0) { const s = r[i] + r[i + 1] + r[i + 2] + r[i + 3] + r[i + 4] + r[i + 5]; let m = 9, q = -1; for (let c = c0; c < 106; c++) { let e = 0; for (let j = 0; j < 6 && e < m; j++) e += Math.abs((r[i + j] * 11) / s - C128[c][j]); if (e < m) { m = e; q = c; } } return m < 2.1 ? [q, s] : null; }
  function c128(r, i) {
    const a = i + 19 <= r.length && simbolo(r, i, 103); if (!a || a[0] < 103 || (r[i - 1] ?? 99) < a[1] * 0.4) return null; const cs = [a[0]]; let j = i + 6;
    for (; j + 7 <= r.length; j += 6) { const x = simbolo(r, j); if (x && Math.abs(x[1] / a[1] - 1) < 0.25 && x[0] < 103) { cs.push(x[0]); continue; } const s = r.slice(j, j + 7).reduce((t, y) => t + y, 0), f = [2, 3, 3, 1, 1, 1, 2]; if (Math.abs(s / a[1] - 13 / 11) > 0.25 || f.reduce((t, y, k) => t + Math.abs((r[j + k] * 13) / s - y), 0) > 2.6) return null; break; }
    if (j + 7 > r.length || cs.length < 3) return null; const ver = cs.pop(); if (cs.reduce((t, c, k) => t + c * (k || 1), 0) % 103 !== ver) return null;
    let m = 'ABC'[cs[0] - 103], t = '', una = null; for (const c of cs.slice(1)) { const u = una || m; una = null;
      if (u === 'C') { if (c < 100) t += String(c).padStart(2, '0'); else if (c < 102) m = c === 100 ? 'B' : 'A'; continue; }
      if (c < 96) { t += String.fromCharCode(u === 'A' && c > 63 ? c - 64 : c + 32); continue; } if (c === 98) una = u === 'A' ? 'B' : 'A'; else if (c === 99) m = 'C'; else if (c === 100 && m === 'A') m = 'B'; else if (c === 101 && m === 'B') m = 'A'; }
    return /^[\x20-\x7e]{2,}$/.test(t) ? t : null;
  }
  function c39(r, i) {
    const letra = (j) => { if (j + 9 > r.length) return null; const x = r.slice(j, j + 9), o = [...x].sort((a, b) => b - a); if (o[2] < o[3] * 1.35) return null; const lim = (o[2] + o[3]) / 2; return [DE39[x.map((y) => (y > lim ? 'w' : 'n')).join('')], x.reduce((a, b) => a + b, 0)]; };
    const a = letra(i); if (a?.[0] !== '*' || (r[i - 1] ?? 99) < a[1] * 0.3) return null; let t = ''; for (let j = i + 10; ; j += 10) { const x = letra(j); if (!x?.[0] || Math.abs(x[1] / a[1] - 1) > 0.3 || r[j - 1] > a[1] * 0.35) return null; if (x[0] === '*') return t.length > 2 ? t : null; t += x[0]; }
  }
  function renglon(a) {
    if (!a || a.r.length < 30) return null;
    for (const [r, k] of [[a.r, a.k], [[...a.r].reverse(), (a.r.length - 1 - a.k) % 2]]) for (let i = k; i + 19 <= r.length; i += 2) { const t = ean(r, i, 6) || ean(r, i, 4) || c128(r, i) || c39(r, i); if (t) return t; }
    return null;
  }
  // g: imagen en grises (w × h). Prueba renglones desde el centro hacia afuera, columnas (código de pie) y diagonales suaves.
  function leer(g, w, h, vuelta = -1) {
    const t = new Map(), suma = (x) => { if (!x) return null; const n = (t.get(x) || 0) + 1; t.set(x, n); return n > 1 ? x : null; };
    // En la cámara cada cuadro prueba una parte (vuelta), para que un teléfono lento no se trabe; -1: todo.
    const van = (n) => vuelta < 0 || vuelta % 4 === n;
    for (const modo of [0, 1, 2]) if (!modo || van(modo - 1)) for (let k = 0; k < 15; k++) { const y = Math.round(h / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (h / 17)), x = suma(renglon(anchos(g, 1, y * w, w, modo))); if (x) return x; }
    if (van(2)) for (const p of [0.18, -0.18, 0.36, -0.36]) for (const c of [0.5, 0.4, 0.6]) { const v = new Uint8ClampedArray(w); for (let i = 0; i < w; i++) { const y = Math.round(h * c + (i - w / 2) * p); v[i] = y >= 0 && y < h ? g[y * w + i] : 128; } const x = suma(renglon(anchos(v, 1, 0, w))); if (x) return x; }
    if (van(3)) for (const modo of [0, 1]) for (let k = 0; k < 9; k++) { const c = Math.round(w / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (w / 11)), x = suma(renglon(anchos(g, w, c, h, modo))); if (x) return x; }
    return [...t.keys()][0] || null;
  }
  const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'code_128', 'code_39'];
  async function nativo() { try { const s = 'BarcodeDetector' in window ? await window.BarcodeDetector.getSupportedFormats() : [], f = FORMATOS.filter((x) => s.includes(x)); return f.length > 3 ? new window.BarcodeDetector({ formats: f }) : null; } catch { return null; } }

  // Enciende la cámara en el video y entrega cada código una sola vez mientras siga a la vista. Devuelve { luz, encender, cambiar, otra, fin }.
  async function camara(video, alLeer, id = null) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara. Abre el sistema con https en Edge, Chrome o Safari.');
    let flujo; try { flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1920 }, height: { ideal: 1080 }, ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'environment' } }) } }); }
    catch (e) { throw new Error({ NotAllowedError: 'Permite el uso de la cámara en el navegador para leer los códigos.', NotFoundError: 'No se encontró una cámara en este equipo.', NotReadableError: 'Otro programa está usando la cámara: ciérralo e intenta de nuevo.' }[e.name] || 'No se pudo encender la cámara.'); }
    const pista = flujo.getVideoTracks()[0], cap = pista.getCapabilities?.() || {}; let vive = true, vuelta = 0, ultimo = '', visto = 0, previo = '', cuando = 0;
    const fin = () => { vive = false; flujo.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
    video.srcObject = flujo; await video.play().catch(() => {}); if (cap.focusMode?.includes('continuous')) pista.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    const det = await nativo(), lienzo = document.createElement('canvas'), cx = lienzo.getContext('2d', { willReadFrequently: true });
    async function cuadro() {
      const W = video.videoWidth, H = video.videoHeight; if (!W || video.paused) return null; if (det) return (await det.detect(video).catch(() => []))[0]?.rawValue || null;
      // Solo el centro de la imagen: lo que queda dentro del recuadro de la pantalla.
      const a = Math.round(Math.min(W * 0.9, H * 1.6)), b = Math.round(Math.min(H * 0.6, a * 0.7)), e = Math.min(1, 1100 / a), w = Math.round(a * e), h = Math.round(b * e); lienzo.width = w; lienzo.height = h;
      cx.drawImage(video, (W - a) / 2, (H - b) / 2, a, b, 0, 0, w, h); const d = cx.getImageData(0, 0, w, h).data, g = new Uint8ClampedArray(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; return leer(g, w, h, vuelta++);
    }
    (async () => {
      while (vive) { const x = await cuadro().catch(() => null), t = performance.now(); if (!vive) return;
        if (x && x === ultimo && t - visto < 1200) visto = t; else if (x) { if (x === previo && t - cuando < 1200) { ultimo = x; visto = t; previo = ''; alLeer(x); } else { previo = x; cuando = t; } }
        await new Promise((z) => setTimeout(z, 70)); }
    })();
    return { id: pista.getSettings?.().deviceId, luz: !!cap.torch, encender: (si) => pista.applyConstraints({ advanced: [{ torch: si }] }).catch(() => {}), fin,
      camaras: async () => (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((x) => x.kind === 'videoinput').map((x) => x.deviceId) };
  }
  window.LECTOR_CODIGOS = { leer, camara, verificador };
})();
