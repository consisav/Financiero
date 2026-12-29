// Botones para poner en cualquier sitio web. Chat: data-canal="CLAVE DEL FORMULARIO". Llamada por internet: data-llamar="CLAVE DE LA CENTRAL".
// <script src="…/js/canalizacion_chat.js" data-canal="…" data-llamar="…" async></script> (se puede usar uno solo o los dos)
(() => {
  const s = document.currentScript, d = s?.dataset || {}, W = (window.__canBotones = window.__canBotones || []);
  const DIB = { c: ['chat', '<path d="M4 5h16v11H9l-5 4z"/>'], v: ['teléfono', '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'] };
  const montar = (k, token) => {
    if (!token || W.includes(k)) return; const lugar = W.push(k) - 1, url = `${new URL('../canalizacion_publico.html', s.src).href}?${k}=${encodeURIComponent(token)}`, z = document.createElement('div'), r = z.attachShadow({ mode: 'open' }), [n, svg] = DIB[k];
    r.innerHTML = `<style>button{position:fixed;right:${18 + lugar * 70}px;bottom:18px;z-index:2147483000;width:58px;height:58px;border-radius:50%;border:0;background:#0b7258;color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.28);display:grid;place-items:center}button:focus-visible{outline:3px solid #7fd6bb}svg{width:28px;height:28px}iframe{position:fixed;right:18px;bottom:88px;z-index:2147483000;width:370px;height:min(600px,calc(100vh - 110px));border:0;border-radius:14px;box-shadow:0 10px 34px rgba(0,0,0,.3);background:#fff}iframe[hidden]{display:none}@media(max-width:480px){iframe{left:8px;right:8px;width:calc(100vw - 16px)}}</style><button type="button" aria-expanded="false" aria-label="Abrir el ${n}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg}</svg></button>`;
    const b = r.querySelector('button'); let f = null;
    b.onclick = () => { if (!f) { f = document.createElement('iframe'); if (k === 'v') f.allow = 'microphone; autoplay; screen-wake-lock'; f.src = url; f.title = n; r.append(f); } else f.hidden = !f.hidden; b.setAttribute('aria-expanded', String(!f.hidden)); b.setAttribute('aria-label', `${f.hidden ? 'Abrir' : 'Cerrar'} el ${n}`); };
    document.body.append(z);
  };
  const todo = () => { montar('c', d.canal); montar('v', d.llamar); };
  if (document.body) todo(); else addEventListener('DOMContentLoaded', todo);
})();
