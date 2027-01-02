// Créditos Cooperativa (scripts 655 y 656): utilidades comunes (window.CRE) y catálogos.
//   CRE.pantalla: filtros arriba y, si lleva lista, registros a la izquierda y detalle a la derecha.
//   CRE.paginado / CRE.tabla: muestran las filas que caben en el alto libre y el resto pasa a otra página (sin barras).
//   CRE.ventana: formulario en ventana con validación; CRE.camposPago y CRE.formas: formas de pago de los recibos.
(function () {
  const { esc } = window.UI;
  const { fmt, imprimir } = window.BANCOS;
  const { num, r2, leerTodo, aviso, err, kpi, salida, col, hoy, empresaDe, montar } = window.DR;
  window.PANTALLAS = window.PANTALLAS || {};
  const Q = (n) => `Q ${fmt.monto(num(n))}`;
  const edita = () => !!window.FIN.puedeEditarModulo?.('creditos');
  const sinScript = (e) => ['42P01', 'PGRST205', 'PGRST202'].includes(e?.code) && /cre_|aho_/.test(e?.message || '');
  const texto = (e) => (sinScript(e) ? 'Falta instalar los scripts 655 y 656 (Créditos Cooperativa) en Supabase.' : err(e));
  const falta = (ctx, e) => { ctx.pMae.innerHTML = ''; ctx.pDet.innerHTML = `<section class="panel"><p class="vacio">${esc(texto(e))}</p></section>`; };
  const dato = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
  const rpc = (ctx, fn, p) => dato(ctx.sb.rpc(fn, p));
  const nombreDe = (xs, id) => xs?.find((x) => x.id === id)?.nombre || '';
  const icono = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const boton = (a, t, i, { p, dis, cls = '' } = {}) => `<button type="button" class="boton ${p ? 'primario-sm' : 'secundario-sm'} ${cls}" data-a="${a}" ${dis ? 'disabled' : ''}>${icono(i)} ${t}</button>`;
  const EXP = `${boton('pdf', 'PDF', 'ti-file-type-pdf')}${boton('excel', 'Excel', 'ti-file-spreadsheet')}`;
  const MARCA = { GENERADA: 'aprobada', ANULADA: 'anulada', REVERTIDA: 'anulada', 'EN PARTIDA GLOBAL': 'aprobada', ACTIVO: 'aprobada', ACTIVA: 'aprobada', VIGENTE: 'aprobada', ALQUILADA: 'aprobada', FACTURADA: 'aprobada', 'EN GARANTÍA': 'editando', MANTENIMIENTO: 'pendiente', 'POR VENCER': 'pendiente', VENCIDO: 'anulada', VENDIDA: 'anulada', INACTIVA: 'anulada', INACTIVO: 'anulada', PAGADA: 'aprobada', PAGADO: 'aprobada', OPERADO: 'aprobada', AUTORIZADO: 'aprobada', MOROSO: 'pendiente', VENCIDA: 'pendiente', PENDIENTE: 'consulta', INGRESADO: 'consulta', PROYECTADO: 'consulta',
    'JURÍDICO': 'anulada', ANULADO: 'anulada', RECHAZADO: 'anulada', PENALIZADO: 'anulada', RETIRADO: 'anulada', FINALIZADO: 'editando', RENEGOCIADO: 'editando', RETENIDO: 'editando' };
  const marca = (e) => `<span class="pc-marca ${MARCA[e] || 'consulta'}">${esc(e || '')}</span>`;
  const movil = () => matchMedia('(max-width: 900px)').matches;
  const sumaMeses = (f, n) => { const [a, m, d] = f.split('-').map(Number), u = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate(), x = new Date(Date.UTC(a, m - 1 + n, Math.min(d, u))); return x.toISOString().slice(0, 10); };
  const sumaDias = (f, n) => { const x = new Date(`${f}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 864e5);

  // ---------------- Páginas según el alto libre ----------------
  // cfg: { filas, item (selector de cada fila), html(filas) }. Cada fila mide lo mismo.
  function paginado(caja, cfg) {
    const antes = caja._p?.pag || 0;
    caja._p = { ...cfg, pag: cfg.mantener ? antes : 0, ir: cfg.ver != null ? cfg.filas.findIndex(cfg.ver) : -1 };
    if (!caja._obs) {
      let alto = 0;
      caja._obs = new ResizeObserver(() => { if (!caja.isConnected) return caja._obs.disconnect(); const h = movil() ? 'm' : caja.clientHeight; if (h !== alto) { alto = h; pintar(caja); } });
      caja._obs.observe(caja);
      caja.addEventListener('click', (e) => { const b = e.target.closest('[data-pg]'); if (!b) return; e.stopPropagation(); caja._p.pag += Number(b.dataset.pg); pintar(caja); });
    }
    pintar(caja);
  }
  function pintar(caja) {
    const p = caja._p, n = p.filas.length;
    let por = 12;
    if (!movil() && n) {
      caja.innerHTML = `<div class="cre-c">${p.html(p.filas.slice(0, 3))}</div>`;
      const c = caja.firstElementChild, it = [...c.querySelectorAll(p.item)], alto = it[1] ? it[1].offsetTop - it[0].offsetTop : it[0]?.offsetHeight || 30;
      const libre = caja.clientHeight - (c.scrollHeight - alto * it.length);
      por = n * alto <= libre + 1 ? n : Math.max(1, Math.floor((libre - 36) / alto));
    }
    if (p.ir >= 0) { p.pag = Math.floor(p.ir / por); p.ir = -1; }
    if (p.tope && caja.clientHeight === p.alto) por = Math.min(por, p.tope);
    const pags = Math.max(1, Math.ceil(n / por)); p.pag = Math.max(0, Math.min(p.pag, pags - 1));
    const i = p.pag * por, dibuja = (por) => { caja.innerHTML = `<div class="cre-c">${p.html(p.filas.slice(i, i + por))}</div>${pags > 1 ? `<div class="cre-pag"><span>${i + 1}–${Math.min(n, i + por)} de ${n}</span><button type="button" class="icono-boton" data-pg="-1" ${p.pag ? '' : 'disabled'} aria-label="Página anterior">${icono('ti-chevron-left')}</button><button type="button" class="icono-boton" data-pg="1" ${p.pag < pags - 1 ? '' : 'disabled'} aria-label="Página siguiente">${icono('ti-chevron-right')}</button></div>` : ''}`; };
    dibuja(por);
    // Si algún renglón ocupa más de una línea y no cabe, se muestran menos por página.
    if (!movil() && por > 1 && caja.clientHeight > 80 && caja.scrollHeight > caja.clientHeight + 2) { p.tope = por - 1; p.alto = caja.clientHeight; return pintar(caja); }
  }

  // ---------------- Tablas ----------------
  // cols: [[título, tipo, valor(x), html(x)?]]; tipo: texto, monto, entero, numero, porcentaje. op: { sel, clase(x), det(x), total, vacio, id(x) }
  const esNum = (k) => k && k !== 'texto';
  function celda([, k, v, h], x) {
    if (h) return `<td class="${esNum(k) ? 'num' : ''}">${h(x)}</td>`;
    const n = v(x);
    if (n == null || n === '') return '<td></td>';
    if (typeof n !== 'number') return `<td${esNum(k) ? ' class="num"' : ` title="${esc(String(n))}"`}>${esc(String(n))}</td>`;
    return `<td class="num${n < 0 ? ' pc-rojo' : ''}">${k === 'monto' ? fmt.monto(n) : k === 'porcentaje' ? `${(n * 100).toFixed(1)} %` : n.toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td>`;
  }
  const totales = (cols, filas) => cols.map(([, k, v], i) => (k === 'monto' ? r2(filas.reduce((t, x) => t + num(v(x)), 0)) : i ? '' : `Total (${filas.length})`));
  function tabla(caja, cols, filas, op = {}) {
    const id = op.id || ((x) => x.id), tot = op.total && filas.length ? totales(cols, filas) : null;
    caja.classList.add('cre-tabla');
    if (!filas.length) { caja._p = { filas: [], html: () => `<p class="tk-vacio">${op.vacio || 'Sin registros.'}</p>`, item: 'tr', pag: 0, ir: -1 }; caja.innerHTML = `<p class="tk-vacio">${op.vacio || 'Sin registros.'}</p>`; return; }
    paginado(caja, { filas, mantener: op.mantener, ver: op.ver, item: 'tbody tr', html: (xs) => `<table><thead><tr>${cols.map(([t, k]) => `<th class="${esNum(k) ? 'num' : ''}">${t}</th>`).join('')}</tr></thead><tbody>${xs.map((x) => `<tr data-id="${id(x) ?? ''}" class="${op.clic ? 'cre-clic ' : ''}${op.sel != null && op.sel === id(x) ? 'actual ' : ''}${op.clase?.(x) || ''}"${window.DETALLE.attr(op.det?.(x))}>${cols.map((c) => celda(c, x)).join('')}</tr>`).join('')}</tbody>
      ${tot ? `<tfoot><tr>${tot.map((v, i) => `<td class="${esNum(cols[i][1]) ? 'num' : ''}">${typeof v === 'number' ? fmt.monto(v) : v}</td>`).join('')}</tr></tfoot>` : ''}</table>` });
  }
  // Lista de tarjetas de la izquierda.
  function lista(caja, filas, tarjeta, sel, vacio = 'Sin registros.') {
    caja.classList.add('cre-lista');
    if (!filas.length) { caja._p = { filas: [], html: () => `<p class="tk-vacio">${vacio}</p>`, item: 'button', pag: 0, ir: -1 }; caja.innerHTML = `<p class="tk-vacio">${vacio}</p>`; return; }
    paginado(caja, { filas, item: '.cre-tj', ver: (x) => x.id === sel, html: (xs) => xs.map((x) => { const t = tarjeta(x); return `<button type="button" class="cre-tj ${x.id === sel ? 'actual' : ''}" data-id="${x.id}" ${x.id === sel ? 'aria-current="true"' : ''}><span><b>${esc(t.a)}</b>${t.marca ? marca(t.marca) : ''}</span><span class="cre-n">${esc(t.b)}</span><span><small>${esc(t.c || '')}</small><b>${esc(t.d || '')}</b></span></button>`; }).join('') });
  }
  // PDF o Excel con las mismas columnas de la tabla.
  function exportar(ctx, formato, { titulo, parametros = [], cols, filas, total = true, grupos, graficas, firmas, hoja, hojas }) {
    const f = (x) => ({ valores: cols.map(([, , v]) => v(x) ?? '') }), tot = totales(cols, filas);
    const xs = grupos ? grupos.flatMap((g) => [{ tipo: 'grupo', valores: [g.titulo, ...cols.slice(1).map(() => '')] }, ...g.filas.map(f), ...(total ? [{ tipo: 'subtotal', valores: totales(cols, g.filas) }] : [])]) : filas.map(f);
    return salida(formato === 'excel' ? 'EXCEL' : 'PDF', { titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: hoja || titulo.slice(0, 30), hojas, archivo: titulo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_'), parametros: [`Empresa: ${empresaDe(ctx)}`, ...parametros], firmas,
      columnas: cols.map(([t, k]) => col(t, k || 'texto', k === 'monto' ? 15 : k === 'texto' ? 24 : 12)), filas: filas.length && total ? [...xs, { tipo: 'total', valores: tot }] : xs }, graficas);
  }

  // ---------------- Formularios ----------------
  // campos: [{ k, t, tipo: texto|num|fecha|sel|area|check|info|seccion|lista, op, req, ancho: 1..4, min (respeta minúsculas), dec, ro, si(v), html(v), ph }]
  const lista2 = (op) => (op || []).map((o) => (Array.isArray(o) ? o : [o, o]));
  function campo(c, v, ed = true) {
    if (c.si && !c.si(v)) return '';
    const x = v[c.k], ro = !ed || c.ro, cls = `cre-w${c.ancho || 1}`, rot = `<span>${c.t || ''}${c.req && ed ? ' <b class="cre-req" aria-hidden="true">*</b>' : ''}</span>`, base = `name="${c.k}" ${c.req ? 'required' : ''} ${ro ? 'disabled' : ''}`;
    if (c.tipo === 'seccion') return `<h4 class="cre-sec">${c.t}</h4>`;
    if (c.tipo === 'info') return `<div class="cre-info ${cls}" data-info="${c.k}">${c.html(v)}</div>`;
    if (c.tipo === 'check') return `<label class="campo casilla ${cls}"><input type="checkbox" ${base} ${x ? 'checked' : ''}><span>${c.t}</span></label>`;
    if (c.tipo === 'sel') { const op = lista2(typeof c.op === 'function' ? c.op(v) : c.op), esta = op.some(([a]) => String(a) === String(x ?? '')); return `<label class="campo ${cls}">${rot}<select ${base}>${c.req && esta ? '' : `<option value="">${c.vacio || '—'}</option>`}${op.map(([a, t]) => `<option value="${esc(String(a))}" ${String(a) === String(x ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`; }
    if (c.tipo === 'area') return `<label class="campo ${cls}">${rot}<textarea ${base} rows="${c.filas || 2}" maxlength="${c.max || 1000}">${esc(x ?? '')}</textarea></label>`;
    if (c.tipo === 'lista') { const op = lista2(c.op); return `<label class="campo ${cls}">${rot}<input ${base} list="cre-dl-${c.k}" autocomplete="off" placeholder="${esc(c.ph || 'Escribe para buscar')}" value="${esc(op.find(([a]) => String(a) === String(x ?? ''))?.[1] || '')}"><datalist id="cre-dl-${c.k}">${op.map(([, t]) => `<option value="${esc(t)}">`).join('')}</datalist></label>`; }
    const tipo = c.tipo === 'num' ? `type="number" step="any" min="${c.neg ? '' : 0}" class="num" inputmode="decimal"` : c.tipo === 'fecha' ? `type="date" ${c.max ? `max="${c.max}"` : ''}` : `type="text" maxlength="${c.max || 200}"`;
    const sg = c.sug ? `list="cre-dl-${c.k}" autocomplete="off"` : ''; // sug: nombres que se sugieren; también se puede escribir otro
    return `<label class="campo ${cls}">${rot}<input ${tipo} ${base} ${sg} placeholder="${esc(c.ph || '')}" value="${esc(String(c.tipo === 'num' && x != null && x !== '' ? (c.dec != null ? num(x).toFixed(c.dec) : num(x)) : x ?? ''))}">${c.sug ? `<datalist id="cre-dl-${c.k}">${c.sug.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>` : ''}</label>`;
  }
  const formulario = (cs, v, ed = true) => `<div class="cre-form">${cs.map((c) => campo(c, v, ed)).join('')}</div>`;
  // Pasa el valor de un control al objeto; las listas guardan el id de lo elegido.
  function tomar(el, cs, v) {
    const c = cs.find((x) => x.k === el.name); if (!c) return null;
    if (c.tipo === 'check') v[c.k] = el.checked;
    else if (c.tipo === 'num') v[c.k] = el.value === '' ? null : Number(el.value);
    else if (c.tipo === 'lista') v[c.k] = lista2(c.op).find(([, t]) => t === el.value)?.[0] ?? null;
    else if (c.tipo === 'sel') { const op = lista2(typeof c.op === 'function' ? c.op(v) : c.op).find(([a]) => String(a) === el.value); v[c.k] = op ? op[0] : null; }
    else v[c.k] = el.value;
    return c;
  }
  function revisar(cs, v) {
    for (const c of cs) {
      if (c.si && !c.si(v)) continue;
      if (c.req && (v[c.k] == null || v[c.k] === '' || (c.tipo === 'num' && c.req === 'mayor' && !(num(v[c.k]) > 0)))) return `Falta «${c.t}»`;
      if (!c.tipo || c.tipo === 'texto' || c.tipo === 'area') v[c.k] = v[c.k] == null || !String(v[c.k]).trim() ? null : c.min ? String(v[c.k]).trim() : String(v[c.k]).trim().toUpperCase();
      if (c.tipo === 'fecha' && !v[c.k]) v[c.k] = null;
      if (c.tipo === 'num' && v[c.k] == null && !c.nulo) v[c.k] = 0;
    }
    return '';
  }
  let abierta = null;
  function cerrar() { if (!abierta) return; document.removeEventListener('keydown', abierta.teclas, true); abierta.velo.remove(); if (abierta.foco?.isConnected) abierta.foco.focus(); abierta = null; }
  // guardar(v) puede devolver false para no cerrar; cambio(k, v) devuelve true para volver a dibujar.
  function ventana({ titulo, sub = '', campos, valor = {}, guardar, textoBoton = 'Guardar', ancho = '', nota = '', cambio, html }) {
    cerrar();
    const v = { ...valor }, velo = document.createElement('div'); velo.className = 'modal-velo cre-velo';
    const cs = () => (typeof campos === 'function' ? campos(v) : campos || []);
    velo.innerHTML = `<form class="modal cre-modal ${ancho}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}" novalidate><header class="modal-cab"><div class="modal-titulo"><h2>${esc(titulo)}</h2>${sub ? `<small>${esc(sub)}</small>` : ''}</div><button type="button" class="icono-boton" data-cerrar aria-label="Cerrar">${icono('ti-x')}</button></header>
      <div class="cre-cuerpo"></div><p class="modal-error" role="alert"></p><footer class="modal-pie">${nota ? `<small class="cre-nota">${nota}</small>` : ''}<button type="button" class="boton secundario" data-cerrar>${guardar ? 'Cancelar' : 'Cerrar'}</button>${guardar ? `<button type="submit" class="boton primario">${textoBoton}</button>` : ''}</footer></form>`;
    const f = velo.querySelector('form'), cuerpo = velo.querySelector('.cre-cuerpo'), msg = velo.querySelector('.modal-error');
    const dibujar = () => { const act = document.activeElement?.name; cuerpo.innerHTML = html ? html(v) : formulario(cs(), v); if (act) cuerpo.querySelector(`[name="${act}"]`)?.focus(); };
    const teclas = (e) => {
      if (document.querySelector('.dt-velo')) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return cerrar(); }
      if (e.key !== 'Tab') return; const x = [...f.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')]; if (!x.length) return;
      if (e.shiftKey && document.activeElement === x[0]) { e.preventDefault(); x.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === x.at(-1)) { e.preventDefault(); x[0].focus(); }
    };
    abierta = { velo, teclas, foco: document.activeElement };
    dibujar(); document.body.appendChild(velo); document.addEventListener('keydown', teclas, true);
    (cuerpo.querySelector('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') || f.querySelector('[data-cerrar]')).focus();
    velo.addEventListener('click', (e) => { if (e.target.closest('[data-cerrar]')) cerrar(); });
    f.addEventListener('change', (e) => { const c = tomar(e.target, cs(), v); if (c && cambio?.(c.k, v)) dibujar(); else cuerpo.querySelectorAll('[data-info]').forEach((d) => { const x = cs().find((y) => y.k === d.dataset.info); if (x) d.innerHTML = x.html(v); }); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); f.querySelectorAll('.cre-cuerpo [name]').forEach((el) => tomar(el, cs(), v));
      const m = revisar(cs(), v); if (m) { msg.textContent = m; return; }
      const b = f.querySelector('[type="submit"]'); b.disabled = true; msg.textContent = '';
      try { if ((await guardar(v)) !== false) return cerrar(); } catch (x) { msg.textContent = texto(x); }
      b.disabled = false;
    });
    return { cerrar, v };
  }
  window.addEventListener('hashchange', cerrar);

  // ---------------- Formas de pago ----------------
  const FORMAS = [['EFECTIVO', 'Efectivo'], ['CHEQUE', 'Cheque'], ['DEPÓSITO', 'Depósito'], ['TRANSFERENCIA', 'Transferencia'], ['VARIAS', 'Varias formas']];
  const camposPago = (ctx, B) => [
    { k: 'forma', t: 'Forma de pago', tipo: 'sel', op: FORMAS, req: true },
    { k: 'cuenta_bancaria_id', t: 'Cuenta bancaria', tipo: 'sel', op: B.bancarias.map((b) => [b.id, ctx.nombreCuentaBancaria(b)]), ancho: 2, si: (v) => v.forma !== 'EFECTIVO' },
    ...[['p_efectivo', 'Efectivo'], ['p_cheque', 'Cheque'], ['p_deposito', 'Depósito'], ['p_transferencia', 'Transferencia']].map(([k, t]) => ({ k, t: `${t} Q`, tipo: 'num', dec: 2, si: (v) => v.forma === 'VARIAS' })),
    { k: 'documento', t: 'No. de documento', si: (v) => v.forma !== 'EFECTIVO' }, { k: 'fecha_documento', t: 'Fecha del documento', tipo: 'fecha', si: (v) => v.forma !== 'EFECTIVO' },
    { k: 'recibo_fisico', t: 'Recibo físico' }];
  function formas(v, valor) {
    const f = { recibo_fisico: v.recibo_fisico }, k = { EFECTIVO: 'efectivo', CHEQUE: 'cheque', 'DEPÓSITO': 'deposito', TRANSFERENCIA: 'transferencia' }[v.forma];
    if (k) f[k] = r2(valor); else ['efectivo', 'cheque', 'deposito', 'transferencia'].forEach((x) => { f[x] = r2(v[`p_${x}`]); });
    if (v.forma !== 'EFECTIVO') Object.assign(f, { cuenta_bancaria_id: v.cuenta_bancaria_id, documento: v.documento, fecha_documento: v.fecha_documento });
    return f;
  }

  // ---------------- Datos comunes ----------------
  const deLoc = (ctx, t, orden = 'codigo', sel = '*') => leerTodo(() => ctx.sb.from(t).select(sel).eq('localidad_id', ctx.sel.loc).order(orden).order('id'));
  async function base(ctx) {
    const [listas, tipos, amort, dims, carteras, terceros, par, bancarias] = await Promise.all([deLoc(ctx, 'cre_listas'), deLoc(ctx, 'cre_tipos'), deLoc(ctx, 'cre_amortizaciones'), deLoc(ctx, 'cre_dimensionales'), deLoc(ctx, 'cre_carteras'), deLoc(ctx, 'cre_terceros'),
      dato(ctx.sb.from('cre_parametros').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle()), leerTodo(() => ctx.sb.from('cuentas_bancarias').select('*').eq('localidad_id', ctx.sel.loc).order('id'))]);
    const op = (xs, id) => xs.filter((x) => x.activo || x.id === id).map((x) => [x.id, x.nombre]);
    return { listas, tipos, amort, dims, carteras, terceros, par: par || {}, bancarias: bancarias.filter((b) => b.activo !== false), op, lista: (l, id) => op(listas.filter((x) => x.lista === l), id), nombres: (l) => listas.filter((x) => x.lista === l && x.activo).map((x) => x.nombre), n: (id) => nombreDe(listas, id) };
  }
  const asociados = (ctx) => deLoc(ctx, 'cre_asociados', 'nombre', 'id, codigo, nombre, documento, telefono, estado, foto_ruta');
  // El último registro creado va primero.
  const recientes = (xs) => xs.sort((a, b) => String(b.creado_en || '').localeCompare(String(a.creado_en || '')) || b.id - a.id);
  const opAsociados = (xs) => xs.filter((a) => a.estado === 'ACTIVO').map((a) => [a.id, `${a.codigo} · ${a.nombre}`]);
  const plano = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const buscar = (xs, t, ...ks) => { const p = plano(t).split(/\s+/).filter(Boolean); return p.length ? xs.filter((x) => { const s = plano(ks.map((k) => x[k] ?? '').join(' ')); return p.every((y) => s.includes(y)); }) : xs; };

  // ---------------- Fotografía del asociado ----------------
  // Es una sola por asociado: la misma se ve y se cambia en su ficha, en sus solicitudes y en sus créditos.
  const FOTOS = 'creditos', urls = new Map();
  async function fotoUrl(ctx, ruta) {
    if (!ruta) return null;
    if (!(urls.get(ruta)?.hasta > Date.now())) { const { data } = await ctx.sb.storage.from(FOTOS).createSignedUrl(ruta, 3600); if (!data?.signedUrl) return null; urls.set(ruta, { url: data.signedUrl, hasta: Date.now() + 3e6 }); }
    return urls.get(ruta).url;
  }
  // Borra un archivo del depósito solo si ya nadie lo usa: lo migrado puede estar en varios registros.
  async function quitarArchivo(sb, ruta) {
    if (!ruta) return;
    const [d, a] = await Promise.all(['ruta', 'foto_ruta'].map((c, i) => dato(sb.from(i ? 'cre_asociados' : 'cre_documentos').select('id').eq(c, ruta).limit(1))));
    if (!d.length && !a.length) await sb.storage.from(FOTOS).remove([ruta]);
  }
  // Las fotos del celular pesan varios MB: se guardan de 1200 px como máximo.
  async function reducir(f) {
    try {
      const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1200 / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
      return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    } catch { return null; }
  }
  async function guardarFoto(ctx, a, blob) {
    const al = ctx.sb.storage.from(FOTOS), ruta = `${ctx.sel.org}/${ctx.sel.loc}/${a.id}/${crypto.randomUUID()}.jpg`, antes = a.foto_ruta;
    const u = await al.upload(ruta, blob, { contentType: 'image/jpeg' }); if (u.error) throw u.error;
    try { await dato(ctx.sb.from('cre_asociados').update({ foto_ruta: ruta }).eq('id', a.id).select('id').single()); } catch (e) { await al.remove([ruta]); throw e; }
    a.foto_ruta = ruta; await quitarArchivo(ctx.sb, antes).catch(() => {}); // la anterior sobrante no impide guardar la nueva
  }
  const FOTO = '<span class="cre-foto-m"></span>';
  const verFoto = (url, nombre) => ventana({ titulo: 'Fotografía del asociado', sub: nombre || '', html: () => `<img class="cre-foto-g" src="${esc(url)}" alt="Fotografía de ${esc(nombre || '')}">` });
  // Llena el recuadro FOTO del encabezado. a: { id, nombre, foto_ruta }; cambio(ruta) avisa que se cargó otra.
  async function ponerFoto(ctx, a, cambio) {
    const s = ctx.pDet.querySelector('.cre-foto-m'); if (!s) return;
    const dibujar = (url, carga) => {
      const sube = ctx.ed && a?.id && !carga;
      s.innerHTML = `${url ? `<button type="button" class="cre-foto" title="Ver fotografía" aria-label="Ver fotografía"><img src="${esc(url)}" alt=""></button>` : `<span class="cre-foto">${icono(carga ? 'ti-loader-2' : 'ti-user')}</span>`}${sube ? `<label class="cre-foto-s" title="${url ? 'Cambiar fotografía' : 'Cargar fotografía'}">${icono('ti-camera')}<input type="file" accept="image/*" aria-label="${url ? 'Cambiar fotografía' : 'Cargar fotografía'}"></label>` : ''}`;
      s.querySelector('button')?.addEventListener('click', (e) => { e.stopPropagation(); verFoto(url, a.nombre); });
      s.querySelector('img')?.addEventListener('error', () => { urls.delete(a.foto_ruta); if (s.isConnected) dibujar(null); }, { once: true });
      s.querySelector('input')?.addEventListener('change', async (e) => {
        e.stopPropagation(); const f = e.target.files?.[0]; if (!f) return;
        if (!/^image\//.test(f.type)) return aviso('La fotografía debe ser una imagen');
        dibujar(null, true);
        try { const b = await reducir(f); if (!b) throw new Error('No se pudo leer la imagen: usa JPG, PNG o WEBP'); await guardarFoto(ctx, a, b); aviso('Fotografía guardada'); cambio?.(a.foto_ruta); } catch (x) { aviso(texto(x)); }
        const u = await fotoUrl(ctx, a.foto_ruta).catch(() => null); if (s.isConnected) dibujar(u);
      });
    };
    const c = urls.get(a?.foto_ruta), ya = c?.hasta > Date.now() ? c.url : null; dibujar(ya);
    if (a?.foto_ruta && !ya) { const u = await fotoUrl(ctx, a.foto_ruta).catch(() => null); if (u && s.isConnected) dibujar(u); }
  }

  // ---------------- Pantalla ----------------
  // op: { titulo, icono, grupo, dos (lista + detalle), cargar(ctx, f), filtros(ctx, f) → [html, botones], pintar(ctx, f), accion(a, el, ctx, f), cambio(e, ctx, f), clic(e, ctx, f) }
  // Los filtros llevan data-f="nombre"; si cambia uno con data-leer se vuelve a leer, si no solo se dibuja.
  function pantalla(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: `cre-esp ${op.dos ? 'cre-dos' : 'bm-solo cre-uno'}`, grupo: op.grupo });
    const f = { ...(op.f || {}) }; let turno = 0; ctx.bancosDespues = true;
    // Si algo falla, se dice qué pasó y se puede volver a intentar: la pantalla nunca queda en blanco.
    const fallo = (e) => { if (!cont.isConnected) return; console.error(e); falta(ctx, e); ctx.pDet.firstElementChild?.insertAdjacentHTML('beforeend', '<p class="vacio"><button type="button" class="boton secundario-sm" data-otra>Volver a intentar</button></p>'); };
    ctx.espacio.classList.remove('ta-apilado');
    ctx.f = f; ctx.ed = edita();
    const filtros = () => {
      const [h, b] = op.filtros?.(ctx, f) || ['', '']; ctx.filtros(h || '', b || '');
      ctx.pFil.querySelectorAll('[data-f]').forEach((el) => { if (el.type === 'checkbox') el.checked = !!f[el.dataset.f]; else el.value = f[el.dataset.f] ?? ''; });
    };
    ctx.filtrosPintar = filtros;
    ctx.pintar = () => op.pintar(ctx, f);
    ctx.recargar = async () => {
      const t = ++turno;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      try { await op.cargar(ctx, f); } catch (e) { if (t === turno) { ctx.filtros(''); fallo(e); } return; }
      if (t !== turno || !cont.isConnected) return;
      try { filtros(); await ctx.pintar(); } catch (e) { if (t === turno) fallo(e); }
    };
    let espera;
    cont.addEventListener('input', (e) => { if (e.target.dataset.f !== 'q') return; f.q = e.target.value; clearTimeout(espera); espera = setTimeout(() => ctx.pintar(), 220); });
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { f.sel = null; op.empresa?.(ctx, f); return ctx.recargar(); }
      const k = e.target.dataset.f;
      if (k && e.target.closest('.bk-filtros')) {
        if (k === 'q') return;
        const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; f[k] = v;
        return e.target.dataset.leer != null ? ctx.recargar() : ctx.pintar();
      }
      op.cambio?.(e, ctx, f);
    });
    cont.addEventListener('click', async (e) => {
      if (e.target.closest('[data-otra]')) { ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>'; return iniciar(); }
      const b = e.target.closest('[data-a]');
      if (b?.dataset.a === 'foto') return ctx.pDet.querySelector('.cre-foto-m input')?.click();
      if (b && !b.disabled) {
        b.disabled = true;
        try { await op.accion?.(b.dataset.a, b, ctx, f); } catch (x) { aviso(texto(x)); }
        if (b.isConnected) b.disabled = false;
        return;
      }
      const t = e.target.closest('.cre-tj'); if (t && ctx.pMae.contains(t)) { f.sel = Number(t.dataset.id); return ctx.pintar(true); }
      op.clic?.(e, ctx, f);
    });
    async function iniciar() { try { if (await ctx.cargarBase()) { ctx.nombreCuentaBancaria ||= (b) => b.nombre; await op.base?.(ctx); await ctx.recargar(); } } catch (e) { fallo(e); } }
    iniciar();
    return ctx;
  }
  const fSel = (k, t, op, { leer, todos } = {}) => `<label class="campo"><span>${t}</span><select data-f="${k}" ${leer ? 'data-leer' : ''}>${todos ? `<option value="">${todos}</option>` : ''}${lista2(op).map(([a, x]) => `<option value="${esc(String(a))}">${esc(x)}</option>`).join('')}</select></label>`;
  const fFecha = (k, t, leer) => `<label class="campo"><span>${t}</span><input type="date" data-f="${k}" ${leer ? 'data-leer' : ''}></label>`;
  const fBuscar = (ph = 'Código, nombre o documento') => `<label class="campo cre-buscar"><span>Buscar</span><input type="search" data-f="q" placeholder="${ph}"></label>`;
  const pestanas = (ps, act) => `<nav class="cre-tabs" role="tablist">${ps.map(([k, t]) => `<button type="button" role="tab" aria-selected="${k === act}" class="${k === act ? 'activa' : ''}" data-tab="${k}">${t}</button>`).join('')}</nav>`;
  const datos = (xs) => `<dl class="cre-datos">${xs.filter(Boolean).map(([t, v]) => `<div><dt>${t}</dt><dd>${v == null || v === '' ? '—' : esc(String(v))}</dd></div>`).join('')}</dl>`;

  window.CRE = { esc, fmt, imprimir, num, r2, leerTodo, aviso, err, kpi, hoy, empresaDe, Q, edita, texto, dato, rpc, nombreDe, icono, boton, EXP, marca, sumaMeses, sumaDias, diasEntre, paginado, tabla, lista, exportar, totales, campo, formulario, tomar, revisar, ventana, cerrar,
    recientes, FOTO, ponerFoto, fotoUrl, guardarFoto, reducir, quitarArchivo, camposPago, formas, deLoc, base, asociados, opAsociados, buscar, pantalla, fSel, fFecha, fBuscar, pestanas, datos, movil };

  // ---------------- Catálogos ----------------
  const grilla = window.NOM.grilla, sig = (f) => Math.max(0, ...f.map((x) => Number(x.codigo) || 0)) + 1;
  const COD = { k: 'codigo', titulo: 'Código', tipo: 'numero', ancho: 6 }, NOM = { k: 'nombre', titulo: 'Nombre', ancho: 46 }, ACT = { k: 'activo', titulo: 'Activo', tipo: 'check' };
  const BASE = '<button type="button" class="boton secundario-sm" data-accion="base"><i class="ti ti-list-check" aria-hidden="true"></i> Cargar catálogos base</button>';
  const acciones = { base: async (ctx) => { const { data, error } = await ctx.sb.rpc('cre_catalogos_base', { p_loc: ctx.sel.loc }); aviso(error ? texto(error) : data ? `Se agregaron ${data} registros a los catálogos` : 'Los catálogos base ya estaban cargados'); } };
  const lee = (t) => async (ctx) => { try { return await deLoc(ctx, t); } catch (e) { throw new Error(texto(e)); } };
  const cat = (id, op) => { window.PANTALLAS[id] = (cont) => grilla(cont, { grupo: 'Créditos Cooperativa', acciones, extra: BASE, ...op }); };
  const deLista = (id, l, titulo, icono, ayuda) => cat(id, { titulo, icono, tabla: 'cre_listas', ayuda, campos: [COD, NOM, ACT], nuevo: (f) => ({ lista: l, codigo: sig(f), nombre: 'NUEVO' }),
    leer: async (ctx) => { try { return await leerTodo(() => ctx.sb.from('cre_listas').select('*').eq('localidad_id', ctx.sel.loc).eq('lista', l).order('codigo')); } catch (e) { throw new Error(texto(e)); } } });
  deLista('cre-destinos', 'DESTINO', 'Destinos', 'ti-target', 'Para qué se usa el dinero del crédito.');
  deLista('cre-tipos-garantia', 'GARANTÍA', 'Tipos de garantía', 'ti-shield-check', 'Respaldo del crédito: fiduciaria, hipotecaria, prendaria…');
  deLista('cre-sectores', 'SECTOR', 'Sectores', 'ti-map-2', 'Zonas o sectores en los que se agrupan los créditos.');
  deLista('cre-tipos-evento', 'EVENTO', 'Tipos de evento', 'ti-calendar-event', 'Clases de gestión que se anotan en Eventos y seguimiento.');
  deLista('cre-papeleria', 'PAPELERÍA', 'Tipos de papelería', 'ti-files', 'Documentos que se guardan en el expediente del asociado.');
  deLista('cre-parentescos', 'PARENTESCO', 'Parentescos', 'ti-users-group', 'Parentescos de los beneficiarios y de las referencias.');
  deLista('cre-profesiones', 'PROFESIÓN', 'Profesiones u oficios', 'ti-school', 'Profesiones u oficios de los asociados.');
  deLista('cre-puestos', 'PUESTO', 'Puestos de trabajo', 'ti-briefcase', 'Puestos de quienes administran las carteras: se eligen en «A cargo de» de Tipos de cartera.');
  const METODOS = ['INTERÉS Y CAPITAL AL FINAL', 'CUOTA NIVELADA', 'CAPITAL FIJO'];
  cat('cre-amortizaciones', { titulo: 'Tipos de amortización', icono: 'ti-stairs-down', tabla: 'cre_amortizaciones', leer: lee('cre_amortizaciones'), campos: [COD, NOM, { k: 'metodo', titulo: 'Cómo se calcula', opciones: METODOS }, ACT], nuevo: (f) => ({ codigo: sig(f), nombre: 'NUEVA' }),
    ayuda: 'Interés y capital al final: cada mes solo interés y todo el capital en la última cuota. Cuota nivelada: la misma cuota siempre. Capital fijo: el mismo capital cada mes más el interés sobre el saldo.' });
  const AM = [], TI = [], PU = [], ids = (caja, xs) => caja.splice(0, caja.length, ['', '—'], ...xs.map((x) => [x.id, x.nombre]));
  let MOVS = new Set();
  cat('cre-tipos', { titulo: 'Tipos de crédito', icono: 'ti-category', tabla: 'cre_tipos', ayuda: 'Clases de crédito que se ofrecen. La amortización elegida se propone en la solicitud. La cuenta de cartera solo se escribe si el tipo usa una distinta a la general, y debe ser una cuenta de movimiento del catálogo.', nuevo: (f) => ({ codigo: sig(f), nombre: 'NUEVO' }),
    leer: async (ctx) => { const [t, a, c] = await Promise.all([lee('cre_tipos')(ctx), lee('cre_amortizaciones')(ctx), ctx.cuentasContables()]); ids(AM, a); MOVS = new Set(c.filter((x) => x.movimiento).map((x) => x.codigo)); return t; },
    validar: (x, k) => (k === 'cuenta_cartera' && x.cuenta_cartera && !MOVS.has(x.cuenta_cartera) ? `La cuenta ${x.cuenta_cartera} no es una cuenta de movimiento del catálogo de la empresa` : null), campos: [COD, NOM, { k: 'amortizacion_id', titulo: 'Amortización', opciones: AM, ids: true }, { k: 'cuenta_cartera', titulo: 'Cuenta de cartera', ancho: 14 }, ACT] });
  cat('cre-dimensionales', { titulo: 'Dimensionales de tiempo', icono: 'ti-calendar-time', tabla: 'cre_dimensionales', ayuda: 'Plazos con su número de cuotas, interés anual y mora anual. Sin tipo de crédito, el plazo aplica a todos.', nuevo: (f) => ({ codigo: sig(f), nombre: '12 MESES', cuotas: 12 }),
    leer: async (ctx) => { const [d, t] = await Promise.all([lee('cre_dimensionales')(ctx), lee('cre_tipos')(ctx)]); ids(TI, t); return d; },
    campos: [COD, { ...NOM, ancho: 24 }, { k: 'tipo_id', titulo: 'Tipo de crédito', opciones: TI, ids: true }, { k: 'cuotas', titulo: 'Cuotas', tipo: 'numero', ancho: 6 }, { k: 'tasa', titulo: '% interés anual', tipo: 'numero', dec: 2, ancho: 8 }, { k: 'tasa_mora', titulo: '% mora anual', tipo: 'numero', dec: 2, ancho: 8 }, ACT],
    validar: (x) => (x.cuotas < 1 || x.cuotas > 600 ? 'Las cuotas van de 1 a 600' : x.tasa < 0 || x.tasa > 200 || x.tasa_mora < 0 || x.tasa_mora > 200 ? 'Las tasas van de 0 a 200 %' : null) });
  cat('cre-carteras', { titulo: 'Tipos de cartera', icono: 'ti-wallet', tabla: 'cre_carteras',
    leer: async (ctx) => { const [c, p] = await Promise.all([lee('cre_carteras')(ctx), leerTodo(() => ctx.sb.from('cre_listas').select('nombre, activo').eq('localidad_id', ctx.sel.loc).eq('lista', 'PUESTO').order('codigo'))]); PU.splice(0, PU.length, '', ...new Set([...p.filter((x) => x.activo).map((x) => x.nombre), ...c.map((x) => x.cargo).filter(Boolean)])); return c; }, ayuda: 'Carteras en las que se reparten los créditos para su cobro. «Jurídico» es para los casos en demanda.', nuevo: (f) => ({ codigo: sig(f), nombre: 'NUEVA' }),
    campos: [COD, NOM, { k: 'clase', titulo: 'Clase', opciones: ['VIGENTE', 'JURÍDICO'] }, { k: 'cargo', titulo: 'A cargo de', ancho: 30, opciones: PU }, ACT] });
  const tercero = (id, tipo, titulo, icono, ayuda, extra) => cat(id, { titulo, icono, tabla: 'cre_terceros', ayuda, extra: '', nuevo: (f) => ({ tipo, codigo: sig(f), nombre: 'NUEVO' }), campos: [COD, { ...NOM, ancho: 34 }, { k: 'nit', titulo: 'NIT', ancho: 12 }, ...extra, { k: 'telefono', titulo: 'Teléfono', ancho: 12 }, { k: 'correo', titulo: 'Correo', mayus: false, ancho: 24 }, { k: 'direccion', titulo: 'Dirección', ancho: 30 }, ACT],
    leer: async (ctx) => { try { return await leerTodo(() => ctx.sb.from('cre_terceros').select('*').eq('localidad_id', ctx.sel.loc).eq('tipo', tipo).order('codigo')); } catch (e) { throw new Error(texto(e)); } } });
  tercero('cre-notarios', 'NOTARIO', 'Notarios', 'ti-writing-sign', 'Notarios que hacen las escrituras y contratos.', [{ k: 'colegiado', titulo: 'Colegiado', ancho: 10 }]);
  tercero('cre-colaboradores', 'COLABORADOR', 'Colaboradores externos', 'ti-user-share', 'Asesores que refieren créditos. Su % de comisión se propone en la solicitud.', [{ k: 'comision', titulo: '% comisión', tipo: 'numero', dec: 2, ancho: 7 }]);
  cat('aho-tipos-cuenta', { titulo: 'Tipos de cuenta', icono: 'ti-book-2', tabla: 'aho_tipos_cuenta', leer: lee('aho_tipos_cuenta'), ayuda: 'Clases de cuenta de ahorro; las siglas forman el número de la cuenta.', nuevo: (f) => ({ codigo: sig(f), siglas: `C${sig(f)}`, nombre: 'NUEVA' }), campos: [COD, { k: 'siglas', titulo: 'Siglas', ancho: 6 }, NOM, ACT] });
  cat('aho-planes', { titulo: 'Planes de ahorro', icono: 'ti-chart-arrows-vertical', tabla: 'aho_planes', leer: lee('aho_planes'), extra: '', ayuda: 'El capital del certificado indica su plan, y el plazo indica la tasa anual: desde 1, desde 5 o desde 10 años.',
    nuevo: (f) => { const d = Math.max(0, ...f.map((x) => num(x.hasta))); return { codigo: sig(f), nombre: `PLAN ${sig(f)}`, desde: r2(d + 0.01), hasta: r2(d + 100000) }; },
    campos: [COD, { ...NOM, ancho: 22 }, { k: 'desde', titulo: 'Capital desde Q', tipo: 'numero', dec: 2 }, { k: 'hasta', titulo: 'Capital hasta Q', tipo: 'numero', dec: 2 }, { k: 'tasa_1', titulo: '% desde 1 año', tipo: 'numero', dec: 2 }, { k: 'tasa_5', titulo: '% desde 5 años', tipo: 'numero', dec: 2 }, { k: 'tasa_10', titulo: '% desde 10 años', tipo: 'numero', dec: 2 }, ACT], validar: (x) => (num(x.hasta) < num(x.desde) ? 'El capital «hasta» debe ser mayor que «desde»' : null) });
  cat('aho-penalizaciones', { titulo: 'Penalizaciones', icono: 'ti-alert-octagon', tabla: 'aho_penalizaciones', leer: lee('aho_penalizaciones'), extra: '', ayuda: 'Descuento por retirar un certificado antes de su vencimiento: se cobra el porcentaje del capital o el valor mínimo, el que sea mayor.', nuevo: (f) => ({ codigo: sig(f), nombre: 'NUEVA' }),
    campos: [COD, NOM, { k: 'porcentaje', titulo: '% del capital', tipo: 'numero', dec: 2 }, { k: 'valor_minimo', titulo: 'Valor mínimo Q', tipo: 'numero', dec: 2 }, ACT] });

  // ---------------- Parámetros y cuentas contables ----------------
  const PAR = [{ tipo: 'seccion', t: 'Mora y gastos administrativos' },
    { k: 'dias_gracia', t: 'Días de gracia después de la fecha de pago', tipo: 'num' }, { k: 'base_mora', t: 'La mora se calcula sobre', tipo: 'sel', op: [['SALDO DE CAPITAL', 'El saldo de capital del crédito'], ['CUOTA VENCIDA', 'El valor de la cuota vencida']], req: true }, { k: 'gasto_diario', t: 'Gastos administrativos por día de atraso Q', tipo: 'num', dec: 2 },
    { tipo: 'seccion', t: 'Recibos' }, { k: 'serie_ingresos', t: 'Serie de los recibos de ingresos', req: true }, { k: 'serie_egresos', t: 'Serie de los recibos de egresos', req: true },
    { tipo: 'seccion', t: 'Pago inicial del asociado' }, { k: 'aportacion_inicial', t: 'Aportación Q', tipo: 'num', dec: 2 }, { k: 'ahorro_inicial', t: 'Ahorro corriente Q', tipo: 'num', dec: 2 }, { k: 'cuota_ingreso', t: 'Cuota de ingreso Q', tipo: 'num', dec: 2 },
    { tipo: 'seccion', t: 'Ahorros' }, { k: 'minimo_certificado', t: 'Capital mínimo de un certificado Q', tipo: 'num', dec: 2 },
    { tipo: 'seccion', t: 'Contabilidad' }, { k: 'contabiliza_auto', t: 'Generar la partida al operar', tipo: 'sel', op: [['SI', 'Sí, en forma automática'], ['NO', 'No, se genera en Contabilización']], req: true }];
  const soloAdmin = (ctx) => (ctx.admin ? '' : ' Solo un administrador puede cambiarlos.');
  window.PANTALLAS['cre-parametros'] = (cont) => {
    let v = {};
    pantalla(cont, { titulo: 'Parámetros generales', icono: 'ti-adjustments', grupo: 'Créditos Cooperativa', filtros: (ctx) => ['', ctx.ed && ctx.admin ? boton('guardar', 'Guardar', 'ti-device-floppy', { p: 1 }) : ''],
      cargar: async (ctx) => { v = await dato(ctx.sb.from('cre_parametros').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle()) || { dias_gracia: 5, gasto_diario: 0, base_mora: 'SALDO DE CAPITAL', serie_ingresos: 'B', serie_egresos: 'E', aportacion_inicial: 0, ahorro_inicial: 0, cuota_ingreso: 0, contabiliza_auto: true, minimo_certificado: 0 }; },
      pintar: (ctx) => { if (typeof v.contabiliza_auto !== 'string') v.contabiliza_auto = v.contabiliza_auto === false ? 'NO' : 'SI'; ctx.pDet.innerHTML = `<div class="cre-panel cre-par"><p class="pr-guia">${icono('ti-info-circle')} Reglas que usan los créditos, los recibos y los ahorros de la empresa.${soloAdmin(ctx)}</p>${formulario(PAR, v, ctx.ed && ctx.admin)}</div>`; },
      cambio: (e) => tomar(e.target, PAR, v),
      accion: async (a, el, ctx) => {
        const m = revisar(PAR, v); if (m) return aviso(m); if (v.serie_ingresos === v.serie_egresos) return aviso('Las series de ingresos y egresos deben ser distintas');
        const d = Object.fromEntries(PAR.filter((c) => c.k).map((c) => [c.k, v[c.k]])); d.contabiliza_auto = v.contabiliza_auto === 'SI';
        await dato(v.id ? ctx.sb.from('cre_parametros').update(d).eq('id', v.id) : ctx.sb.from('cre_parametros').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, ...d }));
        aviso('Parámetros guardados'); await ctx.recargar();
      } });
  };
  const USO = { 'CARTERA DE CRÉDITOS': 'Capital prestado y recuperado', 'INTERESES GANADOS': 'Interés de las cuotas', MORA: 'Mora cobrada', 'GASTOS ADMINISTRATIVOS': 'Gastos administrativos cobrados', 'OTROS COBROS': 'Otros cobros de las cuotas y recibos', APORTACIONES: 'Aportaciones de los asociados', AHORROS: 'Depósitos y retiros de ahorro', 'AHORROS A PLAZO': 'Cuentas a plazo fijo; vacía usa la de Ahorros',
    'CUOTA DE INGRESO': 'Cuota de ingreso de asociados', 'INTERESES PAGADOS': 'Intereses pagados a certificados', PENALIZACIONES: 'Penalizaciones por retiro anticipado', CAJA: 'Lo recibido o pagado en efectivo', BANCO: 'Si la cuenta bancaria no tiene su cuenta contable', 'DESEMBOLSOS POR PAGAR': 'Líquido, comisión y honorarios aún no pagados', COMPENSACIONES: 'Descuentos hechos en el desembolso', 'RENTAS POR COBRAR': 'Lo facturado a los inquilinos de las propiedades', 'RENTAS GANADAS': 'Renta, mantenimiento y servicios de las propiedades', 'DEPÓSITOS DE INQUILINOS': 'Depósitos en garantía recibidos', 'IVA DE RENTAS': 'IVA de los contratos que lo incluyen' };
  window.PANTALLAS['cre-cuentas'] = (cont) => {
    let filas = [], ctas = [];
    pantalla(cont, { titulo: 'Cuentas contables', icono: 'ti-list-numbers', grupo: 'Créditos Cooperativa', filtros: (ctx) => ['', ctx.ed && ctx.admin ? BASE.replace('data-accion', 'data-a') : ''],
      cargar: async (ctx) => { [filas, ctas] = await Promise.all([deLoc(ctx, 'cre_cuentas', 'concepto'), ctx.cuentasContables()]); ctas = ctas.filter((c) => c.movimiento); },
      pintar: (ctx) => {
        ctx.pDet.innerHTML = `<div class="cre-panel"><p class="pr-guia">${icono('ti-info-circle')} Cuenta de movimiento que usa cada concepto al generar las partidas. Se guarda al elegirla.${soloAdmin(ctx)}</p><datalist id="cre-ctas">${ctas.map((c) => `<option value="${esc(c.codigo)} · ${esc(c.nombre)}">`).join('')}</datalist>
          <div class="cre-tabla cre-suelta"><table><thead><tr><th>Concepto</th><th>Para qué se usa</th><th>Cuenta contable</th></tr></thead><tbody>${filas.map((x) => { const c = ctas.find((y) => y.codigo === x.cuenta_codigo); return `<tr data-id="${x.id}"><td><b>${esc(x.concepto)}</b></td><td>${esc(USO[x.concepto] || '')}</td><td><input class="cre-in" list="cre-ctas" name="cuenta" aria-label="Cuenta de ${esc(x.concepto)}" placeholder="Escribe el código o el nombre" ${ctx.ed && ctx.admin ? '' : 'disabled'} value="${esc(x.cuenta_codigo ? `${x.cuenta_codigo}${c ? ` · ${c.nombre}` : ''}` : '')}"></td></tr>`; }).join('') || '<tr><td colspan="3" class="tk-vacio">Usa «Cargar catálogos base» para crear los conceptos.</td></tr>'}</tbody></table></div></div>`;
      },
      cambio: async (e, ctx) => {
        if (e.target.name !== 'cuenta') return; const id = Number(e.target.closest('tr').dataset.id), t = e.target.value.trim(), c = ctas.find((x) => x.codigo === t.split(' · ')[0].trim());
        if (t && !c) { aviso('Elige una cuenta de movimiento de la lista'); return ctx.pintar(); }
        const { error } = await ctx.sb.from('cre_cuentas').update({ cuenta_codigo: c?.codigo || null }).eq('id', id); if (error) return aviso(texto(error));
        filas.find((x) => x.id === id).cuenta_codigo = c?.codigo || null; ctx.pintar();
      },
      accion: async (a, el, ctx) => { await acciones.base(ctx); await ctx.recargar(); } });
  };
})();
