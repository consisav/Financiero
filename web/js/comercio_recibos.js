// Importaciones · Registros · Recibos de gastos (script 521).
// Pagos a proveedores de una póliza (DUCA) que todavía no envían su factura. El recibo se numera desde 1 dentro de la
// póliza, guarda proveedor, NIT, fecha y hora, usuario, detalle de gastos, total y el comprobante del pago (boleta de
// depósito o transferencia). Su detalle entra al costo de la póliza como gasto PROVISIONAL; al llegar la factura,
// «Liquidar con factura» la adjunta (XML FEL / PDF / foto), sustituye el costo provisional por el de la factura,
// recalcula la póliza y, si ya ingresó a bodega, actualiza el costo de sus entradas en el kardex.
(function () {
  'use strict';
  window.PANTALLAS = window.PANTALLAS || {};
  const { esc } = window.UI;
  const { montar } = window.BANCOS;
  const BUCKET = 'comercio-exterior';
  const TIPOS = ['AGENTE ADUANAL', 'ALMACENAJE', 'TRANSPORTE INTERNO', 'MANEJO Y ESTIBA', 'FLETE LOCAL', 'SEGURO LOCAL', 'TRÁMITES', 'OTROS'];
  const PAGOS = ['TRANSFERENCIA', 'DEPÓSITO', 'CHEQUE', 'EFECTIVO', 'TARJETA'];
  const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const m2 = (n) => (Number(n) || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q = (n) => `Q ${m2(n)}`;
  const ico = (n) => `<i class="ti ${n}" aria-hidden="true"></i>`;
  const fechaHora = (t) => { if (!t) return '—'; const d = new Date(t); return Number.isNaN(d.getTime()) ? String(t) : `${d.toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false })}`; };
  const dia = (t) => (t ? String(t).slice(0, 10).split('-').reverse().join('/') : '—');
  const ahoraLocal = (t) => { const d = t ? new Date(t) : new Date(); if (Number.isNaN(d.getTime())) return ''; d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const usuario = () => (window.FIN.perfil?.()?.usuario || 'SISTEMA').toUpperCase();
  const ESTADO = { PENDIENTE: ['pe', 'Pendiente de factura'], LIQUIDADO: ['li', 'Liquidado'], ANULADO: ['an', 'Anulado'] };
  const marca = (e) => `<span class="crc-est ${ESTADO[e]?.[0] || ''}">${ESTADO[e]?.[1] || esc(e)}</span>`;
  const falta521 = (e) => /com_recibo|schema cache|does not exist|could not find/i.test(e?.message || '');

  window.PANTALLAS['com-recibos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Recibos de gastos', icono: 'ti-receipt-2', clase: 'bk-movimientos bm-solo cx-rep crc', grupo: 'Import. y export. · Importaciones' });
    const pv = window.PROV.usar(ctx, cont, () => { pid = null; sel = null; nuevo = false; edita = null; return cargar(); });
    const { sb } = ctx, X = () => window.COM_EXT;
    const f = { anio: new Date().getFullYear(), estado: 'TODOS' };
    let B = null, polizas = [], pid = null, recibos = [], lineasRec = [], lineasPol = [], gastosPol = [], provs = [], sel = null, nuevo = false, edita = null, fac = null, ocupado = false;
    try { const s0 = Number(sessionStorage.getItem('com-recibos-poliza')); if (s0) { pid = s0; sessionStorage.removeItem('com-recibos-poliza'); } } catch (_) { /* sin sessionStorage */ }

    const pol = () => polizas.find((p) => p.id === pid) || null;
    const editable = () => ctx.admin && ['REGISTRADA', 'LIQUIDADA', 'INGRESADA'].includes(pol()?.estado);
    const rec = () => recibos.find((r) => r.id === sel) || null;

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-receipt-2'); return; }
      try { B = await X().baseComercio(ctx); } catch (e) { return X().faltaScript(ctx, e); }
      polizas = (await sb.from('com_polizas').select('*').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA')
        .gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`).order('numero', { ascending: false })).data || [];
      // Con un proveedor: las pólizas que son suyas o que tienen recibos suyos.
      if (pv.activo && polizas.length) { const { data: rs } = await window.UI.todo(pv.q(sb.from('com_recibos').select('id, poliza_id')).eq('localidad_id', ctx.sel.loc).order('id')), con = new Set((rs || []).map((r) => r.poliza_id)); polizas = polizas.filter((p) => pv.pasa(p) || con.has(p.id)); }
      if (pid && !pv.activo && !polizas.some((p) => p.id === pid)) { const x = (await sb.from('com_polizas').select('*').eq('id', pid).maybeSingle()).data; if (x && x.localidad_id === ctx.sel.loc && x.estado !== 'ANULADA') { polizas.unshift(x); f.anio = Number(String(x.fecha).slice(0, 4)) || f.anio; } else pid = null; }
      if (!pid) pid = polizas[0]?.id || null;
      const acc = ctx.admin && editable() ? `<button type="button" class="boton primario-sm" data-rc="nuevo">${ico('ti-plus')} Nuevo recibo</button>` : '';
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="rc_anio" value="${f.anio}" min="2000" max="2999"></label>
        <label class="campo crc-pol"><span>Póliza / DUCA</span><select name="rc_pol">${polizas.length ? polizas.map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>No. ${p.numero} · ${esc(p.duca || 'sin DUCA')} · ${esc(p.proveedor_nombre)} · ${p.estado}</option>`).join('') : '<option value="">— Sin pólizas —</option>'}</select></label>
        <label class="campo"><span>Estado</span><select name="rc_estado">${['TODOS', 'PENDIENTE', 'LIQUIDADO', 'ANULADO'].map((e) => `<option value="${e}" ${f.estado === e ? 'selected' : ''}>${e === 'TODOS' ? 'Todos' : ESTADO[e][1]}</option>`).join('')}</select></label>`, acc);
      if (!pid) { ctx.pDet.innerHTML = ctx.vacio(`No hay pólizas en ${f.anio}.`, 'ti-receipt-2'); return; }
      const [r, l, g, prs] = await Promise.all([
        sb.from('com_recibos').select('*').eq('poliza_id', pid).order('numero', { ascending: false }),
        sb.from('com_poliza_lineas').select('*').eq('poliza_id', pid).order('linea'),
        sb.from('com_gastos').select('*').eq('poliza_id', pid).order('id'),
        X().leerTodo(() => sb.from('proveedores').select('id, codigo, nombre_comercial, nit').eq('localidad_id', ctx.sel.loc).order('nombre_comercial')).catch(() => [])
      ]);
      if (r.error) { ctx.pDet.innerHTML = `<p class="vacio">${falta521(r.error) ? 'Falta ejecutar en Supabase el script 521 (recibos de gastos).' : esc(window.UI.traducirError(r.error))}</p>`; return; }
      recibos = r.data || []; lineasPol = l.data || []; gastosPol = g.data || [];
      provs = prs || [];
      const ids = recibos.map((x) => x.id);
      lineasRec = ids.length ? ((await sb.from('com_recibo_lineas').select('*').in('recibo_id', ids).order('linea')).data || []) : [];
      if (!recibos.some((x) => x.id === sel)) sel = (recibos.find((x) => f.estado === 'TODOS' || x.estado === f.estado) || {}).id || null;
      pintar();
    }

    // ---------- Vistas ----------
    function pintar() {
      const p = pol();
      const lista = recibos.filter((r) => (f.estado === 'TODOS' || r.estado === f.estado) && (pv.pasa(p) || pv.pasa(r)));
      const vig = recibos.filter((r) => r.estado !== 'ANULADO'), pend = recibos.filter((r) => r.estado === 'PENDIENTE');
      const cab = `<div class="crc-res"><span>Póliza <b>No. ${p.numero}</b> ${X().marca(p.estado)}</span><span>${vig.length} recibo(s) · <b>${q(vig.reduce((t, r) => t + num(r.total), 0))}</b></span>${pend.length ? `<span class="crc-pe">${ico('ti-clock')} ${pend.length} pendiente(s) de factura · ${q(pend.reduce((t, r) => t + num(r.total), 0))} al costo provisional</span>` : ''}${!editable() && ctx.admin ? `<span class="crc-lock">${ico('ti-lock')} Póliza ${esc(p.estado.toLowerCase())}: solo consulta</span>` : ''}</div>`;
      const items = lista.map((r) => `<button type="button" class="crc-it ${r.id === sel && !nuevo ? 'on' : ''}" data-rc-sel="${r.id}">${marca(r.estado)}<b>Recibo ${r.numero}</b><small>${esc(r.proveedor_nombre)} · ${q(r.total)}</small><small>${fechaHora(r.fecha)}${r.factura_numero ? ` · Factura ${esc([r.factura_serie, r.factura_numero].filter(Boolean).join('-'))}` : ''}</small></button>`).join('');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico crc-cuerpo">${cab}<div class="crc-grid"><aside class="crc-lista">${items || `<p class="cg-vacio">${ico('ti-receipt-off')} ${recibos.length ? 'Ningún recibo con ese estado.' : 'Sin recibos para esta póliza.'}</p>`}</aside>
        <section class="crc-det">${nuevo ? vistaNuevo(edita ? rec() : null) : rec() ? vistaRecibo(rec()) : `<p class="ck-elige">${ico('ti-receipt-2')} ${editable() ? 'Elige un recibo o registra uno con «Nuevo recibo».' : 'Elige un recibo.'}</p>`}</section></div></div>`;
      window.CUENTAS_XLSX?.ajustarAlto?.(cont);
    }
    const filaDet = (d = {}) => `<tr class="crc-dl"><td><select name="d_tipo">${TIPOS.map((t) => `<option ${d.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></td><td><input name="d_desc" value="${esc(d.descripcion || '')}" placeholder="Detalle del gasto" maxlength="200"></td>
      <td class="num"><input name="d_monto" type="number" step="0.01" min="0" value="${d.monto ?? ''}" placeholder="Monto" required></td><td class="crc-c"><input name="d_costo" type="checkbox" ${d.al_costo === false ? '' : 'checked'} aria-label="Al costo"></td><td><button type="button" class="cg-b ro" data-rc="quitar-l" title="Quitar la línea">${ico('ti-x')}</button></td></tr>`;
    function vistaNuevo(r) {
      const p = pol(), pv0 = r && provs.find((x) => x.id === r.proveedor_id), v = (k) => esc(r?.[k] ?? '');
      const det0 = r ? lineasRec.filter((l) => l.recibo_id === r.id) : [{ tipo: 'AGENTE ADUANAL' }];
      return `<form class="crc-form" novalidate><div class="crc-t">${ico(r ? 'ti-edit' : 'ti-receipt-2')} ${r ? `Modificar recibo No. ${r.numero}` : 'Nuevo recibo'} · póliza No. ${p.numero}<small>${r ? `Procesó ${esc(r.usuario || '')} · el número no cambia` : `Número ${(Math.max(0, ...recibos.map((x) => x.numero)) || 0) + 1} (se confirma al guardar)`}</small></div>
        <div class="crc-campos">
          <label class="campo crc-prov"><span>Proveedor</span><input name="proveedor" list="crc-provs" placeholder="Nombre o código del proveedor" autocomplete="off" value="${r ? esc(pv0 ? `${pv0.nombre_comercial} — ${pv0.codigo}` : r.proveedor_nombre) : ''}"></label>
          <label class="campo"><span>NIT del proveedor</span><input name="nit" placeholder="NIT" autocomplete="off" value="${v('nit')}"></label>
          <label class="campo"><span>Fecha y hora</span><input name="fecha" type="datetime-local" value="${ahoraLocal(r?.fecha)}"></label>
          <label class="campo"><span>Procesa</span><input value="${esc(usuario())}" readonly tabindex="-1"></label>
          <label class="campo"><span>Forma de pago</span><select name="forma_pago">${PAGOS.map((x) => `<option ${r?.forma_pago === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label class="campo"><span>Referencia del pago</span><input name="referencia_pago" placeholder="No. de boleta o transferencia" maxlength="80" value="${v('referencia_pago')}"></label>
          <label class="campo crc-arch"><span>${r?.comprobante_ruta ? 'Reemplazar comprobante' : 'Comprobante de pago'}</span><input name="comprobante" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp"></label>
          <label class="campo"><span>Observaciones</span><input name="observaciones" maxlength="300" value="${v('observaciones')}"></label>
        </div>
        <div class="du-tabla cxc-tabla crc-tdet"><table><colgroup><col class="crc-w-t"><col><col class="crc-w-m"><col class="crc-w-c"><col class="crc-w-x"></colgroup>
          <thead><tr><th>Tipo de gasto</th><th>Detalle</th><th class="num">Monto Q</th><th>Al costo</th><th></th></tr></thead>
          <tbody>${det0.map((d) => filaDet(d)).join('')}</tbody>
          <tfoot><tr><td><button type="button" class="boton secundario-sm" data-rc="agregar-l">${ico('ti-plus')} Agregar gasto</button></td><td class="num">Total del recibo / pago</td><td class="num crc-total">${m2(det0.reduce((t, d) => t + num(d.monto), 0))}</td><td colspan="2"></td></tr></tfoot></table></div>
        <p class="crc-nota">${ico('ti-info-circle')} ${['LIQUIDADA', 'INGRESADA'].includes(p.estado) ? `Los gastos al costo entran a la póliza como costo provisional y se recalcula su costo${p.estado === 'INGRESADA' ? ' (también el del kardex)' : ''}.` : 'Los gastos al costo entran a la póliza como costo provisional; se prorratean al liquidarla.'} Al llegar la factura se sustituyen por ella.</p>
        <p class="modal-error crc-err" role="alert"></p>
        <div class="crc-acc"><button type="button" class="boton secundario-sm" data-rc="cancelar">Cancelar</button><button type="button" class="boton primario-sm" data-rc="guardar" ${ocupado ? 'disabled' : ''}>${ico('ti-device-floppy')} ${r ? 'Guardar cambios' : 'Guardar recibo'}</button></div>
        <datalist id="crc-provs">${provs.map((x) => `<option value="${esc(`${x.nombre_comercial} — ${x.codigo}`)}"></option>`).join('')}</datalist></form>`;
    }
    function vistaRecibo(r) {
      const ls = lineasRec.filter((l) => l.recibo_id === r.id), pend = r.estado === 'PENDIENTE', ed = editable() && pend;
      const filas = ls.map((l) => `<tr><td>${l.linea}</td><td>${esc(l.tipo)}</td><td>${esc(l.descripcion || '')}</td><td class="num">${m2(l.monto)}</td><td>${l.al_costo ? 'Sí' : 'No'}</td></tr>`).join('');
      const ver = (ruta, nombre, t) => (ruta ? `<button type="button" class="cg-b" data-rc="abrir" data-ruta="${esc(ruta)}" title="Ver ${esc(nombre || t)}">${ico(/\.xml$/i.test(ruta) ? 'ti-file-code' : /\.pdf$/i.test(ruta) ? 'ti-file-type-pdf' : 'ti-photo')}</button>` : '');
      const comp = r.comprobante_ruta ? `<b>${esc(r.comprobante_nombre || 'Comprobante')}</b> ${ver(r.comprobante_ruta, r.comprobante_nombre, 'el comprobante')}` : `<span class="crc-tenue">Sin comprobante</span>`;
      const factura = r.estado === 'LIQUIDADO'
        ? `<div class="crc-box ok">${ico('ti-file-invoice')} <div><b>Factura ${esc([r.factura_serie, r.factura_numero].filter(Boolean).join('-'))}</b> · ${dia(r.factura_fecha)} · Total ${q(r.factura_total)} (IVA ${q(r.factura_iva)})${r.factura_autorizacion ? `<small>Autorización ${esc(r.factura_autorizacion)}</small>` : ''}<small>Liquidó ${esc(r.liquidado_por || '')} · ${fechaHora(r.liquidado_en)}</small></div><span class="crc-ver">${ver(r.factura_xml_ruta, r.factura_xml_nombre, 'el XML')}${ver(r.factura_pdf_ruta, r.factura_pdf_nombre, 'la factura')}</span></div>`
        : r.estado === 'ANULADO' ? `<div class="crc-box an">${ico('ti-ban')} <div><b>Recibo anulado</b><small>${esc(r.anulado_por || '')} · ${fechaHora(r.anulado_en)} · ${esc(r.motivo_anulacion || '')}</small></div></div>`
        : ed ? vistaLiquidar(r) : `<div class="crc-box">${ico('ti-file-invoice')} <div><b>Factura pendiente</b><small>Se adjunta y liquida desde aquí cuando el proveedor la envíe.</small></div></div>`;
      return `<div class="crc-t">${ico('ti-receipt-2')} Recibo No. ${r.numero} · póliza ${pol().numero} ${marca(r.estado)}
          <span class="crc-t-acc">${ed ? `<button type="button" class="boton secundario-sm" data-rc="editar">${ico('ti-edit')} Modificar</button>` : ''}${ed ? `<button type="button" class="boton secundario-sm rp-peligro" data-rc="anular">${ico('ti-ban')} Anular</button>` : ''}</span></div>
        <div class="crc-datos"><span><small>Proveedor</small>${esc(r.proveedor_nombre)}</span><span><small>NIT</small>${esc(r.nit || '—')}</span><span><small>Fecha y hora</small>${fechaHora(r.fecha)}</span><span><small>Procesó</small>${esc(r.usuario || '—')}</span>
          <span><small>Forma de pago</small>${esc(r.forma_pago || '—')}${r.referencia_pago ? ` · ${esc(r.referencia_pago)}` : ''}</span><span class="crc-comp"><small>Comprobante de pago</small>${comp}${editable() && r.estado !== 'ANULADO' ? `<label class="cg-b" title="${r.comprobante_ruta ? 'Reemplazar' : 'Adjuntar'} el comprobante (boleta de depósito o transferencia)">${ico('ti-paperclip')}<input type="file" data-rc-comp="${r.id}" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden></label>` : ''}</span></div>
        ${r.observaciones ? `<p class="crc-nota">${esc(r.observaciones)}</p>` : ''}
        <div class="du-tabla cxc-tabla crc-tdet"><table><thead><tr><th>#</th><th>Tipo de gasto</th><th>Detalle</th><th class="num">Monto Q</th><th>Al costo</th></tr></thead><tbody>${filas}</tbody>
          <tfoot><tr><td colspan="3">Total del recibo / pago</td><td class="num">${m2(r.total)}</td><td></td></tr></tfoot></table></div>
        ${factura}`;
    }
    function vistaLiquidar(r) {
      const v = fac?.recibo === r.id ? fac : { recibo: r.id, serie: '', numero: '', autorizacion: '', fecha: new Date().toISOString().slice(0, 10), total: '', iva: '', nit: r.nit || '', leida: '' };
      return `<form class="crc-liq" novalidate><div class="crc-liq-t">${ico('ti-file-invoice')} <b>Liquidar con factura</b><small>Adjunta el XML FEL o el PDF/foto de la factura: los datos se leen y se pueden corregir.</small></div>
        <label class="cg-drop crc-drop ${ocupado ? 'ocupado' : ''}">${ico(ocupado ? 'ti-loader-2' : 'ti-cloud-upload')}<span><b>${ocupado ? 'Leyendo la factura…' : v.leida ? esc(v.leida) : 'Arrastra o elige la factura del proveedor'}</b><small>XML FEL, PDF o foto (JPG, PNG)</small></span><input type="file" data-rc-fac multiple accept=".xml,.pdf,.jpg,.jpeg,.png,.webp" hidden></label>
        <div class="crc-campos crc-campos-f">
          <label class="campo"><span>Serie</span><input name="f_serie" value="${esc(v.serie)}"></label>
          <label class="campo"><span>Número</span><input name="f_numero" value="${esc(v.numero)}"></label>
          <label class="campo crc-aut"><span>Autorización</span><input name="f_autorizacion" value="${esc(v.autorizacion)}"></label>
          <label class="campo"><span>Fecha</span><input name="f_fecha" type="date" value="${esc(v.fecha)}"></label>
          <label class="campo"><span>NIT emisor</span><input name="f_nit" value="${esc(v.nit)}"></label>
          <label class="campo"><span>Total factura Q</span><input name="f_total" type="number" step="0.01" min="0" value="${esc(String(v.total))}"></label>
          <label class="campo"><span>IVA Q</span><input name="f_iva" type="number" step="0.01" min="0" value="${esc(String(v.iva))}"></label>
        </div>
        <p class="crc-nota">${ico('ti-info-circle')} El costo provisional del recibo (${q(r.total)}) se sustituye por la base de la factura sin IVA, repartida entre sus gastos; ${['LIQUIDADA', 'INGRESADA'].includes(pol().estado) ? `se recalcula el costo de la póliza${pol().estado === 'INGRESADA' ? ' y el de sus entradas en el kardex' : ''}.` : 'la póliza se costea al liquidarla.'}</p>
        <p class="modal-error crc-err" role="alert"></p>
        <div class="crc-acc"><button type="button" class="boton primario-sm" data-rc="liquidar" ${ocupado ? 'disabled' : ''}>${ico('ti-checks')} Liquidar recibo con la factura</button></div></form>`;
    }

    // ---------- Costeo y archivos ----------
    function costeo(gs) {
      const p = pol(); if (!['LIQUIDADA', 'INGRESADA'].includes(p.estado)) return { l: [], t: {} };
      const C = X().costear(p, lineasPol, gs, B);
      return { l: C.lineas.map((x) => ({ id: x.id, gastos_q: x.gastos_q, costo_total_q: x.costo_total_q, costo_unitario_q: x.costo_unitario_q })), t: { gastos_q: C.tot.gastos_q, costo_total_q: C.tot.costo_total_q }, C };
    }
    const sinRecibo = (id) => gastosPol.filter((g) => !(g.origen === 'RECIBO' && String(g.extras?.recibo_id) === String(id)));
    async function subir(file, tag) {
      const ext = (file.name.split('.').pop() || 'pdf').toLowerCase();
      const ruta = `${ctx.sel.loc}/poliza-${pid}/recibo-${tag}-${Date.now()}.${ext}`;
      const up = await sb.storage.from(BUCKET).upload(ruta, file, { contentType: ext === 'xml' ? 'text/xml' : file.type || 'application/pdf', upsert: false });
      if (up.error) throw up.error;
      return ruta;
    }
    async function abrir(ruta) { const r = await sb.storage.from(BUCKET).createSignedUrl(ruta, 600); if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error)); window.open(r.data.signedUrl, '_blank', 'noopener'); }

    // ---------- Acciones ----------
    async function guardar() {
      const fm = cont.querySelector('.crc-form'), err = fm.querySelector('.crc-err'), p = pol(), el = fm.elements;
      const t = el.proveedor.value.trim(), pv = provs.find((x) => `${x.nombre_comercial} — ${x.codigo}` === t || String(x.codigo) === t || x.nombre_comercial === t.toUpperCase());
      const det = [...fm.querySelectorAll('tr.crc-dl')].map((tr) => ({ tipo: tr.querySelector('[name=d_tipo]').value, descripcion: tr.querySelector('[name=d_desc]').value.trim(), monto: r2(num(tr.querySelector('[name=d_monto]').value)), al_costo: tr.querySelector('[name=d_costo]').checked }));
      if (!t) { err.textContent = 'Elige el proveedor.'; return el.proveedor.focus(); }
      fm.querySelectorAll('.crc-falta').forEach((x) => x.classList.remove('crc-falta'));
      const malo = det.findIndex((d) => !(d.monto > 0)); if (malo >= 0) { const i = fm.querySelectorAll('[name=d_monto]')[malo]; i.classList.add('crc-falta'); i.focus(); err.textContent = `Falta el monto del gasto ${malo + 1} (${det[malo].tipo}): escríbelo en la columna «Monto Q» antes de guardar.`; return; }
      const total = r2(det.reduce((s, d) => s + d.monto, 0));
      const nuevos = det.map((d, i) => ({ id: -1 - i, al_costo: d.al_costo, monto_q: d.monto, iva_q: 0 }));
      const r0 = edita ? rec() : null, c = costeo([...(r0 ? sinRecibo(r0.id) : gastosPol), ...nuevos]);
      const datos = { proveedor_id: pv?.id || null, proveedor_nombre: pv?.nombre_comercial || t.toUpperCase(), nit: el.nit.value.trim(), fecha: el.fecha.value ? new Date(el.fecha.value).toISOString() : null, forma_pago: el.forma_pago.value, referencia_pago: el.referencia_pago.value, observaciones: el.observaciones.value };
      if (r0) return guardarCambios(r0, fm, err, datos, det, total, c);
      if (!confirm(`¿Registrar el recibo de ${pv?.nombre_comercial || t.toUpperCase()} por ${q(total)} en la póliza ${p.numero}?${c.C ? `\n\nCosto total de la póliza ${q(p.costo_total_q)} → ${q(c.t.costo_total_q)} (provisional)` : ''}`)) return;
      ocupado = true; fm.querySelector('[data-rc="guardar"]').disabled = true; err.textContent = '';
      try {
        const { data, error } = await sb.rpc('com_recibo_registrar', { p_poliza: p.id, p_recibo: { proveedor_id: pv?.id || null, proveedor_nombre: pv?.nombre_comercial || t.toUpperCase(), nit: el.nit.value.trim(), fecha: el.fecha.value ? new Date(el.fecha.value).toISOString() : null, forma_pago: el.forma_pago.value, referencia_pago: el.referencia_pago.value, observaciones: el.observaciones.value }, p_detalle: det, p_lineas: c.l, p_totales: c.t });
        if (error) throw error;
        const file = el.comprobante.files[0]; let aviso = '';
        if (file) { try { const ruta = await subir(file, `${data.id}-pago`); const u = await sb.from('com_recibos').update({ comprobante_ruta: ruta, comprobante_nombre: file.name }).eq('id', data.id); if (u.error) throw u.error; } catch (e) { aviso = ` · el comprobante no se subió (${window.UI.traducirError(e)}): adjúntalo desde el recibo`; } }
        nuevo = false; sel = data.id; ocupado = false;
        window.FIN.aviso(`Recibo ${data.numero} registrado por ${q(data.total)}${aviso}`);
        return cargar();
      } catch (e) { ocupado = false; fm.querySelector('[data-rc="guardar"]').disabled = false; err.textContent = falta521(e) ? 'Falta ejecutar en Supabase el script 521 (recibos de gastos).' : window.UI.traducirError(e); }
    }
    async function guardarCambios(r, fm, err, datos, det, total, c) {
      const p = pol(), el = fm.elements;
      if (!confirm(`¿Guardar los cambios del recibo ${r.numero}?\n\nTotal ${q(r.total)} → ${q(total)}${c.C ? `\nCosto total de la póliza ${q(p.costo_total_q)} → ${q(c.t.costo_total_q)} (provisional)` : ''}`)) return;
      ocupado = true; fm.querySelector('[data-rc="guardar"]').disabled = true; err.textContent = '';
      try {
        const { error } = await sb.rpc('com_recibo_actualizar', { p_recibo: r.id, p_datos: datos, p_detalle: det, p_lineas: c.l, p_totales: c.t });
        if (error) throw error;
        const file = el.comprobante.files[0]; let aviso = '';
        if (file) { try { const ruta = await subir(file, `${r.id}-pago`); const u = await sb.from('com_recibos').update({ comprobante_ruta: ruta, comprobante_nombre: file.name }).eq('id', r.id); if (u.error) throw u.error; } catch (e) { aviso = ` · el comprobante no se subió (${window.UI.traducirError(e)})`; } }
        nuevo = false; edita = null; ocupado = false;
        window.FIN.aviso(`Recibo ${r.numero} modificado · total ${q(total)}${aviso}`);
        return cargar();
      } catch (e) {
        ocupado = false; fm.querySelector('[data-rc="guardar"]').disabled = false;
        err.textContent = /com_recibo_actualizar|schema cache|could not find/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 522 (modificar recibos).' : window.UI.traducirError(e);
      }
    }
    async function leerFactura(files) {
      const r = rec(); if (!r) return;
      const fm = cont.querySelector('.crc-liq'), keep = fm ? Object.fromEntries(['serie', 'numero', 'autorizacion', 'fecha', 'nit', 'total', 'iva'].map((k) => [k, fm.elements[`f_${k}`].value])) : {};
      const xml = [...files].find((x) => /\.xml$/i.test(x.name)), pdf = [...files].find((x) => /\.(pdf|jpe?g|png|webp)$/i.test(x.name));
      fac = { recibo: r.id, ...keep, xml: xml || fac?.xml || null, pdf: pdf || fac?.pdf || null, leida: '' };
      ocupado = true; pintar();
      try {
        let x = null;
        if (xml && window.CARGA_XML_FEL) { x = (await window.CARGA_XML_FEL.leerArchivos([xml]))[0]; if (x?.error) throw new Error(x.error); }
        else if (pdf && window.LECTOR_FACTURA) x = await window.LECTOR_FACTURA.leer(pdf, () => {}, {});
        if (x) Object.assign(fac, { serie: x.serie || fac.serie || '', numero: String(x.numero || fac.numero || ''), autorizacion: x.numero_autorizacion || fac.autorizacion || '', fecha: String(x.fecha_emision || fac.fecha || '').slice(0, 10), nit: x.nit_emisor || fac.nit || r.nit || '', total: x.gran_total || fac.total || '', iva: x.iva ?? fac.iva ?? '' });
        fac.leida = [fac.xml?.name, fac.pdf?.name].filter(Boolean).join(' + ') + (x ? ' · datos leídos: revísalos' : ' · escribe los datos');
        if (x?.nit_emisor && r.nit && String(x.nit_emisor).replace(/\W/g, '').toUpperCase() !== String(r.nit).replace(/\W/g, '').toUpperCase()) fac.leida += ` · OJO: el NIT de la factura (${x.nit_emisor}) no es el del recibo (${r.nit})`;
      } catch (e) { fac.leida = `${[fac.xml?.name, fac.pdf?.name].filter(Boolean).join(' + ')} · no se pudo leer (${e?.message || e}): escribe los datos`; }
      ocupado = false; pintar();
    }
    async function liquidar() {
      const r = rec(), fm = cont.querySelector('.crc-liq'), err = fm.querySelector('.crc-err'), el = fm.elements, p = pol();
      const F = { serie: el.f_serie.value.trim(), numero: el.f_numero.value.trim(), autorizacion: el.f_autorizacion.value.trim().toUpperCase(), fecha: el.f_fecha.value, nit: el.f_nit.value.trim(), total: r2(num(el.f_total.value)), iva: r2(num(el.f_iva.value)) };
      if (!fac?.xml && !fac?.pdf) { err.textContent = 'Adjunta la factura del proveedor (XML FEL, PDF o foto).'; return; }
      if (!F.numero) { err.textContent = 'Escribe el número de la factura.'; return; }
      if (!(F.total > 0)) { err.textContent = 'Escribe el total de la factura.'; return; }
      if (F.iva < 0 || F.iva >= F.total) { err.textContent = 'Revisa el IVA de la factura.'; return; }
      const ls = lineasRec.filter((l) => l.recibo_id === r.id), tot = ls.reduce((s, l) => s + num(l.monto), 0) || 1, partes = ls.map((l) => num(l.monto) / tot);
      const base = r2(F.total - F.iva), montos = X().repartir(base, partes), ivas = X().repartir(F.iva, partes), doc = [F.serie, F.numero].filter(Boolean).join('-');
      const gs = ls.map((l, i) => ({ linea: l.linea, tipo: l.tipo, detalle: l.descripcion, documento: doc, monto_q: montos[i], iva_q: ivas[i], al_costo: l.al_costo }));
      const c = costeo([...sinRecibo(r.id), ...gs.map((g, i) => ({ id: -1 - i, al_costo: g.al_costo, monto_q: g.monto_q, iva_q: g.iva_q }))]);
      const dif = r2(base - num(r.total));
      if (!confirm(`¿Liquidar el recibo ${r.numero} con la factura ${doc}?\n\nCosto provisional ${q(r.total)} → factura sin IVA ${q(base)}${dif ? ` (${dif > 0 ? '+' : ''}${m2(dif)})` : ''}${c.C ? `\nCosto total de la póliza ${q(p.costo_total_q)} → ${q(c.t.costo_total_q)}` : ''}${p.estado === 'INGRESADA' ? '\nSe actualiza el costo de sus entradas en el kardex.' : ''}`)) return;
      ocupado = true; fm.querySelector('[data-rc="liquidar"]').disabled = true; err.textContent = '';
      const subidos = [];
      try {
        const arch = {};
        if (fac.xml) { arch.xml_ruta = await subir(fac.xml, `${r.id}-factura`); arch.xml_nombre = fac.xml.name; subidos.push(arch.xml_ruta); }
        if (fac.pdf) { arch.pdf_ruta = await subir(fac.pdf, `${r.id}-factura`); arch.pdf_nombre = fac.pdf.name; subidos.push(arch.pdf_ruta); }
        const { error } = await sb.rpc('com_recibo_liquidar', { p_recibo: r.id, p_factura: { ...F, ...arch }, p_gastos: gs, p_lineas: c.l, p_totales: c.t });
        if (error) throw error;
        fac = null; ocupado = false;
        window.FIN.aviso(`Recibo ${r.numero} liquidado con la factura ${doc}${c.C ? ` · costo de la póliza ${q(c.t.costo_total_q)}` : ''}`);
        return cargar();
      } catch (e) {
        if (subidos.length) await sb.storage.from(BUCKET).remove(subidos).catch(() => null);
        ocupado = false; fm.querySelector('[data-rc="liquidar"]').disabled = false; err.textContent = falta521(e) ? 'Falta ejecutar en Supabase el script 521 (recibos de gastos).' : window.UI.traducirError(e);
      }
    }
    async function anular() {
      const r = rec(), p = pol(), motivo = prompt(`Motivo de la anulación del recibo ${r.numero}:`); if (!motivo || !motivo.trim()) return;
      const c = costeo(sinRecibo(r.id));
      if (c.C && !confirm(`Al anular el recibo se quita su costo provisional.\nCosto total de la póliza ${q(p.costo_total_q)} → ${q(c.t.costo_total_q)}\n\n¿Continuar?`)) return;
      const { error } = await sb.rpc('com_recibo_anular', { p_recibo: r.id, p_motivo: motivo.trim(), p_lineas: c.l, p_totales: c.t });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      window.FIN.aviso(`Recibo ${r.numero} anulado`); return cargar();
    }
    async function adjuntarComprobante(id, file) {
      try { const ruta = await subir(file, `${id}-pago`); const u = await sb.from('com_recibos').update({ comprobante_ruta: ruta, comprobante_nombre: file.name }).eq('id', id); if (u.error) throw u.error; window.FIN.aviso('Comprobante adjuntado'); return cargar(); }
      catch (e) { window.FIN.aviso(window.UI.traducirError(e)); }
    }
    const totalForm = () => { const fm = cont.querySelector('.crc-form'); if (!fm) return; fm.querySelector('.crc-total').textContent = m2([...fm.querySelectorAll('[name=d_monto]')].reduce((s, i) => s + num(i.value), 0)); };

    cont.addEventListener('input', (e) => { if (e.target.name === 'd_monto') { e.target.classList.remove('crc-falta'); totalForm(); } });
    cont.addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches('[data-rc-fac]')) { if (t.files.length) leerFactura(t.files); return; }
      if (t.matches('[data-rc-comp]')) { if (t.files[0]) adjuntarComprobante(Number(t.dataset.rcComp), t.files[0]); return; }
      if (t.name === 'proveedor' && t.closest('.crc-form')) { const v = t.value.trim(), pv = provs.find((x) => `${x.nombre_comercial} — ${x.codigo}` === v); if (pv?.nit) t.form.elements.nit.value = pv.nit; return; }
      if (t.closest('.crc-form, .crc-liq')) return;
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { pid = null; sel = null; nuevo = false; return cargar(); }
      if (t.name === 'rc_anio') { f.anio = Number(t.value) || f.anio; pid = null; sel = null; nuevo = false; return cargar(); }
      if (t.name === 'rc_pol') { pid = Number(t.value) || null; sel = null; nuevo = false; fac = null; return cargar(); }
      if (t.name === 'rc_estado') { f.estado = t.value; sel = (recibos.find((x) => f.estado === 'TODOS' || x.estado === f.estado) || {}).id || null; nuevo = false; return pintar(); }
    });
    cont.addEventListener('dragover', (e) => { if (e.target.closest('.crc-drop')) e.preventDefault(); });
    cont.addEventListener('drop', (e) => { if (!e.target.closest('.crc-drop')) return; e.preventDefault(); if (e.dataTransfer?.files?.length) leerFactura(e.dataTransfer.files); });
    cont.addEventListener('click', (e) => {
      const it = e.target.closest('[data-rc-sel]'); if (it) { sel = Number(it.dataset.rcSel); nuevo = false; if (fac?.recibo !== sel) fac = null; return pintar(); }
      const b = e.target.closest('[data-rc]'); if (!b) return;
      const a = b.dataset.rc;
      if (a === 'nuevo') { if (!editable()) return; nuevo = true; edita = null; return pintar(); }
      if (a === 'editar') { if (!editable() || rec()?.estado !== 'PENDIENTE') return; nuevo = true; edita = sel; return pintar(); }
      if (a === 'cancelar') { nuevo = false; edita = null; return pintar(); }
      if (a === 'agregar-l') { const tb = b.closest('table').querySelector('tbody'); tb.insertAdjacentHTML('beforeend', filaDet({ tipo: 'OTROS' })); tb.lastElementChild.querySelector('[name=d_desc]').focus(); return; }
      if (a === 'quitar-l') { const tb = b.closest('tbody'); if (tb.children.length > 1) b.closest('tr').remove(); totalForm(); return; }
      if (a === 'guardar') return guardar();
      if (a === 'liquidar') return liquidar();
      if (a === 'anular') return anular();
      if (a === 'abrir') return abrir(b.dataset.ruta);
    });
    iniciar();
  };
})();
