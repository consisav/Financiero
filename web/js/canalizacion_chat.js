// Chat para poner en cualquier sitio web: <script src="…/js/canalizacion_chat.js" data-canal="CLAVE DEL FORMULARIO" async></script>
(() => {
  const s = document.currentScript, t = s?.dataset.canal; if (!t || window.__canChat) return; window.__canChat = true;
  const url = `${new URL('../canalizacion_publico.html', s.src).href}?c=${encodeURIComponent(t)}`;
  const montar = () => {
    const z = document.createElement('div'), r = z.attachShadow({ mode: 'open' });
    r.innerHTML = '<style>button{position:fixed;right:18px;bottom:18px;z-index:2147483000;width:58px;height:58px;border-radius:50%;border:0;background:#0b7258;color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.28);display:grid;place-items:center}button:focus-visible{outline:3px solid #7fd6bb}svg{width:28px;height:28px}iframe{position:fixed;right:18px;bottom:88px;z-index:2147483000;width:370px;height:min(560px,calc(100vh - 110px));border:0;border-radius:14px;box-shadow:0 10px 34px rgba(0,0,0,.3);background:#fff}iframe[hidden]{display:none}@media(max-width:480px){iframe{left:8px;right:8px;width:calc(100vw - 16px)}}</style><button type="button" aria-expanded="false" aria-label="Abrir el chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/></svg></button>';
    const b = r.querySelector('button'); let f = null;
    b.onclick = () => { if (!f) { f = document.createElement('iframe'); f.src = url; f.title = 'Chat'; r.append(f); } else f.hidden = !f.hidden; b.setAttribute('aria-expanded', String(!f.hidden)); b.setAttribute('aria-label', f.hidden ? 'Abrir el chat' : 'Cerrar el chat'); };
    document.body.append(z);
  };
  if (document.body) montar(); else addEventListener('DOMContentLoaded', montar);
})();
