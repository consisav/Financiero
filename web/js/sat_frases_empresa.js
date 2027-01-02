// Integraciones SAT · Mantenimientos · FEL · Frases FEL por empresa (script 821).
// Arriba las empresas con su facturación electrónica (maestro); abajo las frases de la elegida (detalle): si están asignadas,
// cuándo salen en la factura y en cuántos documentos certificados aparecen, incluidos los migrados del sistema anterior.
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
    const conFel = (e) => e.docs > 0 || e.tiene_emisor || e.asignadas.length > 0;
    const sale = (e, x) => {
      const as = e.asignadas.map((a) => F(a.frase)).filter(Boolean); if (!as.some((a) => a.id === x.id)) return '';
      if (x.tipo === 4 && ESC4[x.escenario]) return ESC4[x.escenario];
      const p = Math.min(...as.filter((a) => a.tipo === x.tipo && !(x.tipo === 4 && ESC4[a.escenario])).map((a) => a.escenario));
      return p !== x.escenario ? `No sale: va la ${x.tipo}-${p}` : x.tipo === 4 ? 'En las demás facturas exentas' : 'En todas las facturas';
    };
    const lineas = (e) => D.frases.map((x) => { const a = e.asignadas.find((y) => y.frase === x.id), u = e.usadas.find((y) => y.tipo === x.tipo && y.escenario === x.escenario); return { ...x, a, u, est: a ? (u ? 'AU' : 'A') : u ? 'U' : 'D', sale: sale(e, x) }; });
    const faltan = (e) => lineas(e).filter((x) => x.est === 'U');
    const empresas = (f) => { const q = f.q.trim().toLowerCase(); return D.empresas.filter((e) => (f.emp || conFel(e)) && (!q || `${e.codigo} ${e.nombre} ${e.emisor || ''} ${e.nit || ''}`.toLowerCase().includes(q))); };
    const frases = (e, f) => lineas(e).filter((x) => (!f.tipo || x.tipo === Number(f.tipo)) && (f.ver || x.est !== 'D'));
    const asig = (e) => e.asignadas.map((a) => F(a.frase)).filter(Boolean).sort((a, b) => a.tipo - b.tipo || a.escenario - b.escenario).map(cod).join(', ');
    const sit = (e) => (!e.asignadas.length ? ['Sin frases', 'r'] : faltan(e).length ? ['Por revisar', 'a'] : ['Completa', 'v']);
    const COLE = [['Código', 'texto', (e) => e.codigo], ['Empresa', 'texto', (e) => e.nombre, (e) => nt(e.nombre)], ['Nombre del emisor', 'texto', (e) => e.emisor || '', (e) => nt(e.emisor)], ['NIT', 'texto', (e) => e.nit || ''], ['Frases asignadas', 'texto', asig], ['DTE certificados', 'numero', (e) => n0(e.docs)], ['Estado', 'texto', (e) => sit(e)[0], (e) => chip(...sit(e))]];
    const COLF = () => [['Frase', 'texto', cod, (x) => `<b>${cod(x)}</b>`], ['Tipo de frase', 'texto', (x) => tipo(x.tipo)], ['Descripción', 'texto', (x) => x.descripcion || '', (x) => nt(x.descripcion)], ['Texto en el DTE', 'texto', (x) => x.texto || '', (x) => `<span class="sfe-t notranslate">${esc(x.texto || '')}</span>`],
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
    const todas = (f) => { const xs = empresas(f), cols = COLF();
      return window.CONTA.exportar({ titulo: 'Frases FEL por empresa', orgId: null, locId: null, hoja: 'Frases FEL', archivo: 'frases_fel_por_empresa', parametros: [`${xs.length} empresas`, ...(f.tipo ? [tipo(Number(f.tipo))] : [])], columnas: cols.map(([t, k]) => ({ titulo: t, tipo: 'texto', ancho: t === 'Texto en el DTE' || t === 'Descripción' ? 34 : k === 'numero' ? 10 : 15 })),
        filas: xs.flatMap((e) => [{ tipo: 'grupo', valores: [[nombre(e), e.nit && `NIT ${e.nit}`, sit(e)[0]].filter(Boolean).join(' · '), ...cols.slice(1).map(() => '')] }, ...frases(e, f).map((x) => ({ valores: cols.map(([, , v]) => String(v(x) ?? '')) }))]) }, 'PDF', false); };

    const ctx = C.pantalla(cont, { titulo: 'Frases FEL por empresa', icono: 'ti-quote', grupo: 'Integraciones SAT · Mantenimientos · FEL', f: { q: '', emp: '', tipo: '', ver: '' }, empresa: (c) => { sel = c.sel.loc; },
      cargar: async (c) => { D = await rpc(c, 'sat_frases_empresas', {}); H = new Map(D.empresas.map((e) => [e.id, e])); if (!H.has(sel)) sel = c.sel.loc; },
      filtros: () => [`${C.fBuscar('Empresa, emisor o NIT')}${C.fSel('emp', 'Empresas', [['T', 'Todas las empresas']], { todos: 'Con facturación electrónica' })}${C.fSel('tipo', 'Tipo de frase', D.tipos.map((t) => [t.codigo, `${t.codigo} · ${t.nombre}`]), { todos: 'Todos' })}${C.fSel('ver', 'Mostrar', [['T', 'Todo el catálogo']], { todos: 'Asignadas o usadas' })}`,
        `${D.puede ? boton('nueva', 'Asignar frase', 'ti-plus', { p: 1 }) : ''}${boton('catalogo', 'Tipos y escenarios', 'ti-settings')}${boton('todas', 'Todas las empresas', 'ti-printer')}${C.EXP}`],
      pintar: (c, f) => {
        const xs = empresas(f); if (xs.length && !xs.some((e) => e.id === sel)) sel = xs[0].id;
        c.pDet.innerHTML = '<div class="cul sfe"><div class="sfe-z"></div></div>';
        window.KMD.pintar(c.pDet.querySelector('.sfe-z'), { filas: xs, sel, elegir: (id) => { sel = id; }, cols: COLE, movs: (e) => frases(e, f), colsM: COLF, titulo: nombre, sub: (e) => [e.emisor, e.nit && `NIT ${e.nit}`, e.regimen && `Régimen ISR: ${e.regimen.toLowerCase()}`].filter(Boolean).join(' · ') || 'Sin datos del emisor',
          acciones: (e) => (D.puede && faltan(e).length ? boton('usadas', 'Asignar las usadas', 'ti-checks') : ''), kpis: (e) => [[String(e.asignadas.length), 'Frases asignadas'], [n0(e.docs), 'DTE certificados'], [String(faltan(e).length), 'Usadas sin asignar']], vacio: 'Ninguna empresa con esos filtros.', vacioM: 'La empresa no tiene frases. Presiona «Asignar frase».' });
      },
      cambio: async (e, c) => { const id = Number(e.target.dataset?.fr); if (!id) return; const x = lineas(E()).find((y) => y.id === id); if (!e.target.checked) { e.target.checked = true; return quitar(c, x); } e.target.disabled = true; try { await asignar(c, [id], true); } catch (er) { e.target.checked = false; e.target.disabled = false; aviso(C.texto(er)); } },
      accion: async (a, el, c, f) => {
        if (a === 'nueva') return nueva(c); if (a === 'catalogo') { location.hash = '#/sat/sat-mant-frases'; return null; } if (a === 'todas') return todas(f);
        const e = E(); if (!e) return null;
        if (a === 'docs') return docs(c, lineas(e).find((x) => x.id === Number(el.dataset.i)));
        if (a === 'usadas') { const xs = faltan(e); return C.ventana({ titulo: 'Asignar las frases usadas', sub: nombre(e), textoBoton: 'Asignar', campos: [{ k: 'i', tipo: 'info', ancho: 4, html: () => C.datos(xs.map((x) => [`Frase ${cod(x)}`, x.descripcion])) }], guardar: () => asignar(c, xs.map((x) => x.id), true) }); }
        if (a === 'pdf' || a === 'excel') return C.exportar(Object.assign(Object.create(c), { sel: { ...c.sel, org: e.org, loc: e.id } }), a, { titulo: 'Frases FEL por empresa', parametros: [e.emisor && `Emisor: ${e.emisor}`, e.nit && `NIT: ${e.nit}`, `DTE certificados: ${n0(e.docs)}`].filter(Boolean), cols: COLF(), filas: frases(e, f), total: false });
        return null;
      } });
    return ctx;
  };
})();
