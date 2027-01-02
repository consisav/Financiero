// Kardex de Avícola, Cultivos y Concentrados: maestro arriba (el producto) y detalle abajo (sus movimientos, del más reciente al más antiguo).
//   KMD.pintar(caja, { filas, sel, cols, movs(x), colsM(x), titulo(x), sub(x), kpis(x, movimientos), acciones(x), elegir(id), vacio, vacioM })
(function () {
  const C = window.CRE, { esc, icono } = C;
  function pintar(z, o) {
    z.className = 'kmd'; const xs = o.filas; if (!xs.length) { z.innerHTML = `<p class="tk-vacio">${o.vacio || 'No hay movimientos para estos filtros.'}</p>`; return; }
    z.innerHTML = '<section class="kmd-p"></section><div class="kmd-r"></div><section class="kmd-m"></section>';
    const [P, R, M] = z.children; let x = xs.find((y) => String(y.id) === String(o.sel)) || xs[0];
    const maestro = (mantener) => C.tabla(P, o.cols, xs, { clic: true, sel: x.id, ...(mantener ? { mantener: true } : { ver: (y) => y === x }) });
    function detalle() {
      const ms = o.movs(x), i = xs.indexOf(x), b = (d, ic, t) => `<button type="button" class="icono-boton" data-kmd="${d}" ${xs[i + d] ? '' : 'disabled'} title="${t}" aria-label="${t}">${icono(ic)}</button>`;
      R.innerHTML = `<div class="kmd-t"><span class="kmd-n">${b(-1, 'ti-chevron-up', 'Anterior')}${b(1, 'ti-chevron-down', 'Siguiente')}</span><div><small>${esc(o.sub?.(x) || '')}</small><b>${esc(o.titulo(x))}</b></div>${o.acciones?.(x) || ''}</div>${o.kpis(x, ms).map(([v, t, c]) => `<div class="ec-kpi ${c || ''}"><small>${t}</small><b>${v}</b></div>`).join('')}`;
      C.tabla(M, o.colsM(x), ms, { vacio: o.vacioM || 'Sin movimientos en el periodo.' });
    }
    const elige = (y, mantener) => { if (!y || y === x) return; x = y; o.elegir?.(x.id); maestro(mantener); detalle(); };
    P.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (!tr || e.target.closest('a, button')) return; elige(xs.find((y) => String(y.id) === tr.dataset.id), true); if (innerWidth <= 767) R.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    R.addEventListener('click', (e) => { const n = e.target.closest('[data-kmd]'); if (n) elige(xs[xs.indexOf(x) + Number(n.dataset.kmd)]); });
    o.elegir?.(x.id); maestro(); detalle();
  }
  window.KMD = { pintar };
})();
