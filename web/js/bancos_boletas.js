// Caja y Bancos · Procesos · Boletas de Pago a Proveedores (script 694):
//   Se arrastran una o varias boletas del banco (PDF o fotografía); se leen su maestro y su detalle, se reconocen el proveedor
//   y las facturas de cada pago y, al registrarlas, el documento queda adjunto. Pestaña «Contabilización automática»: reglas de
//   la empresa y asiento de cada boleta (cuentas por pagar contra el banco). La línea del estado de cuenta se cuadra con ella.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, pestanas } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const BUCKET = 'banco-boletas', TIPOS_OK = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n);
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cta0 = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const falta = (e) => /banco_boleta/.test(e?.message || '') && /not exist|find the|schema cache/i.test(e.message);
  const errorDe = (e) => (falta(e) ? 'Falta instalar el script 694 (boletas de pago a proveedores) en Supabase.' : window.UI.traducirError(e));
  const ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const SIT = { 'POR CONTABILIZAR': ['amb', 'ti-clock', 'Por contabilizar'], 'POR CONTABILIZAR EN BANCO': ['amb', 'ti-clock', 'En el banco · por contabilizar'], CONTABILIZADA: ['az', 'ti-book-2', 'Contabilizada'],
    CUADRADA: ['ok', 'ti-link', 'Cuadrada con el banco'], CONCILIADA: ['ok', 'ti-circle-check', 'Conciliada'], ANULADA: ['rj', 'ti-ban', 'Anulada'] };
  const chipSit = (s) => { const [c, i, t] = SIT[s] || ['gr', 'ti-help', s]; return `<span class="bec-chip ${c}">${ico(i)} ${t}</span>`; };
  const COLS_SALDO = 'id, numero, tipo_documento, tipo_dte, serie, documento, fecha_documento, proveedor_id, proveedor_codigo, proveedor_nombre, neto, pendiente, moneda_id, tipo_cambio, clasificacion, iva_especial, isr_especial';

  // ---------- Piezas comunes (también las usa la carga del estado de cuenta) ----------
  const sumaFac = (l) => q2(l.facturas.reduce((t, f) => t + (Number(f.abono) || 0), 0));
  const falla = (l) => (!l.operada ? null : !l.prov ? 'prov' : sumaFac(l) !== q2(l.monto) ? 'suma' : l.facturas.some((f) => !f.compra_id && Number(f.abono) > 0) ? 'reg' : null);
  function tablaAsiento(a, sim = 'Q') {
    const ls = a?.lineas || []; if (!ls.length) return `<p class="vacio">${esc(a?.error || 'El asiento aparece cuando cada pago tiene su proveedor y sus facturas.')}</p>`;
    const d = q2(ls.reduce((t, l) => t + Number(l.debe), 0)), h = q2(ls.reduce((t, l) => t + Number(l.haber), 0));
    return `<div class="bbp-tw"><table class="bbp-t bbp-as"><thead><tr><th>Cuenta</th><th>Nombre</th><th>Concepto</th><th class="num">Debe ${sim}</th><th class="num">Haber ${sim}</th></tr></thead>
      <tbody>${ls.map((l) => `<tr><td class="notranslate">${esc(l.cuenta || '—')}</td><td>${esc(l.nombre || 'Sin cuenta')}</td><td>${esc(l.concepto || '')}</td><td class="num">${Number(l.debe) ? m2(l.debe) : ''}</td><td class="num">${Number(l.haber) ? m2(l.haber) : ''}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">${d === h ? `<span class="bec-chip ok">${ico('ti-circle-check')} Cuadrado</span>` : `<span class="bec-chip rj">Diferencia ${m2(d - h)}</span>`}${a.error ? ` <span class="bec-chip rj">${esc(a.error)}</span>` : ''}</td><td class="num">${m2(d)}</td><td class="num">${m2(h)}</td></tr></tfoot></table></div>`;
  }
  async function leerDetalle(sb, id) {
    const [{ data: b, error }, { data: ls, error: e2 }] = await Promise.all([sb.from('banco_boletas_vista').select('*').eq('id', id).single(),
      sb.from('banco_boleta_lineas').select('*, proveedores(id, codigo, nombre_comercial), banco_boleta_facturas(id, numero, compra_id, abono)').eq('boleta_id', id).order('linea')]);
    if (error || e2) throw error || e2;
    const ids = (ls || []).flatMap((l) => l.banco_boleta_facturas.map((f) => f.compra_id)).filter(Boolean); let cs = [];
    if (ids.length) cs = (await sb.from('compras_saldo').select(COLS_SALDO).in('id', ids)).data || [];
    return { ...b, lineas: (ls || []).map((l) => ({ ...l, prov: l.proveedor_id, provTxt: l.proveedores ? `${l.proveedores.nombre_comercial} — ${l.proveedores.codigo}` : '',
      facturas: l.banco_boleta_facturas.sort((x, y) => x.id - y.id).map((f) => ({ numero: f.numero || '', compra_id: f.compra_id, abono: Number(f.abono), c: cs.find((c) => c.id === f.compra_id) || null })) })) };
  }
  async function asientoDe(sb, r) {
    if (r.partida_id) {
      const { data } = await sb.from('partida_lineas').select('linea, concepto, debe, haber, cuentas(codigo, nombre)').eq('partida_id', r.partida_id).order('linea');
      return { lineas: (data || []).map((l) => ({ cuenta: l.cuentas?.codigo, nombre: l.cuentas?.nombre, concepto: l.concepto, debe: l.debe, haber: l.haber })) };
    }
    const det = r.lineas.filter((l) => l.operada).flatMap((l) => l.facturas.filter((f) => Number(f.abono) > 0).map((f) => ({ proveedor_id: l.prov, compra_id: f.compra_id, numero: f.numero, abono: q2(f.abono) })));
    if (!det.length) return { lineas: [] };
    const { data, error } = await sb.rpc('banco_boleta_asiento', { p_loc: r.localidad_id, p_cuenta_bancaria: Number(r.cuenta_bancaria_id), p_det: det });
    return error ? { lineas: [], error: errorDe(error) } : data;
  }
  // Nota de cada factura: sin registrar, factura especial pagada neta de sus retenciones o abono parcial.
  function notaFac(f) {
    if (!f.compra_id) return `<span class="bec-chip ${f.numero ? 'amb' : 'gr'}" title="${f.numero ? 'No está en las compras de la empresa: el valor va directo a la cuenta por pagar del proveedor' : 'Valor sin factura'}">${f.numero ? 'Sin registrar en compras' : 'Sin factura'}</span>`;
    const c = f.c; if (!c) return '';
    const ret = q2(Number(c.iva_especial) + Number(c.isr_especial));
    if (ret > 0 && q2(Number(c.neto) - ret) === q2(f.abono)) return `<span class="bec-chip az" title="Factura especial de ${m2(c.neto)}: se paga menos IVA ${m2(c.iva_especial)} e ISR ${m2(c.isr_especial)} retenidos. Quedan ${m2(ret)} por las retenciones">Neto de retenciones ${m2(ret)}</span>`;
    if (f.max != null && f.max <= 0) return '<span class="bec-chip rj" title="La factura ya no tiene saldo por pagar">Ya pagada</span>';
    if (f.max != null && q2(f.abono) < f.max) return `<span class="bec-chip amb" title="Saldo de la factura: ${m2(f.max)}">Abono parcial</span>`;
    return `<span class="bec-chip ok">${ico('ti-check')}</span>`;
  }
  const docTxt = (c) => [c.serie, c.documento].filter(Boolean).join('-');
  // ed: con campos para corregir. En la ventana del estado de cuenta se muestra solo para consulta.
  function tablaLineas(r, ed, extra = () => '') {
    return `<div class="bbp-tw bbp-lin"><table class="bbp-t"><thead><tr><th class="bbp-n">No.</th><th>Beneficiario según el banco</th><th>Proveedor</th><th>Facturas que paga</th><th class="num">Monto</th><th>Revisión</th></tr></thead><tbody>
      ${r.lineas.map((l, i) => { const x = falla(l), sf = sumaFac(l);
        return `<tr data-l="${i}" class="${l.operada ? '' : 'bbp-no'}"><td class="bbp-n" data-c="No.">${i + 1}</td>
        <td data-c="Beneficiario">${ed && r.manual ? `<input data-k="nombre" value="${esc(l.nombre || '')}" placeholder="Beneficiario" aria-label="Beneficiario"><input data-k="cuenta" value="${esc(l.cuenta || '')}" placeholder="Cuenta" aria-label="Cuenta">` : `<b>${esc(l.nombre || '')}</b><small><span class="notranslate">${esc(l.cuenta || '')}</span>${l.estatus ? ` · ${esc(l.estatus)}` : ''}</small><small class="bbp-desc">${esc(l.descripcion || '')}</small>`}</td>
        <td data-c="Proveedor">${ed ? `<input data-k="prov" list="bbp-prov" title="${esc(l.provTxt || '')}" value="${esc(l.provTxt || '')}" placeholder="Nombre o código" aria-label="Proveedor de la línea ${i + 1}" class="${l.prov ? '' : 'mal'}" autocomplete="off">` : `<b>${esc(l.provTxt || 'Sin proveedor')}</b>`}${!ed && l.via ? `<small>${esc(l.via)}</small>` : ''}${ed ? `<div class="bbp-fa">${l.via ? `<small>${esc(l.via)}</small>` : ''}<button type="button" class="rp-enlace" data-a="fac-mas">${ico('ti-plus')} Factura</button>${l.prov ? `<button type="button" class="rp-enlace" data-a="fac-pend" title="Facturas pendientes del proveedor">${ico('ti-list-search')} Pendientes</button>` : ''}</div>` : ''}</td>
        <td data-c="Facturas">${l.facturas.map((f, j) => `<div class="bbp-f" data-f="${j}">${ed ? `<input data-k="numero" value="${esc(f.numero || '')}" placeholder="No. de factura" aria-label="Número de factura"><input type="number" step="0.01" min="0" data-k="abono" value="${q2(f.abono) ? q2(f.abono).toFixed(2) : ''}" class="num" aria-label="Valor pagado de la factura">` : `<span class="notranslate">${esc(f.numero || 'Sin factura')}</span><b class="num"${f.compra_id ? window.DETALLE.attr(window.DETALLE.doc.compra(f.compra_id)) : ''}>${m2(f.abono)}</b>`}
          ${notaFac(f)}${ed ? `<button type="button" class="icono-boton" data-a="fac-quitar" title="Quitar la factura" aria-label="Quitar la factura">${ico('ti-x')}</button>` : ''}</div>`).join('')}${ed ? extra(l, i) : ''}</td>
        <td class="num" data-c="Monto">${ed && r.manual ? `<input type="number" step="0.01" min="0" data-k="monto" value="${l.monto || ''}" class="num" aria-label="Monto">` : `<b>${m2(l.monto)}</b>`}${l.num_facturas ? `<small>${l.num_facturas} factura${l.num_facturas === 1 ? '' : 's'}</small>` : ''}</td>
        <td data-c="Revisión">${!l.operada ? '<span class="bec-chip gr" title="El banco no la operó: no se contabiliza">No operada</span>' : x === 'prov' ? '<span class="bec-chip rj">Falta el proveedor</span>' : x === 'suma' ? `<span class="bec-chip rj">${sf < l.monto ? 'Faltan' : 'Sobran'} ${m2(Math.abs(q2(l.monto - sf)))}</span>` : x === 'reg' ? '<span class="bec-chip amb">Factura por registrar</span>' : `<span class="bec-chip ok">${ico('ti-circle-check')} Cuadra</span>`}
          ${ed && r.manual ? `<button type="button" class="icono-boton" data-a="lin-quitar" title="Quitar el pago" aria-label="Quitar el pago">${ico('ti-trash')}</button>` : ''}</td></tr>`; }).join('')}
      </tbody><tfoot><tr><td colspan="4">${r.lineas.length} pago${r.lineas.length === 1 ? '' : 's'}</td><td class="num">${m2(r.lineas.reduce((t, l) => t + Number(l.monto || 0), 0))}</td><td></td></tr></tfoot></table></div>`;
  }
  const verGuardada = (sb, r) => window.CRE.verDocumentos(sb, [{ id: r.id, ruta: r.ruta, nombre: r.archivo || `Boleta ${r.lote}`, tipo: r.tipo, bucket: BUCKET, grupo: `Lote ${r.lote}`, creado_en: r.creado_en }], r.id);
  async function contabilizar(sb, id) {
    let forzar = false;
    for (;;) {
      const { data, error } = await sb.rpc('banco_boleta_contabilizar', { p_boleta: id, p_forzar: forzar });
      if (!error) { window.FIN.aviso(`${data.existente ? `Se enlazó con la nota de débito ${data.folio} que ya estaba registrada` : `Nota de débito ${data.folio} creada`}${data.partida ? ` · partida ${data.partida}` : ''}${data.cuadrada ? ' · cuadrada con el estado de cuenta' : ''}`); return data; }
      if (!forzar && /sin registrar en compras/.test(error.message)) {
        if (!window.confirm(`${error.message}\n\n¿Contabilizar de todos modos? Ese valor se carga a la cuenta por pagar del proveedor y, cuando registres la factura, tendrás que aplicarle el pago.`)) return null;
        forzar = true; continue;
      }
      window.FIN.aviso(errorDe(error)); return null;
    }
  }
  // Ventana de la línea del estado de cuenta: la boleta, su asiento y el botón que la contabiliza y la cuadra.
  async function ventana(sb, id, listo) {
    let r; try { r = await leerDetalle(sb, id); } catch (e) { return window.FIN.aviso(errorDe(e)); }
    const a = await asientoDe(sb, r), mal = r.lineas.map(falla).find((x) => x === 'prov' || x === 'suma'), hecha = !!r.nota_folio;
    const velo = document.createElement('div'); velo.className = 'modal-velo bbp-velo';
    velo.innerHTML = `<section class="modal bbp-vent" role="dialog" aria-modal="true" aria-label="Boleta de pago"><header class="modal-cab"><div class="modal-titulo"><h2>Boleta de pago · lote <span class="notranslate">${esc(r.lote)}</span></h2><small>${fmt.fechaDia(r.fecha)} · ${esc(r.convenio || 'Pago a proveedores')} · ${m2(r.valor)}</small></div>${chipSit(r.situacion)}
      <button type="button" class="icono-boton" data-v="cerrar" aria-label="Cerrar">${ico('ti-x')}</button></header>
      <div class="bbp-vc">${tablaLineas(r, false)}<h4>${ico('ti-book-2')} Asiento contable</h4>${tablaAsiento(a)}</div>
      <footer class="bbp-pie">${r.ruta ? `<button type="button" class="boton secundario-sm" data-v="ver">${ico('ti-file-search')} Ver documento</button>` : ''}<span class="bec-esp"></span>
      ${mal ? '<small>Corrige el proveedor o las facturas en Boletas de Pago a Proveedores.</small>' : ''}<button type="button" class="boton secundario-sm" data-v="cerrar">Cerrar</button>
      ${hecha ? '' : `<button type="button" class="boton primario-sm" data-v="conta" ${mal || a.error ? 'disabled' : ''}>${ico('ti-checks')} Contabilizar y cuadrar</button>`}</footer></section>`;
    document.body.appendChild(velo);
    const fin = () => { document.removeEventListener('keydown', esc1); velo.remove(); }, esc1 = (e) => { if (e.key === 'Escape' && !document.querySelector('.cre-vis')) fin(); };
    document.addEventListener('keydown', esc1);
    velo.onclick = async (e) => {
      const v = e.target.closest('[data-v]')?.dataset.v; if (e.target === velo || v === 'cerrar') return fin();
      if (v === 'ver') return verGuardada(sb, r);
      if (v === 'conta') { const b = e.target.closest('button'); b.disabled = true; const x = await contabilizar(sb, id); if (x) { fin(); listo?.(x); } else b.disabled = false; }
    };
  }
  window.BOLETAS = { ventana };

  // ===================== Pantalla =====================
  window.PANTALLAS['boletas-pago-proveedores'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Boletas de Pago a Proveedores', icono: 'ti-receipt-2', clase: 'bk-movimientos bm-solo bbp', grupo: 'Bancos · Procesos' });
    const { sb } = ctx, aviso = (t) => window.FIN.aviso(t);
    const f = { tab: 'boletas', anio: Number(fmt.hoy().slice(0, 4)), mes: 0, sit: '', buscar: '' };
    let cuentas = [], contables = [], provs = [], aprendidas = new Map(), lista = [], sel = null, det = null, asiento = null, reglas = null, rev = [], act = 0, avance = '', ocupado = false, editando = false, pend = null, turno = 0, verAs = false;
    const MESES = ['Todos', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const etqP = (p) => `${p.nombre_comercial || p.nombre_fiscal || ''} — ${p.codigo}`, provDe = (id) => provs.find((p) => p.id === id);
    const cb = (id) => cuentas.find((c) => c.id === Number(id)), simDe = (id) => ctx.moneda(cb(id)?.moneda_id)?.simbolo || 'Q';
    const enRev = () => rev.length > 0, r0 = () => (enRev() ? rev[act] : det);

    async function iniciar() { if (await ctx.cargarBase()) await empresa(); }
    async function empresa() {
      rev = []; det = null; sel = null; asiento = null; editando = false; pend = null; f.sit = '';
      filtros(); ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>'; if (!ctx.sel.loc) return;
      const loc = ctx.sel.loc;
      const [cs, ct, pv, ap] = await Promise.all([ctx.cuentasBancarias(), ctx.cuentasContables(), window.UI.todo(sb.from('proveedores').select('id, codigo, nombre_comercial, nombre_fiscal, titular_cuenta, cuenta_bancaria, nit').eq('localidad_id', loc).order('nombre_comercial').order('id')),
        window.UI.todo(sb.from('banco_boleta_cuentas').select('cuenta, proveedor_id').eq('localidad_id', loc).order('cuenta'))]);
      if (loc !== ctx.sel.loc) return;
      if (ap.error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(errorDe(ap.error))}</p>`; return; }
      cuentas = cs.filter((x) => x.activo !== false); contables = ct.filter((x) => x.movimiento); provs = pv.data || []; aprendidas = new Map((ap.data || []).map((x) => [cta0(x.cuenta), x.proveedor_id]));
      const { data: rg } = await sb.rpc('banco_boleta_reglas_ver', { p_loc: loc, p_cuenta_bancaria: cuentas.find((c) => c.cuenta_id)?.id || 0 }); reglas = rg || { momento: 'REGISTRAR' };
      await cargar();
    }
    async function cargar(id) {
      const t = ++turno; let q = sb.from('banco_boletas_vista').select('*').eq('localidad_id', ctx.sel.loc).gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`);
      const { data, error } = await window.UI.todo(q.order('fecha', { ascending: false }).order('id', { ascending: false })); if (t !== turno) return;
      if (error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(errorDe(error))}</p>`; return; }
      lista = data || []; filtros(); await elegir(id ?? (lista.some((x) => x.id === sel) ? sel : visibles()[0]?.id ?? null));
    }
    async function elegir(id) {
      sel = id; editando = false; pend = null; if (!id) { det = null; asiento = null; return pintar(); }
      const t = ++turno;
      try { const d = await leerDetalle(sb, id), a = await asientoDe(sb, d); if (t !== turno) return; det = d; asiento = a; } catch (e) { aviso(errorDe(e)); }
      pintar();
    }
    const visibles = () => { const b = norm(f.buscar); return lista.filter((x) => (!f.mes || Number(x.fecha.slice(5, 7)) === f.mes) && (!f.sit || (f.sit === 'PEND' ? /^POR/.test(x.situacion) : x.situacion === f.sit)) && (!b || norm(`${x.lote} ${x.numero} ${x.convenio} ${x.valor} ${x.nota_folio || ''} ${x.usuario_creador || ''}`).includes(b))); };
    function filtros() {
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}"></label>
        <label class="campo"><span>Mes</span><select name="mes">${MESES.map((m, i) => `<option value="${i}" ${i === f.mes ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label class="campo"><span>Situación</span><select name="sit"><option value="">Todas</option><option value="PEND" ${f.sit === 'PEND' ? 'selected' : ''}>Por contabilizar</option>${['CONTABILIZADA', 'CUADRADA', 'CONCILIADA', 'ANULADA'].map((s) => `<option value="${s}" ${f.sit === s ? 'selected' : ''}>${SIT[s][2]}</option>`).join('')}</select></label>
        <label class="campo"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Lote, nota o valor"></label>`);
    }

    // ---------- Reconocer proveedor y facturas ----------
    const SOBRA = new Set(['sociedad', 'anonima', 'sa', 's', 'a', 'de', 'la', 'el', 'los', 'y', 'cia', 'ltda', 'compania', 'limitada']);
    const palabras = (s) => norm(s).split(' ').filter((w) => w && !SOBRA.has(w));
    function porNombre(nombre) {
      const w = palabras(nombre); if (!w.length) return null; const clave = [...w].sort().join(' '); let mejor = null, n = 0;
      for (const p of provs) for (const s of [p.nombre_comercial, p.nombre_fiscal, p.titular_cuenta]) {
        const z = palabras(s); if (!z.length) continue; if ([...z].sort().join(' ') === clave) return p;
        const c = w.filter((x) => x.length > 2 && z.includes(x)).length; if (c > n && c >= 2 && c >= Math.min(w.length, z.length) * 0.75) { n = c; mejor = p; }
      }
      return mejor;
    }
    const enCuenta = (c, cu) => { const m = cb(cu)?.moneda_id; if (!m || c.moneda_id === m) return q2(c.pendiente); return ctx.moneda(m)?.iso === 'GTQ' ? q2(Number(c.pendiente) * (Number(c.tipo_cambio) || 1)) : null; };
    async function buscarFacturas(nums) {
      const out = []; for (let i = 0; i < nums.length; i += 100) { const { data } = await sb.from('compras_saldo').select(COLS_SALDO).eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVA').in('documento', nums.slice(i, i + 100)).limit(1000); out.push(...(data || [])); }
      return out;
    }
    const provDeCompra = (c) => provs.find((p) => p.id === c.proveedor_id) || provs.find((p) => c.proveedor_codigo != null && String(p.codigo) === String(c.proveedor_codigo));
    // Reparte el monto del pago entre sus facturas; lo que no se encontró en compras queda en un solo valor por registrar.
    function repartir(l, cu) {
      let resta = q2(l.monto); const si = l.facturas.filter((x) => x.c), no = l.facturas.filter((x) => !x.c && x.numero);
      si.forEach((x) => { x.max = enCuenta(x.c, cu); x.abono = Math.min(x.max ?? 0, resta); resta = q2(resta - x.abono); });
      l.facturas = [...si, ...(no.length ? [{ numero: no.map((x) => x.numero).join(', '), compra_id: null, abono: resta, c: null }] : [])];
    }
    async function reconocer(r) {
      const cs = await buscarFacturas([...new Set(r.lineas.flatMap((l) => l.numeros || []))]);
      r.lineas.forEach((l) => {
        const ap = provs.find((p) => p.id === aprendidas.get(cta0(l.cuenta))), pc = l.cuenta && provs.find((p) => p.cuenta_bancaria && cta0(p.cuenta_bancaria) === cta0(l.cuenta)), pn = porNombre(l.nombre), guia = ap || pc || pn;
        l.facturas = (l.numeros || []).map((n) => { const xs = cs.filter((c) => c.documento === n), c = xs.find((x) => guia && provDeCompra(x)?.id === guia.id) || xs.sort((a, b) => b.pendiente - a.pendiente)[0] || null; return { numero: n, compra_id: c?.id || null, c, abono: 0 }; });
        // Las facturas mandan: si todas son del mismo proveedor, ese es, aunque el banco pague a la cuenta de otro nombre.
        const de = [...new Set(l.facturas.filter((x) => x.c).map((x) => provDeCompra(x.c)?.id))], pf = de.length === 1 && de[0] ? provDe(de[0]) : null, p = pf || guia;
        if (p) { l.prov = p.id; l.provTxt = etqP(p); l.via = pf ? 'Por sus facturas' : ap ? 'Por la cuenta del banco' : pc ? 'Por la cuenta del proveedor' : 'Por el nombre'; if (pf && pn?.id !== pf.id && !palabras(l.nombre).some((w) => w.length > 3 && palabras(etqP(pf)).includes(w))) l.via = 'Por sus facturas · el banco pagó a otro nombre'; }
        repartir(l, r.cuenta_bancaria_id);
      });
    }

    // ---------- Arrastrar y leer ----------
    async function leer(files) {
      if (ocupado || !ctx.admin) return; const xs = [...files]; ocupado = true; if (!enRev()) { det = null; sel = null; }
      let n = 0;
      for (const file of xs) {
        n += 1; const paso = (t) => { avance = `${xs.length > 1 ? `Boleta ${n} de ${xs.length} · ` : ''}${t}`; const e = cont.querySelector('.bbp-av'); if (e) e.textContent = avance; }; paso(`Leyendo ${file.name}…`); if (n === 1) pintar();
        const r = { archivo: file, lineas: [], lote: '', fecha: '', monto_total: null, cuenta_bancaria_id: null, localidad_id: ctx.sel.loc, sel: true, avisos: [] };
        const tipo = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : '');
        if (!TIPOS_OK.includes(tipo)) { aviso(`${file.name}: arrastra un PDF o una fotografía (JPG, PNG o WebP).`); continue; }
        if (file.size > 10485760) { aviso(`${file.name}: el archivo pasa de 10 MB.`); continue; }
        if (rev.some((x) => x.archivo.name === file.name && x.archivo.size === file.size)) { aviso(`${file.name} ya está en la revisión.`); continue; }
        try {
          Object.assign(r, await window.BOLETA_LECTOR.leer(file, paso));
          const c = cuentas.find((x) => cta0(x.numero) === cta0(r.cuenta_debitar)); r.cuenta_bancaria_id = c?.id || null;
          if (!r.lineas.length) { r.manual = true; r.avisos.push('No se reconoció el detalle de la boleta: complétalo a mano con el documento a la vista.'); }
          if (!c && r.cuenta_debitar) {
            const { data } = await sb.from('cuentas_bancarias').select('localidad_id, numero').in('numero', [r.cuenta_debitar, cta0(r.cuenta_debitar)]).limit(5);
            const o = (data || []).map((x) => ctx.localidad(x.localidad_id)).filter(Boolean)[0];
            r.avisos.push(o ? `La cuenta ${r.cuenta_debitar} es de ${o.codigo} · ${o.nombre_comercial}: elige esa empresa.` : `La cuenta ${r.cuenta_debitar} no está en las cuentas bancarias de la empresa.`);
          }
          paso('Buscando los proveedores y sus facturas…'); await reconocer(r);
        } catch (e) { r.manual = true; r.avisos.push(`No se pudo leer: ${e?.message || e}. Completa los datos a mano.`); }
        await duplicada(r);
        rev.push(r); act = rev.length - 1;
      }
      ocupado = false; avance = ''; act = Math.max(0, rev.findIndex((r) => !r.ya && estadoRev(r)[0] !== 'ok')); if (act < 0) act = 0; await verAsiento(); pintar();
    }
    async function duplicada(r) {
      r.ya = null; if (!r.lote || !r.cuenta_bancaria_id) return;
      const { data } = await sb.from('banco_boletas').select('id, numero').eq('cuenta_bancaria_id', r.cuenta_bancaria_id).eq('estado', 'REGISTRADA').ilike('lote', String(r.lote).replace(/[%_\\]/g, '\\$&')).limit(1); if (data?.[0] && data[0].id !== r.id) r.ya = data[0].numero;
    }
    const suma = (r) => q2(r.lineas.reduce((t, l) => t + Number(l.monto || 0), 0)), operado = (r) => q2(r.lineas.filter((l) => l.operada).reduce((t, l) => t + Number(l.monto || 0), 0));
    const cuadraTotal = (r) => r.monto_total > 0 && [suma(r), operado(r)].includes(q2(r.monto_total));
    function impide(r) {
      if (r.ya) return `El lote ya está registrado (boleta ${r.ya}).`;
      if (rev.some((x) => x !== r && rev.indexOf(x) < rev.indexOf(r) && x.lote && x.lote === r.lote && x.cuenta_bancaria_id === r.cuenta_bancaria_id)) return 'El mismo lote está repetido en la revisión.';
      if (!r.cuenta_bancaria_id) return 'Elige la cuenta que se debitó.'; if (!r.lote) return 'Escribe el número de lote.'; if (!r.fecha) return 'Escribe la fecha de aplicación.'; if (!r.lineas.length) return 'Agrega los pagos de la boleta.';
      if (!cuadraTotal(r)) return `El detalle suma ${m2(suma(r))} y la boleta ${m2(r.monto_total)}.`; return null;
    }
    function estadoRev(r) {
      if (r.ya) return ['gr', 'Ya registrada']; if (impide(r)) return ['rj', 'Por completar'];
      const xs = r.lineas.map(falla); return xs.some((x) => x === 'prov' || x === 'suma') ? ['rj', 'Revisar pagos'] : xs.includes('reg') ? ['amb', 'Facturas por registrar'] : ['ok', 'Lista para registrar'];
    }
    async function verAsiento() { const r = r0(), t = ++turno; const a = r ? await asientoDe(sb, r) : null; if (t === turno || r === r0()) asiento = a; }

    const carga = (r) => ({ id: r.id || null, localidad_id: ctx.sel.loc, cuenta_bancaria_id: Number(r.cuenta_bancaria_id), lote: r.lote, empresa: r.empresa, convenio: r.convenio, tipo_convenio: r.tipo_convenio, usuario_creador: r.usuario_creador, cuenta_debitar: r.cuenta_debitar, fecha: r.fecha,
      fecha_creacion: r.fecha_creacion, fecha_aplicacion: r.fecha_aplicacion, operaciones: r.operaciones, monto_total: q2(r.monto_total), observaciones: r.observaciones,
      lineas: r.lineas.map((l) => ({ cuenta: l.cuenta, identificador: l.identificador, nombre: l.nombre, descripcion: l.descripcion, estatus: l.estatus, monto: q2(l.monto), operada: l.operada, num_facturas: l.num_facturas, proveedor_id: l.prov || null,
        facturas: l.facturas.filter((x) => q2(x.abono) > 0).map((x) => ({ numero: x.numero, compra_id: x.compra_id, abono: q2(x.abono) })) })) });
    async function registrar() {
      const xs = rev.filter((r) => r.sel && !impide(r)); if (!xs.length) return aviso('Marca al menos una boleta completa.');
      ocupado = true; pintar(); const errores = [], avisos = []; let ok = 0, conta = 0, ult = null; const loc = ctx.localidad(ctx.sel.loc);
      for (const [i, r] of xs.entries()) {
        let ruta = null;
        try {
          const lim = r.archivo.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80), tipo = r.archivo.type || 'application/pdf';
          ruta = `${loc.organizacion_id}/${loc.id}/${Date.now()}-${i}-${lim}`;
          const up = await sb.storage.from(BUCKET).upload(ruta, r.archivo, { contentType: tipo }); if (up.error) { ruta = null; throw up.error; }
          const { data, error } = await sb.rpc('banco_boleta_guardar', { p: { ...carga(r), ruta, archivo: r.archivo.name, tipo, tamano: r.archivo.size } }); if (error) throw error;
          ok += 1; ult = data.id; r.hecha = true; if (data.contable) conta += 1; else if (data.aviso) avisos.push(`Lote ${r.lote}: ${data.aviso}`);
        } catch (e) { if (ruta) await sb.storage.from(BUCKET).remove([ruta]); errores.push(`Lote ${r.lote}: ${errorDe(e)}`); }
      }
      rev = rev.filter((r) => !r.hecha); act = 0; ocupado = false;
      aviso(`Se registraron ${ok} boleta(s)${conta ? `, ${conta} contabilizada(s)` : ''}.${errores.length ? ` No se pudo: ${errores.join(' · ')}` : ''}${avisos.length ? ` Por contabilizar · ${avisos.join(' · ')}` : ''}`);
      const { data: ap } = await window.UI.todo(sb.from('banco_boleta_cuentas').select('cuenta, proveedor_id').eq('localidad_id', ctx.sel.loc).order('cuenta')); aprendidas = new Map((ap || []).map((x) => [cta0(x.cuenta), x.proveedor_id]));
      if (rev.length) { await verAsiento(); return pintar(); }
      if (ult) { const d = xs.find((x) => x.hecha)?.fecha; if (d) f.anio = Number(d.slice(0, 4)); f.mes = 0; f.sit = ''; f.buscar = ''; } await cargar(ult);
    }

    // ---------- Vista ----------
    const zona = () => (!ctx.admin ? '' : `<label class="cg-drop ${ocupado ? 'ocupado' : ''}">${ico(ocupado ? 'ti-loader-2' : 'ti-cloud-upload')}<span><b>Arrastra aquí una o varias boletas de pago</b><small class="bbp-av">${esc(avance || 'PDF del banco o fotografía, hasta 10 MB cada una. Se leen el lote, los proveedores y sus facturas.')}</small></span><span class="boton secundario-sm">${ico('ti-paperclip')} Elegir archivos</span><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" data-archivos hidden></label>`);
    function maestro(r, ed) {
      const c = (t, v, k, tipo = 'text') => `<label class="campo"><span>${t}</span>${ed && k ? `<input type="${tipo}" ${tipo === 'number' ? 'step="0.01" min="0"' : ''} data-m="${k}" value="${esc(v ?? '')}">` : `<b title="${esc(v ?? '')}">${esc(v || '—')}</b>`}</label>`;
      return `<div class="bbp-mae">${c('No. de lote', r.lote, 'lote')}
        <label class="campo bbp-mc"><span>Cuenta debitada</span>${ed ? `<select data-m="cuenta_bancaria_id" class="${r.cuenta_bancaria_id ? '' : 'mal'}"><option value="">Elige la cuenta</option>${cuentas.map((x) => `<option value="${x.id}" ${x.id === Number(r.cuenta_bancaria_id) ? 'selected' : ''}>${esc(ctx.nombreCuentaBancaria(x))}</option>`).join('')}</select>` : `<b>${esc(ctx.nombreCuentaBancaria(cb(r.cuenta_bancaria_id)))}</b>`}</label>
        ${ed ? c('Fecha de aplicación', r.fecha, 'fecha', 'date') : c('Fecha de aplicación', fmt.fechaDia(r.fecha))}${ed ? c('Monto total', r.monto_total, 'monto_total', 'number') : c('Monto total', `${simDe(r.cuenta_bancaria_id)} ${m2(r.monto_total)}`)}
        ${c('Convenio', [r.convenio, r.tipo_convenio].filter(Boolean).join(' · '))}${c('Usuario del banco', r.usuario_creador)}${c('Operaciones', r.operaciones || r.lineas.length)}${c('Observaciones', r.observaciones, 'observaciones')}</div>`;
    }
    const pendientes = (l, i) => (!pend || pend.i !== i ? '' : `<div class="bbp-pend">${pend.xs == null ? 'Buscando…' : pend.xs.length ? pend.xs.map((c) => `<label><input type="checkbox" data-pend="${c.id}" ${l.facturas.some((x) => x.compra_id === c.id) ? 'checked' : ''}> <span class="notranslate">${esc(docTxt(c))}</span> <small>${fmt.fechaDia(c.fecha_documento)}</small> <b>${m2(c.pendiente)}</b></label>`).join('') : 'El proveedor no tiene facturas pendientes.'}</div>`);
    function ficha(r, ed) {
      const imp = enRev() || editando ? impide(r) : null, contada = !!r.nota_folio, puede = ctx.admin && !enRev() && r.estado === 'REGISTRADA';
      return `<header class="bbp-fc"><div><h3>${enRev() ? 'Revisión de la boleta' : `Boleta ${r.numero}`} · lote <span class="notranslate">${esc(r.lote || '—')}</span></h3>
          <small>${enRev() ? esc(r.archivo.name) : `Registrada por ${esc(r.usuario || '')} el ${fmt.fechaHora(r.creado_en)}`}</small></div>${enRev() ? `<span class="bec-chip ${estadoRev(r)[0]}">${estadoRev(r)[1]}</span>` : chipSit(r.situacion)}<span class="bec-esp"></span>
          ${r.ruta || r.archivo instanceof File ? `<button type="button" class="boton secundario-sm" data-a="ver">${ico('ti-file-search')} Ver documento</button>` : ''}
          ${editando ? `<button type="button" class="boton secundario-sm" data-a="cancelar">Cancelar</button><button type="button" class="boton primario-sm" data-a="guardar" ${imp || ocupado ? 'disabled' : ''}>${ico('ti-device-floppy')} Guardar</button>`
          : puede && !contada ? `<button type="button" class="boton secundario-sm" data-a="editar">${ico('ti-pencil')} Modificar</button><button type="button" class="boton secundario-sm rp-peligro" data-a="anular">${ico('ti-ban')} Anular</button><button type="button" class="boton primario-sm" data-a="contabilizar">${ico('ti-book-2')} Contabilizar</button>` : ''}</header>
        ${[...(r.avisos || []), imp].filter(Boolean).map((t) => `<p class="cg-aviso">${ico('ti-alert-triangle')} ${esc(t)}</p>`).join('')}${r.ocr ? `<p class="cg-aviso cg-info">${ico('ti-scan')} Leída de una imagen: compara los datos con el documento.</p>` : ''}
        ${r.estado === 'ANULADA' ? `<p class="cg-aviso">Anulada: ${esc(r.motivo_anulacion)}</p>` : ''}
        ${maestro(r, ed)}${tablaLineas(r, ed, pendientes)}${ed && r.manual ? `<button type="button" class="boton secundario-sm bbp-mas" data-a="lin-mas">${ico('ti-plus')} Agregar pago</button>` : ''}
        ${enRev() || editando ? '' : lazos(r)}`;
    }
    const lazos = (r) => `<div class="bbp-lazos"><span>${ico('ti-file-dollar')} Nota de débito: ${r.nota_folio ? `<b${window.DETALLE.attr(window.DETALLE.doc.banco(r.movimiento_id))}>${r.nota_folio}</b>` : '<b>—</b>'}</span><span>${ico('ti-book-2')} Partida: ${r.partida_id ? `<b${window.DETALLE.attr(window.DETALLE.doc.partida(r.partida_id))}>${r.partida_mes}-${r.partida_numero}</b>` : '<b>—</b>'}</span>
      <span>${ico('ti-building-bank')} Estado de cuenta: <b>${r.ec_linea_id ? `${fmt.fechaDia(r.ec_fecha)} · doc. ${esc(r.ec_documento || '—')}` : 'Todavía no aparece'}</b></span></div>`;
    function listaHtml() {
      if (enRev()) {
        const n = rev.filter((r) => r.sel && !impide(r));
        return `<div class="bbp-lc"><b>Revisión · ${rev.length} boleta(s)</b><button type="button" class="boton secundario-sm" data-a="descartar" ${ocupado ? 'disabled' : ''}>Descartar</button></div>
          <ul class="bbp-ul">${rev.map((r, i) => { const [c, t] = estadoRev(r); return `<li class="${i === act ? 'act' : ''}"><input type="checkbox" data-rs="${i}" ${r.sel && !impide(r) ? 'checked' : ''} ${impide(r) ? 'disabled' : ''} aria-label="Registrar esta boleta"><button type="button" data-ri="${i}"><b>Lote ${esc(r.lote || '—')}</b><em>${m2(r.monto_total)}</em><small>${esc(r.archivo.name)}</small><span class="bec-chip ${c}">${t}</span></button><button type="button" class="icono-boton" data-rq="${i}" title="Quitar de la revisión" aria-label="Quitar de la revisión">${ico('ti-x')}</button></li>`; }).join('')}</ul>
          <button type="button" class="boton primario bbp-reg" data-a="registrar" ${n.length && !ocupado ? '' : 'disabled'}>${ico('ti-check')} Registrar ${n.length} boleta(s) · ${m2(n.reduce((t, r) => t + operado(r), 0))}</button>`;
      }
      const xs = visibles();
      return `<div class="bbp-lc"><b>${xs.length} boleta${xs.length === 1 ? '' : 's'}</b><em>${m2(xs.filter((x) => x.estado !== 'ANULADA').reduce((t, x) => t + Number(x.valor), 0))}</em></div>
        <ul class="bbp-ul">${xs.map((x) => `<li class="${x.id === sel ? 'act' : ''}"><button type="button" data-b="${x.id}"><b>Lote ${esc(x.lote)}</b><em>${m2(x.valor)}</em><small>${fmt.fechaDia(x.fecha)} · ${esc(x.convenio || '')}</small>${chipSit(x.situacion)}</button></li>`).join('') || '<li class="vacio">No hay boletas con esos filtros.</li>'}</ul>`;
    }
    const cuentaTxt = (id) => { const c = contables.find((x) => x.id === id); return c ? `${c.nombre} — ${c.codigo}` : ''; };
    function vistaConta() {
      const r = enRev() ? null : det, por = lista.filter((x) => /^POR/.test(x.situacion)), M = [['REGISTRAR', 'Al registrar la boleta', 'Se crea la nota de débito y su partida en cuanto la boleta queda completa.'], ['CUADRAR', 'Al cuadrar con el estado de cuenta', 'Espera a que el débito aparezca en el estado de cuenta del banco.'], ['MANUAL', 'Solo cuando lo pida', 'Se contabiliza con el botón de esta pestaña.']];
      const campo = (k, t, a) => `<label class="campo"><span>${t}</span><input list="bbp-ctas" data-rg="${k}" value="${esc(cuentaTxt(reglas?.[k]))}" placeholder="${esc(a)}" ${ctx.admin ? '' : 'disabled'} autocomplete="off"></label>`;
      return `<div class="bbp-cuerpo"><aside class="bbp-izq"><form class="bbp-rg"><h4>${ico('ti-settings-automation')} Reglas de la empresa</h4>
          ${M.map(([k, t, a]) => `<label class="bbp-rd"><input type="radio" name="momento" value="${k}" ${reglas?.momento === k ? 'checked' : ''} ${ctx.admin ? '' : 'disabled'}><span><b>${t}</b><small>${a}</small></span></label>`).join('')}
          ${campo('cuenta_bienes_id', 'Cuentas por pagar de bienes', 'Cuenta contable')}${campo('cuenta_servicios_id', 'Cuentas por pagar de servicios', 'Cuenta contable')}${campo('cuenta_sin_factura_id', 'Valores sin factura registrada', 'La que se usa con cada proveedor')}
          <small class="tk-tenue">Si la compra tiene su propia cuenta por pagar, se usa esa. El haber es la cuenta contable del banco.</small>
          ${ctx.admin ? `<button type="button" class="boton secundario-sm" data-a="reglas">${ico('ti-device-floppy')} Guardar reglas</button>` : ''}</form></aside>
        <section class="bbp-der"><div class="bbp-lc"><b>Boletas y su partida</b>${ctx.admin && por.length ? `<button type="button" class="boton primario-sm" data-a="conta-todas" ${ocupado ? 'disabled' : ''}>${ico('ti-checks')} Contabilizar ${por.length} pendiente(s)</button>` : ''}</div>
          <div class="bbp-tw bbp-tl"><table class="bbp-t bbp-sel"><thead><tr><th>Lote</th><th>Fecha</th><th>Cuenta</th><th class="num">Valor</th><th>Nota de débito</th><th>Partida</th><th>Estado de cuenta</th><th>Situación</th></tr></thead><tbody>
          ${visibles().map((x) => `<tr class="${x.id === sel ? 'act' : ''}" data-b="${x.id}" tabindex="0"><td data-c="Lote" class="notranslate"><b>${esc(x.lote)}</b></td><td data-c="Fecha">${fmt.fechaDia(x.fecha)}</td><td data-c="Cuenta">${esc(ctx.nombreCuentaBancaria(cb(x.cuenta_bancaria_id)))}</td><td class="num" data-c="Valor">${m2(x.valor)}</td><td data-c="Nota">${x.nota_folio || '—'}</td><td data-c="Partida">${x.partida_id ? `${x.partida_mes}-${x.partida_numero}` : '—'}</td><td data-c="Estado de cuenta">${x.ec_fecha ? fmt.fechaDia(x.ec_fecha) : '—'}</td><td data-c="Situación">${chipSit(x.situacion)}</td></tr>`).join('') || '<tr><td colspan="8" class="vacio">No hay boletas con esos filtros.</td></tr>'}</tbody></table></div>
          ${r && r.estado !== 'ANULADA' ? `<div class="bbp-fc"><h4>${ico('ti-book-2')} ${r.partida_id ? `Partida ${r.partida_mes}-${r.partida_numero}` : 'Asiento propuesto'} · lote <span class="notranslate">${esc(r.lote)}</span></h4><span class="bec-esp"></span>${ctx.admin ? (r.nota_folio ? `<button type="button" class="boton secundario-sm rp-peligro" data-a="reversar" ${r.conciliado ? 'disabled title="La nota ya está conciliada"' : ''}>${ico('ti-arrow-back-up')} Reversar</button>` : `<button type="button" class="boton primario-sm" data-a="contabilizar">${ico('ti-book-2')} Contabilizar</button>`) : ''}</div>${tablaAsiento(asiento, simDe(r.cuenta_bancaria_id))}${r.nota_folio ? lazos(r) : ''}` : ''}</section></div>`;
    }
    function pintar() {
      const y = cont.querySelector('.bbp-lin')?.scrollTop || 0, r = r0();
      const por = lista.filter((x) => /^POR/.test(x.situacion)).length;
      ctx.pDet.innerHTML = `<div class="bbp-form">${pestanas([{ id: 'boletas', icono: 'ti-receipt-2', texto: 'Boletas', n: enRev() ? rev.length : lista.length }, { id: 'conta', icono: 'ti-settings-automation', texto: 'Contabilización automática', n: por || '' }], f.tab)}
        ${f.tab === 'conta' ? vistaConta() : `${zona()}<div class="bbp-cuerpo"><aside class="bbp-izq">${listaHtml()}</aside><section class="bbp-der">${r ? ficha(r, enRev() || editando) : ctx.vacio('Arrastra las boletas de pago del banco para registrarlas.', 'ti-receipt-2')}
          ${enRev() && r ? `<details class="bbp-det" ${verAs ? 'open' : ''}><summary>${ico('ti-book-2')} Asiento que se generará</summary>${tablaAsiento(asiento, simDe(r.cuenta_bancaria_id))}</details>` : ''}</section></div>`}
        <datalist id="bbp-prov">${enRev() || editando ? provs.map((p) => `<option value="${esc(etqP(p))}"></option>`).join('') : ''}</datalist><datalist id="bbp-ctas">${f.tab === 'conta' ? contables.map((c) => `<option value="${esc(`${c.nombre} — ${c.codigo}`)}"></option>`).join('') : ''}</datalist></div>`;
      const l = cont.querySelector('.bbp-lin'); if (l) l.scrollTop = y;
    }
    // Vuelve a dibujar sin perder el campo en el que se estaba escribiendo.
    async function repintar() {
      const e = document.activeElement, q = e?.closest?.('.bbp-form') && ['data-m', 'data-k'].map((a) => e.getAttribute(a) && `${e.closest('[data-l]') ? `[data-l="${e.closest('[data-l]').dataset.l}"] ` : ''}${e.closest('[data-f]') ? `[data-f="${e.closest('[data-f]').dataset.f}"] ` : ''}[${a}="${e.getAttribute(a)}"]`).find(Boolean);
      await verAsiento(); pintar(); if (q) cont.querySelector(q)?.focus();
    }

    // ---------- Eventos ----------
    const motivo = (t) => { const m = window.prompt(t); if (m == null) return null; if (!m.trim()) { aviso('Escribe el motivo.'); return null; } return m.trim(); };
    const A = {
      ver() { const r = r0(); if (r.ruta) return verGuardada(sb, r); const u = URL.createObjectURL(r.archivo); window.CRE.verDocumentos({ storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: u } }) }) } }, [{ id: 1, ruta: u, nombre: r.archivo.name, tipo: r.archivo.type || 'application/pdf', grupo: `Lote ${r.lote || ''}` }], 1); },
      async descartar() { if (!window.confirm('¿Descartar las boletas en revisión? No se ha registrado ninguna.')) return; rev = []; pend = null; await elegir(visibles()[0]?.id ?? null); },
      registrar, editar() { editando = true; pend = null; det.lineas.forEach((l) => l.facturas.forEach((x) => { if (x.c) x.max = enCuenta(x.c, det.cuenta_bancaria_id); })); pintar(); }, cancelar() { elegir(sel); },
      async guardar() { ocupado = true; const { data, error } = await sb.rpc('banco_boleta_guardar', { p: carga(det) }); ocupado = false; if (error) return aviso(errorDe(error)); aviso(data.contable ? `Boleta guardada y contabilizada: nota de débito ${data.contable.folio}, partida ${data.contable.partida}.` : `Boleta guardada.${data.aviso ? ` Por contabilizar: ${data.aviso}` : ''}`); await cargar(sel); },
      async anular() { const m = motivo(`Motivo para anular la boleta del lote ${det.lote}:`); if (!m) return; const { error } = await sb.rpc('banco_boleta_anular', { p_boleta: sel, p_motivo: m }); if (error) return aviso(errorDe(error)); aviso('Boleta anulada.'); await cargar(sel); },
      async contabilizar() { if (await contabilizar(sb, sel)) await cargar(sel); },
      async reversar() { const m = motivo(`Motivo para reversar la contabilización del lote ${det.lote} (se anulan su nota de débito y su partida, y las facturas recuperan su saldo):`); if (!m) return; const { data, error } = await sb.rpc('banco_boleta_reversar', { p_boleta: sel, p_motivo: m }); if (error) return aviso(errorDe(error)); aviso(data.anulada ? `Se anuló la nota de débito ${data.folio} con su partida.` : `La boleta se separó de la nota de débito ${data.folio}.`); await cargar(sel); },
      async 'conta-todas'() {
        const xs = lista.filter((x) => /^POR/.test(x.situacion)); if (!window.confirm(`¿Contabilizar ${xs.length} boleta(s) por ${m2(xs.reduce((t, x) => t + Number(x.valor), 0))}? Las que tengan datos incompletos quedan pendientes.`)) return;
        ocupado = true; pintar(); let ok = 0; const mal = []; for (const x of xs) { const { error } = await sb.rpc('banco_boleta_contabilizar', { p_boleta: x.id, p_forzar: false }); if (error) mal.push(`Lote ${x.lote}: ${errorDe(error)}`); else ok += 1; }
        ocupado = false; aviso(`Se contabilizaron ${ok} boleta(s).${mal.length ? ` Pendientes · ${mal.join(' · ')}` : ''}`); await cargar(sel);
      },
      async reglas() {
        const v = {}; for (const i of cont.querySelectorAll('[data-rg]')) { const t = i.value.trim(), c = t ? contables.find((x) => `${x.nombre} — ${x.codigo}` === t || x.codigo === t) : null; if (t && !c) { i.focus(); return aviso(`«${t}» no es una cuenta de movimiento de la empresa.`); } v[i.dataset.rg] = c?.id || null; }
        const momento = cont.querySelector('[name="momento"]:checked')?.value || 'REGISTRAR';
        const { error } = await sb.rpc('banco_boleta_reglas_guardar', { p_loc: ctx.sel.loc, p_momento: momento, p_bienes: v.cuenta_bienes_id, p_servicios: v.cuenta_servicios_id, p_sin_factura: v.cuenta_sin_factura_id }); if (error) return aviso(errorDe(error));
        reglas = { ...reglas, ...v, momento }; aviso('Reglas de contabilización guardadas.'); await elegir(sel);
      },
      'lin-mas'() { r0().lineas.push({ cuenta: '', nombre: '', descripcion: '', estatus: '', monto: 0, operada: true, facturas: [], numeros: [] }); pintar(); },
      'lin-quitar'(l, i) { r0().lineas.splice(i, 1); repintar(); },
      'fac-mas'(l) { l.facturas.push({ numero: '', compra_id: null, c: null, abono: Math.max(0, q2(l.monto - sumaFac(l))) }); repintar(); },
      'fac-quitar'(l, i, j) { l.facturas.splice(j, 1); repintar(); },
      async 'fac-pend'(l, i) {
        if (pend?.i === i) { pend = null; return pintar(); } pend = { i, xs: null }; const yo = pend; pintar(); const p = provDe(l.prov);
        const { data } = await sb.from('compras_saldo').select(COLS_SALDO).eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVA').gt('pendiente', 0).or(`proveedor_id.eq.${p.id},and(proveedor_id.is.null,proveedor_codigo.eq.${p.codigo})`).order('fecha_documento', { ascending: false }).limit(300);
        if (pend !== yo) return; pend.xs = data || []; pintar();
      }
    };
    cont.addEventListener('click', (e) => {
      const p = e.target.closest('[data-pestana]'); if (p) { if (p.dataset.pestana === 'conta' && (enRev() || editando)) return aviso(enRev() ? 'Registra o descarta las boletas en revisión.' : 'Guarda o cancela la modificación.'); f.tab = p.dataset.pestana; return pintar(); }
      if (ocupado) return;
      const a = e.target.closest('[data-a]'); if (a && !a.disabled) { const i = Number(a.closest('[data-l]')?.dataset.l), j = Number(a.closest('[data-f]')?.dataset.f); return A[a.dataset.a]?.(r0()?.lineas?.[i], i, j); }
      const ri = e.target.closest('[data-ri]'); if (ri) { act = Number(ri.dataset.ri); pend = null; asiento = null; return repintar(); }
      const rq = e.target.closest('[data-rq]'); if (rq) { rev.splice(Number(rq.dataset.rq), 1); act = Math.min(act, Math.max(0, rev.length - 1)); pend = null; return enRev() ? repintar() : elegir(visibles()[0]?.id ?? null); }
      const b = e.target.closest('[data-b]'); if (b) { if (editando) return aviso('Guarda o cancela la modificación.'); return elegir(Number(b.dataset.b)); }
    });
    cont.addEventListener('toggle', (e) => { if (e.target.matches('.bbp-det')) verAs = e.target.open; }, true);
    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-b]')) elegir(Number(e.target.dataset.b)); });
    cont.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.closest('.bk-filtros')) {
        if (t.name === 'loc' && enRev() && !window.confirm('Hay boletas en revisión. ¿Cambiar de empresa y descartarlas?')) return filtros();
        const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return empresa();
        f[t.name] = ['anio', 'mes'].includes(t.name) ? Number(t.value) : t.value; if (t.name === 'anio') return cargar(); return pintar();
      }
      if (t.matches('[data-archivos]')) { const xs = [...t.files]; t.value = ''; if (xs.length) leer(xs); return; }
      if (t.dataset.rs != null) { rev[Number(t.dataset.rs)].sel = t.checked; return pintar(); }
      const r = r0(); if (!r || !(enRev() || editando)) return;
      if (t.dataset.m) { const k = t.dataset.m; r[k] = k === 'monto_total' ? q2(t.value) : k === 'cuenta_bancaria_id' ? Number(t.value) || null : t.value.trim(); if (k === 'cuenta_bancaria_id' || k === 'lote') await duplicada(r); if (k === 'cuenta_bancaria_id') { r.avisos = []; r.lineas.forEach((l) => l.facturas.forEach((x) => { if (x.c) x.max = enCuenta(x.c, r.cuenta_bancaria_id); })); } return repintar(); }
      const l = r.lineas[Number(t.closest('[data-l]')?.dataset.l)]; if (!l) return;
      if (t.dataset.pend) { const c = pend.xs.find((x) => x.id === Number(t.dataset.pend)); if (t.checked) { const max = enCuenta(c, r.cuenta_bancaria_id); l.facturas = l.facturas.filter((x) => x.numero || x.compra_id); l.facturas.push({ numero: c.documento, compra_id: c.id, c, max, abono: Math.max(0, Math.min(max ?? 0, q2(l.monto - l.facturas.filter((x) => x.compra_id).reduce((s, x) => s + x.abono, 0)))) }); const sin = l.facturas.find((x) => !x.compra_id); if (sin) { sin.abono = Math.max(0, q2(l.monto - l.facturas.filter((x) => x.compra_id).reduce((s, x) => s + x.abono, 0))); if (!sin.abono) l.facturas = l.facturas.filter((x) => x !== sin); } } else l.facturas = l.facturas.filter((x) => x.compra_id !== c.id); return repintar(); }
      const k = t.dataset.k, fa = l.facturas[Number(t.closest('[data-f]')?.dataset.f)];
      if (k === 'prov') { const v = t.value.trim(), p = provs.find((x) => etqP(x) === v) || provs.find((x) => String(x.codigo) === v) || (v && provs.find((x) => norm(x.nombre_comercial) === norm(v))); l.prov = p?.id || null; l.provTxt = p ? etqP(p) : v; l.via = ''; if (pend) pend = null; }
      else if (k === 'numero' && fa) { fa.numero = t.value.trim(); const cs = fa.numero ? await buscarFacturas([fa.numero]) : [], c = cs.find((x) => provDeCompra(x)?.id === l.prov) || cs[0] || null; fa.c = c; fa.compra_id = c?.id || null; if (c) { fa.max = enCuenta(c, r.cuenta_bancaria_id); fa.abono = Math.max(0, Math.min(fa.max ?? 0, q2(l.monto - l.facturas.filter((x) => x !== fa).reduce((s, x) => s + (Number(x.abono) || 0), 0)))); if (!l.prov) { const p = provDeCompra(c); if (p) { l.prov = p.id; l.provTxt = etqP(p); l.via = 'Por sus facturas'; } } } }
      else if (k === 'abono' && fa) { fa.abono = Math.max(0, q2(t.value)); if (fa.max != null && fa.abono > fa.max) { fa.abono = fa.max; aviso(`El saldo de la factura es ${m2(fa.max)}.`); } }
      else if (k === 'monto') l.monto = q2(t.value); else if (k) l[k] = t.value.trim(); else return;
      return repintar();
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar') { f.buscar = e.target.value; pintar(); } });
    // Arrastrar y soltar en cualquier parte de la pestaña Boletas.
    const zonaDe = (e) => (f.tab === 'boletas' && ctx.admin && [...(e.dataTransfer?.types || [])].includes('Files') ? cont.querySelector('.cg-drop') : null);
    cont.addEventListener('dragover', (e) => { const z = zonaDe(e); if (z) { e.preventDefault(); z.classList.add('sobre'); } });
    cont.addEventListener('dragleave', (e) => { if (!cont.contains(e.relatedTarget)) cont.querySelector('.cg-drop')?.classList.remove('sobre'); });
    cont.addEventListener('drop', (e) => { const z = zonaDe(e); if (!z) return; e.preventDefault(); z.classList.remove('sobre'); if (e.dataTransfer.files.length) leer(e.dataTransfer.files); });
    return iniciar();
  };
})();
