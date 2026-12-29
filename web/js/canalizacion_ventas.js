// Canalización Clientes: cotizaciones y facturas del Financiero ligadas a las negociaciones, y cobros con enlace de pago.
// Las facturas solo se consultan: se emiten en el Financiero. El enlace de pago lo genera la pasarela o el banco de la empresa.
(function () {
  const C = window.CAN, { S, sb, $, esc, num, Q, hoy, fecha, suma, icono, boton, ok, vacio, aviso, intentar, formulario, guardarEn, de, empresa } = C;
  const EC = { BORRADOR: ['c-pizarra', 'Borrador'], ENVIADA: ['c-azul', 'Enviada'], ACEPTADA: ['c-verde', 'Aceptada'], RECHAZADA: ['c-rojo', 'Rechazada'], CONVERTIDA: ['c-violeta', 'Convertida en venta'], ANULADA: ['c-pizarra', 'Anulada'] };
  const EP = { PENDIENTE: ['c-ambar', 'Pendiente'], ENVIADO: ['c-azul', 'Enviado'], PAGADO: ['c-verde', 'Pagado'], ANULADO: ['c-pizarra', 'Anulado'] };
  const et = (m, k) => `<span class="et ${m[k]?.[0] || ''}">${m[k]?.[1] || esc(k)}</span>`;
  const mas = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const F = { cot: '', fac: '', desde: `${hoy().slice(0, 4)}-01-01`, hasta: hoy(), cob: '' };
  let docs = [], cots = [], facs = [], cobros = [], cat = null;
  const CC = 'id, numero, fecha, vence, nombre, nit, telefono, correo, estado, total', CF = 'id, numero, numero_dte, fecha_emision, nombre, nit, estado, total, saldo';
  C.limpiar = () => { docs = []; cots = []; facs = []; cobros = []; cat = null; };
  const leer = async (fn) => { const loc = S.loc; const r = await fn(); return loc === S.loc ? r : null; };
  const tratoDe = (k, id) => { const d = docs.find((x) => x[k] === id); return d && de('tratos', d.trato_id); };
  const tituloTrato = (t) => (t ? boton('ficha', 'external-link', t.titulo, { id: t.id }, 'chico') : '');

  // ---------- Cotizaciones ----------
  async function pantCotizaciones() {
    const r = await leer(() => Promise.all([sb.from('cotizaciones_venta').select(CC).eq('localidad_id', S.loc).order('id', { ascending: false }), sb.from('can_documentos').select('*').eq('localidad_id', S.loc).order('id')])); if (!r || C.ruta() !== 'cotizaciones') return;
    cots = ok(r[0]); docs = ok(r[1]); const b = F.cot.toLowerCase(), xs = cots.filter((c) => !b || `${c.numero} ${c.nombre} ${c.nit} ${EC[c.estado]?.[1]}`.toLowerCase().includes(b));
    $('vista').innerHTML = `<div class="titulo"><h1>Cotizaciones</h1><span class="suave">${xs.length} · ${Q(suma(xs.filter((c) => c.estado !== 'ANULADA'), (c) => c.total))}</span><span class="sep"></span><input type="search" data-f="cot" value="${esc(F.cot)}" placeholder="Número, cliente o estado" aria-label="Buscar cotización"></div>
      ${xs.length ? `<div class="tabla tarj"><table><thead><tr><th>No.</th><th>Fecha</th><th>Válida hasta</th><th>Cliente</th><th>Negociación</th><th>Estado</th><th class="n">Total</th><th></th></tr></thead><tbody>${xs.map((c) => { const t = tratoDe('cotizacion_id', c.id); return `<tr><td>${c.numero}</td><td>${fecha(c.fecha)}</td><td data-t="Válida hasta">${fecha(c.vence)}</td><td><b>${esc(c.nombre)}</b><small>${esc(c.nit || '')}</small></td><td>${tituloTrato(t)}</td><td>${et(EC, c.estado)}</td><td class="n" data-t="Total">${Q(c.total)}</td><td>${accCot(c, t)}</td></tr>`; }).join('')}</tbody></table></div>` : vacio('file-invoice', b ? 'Ninguna cotización coincide.' : 'Las cotizaciones se crean desde una negociación con el botón «Cotizar».')}`;
  }
  const accCot = (c, t) => `<div class="acc">${boton('cot-ver', 'printer', 'Imprimir', { id: c.id }, 'chico')}${S.editar && t && ['BORRADOR', 'ENVIADA'].includes(c.estado) ? boton('cotizar', 'pencil', 'Editar', { trato: t.id, id: c.id }, 'chico') : ''}${S.editar && ['BORRADOR', 'ENVIADA'].includes(c.estado) ? boton('cot-estado', 'refresh', 'Estado', { id: c.id }, 'chico') : ''}</div>`;
  async function catalogo() {
    if (cat) return; const loc = S.loc;
    const [p, pp] = (await Promise.all([sb.from('productos').select('id, codigo, codigo_producto, nombre, estado').eq('localidad_id', loc).order('nombre').order('id'), sb.from('producto_precios').select('producto_id, precio').eq('localidad_id', loc).order('producto_id').order('tipo_precio_id')])).map(ok);
    const pre = new Map(); pp.forEach((x) => { if (!pre.has(x.producto_id)) pre.set(x.producto_id, num(x.precio)); });
    if (loc === S.loc) cat = new Map(p.filter((x) => x.estado !== 'INACTIVO').map((x) => [`${x.nombre} — ${x.codigo_producto || x.codigo}`, { ...x, precio: pre.get(x.id) || 0 }]));
  }
  async function cotizar(t, id) {
    await catalogo(); if (!cat) return;
    const [c, ls] = id ? (await Promise.all([sb.from('cotizaciones_venta').select('*').eq('id', id).single(), sb.from('cotizacion_venta_lineas').select('*').eq('cotizacion_id', id).order('linea')])).map(ok) : [null, []];
    const cl = t.cliente_id ? ok(await sb.from('clientes').select('id, codigo, nombre, documento, telefono, correo, direccion').eq('id', t.cliente_id).maybeSingle()) : null;
    const k = de('contactos', t.contacto_id), m = de('companias', t.compania_id), porId = new Map([...cat].map(([n, x]) => [x.id, n]));
    let L = ls.length ? ls.map((l) => ({ txt: porId.get(l.producto_id) || l.descripcion, cantidad: num(l.cantidad), precio: num(l.precio), desc: num(l.descuento_pct) })) : [{ txt: '', cantidad: 1, precio: t.valor || 0, desc: 0 }];
    const tl = (l) => Math.round(l.cantidad * l.precio * (1 - l.desc / 100) * 100) / 100;
    const fila = (l, i) => `<tr><td><input data-i="${i}" data-k="txt" list="l-prod" value="${esc(l.txt)}" aria-label="Producto o servicio"></td><td><input type="number" min="0" step="any" data-i="${i}" data-k="cantidad" value="${l.cantidad}" aria-label="Cantidad"></td><td><input type="number" min="0" step="0.01" data-i="${i}" data-k="precio" value="${l.precio}" aria-label="Precio"></td><td><input type="number" min="0" max="100" step="0.01" data-i="${i}" data-k="desc" value="${l.desc}" aria-label="Descuento %"></td><td class="n" data-tl>${Q(tl(l))}</td><td><button type="button" class="b chico icono" data-quitar="${i}" aria-label="Quitar línea">${icono('trash')}</button></td></tr>`;
    formulario({
      titulo: c ? `Cotización ${c.numero}` : 'Nueva cotización', boton: 'Guardar cotización', ancho: true,
      campos: [{ n: 'nombre', t: 'Cliente', v: c?.nombre || cl?.nombre || m?.nombre || k?.nombre, req: true }, { n: 'nit', t: 'NIT', v: c?.nit || cl?.documento || m?.nit || 'CF' }, { n: 'contacto', t: 'Atención', v: c?.contacto || k?.nombre }, { n: 'telefono', t: 'Teléfono', v: c?.telefono || k?.telefono || cl?.telefono }, { n: 'correo', t: 'Correo', tipo: 'correo', v: c?.correo || k?.correo || cl?.correo }, { n: 'direccion', t: 'Dirección', v: c?.direccion || cl?.direccion || m?.direccion }, { n: 'fecha', t: 'Fecha', tipo: 'fecha', v: c?.fecha || hoy(), req: true }, { n: 'vence', t: 'Válida hasta', tipo: 'fecha', v: c?.vence || mas(hoy(), 15), req: true }, { n: 'condiciones', t: 'Condiciones', tipo: 'area', filas: 2, v: c ? c.condiciones : 'Precios en quetzales, IVA incluido.' }],
      extra: `<div class="tabla"><table><thead><tr><th style="min-width:230px">Producto o servicio</th><th style="min-width:86px">Cantidad</th><th style="min-width:110px">Precio</th><th style="min-width:86px">Desc. %</th><th class="n">Total</th><th></th></tr></thead><tbody id="cot-l"></tbody></table></div><div class="botones"><button type="button" class="b chico" id="cot-mas">${icono('plus')} Agregar línea</button><span style="margin-left:auto"><b id="cot-t"></b></span></div><datalist id="l-prod">${[...cat.keys()].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`,
      alAbrir: (f) => {
        const total = () => { $('cot-t').textContent = `Total ${Q(suma(L, tl))}`; }, pintar = () => { $('cot-l').innerHTML = L.map(fila).join(''); total(); }; pintar();
        $('cot-mas').onclick = () => { L.push({ txt: '', cantidad: 1, precio: 0, desc: 0 }); pintar(); };
        $('cot-l').onclick = (e) => { const b = e.target.closest('[data-quitar]'); if (!b) return; L.splice(b.dataset.quitar, 1); if (!L.length) L.push({ txt: '', cantidad: 1, precio: 0, desc: 0 }); pintar(); };
        $('cot-l').oninput = (e) => { const x = e.target, l = L[x.dataset.i], tr = x.closest('tr'); l[x.dataset.k] = x.dataset.k === 'txt' ? x.value : num(x.value); if (x.dataset.k === 'txt' && cat.has(x.value)) { l.precio = cat.get(x.value).precio; tr.querySelector('[data-k=precio]').value = l.precio; } tr.querySelector('[data-tl]').textContent = Q(tl(l)); total(); };
      },
      guardar: async (v) => {
        const xs = L.filter((l) => l.txt.trim()); if (!xs.length) throw new Error('Agrega al menos un producto o servicio.'); if (xs.some((l) => !(l.cantidad > 0))) throw new Error('Cada línea necesita una cantidad mayor que cero.'); if (v.vence < v.fecha) throw new Error('La vigencia no puede terminar antes de la fecha.');
        ok(await sb.rpc('can_cotizar', { p_trato: t.id, p: { id: c?.id || null, ...v, observaciones: c?.observaciones || null, vendedor_id: c?.vendedor_id || null, cliente_id: cl?.id || null, cliente_codigo: cl ? String(cl.codigo) : null, lineas: xs.map((l) => { const p = cat.get(l.txt); return { producto_id: p?.id || null, producto_codigo: p ? String(p.codigo_producto || p.codigo) : null, descripcion: p?.nombre || l.txt.trim(), cantidad: l.cantidad, precio: l.precio, descuento_pct: l.desc }; }) } }));
        await C.cargar('tratos'); aviso('Cotización guardada'); C.rutear(); C.abrirFicha(t.id);
      }
    });
  }
  async function imprimir(id) {
    const v = window.open('', '_blank'); if (!v) return aviso('Permite las ventanas emergentes para imprimir');
    try {
      const [c, ls] = (await Promise.all([sb.from('cotizaciones_venta').select('*').eq('id', id).single(), sb.from('cotizacion_venta_lineas').select('*').eq('cotizacion_id', id).order('linea')])).map(ok), e = empresa(), d = (t, x) => (x ? `<p><b>${t}:</b> ${esc(x)}</p>` : '');
      v.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cotización ${c.numero}</title><style>body{font:13px/1.45 Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0}p{margin:2px 0}.g{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;margin:16px 0}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ccc;padding:6px;text-align:left}.n{text-align:right;white-space:nowrap}.to td{font-weight:bold;border-top:2px solid #111}.c{white-space:pre-line;margin-top:14px}</style></head><body><h1>${esc(e.nombre_comercial)}</h1><p>${esc([e.nit && `NIT ${e.nit}`, e.direccion, e.telefonos].filter(Boolean).join(' · '))}</p><h2>Cotización No. ${c.numero}</h2><p>Fecha: ${fecha(c.fecha)} · Válida hasta: ${fecha(c.vence)}</p><div class="g"><div>${d('Cliente', c.nombre)}${d('NIT', c.nit)}${d('Dirección', c.direccion)}</div><div>${d('Atención', c.contacto)}${d('Teléfono', c.telefono)}${d('Correo', c.correo)}</div></div><table><thead><tr><th>Descripción</th><th class="n">Cantidad</th><th class="n">Precio</th><th class="n">Desc. %</th><th class="n">Total</th></tr></thead><tbody>${ls.map((l) => `<tr><td>${esc(l.descripcion)}</td><td class="n">${num(l.cantidad)}</td><td class="n">${Q(l.precio)}</td><td class="n">${num(l.descuento_pct) || ''}</td><td class="n">${Q(l.total)}</td></tr>`).join('')}<tr class="to"><td colspan="4">Total</td><td class="n">${Q(c.total)}</td></tr></tbody></table>${c.condiciones ? `<div class="c">${esc(c.condiciones)}</div>` : ''}${c.observaciones ? `<div class="c">${esc(c.observaciones)}</div>` : ''}</body></html>`);
      v.document.close(); setTimeout(() => v.print(), 300);
    } catch (e) { v.close(); throw e; }
  }

  // ---------- Facturas (solo consulta) ----------
  async function pantFacturas() {
    const r = await leer(() => Promise.all([sb.from('facturas_venta').select(CF).eq('localidad_id', S.loc).gte('fecha_emision', F.desde).lte('fecha_emision', `${F.hasta}T23:59:59`).order('fecha_emision', { ascending: false }).order('id', { ascending: false }), sb.from('can_documentos').select('*').eq('localidad_id', S.loc).order('id')])); if (!r || C.ruta() !== 'facturas') return;
    facs = ok(r[0]); docs = ok(r[1]); const b = F.fac.toLowerCase(), xs = facs.filter((f) => !b || `${f.numero} ${f.numero_dte} ${f.nombre} ${f.nit}`.toLowerCase().includes(b)), v = xs.filter((f) => f.estado !== 'ANULADA'), ver = xs.slice(0, 300);
    $('vista').innerHTML = `<div class="titulo"><h1>Facturas</h1><span class="suave">${v.length} vigentes · ${Q(suma(v, (f) => f.total))} · por cobrar ${Q(suma(v, (f) => f.saldo))}</span><span class="sep"></span><input type="date" data-f="desde" value="${F.desde}" aria-label="Desde"><input type="date" data-f="hasta" value="${F.hasta}" aria-label="Hasta"><input type="search" data-f="fac" value="${esc(F.fac)}" placeholder="Número o cliente" aria-label="Buscar factura"></div>
      <p class="suave">Las facturas se emiten en el Financiero; aquí se consultan y se ligan a una negociación.${xs.length > 300 ? ` Se muestran las 300 más recientes de ${xs.length}: usa el buscador o las fechas para ver las demás.` : ''}</p>
      ${xs.length ? `<div class="tabla tarj"><table><thead><tr><th>Factura</th><th>Fecha</th><th>Cliente</th><th>Estado</th><th class="n">Total</th><th class="n">Saldo</th><th>Negociación</th></tr></thead><tbody>${ver.map((f) => { const t = tratoDe('factura_id', f.id); return `<tr><td>${esc(f.numero_dte || f.numero)}</td><td>${fecha(f.fecha_emision)}</td><td><b>${esc(f.nombre)}</b><small>${esc(f.nit || '')}</small></td><td><span class="et ${f.estado === 'ANULADA' ? 'c-rojo' : num(f.saldo) > 0 ? 'c-ambar' : 'c-verde'}">${f.estado === 'ANULADA' ? 'Anulada' : num(f.saldo) > 0 ? 'Por cobrar' : 'Pagada'}</span></td><td class="n" data-t="Total">${Q(f.total)}</td><td class="n" data-t="Saldo">${Q(f.saldo)}</td><td>${t ? tituloTrato(t) : S.editar && f.estado !== 'ANULADA' ? boton('fac-ligar', 'link', 'Ligar', { id: f.id }, 'chico') : ''}</td></tr>`; }).join('')}</tbody></table></div>` : vacio('receipt', 'No hay facturas con esas fechas o ese texto.')}`;
  }

  // ---------- Cobros con enlace ----------
  async function pantCobros() {
    const r = await leer(() => sb.from('can_cobros').select('*').eq('localidad_id', S.loc).order('id', { ascending: false })); if (!r || C.ruta() !== 'cobros') return;
    cobros = ok(r); const b = F.cob.toLowerCase(), xs = cobros.filter((c) => !b || `${c.numero} ${c.concepto} ${de('contactos', c.contacto_id)?.nombre} ${EP[c.estado][1]}`.toLowerCase().includes(b)), ab = cobros.filter((c) => ['PENDIENTE', 'ENVIADO'].includes(c.estado));
    $('vista').innerHTML = `<div class="titulo"><h1>Pagos en línea</h1><span class="suave">${ab.length} por cobrar · ${Q(suma(ab, (c) => c.monto))}</span><span class="sep"></span><input type="search" data-f="cob" value="${esc(F.cob)}" placeholder="Concepto, contacto o estado" aria-label="Buscar cobro">${S.editar ? boton('nuevo-cobro', 'plus', 'Nuevo cobro', {}, 'primario') : ''}</div>
      <p class="suave">Pega el enlace de pago que genera tu banco o pasarela y envíalo por WhatsApp o correo. El pago se confirma a mano; el recibo se registra en el Financiero.</p>
      ${xs.length ? `<div class="tabla tarj">${tablaCobros(xs)}</div>` : vacio('credit-card', b ? 'Ningún cobro coincide.' : 'Todavía no hay cobros.')}`;
  }
  const tablaCobros = (xs) => `<table><thead><tr><th>No.</th><th>Concepto</th><th>Contacto</th><th>Vence</th><th>Estado</th><th class="n">Monto</th><th></th></tr></thead><tbody>${xs.map((c) => { const k = de('contactos', c.contacto_id), ab = ['PENDIENTE', 'ENVIADO'].includes(c.estado); return `<tr><td>${c.numero}</td><td><b>${esc(c.concepto)}</b><small>${esc(de('tratos', c.trato_id)?.titulo || '')}</small></td><td>${esc(k?.nombre || '')}</td><td data-t="Vence">${c.vence ? `<span class="${ab && c.vence < hoy() ? 'error' : ''}">${fecha(c.vence)}</span>` : ''}</td><td>${et(EP, c.estado)}${c.estado === 'PAGADO' ? `<small>${fecha(c.pagado_en)} · ${esc([c.medio, c.referencia].filter(Boolean).join(' · '))}</small>` : ''}</td><td class="n" data-t="Monto">${Q(c.monto)}</td><td><div class="acc">${c.enlace ? boton('cob-copiar', 'copy', 'Copiar enlace', { id: c.id }, 'chico') : ''}${S.editar && ab ? (k ? boton('cob-enviar', 'send', 'Enviar', { id: c.id }, 'chico') : '') + boton('cob-pagar', 'check', 'Pagado', { id: c.id }, 'chico') + boton('nuevo-cobro', 'pencil', 'Editar', { id: c.id }, 'chico') + boton('cob-anular', 'ban', 'Anular', { id: c.id }, 'chico peligro') : ''}</div></td></tr>`; }).join('')}</tbody></table>`;
  const cobroDe = async (id) => cobros.find((c) => String(c.id) === String(id)) || ok(await sb.from('can_cobros').select('*').eq('id', id).single());
  const refrescar = () => { cobros = []; C.rutear(); C.refrescarFicha?.(); };
  function editarCobro(c, t) {
    formulario({
      titulo: c ? `Editar cobro ${c.numero}` : 'Nuevo cobro', campos: [{ n: 'concepto', t: 'Concepto', v: c?.concepto || t?.titulo, req: true, todo: true, max: 200 }, { n: 'monto', t: 'Monto (Q)', tipo: 'numero', v: c?.monto || t?.valor || '', req: true }, { n: 'vence', t: 'Vence', tipo: 'fecha', v: c?.vence }, { n: 'contacto_id', t: 'Contacto', tipo: 'lista', ops: C.ops.contactos(), v: c?.contacto_id || t?.contacto_id, todo: true }, { n: 'enlace', t: 'Enlace de pago (https://…)', tipo: 'url', v: c?.enlace, todo: true }],
      guardar: async (v) => { await guardarEn('can_cobros', c ? v : { ...v, trato_id: t?.id || null }, c?.id); aviso('Cobro guardado'); refrescar(); }
    });
  }

  // ---------- Documentos dentro de la ficha ----------
  C.documentosFicha = async (t, z) => {
    C.refrescarFicha = () => { if (!$('ficha').hidden) C.abrirFicha(t.id); };
    await intentar(async () => {
      const [ds, cb] = (await Promise.all([sb.from('can_documentos').select('*').eq('trato_id', t.id).order('id'), sb.from('can_cobros').select('*').eq('trato_id', t.id).order('id', { ascending: false })])).map(ok), ic = ds.map((d) => d.cotizacion_id).filter(Boolean), fi = ds.map((d) => d.factura_id).filter(Boolean);
      const [cs, fs] = (await Promise.all([ic.length ? sb.from('cotizaciones_venta').select(CC).in('id', ic).order('id', { ascending: false }) : { data: [] }, fi.length ? sb.from('facturas_venta').select(CF).in('id', fi).order('id', { ascending: false }) : { data: [] }])).map(ok); if (!z.isConnected) return;
      cots = [...cs, ...cots.filter((x) => !ic.includes(x.id))]; cobros = [...cb, ...cobros.filter((x) => !cb.some((y) => y.id === x.id))];
      z.innerHTML = `<section class="panel"><h2>Cotizaciones, facturas y cobros ${S.editar ? `<span class="botones">${t.cliente_id ? '<span class="et c-verde">Cliente del Financiero</span>' : boton('crear-cliente', 'user-check', 'Pasar a clientes', { id: t.id }, 'chico')}${boton('fac-buscar', 'link', 'Ligar factura', { id: t.id }, 'chico')}</span>` : ''}</h2><div class="lista-act">
        ${cs.map((c) => `<div class="act"><div><b>Cotización ${c.numero}</b> ${et(EC, c.estado)}<small>${fecha(c.fecha)} · ${Q(c.total)}</small></div>${accCot(c, t)}</div>`).join('')}
        ${fs.map((f) => `<div class="act"><div><b>Factura ${esc(f.numero_dte || f.numero)}</b> ${f.estado === 'ANULADA' ? '<span class="et c-rojo">Anulada</span>' : ''}<small>${fecha(f.fecha_emision)} · ${Q(f.total)} · saldo ${Q(f.saldo)}</small></div>${S.editar ? boton('fac-quitar', 'link-off', 'Desligar', { id: f.id, trato: t.id }, 'chico') : ''}</div>`).join('')}
        ${cb.length ? `<div class="tabla tarj">${tablaCobros(cb)}</div>` : ''}${!cs.length && !fs.length && !cb.length ? '<p class="suave">Todavía no hay documentos en esta negociación.</p>' : ''}</div></section>`;
    });
  };

  Object.assign(C.FILTRO, { cot: (v) => { F.cot = v; }, fac: (v) => { F.fac = v; }, cob: (v) => { F.cob = v; }, desde: (v) => { if (v) F.desde = v; }, hasta: (v) => { if (v) F.hasta = v; } });
  Object.assign(C.PANT, { cotizaciones: pantCotizaciones, facturas: pantFacturas, cobros: pantCobros });
  Object.assign(C.ACC, {
    cotizar: (d) => intentar(() => cotizar(de('tratos', d.trato), d.id && Number(d.id))), 'cot-ver': (d) => intentar(() => imprimir(Number(d.id))),
    'cot-estado': (d) => { const c = cots.find((x) => String(x.id) === d.id); formulario({ titulo: `Estado de la cotización ${c.numero}`, campos: [{ n: 'e', t: 'Nuevo estado', tipo: 'lista', req: true, ops: Object.entries(EC).filter(([k]) => ['ENVIADA', 'ACEPTADA', 'RECHAZADA', 'ANULADA'].includes(k) && k !== c.estado).map(([k, x]) => [k, x[1]]), todo: true }, { n: 'm', t: 'Motivo (si se rechaza o anula)', tipo: 'area', filas: 2 }], guardar: async (v) => { if (['RECHAZADA', 'ANULADA'].includes(v.e) && !v.m) throw new Error('Escribe el motivo.'); ok(await sb.rpc('cotizacion_estado', { p_id: c.id, p_estado: v.e, p_motivo: v.m })); aviso('Estado actualizado'); C.rutear(); C.refrescarFicha?.(); } }); },
    'crear-cliente': (d) => { const t = de('tratos', d.id), m = de('companias', t.compania_id); formulario({ titulo: 'Pasar a clientes del Financiero', boton: 'Pasar a clientes', campos: [{ tipo: 'nota', t: 'Si ya existe un cliente con ese NIT, se enlaza; si no, se crea en el catálogo de la empresa.' }, { n: 'nit', t: 'NIT o CF', v: m?.nit || 'CF', req: true, todo: true }], guardar: async (v) => { ok(await sb.rpc('can_cliente', { p_trato: t.id, p_documento: v.nit })); await C.cargar('tratos', 'companias', 'contactos'); aviso('Cliente listo en el Financiero'); C.abrirFicha(t.id); } }); },
    'fac-ligar': (d) => formulario({ titulo: 'Ligar factura a una negociación', boton: 'Ligar', campos: [{ n: 't', t: 'Negociación', tipo: 'lista', req: true, todo: true, ops: S.tratos.filter((t) => t.tipo === 'NEGOCIO').map((t) => [t.id, `${t.numero} · ${t.titulo}`]) }], guardar: async (v) => { ok(await sb.rpc('can_factura_ligar', { p_trato: Number(v.t), p_factura: Number(d.id) })); aviso('Factura ligada'); C.rutear(); } }),
    'fac-buscar': (d) => formulario({ titulo: 'Ligar factura', boton: 'Ligar', campos: [{ n: 'n', t: 'Número de factura o de DTE', req: true, todo: true }], guardar: async (v) => {
      const n = v.n.replace(/[^\w-]/g, ''), xs = ok(await sb.from('facturas_venta').select('id, nombre, fecha_emision').eq('localidad_id', S.loc).or(`numero_dte.eq.${n}${/^\d{1,9}$/.test(n) ? `,numero.eq.${n}` : ''}`).limit(3)); if (!xs.length) throw new Error('No hay una factura con ese número en esta empresa.'); if (xs.length > 1) throw new Error('Hay varias facturas con ese número: lígala desde la pantalla Facturas.');
      ok(await sb.rpc('can_factura_ligar', { p_trato: Number(d.id), p_factura: xs[0].id })); aviso(`Factura de ${xs[0].nombre} ligada`); C.abrirFicha(d.id); } }),
    'fac-quitar': (d) => intentar(async () => { ok(await sb.rpc('can_factura_ligar', { p_trato: Number(d.trato), p_factura: Number(d.id), p_quitar: true })); aviso('Factura desligada'); C.abrirFicha(d.trato); }),
    'nuevo-cobro': (d) => intentar(async () => editarCobro(d.id ? await cobroDe(d.id) : null, d.trato && de('tratos', d.trato))),
    'cob-copiar': (d) => intentar(async () => { await navigator.clipboard.writeText((await cobroDe(d.id)).enlace); aviso('Enlace copiado'); }),
    'cob-enviar': (d) => intentar(async () => {
      const c = await cobroDe(d.id), k = de('contactos', c.contacto_id), cs = [['WHATSAPP', 'WhatsApp'], ['CORREO', 'Correo']].filter(([x]) => C.puedeCanal(x, k)); if (!cs.length) return aviso('El contacto no tiene teléfono ni correo');
      formulario({ titulo: `Enviar cobro ${c.numero}`, boton: 'Abrir y registrar', campos: [{ n: 'canal', t: 'Canal', tipo: 'lista', req: true, ops: cs, todo: true }, { n: 'texto', t: 'Mensaje', tipo: 'area', filas: 6, req: true, v: `Hola ${k.nombre}, le saluda ${empresa().nombre_comercial}.\nLe comparto el cobro por ${c.concepto}: ${Q(c.monto)}${c.vence ? `, con vencimiento el ${fecha(c.vence)}` : ''}.${c.enlace ? `\nPuede pagar aquí: ${c.enlace}` : ''}` }], guardar: async (v) => { C.abrirCanal(v.canal, k, v.texto, `Cobro ${c.numero} · ${empresa().nombre_comercial}`); await guardarEn('can_conversaciones', { contacto_id: k.id, trato_id: c.trato_id, canal: v.canal, direccion: 'SALIENTE', texto: v.texto }); await guardarEn('can_cobros', { estado: 'ENVIADO' }, c.id); aviso('Envío registrado'); refrescar(); } });
    }),
    'cob-pagar': (d) => intentar(async () => { const c = await cobroDe(d.id); formulario({ titulo: `Cobro ${c.numero} pagado`, boton: 'Confirmar pago', campos: [{ tipo: 'nota', t: `${c.concepto} · ${Q(c.monto)}` }, { n: 'pagado_en', t: 'Fecha', tipo: 'fecha', v: hoy(), req: true }, { n: 'medio', t: 'Medio', tipo: 'lista', req: true, ops: ['Tarjeta', 'Transferencia', 'Depósito', 'Efectivo', 'Cheque'].map((x) => [x, x]) }, { n: 'referencia', t: 'Referencia o autorización', todo: true }], guardar: async (v) => { await guardarEn('can_cobros', { ...v, estado: 'PAGADO' }, c.id); aviso('Pago registrado'); refrescar(); } }); }),
    'cob-anular': (d) => intentar(async () => { const c = await cobroDe(d.id); C.confirmar(`Anular cobro ${c.numero}`, `${c.concepto} · ${Q(c.monto)}. Si ya enviaste el enlace, desactívalo también en tu banco o pasarela.`, 'Anular', async () => { await guardarEn('can_cobros', { estado: 'ANULADO' }, c.id); aviso('Cobro anulado'); refrescar(); }); })
  });
})();
