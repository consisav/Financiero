// Canalización Clientes: lo que viene del Financiero (scripts 718 y 719). Compañías con lo que compran y deben, ficha con
// facturas, recibos, notas, cotizaciones, ventas, envíos, pedidos y proyectos, catálogo con existencias e informes.
(function () {
  const C = window.CAN, { S, sb, $, esc, num, Q, hoy, fecha, suma, icono, boton, ok, vacio, aviso, intentar, formulario, guardarEn, de } = C;
  const TOPE = 300, F = { com: '', orden: 'nombre', solo: '', cat: '', desde: `${hoy().slice(0, 4)}-01-01`, hasta: hoy() };
  let res = null, vista = 'resumen', ver = null, cat = [], fac = null, inf = null;
  const aqui = (r, loc) => loc === S.loc && C.ruta() === r;
  const cant = (v) => num(v).toLocaleString('es-GT', { maximumFractionDigits: 2 });
  const mes = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('es-GT', { month: 'short', year: '2-digit' });
  const barras = (xs, val, tx) => { const m = Math.max(1, ...xs.map(val)); return xs.map((x) => `<div class="barra" title="${esc(x.n)}: ${esc(tx(x))}"><span>${esc(x.n)}</span><span><i style="width:${(Math.max(0, val(x)) / m) * 100}%"></i></span><span>${esc(tx(x))}</span></div>`).join('') || '<p class="suave">Sin datos en el período.</p>'; };
  C.nomCliente = (x) => { const m = x.cliente_id && S.companias.find((c) => c.cliente_id === x.cliente_id); return m ? `<a href="#/companias/${m.id}">${esc(x.nombre)}</a>` : esc(x.nombre); };

  // Abre una pantalla del Financiero en la misma empresa. El Financiero trabaja con una empresa activa: si es otra, se cambia.
  async function abrirFinanciero(ruta) {
    const v = window.open('', '_blank'); if (!v) return aviso('Permite las ventanas emergentes para abrir el Financiero');
    try {
      if (S.perfil.localidad_id !== S.loc) { ok(await sb.rpc('cambiar_empresa_activa', { p_localidad: S.loc })); S.perfil.localidad_id = S.loc; aviso(`El Financiero quedó conectado a ${C.empresa().nombre_comercial}`); }
      try { v.sessionStorage.setItem('fin.empresa_elegida', String(S.loc)); } catch (_) { /* sin almacenamiento */ }
      v.location.href = new URL(`index.html#/${ruta}`, location.href).href;
    } catch (e) { v.close(); throw e; }
  }

  // ---------- Compañías ----------
  async function pantCompanias() {
    const id = C.rutaId(); if (id && de('companias', id)) return pantFicha(de('companias', id));
    const loc = S.loc; if (!res || res.loc !== loc) { const r = ok(await sb.rpc('can_clientes_resumen', { p_loc: loc })) || {}; if (!aqui('companias', loc) || C.rutaId()) return; res = { loc, r }; }
    const b = F.com.toLowerCase(), r = (c) => res.r[c.id] || [0, 0, 0, 0, null], ab = new Map(); S.tratos.forEach((t) => { if (t.estado === 'ABIERTO' && t.compania_id) ab.set(t.compania_id, (ab.get(t.compania_id) || 0) + num(t.valor)); });
    const xs = S.companias.filter((c) => c.activo && (!b || `${c.nombre} ${c.nit || ''} ${c.giro || ''}`.toLowerCase().includes(b)) && (!F.solo || (F.solo === 'clientes' ? c.cliente_id : F.solo === 'nuevas' ? !c.cliente_id : F.solo === 'saldo' ? num(r(c)[2]) > 0 : num(r(c)[3]) > 0)));
    const o = { compras: 1, saldo: 2, vencido: 3 }[F.orden]; if (o) xs.sort((x, y) => num(r(y)[o]) - num(r(x)[o])); if (F.orden === 'ultima') xs.sort((x, y) => String(r(y)[4] || '').localeCompare(String(r(x)[4] || '')));
    const sel = (k, t, ops) => `<select data-f="${k}" aria-label="${t}">${ops.map(([v, n]) => `<option value="${v}" ${v === F[k === 'com-solo' ? 'solo' : 'orden'] ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    $('vista').innerHTML = `<div class="titulo"><h1>Compañías</h1><span class="suave">${xs.length} · por cobrar ${Q(suma(xs, (c) => r(c)[2]))} · vencido ${Q(suma(xs, (c) => r(c)[3]))}</span><span class="sep"></span>
      ${sel('com-solo', 'Mostrar', [['', 'Todas'], ['clientes', 'Clientes del Financiero'], ['nuevas', 'Todavía no son clientes'], ['saldo', 'Con saldo'], ['vencido', 'Con saldo vencido']])}${sel('com-orden', 'Ordenar', [['nombre', 'Por nombre'], ['compras', 'Por compras'], ['saldo', 'Por saldo'], ['vencido', 'Por vencido'], ['ultima', 'Por última compra']])}
      <input type="search" data-f="com" value="${esc(F.com)}" placeholder="Nombre, NIT o giro" aria-label="Buscar compañía">${boton('com-csv', 'download', 'Exportar')}${S.editar ? boton('com-facturados', 'user-search', 'Compradores sin registrar') + boton('editar-com', 'building-plus', 'Nueva compañía', {}, 'primario') : ''}</div>
      ${xs.length > TOPE ? `<p class="suave">Se muestran ${TOPE} de ${xs.length}: usa el buscador o los filtros para ver las demás.</p>` : ''}
      ${xs.length ? `<div class="tabla tarj"><table><thead><tr><th>Compañía</th><th>NIT</th><th>Teléfono</th><th class="n">Facturas</th><th class="n">Compras</th><th class="n">Saldo</th><th class="n">Vencido</th><th>Última compra</th><th class="n">Negociaciones abiertas</th></tr></thead><tbody>${xs.slice(0, TOPE).map((c) => { const x = r(c); return `<tr data-a="ver-com" data-id="${c.id}"><td><b>${esc(c.nombre)}</b><small>${c.cliente_id ? 'Cliente del Financiero' : 'Todavía no es cliente'}${c.giro ? ` · ${esc(c.giro)}` : ''}</small></td><td data-t="NIT">${esc(c.nit || '')}</td><td>${esc(c.telefono || '')}</td><td class="n" data-t="Facturas">${x[0] || ''}</td><td class="n" data-t="Compras">${num(x[1]) ? Q(x[1]) : ''}</td><td class="n" data-t="Saldo">${num(x[2]) ? Q(x[2]) : ''}</td><td class="n" data-t="Vencido">${num(x[3]) ? `<span class="error">${Q(x[3])}</span>` : ''}</td><td data-t="Última compra">${fecha(x[4])}</td><td class="n" data-t="Abierto">${ab.has(c.id) ? Q(ab.get(c.id)) : ''}</td></tr>`; }).join('')}</tbody></table></div>` : vacio('building', b || F.solo ? 'Ninguna compañía coincide.' : 'Aquí estarán las empresas a las que les vendes. Los clientes del Financiero aparecen solos.')}`;
  }

  // ---------- Ficha de la compañía ----------
  const lista = (xs, cab, fila, nada) => (xs.length ? `<div class="tabla tarj"><table><thead><tr>${cab.map((c) => `<th ${c.startsWith('#') ? 'class="n"' : ''}>${c.replace('#', '')}</th>`).join('')}</tr></thead><tbody>${xs.map(fila).join('')}</tbody></table></div>` : `<p class="suave">${nada}</p>`);
  const est = (e) => `<span class="et ${/ANULAD|RECHAZ|ELIMIN|NO ENTREG/.test(e) ? 'c-rojo' : /PEND|BORR|GENER|EMITID|PARCIAL/.test(e) ? 'c-ambar' : 'c-verde'}">${esc(String(e || '').charAt(0) + String(e || '').slice(1).toLowerCase())}</span>`;
  const fin = (ruta) => boton('fin', 'external-link', 'Financiero', { ruta }, 'chico');
  async function pantFicha(m) {
    const loc = S.loc; if (!ver || ver.id !== m.id) { ver = null; $('vista').innerHTML = '<p class="suave">Leyendo la información del Financiero…</p>'; const d = ok(await sb.rpc('can_compania_ver', { p_id: m.id })); if (!aqui('companias', loc) || C.rutaId() !== String(m.id)) return; ver = { id: m.id, d }; }
    const d = ver.d, k = d.cliente, r = d.resumen, ts = S.tratos.filter((t) => t.compania_id === m.id), cs = S.contactos.filter((c) => c.compania_id === m.id && c.activo), cp = cs[0];
    const tabs = [['resumen', 'Resumen'], ['facturas', `Facturas ${num(r.n)}`], ['recibos', `Recibos y notas ${d.recibos.length + d.notas.length}`], ['ventas', `Cotizaciones y ventas ${d.cotizaciones.length + d.ventas.length}`], ['otros', `Envíos, pedidos y proyectos ${d.envios.length + d.pedidos.length + d.proyectos.length}`]];
    const hoyD = hoy(), P = {
      resumen: () => `<div class="rejilla"><section class="panel"><h2>Compras de los últimos 12 meses</h2>${barras(d.meses.map((x) => ({ n: mes(x.mes), v: num(x.total) })), (x) => x.v, (x) => Q(x.v))}</section>
        <section class="panel"><h2>Lo que más compra</h2>${barras(d.productos.slice(0, 8).map((x) => ({ n: x.nombre || 'Sin descripción', v: num(x.total) })), (x) => x.v, (x) => Q(x.v))}</section>
        <section class="panel"><h2>Prospectos y negociaciones ${S.editar ? boton('com-trato', 'plus', 'Nueva negociación', { id: m.id }, 'chico') : ''}</h2><div class="lista-act">${ts.map((t) => { const e = de('etapas', t.etapa_id); return `<div class="act"><div><b>${esc(t.titulo)}</b> <span class="et c-${esc(e?.color)}">${esc(e?.nombre)}</span><small>${Q(t.valor)} · ${fecha(t.creado_en)}</small></div>${boton('ficha', 'external-link', 'Abrir', { id: t.id }, 'chico')}</div>`; }).join('') || '<p class="suave">Sin negociaciones.</p>'}</div></section>
        <section class="panel"><h2>Contactos</h2><div class="lista-act">${cs.map((c) => `<div class="act"><div><b>${esc(c.nombre)}</b><small>${esc([c.puesto, c.telefono, c.correo].filter(Boolean).join(' · '))}</small></div><div class="acc">${['WHATSAPP', 'CORREO'].filter((x) => C.puedeCanal(x, c)).map((x) => boton('comunicar', x === 'WHATSAPP' ? 'brand-whatsapp' : 'mail', x === 'WHATSAPP' ? 'WhatsApp' : 'Correo', { canal: x, id: c.id }, 'chico')).join('')}${S.editar ? boton('editar-con', 'pencil', 'Editar', { id: c.id }, 'chico') : ''}</div></div>`).join('') || '<p class="suave">Sin contactos.</p>'}</div></section></div>`,
      facturas: () => lista(d.facturas, ['Factura', 'Fecha', 'Vence', 'Estado', '#Total', '#Saldo', ''], (f) => { const an = f.estado === 'ANULADA', s = num(f.saldo) > 0, v = s && f.vence < hoyD; return `<tr><td>${esc(f.numero_dte || f.numero)}</td><td>${fecha(f.fecha)}</td><td data-t="Vence">${s ? fecha(f.vence) : ''}</td><td><span class="et ${an ? 'c-rojo' : v ? 'c-rojo' : s ? 'c-ambar' : 'c-verde'}">${an ? 'Anulada' : v ? 'Vencida' : s ? 'Por cobrar' : 'Pagada'}</span></td><td class="n" data-t="Total">${Q(f.total)}</td><td class="n" data-t="Saldo">${Q(f.saldo)}</td><td><div class="acc">${S.editar && s && !an ? boton('cob-factura', 'credit-card', 'Cobrar', { id: f.id }, 'chico') : ''}${fin(`facturacion/facturas-ventas/${f.id}`)}</div></td></tr>`; }, 'No tiene facturas.') + (num(r.n) > 60 ? '<p class="suave">Se muestran 60: primero las que tienen saldo y luego las más recientes.</p>' : ''),
      recibos: () => `<h2>Recibos</h2>${lista(d.recibos, ['Recibo', 'Fecha', 'Forma', 'Estado', '#Valor'], (x) => `<tr><td>${esc(x.numero)}</td><td>${fecha(x.fecha)}</td><td>${esc(x.forma || '')}</td><td>${est(x.estado)}</td><td class="n" data-t="Valor">${Q(x.valor)}</td></tr>`, 'No tiene recibos.')}<h2>Notas de crédito, débito y abono</h2>${lista(d.notas, ['Nota', 'Tipo', 'Fecha', 'Estado', '#Valor'], (x) => `<tr><td>${esc(x.numero)}</td><td>${esc(x.tipo)}</td><td>${fecha(x.fecha)}</td><td>${est(x.estado)}</td><td class="n" data-t="Valor">${Q(x.valor)}</td></tr>`, 'No tiene notas.')}`,
      ventas: () => `<h2>Cotizaciones</h2>${lista(d.cotizaciones, ['No.', 'Fecha', 'Estado', '#Total', ''], (x) => `<tr><td>${x.numero}</td><td>${fecha(x.fecha)}</td><td>${est(x.estado)}</td><td class="n" data-t="Total">${Q(x.valor)}</td><td><div class="acc">${x.trato_id && de('tratos', x.trato_id) ? boton('ficha', 'filter-dollar', 'Negociación', { id: x.trato_id }, 'chico') : ''}${fin(`facturacion/cotizaciones-venta/${x.id}`)}</div></td></tr>`, 'No tiene cotizaciones.')}<h2>Ventas Inteligentes</h2>${lista(d.ventas, ['No.', 'Fecha', 'Estado', '#Total', ''], (x) => `<tr><td>${x.numero}</td><td>${fecha(x.fecha)}</td><td>${est(x.estado)}</td><td class="n" data-t="Total">${Q(x.valor)}</td><td><div class="acc">${fin(`facturacion/generar-ventas/${x.id}`)}</div></td></tr>`, 'No tiene ventas en proceso.')}`,
      otros: () => `<h2>Envíos</h2>${lista(d.envios, ['No.', 'Fecha', 'Estado', '#Total'], (x) => `<tr><td>${x.numero}</td><td>${fecha(x.fecha)}</td><td>${est(x.estado)}</td><td class="n" data-t="Total">${Q(x.valor)}</td></tr>`, 'No tiene envíos.')}<h2>Pedidos de distribución</h2>${lista(d.pedidos, ['No.', 'Fecha', 'Documento', 'Estado'], (x) => `<tr><td>${x.numero}</td><td>${fecha(x.fecha)}</td><td>${esc(x.documento || '')}</td><td>${est(x.estado)}</td></tr>`, 'No tiene pedidos.')}<h2>Proyectos</h2>${lista(d.proyectos, ['Código', 'Proyecto', 'Inicio', 'Estado', '#Contrato'], (x) => `<tr><td>${esc(x.codigo)}</td><td><b>${esc(x.nombre)}</b></td><td>${fecha(x.fecha)}</td><td>${est(x.estado)}</td><td class="n" data-t="Contrato">${Q(x.valor)}</td></tr>`, 'No tiene proyectos.')}`
    };
    $('vista').innerHTML = `<div class="titulo"><a class="b" href="#/companias">${icono('arrow-left')} Compañías</a><h1>${esc(m.nombre)}</h1><span class="et ${k ? 'c-verde' : 'c-pizarra'}">${k ? `Cliente ${esc(k.codigo)} del Financiero` : 'Todavía no es cliente'}</span><span class="sep"></span>${cp && C.puedeCanal('LLAMADA', cp) ? boton('comunicar', 'phone', 'Llamar', { canal: 'LLAMADA', id: cp.id }) : ''}${k ? boton('fin', 'external-link', 'Abrir en el Financiero', { ruta: `facturacion/clientes/${k.id}` }) : ''}${S.editar ? boton('editar-com', 'pencil', 'Editar', { id: m.id }) : ''}</div>
      <div class="kpis"><div class="kpi"><span>Compras</span><b>${Q(r.total)}</b><small>${num(r.n)} facturas${r.primera ? ` desde ${fecha(r.primera)}` : ''}</small></div><div class="kpi"><span>Últimos 12 meses</span><b>${Q(r.anio)}</b><small>${r.ultima ? `Última compra ${fecha(r.ultima)}` : 'Sin compras'}</small></div><div class="kpi"><span>Por cobrar</span><b>${Q(r.saldo)}</b><small class="${num(r.vencido) ? 'error' : ''}">${Q(r.vencido)} vencido</small></div><div class="kpi"><span>Crédito</span><b>${k && num(k.monto_credito) ? Q(k.monto_credito) : 'Contado'}</b><small>${k && num(k.dias_credito) ? `${k.dias_credito} días` : ''}${k && num(k.monto_credito) ? ` · disponible ${Q(num(k.monto_credito) - num(r.saldo))}` : ''}</small></div></div>
      <div class="panel datos">${[['NIT', m.nit], ['Giro', m.giro], ['Teléfono', m.telefono], ['Correo', m.correo], ['Sitio web', m.sitio], ['Dirección', m.direccion], ['Vendedor', k?.vendedor], ['Notas', m.notas]].filter((x) => x[1]).map(([a, b]) => `<div><span>${a}</span><b>${esc(b)}</b></div>`).join('') || '<p class="suave">Sin más datos registrados.</p>'}</div>
      <div class="seg pestanas" role="group" aria-label="Información">${tabs.map(([i, t]) => `<button type="button" data-a="com-tab" data-t="${i}" aria-pressed="${vista === i}">${t}</button>`).join('')}</div>${P[vista]()}`;
  }

  // Compradores de facturas que todavía no son compañía.
  async function facturados(buscar = '') {
    const xs = ok(await sb.rpc('can_facturados', { p_loc: S.loc, p_buscar: buscar || null })) || []; fac = xs;
    formulario({
      titulo: 'Compradores sin registrar', ancho: true, boton: 'Agregar los marcados',
      campos: [{ tipo: 'nota', t: 'Personas y empresas que aparecen en las facturas del Financiero y no están en el catálogo de clientes. Se muestran las 200 que más han comprado.' }, { n: 'buscar', t: 'Buscar por nombre o NIT y presionar Enter', v: buscar, todo: true }],
      extra: `<div class="tabla tarj" style="max-height:46vh"><table><thead><tr><th></th><th>Nombre</th><th>NIT</th><th class="n">Facturas</th><th class="n">Compras</th><th class="n">Saldo</th><th>Última compra</th></tr></thead><tbody>${xs.map((x, i) => `<tr><td><input type="checkbox" data-fac="${i}" aria-label="Agregar ${esc(x.nombre)}"></td><td><b>${esc(x.nombre)}</b></td><td data-t="NIT">${esc(x.nit)}</td><td class="n" data-t="Facturas">${x.n}</td><td class="n" data-t="Compras">${Q(x.total)}</td><td class="n" data-t="Saldo">${Q(x.saldo)}</td><td data-t="Última">${fecha(x.ultima)}</td></tr>`).join('') || '<tr><td colspan="7">No hay compradores pendientes de registrar.</td></tr>'}</tbody></table></div>`,
      alAbrir: (f) => f.elements.buscar.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const v = e.target.value.trim(); $('dialogo').close(); intentar(() => facturados(v)); } }),
      guardar: async (v, f) => {
        const el = [...f.querySelectorAll('[data-fac]:checked')].map((x) => fac[x.dataset.fac]); if (!el.length) throw new Error('Marca al menos uno.');
        ok(await sb.from('can_companias').insert(el.map((x) => ({ localidad_id: S.loc, nombre: x.nombre, nit: x.nit, telefono: x.telefono, correo: x.correo, direccion: x.direccion }))));
        res = null; await C.cargar('companias'); aviso(`${el.length} compañías agregadas`); C.rutear();
      }
    });
  }

  // ---------- Catálogo e inventario ----------
  async function pantCatalogo() {
    const loc = S.loc, [r, t] = await Promise.all([sb.rpc('can_catalogo', { p_loc: loc, p_buscar: F.cat || null }), sb.from('can_tienda_productos').select('id, producto_id, activo').eq('localidad_id', loc).order('id')]); if (!aqui('catalogo', loc)) return;
    cat = ok(r) || []; const en = new Map(ok(t).filter((x) => x.activo).map((x) => [x.producto_id, x.id]));
    $('vista').innerHTML = `<div class="titulo"><h1>Catálogo e inventario</h1><span class="suave">${cat.length === 200 ? 'Primeros 200: usa el buscador' : `${cat.length} productos`}</span><span class="sep"></span><input type="search" data-f="cat" value="${esc(F.cat)}" placeholder="Nombre o código" aria-label="Buscar producto">${boton('fin', 'external-link', 'Abrir en el Financiero', { ruta: 'inventarios' })}</div><p class="suave">Productos, precios y existencias del Financiero. Publica en la tienda los que quieras vender en línea.</p>
      ${cat.length ? `<div class="tabla tarj"><table><thead><tr><th>Código</th><th>Producto</th><th>Marca</th><th class="n">Precio</th><th class="n">Existencia</th><th></th></tr></thead><tbody>${cat.map((p) => `<tr><td>${esc(p.codigo)}</td><td><b>${esc(p.nombre)}</b></td><td data-t="Marca">${esc(p.marca || '')}</td><td class="n" data-t="Precio">${p.precio == null ? 'Sin precio' : Q(p.precio)}</td><td class="n" data-t="Existencia">${p.existencia == null ? 'Sin movimientos' : `<span class="${num(p.existencia) <= 0 ? 'error' : ''}">${cant(p.existencia)}</span>`}</td><td><div class="acc">${en.has(p.id) ? '<span class="et c-verde">En la tienda</span>' : ''}${S.editar && !en.has(p.id) ? boton('tie-publicar', 'building-store', 'Publicar en la tienda', { id: p.id }, 'chico') : ''}</div></td></tr>`).join('')}</tbody></table></div>` : vacio('packages', F.cat ? 'Ningún producto coincide.' : 'Esta empresa no tiene productos en el Financiero.')}`;
  }

  // ---------- Informes ----------
  async function pantInformes() {
    const loc = S.loc, p = { p_loc: loc, p_desde: F.desde, p_hasta: F.hasta }, r = await Promise.all([sb.rpc('can_informe', p), sb.rpc('can_desempeno', p)]); if (!aqui('informes', loc)) return; const d = ok(r[0]), eq = ok(r[1]) || []; inf = { d, eq };
    const top = (xs) => barras(xs.map((x) => ({ n: x.nombre || 'Sin nombre', v: num(x.total) })), (x) => x.v, (x) => Q(x.v));
    $('vista').innerHTML = `<div class="titulo"><h1>Informes del Financiero</h1><span class="sep"></span><input type="date" data-f="inf-desde" value="${F.desde}" aria-label="Desde"><input type="date" data-f="inf-hasta" value="${F.hasta}" aria-label="Hasta">${boton('inf-csv', 'download', 'Exportar')}</div>
      <div class="kpis"><div class="kpi"><span>Facturado</span><b>${Q(d.total)}</b><small>${num(d.n).toLocaleString('es-GT')} facturas</small></div><div class="kpi"><span>Factura promedio</span><b>${Q(num(d.n) ? num(d.total) / num(d.n) : 0)}</b></div><div class="kpi"><span>Compradores</span><b>${num(d.compradores).toLocaleString('es-GT')}</b></div><div class="kpi"><span>Por cobrar hoy</span><b>${Q(d.saldo)}</b><small class="${num(d.vencido) ? 'error' : ''}">${Q(d.vencido)} vencido</small></div></div>
      <div class="rejilla"><section class="panel"><h2>Facturado por mes</h2>${barras(d.meses.slice(-12).map((x) => ({ n: mes(x.mes), v: num(x.total) })), (x) => x.v, (x) => Q(x.v))}${d.meses.length > 12 ? '<p class="suave">Últimos 12 meses del período.</p>' : ''}</section><section class="panel"><h2>Mejores clientes</h2>${top(d.clientes)}</section><section class="panel"><h2>Productos más vendidos</h2>${top(d.productos)}</section><section class="panel"><h2>Por vendedor</h2>${top(d.vendedores)}</section></div>
      <div class="rejilla"><section class="panel"><h2>Desempeño del equipo</h2>${lista(eq, ['Persona', '#Actividades', '#Vencidas', '#Mensajes', '#Prospectos', '#Ganadas', '#Valor ganado', '#Meta mensual'], (x) => `<tr><td><b>${esc(x.nombre)}</b></td><td class="n" data-t="Actividades">${x.hechas}</td><td class="n" data-t="Vencidas">${num(x.vencidas) ? `<span class="error">${x.vencidas}</span>` : 0}</td><td class="n" data-t="Mensajes">${x.mensajes}</td><td class="n" data-t="Prospectos">${x.prospectos}</td><td class="n" data-t="Ganadas">${x.ganadas}</td><td class="n" data-t="Valor ganado">${Q(x.ganado)}</td><td class="n" data-t="Meta">${num(x.meta) ? Q(x.meta) : '—'}</td></tr>`, 'Todavía no hay actividad del equipo.')}</section>
      <section class="panel"><h2>Clientes sin comprar hace más de 90 días</h2>${lista(d.dormidos, ['Cliente', 'Última compra', '#Compró', ''], (x) => `<tr><td><a href="#/companias/${x.id}">${esc(x.nombre)}</a></td><td>${fecha(x.ultima)}</td><td class="n" data-t="Compró">${Q(x.total)}</td><td>${S.editar ? boton('com-trato', 'plus', 'Recuperar', { id: x.id }, 'chico') : ''}</td></tr>`, 'Todos han comprado recientemente.')}</section></div>`;
  }

  // Enlaces que llegan desde el Financiero: #/cliente/ID, #/cotizacion/ID y #/factura/ID.
  const llegar = (r) => async () => {
    const id = C.rutaId(), loc = S.loc; let m, t; if (!/^\d+$/.test(id)) { location.replace('#/companias'); return; }
    if (r === 'cliente') m = S.companias.find((c) => String(c.cliente_id) === id);
    else {
      const x = ok(await sb.from('can_documentos').select('trato_id').eq(`${r}_id`, id).maybeSingle()); if (!aqui(r, loc)) return; t = x && de('tratos', x.trato_id);
      if (!t) { const d = ok(await sb.from(r === 'factura' ? 'facturas_venta' : 'cotizaciones_venta').select('cliente_id').eq('id', id).maybeSingle()); if (!aqui(r, loc)) return; m = d?.cliente_id && S.companias.find((c) => c.cliente_id === d.cliente_id); }
    }
    if (t) { location.replace('#/negociaciones'); setTimeout(() => C.abrirFicha(t.id), 60); return; }
    if (!m) aviso('Ese registro todavía no está enlazado a una compañía'); location.replace(m ? `#/companias/${m.id}` : '#/companias');
  };

  Object.assign(C.FILTRO, { com: (v) => { F.com = v; }, 'com-solo': (v) => { F.solo = v; }, 'com-orden': (v) => { F.orden = v; }, cat: (v) => { F.cat = v; }, 'inf-desde': (v) => { if (v) F.desde = v; }, 'inf-hasta': (v) => { if (v) F.hasta = v; } });
  Object.assign(C.PANT, { companias: pantCompanias, catalogo: pantCatalogo, informes: pantInformes, cliente: llegar('cliente'), cotizacion: llegar('cotizacion'), factura: llegar('factura') });
  const limpiar = C.limpiar; C.limpiar = () => { limpiar?.(); res = null; ver = null; cat = []; };
  window.addEventListener('hashchange', () => { ver = null; vista = 'resumen'; });
  Object.assign(C.ACC, {
    fin: (d) => intentar(() => abrirFinanciero(d.ruta)), 'ver-com': (d) => { $('hallazgos').hidden = true; location.hash = `#/companias/${d.id}`; }, 'com-tab': (d) => { vista = d.t; C.rutear(); }, 'com-facturados': () => intentar(() => facturados()),
    'com-trato': (d) => { const m = de('companias', d.id), c = S.contactos.find((x) => x.compania_id === m.id && x.activo); C.ACC['nuevo-trato']({ tipo: 'NEGOCIO', compania: m.nombre, contacto: c?.nombre || '' }); },
    'com-csv': () => { const r = (c) => res?.r[c.id] || []; C.csv('companias', ['Compañía', 'NIT', 'Giro', 'Teléfono', 'Correo', 'Cliente del Financiero', 'Facturas', 'Compras', 'Saldo', 'Vencido', 'Última compra'], S.companias.filter((c) => c.activo).map((c) => [c.nombre, c.nit, c.giro, c.telefono, c.correo, c.cliente_id ? 'Sí' : 'No', ...[0, 1, 2, 3, 4].map((i) => r(c)[i] ?? '')])); },
    'inf-csv': () => { if (!inf) return; const { d, eq } = inf, g = (n, xs) => xs.map((x) => [n, x.nombre || x.mes, x.total, x.n ?? '']); C.csv('informe', ['Sección', 'Nombre', 'Total', 'Cantidad'], [...g('Por mes', d.meses), ...g('Clientes', d.clientes), ...g('Productos', d.productos), ...g('Vendedores', d.vendedores), ...eq.map((x) => ['Equipo', x.nombre, x.ganado, x.ganadas])]); }
  });
  // Al guardar algo que cambia los totales se vuelven a leer.
  C.releer = () => { res = null; ver = null; };
  C.catalogoLeido = () => cat;
})();
