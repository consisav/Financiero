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
    let regs = [], sel = null, ocupado = false, tab = 'lineas';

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
      const kpi = (ic, t, v, c = '') => `<div class="cbr-k ${c}">${ico(ic)}<span><small>${t}</small><b>${v}</b></span></div>`;
      const it = (x) => `<button type="button" class="cbr-it ${x.id === sel ? 'on' : ''}" data-d="${x.id}">
          <span class="cbr-it-a"><b>Póliza ${x.poliza_numero ?? '—'}</b><small>No. ${x.id}</small></span>
          <span class="cbr-niv ${nivCls(x)}">${esc(NIVEL[x.nivel] || x.nivel || '')}</span>
          <span class="cbr-it-b">${ico('ti-clock')} ${fh(x.fecha)} · ${esc(x.usuario || '')}</span>
          ${x.restaurada_en ? `<span class="cbr-it-r">${ico('ti-circle-check')} Restaurada ${fh(x.restaurada_en)}</span>` : ''}</button>`;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico cbr-g">
        <div class="cbr-ks">${kpi('ti-arrow-back-up', 'Reversiones', nRev)}${kpi('ti-file-x', 'Pólizas en blanco', nBl, nBl ? 'al' : '')}${kpi('ti-restore', 'Restauradas', nRes, 'ok')}${kpi('ti-file-import', 'Pólizas afectadas', new Set(regs.map((x) => x.poliza_id)).size)}</div>
        <div class="cbr-lyt"><aside class="cbr-lista" aria-label="Registros de la bitácora">${vis.length ? vis.map(it).join('') : `<p class="ck-elige">${ico('ti-history')} Sin reversiones con esos filtros.</p>`}</aside>
        <section class="cbr-det">${b ? detalle(b) : `<p class="ck-elige">${ico('ti-history')} Elige un registro para ver cómo estaba la póliza.</p>`}</section></div></div>`;
      ajustar();
    }
    // Alto del área de trabajo hasta el borde de la ventana: todo se ve sin scroll vertical de la página.
    function ajustar() {
      const l = cont.querySelector('.cbr-lyt'), g = cont.querySelector('.cbr-g'); if (!l || !g) return;
      l.style.height = '200px';
      const t = l.getBoundingClientRect().top, fondo = g.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(g).paddingBottom) || 0);
      l.style.height = `${Math.max(320, Math.min(fondo, window.innerHeight - 14) - t - 4)}px`;
    }
    const alCambiar = () => { if (!cont.isConnected) return window.removeEventListener('resize', alCambiar); ajustar(); };
    window.addEventListener('resize', alCambiar);
    const nivCls = (x) => (x.nivel === 'EN BLANCO' ? 'bl' : x.accion === 'RESTAURACIÓN' ? 're' : '');
    // ---------- Imagen de la póliza antes del cambio ----------
    function detalle(b) {
      const F = b.foto || {}, p = F.poliza || {}, du = (F.ducas || [])[0], ls = F.lineas || [], gs = F.gastos || [], rc = F.recibos || [], ad = F.adjuntos || [], mv = F.movimientos || [], et = F.etapas || [];
      const etq = (e) => esc(window.COM_DUCA?.nombreEtapa?.(e) || e || '—');
      const verBtn = (ruta, t = 'Ver') => (ruta ? `<button type="button" class="boton secundario-sm cbr-ver" data-ver="${esc(ruta)}" title="Ver el archivo">${ico('ti-eye')} ${t}</button>` : '');
      const tabla = (cab, filas, pie = '') => `<table class="cbr-t"><thead><tr>${cab.map((h) => `<th class="${h.n ? 'num' : ''}">${h.t}</th>`).join('')}</tr></thead><tbody>${filas.join('') || `<tr><td colspan="${cab.length}" class="tk-vacio">Sin registros.</td></tr>`}</tbody>${pie ? `<tfoot>${pie}</tfoot>` : ''}</table>`;
      const puede = ctx.admin && !b.restaurada_en && b.poliza_id;
      const dato = (t, v) => `<span><small>${t}</small>${v}</span>`;
      const cab = `<header class="cbr-cab"><div class="cbr-id"><small>Registro No. ${b.id}</small><b>${b.accion === 'REVERSIÓN' ? 'Reversión' : 'Restauración'}</b><span class="cbr-niv ${nivCls(b)}">${esc(NIVEL[b.nivel] || b.nivel || '')}</span></div>
        <div class="cbr-datos">${dato('Póliza · DUCA', `No. ${b.poliza_numero ?? '—'} · ${esc(b.duca || b.foto?.ducas?.[0]?.datos?.numero || 'sin número de DUCA')}`)}${dato('Proveedor', esc(b.proveedor || '—'))}${dato('Usuario · fecha y hora', `${esc(b.usuario || '—')} · ${fh(b.fecha)}`)}${dato('Estado', `${esc((b.estado_antes || '').toLowerCase())} → ${esc((b.estado_despues || '').toLowerCase())}`)}
          <span class="cbr-mot"><small>Motivo</small>${esc(b.motivo || '—')}${b.restaurada_motivo ? ` <i>· Restauración: ${esc(b.restaurada_motivo)}</i>` : ''}</span></div>
        <div class="cbr-acc">${b.restaurada_en ? `<span class="cbr-rest">${ico('ti-circle-check')} Restaurada<small>${fh(b.restaurada_en)} · ${esc(b.restaurada_por || '')}</small></span>` : puede ? `<button type="button" class="boton primario-sm" data-acc="restaurar">${ico('ti-restore')} Restaurar DUCA a estado original</button>` : ''}</div></header>`;
      const partes = `<div class="cbr-partes"><b>${b.accion === 'REVERSIÓN' ? 'Se quitó' : 'Se reemplazó'}</b>${(b.partes || []).length ? b.partes.map((x) => `<span class="cbr-parte" title="${esc(x.detalle || '')}">${ico(PI[x.parte] || 'ti-point')} ${esc(x.parte)}${num(x.cantidad) > 1 ? ` <em>${x.cantidad}</em>` : ''}</span>`).join('') : '<span class="cbr-parte nada">Nada (la póliza estaba en blanco)</span>'}</div>`;
      const kp = (t, v, c = '') => `<div class="cbr-v6 ${c}"><small>${t}</small><b>${v}</b></div>`;
      const TABS = [['duca', 'ti-file-certificate', 'DUCA', du ? 1 : 0], ['lineas', 'ti-package', 'Mercancías', ls.length], ['gastos', 'ti-receipt', 'Gastos', gs.length], ['recibos', 'ti-receipt-2', 'Recibos', rc.length], ['adjuntos', 'ti-paperclip', 'Adjuntos', ad.length]];
      if (!TABS.some((t) => t[0] === tab)) tab = 'lineas';
      const panel = {
        duca: () => (du ? `<div class="cbr-duca"><span class="cbr-pdf">${ico('ti-file-type-pdf')}<span><b>${esc(du.pdf_nombre || 'DUCA.pdf')}</b><small>${esc(du.pdf_subido_por || '')}${du.pdf_subido_en ? ` · ${fh(du.pdf_subido_en)}` : ''}</small></span>${verBtn(du.pdf_ruta)}</span>
            ${dato('Etapa', `${etq(du.etapa)}${du.selectivo ? ` · selectivo ${esc(du.selectivo.toLowerCase())}` : ''}`)}${dato('Procesada', du.procesada_en ? fh(du.procesada_en) : '—')}${dato('Confirmada', esc(du.confirmada_por || '—'))}</div>
            ${et.length ? `<ol class="cbr-etapas">${et.map((e) => `<li><b>${etq(e.etapa)}</b><small>${dia(e.fecha)}${e.usuario ? ` · ${esc(e.usuario)}` : ''}</small>${e.nota ? `<i>${esc(e.nota)}</i>` : ''}</li>`).join('')}</ol>` : '<p class="cbr-nada">Sin etapas registradas.</p>'}` : '<p class="cbr-nada">La póliza no tenía DUCA.</p>'),
        lineas: () => tabla([{ t: '#' }, { t: 'Descripción' }, { t: 'Cantidad', n: 1 }, { t: 'Costo unit. Q', n: 1 }, { t: 'Costo Q', n: 1 }, { t: 'Foto' }],
          ls.map((l) => `<tr><td>${l.linea ?? ''}</td><td class="cbr-desc" title="${esc(l.descripcion || '')}">${esc(l.descripcion || '')}</td><td class="num">${cant(l.cantidad)}</td><td class="num">${m2(l.costo_unitario_q)}</td><td class="num">${m2(l.costo_total_q)}</td><td>${l.foto_ruta ? `<button type="button" class="icono-boton" data-ver-foto="${esc(l.foto_ruta)}" title="Ver la foto">${ico('ti-photo')}</button>` : ''}</td></tr>`),
          ls.length ? `<tr><td colspan="2">Total · ${ls.length} línea(s)</td><td class="num">${cant(ls.reduce((s, l) => s + num(l.cantidad), 0))}</td><td></td><td class="num">${m2(ls.reduce((s, l) => s + num(l.costo_total_q), 0))}</td><td></td></tr>` : ''),
        gastos: () => tabla([{ t: 'Tipo' }, { t: 'Proveedor' }, { t: 'Documento' }, { t: 'Monto Q', n: 1 }, { t: 'IVA Q', n: 1 }, { t: 'Archivos' }],
          gs.map((g) => `<tr><td>${esc(g.tipo || '')}</td><td class="cbr-desc">${esc(g.proveedor || g.proveedor_nombre || '')}</td><td>${esc([g.serie, g.numero_factura].filter(Boolean).join('-') || g.documento || '')}</td><td class="num">${m2(g.monto_q)}</td><td class="num">${m2(g.iva_q)}</td><td class="cbr-vv">${verBtn(g.pdf_ruta, 'PDF')}${verBtn(g.xml_ruta, 'XML')}</td></tr>`),
          gs.length ? `<tr><td colspan="3">Total · ${gs.length} gasto(s)</td><td class="num">${m2(gs.reduce((s, g) => s + num(g.monto_q), 0))}</td><td class="num">${m2(gs.reduce((s, g) => s + num(g.iva_q), 0))}</td><td></td></tr>` : ''),
        recibos: () => tabla([{ t: 'No.' }, { t: 'Proveedor' }, { t: 'Fecha' }, { t: 'Estado' }, { t: 'Total Q', n: 1 }, { t: 'Archivos' }],
          rc.map((r) => `<tr><td>${r.numero ?? ''}</td><td class="cbr-desc">${esc(r.proveedor_nombre || '')}</td><td>${fh(r.fecha)}</td><td>${esc((r.estado || '').toLowerCase())}</td><td class="num">${m2(r.total)}</td><td class="cbr-vv">${verBtn(r.comprobante_ruta, 'Comprobante')}${verBtn(r.factura_pdf_ruta, 'Factura')}</td></tr>`),
          rc.length ? `<tr><td colspan="4">Total · ${rc.length} recibo(s)</td><td class="num">${m2(rc.reduce((s, r) => s + num(r.total), 0))}</td><td></td></tr>` : ''),
        adjuntos: () => tabla([{ t: 'No.' }, { t: 'Tipo de documento' }, { t: 'Archivo' }, { t: '' }],
          ad.map((a) => `<tr><td>${a.numero ?? ''}</td><td>${esc(a.descripcion || '—')}</td><td class="cbr-desc">${esc(a.pdf_nombre || '')}</td><td class="cbr-vv">${verBtn(a.pdf_ruta)}</td></tr>`))
      };
      const foto = `<section class="cbr-foto"><div class="cbr-foto-t">${ico('ti-camera')} <b>Así estaba la póliza antes del cambio</b><small>${fh(b.fecha)}</small>
          <span class="cbr-fila">${dato('Liquidó', `${esc(p.liquidada_por || '—')}${p.liquidada_en ? ` · ${fh(p.liquidada_en)}` : ''}`)}${dato('Ingresó a bodega', `${esc(p.ingresada_por || '—')}${p.ingresada_en ? ` · ${fh(p.ingresada_en)}` : ''}`)}${dato('Kardex', `${mv.length} mov. · ${cant(mv.reduce((s, m) => s + num(m.cantidad), 0))} u.`)}</span></div>
        <div class="cbr-v6s">${kp('Estado', esc((p.estado || '—').toLowerCase()), 'es')}${kp('Valor CIF', q(p.cif_q))}${kp('DAI', q(p.dai_q))}${kp('IVA importación', q(p.iva_q))}${kp('Gastos al costo', q(p.gastos_q))}${kp('Costo total', q(p.costo_total_q), 'fin')}</div>
        <nav class="cbr-tabs" role="tablist">${TABS.map(([k, ic, t, n]) => `<button type="button" role="tab" class="cbr-tab ${k === tab ? 'on' : ''}" data-tab="${k}" aria-selected="${k === tab}">${ico(ic)} ${t} <span>${n}</span></button>`).join('')}</nav>
        <div class="cbr-pan" role="tabpanel">${panel[tab]()}</div></section>`;
      return `${cab}${partes}${foto}`;
    }
    const PI = { Kardex: 'ti-building-warehouse', Liquidación: 'ti-calculator', DUCA: 'ti-file-certificate', Mercancías: 'ti-package', Gastos: 'ti-receipt', Recibos: 'ti-receipt-2', Adjuntos: 'ti-paperclip', 'Datos relacionados': 'ti-link' };

    async function verArchivo(bucket, ruta) {
      const w = window.open('', '_blank');
      try { const r = await sb.storage.from(bucket).createSignedUrl(ruta, 600); if (r.error) throw r.error; if (w) w.location = r.data.signedUrl; else window.open(r.data.signedUrl, '_blank'); }
      catch (e) { if (w) w.close(); window.FIN.aviso(/not found|no existe|Object not found/i.test(e?.message || '') ? 'El archivo ya no está en el almacenamiento (se borró antes de la bitácora).' : window.UI.traducirError(e)); }
    }
    async function restaurar() {
      const b = regs.find((x) => x.id === sel); if (!b) return;
      const p = b.foto?.poliza || {};
      const motivo = prompt(`Restaurar la póliza ${b.poliza_numero} al estado del ${fh(b.fecha)} («${(p.estado || '').toLowerCase()}»): la DUCA vuelve a su estado original con su PDF, contenido procesado y etapas, y con ella la liquidación, el kardex, las mercancías con fotos, los gastos, los recibos, los adjuntos y sus datos relacionados, tal como estaban.\nLo que tenga ahora la póliza se reemplaza (queda en esta bitácora y se puede volver a restaurar).\n\nMotivo de la restauración:`, '');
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
      const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; return pintar(); }
      const tr = e.target.closest('[data-d]'); if (tr) { sel = Number(tr.dataset.d); pintar(); }
    });
    iniciar();
  };
})();
