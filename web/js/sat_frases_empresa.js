// Integraciones SAT · Mantenimientos · FEL · Frases FEL por empresa (script 821).
// Solo la empresa en la que se está: sus datos como emisor y sus frases (asignadas o usadas en sus documentos certificados,
// incluidos los migrados), cuándo sale cada una en la factura y en cuántos documentos aparece.
(function () {
  const C = window.CRE, { esc, aviso, boton, rpc, fmt, icono } = C, chip = window.CUL.chip;
  const n0 = (v) => Number(v || 0).toLocaleString('en-US'), nt = (t) => `<span class="notranslate">${esc(t || '')}</span>`;
  const dia = (v) => (v ? new Date(v).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const DTE = { FACT: 'Factura', FCAM: 'Factura cambiaria', NCRE: 'Nota de crédito', NDEB: 'Nota de débito', NABN: 'Nota de abono', FESP: 'Factura especial', FPEQ: 'Factura pequeño contribuyente', FCAP: 'Factura cambiaria pequeño contribuyente', RDON: 'Recibo por donación', RECI: 'Recibo' };
  const EST = { AU: ['Asignada y usada', 'v'], A: ['Asignada sin uso', 'z'], U: ['Usada sin asignar', 'a'], D: ['Disponible', ''] };
  // Cuándo sale cada frase asignada: la misma regla del XML que se certifica (una por tipo; las exenciones, según el documento).
  const ESC4 = { 1: 'En exportaciones', 9: 'En medicamentos genéricos exentos', 22: 'En notas cuyo origen no lleva IVA' };

  window.PANTALLAS['sat-mant-frases-empresa'] = function (cont) {
    let D = { empresas: [], frases: [], tipos: [], puede: false }, sel = null, H = new Map();
    const F = (id) => D.frases.find((x) => x.id === id), cod = (x) => `${x.tipo}-${x.escenario}`, E = () => H.get(sel);
    const tipo = (t) => D.tipos.find((x) => x.codigo === t)?.nombre || `Tipo ${t}`;
    const sale = (e, x) => {
      const as = e.asignadas.map((a) => F(a.frase)).filter(Boolean); if (!as.some((a) => a.id === x.id)) return '';
      if (x.tipo === 4 && ESC4[x.escenario]) return ESC4[x.escenario];
      const p = Math.min(...as.filter((a) => a.tipo === x.tipo && !(x.tipo === 4 && ESC4[a.escenario])).map((a) => a.escenario));
      return p !== x.escenario ? `No sale: va la ${x.tipo}-${p}` : x.tipo === 4 ? 'En las demás facturas exentas' : 'En todas las facturas';
    };
    const lineas = (e) => D.frases.map((x) => { const a = e.asignadas.find((y) => y.frase === x.id), u = e.usadas.find((y) => y.tipo === x.tipo && y.escenario === x.escenario); return { ...x, a, u, est: a ? (u ? 'AU' : 'A') : u ? 'U' : 'D', sale: sale(e, x) }; });
    const faltan = (e) => lineas(e).filter((x) => x.est === 'U');
    const frases = (e, f) => lineas(e).filter((x) => x.est !== 'D' && (!f.tipo || x.tipo === Number(f.tipo)));
    const tipos = (e) => [...new Set(lineas(e).filter((x) => x.est !== 'D').map((x) => x.tipo))];
    const COLF = () => [['Frase', 'texto', cod, (x) => `<b class="sfe-f">${cod(x)}</b>`], ['Tipo de frase', 'texto', (x) => tipo(x.tipo)], ['Descripción', 'texto', (x) => x.descripcion || '', (x) => nt(x.descripcion)], ['Texto en el DTE', 'texto', (x) => x.texto || '', (x) => `<span class="sfe-t notranslate">${esc(x.texto || '')}</span>`],
      ['Asignada', 'texto', (x) => (x.a ? 'Sí' : 'No'), (x) => (D.puede ? `<input type="checkbox" data-fr="${x.id}" ${x.a ? 'checked' : ''} aria-label="Asignar la frase ${cod(x)}">` : x.a ? 'Sí' : 'No')],
      ['Sale en la factura', 'texto', (x) => x.sale], ['DTE con la frase', 'numero', (x) => (x.u ? n0(x.u.n) : ''), (x) => (x.u ? `<button type="button" class="sfe-d" data-a="docs" data-i="${x.id}" title="Ver documentos">${n0(x.u.n)} ${icono('ti-list-search')}</button>` : '')],
      ['Primera vez', 'texto', (x) => dia(x.u?.primera)], ['Última vez', 'texto', (x) => dia(x.u?.ultima)], ['Estado', 'texto', (x) => EST[x.est][0], (x) => chip(...EST[x.est])]];
    const nombre = (e) => `${e.codigo} · ${e.nombre}`;

    async function asignar(c, ids, si) { const n = await rpc(c, 'sat_frases_asignar', { p_loc: sel, p_frases: ids, p_asignar: si }); await c.recargar(); aviso(!n ? 'No hubo cambios' : si ? (n === 1 ? 'Frase asignada' : `${n} frases asignadas`) : 'Frase quitada'); }
    const quitar = (c, x) => C.ventana({ titulo: `Quitar la frase ${cod(x)}`, sub: nombre(E()), textoBoton: 'Quitar la frase', campos: [{ k: 'd', tipo: 'info', ancho: 4, html: () => C.datos([['Descripción', x.descripcion], ['Sale en la factura', x.sale], ['DTE con la frase', n0(x.u?.n)]]) }, { k: 'a', tipo: 'info', ancho: 4, html: () => 'Las próximas facturas de la empresa ya no la llevarán. Los documentos certificados no cambian.' }], guardar: () => asignar(c, [x.id], false) });
    const nueva = (c) => { const e = E(), xs = lineas(e).filter((x) => !x.a); if (!xs.length) return aviso('La empresa ya tiene todas las frases del catálogo');
      return C.ventana({ titulo: 'Asignar frase', sub: nombre(e), textoBoton: 'Asignar', valor: { frase: '' }, cambio: (k) => k === 'frase', campos: (v) => { const x = F(Number(v.frase)); return [{ k: 'frase', t: 'Frase', tipo: 'sel', req: true, ancho: 4, op: [['', 'Elige la frase'], ...xs.map((y) => [String(y.id), `${cod(y)} · ${y.descripcion}`])] }, ...(x ? [{ k: 'i', tipo: 'info', ancho: 4, html: () => C.datos([['Tipo de frase', tipo(x.tipo)], ['Texto en el DTE', x.texto]]) }] : [])]; }, guardar: (v) => asignar(c, [Number(v.frase)], true) }); };
    async function docs(c, x) {
      const e = E(), xs = await rpc(c, 'sat_frases_documentos', { p_loc: e.id, p_tipo: x.tipo, p_escenario: x.escenario });
      C.ventana({ titulo: `Documentos con la frase ${cod(x)}`, sub: `${nombre(e)} · ${x.u.n > xs.length ? `los ${n0(xs.length)} más recientes de ${n0(x.u.n)}` : n0(x.u.n)}`, ancho: 'ancha sfe-v', html: () => '<div class="sfe-docs"></div>' });
      const z = document.querySelector('.sfe-docs'); if (z) C.tabla(z, [['Fecha', 'texto', (d) => dia(d.fecha)], ['Tipo de documento', 'texto', (d) => DTE[d.tipo_dte] || d.tipo_dte], ['Serie', 'texto', (d) => d.serie || ''], ['Número', 'texto', (d) => d.numero || ''], ['NIT', 'texto', (d) => d.nit || ''], ['Cliente', 'texto', (d) => d.nombre || '', (d) => `<span class="sfe-t sfe-c notranslate">${esc(d.nombre || '')}</span>`], ['IVA Q', 'numero', (d) => fmt.monto(d.iva)], ['Total Q', 'numero', (d) => fmt.monto(d.total)], ['Estado', 'texto', (d) => d.estado, (d) => chip(d.estado === 'ANULADO' ? 'Anulado' : 'Vigente', d.estado === 'ANULADO' ? 'r' : 'v')]], xs, { vacio: 'Sin documentos.' });
    }
    const ctx = C.pantalla(cont, { titulo: 'Frases FEL por empresa', icono: 'ti-quote', grupo: 'Integraciones SAT · Mantenimientos · FEL', f: { tipo: '' }, empresa: (c, f) => { f.tipo = ''; },
      cargar: async (c) => { D = await rpc(c, 'sat_frases_empresas', {}); H = new Map(D.empresas.map((e) => [e.id, e])); sel = c.sel.loc; },
      filtros: (c, f) => { const e = E(), ts = e ? tipos(e) : []; if (f.tipo && !ts.includes(Number(f.tipo))) f.tipo = '';
        return [ts.length > 1 ? C.fSel('tipo', 'Tipo de frase', ts.map((t) => [t, `${t} · ${tipo(t)}`]), { todos: 'Todos' }) : '', `${e && D.puede ? boton('nueva', 'Asignar frase', 'ti-plus', { p: 1 }) : ''}${ts.length ? C.EXP : ''}`]; },
      pintar: (c, f) => {
        const e = E(); if (!e) { c.pDet.innerHTML = c.vacio('No tienes acceso a esa empresa.', 'ti-quote'); return; }
        const xs = frases(e, f), k = (v, t) => `<div class="ec-kpi"><small>${t}</small><b>${v}</b></div>`;
        c.pDet.innerHTML = `<div class="cul sfe"><div class="kmd"><div class="kmd-r"><div class="kmd-t"><div><small class="notranslate">${esc(e.codigo)}</small><b class="notranslate">${esc(e.nombre)}</b></div>${D.puede && faltan(e).length ? boton('usadas', 'Asignar las usadas', 'ti-checks') : ''}</div>${k(String(e.asignadas.length), 'Frases asignadas')}${k(n0(e.docs), 'DTE certificados')}${faltan(e).length ? k(String(faltan(e).length), 'Usadas sin asignar') : ''}</div>
          ${C.datos([['Nombre del emisor', e.emisor], ['NIT', e.nit], ['Régimen ISR', e.regimen && e.regimen.charAt(0) + e.regimen.slice(1).toLowerCase()]])}<section class="kmd-m"></section></div></div>`;
        C.tabla(c.pDet.querySelector('.kmd-m'), COLF(), xs, { vacio: D.puede ? 'La empresa no tiene frases. Presiona «Asignar frase».' : 'La empresa no tiene frases.' });
      },
      cambio: async (e, c) => { const id = Number(e.target.dataset?.fr); if (!id) return; const x = lineas(E()).find((y) => y.id === id); if (!e.target.checked) { e.target.checked = true; return quitar(c, x); } e.target.disabled = true; try { await asignar(c, [id], true); } catch (er) { e.target.checked = false; e.target.disabled = false; aviso(C.texto(er)); } },
      accion: async (a, el, c, f) => {
        if (a === 'nueva') return nueva(c);
        const e = E(); if (!e) return null;
        if (a === 'docs') return docs(c, lineas(e).find((x) => x.id === Number(el.dataset.i)));
        if (a === 'usadas') { const xs = faltan(e); return C.ventana({ titulo: 'Asignar las frases usadas', sub: nombre(e), textoBoton: 'Asignar', campos: [{ k: 'i', tipo: 'info', ancho: 4, html: () => C.datos(xs.map((x) => [`Frase ${cod(x)}`, x.descripcion])) }], guardar: () => asignar(c, xs.map((x) => x.id), true) }); }
        if (a === 'pdf' || a === 'excel') return C.exportar(c, a, { titulo: 'Frases FEL por empresa', parametros: [e.emisor && `Emisor: ${e.emisor}`, e.nit && `NIT: ${e.nit}`, `DTE certificados: ${n0(e.docs)}`].filter(Boolean), cols: COLF(), filas: frases(e, f), total: false });
        return null;
      } });
    return ctx;
  };
})();
