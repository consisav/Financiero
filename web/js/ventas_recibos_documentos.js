// Recibos · pestaña «Documento de pago» (script 593): los depósitos y transferencias con que se pagó el recibo.
//   Cada fila es un documento (tipo, fecha, cuenta bancaria, número y valor en la moneda del recibo). «Contabilizar» crea su depósito o
//   nota de crédito en Bancos con su partida (cuenta del banco al debe, cuentas por cobrar al haber); si ya está en Bancos, se enlaza.
//   Cada documento puede llevar su comprobante (PDF o imagen, script 607), también después de contabilizado.
//   La pantalla de Recibos (ventas_recibos.js) la usa con window.RECIBO_DOCUMENTOS(api):
//     api = { ctx, recibo(), valores(), bloqueado(), recargar(), nombreRecibo(r) }.
(function () {
  const { esc } = window.UI;
  const { fmt, imprimir } = window.BANCOS;
  const TIPOS = [['DEPOSITO', 'Depósito'], ['TRANSFERENCIA', 'Transferencia']];
  const nombreTipo = (t) => (TIPOS.find((x) => x[0] === t) || [])[1] || '';
  const RUTA_MOV = { DEPOSITO: 'depositos', NOTA_CREDITO: 'notas-credito' };
  const NOMBRE_MOV = { DEPOSITO: 'Depósito', NOTA_CREDITO: 'Nota de crédito' };

  // Comprobantes: bucket privado «recibos-documentos».
  const BUCKET = 'recibos-documentos', EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const revisar = (a) => !EXT[a.type] ? 'El documento debe ser PDF o imagen (JPG, PNG o WEBP).' : a.size > 10485760 ? 'El documento pesa más de 10 MB.' : '';

  window.RECIBO_DOCUMENTOS = function (api) {
    const { ctx } = api; const { sb } = ctx;
    let docs = [], sucio = false, falta = false, adjuntos = false, locBase = null, ocupado = false;
    let cuentas = [], contables = [], transacciones = [], todasTrx = [], cxc = '';
    let quitados = [], contra = '', transaccion = '', partidas = new Map(), lineasMov = new Map();

    const cuenta = (id) => cuentas.find((x) => x.id === Number(id));
    const contable = (id) => contables.find((x) => x.id === Number(id));
    const porCodigo = (c) => contables.find((x) => x.codigo === String(c || '').trim());
    const vigente = (d) => !!d.mov && d.mov.estado === 'ACTIVO';
    const puede = () => ctx.admin && api.recibo()?.estado !== 'ANULADO';
    const suma = () => fmt.redondear(docs.reduce((t, d) => t + Number(d.valor || 0), 0));
    const esBase = (v) => { const m = ctx.moneda(v.moneda_id); return !m || m.iso === 'GTQ'; };
    const cambio = (d, v) => esBase(v) ? 1 : Number(d.tipo_cambio) || 1;
    const nombreBanco = (d) => { const cb = cuenta(d.cuenta_bancaria_id); return cb ? (ctx.banco(cb.banco_id)?.nombre || cb.nombre || '') : ''; };

    // Cuentas, transacciones y cuenta por cobrar de la empresa (una vez por empresa).
    async function base() {
      const loc = ctx.sel.loc;
      if (locBase === loc) return;
      const [cb, co, tr, ci, ad] = await Promise.all([ctx.cuentasBancarias(loc), ctx.cuentasContables(loc),
        sb.from('transacciones_contables').select('id, numero, descripcion, aplica_poliza').eq('localidad_id', loc).eq('estado', 'ACTIVO').order('descripcion'),
        sb.from('cuentas_integracion').select('cuenta_codigo').eq('localidad_id', loc).eq('clave', 'CXC').maybeSingle(),
        sb.from('recibo_venta_documentos').select('documento_ruta').limit(1)]);
      if (loc !== ctx.sel.loc) return;
      adjuntos = !ad.error; // sin el script 607 no se muestra la columna del comprobante
      cuentas = cb; contables = co; todasTrx = tr.data || []; transacciones = todasTrx.filter((t) => t.aplica_poliza); cxc = ci.data?.cuenta_codigo || '';
      contra = ''; transaccion = ''; locBase = loc;
    }
    async function cargar(recibo) {
      docs = []; quitados = []; sucio = false; partidas = new Map(); lineasMov = new Map();
      if (!recibo) return;
      const { data, error } = await sb.from('recibo_venta_documentos').select('*, movimientos_bancarios(id, tipo, folio, estado, partida_id, valor)').eq('recibo_id', recibo.id).order('linea').order('id');
      falta = !!error && /recibo_venta_documentos/.test(error.message);
      if (error) { if (!falta) window.FIN.aviso(window.UI.traducirError(error)); return; }
      docs = (data || []).map((d) => ({ ...d, valor: Number(d.valor), mov: d.movimientos_bancarios || null }));
      const vivos = docs.filter(vigente);
      if (!vivos.length) return;
      const pids = vivos.map((d) => d.mov.partida_id).filter(Boolean);
      const [p, l] = await Promise.all([
        pids.length ? sb.from('partidas').select('id, mes, anio, numero').in('id', pids) : Promise.resolve({ data: [] }),
        sb.from('movimiento_lineas').select('movimiento_id, linea, debe, haber, cuentas(codigo, nombre)').in('movimiento_id', vivos.map((d) => d.mov.id)).order('linea')]);
      (p.data || []).forEach((x) => partidas.set(x.id, x));
      (l.data || []).forEach((x) => { if (!lineasMov.has(x.movimiento_id)) lineasMov.set(x.movimiento_id, []); lineasMov.get(x.movimiento_id).push(x); });
    }

    // Fila nueva con lo que ya dice el encabezado del recibo.
    function nueva(datos = {}) {
      const v = api.valores();
      const limpio = (x) => String(x || '').replace(/[^0-9A-Z]/gi, '');
      const activas = cuentas.filter((x) => x.activo !== false);
      const cb = (limpio(v.cuenta_bancaria) && activas.find((x) => limpio(x.numero) === limpio(v.cuenta_bancaria))) || (activas.length === 1 ? activas[0] : null);
      return { tipo: v.forma === 'DEPÓSITO' || v.forma === 'EFECTIVO' || v.forma === 'CHEQUE' ? 'DEPOSITO' : 'TRANSFERENCIA', fecha: v.fecha || fmt.hoy(), cuenta_bancaria_id: cb?.id || null,
        numero: docs.length ? '' : (v.documento || ''), valor: Math.max(0, fmt.redondear(Number(v.valor || 0) - suma())), tipo_cambio: Number(v.tipo_cambio) || 1, descripcion: '', mov: null, ...datos };
    }
    function leer() {
      ctx.pDet.querySelectorAll('tr[data-doc]').forEach((tr) => {
        const d = docs[Number(tr.dataset.doc)]; if (!d || vigente(d)) return;
        tr.querySelectorAll('[data-d]').forEach((i) => {
          const k = i.dataset.d; const n = k === 'valor' || k === 'tipo_cambio' ? Number(i.value) || 0 : k === 'cuenta_bancaria_id' ? (Number(i.value) || null) : i.value;
          if ((d[k] ?? '') !== (n ?? '')) { d[k] = n; sucio = true; }
        });
      });
    }

    // ---------- Comprobantes ----------
    const almacen = () => sb.storage.from(BUCKET);
    const borrar = async (rutas) => { if (rutas.length) { try { await almacen().remove(rutas); } catch { /* el archivo suelto no estorba */ } } };
    async function subir(d, archivo) {
      const recibo = api.recibo(), org = recibo?.organizacion_id || ctx.sel.org, loc = recibo?.localidad_id || ctx.sel.loc;
      const ruta = `${org}/${loc}/${d.recibo_id || recibo.id}/${d.id}-${Date.now()}.${EXT[archivo.type]}`;
      const u = await almacen().upload(ruta, archivo, { contentType: archivo.type, upsert: false }); if (u.error) throw u.error;
      const x = await sb.rpc('recibo_documento_adjuntar', { p_doc: d.id, p_ruta: ruta, p_nombre: archivo.name.slice(0, 200) });
      if (x.error) { await borrar([ruta]); throw x.error; }
      if (x.data) await borrar([x.data]);
      return ruta;
    }
    async function adjuntar(i, archivo) {
      const mal = revisar(archivo); if (mal) return window.FIN.aviso(mal);
      leer();
      const d = docs[i]; if (!d) return;
      if (!d.id) { d.archivo = archivo; sucio = true; pintar(); return window.FIN.aviso('El comprobante se sube al guardar los documentos'); }
      const ruta = await subir(d, archivo);
      d.documento_ruta = ruta; d.documento_nombre = archivo.name.slice(0, 200);
      pintar(); window.FIN.aviso('Documento guardado');
    }
    async function quitarAdjunto(i) {
      leer();
      const d = docs[i];
      if (d.archivo) { d.archivo = null; return pintar(); }
      if (!confirm('¿Quitar el comprobante? El archivo se borra y no se puede deshacer.')) return;
      const x = await sb.rpc('recibo_documento_adjuntar', { p_doc: d.id, p_ruta: null });
      if (x.error) return window.FIN.aviso(window.UI.traducirError(x.error));
      await borrar([x.data].filter(Boolean));
      d.documento_ruta = null; d.documento_nombre = null;
      pintar(); window.FIN.aviso('Documento quitado');
    }
    async function ver(i) {
      const d = docs[i], w = window.open('', '_blank'); // se abre antes de esperar el enlace para que el navegador no lo bloquee
      let url = null;
      if (d.archivo) url = URL.createObjectURL(d.archivo);
      else { const x = await almacen().createSignedUrl(d.documento_ruta, 600); url = x.data?.signedUrl; }
      if (!url) { if (w) w.close(); return window.FIN.aviso('No se pudo abrir el documento'); }
      if (w) w.location = url; else window.FIN.aviso('El navegador bloqueó la ventana: permite las ventanas emergentes de este sitio.');
    }
    // Los comprobantes elegidos antes de guardar se suben cuando su documento ya tiene número interno (se guardan en el orden de la pantalla).
    async function subirPendientes(id) {
      if (!docs.some((d) => d.archivo)) return;
      const { data, error } = await sb.from('recibo_venta_documentos').select('id, linea').eq('recibo_id', id).order('linea').order('id');
      const mal = [];
      for (const [i, d] of docs.entries()) {
        if (!d.archivo) continue;
        try { if (error || !data?.[i]) throw error || new Error(); await subir({ id: data[i].id, recibo_id: id }, d.archivo); d.archivo = null; } catch { mal.push(d.numero); }
      }
      if (mal.length) alert(`Los documentos de pago se guardaron, pero no se pudo subir el comprobante de: ${mal.join(', ')}. Adjúntalo de nuevo.`);
    }
    function celdaAdjunto(d, i) {
      const hay = d.archivo || d.documento_ruta, nombre = d.archivo?.name || d.documento_nombre || 'Ver documento';
      const elegir = (t, cls) => `<label class="rd-elegir ${cls}" title="${t} el comprobante: PDF o imagen, hasta 10 MB"><i class="ti ti-paperclip" aria-hidden="true"></i><span>${t}</span><input type="file" accept="${Object.keys(EXT).join(',')}" data-dp-adjunto="${i}" aria-label="${t} el comprobante"></label>`;
      if (!hay) return puede() ? elegir('Adjuntar', 'rd-mini') : '<small class="cq-ant">Sin archivo</small>';
      return `<span class="rd-doc"><button type="button" class="rd-ver" data-dp="ver" data-i="${i}" title="Ver ${esc(nombre)}${d.archivo ? ' (se sube al guardar)' : ''}"><i class="ti ${d.archivo ? 'ti-clock' : 'ti-file-check'}" aria-hidden="true"></i><span>${esc(nombre)}</span></button>${puede() ? `${elegir('Cambiar', 'rd-ico')}<button type="button" class="icono-boton" data-dp="quitar-adjunto" data-i="${i}" title="Quitar el comprobante" aria-label="Quitar el comprobante"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</span>`;
    }

    // ---------- Pantalla ----------
    function estadoMov(d) {
      if (!d.mov) return '<span class="bec-chip amb">Por contabilizar</span>';
      const n = `${NOMBRE_MOV[d.mov.tipo] || ''} ${d.mov.folio}`;
      if (!vigente(d)) return `<span class="bec-chip rj" title="Se puede contabilizar o enlazar de nuevo">${esc(n)} anulada</span>`;
      const p = partidas.get(d.mov.partida_id);
      return `<a class="bec-chip ok" href="#/caja-bancos/${RUTA_MOV[d.mov.tipo]}/${d.mov.id}" title="Abrir en Bancos${d.enlazado ? ' (enlazado: ya existía)' : ''}"><i class="ti ${d.enlazado ? 'ti-link' : 'ti-circle-check'}" aria-hidden="true"></i> ${esc(n)}${p ? ` · partida ${p.mes}-${p.numero}` : ''}</a>`;
    }
    function fila(d, i, v) {
      const ed = puede() && !vigente(d); const base0 = esBase(v);
      const cb = cuenta(d.cuenta_bancaria_id);
      const cel = (k, html, texto) => ed ? html : esc(texto ?? '');
      return `<tr data-doc="${i}">
        <td class="pc-n">${i + 1}</td>
        <td>${cel('tipo', `<select data-d="tipo" aria-label="Tipo de documento">${TIPOS.map(([k, t]) => `<option value="${k}" ${d.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`, nombreTipo(d.tipo))}</td>
        <td>${cel('fecha', `<input type="date" data-d="fecha" value="${esc(d.fecha || '')}" aria-label="Fecha del documento">`, fmt.fechaDia(d.fecha))}</td>
        <td>${cel('cta', `<select data-d="cuenta_bancaria_id" aria-label="Cuenta bancaria"><option value="">Elegir…</option>${cuentas.filter((x) => x.activo !== false || x.id === d.cuenta_bancaria_id).map((x) => `<option value="${x.id}" ${x.id === d.cuenta_bancaria_id ? 'selected' : ''}>${esc(x.numero)} · ${esc(x.nombre || '')}</option>`).join('')}</select>`, cb?.numero)}</td>
        <td class="cc-nombre" data-banco>${esc(nombreBanco(d))}</td>
        <td>${cel('numero', `<input data-d="numero" value="${esc(d.numero || '')}" maxlength="60" aria-label="Número de documento">`, d.numero)}</td>
        <td class="num">${ed ? `<input type="number" step="0.01" min="0" data-d="valor" value="${d.valor || ''}" aria-label="Valor">` : `<b>${fmt.monto(d.valor)}</b>`}</td>
        ${base0 ? '' : `<td class="num">${ed ? `<input type="number" step="0.00001" min="0" data-d="tipo_cambio" value="${esc(String(d.tipo_cambio ?? 1))}" aria-label="Valor de cambio">` : esc(String(d.tipo_cambio))}</td>`}
        <td class="cc-nombre">${cel('descripcion', `<input data-d="descripcion" value="${esc(d.descripcion || '')}" maxlength="250" placeholder="La del recibo" aria-label="Descripción">`, d.descripcion)}</td>
        <td class="vr-dp-quien">${d.id ? `${esc(d.usuario || '')}<small class="cq-ant">${esc(fmt.fechaHora(d.fecha_operacion))}</small>` : '<small class="cq-ant">Sin guardar</small>'}</td>
        ${adjuntos ? `<td class="vr-dp-adj">${celdaAdjunto(d, i)}</td>` : ''}
        <td>${estadoMov(d)}</td>
        <td class="vr-dp-acc">${ed ? `<button type="button" class="icono-boton" data-dp="enlazar" data-i="${i}" title="Enlazar con un documento que ya está en Bancos" aria-label="Enlazar"><i class="ti ti-link" aria-hidden="true"></i></button><button type="button" class="icono-boton" data-dp="quitar" data-i="${i}" title="Quitar el documento" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button>`
          : puede() && d.enlazado ? `<button type="button" class="icono-boton" data-dp="desenlazar" data-i="${i}" title="Quitar el enlace con Bancos" aria-label="Quitar el enlace"><i class="ti ti-unlink" aria-hidden="true"></i></button>` : ''}</td></tr>`;
    }
    // Operación contable: la real de los contabilizados y la que se generará de los pendientes.
    function operacion(v) {
      const l = []; const haber = porCodigo(contra || cxc);
      docs.forEach((d) => {
        const doc = `${nombreTipo(d.tipo)} ${d.numero || ''}`.trim();
        if (vigente(d)) return (lineasMov.get(d.mov.id) || []).forEach((x) => l.push({ codigo: x.cuentas?.codigo, nombre: x.cuentas?.nombre, debe: Number(x.debe), haber: Number(x.haber), doc }));
        const m = fmt.redondear(Number(d.valor || 0) * cambio(d, v)); if (!m) return;
        const cb = cuenta(d.cuenta_bancaria_id), c = contable(cb?.cuenta_id);
        l.push({ codigo: c?.codigo, nombre: c ? c.nombre : cb ? `La cuenta ${cb.numero} no tiene cuenta contable` : 'Elige la cuenta bancaria', falta: !c, debe: m, haber: 0, doc, previa: true });
        l.push({ codigo: haber?.codigo, nombre: haber ? haber.nombre : 'Define la cuenta de integración CXC o elige la cuenta del crédito', falta: !haber, debe: 0, haber: m, doc, previa: true });
      });
      return l;
    }
    function calculado(v) {
      const s = suma(), valor = Number(v.valor || 0), dif = fmt.redondear(valor - s), l = operacion(v);
      const t = (k) => fmt.monto(l.reduce((a, x) => a + x[k], 0));
      return `<div class="vr-dp-k">
          <div><span>Recibo</span><b>${fmt.monto(valor)}</b></div><div><span>Documentos</span><b>${fmt.monto(s)}</b></div>
          <div class="${dif ? 'mal' : 'bien'}"><span>Diferencia</span><b>${fmt.monto(dif)}</b></div>
          <div><span>Estado</span><b>${!docs.length ? 'Sin documentos' : dif > 0 ? 'Falta' : dif < 0 ? 'Excede' : docs.every(vigente) ? 'Contabilizado' : 'Cuadrado'}</b></div></div>
        <div class="bec-liq-ptd vr-dp-ptd"><table><thead><tr><th>Línea</th><th>Cuenta</th><th>Nombre cuenta</th><th>Documento</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead>
          <tbody>${l.map((x, i) => `<tr class="${x.falta ? 'falta' : ''}"><td>${i + 1}</td><td class="vr-dp-cod">${esc(x.codigo || '—')}</td><td>${esc(x.nombre || '')}</td><td class="bec-liq-con">${esc(x.doc)}${x.previa ? ' · por generar' : ''}</td><td class="num">${x.debe ? fmt.monto(x.debe) : ''}</td><td class="num">${x.haber ? fmt.monto(x.haber) : ''}</td></tr>`).join('') || `<tr><td colspan="6" class="tk-vacio">${docs.length ? 'El documento está en Bancos sin detalle contable.' : 'Agrega el documento de pago para ver su operación contable.'}</td></tr>`}</tbody>
          <tfoot><tr><td colspan="4">Totales en quetzales</td><td class="num">${t('debe')}</td><td class="num">${t('haber')}</td></tr></tfoot></table></div>`;
    }
    // Transacción con que se registró el documento en Bancos.
    function trxDe() {
      const l = [...new Set(docs.map((d) => d.transaccion_id).filter(Boolean))].map((id) => todasTrx.find((t) => t.id === id)).filter(Boolean);
      return l.map((t) => `${t.numero ?? ''} · ${t.descripcion || ''}`).join(' / ') || 'Sin transacción';
    }
    function panel() {
      if (falta) return '<p class="tk-vacio">Falta ejecutar el script 593 (documentos de pago de los recibos) en Supabase.</p>';
      if (locBase !== ctx.sel.loc) return '<p class="tk-vacio">Cargando…</p>';
      const v = api.valores(), base0 = esBase(v), pend = puede() && (!docs.length || docs.some((d) => !vigente(d)));
      const c = porCodigo(contra || cxc);
      return `<div class="vr-dp">
        <div class="pc-lineas vr-dp-docs"><table><thead><tr><th class="pc-n">#</th><th class="w-t">Tipo</th><th class="w-f">Fecha docto.</th><th class="w-c">Cuenta bancaria</th><th>Banco</th><th class="w-n">Número docto.</th><th class="num w-v">Valor</th>${base0 ? '' : '<th class="num w-m">Valor cambio</th>'}<th>Descripción</th><th class="w-q">Usuario · fecha opera.</th>${adjuntos ? '<th class="w-j">Comprobante</th>' : ''}<th class="w-e">En Bancos</th><th class="w-a"></th></tr></thead>
          <tbody>${docs.map((d, i) => fila(d, i, v)).join('') || `<tr><td colspan="${(base0 ? 11 : 12) + (adjuntos ? 1 : 0)}" class="tk-vacio">${puede() ? 'Agrega el depósito o la transferencia con que se pagó el recibo, o búscalo en Bancos si ya está registrado.' : 'El recibo no tiene documentos de pago.'}</td></tr>`}</tbody></table></div>
        <div class="vr-dp-conta">
          ${pend ? `<div class="vr-dp-trx">
            <label class="campo"><span>Transacción</span><select data-dp-campo="transaccion"><option value="">Sin transacción</option>${transacciones.map((t) => `<option value="${t.id}" ${String(t.id) === String(transaccion) ? 'selected' : ''}>${esc(String(t.numero ?? ''))} · ${esc(t.descripcion || '')}</option>`).join('')}</select></label>
            <label class="campo"><span>Cuenta del crédito${contra ? '' : ' (CXC)'}</span><input data-dp-campo="contra" list="vr-dp-cuentas" value="${esc(contra || cxc)}" placeholder="Código de la cuenta" title="${esc(c?.nombre || '')}"></label>
            <datalist id="vr-dp-cuentas">${contables.filter((x) => x.movimiento).map((x) => `<option value="${esc(x.nombre)} — ${esc(x.codigo)}"></option>`).join('')}</datalist></div>`
          : docs.length ? `<div class="vr-dp-trx"><label class="campo"><span>Transacción</span><input readonly value="${esc(trxDe())}" title="${esc(trxDe())}"></label></div>` : ''}
          <div data-dp-calc>${calculado(v)}</div>
        </div></div>`;
    }
    function acciones() {
      if (falta || locBase !== ctx.sel.loc) return '';
      const b = api.bloqueado(), nuevo = !api.recibo(), pend = docs.some((d) => !vigente(d));
      const tit = nuevo ? 'Registra primero el recibo' : b ? 'Guarda primero los cambios del recibo' : '';
      return `${puede() ? `<button type="button" class="boton secundario-sm" data-dp="agregar"><i class="ti ti-plus" aria-hidden="true"></i> Agregar documento</button>
          <button type="button" class="boton secundario-sm" data-dp="buscar" ${b ? `disabled title="${tit}"` : ''}><i class="ti ti-link" aria-hidden="true"></i> Buscar en Bancos</button>
          <button type="button" class="boton secundario-sm" data-dp="guardar" ${b ? `disabled title="${tit}"` : ''}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar documentos</button>` : ''}
        <button type="button" class="boton secundario-sm" data-dp="pdf" ${docs.length ? '' : 'disabled'}><i class="ti ti-file-type-pdf" aria-hidden="true"></i> Reporte PDF</button>
        <button type="button" class="boton secundario-sm" data-dp="excel" ${docs.length ? '' : 'disabled'}><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>
        ${puede() ? `<button type="button" class="boton primario-sm" data-dp="contabilizar" ${b || !pend ? `disabled title="${tit || 'No hay documentos por contabilizar'}"` : ''}><i class="ti ti-checks" aria-hidden="true"></i> Contabilizar</button>` : ''}`;
    }
    function pintar() {
      const p = ctx.pDet.querySelector('[data-panel=DOCUMENTO]'), a = ctx.pDet.querySelector('.vf-tab-acc'), n = ctx.pDet.querySelector('[data-cuenta-docs]');
      if (p && !p.hidden) { p.innerHTML = panel(); if (a) a.innerHTML = acciones(); }
      if (n) n.textContent = docs.length;
    }
    function recalcular() { const e = ctx.pDet.querySelector('[data-dp-calc]'); if (e) e.innerHTML = calculado(api.valores()); }

    // ---------- Acciones ----------
    const paraGuardar = () => docs.map((d) => ({ id: d.id || null, tipo: d.tipo, fecha: d.fecha, cuenta_bancaria_id: d.cuenta_bancaria_id, numero: d.numero, valor: d.valor, tipo_cambio: d.tipo_cambio, descripcion: d.descripcion }));
    async function guardar(id = api.recibo()?.id) {
      leer();
      if (!id || falta || (!sucio && docs.every((d) => d.id))) return null;
      const { error } = await sb.rpc('recibo_documentos_guardar', { p_recibo: id, p_docs: paraGuardar() });
      if (error) return window.UI.traducirError(error);
      sucio = false;
      if (adjuntos) { await subirPendientes(id); await borrar(quitados); }
      quitados = [];
      return null;
    }
    async function guardarYPintar() {
      const e = await guardar();
      if (e) { window.FIN.aviso(e); return false; }
      await cargar(api.recibo()); pintar();
      return true;
    }
    async function contabilizar() {
      leer();
      const v = api.valores(), dif = fmt.redondear(Number(v.valor || 0) - suma());
      if (dif) return window.FIN.aviso(`Los documentos de pago suman ${fmt.monto(suma())} y el recibo es de ${fmt.monto(v.valor)}: deben ser iguales`);
      if (contra && !porCodigo(contra)?.movimiento) return window.FIN.aviso('La cuenta del crédito debe ser una cuenta de movimiento del catálogo');
      if (operacion(v).some((x) => x.falta)) return window.FIN.aviso('Falta una cuenta contable: revisa las líneas en rojo de la operación contable');
      const pend = docs.filter((d) => !vigente(d));
      if (!confirm(`Se ${pend.length === 1 ? 'creará 1 documento bancario' : `crearán ${pend.length} documentos bancarios`} por ${fmt.monto(pend.reduce((t, d) => t + Number(d.valor), 0))} con su partida contable. ¿Continuar?`)) return;
      if (!(await guardarYPintar())) return;
      const { data, error } = await sb.rpc('recibo_contabilizar', { p_recibo: api.recibo().id, p_cuenta: contra ? porCodigo(contra).id : null, p_transaccion: transaccion ? Number(transaccion) : null });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      window.FIN.aviso(data?.aviso ? `${data.documentos}. Sin partida: ${data.aviso}` : `Contabilizado: ${data?.documentos || ''}`);
      await api.recargar();
    }
    // Buscar un depósito o nota de crédito que ya está en Bancos: i = fila que se enlaza (o una nueva).
    function buscar(i = null) {
      leer();
      const v = api.valores(), d = i == null ? null : docs[i];
      const objetivo = Number(d?.valor || 0) || Math.max(0, fmt.redondear(Number(v.valor || 0) - suma()));
      let lista = [], formRef = null, espera = null, turno = 0;
      const pintarLista = () => { formRef.querySelector('[data-mb]').innerHTML = lista.map((m, k) => `<label class="vr-mb"><input type="radio" name="mov" value="${m.id}" ${k === 0 ? 'checked' : ''}><span><b>${esc(NOMBRE_MOV[m.tipo])} ${m.folio} · ${esc(m.numero_documento || 'sin número')}</b><small>${esc(fmt.fechaDia(m.fecha))} · ${esc(cuenta(m.cuenta_bancaria_id)?.numero || '')} · ${esc(m.tercero_nombre || m.descripcion || '')}</small></span><b class="num">${fmt.monto(m.valor)}</b></label>`).join('') || '<p class="tk-vacio">No hay depósitos ni notas de crédito que coincidan.</p>'; };
      const consultar = async (txt) => {
        const yo = ++turno, t = txt.replace(/[%_,()"\\]/g, ' ').trim();
        let q = sb.from('movimientos_bancarios').select('id, tipo, folio, numero_documento, fecha, valor, moneda_id, cuenta_bancaria_id, descripcion, tercero_nombre, tipo_cambio').eq('localidad_id', ctx.sel.loc).in('tipo', ['DEPOSITO', 'NOTA_CREDITO']).eq('estado', 'ACTIVO');
        if (v.moneda_id) q = q.eq('moneda_id', v.moneda_id);
        const num = Number(txt.replace(/,/g, ''));
        q = t ? q.or([`numero_documento.ilike.%${t}%`, `descripcion.ilike.%${t}%`, `tercero_nombre.ilike.%${t}%`, ...(num > 0 ? [`valor.eq.${num}`] : [])].join(',')) : q.gte('valor', objetivo);
        if (!t && objetivo) q = q.order('valor');
        const { data, error } = await q.order('fecha', { ascending: false }).limit(40);
        if (yo !== turno || !formRef?.isConnected) return;
        if (error) { formRef.querySelector('[data-mb]').innerHTML = `<p class="tk-vacio">${esc(window.UI.traducirError(error))}</p>`; return; }
        lista = data || []; pintarLista();
      };
      window.UI.formulario({
        titulo: 'Enlazar con un documento de Bancos', subtitulo: `Depósitos y notas de crédito desde ${fmt.monto(objetivo)}. No se crea otro documento ni otra partida.`, campos: [],
        alPreparar: (form) => {
          formRef = form;
          form.querySelector('.modal-cuerpo').innerHTML = '<label class="campo"><span>Buscar</span><input name="texto" placeholder="Número, valor, cliente o descripción" autocomplete="off"></label><div class="vr-mb-lista" data-mb><p class="tk-vacio">Buscando…</p></div>';
          form.querySelector('[type=submit]').innerHTML = '<i class="ti ti-link" aria-hidden="true"></i> Enlazar';
          form.elements.texto.addEventListener('input', (e) => { clearTimeout(espera); espera = setTimeout(() => consultar(e.target.value), 350); });
          consultar('');
        },
        alGuardar: async () => {
          const m = lista.find((x) => String(x.id) === formRef.querySelector('[name=mov]:checked')?.value);
          if (!m) throw new Error('Elige el documento de Bancos.');
          const datos = { tipo: m.tipo === 'DEPOSITO' ? 'DEPOSITO' : 'TRANSFERENCIA', fecha: m.fecha, cuenta_bancaria_id: m.cuenta_bancaria_id, numero: m.numero_documento || String(m.folio), tipo_cambio: Number(m.tipo_cambio) || 1, valor: Math.min(objetivo || Number(m.valor), Number(m.valor)) };
          const antes = docs.map((x) => ({ ...x })); const pos = i == null ? docs.length : i;
          if (i == null) docs.push(nueva(datos)); else Object.assign(docs[i], datos);
          sucio = true;
          const e = await guardar();
          if (e) { docs = antes; throw new Error(e); }
          await cargar(api.recibo());
          const r = await sb.rpc('recibo_documento_enlazar', { p_doc: docs[pos].id, p_movimiento: m.id });
          if (r.error) { pintar(); throw new Error(window.UI.traducirError(r.error)); }
          window.FIN.aviso(`Enlazado con ${NOMBRE_MOV[m.tipo].toLowerCase()} ${m.folio}`);
          await api.recargar();
        }
      });
    }
    async function desenlazar(i) {
      if (!confirm('¿Quitar el enlace con el documento de Bancos? El documento bancario no cambia.')) return;
      const { error } = await sb.rpc('recibo_documento_desenlazar', { p_doc: docs[i].id });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      await api.recargar();
    }
    function reporte(excel) {
      leer();
      const v = api.valores(), r = api.recibo(), nombre = api.nombreRecibo(r), l = operacion(v);
      const estado = (d) => vigente(d) ? `${NOMBRE_MOV[d.mov.tipo]} ${d.mov.folio}` : 'Por contabilizar';
      const par = [`Recibo: ${nombre}`, `Fecha: ${fmt.fechaDia(v.fecha)}`, `Cliente: ${v.nombre || ''}`, `Valor: ${fmt.monto(v.valor)}`, `Moneda: ${ctx.moneda(v.moneda_id)?.nombre || ''}`];
      if (excel) {
        if (!window.REPORTE_XLSX) return;
        return window.REPORTE_XLSX.generar({ titulo: 'Documentos de pago del recibo', parametros: par, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Documentos de pago', archivo: `documentos_pago_recibo_${nombre}`,
          columnas: [{ titulo: 'Tipo · cuenta', ancho: 22 }, { titulo: 'Fecha', ancho: 12 }, { titulo: 'Cuenta bancaria', ancho: 20 }, { titulo: 'Banco · nombre de la cuenta', ancho: 40 }, { titulo: 'Número', ancho: 18 }, { titulo: 'Valor · débito', ancho: 15, tipo: 'monto' }, { titulo: 'Crédito', ancho: 15, tipo: 'monto' }, { titulo: 'En Bancos', ancho: 24 }],
          filas: [...docs.map((d) => ({ valores: [nombreTipo(d.tipo), fmt.fechaDia(d.fecha), cuenta(d.cuenta_bancaria_id)?.numero || '', nombreBanco(d), d.numero, Number(d.valor), null, estado(d)] })),
            { tipo: 'total', valores: ['', '', '', 'Total de documentos', '', suma(), null, ''] },
            ...l.map((x) => ({ tipo: 'nota', valores: [x.codigo || '', '', '', x.nombre, '', x.debe || null, x.haber || null, x.doc] })),
            { tipo: 'total', valores: ['', '', '', 'Operación contable', '', l.reduce((t, x) => t + x.debe, 0), l.reduce((t, x) => t + x.haber, 0), ''] }] });
      }
      imprimir(`Documentos de pago ${nombre}`, `<h1>Documentos de pago del recibo ${esc(nombre)}</h1><h2>${esc(par.join(' · '))}</h2>
        <table><thead><tr><th>#</th><th>Tipo</th><th>Fecha</th><th>Cuenta bancaria</th><th>Banco</th><th>Número</th><th>Usuario</th><th>En Bancos</th><th class="n">Valor</th></tr></thead><tbody>
        ${docs.map((d, i) => `<tr><td>${i + 1}</td><td>${nombreTipo(d.tipo)}</td><td>${esc(fmt.fechaDia(d.fecha))}</td><td>${esc(cuenta(d.cuenta_bancaria_id)?.numero || '')}</td><td>${esc(nombreBanco(d))}</td><td>${esc(d.numero || '')}</td><td>${esc(d.usuario || '')}</td><td>${esc(estado(d))}</td><td class="n">${fmt.monto(d.valor)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="8">Total</td><td class="n">${fmt.monto(suma())}</td></tr></tfoot></table>
        <table><thead><tr><th>Línea</th><th>Cuenta</th><th>Nombre cuenta</th><th>Documento</th><th class="n">Débito</th><th class="n">Crédito</th></tr></thead><tbody>
        ${l.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.codigo || '')}</td><td>${esc(x.nombre || '')}</td><td>${esc(x.doc)}</td><td class="n">${x.debe ? fmt.monto(x.debe) : ''}</td><td class="n">${x.haber ? fmt.monto(x.haber) : ''}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="4">Totales en quetzales</td><td class="n">${fmt.monto(l.reduce((t, x) => t + x.debe, 0))}</td><td class="n">${fmt.monto(l.reduce((t, x) => t + x.haber, 0))}</td></tr></tfoot></table>`, { locId: ctx.sel.loc, orgId: ctx.sel.org, horizontal: true });
    }

    // Eventos: devuelven true si eran de esta pestaña.
    function clic(e) {
      const b = e.target.closest('[data-dp]'); if (!b) return false;
      const a = b.dataset.dp, i = Number(b.dataset.i);
      if (ocupado) return true;
      if (a === 'agregar') { leer(); docs.push(nueva()); sucio = true; pintar(); ctx.pDet.querySelector(`tr[data-doc="${docs.length - 1}"] [data-d=tipo]`)?.focus(); return true; }
      if (a === 'quitar') { leer(); const [d] = docs.splice(i, 1); if (d.documento_ruta) quitados.push(d.documento_ruta); sucio = true; pintar(); return true; }
      if (a === 'buscar') { buscar(); return true; }
      if (a === 'enlazar') { if (api.bloqueado()) window.FIN.aviso('Guarda primero el recibo'); else buscar(i); return true; }
      const hacer = { guardar: async () => { if (await guardarYPintar()) window.FIN.aviso('Documentos de pago guardados'); }, contabilizar, desenlazar: () => desenlazar(i), ver: () => ver(i), 'quitar-adjunto': () => quitarAdjunto(i), pdf: () => reporte(false), excel: () => reporte(true) }[a];
      if (hacer) { ocupado = true; b.disabled = true; Promise.resolve(hacer()).catch((x) => window.FIN.aviso(window.UI.traducirError(x))).finally(() => { ocupado = false; if (b.isConnected) b.disabled = false; }); }
      return true;
    }
    function cambio2(e) {
      const adj = e.target.dataset?.dpAdjunto;
      if (adj !== undefined) {
        const a = e.target.files?.[0];
        if (!a || ocupado) { e.target.value = ''; return true; }
        ocupado = true;
        adjuntar(Number(adj), a).catch((x) => window.FIN.aviso(window.UI.traducirError(x))).finally(() => { ocupado = false; if (e.target.isConnected) e.target.value = ''; });
        return true;
      }
      const c = e.target.dataset?.dpCampo;
      if (c === 'contra') { contra = porCodigo(e.target.value)?.codigo === cxc ? '' : e.target.value.trim(); recalcular(); return true; }
      if (c === 'transaccion') {
        transaccion = e.target.value;
        // La cuenta del crédito sale de la transacción si tiene una cuenta al haber.
        if (transaccion) sb.from('transaccion_cuentas').select('cuenta_id, cuenta_codigo, naturaleza, orden, linea').eq('transaccion_id', Number(transaccion)).order('orden').order('linea').then(({ data }) => {
          const h = (data || []).filter((x) => x.naturaleza === 'H').map((x) => contable(x.cuenta_id) || porCodigo(x.cuenta_codigo)).find((x) => x?.movimiento);
          contra = h && h.codigo !== cxc ? h.codigo : ''; pintar();
        }); else { contra = ''; pintar(); }
        return true;
      }
      if (!e.target.matches('[data-d]')) return false;
      leer();
      if (e.target.dataset.d === 'cuenta_bancaria_id') { const tr = e.target.closest('tr'); tr.querySelector('[data-banco]').textContent = nombreBanco(docs[Number(tr.dataset.doc)]); }
      recalcular();
      return true;
    }
    return { base, cargar, leer, guardar, panel, acciones, pintar, recalcular, clic, cambio: cambio2, n: () => docs.length, sucio: () => sucio, copia: () => docs.map((d) => ({ ...d })), poner: (l) => { docs = l; sucio = true; }, rutas: () => docs.map((d) => d.documento_ruta).filter(Boolean), borrarArchivos: borrar,
      contabilizados: () => docs.filter((d) => vigente(d) && !d.enlazado) };
  };
})();
