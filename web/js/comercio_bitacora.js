// Import. y export. · Mantenimientos · Bitácora de reversiones (script 538).
// Cada reversión de una póliza (solo el ingreso a bodega, los procesos o «póliza en blanco») y cada restauración quedan
// registradas con la DUCA, las partes que se quitaron, el usuario, la fecha y hora y el motivo, y con la FOTO de cómo estaba
// la póliza antes del cambio (liquidación, kardex, DUCA, mercancías, gastos, recibos y adjuntos con sus PDF).
// «Restaurar» devuelve la póliza a ese estado con todos sus cálculos y documentos (com_restaurar_reversion); lo que tenga en
// ese momento también queda en la bitácora, así que la restauración se puede deshacer.
(function () {
  'use strict';
  window.PANTALLAS = window.PANTALLAS || {};
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const BUCKET = 'comercio-exterior';
  const X = () => window.COM_EXT;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round(num(n) * 100) / 100;
  const m2 = (n) => num(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cant = (n) => num(n).toLocaleString('es-GT', { maximumFractionDigits: 4 });
  const q = (n) => `Q ${m2(n)}`;
  const ico = (n) => `<i class="ti ${n}" aria-hidden="true"></i>`;
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  const fh = (t) => { if (!t) return '—'; const d = new Date(t); return Number.isNaN(d.getTime()) ? String(t) : `${d.toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false })}`; };
  const dia = (t) => (t ? String(t).slice(0, 10).split('-').reverse().join('/') : '—');
  const NIVEL = { LIQUIDADA: 'Solo el ingreso a bodega', REGISTRADA: 'Los procesos (conserva los datos)', 'EN BLANCO': 'Todo · póliza en blanco', RESTAURACIÓN: 'Restauración' };
  const falta = (e) => /com_bitacora_reversiones|com_restaurar_reversion|schema cache|does not exist|could not find/i.test(e?.message || '');

  window.PANTALLAS['com-bitacora-reversiones'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Bitácora de reversiones', icono: 'ti-history', clase: 'bk-movimientos bm-solo cx-rep pr-rep cxi-rep cbr', grupo: 'Import. y export. · Mantenimientos' });
    const { sb } = ctx;
    const f = { anio: new Date().getFullYear(), accion: 'TODAS', estado: 'TODAS' };
    let regs = [], sel = null, ocupado = false;

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-history'); return; }
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label>
        <label class="campo"><span>Acción</span><select name="accion">${['TODAS', 'REVERSIÓN', 'RESTAURACIÓN'].map((x) => `<option ${f.accion === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="campo"><span>Mostrar</span><select name="estado">${[['TODAS', 'Todas'], ['VIGENTES', 'Sin restaurar'], ['RESTAURADAS', 'Restauradas']].map(([v, t]) => `<option value="${v}" ${f.estado === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`, X().botonesExp);
      const r = await sb.from('com_bitacora_reversiones').select('*').eq('localidad_id', ctx.sel.loc)
        .gte('fecha', `${f.anio}-01-01T00:00:00-06:00`).lte('fecha', `${f.anio}-12-31T23:59:59.999-06:00`).order('fecha', { ascending: false }).order('id', { ascending: false });
      if (r.error) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="vacio">${falta(r.error) ? 'Falta ejecutar en Supabase el script 538 (bitácora de reversiones).' : esc(window.UI.traducirError(r.error))}</p></div>`; return; }
      regs = r.data || [];
      const vis = visibles();
      if (!vis.some((x) => x.id === sel)) sel = vis[0]?.id ?? null;
      pintar();
    }
    const visibles = () => regs.filter((x) => (f.accion === 'TODAS' || x.accion === f.accion) && (f.estado === 'TODAS' || (f.estado === 'RESTAURADAS') === !!x.restaurada_en));
    const resumen = (b) => (b.partes || []).map((x) => `${x.parte}${num(x.cantidad) > 1 ? ` (${x.cantidad})` : ''}`).join(', ') || (b.accion === 'RESTAURACIÓN' ? 'Sin datos que reemplazar' : '—');
    function cfg() {
      const vis = visibles();
      return { titulo: 'Bitácora de reversiones de pólizas', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Bitacora', archivo: `bitacora_reversiones_${f.anio}`,
        parametros: [`Empresa: ${X().empresaDe(ctx)}`, `Año ${f.anio}`, `Acción: ${f.accion.toLowerCase()}`],
        columnas: [col('No.', 'entero', 6), col('Fecha y hora', 'texto', 15), col('Póliza', 'entero', 7), col('DUCA', 'texto', 20), col('Acción', 'texto', 13), col('Nivel', 'texto', 22), col('Partes quitadas', 'texto', 40), col('Usuario', 'texto', 13), col('Motivo', 'texto', 30), col('Restaurada', 'texto', 18)],
        filas: vis.map((b) => ({ valores: [b.id, fh(b.fecha), b.poliza_numero, b.duca || '', b.accion, NIVEL[b.nivel] || b.nivel || '', resumen(b), b.usuario || '', b.motivo || '', b.restaurada_en ? `${fh(b.restaurada_en)} · ${b.restaurada_por || ''}` : ''], attr: `data-d="${b.id}"` })),
        vacio: 'No hay reversiones con esos filtros.' };
    }
    function pintar() {
      const vis = visibles(), b = regs.find((x) => x.id === sel);
      const nRev = regs.filter((x) => x.accion === 'REVERSIÓN').length, nRes = regs.filter((x) => x.restaurada_en).length, nBl = regs.filter((x) => x.nivel === 'EN BLANCO').length;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico cxi cbr-g">
        <div class="ec-kpis cxi-kpis">${X().kpi('Reversiones', nRev)}${X().kpi('Pólizas en blanco', nBl, nBl ? 'cxi-alerta' : '')}${X().kpi('Restauradas', nRes, 'ec-fin')}${X().kpi('Pólizas afectadas', new Set(regs.map((x) => x.poliza_id)).size)}</div>
        <div class="cxi-g cbr-lyt"><div class="cxi-lista">${vis.length ? X().tabla(cfg(), false) : '<p class="ck-elige">' + ico('ti-history') + ' Sin reversiones con esos filtros.</p>'}</div>
        <div class="cxi-det">${b ? detalle(b) : `<p class="ck-elige">${ico('ti-history')} Elige un registro para ver cómo estaba la póliza.</p>`}</div></div></div>`;
      cont.querySelector(`tr[data-d="${sel}"]`)?.classList.add('cxi-sel');
    }
    // ---------- Imagen de la póliza antes del cambio ----------
    function detalle(b) {
      const F = b.foto || {}, p = F.poliza || {}, du = (F.ducas || [])[0], ls = F.lineas || [], gs = F.gastos || [], rc = F.recibos || [], ad = F.adjuntos || [], mv = F.movimientos || [], et = F.etapas || [];
      const verBtn = (ruta, t = 'Ver') => (ruta ? `<button type="button" class="boton secundario-sm cbr-ver" data-ver="${esc(ruta)}" title="Ver el archivo">${ico('ti-eye')} ${t}</button>` : '');
      const tabla = (cab, filas, pie = '') => `<div class="cxi-tabla"><table><thead><tr>${cab.map((h) => `<th class="${h.n ? 'num' : ''}">${h.t}</th>`).join('')}</tr></thead><tbody>${filas.join('') || `<tr><td colspan="${cab.length}" class="tk-vacio">Sin registros.</td></tr>`}</tbody>${pie ? `<tfoot>${pie}</tfoot>` : ''}</table></div>`;
      const sec = (t, n, html) => `<details class="cbr-sec" ${n ? 'open' : ''}><summary>${t} <span>${n}</span></summary>${html}</details>`;
      const puede = ctx.admin && !b.restaurada_en && b.poliza_id;
      const cab = `<section class="pr-cab cbr-cab"><div class="pr-id"><small>Registro No. ${b.id}</small><b>${b.accion === 'REVERSIÓN' ? 'Reversión' : 'Restauración'}</b><span class="cbr-niv ${b.nivel === 'EN BLANCO' ? 'bl' : b.accion === 'RESTAURACIÓN' ? 're' : ''}">${esc(NIVEL[b.nivel] || b.nivel || '')}</span></div>
        <div class="pr-datos"><span><small>Póliza</small>No. ${b.poliza_numero ?? '—'}</span><span><small>DUCA</small>${esc(b.duca || '—')}</span><span><small>Proveedor</small>${esc(b.proveedor || '—')}</span><span><small>Usuario</small>${esc(b.usuario || '—')}</span><span><small>Fecha y hora</small>${fh(b.fecha)}</span><span><small>Estado</small>${esc((b.estado_antes || '').toLowerCase())} → ${esc((b.estado_despues || '').toLowerCase())}</span></div>
        <div class="cbr-acc">${b.restaurada_en ? `<span class="cbr-rest">${ico('ti-circle-check')} Restaurada · ${fh(b.restaurada_en)} · ${esc(b.restaurada_por || '')}</span>` : puede ? `<button type="button" class="boton primario-sm" data-acc="restaurar">${ico('ti-restore')} Restaurar este estado</button>` : ''}</div></section>`;
      const motivo = `<p class="cbr-mot">${ico('ti-message')} <b>Motivo:</b> ${esc(b.motivo || '—')}${b.restaurada_motivo ? ` · <b>Restauración:</b> ${esc(b.restaurada_motivo)}` : ''}</p>`;
      const partes = `<div class="cbr-partes"><b>${b.accion === 'REVERSIÓN' ? 'Se quitó' : 'Se reemplazó'}:</b>${(b.partes || []).length ? b.partes.map((x) => `<span class="cbr-parte" title="${esc(x.detalle || '')}">${ico(PI[x.parte] || 'ti-point')} ${esc(x.parte)}${num(x.cantidad) > 1 ? ` · ${x.cantidad}` : ''}<small>${esc(x.detalle || '')}</small></span>`).join('') : '<span class="cbr-parte">Nada (la póliza estaba en blanco)</span>'}</div>`;
      const kp = (t, v, c = '') => X().kpi(t, v, c);
      const foto = `<div class="cbr-foto"><div class="cbr-foto-t">${ico('ti-camera')} Así estaba la póliza antes del cambio <small>${fh(b.fecha)}</small></div>
        <div class="ec-kpis cbr-kpis">${kp('Estado', esc(p.estado || '—'))}${kp('Valor CIF', q(p.cif_q))}${kp('DAI', q(p.dai_q))}${kp('IVA importación', q(p.iva_q))}${kp('Gastos al costo', q(p.gastos_q))}${kp('Costo total', q(p.costo_total_q), 'ec-fin')}</div>
        <div class="cbr-fila"><span><small>Liquidó</small>${esc(p.liquidada_por || '—')} ${p.liquidada_en ? `· ${fh(p.liquidada_en)}` : ''}</span><span><small>Ingresó a bodega</small>${esc(p.ingresada_por || '—')} ${p.ingresada_en ? `· ${fh(p.ingresada_en)}` : ''}</span><span><small>Kardex</small>${mv.length} movimiento(s) · ${cant(mv.reduce((s, m) => s + num(m.cantidad), 0))} u.</span></div>
        ${sec(`${ico('ti-file-certificate')} DUCA`, du ? 1 : 0, du ? `<div class="cbr-duca"><span>${ico('ti-file-type-pdf')} <b>${esc(du.pdf_nombre || 'DUCA.pdf')}</b> <small>${esc(du.pdf_subido_por || '')} ${du.pdf_subido_en ? `· ${fh(du.pdf_subido_en)}` : ''}</small></span>${verBtn(du.pdf_ruta)}<span><small>Etapa</small> ${esc(window.COM_DUCA?.nombreEtapa?.(du.etapa) || du.etapa || '—')}${du.selectivo ? ` · selectivo ${esc(du.selectivo.toLowerCase())}` : ''}</span><span><small>Procesada</small> ${du.procesada_en ? fh(du.procesada_en) : '—'}</span></div>
          ${et.length ? `<ol class="cbr-etapas">${et.map((e) => `<li><b>${esc(window.COM_DUCA?.nombreEtapa?.(e.etapa) || e.etapa)}</b> ${dia(e.fecha)}${e.usuario ? ` · ${esc(e.usuario)}` : ''}${e.nota ? ` · ${esc(e.nota)}` : ''}</li>`).join('')}</ol>` : ''}` : '<p class="cbr-nada">Sin DUCA.</p>')}
        ${sec(`${ico('ti-package')} Mercancías`, ls.length, tabla([{ t: '#' }, { t: 'Descripción' }, { t: 'Cantidad', n: 1 }, { t: 'Costo unit. Q', n: 1 }, { t: 'Costo Q', n: 1 }, { t: 'Foto' }],
          ls.map((l) => `<tr><td>${l.linea ?? ''}</td><td>${esc(l.descripcion || '')}</td><td class="num">${cant(l.cantidad)}</td><td class="num">${m2(l.costo_unitario_q)}</td><td class="num">${m2(l.costo_total_q)}</td><td>${l.foto_ruta ? `<button type="button" class="icono-boton" data-ver-foto="${esc(l.foto_ruta)}" title="Ver la foto">${ico('ti-photo')}</button>` : ''}</td></tr>`),
          ls.length ? `<tr><td colspan="2">Total · ${ls.length} línea(s)</td><td class="num">${cant(ls.reduce((s, l) => s + num(l.cantidad), 0))}</td><td></td><td class="num">${m2(ls.reduce((s, l) => s + num(l.costo_total_q), 0))}</td><td></td></tr>` : ''))}
        ${sec(`${ico('ti-receipt')} Gastos`, gs.length, tabla([{ t: 'Tipo' }, { t: 'Proveedor' }, { t: 'Documento' }, { t: 'Monto Q', n: 1 }, { t: 'IVA Q', n: 1 }, { t: '' }],
          gs.map((g) => `<tr><td>${esc(g.tipo || '')}</td><td>${esc(g.proveedor || '')}</td><td>${esc([g.serie, g.numero_factura].filter(Boolean).join('-') || g.documento || '')}</td><td class="num">${m2(g.monto_q)}</td><td class="num">${m2(g.iva_q)}</td><td class="cbr-v">${verBtn(g.pdf_ruta, 'PDF')}${verBtn(g.xml_ruta, 'XML')}</td></tr>`),
          gs.length ? `<tr><td colspan="3">Total</td><td class="num">${m2(gs.reduce((s, g) => s + num(g.monto_q), 0))}</td><td class="num">${m2(gs.reduce((s, g) => s + num(g.iva_q), 0))}</td><td></td></tr>` : ''))}
        ${sec(`${ico('ti-receipt-2')} Recibos`, rc.length, tabla([{ t: 'No.' }, { t: 'Proveedor' }, { t: 'Fecha' }, { t: 'Estado' }, { t: 'Total Q', n: 1 }, { t: '' }],
          rc.map((r) => `<tr><td>${r.numero ?? ''}</td><td>${esc(r.proveedor_nombre || '')}</td><td>${fh(r.fecha)}</td><td>${esc(r.estado || '')}</td><td class="num">${m2(r.total)}</td><td class="cbr-v">${verBtn(r.comprobante_ruta, 'Comprobante')}${verBtn(r.factura_pdf_ruta, 'Factura')}</td></tr>`)))}
        ${sec(`${ico('ti-paperclip')} Documentos adjuntos`, ad.length, tabla([{ t: 'No.' }, { t: 'Tipo de documento' }, { t: 'Archivo' }, { t: '' }],
          ad.map((a) => `<tr><td>${a.numero ?? ''}</td><td>${esc(a.descripcion || '')}</td><td>${esc(a.pdf_nombre || '')}</td><td class="cbr-v">${verBtn(a.pdf_ruta)}</td></tr>`)))}
      </div>`;
      return `${cab}${motivo}${partes}${foto}`;
    }
    const PI = { Kardex: 'ti-building-warehouse', Liquidación: 'ti-calculator', DUCA: 'ti-file-certificate', Mercancías: 'ti-package', Gastos: 'ti-receipt', Recibos: 'ti-receipt-2', Adjuntos: 'ti-paperclip' };

    async function verArchivo(bucket, ruta) {
      const w = window.open('', '_blank');
      try { const r = await sb.storage.from(bucket).createSignedUrl(ruta, 600); if (r.error) throw r.error; if (w) w.location = r.data.signedUrl; else window.open(r.data.signedUrl, '_blank'); }
      catch (e) { if (w) w.close(); window.FIN.aviso(/not found|no existe|Object not found/i.test(e?.message || '') ? 'El archivo ya no está en el almacenamiento (se borró antes de la bitácora).' : window.UI.traducirError(e)); }
    }
    async function restaurar() {
      const b = regs.find((x) => x.id === sel); if (!b) return;
      const p = b.foto?.poliza || {};
      const motivo = prompt(`Restaurar la póliza ${b.poliza_numero} al estado del ${fh(b.fecha)} («${(p.estado || '').toLowerCase()}»): vuelven su liquidación, kardex, DUCA, mercancías, gastos, recibos y adjuntos tal como estaban.\nLo que tenga ahora la póliza se reemplaza (queda en esta bitácora y se puede volver a restaurar).\n\nMotivo de la restauración:`, '');
      if (motivo == null) return; if (!motivo.trim()) return window.FIN.aviso('Escribe el motivo de la restauración');
      const c = prompt(`Para confirmar, escribe el número de la póliza (${b.poliza_numero}):`, ''); if (c == null) return;
      if (String(c).trim() !== String(b.poliza_numero)) return window.FIN.aviso('El número no coincide: no se restauró');
      const { data, error } = await sb.rpc('com_restaurar_reversion', { p_bitacora: b.id, p_motivo: motivo.trim() });
      if (error) return window.FIN.aviso(falta(error) && !/partida|permiso|motivo|anulada|ya se restaur|no existe/i.test(error.message || '') ? 'Falta ejecutar en Supabase el script 538 (bitácora de reversiones).' : window.UI.traducirError(error));
      window.FIN.aviso(`Póliza ${data?.numero ?? b.poliza_numero} restaurada a «${String(data?.estado || '').toLowerCase()}» · ${num(data?.lineas)} mercancía(s)${num(data?.movimientos) ? ` · ${data.movimientos} movimiento(s) de kardex` : ''}`);
      return cargar();
    }

    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { sel = null; return cargar(); }
      const n = e.target.name;
      if (n === 'anio') { f.anio = Number(e.target.value) || f.anio; return cargar(); }
      if (n === 'accion' || n === 'estado') { f[n] = e.target.value; const vis = visibles(); if (!vis.some((x) => x.id === sel)) sel = vis[0]?.id ?? null; return pintar(); }
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return X().exportar(cfg(), ex.dataset.exp, false);
      const v = e.target.closest('[data-ver]'); if (v) return verArchivo(BUCKET, v.dataset.ver);
      const vf = e.target.closest('[data-ver-foto]'); if (vf) return verArchivo('productos', vf.dataset.verFoto);
      const a = e.target.closest('[data-acc="restaurar"]');
      if (a) { if (ocupado) return; ocupado = true; a.disabled = true; try { await restaurar(); } finally { ocupado = false; if (a.isConnected) a.disabled = false; } return; }
      const tr = e.target.closest('tr[data-d]'); if (tr) { sel = Number(tr.dataset.d); pintar(); }
    });
    iniciar();
  };
})();
