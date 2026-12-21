// Botón «ver» junto a cada lista de transacciones contables (cajas, bancos, compras, parámetros, objetos…):
// abre la transacción con sus cuentas (debe / haber, orden, operación y centro de costo) sin salir de la pantalla.
(function () {
  const SEL = 'select[name="transaccion_id"], select[name="transaccion"], select[data-campo="transaccion"], select[data-k^="transaccion"]';
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function preparar(sel) {
    if (sel.dataset.trxVer || sel.closest('.trx-ver-caja')) return;
    sel.dataset.trxVer = '1';
    const caja = document.createElement('span');
    caja.className = 'trx-ver-caja';
    sel.parentNode.insertBefore(caja, sel);
    caja.appendChild(sel);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'trx-ver';
    b.title = 'Ver la transacción y sus cuentas'; b.setAttribute('aria-label', 'Ver la transacción y sus cuentas');
    b.innerHTML = '<i class="ti ti-eye" aria-hidden="true"></i>';
    caja.appendChild(b);
    const estado = () => { b.disabled = !sel.value; };
    sel.addEventListener('change', estado); estado();
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (sel.value) abrir(Number(sel.value)); });
  }

  async function abrir(id) {
    const sb = window.FIN?.sb; if (!sb) return;
    document.querySelector('.trx-visor')?.remove();
    const v = document.createElement('div');
    v.className = 'trx-visor'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true');
    v.innerHTML = '<div class="trx-visor-caja"><p class="vacio">Cargando la transacción…</p></div>';
    document.body.appendChild(v);
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('[data-trx-cerrar]')) cerrar(); if (e.target.closest('[data-trx-ir]')) cerrar(); });
    try {
      const [t, l] = await Promise.all([
        sb.from('transacciones_contables').select('*').eq('id', id).maybeSingle(),
        sb.from('transaccion_cuentas').select('*').eq('transaccion_id', id).order('orden').order('linea')
      ]);
      if (t.error) throw t.error;
      if (!t.data) throw new Error('La transacción ya no existe.');
      const x = t.data, lineas = l.data || [];
      const idsC = [...new Set(lineas.map((r) => r.cuenta_id).filter(Boolean))], idsK = [...new Set(lineas.map((r) => r.centro_id).filter(Boolean))];
      const [c, k] = await Promise.all([
        idsC.length ? sb.from('cuentas').select('id, codigo, nombre').in('id', idsC) : { data: [] },
        idsK.length ? sb.from('centros_costo').select('id, codigo, nombre').in('id', idsK) : { data: [] }
      ]);
      const cta = new Map((c.data || []).map((r) => [r.id, r])), cen = new Map((k.data || []).map((r) => [r.id, r]));
      const n = (dh) => lineas.filter((r) => r.naturaleza === dh).length;
      const filas = lineas.map((r, i) => {
        const a = cta.get(r.cuenta_id), cc = cen.get(r.centro_id);
        return `<tr><td class="num">${i + 1}</td><td>${esc(a?.codigo || r.cuenta_codigo || '')}</td><td>${a ? esc(a.nombre) : r.cuenta_codigo ? '<i>Cuenta pendiente: no existe en el catálogo</i>' : ''}</td>
          <td class="trx-dh">${r.naturaleza === 'D' ? 'Debe' : r.naturaleza === 'H' ? 'Haber' : esc(r.naturaleza || '')}</td><td class="num">${esc(r.orden ?? '')}</td><td>${esc(r.operacion || '')}</td>
          <td>${cc ? `${esc(cc.codigo)} · ${esc(cc.nombre)}` : ''}</td>${lineas.some((z) => z.columna_nomina) ? `<td>${esc(r.columna_nomina || '')}</td>` : ''}</tr>`;
      }).join('');
      const dato = (t2, val) => (val === '' || val == null ? '' : `<span><small>${t2}</small>${esc(val)}</span>`);
      v.querySelector('.trx-visor-caja').innerHTML = `
        <header><div><small>Transacción contable</small><b>${esc(x.numero)} · ${esc(x.descripcion)}</b></div>
          <span><a class="boton secundario-sm" data-trx-ir href="#/contabilidad/objetos-transacciones"><i class="ti ti-external-link" aria-hidden="true"></i> Ir a Transacciones</a>
          <button type="button" class="boton primario-sm" data-trx-cerrar>Cerrar</button></span></header>
        <div class="trx-datos">${dato('Número', x.numero)}${dato('Estado', x.estado)}${dato('Módulo', x.modulo || '')}${dato('Aplica póliza', x.aplica_poliza ? 'Sí' : 'No')}${dato('Tipo operación', x.tipo_operacion || '')}${dato('Cuentas', `${lineas.length} · ${n('D')} al debe · ${n('H')} al haber`)}</div>
        <div class="trx-tabla"><table><thead><tr><th class="num">#</th><th>Cuenta</th><th>Nombre</th><th>D / H</th><th class="num">Orden</th><th>Operación</th><th>Centro de costo</th>${lineas.some((z) => z.columna_nomina) ? '<th>Columna nómina</th>' : ''}</tr></thead>
          <tbody>${filas || '<tr><td colspan="7" class="vacio">La transacción no tiene cuentas.</td></tr>'}</tbody></table></div>`;
    } catch (e) {
      v.querySelector('.trx-visor-caja').innerHTML = `<header><b>Transacción</b><span><button type="button" class="boton primario-sm" data-trx-cerrar>Cerrar</button></span></header><p class="vacio">${esc(window.UI?.traducirError ? window.UI.traducirError(e) : e.message || e)}</p>`;
    }
  }

  const revisar = (raiz) => { (raiz.querySelectorAll ? raiz : document).querySelectorAll(SEL).forEach(preparar); };
  new MutationObserver((ms) => { for (const m of ms) for (const nd of m.addedNodes) if (nd.nodeType === 1) { if (nd.matches?.(SEL)) preparar(nd); else if (nd.querySelector?.(SEL)) revisar(nd); } })
    .observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => revisar(document)); else revisar(document);
  window.TRANSACCION_VER = abrir;
})();
