// Lecturas completas: Supabase entrega como máximo 1,000 filas por consulta y no avisa que cortó la lista.
// Así, al crecer una empresa, los catálogos, las existencias o los movimientos se veían incompletos en las pantallas
// que no leían por páginas. Este «fetch» se le da al cliente: cuando una lectura de tabla sin rango llega al tope,
// pide las páginas que faltan y las entrega juntas. Las que ya piden su rango (limit/offset) no cambian.
(function () {
  const PAGINA = 1000, TOPE = 100000;
  window.LECTURA_COMPLETA = async function (url, opciones = {}) {
    const metodo = (opciones.method || 'GET').toUpperCase(), texto = String(url?.url || url);
    if (metodo !== 'GET' || !/\/rest\/v1\/(?!rpc\/)/.test(texto)) return fetch(url, opciones);
    const u = new URL(texto), limite = Number(u.searchParams.get('limit')) || 0;
    const cab = new Headers(opciones.headers || {});
    if (u.searchParams.has('offset') || (limite && limite <= PAGINA) || cab.has('Range') || /pgrst\.object|csv/.test(cab.get('Accept') || '')) return fetch(url, opciones);
    const r = await fetch(url, opciones);
    if (!r.ok) return r;
    let filas; try { filas = await r.clone().json(); } catch { return r; }
    if (!Array.isArray(filas) || filas.length !== PAGINA) return r;
    // Orden sin empates para que ninguna fila se repita o falte entre páginas; por eso se vuelve a leer desde la primera.
    const orden = u.searchParams.get('order') || '', tieneId = filas[0] && 'id' in filas[0] && !/(^|,)id(\.|,|$)/.test(orden);
    if (tieneId) u.searchParams.set('order', orden ? `${orden},id.asc` : 'id.asc');
    const tope = Math.min(limite || TOPE, TOPE);
    const pagina = async (i) => {
      const v = new URL(u); v.searchParams.set('offset', String(i)); v.searchParams.set('limit', String(Math.min(PAGINA, tope - i)));
      const x = await fetch(v.toString(), opciones); if (!x.ok) throw x; return x.json();
    };
    try {
      const todas = tieneId ? await pagina(0) : filas;
      for (let i = PAGINA, sigue = todas.length === PAGINA; sigue && i < tope; i += 3 * PAGINA) {
        const xs = await Promise.all([0, 1, 2].map((k) => i + k * PAGINA).filter((k) => k < tope).map(pagina));
        xs.forEach((x) => { for (const f of x) todas.push(f); });
        sigue = xs.every((x) => x.length === PAGINA);
      }
      const h = new Headers(r.headers); ['content-length', 'content-encoding'].forEach((k) => h.delete(k));
      const total = (r.headers.get('content-range') || '').split('/')[1]; if (total) h.set('content-range', `0-${todas.length - 1}/${total}`);
      return new Response(JSON.stringify(todas), { status: 200, headers: h });
    } catch (e) { if (e instanceof Response) return e; throw e; }
  };
})();
