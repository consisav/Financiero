// Filtro por proveedor de los procesos y reportes de compras: un solo campo, igual en todas las pantallas.
//   const pv = window.PROV.usar(ctx, cont, () => consultar());   // agrega «Proveedor» a la barra de filtros
//   q = pv.q(q);            // consulta con proveedor_id (o la columna que se indique)
//   xs.filter(pv.pasa);     // registros ya leídos: por id, NIT o nombre del proveedor
//   ...pv.par()             // «Proveedor: …» para los parámetros del PDF y el Excel
// Por omisión trae todos. Se busca por código, NIT o nombre; un texto parcial toma a todos los que lo contienen.
(function () {
  'use strict';
  const { esc } = window.UI;
  const nit = (t) => String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const pla = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const cats = new Map(); let serie = 0;
  // Catálogo de proveedores de una o varias empresas; se vuelve a leer a los 5 minutos.
  function catalogo(sb, locs) {
    const k = locs.join(','), x = cats.get(k); if (x && Date.now() - x.h < 3e5) return x.p;
    const p = window.UI.todo(sb.from('proveedores').select('id, codigo, nit, nombre_comercial, nombre_fiscal').in('localidad_id', locs).order('nombre_comercial').order('id'))
      .then((r) => { if (r.error) throw r.error; return (r.data || []).map((y) => ({ ...y, txt: `${y.codigo} · ${y.nombre_comercial || y.nombre_fiscal || ''}`, n: nit(y.nit), ns: [pla(y.nombre_comercial), pla(y.nombre_fiscal)].filter(Boolean) })); });
    cats.set(k, { h: Date.now(), p }); p.catch(() => cats.delete(k)); return p;
  }
  function usar(ctx, cont, recargar, op = {}) {
    const lista = `fp-prov-${++serie}`, locs = () => (op.locs ? op.locs() : [ctx.sel.loc]).filter(Boolean), llave = () => locs().join(','), si = () => (op.si ? !!op.si() : true);
    let sel = null, cat = [], catK = '', turno = 0; // sel: { txt, k: empresas, ids, nits, noms, libre }
    const activo = () => (sel && sel.k === llave() && si() ? sel : null);
    function resolver(texto) {
      const txt = String(texto || '').trim(), t = pla(txt); if (!t) return null;
      let xs = cat.filter((p) => pla(p.txt) === t); const exacto = xs.length;
      if (!xs.length) xs = cat.filter((p) => String(p.codigo) === txt || (p.n && p.n === nit(txt)) || p.ns.includes(t));
      const libre = !xs.length; if (libre) xs = cat.filter((p) => p.ns.some((n) => n.includes(t)) || (p.n && nit(txt).length > 3 && p.n.includes(nit(txt))));
      return { txt: !exacto && xs.length === 1 ? xs[0].txt : txt, k: llave(), ids: new Set(xs.map((p) => p.id)), nits: new Set(xs.map((p) => p.n).filter((n) => n && n !== 'CF')), noms: new Set(xs.flatMap((p) => p.ns)), libre: libre ? t : '' };
    }
    async function leerCat() {
      const k = llave(), t = ++turno; if (!k) { cat = []; return; }
      if (k !== catK) { let xs = []; try { xs = await catalogo(ctx.sb, locs()); } catch { /* sin catálogo: se busca por el texto */ } if (t !== turno) return; cat = xs; catK = k; }
      const d = cont.querySelector(`#${lista}`); if (d) d.innerHTML = cat.map((p) => `<option value="${esc(p.txt)}"${p.nit ? ` label="NIT ${esc(p.nit)}"` : ''}></option>`).join('');
    }
    const campo = () => `<label class="campo fp-prov"><span>Proveedor</span><input type="search" name="fpProveedor" list="${lista}" value="${esc(activo()?.txt || '')}" placeholder="Todos los proveedores" autocomplete="off" title="Código, NIT o nombre. Vacío: todos los proveedores"></label><datalist id="${lista}"></datalist>`;
    const antes = ctx.filtros;
    ctx.filtros = function (extra = '', acciones = '') {
      const ver = si() && !!ctx.sel.loc; antes(`${ver ? campo() : ''}${extra}`, acciones); ctx.pFil.classList.toggle('fp-con', ver); if (ver) leerCat();
    };
    async function elegir(el) {
      await leerCat(); const n = resolver(el.value), igual = (n?.txt || '') === (activo()?.txt || ''); if (n && el.isConnected && el.value !== n.txt) el.value = n.txt;
      if (igual) return; sel = n; recargar();
    }
    // En captura: el campo es de este filtro y las pantallas no tienen que conocerlo.
    cont.addEventListener('change', (e) => { if (e.target.name === 'fpProveedor' && cont.contains(e.target)) { e.stopImmediatePropagation(); elegir(e.target); } }, true);
    cont.addEventListener('input', (e) => { if (e.target.name !== 'fpProveedor') return; e.stopImmediatePropagation(); if (!e.target.value ? activo() : cat.some((p) => p.txt === e.target.value)) elegir(e.target); }, true);
    const pv = {
      get activo() { return !!activo(); }, get nombre() { return activo()?.txt || ''; }, get valor() { const s = activo(); return s ? { ids: [...s.ids], nits: [...s.nits], nombres: [...s.noms], texto: s.libre } : null; },
      clave: () => activo()?.txt || '',
      // Consulta por el id del proveedor. Sin ninguno que coincida no debe traer nada.
      q(q, columna = 'proveedor_id') { const s = activo(); return s ? q.in(columna, s.ids.size ? [...s.ids].slice(0, 400) : [-1]) : q; },
      // Un registro: si guarda el id del proveedor vale ese; si no, su NIT o su nombre.
      pasa(x) {
        const s = activo(); if (!s) return true; if (!x) return false; if (x.proveedor_id != null) return s.ids.has(Number(x.proveedor_id));
        const n = nit(x.nit ?? x.nit_emisor), m = pla(x.proveedor_nombre || x.nombre_emisor || x.nombre || x.proveedor);
        return (!!n && s.nits.has(n)) || (!!m && (s.noms.has(m) || (!!s.libre && m.includes(s.libre))));
      },
      // Un texto con varios proveedores separados por comas.
      enTexto(t) { const s = activo(); if (!s) return true; const m = pla(t); return !!m && ([...s.noms].some((n) => m.includes(n)) || (!!s.libre && m.includes(s.libre))); },
      par: () => (si() ? [`Proveedor: ${activo()?.txt || 'Todos'}`] : []),
      quitar() { sel = null; }
    };
    return pv;
  }
  // Pantallas con sus propios campos: los proveedores que aparecen en los documentos, en orden alfabético.
  const opciones = (docs) => [...new Set((docs || []).map((d) => String(d.proveedor || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  window.PROV = { usar, opciones };
})();
