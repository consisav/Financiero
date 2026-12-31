// Boletas de pago · completar una boleta «Pendiente de aplicar» en la misma pantalla (script 768):
//   se elige el proveedor (o se crea) y su cuenta bancaria, se proponen las facturas que paga y, al grabar, en un solo paso queda
//   registrada la cuenta del proveedor, la boleta con sus datos, la nota de débito con su póliza y la rebaja de la cuenta por pagar.
//   Las paletas «Aplicación a cuentas por pagar» y «Asiento contable» muestran cómo quedará antes de grabar.
//   h: lo que comparte la pantalla de boletas (catálogos, saldos en la moneda de la cuenta y su forma de guardar).
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS;
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n), ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const norma = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^0+/, '');
  const CONCEPTO = 'COMPRAS Y SERVICIOS';

  window.BOLETA_COMPLETAR = function (h) {
    const { sb, ctx } = h; let c = null;
    const linea = () => c.r.lineas[c.i], soloCta = (l) => h.conCuenta(c.r) || (l.tipo && l.tipo !== 'PAGO');
    const debe = (l) => l.operada && /prov|suma/.test(h.falla(l) || '');
    const est = (i = c.i) => { if (!c.st.has(i)) c.st.set(i, { prov: undefined, cta: {}, xs: null, sug: '', num: '' }); return c.st.get(i); };
    const con = (l) => l.facturas.filter((x) => x.compra_id), pagado = (l) => q2(con(l).reduce((t, x) => t + q2(x.abono), 0)), resto = (l) => q2(q2(l.monto) - pagado(l));
    const sim = () => c.r.cta?.simbolo || 'Q';

    // Lo que no es de una factura registrada va a la cuenta por pagar del proveedor o a la cuenta contable que se elija.
    function completarResto(l, st) { const v = resto(l); l.facturas = [...con(l), ...(v > 0 && !l.cuenta_id && (l.prov || st.nuevo) ? [{ numero: st.num || '', compra_id: null, c: null, abono: v }] : [])]; }
    const factura = (k, l) => { const x = h.tope({ numero: k.documento, compra_id: k.id, c: k, abono: 0 }, c.r), libre = resto(l); x.abono = Math.max(0, Math.min(x.max ?? 0, libre)); if (x.fx && libre > x.abono && libre <= q2(x.max * 1.02)) x.abono = libre; return x; };
    // Qué facturas pudo pagar: la del mismo valor, las que juntas suman el pago o las más antiguas.
    function proponer(l, st) {
      const xs = (st.xs || []).map((k) => ({ k, x: h.tope({ c: k }, c.r) })).filter((y) => y.x.max > 0), m = q2(l.monto), cerca = (y) => Math.abs(y.x.max - m);
      const una = xs.filter((y) => cerca(y) <= (y.x.fx ? y.x.max * 0.02 : 0.004)).sort((a, b) => cerca(a) - cerca(b))[0]; let ks = [];
      if (una) { ks = [una.k]; st.sug = cerca(una) < 0.005 ? 'Es del mismo valor que el pago.' : 'Casi del mismo valor: la diferencia es del tipo de cambio.'; }
      else if (xs.length) {
        const ys = xs.filter((y) => !y.x.fx && y.x.max < m).slice(0, 22), meta = Math.round(m * 100); let n = 0, hallo = null;
        const busca = (i, s, u) => { if (hallo || (n += 1) > 60000) return; if (s === meta) { hallo = u; return; } if (i >= ys.length || s > meta) return; busca(i + 1, s + Math.round(ys[i].x.max * 100), [...u, ys[i].k]); busca(i + 1, s, u); };
        busca(0, 0, []);
        if (hallo) { ks = hallo; st.sug = 'Juntas suman exactamente el pago.'; }
        else { let s = 0; for (const y of xs) { if (s >= m) break; ks.push(y.k); s = q2(s + y.x.max); } st.sug = 'Son las más antiguas: revisa que sean las que se pagaron.'; }
      } else st.sug = '';
      l.facturas = []; ks.forEach((k) => l.facturas.push(factura(k, l))); l.facturas = l.facturas.filter((x) => x.abono > 0); completarResto(l, st);
      const pri = new Set(con(l).map((x) => x.compra_id)); st.xs = [...(st.xs || [])].sort((a, b) => pri.has(b.id) - pri.has(a.id));
    }
    // Al elegir el proveedor se traen su cuenta bancaria y sus facturas por pagar.
    // Banco que dice el documento; si no está en el catálogo (los del exterior), se ofrece agregarlo.
    const plano = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), bancoDoc = (l) => (c.r.lineas.filter((x) => (x.tipo || 'PAGO') === 'PAGO').length === 1 ? l.banco || c.r.datos?.banco_destino : l.banco) || '';
    const bancoDe = (l) => { const t = bancoDoc(l); return t ? ctx.bancosLoc().find((b) => plano(b.nombre) === plano(t))?.id || 'N' : ''; };
    async function traer(i, l, st) {
      const p = h.provs().find((x) => x.id === l.prov), k = c; st.prov = l.prov; st.xs = null; st.sug = '';
      const leida = l.cuenta_real || window.BOLETA_LOTE.cuentaReal(l), deBanco = leida && norma(leida).length >= 4 ? leida : '', otra = deBanco && p.cuenta_bancaria && norma(deBanco) !== norma(p.cuenta_bancaria);
      st.cta = { cuenta: otra || !p.cuenta_bancaria ? deBanco : p.cuenta_bancaria, banco_id: otra || !p.banco_id ? (deBanco ? bancoDe(l) : '') : p.banco_id, tipo_cuenta: otra ? '' : p.tipo_cuenta || '', titular: (!otra && p.titular_cuenta) || p.nombre_comercial || '', moneda_id: (!otra && p.moneda_id) || h.cuenta(c.r.cuenta_bancaria_id)?.moneda_id || '', principal: false };
      if (!l.prov) return;
      const { data } = await sb.from('compras_saldo').select(h.COLS).eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVA').gt('pendiente', 0).or(`proveedor_id.eq.${p.id},and(proveedor_id.is.null,proveedor_codigo.eq.${p.codigo})`).order('fecha_documento').order('id').limit(300);
      if (c !== k || st.prov !== l.prov) return; st.xs = data || [];
      if (!con(l).length) proponer(l, st); else completarResto(l, st);
      if (!st.xs.length && !l.cuenta_id) { const { data: s } = await sb.rpc('banco_boleta_sugerir', { p_loc: ctx.sel.loc, p_cuenta_bancaria: c.r.cuenta_bancaria_id, p_prov: l.prov, p_monto: l.monto, p_tipo: 'PAGO' }); if (c === k && s && h.cuentaTxt(s.cuenta_id)) { Object.assign(l, { cuenta_id: s.cuenta_id, ctaTxt: h.cuentaTxt(s.cuenta_id), viaCta: s.via }); completarResto(l, st); } }
      await h.revisar(c.r); if (c === k) await h.repintar();
    }

    async function abrir(r) {
      c = null; const ls = r.lineas.map((l, i) => i).filter((i) => debe0(r, r.lineas[i])); if (!ls.length) return;
      c = { r, ls, i: ls[0], st: new Map(), tocado: false }; const k = c;
      if (!(Number(r.tipo_cambio) > 0)) await h.ponerCambio(r); h.topes(r);
      await Promise.all([h.revisar(r), ...ls.map(async (i) => { const l = r.lineas[i]; if (!l.prov && !h.conCuenta(r) && (l.tipo || 'PAGO') === 'PAGO') { const x = await h.pistas(r, l); l.pistas = x && ((x.compras || []).length || (x.antes || []).length) ? { compras: x.compras, antes: x.antes } : null; } })]);
      if (c === k) h.pintar();
    }
    const debe0 = (r, l) => l.operada && /prov|suma/.test(h.falla(l) || '');

    // Lo primero que falta para grabar; vacío si ya se puede.
    const E = h.emp;
    function falta() {
      if (c.r.notas?.length && !c.r.nota_enlazar_id && !c.r.nota_nueva) return 'Confirma si es la nota que ya está en bancos.';
      if (h.simple(c.r)) return 'Falta el tipo de cambio de la boleta.';
      for (const i of c.ls) {
        const l = c.r.lineas[i], st = est(i), n = c.ls.length > 1 ? ` del pago ${i + 1}` : '';
        if (l.esEmp) { const f = E.falta(l, c.r); if (f) return f; continue; }
        if (soloCta(l)) { if (!l.cuenta_id) return `Elige la cuenta contable${n}.`; continue; }
        if (st.nuevo) { if (!st.nuevo.nombre) return `Escribe el nombre del proveedor nuevo${n}.`; } else if (!l.prov) { if (l.cuenta_id) continue; return `Elige el proveedor${n}.`; } else if (st.xs === null) return 'Buscando sus facturas…';
        if (st.cta.cuenta && norma(st.cta.cuenta).length < 4) return 'Revisa el número de la cuenta bancaria.'; if (st.cta.cuenta && !st.cta.banco_id) return 'Elige el banco de la cuenta del proveedor.';
        if (h.falla(l) === 'suma') return 'Las facturas no suman lo pagado.';
      }
      return '';
    }

    // ---------- Vista ----------
    const ent = (k, t, v, o = {}) => `<label class="bpc-c ${o.cls || ''}">${o.solo ? '' : `<span>${t}</span>`}<input data-q="${k}" ${o.solo ? `aria-label="${t}"` : ''} value="${esc(v ?? '')}" ${o.list ? `list="${o.list}"` : ''} placeholder="${esc(o.ph || '')}" class="${o.mal ? 'mal' : ''}" autocomplete="off"></label>`;
    const lis = (k, t, ops, v, o = {}) => `<label class="bpc-c ${o.cls || ''}"><span>${t}</span><select data-q="${k}" class="${o.mal ? 'mal' : ''}"><option value="">${esc(o.ph || 'Elige')}</option>${ops.map(([a, b]) => `<option value="${a}" ${String(a) === String(v ?? '') ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
    function cuentaBanco(l, st) {
      const a = st.cta, p = h.provs().find((x) => x.id === l.prov), vieja = p?.cuenta_bancaria, otra = vieja && a.cuenta && norma(vieja) !== norma(a.cuenta);
      return `<h5>${ico('ti-building-bank')} Cuenta bancaria del proveedor</h5><div class="bpc-g">${lis('banco_id', 'Banco', ctx.bancosLoc().filter((b) => b.activo !== false || b.id === Number(a.banco_id)).sort((x, y) => x.nombre.localeCompare(y.nombre)).map((b) => [b.id, b.nombre]).concat(bancoDe(l) === 'N' ? [['N', `${bancoDoc(l)} (nuevo)`]] : []), a.banco_id, { mal: a.cuenta && !a.banco_id })}${ent('cuenta', 'No. de cuenta', a.cuenta, { ph: 'Número de cuenta' })}
        ${lis('tipo_cuenta', 'Tipo', [['MONETARIA', 'Monetaria'], ['AHORRO', 'Ahorro']], a.tipo_cuenta)}${lis('moneda_id', 'Moneda', ctx.monedas.filter((m) => m.activa !== false).map((m) => [m.id, m.nombre]), a.moneda_id)}${ent('titular', 'Titular', a.titular, { cls: 'bpc-2', ph: 'A nombre de quién está' })}</div>
        ${otra ? `<label class="bpc-ck"><input type="checkbox" data-q="principal" ${a.principal ? 'checked' : ''}> <span>Reemplazar su cuenta actual <b class="notranslate">${esc(vieja)}</b>. Sin marcar, esta queda como cuenta adicional.</span></label>` : ''}`;
    }
    function facturasHtml(l, st) {
      const v = resto(l), hay = st.xs?.length, sf = pagado(l);
      if (st.xs === null && !st.nuevo) return `<p class="vacio">${ico('ti-loader-2')} Buscando sus facturas…</p>`;
      return `${hay ? `<div class="bbp-tw bbp-llena bpc-tw" data-pag="comp"><table class="bbp-t bpc-t"><thead><tr><th></th><th>Factura</th><th>Fecha</th><th class="num">Saldo ${esc(sim())}</th><th class="num">Este pago</th></tr></thead><tbody>${st.xs.map((k) => { const x = l.facturas.find((f) => f.compra_id === k.id), max = x?.max ?? h.enCuenta(k, c.r); return `<tr data-id="${k.id}" class="${x ? 'si' : ''}"><td><input type="checkbox" data-qf="${k.id}" ${x ? 'checked' : ''} ${max == null || (!x && v <= 0) ? 'disabled' : ''} aria-label="Pagar esta factura"></td><td><span class="notranslate">${esc([k.serie, k.documento].filter(Boolean).join('-'))}</span>${x?.rep ? `<small class="bpc-mal">Ya está en la boleta ${x.rep.boleta}</small>` : ''}</td><td>${fmt.fechaDia(k.fecha_documento)}</td><td class="num">${max == null ? 'Otra moneda' : m2(max)}</td><td class="num">${x ? `<input type="number" step="0.01" min="0" class="num" data-qa="${k.id}" value="${q2(x.abono).toFixed(2)}" aria-label="Valor que paga">` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : `<p class="bpc-n">${ico('ti-info-circle')} ${st.nuevo ? 'Proveedor nuevo: todavía no tiene facturas por pagar.' : 'No tiene facturas por pagar registradas en compras.'}</p>`}
        ${v > 0 ? `<div class="bpc-r"><p><b>${esc(sim())} ${m2(v)}</b> <span>${sf ? 'sin factura registrada' : 'del pago, sin factura registrada'}</span></p>${ent('num', 'No. de factura', st.num, { ph: 'Si aún no está en compras' })}${ent('cta', 'Cuenta contable', l.ctaTxt, { list: 'bbp-ctas', ph: 'Vacía: cuenta por pagar', mal: l.ctaTxt && !l.cuenta_id })}</div>` : ''}`;
    }
    function html() {
      const r = c.r, l = linea(), st = est(), sc = soloCta(l), ya = !sc && !l.esEmp && (l.prov || st.nuevo), f = falta(), p = h.provs().find((x) => x.id === l.prov);
      if (l.prov && st.prov !== l.prov) { st.nuevo = null; setTimeout(() => c?.r === r && st.prov !== l.prov && traer(c.i, l, st), 0); }
      const quien = sc ? '' : `<div class="rp-pestanas bpc-ls bpc-q" role="tablist" aria-label="A quién se le pagó">${[['P', 'ti-building-store', 'Proveedor'], ['E', 'ti-user', 'Empleado']].map(([k, i, t]) => `<button type="button" role="tab" data-a="comp-tipo" data-n="${k}" class="${(k === 'E') === !!l.esEmp ? 'activa' : ''}" aria-selected="${(k === 'E') === !!l.esEmp}">${ico(i)} ${t}</button>`).join('')}</div>`;
      const izq = l.esEmp ? `<h5>${ico('ti-user')} Empleado</h5>${ent('emp', 'Nombre o código del empleado', l.empTxt, { solo: 1, list: 'bbp-emps', ph: 'Escribe el nombre o el código', mal: !l.empleado_id })}${l.via ? `<small>${esc(l.via)}</small>` : ''}
          <label class="bpc-c"><span>Nómina que se le pagó</span><select data-q="pla" class="${l.planilla_id ? '' : 'mal'}" ${l.empleado_id ? '' : 'disabled'}>${E.opciones(l)}</select></label>${l.planilla_id && !E.pla(l)?.cuenta_id ? ent('cta', 'Cuenta de sueldos por pagar', l.ctaTxt, { list: 'bbp-ctas', ph: 'Nombre o código', mal: !l.cuenta_id }) : ''}` : sc ? `<h5>${ico('ti-book-2')} Cuenta contable</h5>${ent('cta', 'De dónde viene o a dónde va el dinero', l.ctaTxt, { list: 'bbp-ctas', ph: 'Nombre o código', mal: !l.cuenta_id })}${l.viaCta ? `<small>${esc(l.viaCta)}</small>` : ''}`
        : `<h5>${ico('ti-user-dollar')} Proveedor<button type="button" class="rp-enlace" data-a="comp-nuevo">${st.nuevo ? `${ico('ti-list-search')} Elegir de la lista` : `${ico('ti-user-plus')} Proveedor nuevo`}</button></h5>
          ${st.nuevo ? `<div class="bpc-g">${ent('n:nombre', 'Nombre', st.nuevo.nombre, { cls: 'bpc-2', ph: 'Nombre comercial', mal: !st.nuevo.nombre })}${ent('n:nit', 'NIT', st.nuevo.nit, { ph: 'Sin guiones o con ellos' })}${ent('n:concepto', 'Concepto de gastos', st.nuevo.concepto)}</div>` : `${ent('prov', 'Nombre o código del proveedor', l.provTxt, { solo: 1, list: 'bbp-prov', ph: 'Escribe el nombre o el código', mal: !l.prov && !l.cuenta_id })}${p ? `<small class="bpc-pd">${p.nit ? `NIT <span class="notranslate">${esc(p.nit)}</span> · ` : ''}${st.xs ? `${st.xs.length} ${st.xs.length === 1 ? 'factura por pagar' : 'facturas por pagar'}` : 'Buscando…'}</small>` : h.pistasHtml(l)}`}
          ${ya ? cuentaBanco(l, st) : ''}`;
      const der = l.esEmp ? ((y) => `<h5>${ico('ti-report-money')} Lo que se le debe</h5>${y ? `<dl class="bpc-dl"><div><dt>Líquido de la nómina</dt><dd>Q ${m2(y.liquido)}</dd></div><div><dt>Pagado antes</dt><dd>Q ${m2(y.liquido - y.saldo)}</dd></div><div><dt>Por pagar</dt><dd>Q ${m2(y.saldo)}</dd></div></dl><p>${E.saldoTxt(l, r)}</p>${l.ctaTxt ? `<small>${ico('ti-book-2')} ${esc(l.ctaTxt)}</small>` : ''}` : '<p class="bpc-n">Elige el empleado para ver sus nóminas por pagar.</p>'}`)(E.pla(l)) : sc ? '' : ya ? `<h5>${ico('ti-file-invoice')} Facturas que paga<span class="bbp-pgr" data-pager="comp"></span></h5>${st.sug ? `<small class="bpc-sug">${ico('ti-bulb')} ${esc(st.sug)}</small>` : ''}${facturasHtml(l, st)}`
        : `<h5>${ico('ti-book-2')} ¿No es un proveedor?</h5>${ent('cta', 'Cuenta contable', l.ctaTxt, { list: 'bbp-ctas', ph: 'Impuesto, anticipo o gasto', mal: l.ctaTxt && !l.cuenta_id })}<small>Se carga todo el pago a esa cuenta, sin tocar las cuentas por pagar.</small>`;
      const reb = q2(c.ls.reduce((t, i) => t + pagado(r.lineas[i]), 0)), nf = c.ls.reduce((t, i) => t + con(r.lineas[i]).length, 0);
      return `<div class="bpc" data-l="${c.i}">${c.ls.length > 1 ? `<div class="rp-pestanas bpc-ls" role="tablist" aria-label="Pagos por completar">${c.ls.map((i) => `<button type="button" role="tab" data-a="comp-lin" data-n="${i}" class="${i === c.i ? 'activa' : ''}" aria-selected="${i === c.i}">Pago ${i + 1} · ${m2(r.lineas[i].monto)}</button>`).join('')}</div>` : ''}
        ${quien}<div class="bpc-dos ${sc ? 'uno' : ''}"><section>${izq}</section>${der ? `<section>${der}</section>` : ''}</div>
        <footer class="bpc-pie"><p>${f ? `${ico('ti-alert-circle')} <span>${esc(f)}</span>` : `${ico('ti-circle-check')} <span>${nf ? `Rebaja ${esc(sim())} ${m2(reb)} de ${nf} ${nf === 1 ? 'factura' : 'facturas'} y crea` : l.esEmp ? 'Rebaja lo que se le debe de la nómina y crea' : 'Crea'} la nota del banco con su póliza.</span>`}</p><button type="button" class="boton primario-sm" data-a="comp-grabar" ${f || c.graba ? 'disabled' : ''}>${ico(c.graba ? 'ti-loader-2' : 'ti-checks')} Grabar y aplicar todo</button></footer></div>`;
    }

    // ---------- Cambios ----------
    async function cambio(t) {
      const l = linea(), st = est(), k = t.dataset.q, v = t.type === 'checkbox' ? t.checked : t.value.trim(); c.tocado = true;
      if (k === 'emp' || k === 'pla') { await E.cambio(l, k, v, c.r); await h.revisar(c.r); return h.repintar(); }
      if (t.dataset.qf) { const id = Number(t.dataset.qf), fa = st.xs.find((x) => x.id === id); l.facturas = con(l).filter((x) => x.compra_id !== id); if (t.checked) { const x = factura(fa, l); if (x.abono > 0) l.facturas.push(x); } st.sug = ''; completarResto(l, st); await h.revisar(c.r); }
      else if (t.dataset.qa) { const x = l.facturas.find((y) => y.compra_id === Number(t.dataset.qa)); x.abono = 0; const max = Math.min(x.fx ? q2(x.max * 1.02) : x.max, resto(l)), n = Math.max(0, q2(v)); if (n > max) window.FIN.aviso(`Lo más que puede pagar esta factura es ${m2(max)}.`); x.abono = Math.min(n, max); if (!x.abono) l.facturas = l.facturas.filter((y) => y !== x); st.sug = ''; completarResto(l, st); }
      else if (k === 'prov') { const p = h.buscarProv(v); l.prov = p?.id || null; l.provTxt = p ? h.etqP(p) : v; l.via = ''; l.facturas = []; if (p) { l.cuenta_id = null; l.ctaTxt = ''; l.viaCta = ''; } else { st.prov = undefined; if (v) window.FIN.aviso(`«${v}» no está en los proveedores: elígelo de la lista o usa «Proveedor nuevo».`); } }
      else if (k === 'cta') { const x = h.buscarCta(v); l.cuenta_id = x?.id || null; l.ctaTxt = x ? h.cuentaTxt(x.id) : v; l.viaCta = ''; if (v && !x) window.FIN.aviso(`«${v}» no es una cuenta de movimiento de la empresa.`); if (!soloCta(l) && !l.esEmp) completarResto(l, st); }
      else if (k === 'num') { st.num = v; completarResto(l, st); }
      else if (/^n:/.test(k)) { const a = st.nuevo.nombre; st.nuevo[k.slice(2)] = v; if (k === 'n:nombre' && (!st.cta.titular || st.cta.titular === a)) st.cta.titular = v; }
      else st.cta[k] = k === 'banco_id' && v === 'N' ? 'N' : k === 'banco_id' || k === 'moneda_id' ? Number(v) || '' : v;
      return h.repintar();
    }
    const A = {
      'comp-lin'(a) { c.i = Number(a.dataset.n); return h.repintar(); },
      async 'comp-tipo'(a) { const l = linea(), st = est(); if ((a.dataset.n === 'E') === !!l.esEmp) return; c.tocado = true; Object.assign(st, { nuevo: null, prov: undefined, xs: null, sug: '', cta: {} }); await E.cambio(l, 'tipo', a.dataset.n, c.r); await h.revisar(c.r); return h.repintar(); },
      'comp-nuevo'() { const l = linea(), st = est(); c.tocado = true; st.nuevo = st.nuevo ? null : { nombre: l.prov ? '' : l.provTxt || l.nombre || '', nit: '', concepto: CONCEPTO }; Object.assign(l, { prov: null, provTxt: '', via: '', facturas: [], cuenta_id: null, ctaTxt: '' }); st.prov = undefined; st.xs = null; st.sug = ''; st.cta = st.nuevo ? { cuenta: l.cuenta || '', banco_id: '', tipo_cuenta: '', titular: st.nuevo.nombre, moneda_id: h.cuenta(c.r.cuenta_bancaria_id)?.moneda_id || '' } : {}; if (st.nuevo) completarResto(l, st); return h.repintar(); },
      async 'comp-grabar'() {
        if (c.graba || falta()) return; const k = c, r = c.r, p = { boleta: h.carga(r), proveedores: c.ls.filter((i) => !soloCta(r.lineas[i]) && !r.lineas[i].esEmp && (r.lineas[i].prov || est(i).nuevo)).map((i) => ({ linea: i + 1, proveedor_id: r.lineas[i].prov || null, nuevo: est(i).nuevo || null, ...est(i).cta, ...(est(i).cta.banco_id === 'N' ? { banco_id: null, banco_nombre: bancoDoc(r.lineas[i]) } : {}) })) };
        c.graba = true; h.pintar();
        for (;;) {
          const { data, error } = await sb.rpc('banco_boleta_completar', { p });
          if (!error) { const x = data.contable || {}, n = data.proveedores || [], d = n.filter((y) => y.cuenta === 'REGISTRADA' || y.cuenta === 'REEMPLAZADA' || y.cuenta === 'ADICIONAL'), nu = n.filter((y) => y.nuevo); c = null;
            window.FIN.aviso([`Boleta ${data.numero} aplicada: ${x.existente ? 'enlazada con la nota' : 'nota'} ${x.folio}${x.partida ? `, póliza ${x.partida}` : ''}`, data.facturas ? `${data.facturas === 1 ? '1 factura rebajada' : `${data.facturas} facturas rebajadas`} por ${m2(data.rebajado)}` : '', nu.length ? `proveedor nuevo ${nu.map((y) => `${y.nombre} — ${y.codigo}`).join(', ')}` : '', d.length ? `cuenta bancaria registrada a ${d.map((y) => y.nombre).join(', ')}` : ''].filter(Boolean).join(' · ')); return h.listo(data); }
          const t = error.message || '', si = (q) => window.confirm(`${t}\n\n${q}`);
          if (/ya se pagaron en otra boleta/.test(t) && !p.boleta.confirmar_repetidas && si('¿Registrarla de todos modos? Hazlo solo si es otro abono a la misma factura.')) { p.boleta.confirmar_repetidas = true; continue; }
          if (/ya está registrada a otro proveedor/.test(t) && !p.confirmar_cuenta && si('¿Registrarla también a este proveedor?')) { p.confirmar_cuenta = true; continue; }
          k.graba = false; if (/nota de (débito|crédito) del mismo valor/.test(t)) { r.notaKey = null; await h.revisar(r); }
          h.pintar(); return window.FIN.aviso(/banco_boleta_completar/.test(t) && /not exist|find the|schema cache/i.test(t) ? 'Falta el script 768 (completar boletas) en Supabase.' : h.errorDe(error));
        }
      }
    };
    return { abrir, html, cambio, A, activa: (r) => !!c && c.r === r, cerrar() { c = null; }, sucia: () => !!c?.tocado };
  };
})();
