// Caja y Bancos · Procesos · Boletas de Pago a Proveedores (scripts 694 a 697):
//   Se arrastran una o varias boletas del banco (PDF o fotografía); se leen su maestro y su detalle, se reconocen el proveedor
//   y las facturas de cada pago y, al registrarlas, el documento queda adjunto. Pestaña «Contabilización automática»: reglas de
//   la empresa y asiento de cada boleta (cuentas por pagar contra el banco). La línea del estado de cuenta se cuadra con ella.
//   Pasos: 1 cargada (el documento queda guardado al arrastrarlo), 2 registrada, 3 verificada, 4 aplicada en cuentas por pagar,
//   5 contabilizada, 6 cerrada; cada uno con su usuario y su fecha y hora. El reporte está en bancos_boletas_reporte.js y las
//   paletas de la boleta (cuentas por pagar, reversiones y páginas sin desplazamiento) en bancos_boletas_paletas.js.
//   Sirve para cuentas en quetzales y en dólares de cualquier banco. Un documento ya ingresado no se procesa: se muestra.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, pestanas } = window.BANCOS, V = window.BOLETA_VISTA;
  window.PANTALLAS = window.PANTALLAS || {};
  const BUCKET = 'banco-boletas', TIPOS_OK = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n);
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cta0 = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const falta = (e) => /banco_boleta/.test(e?.message || '') && /not exist|find the|schema cache/i.test(e.message);
  const errorDe = (e) => (falta(e) ? 'Falta el script 697 (boletas de pago de todos los bancos) en Supabase.' : window.UI.traducirError(e));
  const ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const SIT = { 'POR CONTABILIZAR': ['amb', 'ti-clock', 'Por contabilizar'], 'POR CONTABILIZAR EN BANCO': ['amb', 'ti-clock', 'En el banco · por contabilizar'], CONTABILIZADA: ['az', 'ti-book-2', 'Contabilizada'],
    CUADRADA: ['ok', 'ti-link', 'Cuadrada con el banco'], CONCILIADA: ['ok', 'ti-circle-check', 'Conciliada'], ANULADA: ['rj', 'ti-ban', 'Anulada'] };
  const chipSit = (s) => { const [c, i, t] = SIT[s] || ['gr', 'ti-help', s]; return `<span class="bec-chip ${c}">${ico(i)} ${t}</span>`; };
  const PASOS = [['CARGADA', 'Cargada', 'ti-cloud-upload', 'gr'], ['REGISTRADA', 'Registrada', 'ti-clipboard-check', 'amb'], ['VERIFICADA', 'Verificada', 'ti-eye-check', 'az'],
    ['APLICADA', 'Cuentas por pagar', 'ti-file-dollar', 'az'], ['CONTABILIZADA', 'Contabilizada', 'ti-book-2', 'az'], ['CERRADA', 'Cerrada', 'ti-lock', 'ok']];
  // Paso en el que está la boleta; si ya se contabilizó, avisa cuántas facturas faltan de liquidar.
  const chipPaso = (p, sin = 0) => { if (p === 'ANULADA') return chipSit('ANULADA'); const x = PASOS.find((y) => y[0] === p) || PASOS[0], n = p === 'CONTABILIZADA' ? Number(sin) : 0; return `<span class="bec-chip ${n ? 'amb' : x[3]}">${ico(x[2])} ${x[1]}${n ? ` · ${n} por liquidar` : ''}</span>`; };
  // Los seis pasos con su fecha, hora y usuario.
  const corta = (t) => fmt.fechaHora(t).replace(/(\d{2}:\d{2}):\d{2}/, '$1');
  const IR = { CARGADA: 'datos', REGISTRADA: 'pagos', VERIFICADA: 'pagos', APLICADA: 'cxp', CONTABILIZADA: 'asiento', CERRADA: 'banco' };
  function pasosHtml(r) {
    const sin = Number(r.sin_liquidar) || 0, an = r.estado === 'ANULADA';
    const ig = V.esIgss(r), X = [[r.cargada_en, r.cargada_por], [r.creado_en, r.usuario], [r.verificada_en, r.verificada_auto ? `${r.verificada_por || ''} (auto)` : r.verificada_por], [r.aplicada_en, r.contabilizada_por], [r.contabilizada_en, r.contabilizada_por], [r.cerrada_en, r.cerrada_auto ? `${r.cerrada_por || ''} · con el banco` : r.cerrada_por]];
    return `<ol class="bbp-pasos ${ig ? 'bbi-5' : ''}" aria-label="Pasos de la boleta">${PASOS.map(([k, t, i], n) => { if (ig && k === 'APLICADA') return ''; const [f, u] = X[n], ok = !!f; return `<li class="${ok ? 'ok' : ''}"><span class="bbp-pn">${ok ? ico('ti-check') : ig && n > 3 ? n : n + 1}</span><div><b>${k === 'CERRADA' && !r.id ? t : `<button type="button" data-bpal="${IR[k]}" title="Ver esta parte de la boleta">${t}</button>`}</b>${ok ? `<small>${corta(f)} · ${esc(u || '')}</small>` : `<small>${an ? '—' : k === 'APLICADA' && r.contabilizada_en && sin ? `${sin} por registrar en compras` : k === 'CERRADA' && r.contabilizada_en && !r.conciliado ? 'Falta la aplicación en banco' : 'Pendiente'}</small>`}</div></li>`; }).join('')}</ol>`;
  }
  // Notas que emite el banco: la de crédito es dinero recibido. Su clase dice si se busca un proveedor o una cuenta contable.
  const esNota = (r) => r?.datos?.formato === 'NOTA', esCredito = (r) => r?.datos?.naturaleza === 'CREDITO', nomNota = (r) => (esCredito(r) ? 'nota de crédito' : 'nota de débito');
  const CLASES = [['PAGO', 'Pago a proveedor'], ['TRASPASO', 'Traspaso entre cuentas propias'], ['CLIENTE', 'Pago de cliente'], ['INTERESES', 'Intereses del banco'], ['IMPUESTO', 'Impuesto'], ['COMISION', 'Comisión del banco'], ['OTRO', 'Otro']];
  const clasesDe = (r) => CLASES.filter(([k]) => (esCredito(r) ? !/PAGO|IMPUESTO|COMISION/.test(k) : !/CLIENTE|INTERESES/.test(k)));
  const conCuenta = (r) => esCredito(r) || /TRASPASO|OTRO/.test(r?.datos?.clase || '');
  const PROVISIONAL = { cuenta: 'la cuenta bancaria', lote: 'el número de lote', fecha: 'la fecha', monto: 'el valor' };
  // Encabezado de la boleta: banco, cuenta, moneda, operaciones que se liquidan y los demás datos del documento.
  //   r.cta: { banco, numero, nombre, simbolo, moneda, iso, cambio, empresa }. ed: { cuentas: opciones de la lista } al corregir.
  function encabezado(r, ed) {
    if (V.esIgss(r)) return V.igss.encabezado(r, ed, campoM);
    const c = r.cta, sim = c?.simbolo || 'Q', op = r.lineas.filter((l) => l.operada), com = op.filter((l) => l.tipo === 'COMISION').length, nf = op.reduce((t, l) => t + l.facturas.filter((x) => q2(x.abono) > 0).reduce((a, x) => a + Math.max(1, String(x.numero || '').split(',').length), 0), 0), no = r.lineas.length - op.length;
    const porDoc = c && r.cuenta_debitar && cta0(r.cuenta_debitar) === cta0(c.numero), usd = c?.iso && c.iso !== 'GTQ', tc = Number(r.tipo_cambio) || 0;
    return `<section class="bbp-enc" aria-label="Encabezado de la boleta"><div class="bbp-ea"><span class="bbp-ib">${ico('ti-building-bank')}</span>
        <div class="bbp-bc"><small>${esCredito(r) ? 'Banco y cuenta acreditada' : 'Banco y cuenta debitada'}</small><b>${esc(c?.banco || 'Banco sin identificar')}</b>${ed ? `<select data-m="cuenta_bancaria_id" class="${r.cuenta_bancaria_id ? '' : 'mal'}" aria-label="${esCredito(r) ? 'Cuenta acreditada' : 'Cuenta debitada'}">${ed.cuentas}</select>` : `<span>Cuenta <b class="notranslate">${esc(c?.numero || r.cuenta_debitar || '—')}</b>${c?.nombre ? ` · ${esc(c.nombre)}` : ''} ${porDoc ? `<i class="ti ti-circle-check bbp-ok" title="Identificada por la cuenta ${esc(r.cuenta_debitar)} del documento" role="img" aria-label="Identificada por la cuenta del documento"></i>` : ''}</span>`}</div>
        <div class="bbp-em"><small>No. de lote y fecha</small>${ed ? `${campoM('lote', r.lote, 'No. de lote')}${campoM('fecha', r.fecha, 'Fecha de aplicación', 'date')}` : `<b class="notranslate">${esc(r.lote || '—')}</b><small>${fmt.fechaDia(r.fecha)}</small>`}</div>
        <div class="bbp-em"><small>Moneda</small><b>${esc(c?.moneda || '—')}</b>${usd ? (ed ? `<label class="bbp-tc"><small>T.C.</small><input type="number" step="0.00001" min="0" data-m="tipo_cambio" value="${tc ? tc.toFixed(5) : ''}" class="${tc ? '' : 'mal'}" aria-label="Tipo de cambio" title="${esc(r.tcDe || '')}"></label>` : `<small>${tc ? `T.C. ${tc.toFixed(5)} · Q ${m2(q2(r.monto_total * tc))}` : esc(c.iso)}</small>`) : `<small>${c ? `${esc(c.iso || '')} · ${esc(sim)}` : ''}</small>`}</div>
        ${esNota(r) ? `<div class="bbp-em"><small>${esCredito(r) ? 'Dinero recibido (abono)' : 'Dinero pagado (cargo)'}</small>${ed ? `<select data-m="d:clase" aria-label="Qué operación es">${clasesDe(r).map(([k, t]) => `<option value="${k}" ${k === r.datos.clase ? 'selected' : ''}>${t}</option>`).join('')}</select>` : `<b>${esc(CLASES.find((x) => x[0] === r.datos.clase)?.[1] || 'Otro')}</b>`}<small>${r.datos.usd ? `$ ${m2(r.datos.usd)} · T.C. ${r.datos.tc}` : esc(r.convenio || '')}</small></div>` : `<div class="bbp-em"><small>Operaciones que se liquidan</small><b>${op.length - com}${no ? ` de ${r.lineas.length - com}` : ''}</b><small>${nf} factura${nf === 1 ? '' : 's'}${com ? ' · comisión del banco' : ''}${no ? ` · ${no} no operada${no === 1 ? '' : 's'}` : ''}</small></div>`}
        <div class="bbp-em bbp-et"><small>Monto total</small>${ed ? campoM('monto_total', r.monto_total, 'Monto total', 'number') : `<b>${esc(sim)} ${m2(r.monto_total)}</b>`}</div></div></section>`;
  }
  const campoM = (k, v, t, tipo = 'text') => `<input type="${tipo}" ${tipo === 'number' ? 'step="0.01" min="0"' : ''} data-m="${k}" value="${esc(v ?? '')}" aria-label="${t}">`;
  // Paleta «Datos del documento»: todo lo que dice la boleta y quién la cargó.
  function datosDoc(r, ed) {
    const c = r.cta, d = (t, v, cls = '') => `<div class="${cls}"><dt>${t}</dt><dd>${v || '—'}</dd></div>`, fh = (x) => (x ? esc(String(x).replace(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2}).*$/, '$3/$2/$1 $4')) : '');
    return `<dl class="bbp-ed bbp-ed4 bbp-dat">${d('Empresa', esc(c?.empresa || ''))}${d('Empresa según el banco', esc(r.empresa || ''))}${d('Convenio', esc([r.convenio, r.tipo_convenio].filter(Boolean).join(' · ')))}${d('Usuario del banco', esc(r.usuario_creador || ''))}
      ${d('Banco', esc(c?.banco || ''))}${d(esCredito(r) ? 'Cuenta acreditada' : 'Cuenta debitada', c ? `<span class="notranslate">${esc(c.numero)}</span> · ${esc(c.nombre || '')}` : '')}${d('Cuenta que dice el documento', `<span class="notranslate">${esc(r.cuenta_debitar || '')}</span>`)}${d('Moneda y tipo de cambio', c ? `${esc(c.moneda || '')}${Number(r.tipo_cambio) > 0 ? ` · ${Number(r.tipo_cambio).toFixed(5)}` : ''}` : '')}
      ${d('No. de lote o autorización', `<span class="notranslate">${esc(r.lote || '')}</span>`)}${d('Creada en el banco', fh(r.fecha_creacion))}${d('Aplicada en el banco', fh(r.fecha_aplicacion) || fmt.fechaDia(r.fecha))}${d('Operaciones según el banco', r.operaciones)}
      ${d('Archivo', esc(r.archivo?.name || r.archivo || ''), 'bbp-w2')}${d('Cargada por', r.cargada_en ? `${esc(r.cargada_por || '')} <small>${fmt.fechaHora(r.cargada_en)}</small>` : '')}${d('Registrada por', r.creado_en ? `${esc(r.usuario || '')} <small>${fmt.fechaHora(r.creado_en)}</small>` : '')}
      ${d('Observaciones', ed ? campoM('observaciones', r.observaciones, 'Observaciones') : esc(r.observaciones || ''), 'bbp-w4')}</dl>`;
  }
  const COLS_SALDO = 'id, numero, tipo_documento, tipo_dte, serie, documento, fecha_documento, proveedor_id, proveedor_codigo, proveedor_nombre, neto, pendiente, moneda_id, tipo_cambio, clasificacion, iva_especial, isr_especial';

  // ---------- Piezas comunes (también las usa la carga del estado de cuenta) ----------
  const sumaFac = (l) => q2(l.facturas.reduce((t, f) => t + (Number(f.abono) || 0), 0));
  // Lo que no es de facturas (impuestos, anticipos, gastos y comisiones) va a la cuenta contable de la línea.
  const falla = (l) => { if (l.esEmp && l.operada) return l.empleado_id && l.planilla_id && l.cuenta_id ? null : 'prov'; const sf = sumaFac(l), m = q2(l.monto); return !l.operada ? null : !l.prov && (!l.cuenta_id || sf > 0) ? 'prov' : sf > m || (sf < m && !l.cuenta_id) ? 'suma' : l.facturas.some((f) => !f.compra_id && Number(f.abono) > 0) ? 'reg' : null; };
  function tablaAsiento(a, sim = 'Q') {
    const ls = a?.lineas || []; if (!ls.length) return `<p class="vacio">${esc(a?.error || 'El asiento aparece cuando cada pago tiene su proveedor y sus facturas.')}</p>`;
    const d = q2(ls.reduce((t, l) => t + Number(l.debe), 0)), h = q2(ls.reduce((t, l) => t + Number(l.haber), 0));
    return `<div class="bbp-tw bbp-llena" data-pag="asiento"><table class="bbp-t bbp-as"><thead><tr><th>Cuenta</th><th>Nombre</th><th>Concepto</th><th class="num">Debe ${sim}</th><th class="num">Haber ${sim}</th></tr></thead>
      <tbody>${ls.map((l) => `<tr><td class="notranslate">${esc(l.cuenta || '—')}</td><td>${esc(l.nombre || 'Sin cuenta')}</td><td>${esc(l.concepto || '')}</td><td class="num">${Number(l.debe) ? m2(l.debe) : ''}</td><td class="num">${Number(l.haber) ? m2(l.haber) : ''}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">${d === h ? `<span class="bec-chip ok">${ico('ti-circle-check')} Cuadrado</span>` : `<span class="bec-chip rj">Diferencia ${m2(d - h)}</span>`}${a.error ? ` <span class="bec-chip rj">${esc(a.error)}</span>` : ''}${a.nota ? ` <span class="bec-chip gr">${esc(a.nota)}</span>` : ''}</td><td class="num">${m2(d)}</td><td class="num">${m2(h)}</td></tr></tfoot></table></div>`;
  }
  async function leerDetalle(sb, id) {
    const [{ data: b, error }, { data: ls, error: e2 }] = await Promise.all([sb.from('banco_boletas_vista').select('*').eq('id', id).single(),
      sb.from('banco_boleta_lineas').select('*, proveedores(id, codigo, nombre_comercial), cuentas(codigo, nombre), nom_empleados(codigo, nombres, apellidos), nom_planillas(numero, tipo, mes, anio, quincena), banco_boleta_facturas(id, numero, compra_id, abono, aplicado)').eq('boleta_id', id).order('linea')]);
    if (error || e2) throw error || e2;
    const ids = (ls || []).flatMap((l) => l.banco_boleta_facturas.map((f) => f.compra_id)).filter(Boolean); let cs = [];
    const [ct, lc] = await Promise.all([sb.from('cuentas_bancarias').select('numero, nombre, bancos(nombre), monedas(nombre, simbolo, iso)').eq('id', b.cuenta_bancaria_id).maybeSingle(), sb.from('localidades').select('codigo, nombre_comercial').eq('id', b.localidad_id).maybeSingle(),
      ids.length ? sb.from('compras_saldo').select(COLS_SALDO).in('id', ids).then((x) => { cs = x.data || []; }) : null]);
    const c0 = ct.data, cta = c0 ? { banco: c0.bancos?.nombre, numero: c0.numero, nombre: c0.nombre, moneda: c0.monedas?.nombre, simbolo: c0.monedas?.simbolo, iso: c0.monedas?.iso, empresa: lc.data ? `${lc.data.codigo} · ${lc.data.nombre_comercial}` : '' } : null;
    return { ...b, cta, lineas: (ls || []).map((l) => ({ ...l, esEmp: !!l.empleado_id, empTxt: l.nom_empleados ? `${l.nom_empleados.nombres} ${l.nom_empleados.apellidos} — ${l.nom_empleados.codigo}` : '', planTxt: window.BOLETA_EMPLEADO.titulo(l.nom_planillas), prov: l.proveedor_id, provTxt: l.proveedores ? `${l.proveedores.nombre_comercial} — ${l.proveedores.codigo}` : '', ctaTxt: l.cuentas ? `${l.cuentas.nombre} — ${l.cuentas.codigo}` : '',
      facturas: l.banco_boleta_facturas.sort((x, y) => x.id - y.id).map((f) => ({ numero: f.numero || '', compra_id: f.compra_id, abono: Number(f.abono), aplicado: f.aplicado, c: cs.find((c) => c.id === f.compra_id) || null })) })) };
  }
  async function asientoDe(sb, r) {
    if (r.partida_id) {
      const { data } = await sb.from('partida_lineas').select('linea, concepto, debe, haber, cuentas(codigo, nombre)').eq('partida_id', r.partida_id).order('linea');
      return { lineas: (data || []).map((l) => ({ cuenta: l.cuentas?.codigo, nombre: l.cuentas?.nombre, concepto: l.concepto, debe: l.debe, haber: l.haber })) };
    }
    // Nota que ya estaba en bancos, con o sin partida: el asiento es el de esa nota.
    if (r.movimiento_id || r.nota_enlazar_id) {
      const id = r.movimiento_id || r.nota_enlazar_id, [{ data: n }, { data: ls }] = await Promise.all([sb.from('movimientos_bancarios').select('folio').eq('id', id).maybeSingle(), sb.from('movimiento_lineas').select('linea, debe, haber, cuentas(codigo, nombre)').eq('movimiento_id', id).order('linea')]);
      if (ls?.length) return { nota: `Asiento de la ${nomNota(r)} ${n?.folio || ''}, que ya estaba en bancos`, lineas: ls.map((l) => ({ cuenta: l.cuentas?.codigo, nombre: l.cuentas?.nombre, concepto: '', debe: l.debe, haber: l.haber })).sort((x, y) => (Number(y.debe) > 0) - (Number(x.debe) > 0)) };
      return { lineas: [], error: 'La boleta se enlaza con la nota que ya está en bancos: se conserva la partida de esa nota.' };
    }
    const det = r.lineas.filter((l) => l.operada).flatMap((l) => { const fs = l.facturas.filter((f) => Number(f.abono) > 0).map((f) => ({ proveedor_id: l.prov, compra_id: f.compra_id, numero: f.numero, abono: q2(f.abono) })), resto = q2(l.monto - sumaFac(l)); return l.cuenta_id && resto > 0 ? [...fs, { proveedor_id: l.prov, cuenta_id: l.cuenta_id, concepto: l.esEmp ? `PAGO ${l.planTxt || ''} · ${l.empTxt || ''}` : l.descripcion || l.nombre, abono: resto }] : fs; });
    if (!det.length || !r.cuenta_bancaria_id) return { lineas: [] };
    const { data, error } = await sb.rpc('banco_boleta_asiento', { p_loc: r.localidad_id, p_cuenta_bancaria: Number(r.cuenta_bancaria_id), p_det: det, p_tipo_cambio: Number(r.tipo_cambio) || 1 });
    // El dinero recibido entra al banco: el asiento va al revés.
    if (!error && esCredito(r)) return { ...data, lineas: (data?.lineas || []).map((l) => ({ ...l, concepto: l.concepto === 'PAGO A PROVEEDORES' ? 'NOTA DE CRÉDITO' : l.concepto, debe: l.haber, haber: l.debe })).sort((x, y) => (Number(y.debe) > 0) - (Number(x.debe) > 0)) };
    return error ? { lineas: [], error: errorDe(error) } : data;
  }
  // Nota de cada factura: sin registrar, factura especial pagada neta de sus retenciones o abono parcial.
  function notaFac(f) {
    if (f.rep) return `<span class="bec-chip rj" title="La misma factura está en la boleta ${f.rep.boleta} (lote ${esc(f.rep.lote)}) por ${m2(f.rep.abono)}">${ico('ti-copy')} Pagada en la boleta ${f.rep.boleta}</span>`;
    if (!f.compra_id) return `<span class="bec-chip ${f.numero ? 'amb' : 'gr'}" title="${f.numero ? 'No está en las compras de la empresa: el valor va directo a la cuenta por pagar del proveedor' : 'Valor sin factura'}">${f.numero ? 'Sin registrar en compras' : 'Sin factura'}</span>`;
    const c = f.c; if (!c) return '';
    const ret = q2(Number(c.iva_especial) + Number(c.isr_especial));
    if (ret > 0 && q2(Number(c.neto) - ret) === q2(f.abono)) return `<span class="bec-chip az" title="Factura especial de ${m2(c.neto)}: se paga menos IVA ${m2(c.iva_especial)} e ISR ${m2(c.isr_especial)} retenidos. Quedan ${m2(ret)} por las retenciones">Neto de retenciones ${m2(ret)}</span>`;
    if (f.max != null && f.max <= 0) return '<span class="bec-chip rj" title="La factura ya no tiene saldo por pagar">Ya pagada</span>';
    if (f.fx && Math.abs(f.max - q2(f.abono)) <= f.max * 0.02) return `<span class="bec-chip ok" title="Liquida la factura completa; la diferencia va al diferencial cambiario">${ico('ti-check')}</span>`;
    if (f.max != null && q2(f.abono) < f.max) return `<span class="bec-chip amb" title="Saldo de la factura: ${m2(f.max)}">Abono parcial</span>`;
    return `<span class="bec-chip ok">${ico('ti-check')}</span>`;
  }
  const docTxt = (c) => [c.serie, c.documento].filter(Boolean).join('-');
  // Proveedores posibles cuando el documento no dice el nombre: facturas por pagar del mismo valor y pagos iguales anteriores.
  const pistasHtml = (l) => { const p = l.pistas; if (!p || l.prov || l.cuenta_id) return ''; const xs = [...(p.compras || []).map((c, i) => [`c${i}`, `${c.proveedor_nombre || ''} · factura ${c.documento}`, `Por pagar por el mismo valor · ${fmt.fechaDia(c.fecha_documento)}`]), ...(p.antes || []).map((c, i) => [`a${i}`, c.nombre, `Se le pagó el mismo valor el ${fmt.fechaDia(c.fecha)}`])]; return xs.length ? `<div class="bbp-pistas"><small>${ico('ti-bulb')} ¿Es alguno de estos?</small>${xs.map(([k, t, s]) => `<button type="button" data-a="pista" data-v="${k}"><b>${esc(t)}</b><small>${esc(s)}</small></button>`).join('')}</div>` : ''; };
  // ed: con campos para corregir. En la ventana del estado de cuenta se muestra solo para consulta.
  //   Segunda columna: si el pago es de un proveedor o de un empleado. El del empleado va a su nómina (script 769).
  function tablaLineas(r, ed, extra = () => '', EM = null) {
    const tp = !conCuenta(r), BE = window.BOLETA_EMPLEADO, libre = (l) => r.manual || (r.datos?.formato === 'LOTE' && l.tipo === 'COMISION');
    return `<div class="bbp-tw bbp-lin bbp-llena ${tp ? 'bbp-ctipo' : ''} ${ed ? 'bbp-ed1' : ''}" data-pag="pagos"><table class="bbp-t"><thead><tr><th class="bbp-n">No.</th>${tp ? '<th>Tipo</th>' : ''}<th>${esCredito(r) ? 'Quién pagó según el banco' : 'Beneficiario según el banco'}</th><th>${conCuenta(r) ? 'Cuenta contable' : r.lineas.some((l) => l.esEmp) ? 'Proveedor o empleado' : 'Proveedor o cuenta'}</th><th>${conCuenta(r) ? 'Detalle' : r.lineas.some((l) => l.esEmp) ? 'Facturas o nómina que paga' : 'Facturas que paga'}</th><th class="num">Monto</th><th>Revisión</th></tr></thead><tbody>
      ${r.lineas.map((l, i) => { const x = falla(l), sf = sumaFac(l), resto = q2(l.monto - sf), soloCta = conCuenta(r) && !l.prov, verCta = l.cuenta_id || l.verCta || soloCta || (l.tipo && l.tipo !== 'PAGO');
        return `<tr data-l="${i}" class="${l.operada ? '' : 'bbp-no'}"><td class="bbp-n" data-c="No.">${i + 1}</td>${tp ? `<td data-c="Tipo">${l.tipo && l.tipo !== 'PAGO' ? `<span class="bec-chip gr">${l.tipo === 'COMISION' ? 'Comisión' : 'Impuesto'}</span>` : ed && EM ? BE.tipoSel(l, i) : BE.chip(l)}</td>` : ''}
        <td data-c="Beneficiario">${ed && r.manual ? `<input data-k="nombre" value="${esc(l.nombre || '')}" placeholder="Beneficiario" aria-label="Beneficiario"><input data-k="cuenta" value="${esc(l.cuenta || '')}" placeholder="Cuenta" aria-label="Cuenta">` : `<b class="${l.nombre ? '' : 'bbp-sinid'}">${esc(l.nombre || (r.id && !ed ? 'Sin identificar' : 'El documento no dice el nombre'))}</b><small><span class="notranslate">${esc(l.cuenta || l.identificador || '')}</span>${(l.cuenta || l.identificador) && l.descripcion ? ' · ' : ''}${esc(l.descripcion || '')}</small>`}</td>
        <td data-c="${l.esEmp ? 'Empleado' : 'Proveedor'}">${l.esEmp ? (EM ? EM.celdaQuien(l, i, ed) : `<b>${esc(l.empTxt || '')}</b><small>${ico('ti-book-2')} ${esc(l.ctaTxt || '')}</small>`) : `${ed && (soloCta || (l.tipo && l.tipo !== 'PAGO')) && !l.prov ? '' : ed ? `<input data-k="prov" list="bbp-prov" title="${esc(l.provTxt || '')}" value="${esc(l.provTxt || '')}" placeholder="Nombre o código" aria-label="Proveedor de la línea ${i + 1}" class="${l.prov || l.cuenta_id ? '' : 'mal'}" autocomplete="off">` : l.provTxt || !l.ctaTxt ? `<b>${esc(l.provTxt || (soloCta ? '' : 'Sin proveedor'))}</b>` : ''}${!ed && l.prov && r.localidad_id ? ` <button type="button" class="rp-enlace bbp-ec" data-ecp="${i}" title="Estado de cuenta: saldo del proveedor antes y después de este pago" aria-label="Estado de cuenta del proveedor">${ico('ti-report-money')}</button>` : ''}${verCta ? (ed ? `<input data-k="cta" list="bbp-ctas" value="${esc(l.ctaTxt || '')}" placeholder="Cuenta contable" title="Cuenta contable de lo que no es de facturas" aria-label="Cuenta contable de la línea ${i + 1}" class="bbp-cta ${l.cuenta_id ? '' : 'mal'}" autocomplete="off">` : `<small>${ico('ti-book-2')} ${esc(l.ctaTxt || '')}</small>`) : ''}${ed ? `<div class="bbp-fa">${l.viaCta ? `<small>${esc(l.viaCta)}</small>` : ''}${l.via ? `<small>${esc(l.via)}</small>` : ''}${soloCta ? '' : `<button type="button" class="rp-enlace" data-a="fac-mas">${ico('ti-plus')} Factura</button>`}${l.prov ? `<button type="button" class="rp-enlace" data-a="fac-pend" title="Facturas pendientes del proveedor">${ico('ti-list-search')} Pendientes</button><button type="button" class="rp-enlace" data-ecp="${i}" title="Estado de cuenta: saldo del proveedor antes y después de este pago" aria-label="Estado de cuenta del proveedor">${ico('ti-report-money')} Saldo</button>` : ''}${verCta ? '' : `<button type="button" class="rp-enlace" data-a="cta-mas" title="Cuenta contable: impuesto, anticipo o gasto que no es de una factura">${ico('ti-book-2')} Cuenta</button>`}</div>` : ''}`}</td>
        <td data-c="${l.esEmp ? 'Nómina' : 'Facturas'}">${l.esEmp ? (EM ? EM.celdaNomina(l, i, ed, r) : `<div class="bbe-n"><span>${ico('ti-users')} ${esc(l.planTxt || '')}</span></div>`) : `${l.facturas.map((f, j) => `<div class="bbp-f" data-f="${j}">${ed ? `<input data-k="numero" value="${esc(f.numero || '')}" placeholder="No. de factura" aria-label="Número de factura"><input type="number" step="0.01" min="0" data-k="abono" value="${q2(f.abono) ? q2(f.abono).toFixed(2) : ''}" class="num" aria-label="Valor pagado de la factura">` : `<span class="notranslate">${esc(f.numero || 'Sin factura')}</span><b class="num"${f.compra_id ? window.DETALLE.attr(window.DETALLE.doc.compra(f.compra_id)) : ''}>${m2(f.abono)}</b>`}
          ${notaFac(f)}${ed ? `<button type="button" class="icono-boton" data-a="fac-quitar" title="Quitar la factura" aria-label="Quitar la factura">${ico('ti-x')}</button>` : ''}</div>`).join('')}${l.cuenta_id && resto > 0 ? `<div class="bbp-f"><span>${l.tipo === 'IMPUESTO' ? 'Impuesto' : l.tipo === 'COMISION' ? 'Comisión' : esCredito(r) ? 'Valor recibido' : conCuenta(r) ? 'Valor trasladado' : 'Sin factura'}</span><b class="num">${m2(resto)}</b></div>` : ''}${l.facCliente || (i === 0 && r.datos?.factura) ? `<div class="bbp-f"><span>${ico('ti-file-invoice')} Factura de venta <span class="notranslate">${esc(l.facCliente || r.datos.factura)}</span></span></div>` : ''}${ed ? pistasHtml(l) + extra(l, i) : ''}`}</td>
        <td class="num" data-c="Monto">${ed && libre(l) ? `<input type="number" step="0.01" min="0" data-k="monto" value="${l.monto || ''}" class="num" aria-label="Monto">` : `<b>${m2(l.monto)}</b>`}</td>
        <td data-c="Revisión">${!l.operada ? '<span class="bec-chip gr" title="El banco no la operó: no se contabiliza">No operada</span>' : x === 'prov' ? `<span class="bec-chip amb" title="Se puede registrar así y completarlo después">${ico('ti-clock')} Falta ${l.esEmp ? (l.empleado_id ? 'la nómina' : 'el empleado') : soloCta || (l.tipo && l.tipo !== 'PAGO') ? 'la cuenta' : 'el proveedor'}</span>` : x === 'suma' ? `<span class="bec-chip rj">${sf < l.monto ? 'Faltan' : 'Sobran'} ${m2(Math.abs(q2(l.monto - sf)))}</span>` : x === 'reg' ? '<span class="bec-chip amb">Factura por registrar</span>' : `<span class="bec-chip ok">${ico('ti-circle-check')} Cuadra</span>`}${l.operada && l.estatus ? `<small>${esc(l.estatus)}</small>` : ''}
          ${ed && libre(l) ? `<button type="button" class="icono-boton" data-a="lin-quitar" title="Quitar el pago" aria-label="Quitar el pago">${ico('ti-trash')}</button>` : ''}</td></tr>`; }).join('')}
      </tbody><tfoot><tr><td colspan="${tp ? 5 : 4}">${r.lineas.length} pago${r.lineas.length === 1 ? '' : 's'}</td><td class="num">${m2(r.lineas.reduce((t, l) => t + Number(l.monto || 0), 0))}</td><td></td></tr></tfoot></table></div>`;
  }
  const verGuardada = (sb, r) => window.CRE.verDocumentos(sb, [{ id: r.id, ruta: r.ruta, nombre: r.archivo?.name || r.archivo || `Boleta ${r.lote}`, tipo: r.tipo || r.archivo?.type, bucket: BUCKET, grupo: `Lote ${r.lote || ''}`, creado_en: r.cargada_en || r.creado_en }], r.id);
  const notaTxt = (n, r) => `Ya hay una ${nomNota(r)} por el mismo valor: folio ${n.folio} del ${fmt.fechaDia(n.fecha)}, documento ${n.numero_documento || '—'}${n.tercero_nombre ? `, ${n.tercero_nombre}` : ''}${n.descripcion ? ` («${n.descripcion}»)` : ''}.`;
  async function contabilizar(sb, id) {
    let forzar = false, visto = false;
    for (;;) {
      const { data, error } = await sb.rpc('banco_boleta_contabilizar', { p_boleta: id, p_forzar: forzar });
      if (!error) { window.FIN.aviso(`${data.existente ? `Se enlazó con la nota ${data.folio} que ya estaba registrada` : `${data.tipo === 'NOTA_CREDITO' ? 'Nota de crédito' : 'Nota de débito'} ${data.folio} creada`}${data.partida ? ` · partida ${data.partida}` : ''}${data.cuadrada ? ' · cuadrada con el estado de cuenta' : ''}`); marcas.t = 0; return data; }
      if (!forzar && /sin registrar en compras/.test(error.message)) {
        if (!window.confirm(`${error.message}\n\n¿Contabilizar de todos modos? Ese valor se carga a la cuenta por pagar del proveedor y, cuando registres la factura en compras, se liquida con esta boleta.`)) return null;
        forzar = true; continue;
      }
      // Ya hay una nota del mismo valor en bancos: se enlaza o, si es otro pago, se crea una nueva.
      if (!visto && /nota de (débito|crédito) del mismo valor/.test(error.message)) {
        visto = true; const { data: b } = await sb.from('banco_boletas').select('localidad_id, cuenta_bancaria_id, valor, fecha, datos').eq('id', id).single(), { data: ns } = await sb.rpc(esCredito(b) ? 'banco_boleta_creditos' : 'banco_boleta_notas', { p_loc: b.localidad_id, p_cuentas: [b.cuenta_bancaria_id], p_valor: b.valor, p_fecha: b.fecha }), n = ns?.[0]; if (!n) continue;
        const si = window.confirm(`${notaTxt(n, b)}\n\n¿Es este mismo pago? Al aceptar, la boleta se enlaza con esa nota y no se registra otra vez.`);
        if (!si && !window.confirm('¿Es otro pago distinto? Al aceptar se crea una nota nueva por el mismo valor.')) return null;
        const x = await sb.rpc('banco_boleta_nota', { p_boleta: id, p_mov: si ? n.id : null }); if (x.error) { window.FIN.aviso(errorDe(x.error)); return null; } continue;
      }
      window.FIN.aviso(errorDe(error)); return null;
    }
  }
  // Estado de cuenta del proveedor de un pago: saldo antes, lo que liquida la boleta y saldo después.
  let irEstado = null;
  function estadoProv(sb, r, l, conv = (c) => q2(c.pendiente)) {
    window.DETALLE.abrir(async () => {
      const { data: p, error } = await sb.from('proveedores').select('id, codigo, nombre_comercial').eq('id', l.prov).maybeSingle(); if (error || !p) throw error || new Error('El proveedor ya no existe.');
      const { data: pe, error: e2 } = await window.UI.todo(sb.from('compras_saldo').select(COLS_SALDO).eq('localidad_id', r.localidad_id).eq('estado', 'ACTIVA').gt('pendiente', 0).or(`proveedor_id.eq.${p.id},and(proveedor_id.is.null,proveedor_codigo.eq.${p.codigo})`).order('fecha_documento').order('id')); if (e2) throw e2;
      const col = window.DETALLE.col, sim = r.cta?.simbolo || 'Q', hecha = !!r.nota_folio, con = l.facturas.filter((x) => x.compra_id && x.c), sin = l.facturas.filter((x) => !x.compra_id && q2(x.abono) > 0), ids = new Set(con.map((x) => x.compra_id));
      const fs = con.map((x) => { const s = conv(x.c) ?? 0; return { x, antes: hecha ? q2(s + q2(x.abono)) : s, despues: hecha ? s : q2(s - q2(x.abono)) }; }), otras = (pe || []).filter((c) => !ids.has(c.id)), so = q2(otras.reduce((t, c) => t + (conv(c) ?? 0), 0));
      const antes = q2(so + fs.reduce((t, x) => t + x.antes, 0)), pago = q2(con.reduce((t, x) => t + q2(x.abono), 0)), sf = q2(sin.reduce((t, x) => t + q2(x.abono), 0));
      irEstado = { clave: 'CXP', key: `P${p.id}`, desde: `${String(r.fecha || fmt.hoy()).slice(0, 4)}-01-01`, hasta: fmt.hoy() };
      return { titulo: `${p.nombre_comercial} — ${p.codigo}`, sub: `Estado de cuenta del proveedor · boleta lote ${r.lote || ''} · ${sim} ${m2(l.monto)}${hecha ? ` · nota de débito ${r.nota_folio}` : ' · todavía sin contabilizar'}`, enlace: { href: '#/compras/cxp-estado', texto: 'Abrir el estado de cuenta' },
        columnas: [col('Resumen'), col(`Valor ${sim}`, 'monto')], filas: [{ valores: ['Saldo por pagar antes del pago', antes] }, { valores: ['(−) Facturas que liquida la boleta', -pago] }, ...(sf ? [{ valores: ['(−) Pagado de facturas que aún no están en compras', -sf] }] : []), { valores: ['Saldo por pagar después del pago', q2(antes - pago - sf)], tipo: 'total' }],
        secciones: [{ titulo: 'Facturas de este pago', columnas: [col('Factura'), col('Fecha'), col('Saldo antes', 'monto'), col('Este pago', 'monto'), col('Saldo después', 'monto')], total: true,
          filas: [...fs.map(({ x, antes: a, despues: d }) => ({ valores: [docTxt(x.c), fmt.fechaDia(x.c.fecha_documento), a, q2(x.abono), d], det: window.DETALLE.doc.compra(x.compra_id) })), ...sin.map((x) => ({ valores: [x.numero || 'Sin factura', 'Sin registrar en compras', '', q2(x.abono), ''] }))] },
        { titulo: 'Otras facturas pendientes del proveedor', columnas: [col('Factura'), col('Fecha'), col('Saldo', 'monto')], total: true, filas: otras.map((c) => ({ valores: [docTxt(c), fmt.fechaDia(c.fecha_documento), conv(c) ?? 0], det: window.DETALLE.doc.compra(c.id) })) }],
        nota: sf ? 'El pago de las facturas sin registrar ya queda a favor en la cuenta por pagar; al registrarlas en compras se liquidan con esta boleta.' : '' };
    });
  }
  // Liquida las facturas que se registraron en compras después de la boleta.
  async function liquidar(sb, id) {
    const { data, error } = await sb.rpc('banco_boleta_vincular', { p_boleta: id }); if (error) { window.FIN.aviso(errorDe(error)); return false; }
    window.FIN.aviso(data.facturas ? `Se liquidaron ${data.facturas} factura(s) por ${m2(data.valor)}.${data.aviso ? ` ${data.aviso}` : ''}` : data.aviso || 'Las facturas de la boleta todavía no están registradas en compras.'); marcas.t = 0; return data.facturas > 0;
  }
  // Marca «Boleta lote X» de los documentos bancarios pagados con boleta, en las demás pantallas.
  const marcas = { t: 0, m: new Map(), p: null };
  const chipBol = (b) => `<button type="button" class="bec-chip az bbp-marca" data-bolv="${b.id}" title="Boleta de pago del banco: ver el documento, sus proveedores y sus facturas">${ico('ti-receipt-2')} Boleta lote ${esc(b.lote)}</button>`;
  function leerMarcas() {
    if (marcas.p) return marcas.p; if (Date.now() - marcas.t < 60000) return Promise.resolve();
    marcas.p = window.UI.todo(window.FIN.sb.from('banco_boletas').select('id, lote, movimiento_id').eq('estado', 'REGISTRADA').not('movimiento_id', 'is', null).order('id')).then(({ data }) => { if (data) marcas.m = new Map(data.map((b) => [b.movimiento_id, b])); }, () => {}).then(() => { marcas.t = Date.now(); marcas.p = null; });
    return marcas.p;
  }
  function marca(mov) {
    if (!mov) return ''; const b = marcas.m.get(Number(mov));
    if (Date.now() - marcas.t >= 60000) leerMarcas().then(() => setTimeout(() => document.querySelectorAll('[data-bolm]').forEach((e) => { const x = marcas.m.get(Number(e.dataset.bolm)); e.innerHTML = x ? chipBol(x) : ''; })));
    return `<span data-bolm="${Number(mov)}">${b ? chipBol(b) : ''}</span>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-bolv]'); if (b) { e.preventDefault(); e.stopPropagation(); return ventana(window.FIN.sb, Number(b.dataset.bolv)); }
    if (irEstado && e.target.closest?.('a[data-dt-ir][href="#/compras/cxp-estado"]')) try { sessionStorage.setItem('estado-cuenta', JSON.stringify(irEstado)); } catch { /* sin almacenamiento */ }
  }, true);

  // Ventana de la línea del estado de cuenta: la boleta, su asiento y el botón que la contabiliza y la cuadra.
  async function ventana(sb, id, listo, pal0 = 'pagos') {
    let r; try { r = await leerDetalle(sb, id); } catch (e) { return window.FIN.aviso(errorDe(e)); }
    const [a, revs] = await Promise.all([asientoDe(sb, r), V.leerRev(sb, id)]), mal = r.lineas.map(falla).find((x) => x === 'prov' || x === 'suma'), hecha = !!r.nota_folio; let pal = pal0, cx = null;
    const velo = document.createElement('div'); velo.className = 'modal-velo bbp-velo';
    velo.innerHTML = `<section class="modal bbp-vent bbp-alta" role="dialog" aria-modal="true" aria-label="Boleta de pago"><header class="modal-cab"><div class="modal-titulo"><h2>${V.esIgss(r) ? 'Planilla del IGSS · referencia' : 'Boleta de pago · lote'} <span class="notranslate">${esc(r.lote)}</span></h2><small>${fmt.fechaDia(r.fecha)} · ${esc(r.convenio || 'Pago a proveedores')} · ${m2(r.valor)}</small></div>${chipPaso(r.paso, r.sin_liquidar)}${/CUADRADA|CONCILIADA|BANCO/.test(r.situacion) ? chipSit(r.situacion) : ''}
      <button type="button" class="icono-boton" data-v="cerrar" aria-label="Cerrar">${ico('ti-x')}</button></header>
      <div class="bbp-vc">${encabezado(r)}${pasosHtml(r)}<div class="bbp-vp"></div></div>
      <footer class="bbp-pie">${r.ruta ? `<button type="button" class="boton secundario-sm" data-v="ver">${ico('ti-file-search')} Ver documento</button>` : ''}<a class="boton secundario-sm" href="#/caja-bancos/boletas-pago-proveedores/${r.id}" data-v="cerrar">${ico('ti-external-link')} Abrir la boleta</a><span class="bec-esp"></span>
      ${mal && !r.nota_enlazar_id && !hecha ? '<small>Corrige el proveedor o las facturas en Boletas de Pago a Proveedores.</small>' : ''}<button type="button" class="boton secundario-sm" data-v="cerrar">Cerrar</button>
      ${hecha || r.estado === 'ANULADA' || !window.FIN.puedeEditarCatalogos() ? '' : `<button type="button" class="boton primario-sm" data-v="conta" ${(mal || a.error) && !r.nota_enlazar_id ? 'disabled' : ''}>${ico('ti-checks')} Contabilizar y cuadrar</button>`}</footer></section>`;
    document.body.appendChild(velo);
    const fin = () => { document.removeEventListener('keydown', esc1); velo.remove(); }, esc1 = (e) => { if (e.key === 'Escape' && !document.querySelector('.cre-vis, .dt-velo')) fin(); };
    document.addEventListener('keydown', esc1);
    const pinta = () => { velo.querySelector('.bbp-vp').innerHTML = `${V.barra(r, palDe(r, pal), revs.length)}<div class="bbp-pc">${paletaHtml(r, pal, { a, cx, revs })}</div>`; V.paginar(velo); if (pal === 'banco' && !r.bx) V.leerBanco(sb, r).then((x) => { r.bx = x; }, (e) => { r.bx = { error: errorDe(e) }; }).then(() => { if (velo.isConnected && pal === 'banco') pinta(); }); if (palDe(r, pal) === 'cxp' && !cx) V.leerCxp(sb, r).then((x) => { cx = x; }, (e) => { cx = { error: errorDe(e) }; }).then(() => { if (velo.isConnected && pal === 'cxp') pinta(); }); };
    V.vigilar(velo, () => velo); pinta();
    velo.onclick = async (e) => {
      const bp = e.target.closest('[data-bpal]'); if (bp) { pal = bp.dataset.bpal; return pinta(); }
      const rd = e.target.closest('[data-rdoc]'); if (rd) { const v = revs.find((x) => x.id === Number(rd.dataset.rdoc)); return V.documento(v, v.nota); }
      const p = e.target.closest('[data-ecp]'); if (p) return estadoProv(sb, r, r.lineas[Number(p.dataset.ecp)]);
      const bc = e.target.closest('[data-bac]'); if (bc) return V.accionBanco(sb, r, bc, async () => { fin(); listo?.({}); await ventana(sb, id, listo, 'banco'); }, errorDe);
      const v = e.target.closest('[data-v]')?.dataset.v; if (e.target === velo || v === 'cerrar') return fin();
      if (v === 'ver') return verGuardada(sb, r);
      if (v === 'conta') { const b = e.target.closest('button'); b.disabled = true; const x = await contabilizar(sb, id); if (x) { fin(); listo?.(x); } else b.disabled = false; }
    };
  }
  // Contenido de cada paleta de la boleta.
  const palDe = (r, pal) => (V.esIgss(r) && !/banco|rev/.test(pal) ? 'pagos' : pal);
  const paletaHtml = (r, p0, { a, cx, revs, ed, extra, em }, pal = palDe(r, p0)) => (V.esIgss(r) && pal === 'pagos' ? V.igss.vista(r, ed, a, { tablaAsiento, lazos }) : pal === 'cxp' ? V.vistaCxp(cx) : pal === 'banco' && r.id ? V.vistaBanco(r, r.bx, window.FIN.puedeEditarCatalogos()) : pal === 'asiento' ? `${r.id ? lazos(r) : ''}${tablaAsiento(a)}` : pal === 'datos' ? datosDoc(r, ed) : pal === 'rev' ? V.vistaRev(revs) : tablaLineas(r, ed, extra, em));
  // Documentos ligados a la boleta: nota de débito, partida y línea del estado de cuenta.
  const lazos = (r) => `<div class="bbp-lazos"><span>${ico('ti-file-dollar')} Nota de débito: ${r.nota_folio ? `<b${window.DETALLE.attr(window.DETALLE.doc.banco(r.movimiento_id))}>${r.nota_folio}</b>` : '<b>—</b>'}</span><span>${ico('ti-book-2')} Partida: ${r.partida_id ? `<b${window.DETALLE.attr(window.DETALLE.doc.partida(r.partida_id))}>${r.partida_mes}-${r.partida_numero}</b>` : '<b>—</b>'}</span>
      <span>${ico('ti-building-bank')} Estado de cuenta: <b>${r.ec_linea_id ? `${fmt.fechaDia(r.ec_fecha)} · doc. ${esc(r.ec_documento || '—')}` : 'Todavía no aparece'}</b></span><span>${ico('ti-scale')} Conciliación: <b>${r.conciliado ? 'Conciliada' : 'Pendiente'}</b></span></div>`;
  // ---------- Registro automático (script 762) ----------
  // Registra lo que el banco trae y no está en contabilidad; lo que no se puede identificar vuelve con su motivo.
  async function auto(sb, loc, estado = null, forzar = false) { const { data, error } = await sb.rpc('banco_auto_procesar', { p_loc: loc, p_estado: estado, p_forzar: forzar }); if (error) throw error; return data; }
  const TIPO_DOC = { DEPOSITO: 'Depósito', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito', CHEQUE: 'Cheque' };
  function autoVer(z, simM) {
    const D = window.DETALLE, c = D.col, no = z.pendientes || [], v = (x, n = x.valor) => `${simM(x.moneda)} ${m2(n)}`, det = (x) => (x.partida_id ? D.doc.partida(x.partida_id) : D.doc.banco(x.mov));
    const base = (x) => [x.documento || '', fmt.fechaDia(x.fecha), TIPO_DOC[x.tipo] || x.tipo, String(x.folio)], cb0 = [c('Documento'), c('Fecha'), c('Tipo'), c('Folio')], fin = [c('Cuenta contable'), c('Cómo se identificó'), c('Póliza'), c('Valor', 'valor')];
    const sec = (titulo, xs, via) => xs?.length && { titulo: `${titulo} · ${xs.length}`, columnas: [...cb0, ...fin], filas: xs.map((x) => ({ valores: [...base(x), x.cuenta || '', via || x.via || '', x.poliza || '', v(x)], det: det(x) })) };
    const hay = ['registrados', 'referencias', 'contabilizados', 'cobros'].some((k) => z[k]?.length);
    return D.abrir({ titulo: 'Registro automático de documentos', sub: `${autoTxt(z)} · ${no.length} por revisar`, vacio: 'No hay documentos pendientes de registrar.',
      secciones: [sec('Ya registrados: solo se hizo referencia', z.referencias), sec('Registrados en contabilidad', z.registrados), sec('Póliza creada a documentos que no la tenían', z.contabilizados, 'Detalle del documento'),
        z.cobros?.length && { titulo: `Rebajados de cuentas por cobrar · ${z.cobros.length}`, columnas: [...cb0, c('Cliente'), c('Factura'), c('Cómo se identificó'), c('Aplicado', 'valor'), c('Saldo de la factura', 'valor'), c('Observación')], filas: z.cobros.map((x) => ({ valores: [...base(x), x.cliente || '', x.facturas || '', x.via || '', v(x, x.abono), v(x, x.saldo), x.nota || ''], det: det(x) })) },
        no.length && { titulo: `Por revisar · ${no.length}`, columnas: [c('Documento'), c('Fecha'), c('Descripción del banco'), c('Por qué no se registró'), c('Valor', 'valor')], filas: no.map((x) => ({ valores: [x.documento || '', fmt.fechaDia(x.fecha), x.detalle || '', x.motivo || '', v(x)] })) }].filter(Boolean),
      nota: hay ? 'Haz clic en un documento para ver su póliza.' : null });
  }
  const autoN = (z) => ['registrados', 'referencias', 'contabilizados', 'cobros'].reduce((t, k) => t + (z?.[k]?.length || 0), 0);
  const autoTxt = (z) => [[z.referencias, 'ya registrados'], [z.registrados, 'registrados'], [z.contabilizados, 'con póliza nueva'], [z.cobros, 'con factura rebajada']].filter(([x]) => x?.length).map(([x, t]) => `${x.length} ${t}`).join(' · ') || 'Sin cambios';
  // Botón corto de la tabla hacia la póliza de la boleta.
  const irPol = (r, corto) => (r?.partida_id ? `<button type="button" class="bec-ir${corto ? ' corto' : ''}" data-ir-pol="${r.partida_id}" title="Ir a la póliza ${r.partida_mes}-${r.partida_numero}" aria-label="Ir a la póliza ${r.partida_mes}-${r.partida_numero}">${ico('ti-book-2')}${corto ? '' : `<span><small>Póliza</small><b class="notranslate">${r.partida_mes}-${r.partida_numero}</b></span>`}</button>` : '');
  // Botones de la boleta hacia contabilidad: su documento bancario (cheque, nota o depósito) y su póliza.
  const docContable = (r) => (r.nota_folio
    ? `<button type="button" class="boton secundario-sm bbc-doc" data-ir-mov="${r.movimiento_id}" title="Ver el documento registrado en contabilidad">${ico('ti-file-dollar')} ${r.datos?.naturaleza === 'CREDITO' ? 'Nota de crédito' : 'Nota de débito'} <b class="notranslate">${r.nota_folio}</b></button>${r.partida_id ? `<button type="button" class="boton secundario-sm bbc-doc" data-ir-pol="${r.partida_id}" title="Ver la póliza del documento">${ico('ti-book-2')} Póliza <b class="notranslate">${r.partida_mes}-${r.partida_numero}</b></button>` : ''}`
    : `<button type="button" class="boton secundario-sm bbc-doc" disabled title="Todavía no está registrado en contabilidad.">${ico('ti-file-off')} Sin registrar en contabilidad</button>`);
  window.BOLETAS = { auto, autoVer, autoN, autoTxt, ventana, marca, PASOS, chipPaso, chipSit, errorDe, asiento: async (sb, id) => asientoDe(sb, await leerDetalle(sb, id)) };

  // ===================== Pantalla =====================
  window.PANTALLAS['boletas-pago-proveedores'] = function (cont, modulo, extra) {
    const ctx = montar(cont, { titulo: 'Boletas de Pago a Proveedores', icono: 'ti-receipt-2', clase: 'bk-movimientos bm-solo bbp', grupo: 'Bancos · Procesos' });
    let delProv = null;
    const K = window.BOLETA_CARGAS, pv = window.PROV.usar(ctx, cont, async () => { await leerProv(); if (f.tab !== 'boletas') { f.tab = 'boletas'; filtros(); } await elegir(visibles().some((x) => x.id === sel) ? sel : visibles()[0]?.id ?? null); });
    const { sb } = ctx, aviso = (t) => window.FIN.aviso(t);
    const f = { tab: 'boletas', pal: 'pagos', con: 'lista', anio: Number(fmt.hoy().slice(0, 4)), mes: 0, sit: '', buscar: '', nc: null };
    let cuentas = [], contables = [], provs = [], aprendidas = new Map(), lista = [], sel = null, det = null, asiento = null, reglas = null, rev = [], act = -1, avance = '', ocupado = false, editando = false, pend = null, turno = 0, avisosLiq = [], cx = null, revs = [], repes = [], resumen = null, codigos = new Map(), rep = null, abrir = Number(extra) || null;
    const MESES = ['Todos', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const etqP = (p) => `${p.nombre_comercial || p.nombre_fiscal || ''} — ${p.codigo}`, provDe = (id) => provs.find((p) => p.id === id);
    const simMon = (id) => ctx.moneda(id)?.simbolo || 'Q', cb = (id) => cuentas.find((c) => c.id === Number(id)), simDe = (id) => ctx.moneda(cb(id)?.moneda_id)?.simbolo || 'Q';
    const codDe = (r) => (r ? codigos.get(`B${r.id}`) || codigos.get(`C${r.carga_id}`) : null), codTxt = (r) => codDe(r)?.documento || '';
    const leerCodigos = async () => { const loc = ctx.sel.loc, m = await window.BOLETA_CARGAS.mapa(sb, loc); if (loc === ctx.sel.loc) codigos = m; };
    const enRev = () => act >= 0 && act < rev.length, r0 = () => (enRev() ? rev[act] : det);

    // Datos del banco, la cuenta y la moneda de la boleta en revisión.
    const ctaDe = (r) => { const c = cb(r.cuenta_bancaria_id); if (!c) return null; const m = ctx.moneda(c.moneda_id), l = ctx.localidad(ctx.sel.loc); return { banco: ctx.banco(c.banco_id)?.nombre, numero: c.numero, nombre: c.nombre, moneda: m?.nombre, simbolo: m?.simbolo, iso: m?.iso, empresa: l ? `${l.codigo} · ${l.nombre_comercial}` : '' }; };
    async function iniciar() {
      if (!await ctx.cargarBase()) return;
      // Llega de otra pantalla con la boleta que se quiere ver.
      if (abrir) { const { data } = await sb.from('banco_boletas').select('localidad_id, fecha').eq('id', abrir).maybeSingle(), l = data && ctx.localidad(data.localidad_id); if (l) { ctx.sel.loc = l.id; ctx.sel.org = l.organizacion_id; f.anio = Number(data.fecha.slice(0, 4)); } else abrir = null; }
      await empresa();
    }
    async function empresa() {
      rev = []; act = -1; rep = null; avisosLiq = []; det = null; sel = null; asiento = null; editando = false; pend = null; cx = null; revs = []; repes = []; resumen = null; f.sit = '';
      filtros(); ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>'; if (!ctx.sel.loc) return;
      const loc = ctx.sel.loc;
      const [cs, ct, pv, ap] = await Promise.all([ctx.cuentasBancarias(), ctx.cuentasContables(), window.UI.todo(sb.from('proveedores').select('id, codigo, nombre_comercial, nombre_fiscal, titular_cuenta, cuenta_bancaria, nit, banco_id, tipo_cuenta, moneda_id').eq('localidad_id', loc).order('nombre_comercial').order('id')),
        window.UI.todo(sb.from('banco_boleta_cuentas').select('cuenta, proveedor_id, cuenta_id').eq('localidad_id', loc).order('cuenta'))]);
      if (loc !== ctx.sel.loc) return;
      if (ap.error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(errorDe(ap.error))}</p>`; return; }
      cuentas = cs.filter((x) => x.activo !== false); contables = ct.filter((x) => x.movimiento); provs = pv.data || []; aprender(ap.data);
      const { data: rg } = await sb.rpc('banco_boleta_reglas_ver', { p_loc: loc, p_cuenta_bancaria: cuentas.find((c) => c.cuenta_id)?.id || 0 }); reglas = rg || { momento: 'REGISTRAR' };
      if (ctx.admin) {
        // Facturas que se registraron en compras después de su boleta: se liquidan solas.
        const { data: v } = await sb.rpc('banco_boleta_vincular_todas', { p_loc: loc }); if (loc !== ctx.sel.loc) return;
        avisosLiq = v?.avisos || []; if (v?.facturas) { marcas.t = 0; aviso(`Se liquidaron ${v.facturas} factura(s) por ${m2(v.valor)} que ya se registraron en compras.`); }
        await traerCargas(loc); if (loc !== ctx.sel.loc) return;
      }
      const id = abrir; abrir = null; await cargar(id || undefined);
      if (!id && rev.length) await elegirRev(0);
    }
    // Lo que se eligió antes para cada cuenta destino (o formulario de impuestos): su proveedor y su cuenta contable.
    const llave = (s) => (/^[A-Z]{2,}/i.test(String(s || '').trim()) ? String(s).trim().toUpperCase() : cta0(s)), aprender = (xs) => { aprendidas = new Map((xs || []).map((x) => [llave(x.cuenta), x])); };
    // Documentos cargados que no se han registrado: siguen en la revisión con lo que se corrigió.
    async function traerCargas(loc) {
      const { data } = await window.UI.todo(sb.from('banco_boleta_cargas').select('*').eq('localidad_id', loc).is('boleta_id', null).order('id')); if (!data?.length) return;
      const ids = [...new Set(data.flatMap((c) => (c.datos.lineas || []).flatMap((l) => (l.facturas || []).map((x) => x.compra_id))).filter(Boolean))], cs = new Map();
      for (let i = 0; i < ids.length; i += 200) ((await sb.from('compras_saldo').select(COLS_SALDO).in('id', ids.slice(i, i + 200))).data || []).forEach((c) => cs.set(c.id, c));
      rev = data.map((c) => ({ lote: '', fecha: '', monto_total: null, cuenta_bancaria_id: null, avisos: [], lineas: [], ...c.datos, localidad_id: loc, sel: true, carga_id: c.id, ruta: c.ruta, archivo: { name: c.archivo || 'boleta', size: c.tamano, type: c.tipo }, cargada_en: c.cargada_en, cargada_por: c.usuario }));
      if (rev.some((r) => r.lineas.some((l) => l.esEmp))) await EMP.leer();
      rev.forEach((r) => r.lineas.forEach((l) => { l.facturas = (l.facturas || []).map((x) => { const k = cs.get(x.compra_id) || null; return tope({ ...x, c: k }, r); }); }));
      await Promise.all(rev.map(revisar));
      // Los que se leyeron con una versión anterior y siguen sin cuenta o sin proveedor se vuelven a leer.
      for (const r of rev) if (!r.ya && r.datos?.formato !== 'LOTE' && (r.lector || 1) < window.BOLETA_LECTOR.VERSION && (faltan(r).length || r.lineas.some((l) => falla(l) === 'prov'))) { try { await releer(r); } catch { r.lector = window.BOLETA_LECTOR.VERSION; } anotar(r); }
    }
    async function elegirRev(i) { f.nc = null; act = i; sel = null; det = null; asiento = null; editando = false; pend = null; revs = []; if (/rev|banco/.test(f.pal)) f.pal = 'pagos'; await repintar(); }
    async function cargar(id) {
      const t = ++turno; let q = sb.from('banco_boletas_vista').select('*').eq('localidad_id', ctx.sel.loc).gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`);
      const [{ data, error }] = await Promise.all([window.UI.todo(q.order('fecha', { ascending: false }).order('id', { ascending: false })), leerCodigos()]); if (t !== turno) return;
      if (error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(errorDe(error))}</p>`; return; }
      lista = data || []; incompletas = new Set(lista.filter((x) => x.datos?.pendiente?.length).map((x) => x.id)); const po = lista.filter((x) => /^POR/.test(x.situacion)).map((x) => x.id);
      for (let i = 0; i < po.length; i += 200) ((await sb.from('banco_boleta_lineas').select('boleta_id').in('boleta_id', po.slice(i, i + 200)).eq('operada', true).is('proveedor_id', null).is('cuenta_id', null)).data || []).forEach((l) => incompletas.add(l.boleta_id)); if (t !== turno) return;
      filtros(); await elegir(id ?? (lista.some((x) => x.id === sel) ? sel : visibles()[0]?.id ?? null));
    }
    async function elegir(id) {
      f.nc = null;
      act = -1; sel = id; editando = false; pend = null; cx = null; comp.cerrar(); if (!id) { det = null; asiento = null; revs = []; return pintar(); }
      const t = ++turno;
      try { const [d, rv] = await Promise.all([leerDetalle(sb, id), V.leerRev(sb, id)]), a = await asientoDe(sb, d); if (t !== turno) return; det = d; asiento = a; revs = rv; cx = null; } catch (e) { aviso(errorDe(e)); }
      pintar(); if (completable(det)) { await comp.abrir(det); if (t === turno || comp.activa(det)) pintar(); }
    }
    // Boleta pendiente de aplicar: se completa ahí mismo con el proveedor y su cuenta bancaria (script 768).
    const completable = (r) => !!r && ctx.admin && !enRev() && r.estado === 'REGISTRADA' && !r.nota_folio && !codDe(r)?.copia && !V.esIgss(r) && !r.datos?.pendiente?.length && !faltan(r).length;
    const valorQ = (l, r) => (ctx.moneda(cb(r.cuenta_bancaria_id)?.moneda_id)?.iso === 'GTQ' ? q2(l.monto) : q2(l.monto * (Number(r.tipo_cambio) || 1)));
    const EMP = window.BOLETA_EMPLEADO({ sb, loc: () => ctx.sel.loc, valorQ, cuentaTxt: (id) => cuentaTxt(id), aviso });
    const comp = window.BOLETA_COMPLETAR({ sb, ctx, COLS: COLS_SALDO, falla, conCuenta, etqP, pistasHtml, errorDe, provs: () => provs, cuenta: cb, cuentaTxt: (id) => cuentaTxt(id), enCuenta: (c, r) => enCuenta(c, r), tope: (x, r) => tope(x, r), topes: (r) => topes(r), ponerCambio: (r) => ponerCambio(r), pistas: (r, l) => pistas(r, l), revisar: (r) => revisar(r), carga: (r) => carga(r), emp: EMP, pintar: () => pintar(), repintar: () => repintar(),
      simple: (r) => /tipo de cambio/.test(faltaTxt(r)), buscarProv: (v) => buscarProv(v), buscarCta: (v) => buscarCta(v),
      listo: async (d) => {
        marcas.t = 0; rep = null; EMP.olvidar(); const loc = ctx.sel.loc, [pv, ap] = await Promise.all([d.proveedores?.length ? sb.from('proveedores').select('id, codigo, nombre_comercial, nombre_fiscal, titular_cuenta, cuenta_bancaria, nit, banco_id, tipo_cuenta, moneda_id').in('id', d.proveedores.map((x) => x.id)) : {}, window.UI.todo(sb.from('banco_boleta_cuentas').select('cuenta, proveedor_id, cuenta_id').eq('localidad_id', loc).order('cuenta'))]);
        (pv.data || []).forEach((p) => { const i = provs.findIndex((x) => x.id === p.id); if (i >= 0) provs[i] = p; else provs.push(p); }); if (ap.data) aprender(ap.data); await cargar(d.id);
      } });
    const buscarProv = (v) => (!v ? null : provs.find((x) => etqP(x) === v) || provs.find((x) => String(x.codigo) === v) || provs.find((x) => norm(x.nombre_comercial) === norm(v)) || null);
    const buscarCta = (v) => (!v ? null : contables.find((x) => `${x.nombre} — ${x.codigo}` === v) || contables.find((x) => x.codigo === v) || null);
    // Boletas con algún renglón del proveedor elegido.
    async function leerProv() { delProv = null; if (!pv.activo) return; const { data } = await window.UI.todo(pv.q(sb.from('banco_boleta_lineas').select('id, boleta_id')).order('id')); delProv = new Set((data || []).map((x) => x.boleta_id)); }
    // Boletas registradas a las que les falta el proveedor, la cuenta u otro dato.
    let incompletas = new Set();
    const visibles = () => { const b = norm(f.buscar); return lista.filter((x) => (!pv.activo || !delProv || delProv.has(x.id)) && (!f.mes || Number(x.fecha.slice(5, 7)) === f.mes) && (!f.sit || (f.sit === 'PEND' ? /^POR/.test(x.situacion) : f.sit === 'LIQ' ? x.paso !== 'ANULADA' && x.sin_liquidar > 0 : x.paso === f.sit)) && (!b || norm(`${x.lote} ${x.numero} ${x.convenio} ${x.valor} ${x.nota_folio || ''} ${x.usuario_creador || ''} ${codTxt(x)}`).includes(b))); };
    function filtros() {
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}"></label>
        <label class="campo"><span>Mes</span><select name="mes">${MESES.map((m, i) => `<option value="${i}" ${i === f.mes ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label class="campo"><span>Estado</span><select name="sit"><option value="">Todos</option>${[...PASOS.filter((p) => p[0] !== 'APLICADA').map((p) => [p[0], p[1]]), ['ANULADA', 'Anulada'], ['PEND', 'Pendientes de aplicar'], ['LIQ', 'Con facturas por liquidar']].map(([s, t]) => `<option value="${s}" ${f.sit === s ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="campo"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Lote, nota o carga"></label>`);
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
    // Saldo de la factura en la moneda de la cuenta: una cuenta en dólares paga facturas en quetzales al cambio de la boleta.
    const cruzada = (c, r) => { const m = cb(r.cuenta_bancaria_id)?.moneda_id; return !!m && c.moneda_id !== m && ctx.moneda(m)?.iso !== 'GTQ'; };
    const enCuenta = (c, r) => { const m = cb(r.cuenta_bancaria_id)?.moneda_id; if (!m || c.moneda_id === m) return q2(c.pendiente); if (ctx.moneda(m)?.iso === 'GTQ') return q2(Number(c.pendiente) * (Number(c.tipo_cambio) || 1)); return ctx.moneda(c.moneda_id)?.iso === 'GTQ' && Number(r.tipo_cambio) > 0 ? q2(Number(c.pendiente) / Number(r.tipo_cambio)) : null; };
    const tope = (x, r) => { if (x.c) { x.max = enCuenta(x.c, r); x.fx = cruzada(x.c, r); } return x; }, topes = (r) => r.lineas.forEach((l) => l.facturas.forEach((x) => tope(x, r)));
    async function buscarFacturas(nums) {
      const out = []; for (let i = 0; i < nums.length; i += 100) { const { data } = await sb.from('compras_saldo').select(COLS_SALDO).eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVA').in('documento', nums.slice(i, i + 100)).limit(1000); out.push(...(data || [])); }
      return out;
    }
    const provDeCompra = (c) => provs.find((p) => p.id === c.proveedor_id) || provs.find((p) => c.proveedor_codigo != null && String(p.codigo) === String(c.proveedor_codigo));
    // Reparte el monto del pago entre sus facturas; lo que no se encontró en compras queda en un solo valor por registrar.
    function repartir(l, r) {
      let resta = q2(l.monto); const si = l.facturas.filter((x) => x.c), no = l.facturas.filter((x) => !x.c && x.numero);
      si.forEach((x) => { tope(x, r); x.abono = Math.min(x.max ?? 0, resta); resta = q2(resta - x.abono); });
      // En otra moneda, los centavos del tipo de cambio van a la última factura (diferencial cambiario).
      const u = si[si.length - 1]; if (u?.fx && !no.length && resta > 0 && resta <= u.max * 0.02) { u.abono = q2(u.abono + resta); resta = 0; }
      l.facturas = [...si, ...(no.length ? [{ numero: no.map((x) => x.numero).join(', '), compra_id: null, abono: resta, c: null }] : [])];
    }
    const repartirIgss = (r) => V.igss.repartir(sb, r, ctx.sel.loc, cuentaTxt, (k) => aprendidas.get(llave(k))?.cuenta_id);
    const propia = (t) => { const l = ctx.localidad(ctx.sel.loc); return !!t && [l?.nombre_comercial, l?.nombre_fiscal].some((x) => x && window.BOLETA_LECTOR.mismaEmpresa(x, t)); };
    const pistas = async (r, l) => (!r.cuenta_bancaria_id || !(l.monto > 0) ? null : (await sb.rpc('banco_boleta_pistas', { p_loc: ctx.sel.loc, p_cuenta_bancaria: Number(r.cuenta_bancaria_id), p: { naturaleza: r.datos?.naturaleza || 'DEBITO', clase: r.datos?.clase || 'PAGO', valor: q2(l.monto), fecha: r.fecha || null, numero: r.datos?.numero || '', nombre: l.nombre || '' } })).data);
    // Dinero recibido o traspaso: la cuenta contable que la empresa ha usado en casos iguales.
    async function reconocerCuenta(r) {
      await Promise.all(r.lineas.map(async (l) => {
        Object.assign(l, { tipo: 'PAGO', prov: null, provTxt: '', via: '', facturas: [], cuenta_id: null, ctaTxt: '', viaCta: '', facCliente: '', pistas: null }); const p = await pistas(r, l); if (!p) return;
        if (p.cliente) l.nombre = p.cliente; if (p.factura) l.facCliente = p.factura;
        if (p.cuenta_id && cuentaTxt(p.cuenta_id)) Object.assign(l, { cuenta_id: p.cuenta_id, ctaTxt: cuentaTxt(p.cuenta_id), viaCta: p.via });
      }));
    }
    async function reconocer(r) {
      if (V.esIgss(r)) return repartirIgss(r); if (conCuenta(r)) return reconocerCuenta(r);
      await EMP.leer(r.id || null);
      const cs = await buscarFacturas([...new Set(r.lineas.flatMap((l) => l.numeros || []))]);
      const usd = ctx.moneda(cb(r.cuenta_bancaria_id)?.moneda_id)?.iso !== 'GTQ' && !!r.cuenta_bancaria_id;
      await Promise.all(r.lineas.map(async (l) => {
        const sab = l.cuenta ? aprendidas.get(llave(l.cuenta)) : null, ponCta = (id, via) => { if (!id || !cuentaTxt(id)) return; l.cuenta_id = id; l.ctaTxt = cuentaTxt(id); l.viaCta = via; };
        if (l.tipo && l.tipo !== 'PAGO') {
          l.facturas = []; if (sab?.cuenta_id && l.tipo === 'IMPUESTO') return ponCta(sab.cuenta_id, 'La que se usó antes'); if (!r.cuenta_bancaria_id) return;
          const { data } = await sb.rpc('banco_boleta_sugerir', { p_loc: ctx.sel.loc, p_cuenta_bancaria: r.cuenta_bancaria_id, p_prov: null, p_monto: l.monto, p_tipo: l.tipo }); if (data) ponCta(data.cuenta_id, data.via); return;
        }
        const ap = provs.find((p) => p.id === sab?.proveedor_id), pc = l.cuenta && provs.find((p) => p.cuenta_bancaria && cta0(p.cuenta_bancaria) === cta0(l.cuenta)), pn = propia(l.nombre) ? null : porNombre(l.nombre), guia = ap || pc || pn;
        l.facturas = (l.numeros || []).map((n) => { const xs = cs.filter((c) => c.documento === n), c = xs.find((x) => guia && provDeCompra(x)?.id === guia.id) || xs.sort((a, b) => b.pendiente - a.pendiente)[0] || null; return { numero: n, compra_id: c?.id || null, c, abono: 0 }; });
        // Pago a un empleado: por su cuenta o su nombre, si no es de un proveedor.
        const em = !guia && !l.facturas.some((x) => x.c) ? EMP.reconocer(l) : null; if (em) return EMP.poner(l, em[0], r, em[1]);
        // Las facturas mandan: si todas son del mismo proveedor, ese es, aunque el banco pague a la cuenta de otro nombre.
        const de = [...new Set(l.facturas.filter((x) => x.c).map((x) => provDeCompra(x.c)?.id))], pf = de.length === 1 && de[0] ? provDe(de[0]) : null, p = pf || guia;
        if (p) { l.prov = p.id; l.provTxt = etqP(p); l.via = pf ? 'Por sus facturas' : ap ? 'Por la cuenta del banco' : pc ? 'Por la cuenta del proveedor' : 'Por el nombre'; if (pf && pn?.id !== pf.id && !palabras(l.nombre).some((w) => w.length > 3 && palabras(etqP(pf)).includes(w))) l.via = 'Por sus facturas · el banco pagó a otro nombre'; }
        repartir(l, r);
        if (!l.prov) { const k = await pistas(r, l); l.pistas = k && ((k.compras || []).length || (k.antes || []).length) ? { compras: k.compras, antes: k.antes } : null; }
        else if (!l.facturas.length) { const u = ((await pistas(r, l))?.compras || []); const xs = u.length ? (await sb.from('compras_saldo').select(COLS_SALDO).in('id', u.map((c) => c.id))).data?.filter((c) => provDeCompra(c)?.id === l.prov) || [] : []; if (xs.length === 1) { l.facturas = [tope({ numero: xs[0].documento, compra_id: xs[0].id, c: xs[0], abono: q2(l.monto) }, r)]; l.via = `${l.via} · factura del mismo valor`; } }
        // Pago sin facturas (anticipo al exterior, devolución): la cuenta que se usó antes o la de su última nota.
        if (!l.facturas.length) { if (sab?.cuenta_id) ponCta(sab.cuenta_id, 'La que se usó antes'); else if (usd && l.prov) { const { data } = await sb.rpc('banco_boleta_sugerir', { p_loc: ctx.sel.loc, p_cuenta_bancaria: r.cuenta_bancaria_id, p_prov: l.prov, p_monto: l.monto, p_tipo: 'PAGO' }); if (data) ponCta(data.cuenta_id, data.via); } }
      }));
    }
    // Cuenta debitada: por su número, por sus últimos dígitos (el banco oculta los demás) o por el banco cuando solo hay una.
    const DE_BANCO = { 'G&T': /\bg y t\b|\bg t\b|continental/, INDUSTRIAL: /industrial/, BANRURAL: /rural/, BAC: /\bbac\b|america central/, AGROMERCANTIL: /agromercantil|\bbam\b/, CHN: /hipotecario|\bchn\b/ };
    function candidatas(r) {
      const n = String(r.cuenta_debitar || ''), isos = (c) => !r.moneda || ctx.moneda(c.moneda_id)?.iso === r.moneda, ex = n && !/[x*]/i.test(n) ? cuentas.filter((c) => cta0(c.numero) === cta0(n)) : []; if (ex.length) return { xs: ex, por: 'numero' };
      const re = r.banco ? DE_BANCO[r.banco] || new RegExp(r.banco.toLowerCase()) : null, del = re ? cuentas.filter((c) => re.test(norm(ctx.banco(c.banco_id)?.nombre)) && isos(c)) : [];
      if (/[x*]/i.test(n)) { const fin = n.match(/(\d+)\D*$/)?.[1] || '', xs = (del.length ? del : cuentas.filter(isos)).filter((c) => fin.length >= 3 && cta0(c.numero).endsWith(fin)); return { xs, por: 'final' }; }
      return n ? { xs: [], por: '' } : { xs: del, por: 'banco' };
    }
    // Tipo de cambio de la boleta: el del documento o el que se usó en bancos ese día.
    async function ponerCambio(r) {
      const m = ctx.moneda(cb(r.cuenta_bancaria_id)?.moneda_id); if (!m || m.iso === 'GTQ') { r.tipo_cambio = null; r.tcDe = ''; return; } if (r.tcFijo) return;
      if (Number(r.tipo_cambio) > 1 && !r.tcDe) { r.tcDe = 'El que dice el documento'; return; }
      const { data } = await sb.rpc('banco_boleta_cambio', { p_loc: ctx.sel.loc, p_moneda: m.id, p_fecha: r.fecha || fmt.hoy() }); r.tipo_cambio = data?.cambio ? Number(data.cambio) : null; r.tcDe = data?.cambio ? `${data.origen === 'BANCOS' ? 'El que se usó en bancos' : 'Del catálogo de tipos de cambio'} el ${fmt.fechaDia(data.fecha)}` : '';
    }

    // ---------- Arrastrar y leer ----------
    async function leer(files) {
      if (ocupado || !ctx.admin) return; const xs = [...files]; ocupado = true; editando = false; pend = null; if (!enRev()) { det = null; sel = null; }
      let n = 0; const antes = rev.length, mal = [], sesion = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; repes = []; resumen = null;
      for (const file of xs) {
        n += 1; const paso = (t) => { avance = `${xs.length > 1 ? `Boleta ${n} de ${xs.length} · ` : ''}${t}`; const e = cont.querySelector('.bbp-av'); if (e) e.textContent = avance; }; paso(`Leyendo ${file.name}…`); if (n === 1) pintar();
        const tipo = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : ''), excel = window.BOLETA_LOTE.esExcel(file);
        if (!excel && !TIPOS_OK.includes(tipo)) { mal.push({ archivo: file.name, motivo: 'No es un PDF, una fotografía (JPG, PNG o WebP) ni el Excel de la consulta por lote' }); continue; }
        if (file.size > 10485760) { mal.push({ archivo: file.name, motivo: 'El archivo pasa de 10 MB' }); continue; }
        // Un archivo puede traer varias boletas (varios comprobantes o procesos).
        const base = { archivo: file, lineas: [], lote: '', fecha: '', monto_total: null, cuenta_bancaria_id: null, localidad_id: ctx.sel.loc, sel: true }, huella = await huellaDe(file); let leidas = [], fallo = '';
        try { leidas = await window.BOLETA_LECTOR.leer(file, paso); } catch (e) { fallo = `No se pudo leer: ${e?.message || e}. Completa los datos a mano.`; if (excel) { mal.push({ archivo: file.name, motivo: `${e?.message || e}.` }); continue; } }
        if (excel) await prepararLote(leidas);
        for (const y of leidas.length ? leidas : [{ manual: true, avisos: [fallo || 'No se reconoció la boleta: complétala a mano con el documento a la vista.'] }]) {
        if (y.rechazo) { mal.push({ archivo: file.name, lote: y.lote, valor: y.monto_total, motivo: y.rechazo }); continue; }
        const r = { ...base, huella, ...y, avisos: [...(y.avisos || [])] };
        try {
          const { xs: cs, por } = candidatas(r), c = cs.length === 1 ? cs[0] : null; r.cuenta_bancaria_id = c?.id || null; if (c && !r.moneda) r.moneda = ctx.moneda(c.moneda_id)?.iso || null;
          if (c && por === 'banco') r.avisos.push(`El documento no dice la cuenta que se debitó: se propone la cuenta ${c.numero}. Confírmala.`); else if (!c && !r.cuenta_debitar && leidas.length) r.avisos.push('El documento no dice la cuenta del banco: elígela, o regístrala así y complétala después.');
          if (!r.lineas.length && leidas.length) { r.manual = true; r.avisos.push('No se reconoció el detalle de la boleta: complétalo a mano con el documento a la vista.'); }
          if (await yaIngresada(r, paso)) continue;
          if (!c && r.cuenta_debitar && por !== 'final') {
            const { data } = await sb.from('cuentas_bancarias').select('localidad_id, numero').in('numero', [r.cuenta_debitar, cta0(r.cuenta_debitar)]).limit(5);
            const o = (data || []).map((x) => ctx.localidad(x.localidad_id)).filter(Boolean)[0]; if (o) r.otra = o.id;
            r.avisos.push(o ? `La cuenta ${r.cuenta_debitar} es de ${o.codigo} · ${o.nombre_comercial}.` : `La cuenta ${r.cuenta_debitar} no está en las cuentas bancarias de la empresa.`);
          } else if (!c && por === 'final') r.avisos.push(`No se identificó una sola cuenta que termine como ${r.cuenta_debitar}: elígela.`);
          await ponerCambio(r);
          const iso = ctx.moneda(c?.moneda_id)?.iso; if (r.moneda && iso && r.moneda !== iso) r.avisos.push(`El documento está en ${r.moneda} y la cuenta en ${iso}: revisa la cuenta.`);
          paso('Buscando los proveedores y sus facturas…'); await reconocer(r);
        } catch (e) { r.avisos.push(`No se pudo completar la lectura: ${errorDe(e)}. Revisa los datos.`); }
        await revisar(r);
        if (!r.ya && !r.otra) { paso('Guardando el documento…'); if (await guardarCarga(r, sesion) === 'YA') continue; }
        rev.push(r); act = rev.length - 1;
        }
      }
      if (rev.length > antes && (repes.length || mal.length)) await sb.rpc('banco_boleta_carga_rechazos', { p: { localidad_id: ctx.sel.loc, sesion, filas: [...repes.map((x) => ({ archivo: x.archivo, lote: x.lote, valor: x.valor, cuenta_bancaria_id: x.cuenta, banco: x.banco, boleta_id: x.boleta?.id, carga_id: x.carga?.id, motivo: x.act?.length ? `Ya estaba ingresado: se actualizó (${x.act.join(' · ')})`.slice(0, 400) : 'El documento ya se había ingresado' })), ...mal] } }).then(() => {}, () => {});
      await leerCodigos();
      ocupado = false; avance = '';
      const nuevas = rev.slice(antes).map((r) => ({ doc: codTxt(r), archivo: r.archivo.name, lote: r.lote, valor: r.monto_total, motivo: motivoRev(r) }));
      resumen = { fase: 'carga', ok: nuevas.filter((x) => !x.motivo).map((x) => ({ ...x, motivo: 'Lista para registrar' })), am: nuevas.filter((x) => x.motivo), cargas: [...new Set(rev.slice(antes).map((r) => codDe(r)?.codigo).filter(Boolean))], ac: repes.map((x, i) => ({ ...actFila(x), rep: i })).filter((x, i) => repes[i].act?.length), mal: [...repes.map((x, i) => ({ archivo: x.archivo, lote: x.lote, valor: x.valor, motivo: dupTxt(x), rep: i })).filter((x, i) => !repes[i].act?.length), ...mal] };
      if (resumen.mal.length || resumen.ac.length || nuevas.length > 1 || xs.length > 1) { aviso(`${cuenta(resumen)}${cuentaMal(resumen)}.`); verResumen(); }
      // Lo que se actualizó se vuelve a leer. Si nada es nuevo, se muestra la boleta que ya estaba: primero la que sigue pendiente.
      const sube = repes.filter((x) => x.boleta && x.act?.length); if (sube.length) { marcas.t = 0; rep = null; if (rev.length > antes) { const a0 = act; await cargar(null); act = a0; } else { f.tab = 'boletas'; f.mes = 0; f.sit = ''; f.buscar = ''; act = -1; const y = sube.find((x) => x.sigue) || sube[0]; f.anio = Number(String(y.boleta.fecha).slice(0, 4)); return cargar(y.boleta.id); } }
      if (rev.length === antes) { const y = repes.find((x) => x.boleta), k = repes.find((x) => x.carga); if (y) return abrirIngresada(y.boleta); const i = k ? rev.findIndex((r) => r.carga_id === k.carga.id) : -1; if (i >= 0) return elegirRev(i); if (!enRev()) return elegir(visibles()[0]?.id ?? null); } else { const k = rev.findIndex((r, i) => i >= antes && !r.ya && estadoRev(r)[0] !== 'ok'); act = k >= 0 ? k : antes; sel = null; det = null; }
      await verAsiento(); pintar();
    }
    // Vuelve a leer el documento guardado con el lector actual y conserva sus observaciones.
    async function releer(r) {
      let file = r.archivo instanceof File ? r.archivo : null;
      if (!file) { const { data, error } = await sb.storage.from(BUCKET).download(r.ruta); if (error) throw error; const n = r.archivo?.name || r.archivo || 'boleta'; file = new File([data], n, { type: r.archivo?.type || r.tipo || data.type || (/\.pdf$/i.test(n) ? 'application/pdf' : 'image/jpeg') }); }
      const xs = await window.BOLETA_LECTOR.leer(file, () => {}), y = xs.find((x) => x.lote && x.lote === r.lote) || (xs.length === 1 ? xs[0] : null); if (!y) throw new Error('no se reconoció la boleta en el documento.');
      Object.assign(r, y, { avisos: [...(y.avisos || [])], notaKey: null, manual: y.manual || false }); const { xs: cs } = candidatas(r); if (cs.length === 1) r.cuenta_bancaria_id = cs[0].id;
      if (r.cuenta_bancaria_id && !r.moneda) r.moneda = ctx.moneda(cb(r.cuenta_bancaria_id)?.moneda_id)?.iso || null; r.tcDe = ''; r.tcFijo = false; await ponerCambio(r); await reconocer(r); await revisar(r);
    }
    // Consulta por lote: de cada fila, la boleta que ya existe y la comisión que cobra el banco por transferir al exterior.
    async function prepararLote(xs) {
      const fs = xs.filter((y) => !y.rechazo), filas = fs.map((y, n) => { const { xs: cs } = candidatas(y); return cs.length === 1 ? { n, cuenta_bancaria_id: cs[0].id, lote: y.lote, corto: y.corto, fecha: y.fecha, valor: y.monto_total, clase: y.clase } : null; }).filter(Boolean); if (!filas.length) return;
      const { data, error } = await sb.rpc('banco_boleta_lote_buscar', { p: { localidad_id: ctx.sel.loc, filas } }); if (error) throw error;
      (data || []).forEach((k) => { const y = fs[k.n]; y.busca = k; if (!k.boleta && !k.carga && k.comision > 0) { y.lineas.push({ tipo: 'COMISION', nombre: 'Comisión del banco', descripcion: 'COMISIÓN POR TRANSFERENCIA AL EXTERIOR', monto: q2(k.comision), operada: true, facturas: [], numeros: [] }); y.monto_total = q2(y.monto_total + q2(k.comision)); if (k.comision_de !== 'ESTADO') y.avisos = [...(y.avisos || []), `La consulta no trae la comisión del banco: se propone la de la transferencia anterior (${m2(k.comision)}). Corrígela o quítala si no se cobró.`]; } });
    }
    const ACT = window.BOLETA_ACTUALIZAR({ sb, falla, errorDe, esIgss: V.esIgss, provs: () => provs, dinero: (v, r) => `${simDe(r.cuenta_bancaria_id)} ${m2(v)}`, detalle: (id) => leerDetalle(sb, id), ponerCambio: (r) => ponerCambio(r), topes: (r) => topes(r), reconocer: (r) => reconocer(r), revisar: (r) => revisar(r), falta: (r) => faltaTxt(r), aplica: () => (reglas?.momento || 'REGISTRAR') === 'REGISTRAR', carga: (r) => carga(r), anotar: (r) => anotar(r) });
    // Huella del archivo: reconoce el mismo documento aunque tenga otro nombre.
    const huellaDe = async (file) => { try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join(''); } catch { return null; } };
    const consultar = async (r) => (await sb.rpc('banco_boleta_ingresada', { p: { localidad_id: ctx.sel.loc, id: r.id, carga_id: r.carga_id, cuenta_bancaria_id: r.cuenta_bancaria_id, lote: r.lote, fecha: r.fecha || null, valor: r.monto_total || null, credito: esCredito(r), huella: r.id ? null : r.huella, facturas: r.lineas.flatMap((l) => (l.operada === false || !l.prov ? [] : (l.facturas || []).filter((x) => x.numero && q2(x.abono) > 0).map((x) => ({ numero: x.numero, proveedor_id: l.prov })))) } })).data || {};
    // Un documento que ya se ingresó no se procesa: queda en la lista de avisos con su boleta.
    async function yaIngresada(r, paso = () => {}) {
      const x = await consultar(r); if (!x.boleta && r.busca?.boleta) x.boleta = r.busca.boleta; if (!x.boleta && !x.carga && r.busca?.carga) x.carga = r.busca.carga; const igual = rev.find((y) => y.lote && y.lote === r.lote && y.cuenta_bancaria_id === r.cuenta_bancaria_id && (r.cuenta_bancaria_id || y.huella === r.huella));
      if (!x.boleta && !x.carga && !igual) return false;
      // No se crea otra: la que existe se completa con lo que trae esta lectura y, si estaba pendiente, se termina su proceso.
      let u = { cambios: [] }; const R = x.boleta ? null : igual || rev.find((y) => y.carga_id && y.carga_id === x.carga?.id);
      if (r.lineas.length && (x.boleta || R)) { paso('Ya estaba ingresado: completando su información…'); try { u = x.boleta ? await ACT.boleta(r, x.boleta) : await ACT.carga(r, R); } catch (e) { u = { cambios: [], error: errorDe(e) }; } }
      repes.push({ corregir: false, act: u.cambios, sigue: !!u.pendiente, hecha: !!u.hecha, nota: u.motivo || u.error || '', cuenta: r.cuenta_bancaria_id, banco: r.banco, valor: r.monto_total, archivo: r.archivo.name, lote: r.lote, boleta: x.boleta, carga: x.boleta ? null : x.carga || { id: igual.carga_id, lote: igual.lote, archivo: igual.archivo.name, usuario: igual.cargada_por, en: igual.cargada_en } }); return true;
    }
    async function abrirIngresada(b) { f.tab = 'boletas'; f.mes = 0; f.sit = ''; f.buscar = ''; const a = Number(String(b.fecha).slice(0, 4)); if (a !== f.anio || !lista.some((x) => x.id === b.id)) { f.anio = a; act = -1; return cargar(b.id); } filtros(); return elegir(b.id); }
    // Resumen de la carga o del registro: cuántos documentos pasaron, cuáles no y por qué. Los duplicados dicen de qué documento son copia.
    const plu = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    const dupTxt = (x) => { const o = x.boleta || x.carga, k = codigos.get(x.boleta ? `B${o.id}` : `C${o.id}`), c = k ? `, carga ${k.documento}` : ''; return x.boleta ? `Duplicado: ya registrado en la boleta ${x.boleta.numero}${c}, lote ${o.lote}, ${simDe(o.cuenta_bancaria_id)} ${m2(o.valor)}, el ${fmt.fechaHora(o.en)}${o.usuario ? ` por ${o.usuario}` : ''}` : `Duplicado: ya cargado con ${o.archivo || 'otro archivo'}${c}, lote ${o.lote || '—'}`; };
    const actFila = (x) => { const o = x.boleta || x.carga, k = codigos.get(x.boleta ? `B${o.id}` : `C${o.id}`); return { doc: k?.documento || '', archivo: x.archivo, lote: x.lote, valor: x.valor, motivo: [x.boleta ? `Boleta ${x.boleta.numero}` : 'Documento por registrar', ...(x.act || []), x.sigue ? 'sigue pendiente de aplicar' : '', x.nota].filter(Boolean).join(' · ') }; };
    // Lo que le falta a una boleta cargada; vacío si está lista.
    function motivoRev(r) {
      const im = impide(r); if (im) return im; const xs = [], n = r.lineas.filter((l) => falla(l) === 'prov').length; if (r.manual && !r.lineas.length) xs.push('No se reconoció el contenido del documento');
      const f = faltan(r).map((k) => PROVISIONAL[k]); if (f.length) xs.push(`Falta ${f.join(', ')}`); if (n) xs.push(n === 1 ? 'Falta el proveedor o la cuenta contable' : `Falta el proveedor o la cuenta contable de ${n} pagos`);
      if (r.lineas.some((l) => falla(l) === 'suma')) xs.push('Las facturas no suman lo pagado'); if (r.notas?.length && !r.nota_enlazar_id && !r.nota_nueva) xs.push('Confirma si es la nota que ya está en bancos'); if (!xs.length && estadoRev(r)[0] !== 'ok') xs.push(faltaTxt(r) || estadoRev(r)[1]); return xs.join(' · ');
    }
    const FASE = { carga: { t: 'Resumen de la carga', si: ['documento cargado', 'documentos cargados'], no: ['no se cargó', 'no se cargaron'], ok: 'Listos para registrar', mal: 'No se cargaron', am: 'Cargados con datos pendientes de aplicar' }, registro: { t: 'Resumen del registro', si: ['boleta registrada', 'boletas registradas'], no: ['no se registró', 'no se registraron'], ok: 'Registradas y completas', mal: 'No se registraron', am: 'Registradas y pendientes de aplicar' } };
    const cuenta = (z) => { const n = z.ok.length + z.am.length, a = z.ac?.length || 0; return a && !n && !z.mal.length ? plu(a, 'documento actualizado', 'documentos actualizados') : `${n} de ${n + z.mal.length + a} ${FASE[z.fase].si[1]}${a ? ` · ${plu(a, 'actualizado', 'actualizados')}` : ''}`; };
    const cuentaMal = (z) => (z.mal.length ? ` · ${plu(z.mal.length, ...FASE[z.fase].no)}` : '') + (z.am.length ? ` · ${plu(z.am.length, 'pendiente de aplicar', 'pendientes de aplicar')}` : '');
    function verResumen() {
      const z = resumen, F = FASE[z.fase]; if (!z) return;
      window.DETALLE.abrir(async () => { const col = window.DETALLE.col, cs = (t) => [col('Carga'), col('Documento'), col('Lote'), col(t), col('Valor', 'monto')], fs = (xs) => xs.map((x) => ({ valores: [x.doc || '—', x.archivo, x.lote || '—', x.motivo, x.valor == null ? '' : q2(x.valor)] }));
        return { titulo: F.t, sub: `${z.cargas?.length ? `${z.cargas.length === 1 ? 'Carga' : 'Cargas'} ${z.cargas.join(', ')} · ` : ''}${cuenta(z)}${cuentaMal(z)}`, columnas: [col('Resultado'), col('Documentos', 'entero')], filas: [{ valores: [F.ok, z.ok.length] }, { valores: [F.am, z.am.length] }, ...(z.ac?.length ? [{ valores: ['Ya estaban ingresados: se actualizaron', z.ac.length] }] : []), { valores: [F.mal, z.mal.length] }, { valores: ['Total', z.ok.length + z.am.length + z.mal.length + (z.ac?.length || 0)], tipo: 'total' }],
          secciones: [[F.mal, z.mal, 'Por qué no'], ['Ya estaban ingresados: se actualizaron', z.ac || [], 'Qué se completó'], [F.am, z.am, 'Qué falta'], [F.ok, z.ok, 'Resultado']].filter((x) => x[1].length).map(([titulo, xs, t]) => ({ titulo, columnas: cs(t), filas: fs(xs) })),
          nota: z.am.length ? 'Lo pendiente de aplicar no afecta bancos ni contabilidad hasta que se completa.' : '' }; });
      [...document.querySelectorAll('.dt-velo')].at(-1)?.classList.add('bbp-resumen');
    }
    const repesHtml = () => (!resumen || !(resumen.mal.length || resumen.am.length || resumen.ac?.length) ? '' : `<div class="bbp-repes" role="status"><b>${ico('ti-list-check')} ${resumen.cargas?.length ? `<span class="notranslate">${esc(resumen.cargas.join(', '))}</span> · ` : ''}${cuenta(resumen)}${cuentaMal(resumen)}</b> <button type="button" class="rp-enlace" data-a="resumen">${ico('ti-report')} Ver resumen</button>${resumen.cargas?.length ? resumen.mal.filter((x) => x.rep != null && repes[x.rep].corregir).map((x) => ` <button type="button" class="rp-enlace" data-a="completar-ya" data-corrige="${x.rep}" title="Lee de nuevo el documento de esa boleta para que la completes y la guardes">${ico('ti-refresh')} Completar la boleta ${repes[x.rep].boleta.numero}</button>`).join('') : ''}${!resumen.cargas?.length && resumen.mal.length && resumen.mal.length <= 3 ? `<ul>${resumen.mal.map((x) => `<li><span class="notranslate">${esc(x.archivo)}</span> <small>${esc(x.motivo)}</small>${x.rep != null ? ` <button type="button" class="rp-enlace" data-repe="${x.rep}">${ico('ti-eye')} Ver ${repes[x.rep].boleta ? 'la boleta' : 'el original'}</button>${repes[x.rep].corregir ? ` <button type="button" class="rp-enlace" data-a="completar-ya" data-corrige="${x.rep}" title="Lee de nuevo el documento de esa boleta para que la completes y la guardes">${ico('ti-refresh')} Completar la boleta ${repes[x.rep].boleta.numero}</button>` : ''}` : ''}</li>`).join('')}</ul>` : ''}<button type="button" class="icono-boton" data-a="repes-x" aria-label="Cerrar el aviso">${ico('ti-x')}</button></div>`);
    // Paso 1: el documento y lo que se leyó de él quedan guardados aunque se cierre la pantalla.
    const datosDe = (r) => ({ datos: r.datos, lector: r.lector, banco: r.banco, huella: r.huella, banco_documento: r.banco_documento, tipo_cambio: r.tipo_cambio, tcDe: r.tcDe, tcFijo: r.tcFijo, nota_enlazar_id: r.nota_enlazar_id, nota_nueva: r.nota_nueva, notaKey: r.notaKey, empresa: r.empresa, convenio: r.convenio, tipo_convenio: r.tipo_convenio, usuario_creador: r.usuario_creador, cuenta_debitar: r.cuenta_debitar, cuenta_bancaria_id: r.cuenta_bancaria_id, lote: r.lote, fecha: r.fecha || null, fecha_creacion: r.fecha_creacion, fecha_aplicacion: r.fecha_aplicacion, operaciones: r.operaciones, moneda: r.moneda,
      monto_total: r.monto_total, observaciones: r.observaciones, manual: r.manual, ocr: r.ocr, avisos: r.avisos, lineas: r.lineas.map((l) => ({ ...l, facturas: l.facturas.map((x) => ({ numero: x.numero, compra_id: x.compra_id, abono: q2(x.abono) })) })) });
    async function subirArchivo(r) {
      const loc = ctx.localidad(ctx.sel.loc), lim = r.archivo.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80), ruta = `${loc.organizacion_id}/${loc.id}/${Date.now()}-${Math.floor(Math.random() * 1e4)}-${lim}`;
      const up = await sb.storage.from(BUCKET).upload(ruta, r.archivo, { contentType: r.archivo.type || 'application/pdf' }); if (up.error) throw up.error; return ruta;
    }
    async function guardarCarga(r, sesion) {
      let ruta = null;
      try {
        ruta = await subirArchivo(r); const { data, error } = await sb.rpc('banco_boleta_cargar', { p: { localidad_id: ctx.sel.loc, ruta, archivo: r.archivo.name, tipo: r.archivo.type || 'application/pdf', tamano: r.archivo.size, huella: r.huella, datos: { ...datosDe(r), sesion } } }); if (error) throw error;
        Object.assign(r, { ruta, carga_id: data.id, cargada_en: data.cargada_en, cargada_por: data.usuario });
      } catch (e) { if (ruta) await sb.storage.from(BUCKET).remove([ruta]); if (/ya fue ingresado|ya está cargado/.test(e?.message || '') && await yaIngresada(r)) return 'YA'; r.avisos.push(`El documento no se pudo guardar todavía (${errorDe(e)}): se guarda al registrar la boleta.`); }
    }
    // Lo que se corrige en la revisión se guarda en orden, sin detener a quien escribe.
    const anotar = (r) => { if (r?.carga_id) r.cola = (r.cola || Promise.resolve()).then(() => sb.rpc('banco_boleta_cargar', { p: { id: r.carga_id, datos: datosDe(r) } })).then(() => {}, () => {}); };
    const quitarDocs = async (xs, listo) => { const cs = xs.filter((r) => r.carga_id); if (!cs.length) return listo(); await Promise.all(cs.map((r) => r.cola)); return V.eliminar(sb, { xs: cs.map((r) => ({ carga_id: r.carga_id, lote: r.lote, nombre: r.archivo.name, monto: r.monto_total, sim: simDe(r.cuenta_bancaria_id) })) }, async (hs) => { const ids = hs.map((h) => h.y.carga_id); rev = rev.filter((r) => (r.carga_id ? !ids.includes(r.carga_id) : !xs.includes(r))); aviso(ids.length === 1 ? 'Documento eliminado.' : `${ids.length} documentos eliminados.`); await listo(); }, errorDe); };
    // Lote ya registrado, facturas que ya se pagaron en otra boleta y nota de débito que podría ser este mismo pago.
    async function revisar(r) {
      const x = await consultar(r); r.ya = x.boleta?.numero || null; r.yaB = x.boleta || null;
      r.lineas.forEach((l) => l.facturas.forEach((y) => { const ns = String(y.numero || '').split(/\s*,\s*/); y.rep = (x.facturas || []).find((z) => z.proveedor_id === l.prov && ns.includes(z.numero)) || null; }));
      const valor = operado(r), cs = r.cuenta_bancaria_id ? [Number(r.cuenta_bancaria_id)] : candidatas(r).xs.map((c) => c.id), k = `${cs.join('-')}|${valor}|${r.fecha}`; if (r.nota_folio || !valor || !r.fecha || !cs.length) { r.notas = []; return; }
      if (r.notaKey && r.notaKey !== k) { r.nota_enlazar_id = null; r.nota_nueva = false; } const nueva = r.notaKey !== k; r.notaKey = k;
      const { data } = await sb.rpc(esCredito(r) ? 'banco_boleta_creditos' : 'banco_boleta_notas', { p_loc: ctx.sel.loc, p_cuentas: cs, p_valor: valor, p_fecha: r.fecha }); r.notas = data || [];
      const dn = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^0+/, ''), mio = [r.lote, r.banco_documento].map(dn).filter(Boolean), igual = r.notas.find((n) => mio.includes(dn(n.numero_documento)));
      if (nueva && igual) r.nota_enlazar_id = igual.id; if (r.nota_enlazar_id && !r.notas.some((n) => n.id === r.nota_enlazar_id)) r.nota_enlazar_id = null;
      if (!r.cuenta_bancaria_id && r.notas.length && new Set(r.notas.map((n) => n.cuenta_bancaria_id)).size === 1) { r.cuenta_bancaria_id = r.notas[0].cuenta_bancaria_id; r.avisos = (r.avisos || []).filter((t) => !/elígela/.test(t)); r.avisos.push(`Se propone la cuenta ${cb(r.cuenta_bancaria_id)?.numero} porque ahí está la nota del mismo valor. Confírmala.`); r.notaKey = `${r.cuenta_bancaria_id}|${valor}|${r.fecha}`; await ponerCambio(r); topes(r); }
    }
    const notaHtml = (r) => { const n = (r.notas || []).find((x) => x.id === r.nota_enlazar_id) || r.notas?.[0]; if (!n || r.ya) return ''; const b = (a, t, c = 'secundario-sm') => `<button type="button" class="boton ${c}" data-a="${a}">${t}</button>`;
      return r.nota_enlazar_id ? `<p class="cg-aviso cg-info">${ico('ti-link')} <span>${esc(notaTxt(n, r))} <b>Es este pago: se enlaza y no se duplica.</b></span> ${b('nota-no', 'Es otro pago')}</p>` : r.nota_nueva ? `<p class="cg-aviso cg-info">${ico('ti-info-circle')} <span>${esc(notaTxt(n, r))} Indicaste que es otro pago: se creará una nota nueva.</span> ${b('nota-si', 'Es el mismo')}</p>` : `<p class="cg-aviso">${ico('ti-alert-triangle')} <span>${esc(notaTxt(n, r))} ¿Es este mismo pago?</span> ${b('nota-si', 'Sí, enlazar', 'primario-sm')} ${b('nota-no', 'Es otro pago')}</p>`; };
    const suma = (r) => q2(r.lineas.reduce((t, l) => t + Number(l.monto || 0), 0)), operado = (r) => q2(r.lineas.filter((l) => l.operada).reduce((t, l) => t + Number(l.monto || 0), 0));
    const cuadraTotal = (r) => r.monto_total > 0 && [suma(r), operado(r)].includes(q2(r.monto_total));
    // Lo que falta no detiene el registro: la boleta queda pendiente de aplicar y se completa después.
    const faltan = (r) => [!r.cuenta_bancaria_id && 'cuenta', !r.lote && 'lote', !r.fecha && 'fecha', r.monto_total > 0 && r.lineas.length && !cuadraTotal(r) && 'monto'].filter(Boolean);
    const faltaTxt = (r) => { const xs = faltan(r).map((k) => PROVISIONAL[k]); return xs.length ? `Falta ${xs.join(', ')}: puedes completarlo ahora o registrarla y dejarla pendiente de aplicar.` : ctx.moneda(cb(r.cuenta_bancaria_id)?.moneda_id)?.iso !== 'GTQ' && !(Number(r.tipo_cambio) > 0) ? 'Falta el tipo de cambio de la boleta.' : ''; };
    function impide(r) {
      if (r.ya) return `No se registra: está duplicado, ya es la boleta ${r.ya}.`; if (r.otra) return 'La boleta pertenece a otra empresa.';
      if (rev.some((x) => x !== r && rev.indexOf(x) < rev.indexOf(r) && x.lote && x.lote === r.lote && x.cuenta_bancaria_id === r.cuenta_bancaria_id)) return 'No se registra: está duplicado en esta lista.';
      if (!(Number(r.monto_total) > 0) && !(suma(r) > 0)) return 'Escribe el valor de la boleta.'; if (!cuentas.length) return 'La empresa no tiene cuentas bancarias.';
      // Al corregir una boleta guardada, lo que falta sí se completa.
      if (r.id && faltan(r).length) return faltan(r)[0] === 'monto' ? `El detalle suma ${m2(suma(r))} y la boleta ${m2(r.monto_total)}.` : `Falta ${PROVISIONAL[faltan(r)[0]]}.`; return null;
    }
    function estadoRev(r) {
      if (r.ya) return ['gr', 'Duplicada']; if (impide(r)) return ['rj', 'Por completar']; const xs = r.lineas.map(falla); if (faltaTxt(r) || !r.lineas.length || (r.notas?.length && !r.nota_enlazar_id && !r.nota_nueva)) return ['amb', 'Pendiente de aplicar']; if (r.nota_enlazar_id) return ['ok', 'Se enlaza con su nota'];
      return xs.some((x) => x === 'prov' || x === 'suma') ? ['amb', 'Pendiente de aplicar'] : xs.includes('reg') ? ['amb', 'Facturas por registrar'] : ['ok', 'Lista para registrar'];
    }
    async function verAsiento() { const r = r0(), t = ++turno; const a = r ? await asientoDe(sb, r) : null; if (t === turno || r === r0()) asiento = a; }

    // Con datos por identificar se guarda con valores provisionales, señalados en datos.pendiente.
    function completa(r) {
      const p = faltan(r), y = { ...r, lineas: r.lineas.length ? r.lineas : [{ nombre: 'Por identificar', descripcion: r.convenio || '', monto: q2(r.monto_total), operada: true, facturas: [] }] }, xs = candidatas(r).xs, gtq = (c) => ctx.moneda(c.moneda_id)?.iso === 'GTQ';
      if (p.includes('cuenta')) y.cuenta_bancaria_id = (xs.find(gtq) || xs[0] || cuentas.find(gtq) || cuentas[0]).id; if (p.includes('lote')) y.lote = `S/N-${r.carga_id || Date.now()}`; if (p.includes('fecha')) y.fecha = fmt.hoy(); if (p.includes('monto') || !(Number(r.monto_total) > 0)) y.monto_total = suma(y);
      const d = { ...r.datos }; delete d.pendiente; if (p.length) d.pendiente = p; const f = y.lineas.find((l) => l.facCliente)?.facCliente; if (f) d.factura = f; y.datos = p.length || r.datos ? d : null; return y;
    }
    const carga = (r0) => cargaDe(completa(r0));
    const cargaDe = (r) => ({ id: r.id || null, datos: r.datos || null, huella: r.huella, banco_documento: r.banco_documento, tipo_cambio: Number(r.tipo_cambio) || null, nota_enlazar_id: r.nota_enlazar_id || null, nota_nueva: !!r.nota_nueva, localidad_id: ctx.sel.loc, cuenta_bancaria_id: Number(r.cuenta_bancaria_id), lote: r.lote, empresa: r.empresa, convenio: r.convenio, tipo_convenio: r.tipo_convenio, usuario_creador: r.usuario_creador, cuenta_debitar: r.cuenta_debitar, fecha: r.fecha,
      fecha_creacion: r.fecha_creacion, fecha_aplicacion: r.fecha_aplicacion, operaciones: r.operaciones, monto_total: q2(r.monto_total), observaciones: r.observaciones,
      lineas: r.lineas.map((l) => ({ cuenta: l.cuenta, identificador: l.identificador, nombre: l.nombre, descripcion: l.descripcion, estatus: l.estatus, monto: q2(l.monto), operada: l.operada, num_facturas: l.num_facturas, proveedor_id: l.prov || null, tipo: l.tipo || 'PAGO', cuenta_id: l.cuenta_id || null, ...(l.esEmp ? { empleado_id: l.empleado_id || null, planilla_id: l.planilla_id || null, banco: l.banco || r.datos?.banco_destino || null } : {}),
        facturas: l.facturas.filter((x) => q2(x.abono) > 0).map((x) => ({ numero: x.numero, compra_id: x.compra_id, abono: q2(x.abono) })) })) });
    // Guarda la boleta; si una factura ya se pagó en otra boleta, pregunta antes de seguir.
    async function guardarBoleta(p) {
      const x = await sb.rpc('banco_boleta_guardar', { p }); if (!x.error || !/ya se pagaron en otra boleta/.test(x.error.message)) return x;
      if (!window.confirm(`Lote ${p.lote}. ${x.error.message}\n\n¿Registrarla de todos modos? Hazlo solo si es otro abono a la misma factura.`)) return { error: { message: 'No se registró: revisa las facturas repetidas.' } };
      return sb.rpc('banco_boleta_guardar', { p: { ...p, confirmar_repetidas: true } });
    }
    async function registrar() {
      const xs = rev.filter((r) => r.sel && !impide(r)); if (!xs.length) return aviso('Marca al menos una boleta completa.');
      ocupado = true; repes = []; resumen = null; EMP.olvidar(); pintar(); const errores = [], z = { fase: 'registro', cargas: [...new Set(rev.filter((r) => r.sel).map((r) => codDe(r)?.codigo).filter(Boolean))], ok: [], am: [], mal: [] }; let ok = 0, conta = 0, ult = null;
      for (const r of xs) {
        let ruta = null;
        try {
          await r.cola; const tipo = r.archivo.type || 'application/pdf'; if (!r.ruta) ruta = await subirArchivo(r);
          const { data, error } = await guardarBoleta({ ...carga(r), ruta: r.ruta || ruta, archivo: r.archivo.name, tipo, tamano: r.archivo.size }); if (error) throw error;
          ok += 1; ult = data.id; r.hecha = true; if (data.contable) conta += 1;
          (data.aviso && !data.contable ? z.am : z.ok).push({ doc: codTxt(r), archivo: r.archivo.name, lote: r.lote, valor: r.monto_total, motivo: data.contable ? `Boleta ${data.numero} · nota ${data.contable.folio} · partida ${data.contable.partida}` : data.aviso ? `Boleta ${data.numero} · ${data.aviso}` : `Boleta ${data.numero} · por contabilizar` });
        } catch (e) { if (ruta) await sb.storage.from(BUCKET).remove([ruta]); errores.push(errorDe(e)); z.mal.push({ doc: codTxt(r), archivo: r.archivo.name, lote: r.lote, valor: r.monto_total, motivo: errorDe(e) }); }
      }
      rev = rev.filter((r) => !r.hecha); act = rev.length ? 0 : -1; ocupado = false; marcas.t = 0; rep = null;
      rev.filter((r) => impide(r)).forEach((r) => z.mal.push({ doc: codTxt(r), archivo: r.archivo.name, lote: r.lote, valor: r.monto_total, motivo: impide(r) })); resumen = z; aviso(`${cuenta(z)}${conta ? ` · ${plu(conta, 'contabilizada', 'contabilizadas')}` : ''}${cuentaMal(z)}.`);
      if (xs.length > 1 || z.mal.length || z.am.length) verResumen();
      // Lo que quedó pendiente se intenta registrar con la evidencia del banco.
      if (ok && (reglas?.momento || 'REGISTRAR') === 'REGISTRAR') { try { const a = await auto(sb, ctx.sel.loc); if (autoN(a)) autoVer(a, simMon); } catch { /* quedan pendientes, con su motivo */ } }
      const { data: ap } = await window.UI.todo(sb.from('banco_boleta_cuentas').select('cuenta, proveedor_id, cuenta_id').eq('localidad_id', ctx.sel.loc).order('cuenta')); aprender(ap);
      if (errores.length) { await cargar(ult || undefined); return elegirRev(0); }
      if (ult) { const d = xs.find((x) => x.hecha)?.fecha; if (d) f.anio = Number(d.slice(0, 4)); f.mes = 0; f.sit = ''; f.buscar = ''; } await cargar(ult);
    }

    // ---------- Vista ----------
    // Banco, moneda y operaciones en una línea; el resto está en «Datos del documento».
    const lineaBanco = (r) => { const c = r.cta, o = r.lineas.filter((l) => l.operada && l.tipo !== 'COMISION').length, n = r.lineas.reduce((t, l) => t + l.facturas.filter((x) => q2(x.abono) > 0).length, 0), tc = Number(r.tipo_cambio); return `<b class="notranslate">${esc(c?.banco || '')} ${esc(c?.numero || r.cuenta_debitar || '')}</b> · ${esc(c?.moneda || '')}${c?.iso && c.iso !== 'GTQ' && tc ? ` · T.C. ${tc.toFixed(5)}` : ''} · ${esNota(r) ? esc(CLASES.find((x) => x[0] === r.datos.clase)?.[1] || 'Otro') : `${plu(o, 'operación', 'operaciones')}${n ? ` · ${plu(n, 'factura', 'facturas')}` : ''}`}`; };
    const zona = () => (!ctx.admin ? '' : `<label class="cg-drop ${ocupado ? 'ocupado' : ''}">${ico(ocupado ? 'ti-loader-2' : 'ti-cloud-upload')}<span><b>Arrastra aquí las boletas</b><small class="bbp-av">${esc(avance || 'PDF, fotografía o Excel de la consulta por lote')}</small></span><span class="boton secundario-sm">${ico('ti-paperclip')} Elegir archivos</span><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.xls,.xlsx" data-archivos hidden></label>`);
    const pendientes = (l, i) => (!pend || pend.i !== i ? '' : `<div class="bbp-pend">${pend.xs == null ? 'Buscando…' : pend.xs.length ? pend.xs.map((c) => `<label><input type="checkbox" data-pend="${c.id}" ${l.facturas.some((x) => x.compra_id === c.id) ? 'checked' : ''}> <span class="notranslate">${esc(docTxt(c))}</span> <small>${fmt.fechaDia(c.fecha_documento)}</small> <b>${m2(c.pendiente)}</b></label>`).join('') : 'El proveedor no tiene facturas pendientes.'}</div>`);
    // El mismo documento con otro número: dice cuál es el original y no deja contabilizarlo otra vez.
    const copiaHtml = (r) => { const c = !enRev() && codDe(r)?.copia; return c ? `<p class="cg-aviso bbc-err">${ico('ti-copy-off')} <span><b>Es el mismo documento que la boleta ${c.numero}</b> · <span>Lote ${esc(c.lote)}</span>${c.folio ? ` · <span>Ya contabilizada con la nota ${c.folio}, póliza ${c.poliza || '—'}</span>` : ''}<br>No se registra dos veces: elimina esta copia.</span> <button type="button" class="boton secundario-sm" data-copia="${c.original_id}" data-fecha="${r.fecha}">Ver la boleta ${c.numero}</button></p>` : ''; };
    function ficha(r, ed) {
      const cp = !editando && comp.activa(r), imp = enRev() || editando ? impide(r) : null, contada = !!r.nota_folio, puede = ctx.admin && !enRev() && r.estado === 'REGISTRADA';
      if (enRev()) r.cta = ctaDe(r); else if (editando) r.cta = ctaDe(r) || r.cta;
      const b1 = (a, i, t, cls = 'secundario-sm') => `<button type="button" class="boton ${cls}" data-a="${a}">${ico(i)} ${t}</button>`, acc = [];
      if (puede && !editando && !cp) {
        if (!r.verificada_en) acc.push(b1('verificar', 'ti-eye-check', 'Verificar', contada ? 'secundario-sm' : 'primario-sm'));
        if (!contada && !codDe(r)?.copia) acc.push(b1('contabilizar', 'ti-book-2', revs.length ? 'Volver a aplicar' : 'Contabilizar', r.verificada_en ? 'primario-sm' : 'secundario-sm'));
        if (r.sin_liquidar && !r.cerrada_en) acc.push(b1('liquidar', 'ti-file-dollar', 'Liquidar'));
        if (r.cerrada_en) acc.push(b1('reabrir', 'ti-lock-open', 'Reabrir')); else if (contada && !r.conciliado) acc.push(b1('a-banco', 'ti-building-bank', 'Aplicar en banco', 'primario-sm')); else if (r.aplicada_en) acc.push(b1('cerrar-b', 'ti-lock', 'Cerrar', 'primario-sm'));
        if (contada) acc.push(docContable(r));
        if (contada) acc.push(b1('reversar', 'ti-arrow-back-up', 'Reversar', 'secundario-sm rp-peligro'));
      }
      const opc = ed ? { cuentas: `<option value="">Elige la cuenta</option>${cuentas.map((x) => `<option value="${x.id}" ${x.id === Number(r.cuenta_bancaria_id) ? 'selected' : ''}>${esc(ctx.nombreCuentaBancaria(x))}</option>`).join('')}` } : null;
      const nl = r.lineas.filter((l) => l.tipo !== 'COMISION').length, dif = !V.esIgss(r) && r.operaciones && nl && Number(r.operaciones) !== nl && Number(r.operaciones) !== nl + 1 ? `El encabezado del banco dice ${r.operaciones} operaciones y el detalle trae ${nl}.` : '';
      return `<header class="bbp-fc bbp-fcod"><div><h3>${enRev() ? 'Revisión de la boleta' : `Boleta ${r.numero}`} · ${V.esIgss(r) ? 'planilla IGSS, referencia' : esNota(r) ? `${nomNota(r)}, documento` : 'lote'} <span class="notranslate">${esc(r.lote || '—')}</span>${ed ? '' : `<em>${esc(r.cta?.simbolo || 'Q')} ${m2(r.monto_total)}</em>`}</h3>
          <small>${ed || V.esIgss(r) ? '' : `${lineaBanco(r)} · `}<span class="notranslate">${esc(r.archivo?.name || r.archivo || '')}</span></small></div>${enRev() ? `<span class="bec-chip ${estadoRev(r)[0]}">${estadoRev(r)[1]}</span>` : chipDe(r)}<span class="bec-esp"></span>
          ${enRev() && !V.esIgss(r) && (r.manual || /igss/i.test(`${r.convenio || ''} ${r.archivo?.name || ''} ${r.lineas.map((l) => `${l.nombre} ${l.descripcion}`).join(' ')}`)) ? `<button type="button" class="boton secundario-sm" data-a="a-igss" title="Usar el formato de las planillas del IGSS">${ico('ti-id')} Es planilla del IGSS</button>` : ''}${r.ruta || r.archivo instanceof File ? `<button type="button" class="boton secundario-sm" data-a="ver">${ico('ti-file-search')} Ver documento</button>` : ''}${acc.join('')}
          ${((enRev() && !r.ya) || editando) && r.datos?.formato !== 'LOTE' ? `<button type="button" class="boton secundario-sm" data-a="releer" title="Volver a reconocer el banco, la cuenta y los pagos del documento" ${ocupado ? 'disabled' : ''}>${ico('ti-refresh')} Volver a leer</button>` : ''}${editando ? `<button type="button" class="boton secundario-sm" data-a="cancelar">Cancelar</button><button type="button" class="boton primario-sm" data-a="guardar" ${imp || ocupado ? 'disabled' : ''}>${ico('ti-device-floppy')} Guardar</button>`
          : puede && !contada ? `<button type="button" class="boton secundario-sm" data-a="editar">${ico('ti-pencil')} Modificar</button>${cp ? '' : docContable(r)}<button type="button" class="boton secundario-sm rp-peligro" data-a="anular">${ico('ti-ban')} Anular</button>` : ''}${ctx.admin && !enRev() && !editando ? `<button type="button" class="boton secundario-sm rp-peligro" data-a="eliminar" title="Eliminar definitivamente, con justificación">${ico('ti-trash')} Eliminar</button>` : ''}</header>
        ${copiaHtml(r)}${repesHtml()}${r.otra && enRev() ? `<p class="cg-aviso">${ico('ti-building')} Esta boleta se debitó de una cuenta de ${esc(ctx.localidad(r.otra)?.nombre_comercial || 'otra empresa')}. <button type="button" class="boton primario-sm" data-a="otra-empresa">Cambiar a esa empresa</button></p>` : ''}${r.ya && enRev() ? `<p class="cg-aviso">${ico('ti-copy-off')} <span>No se registra: este documento está duplicado, ya es la boleta ${r.ya}.</span> <button type="button" class="boton secundario-sm" data-a="ver-ya">Ver la boleta</button></p>` : ''}${enRev() || editando || cp ? notaHtml(r) : ''}${[...(r.avisos || []), r.ya ? '' : imp ? imp : enRev() ? faltaTxt(r) : '', enRev() ? dif : '', editando && r.datos?.pendiente?.length ? `Al guardar confirmas lo que se registró de forma provisional: ${r.datos.pendiente.map((k) => PROVISIONAL[k] || k).join(', ')}.` : '', !enRev() && !editando && !contada && r.estado === 'REGISTRADA' && incompletas.has(r.id) ? (cp ? '' : 'Pendiente de aplicar: falta identificar el proveedor, la cuenta u otro dato. Presiona Modificar para completarla.') : ''].filter(Boolean).map((t) => `<p class="cg-aviso">${ico('ti-alert-triangle')} ${esc(t)}</p>`).join('')}${r.ocr ? `<p class="cg-aviso cg-info">${ico('ti-scan')} Leída de una imagen: compara los datos con el documento.</p>` : ''}
        ${r.estado === 'ANULADA' ? `<p class="cg-aviso">Anulada: ${esc(r.motivo_anulacion)}</p>` : ''}
        ${ed || V.esIgss(r) ? encabezado(r, opc) : ''}${ed ? '' : cp ? pasosHtml(r).replace('class="bbp-pasos', 'class="bbp-pasos bpc-pasos') : pasosHtml(r)}${V.barra(r, palDe(r, f.pal), revs.length)}
        <div class="bbp-pc">${cp && f.pal === 'pagos' ? comp.html() : paletaHtml(r, f.pal, { a: asiento, cx, revs, ed, extra: pendientes, em: EMP })}${ed && r.manual && !V.esIgss(r) && f.pal === 'pagos' ? `<button type="button" class="boton secundario-sm bbp-mas" data-a="lin-mas">${ico('ti-plus')} Agregar pago</button>` : ''}</div>`;
    }
    const chipDe = (x) => (/^POR/.test(x.situacion || '') && incompletas.has(x.id) ? `<span class="bec-chip amb" title="Tiene datos por identificar: ábrela para completarla">${ico('ti-clock')} Pendiente de aplicar</span>` : chipPaso(x.paso, x.sin_liquidar));
    // ---------- Maestro, detalle y paletas ----------
    const nomB = (d) => ctx.banco(cb(d.cuenta_bancaria_id)?.banco_id)?.nombre || d.siglas || '', simD = (d) => simDe(d.cuenta_bancaria_id), kDe = (r) => codDe(r)?.maestro_id || 0;
    nomB.cta = (d) => cb(d.cuenta_bancaria_id)?.numero;
    // Las cargas que tienen algo que mostrar con los filtros elegidos, con sus boletas y lo que falta registrar.
    function grupos() {
      const m = new Map(), en = (r) => { const k = kDe(r); if (!m.has(k)) m.set(k, { k, ds: codigos.maestros?.get(k) || [], bs: [], rs: [] }); return m.get(k); };
      if (!f.sit || f.sit === 'CARGADA') rev.forEach((r, i) => en(r).rs.push(i)); if (f.sit !== 'CARGADA') visibles().forEach((x) => en(x).bs.push(x));
      const fe = (g) => g.ds[0]?.cargada_en || (g.k ? '' : '9'); return [...m.values()].sort((a, b) => (fe(a) < fe(b) ? 1 : -1));
    }
    const sumaTxt = (xs) => { const t = new Map(); xs.forEach(([k, v]) => t.set(k, q2((t.get(k) || 0) + Number(v || 0)))); return [...t].map(([k, v]) => `${esc(k)} ${m2(v)}`).join(' · '); };
    const abreCarga = (k) => { const g = grupos().find((x) => x.k === k); if (!g) return null; return g.rs.length ? elegirRev(g.rs[0]) : elegir([...g.bs].sort((a, b) => (codDe(a)?.linea || 0) - (codDe(b)?.linea || 0))[0].id); };
    function listaHtml() {
      const gs = grupos(), xs = f.sit === 'CARGADA' ? [] : visibles(), k0 = r0() ? kDe(r0()) : null; let reg = '';
      if (rev.length && (!f.sit || f.sit === 'CARGADA')) {
        const n = rev.filter((r) => r.sel && !impide(r)), sims = new Set(n.map((r) => simDe(r.cuenta_bancaria_id)));
        reg = `<div class="bbc-reg"><div class="bbp-lc"><b>${ico('ti-cloud-upload')} Por registrar · ${rev.length}</b><button type="button" class="boton secundario-sm" data-a="descartar" ${ocupado ? 'disabled' : ''}>Eliminar todos</button></div>
          <button type="button" class="boton primario bbp-reg" data-a="registrar" ${n.length && !ocupado ? '' : 'disabled'}>${ico('ti-check')} Registrar ${n.length} boleta(s)${sims.size === 1 ? ` · ${esc([...sims][0])} ${m2(n.reduce((t, r) => t + operado(r), 0))}` : ''}</button></div>`;
      }
      return `${reg}<div class="bbc-lt"><b>${plu(gs.length, 'carga', 'cargas')} · ${plu(xs.length, 'boleta', 'boletas')}</b><span class="bbp-pgr" data-pager="lista"></span><small>${sumaTxt(xs.filter((x) => x.estado !== 'ANULADA').map((x) => [simDe(x.cuenta_bancaria_id), x.valor]))}</small></div>
        <div class="bbp-lcaja" data-pag="lista" data-fila="li"><ul class="bbp-ul bbc-ul">${gs.map((g) => { const m = g.ds[0], amb = g.rs.length || g.bs.some((x) => /^POR/.test(x.situacion || ''));
          return `<li class="${g.k === k0 ? 'act' : ''}${amb ? ' amb' : ''}" data-id="m${g.k}"><button type="button" data-carga="${g.k}"><b class="notranslate">${m ? esc(m.codigo) : 'Sin carga'}</b><em>${m ? esc(K.valorDe(g.ds, simD)) : sumaTxt([...g.bs.map((x) => [simDe(x.cuenta_bancaria_id), x.valor]), ...g.rs.map((n) => [simDe(rev[n].cuenta_bancaria_id), rev[n].monto_total])])}</em>${m ? `<small>${fmt.fechaHora(m.cargada_en)} · <span class="notranslate">${esc(m.usuario || '')}</span></small><small class="bbc-cta"><span class="notranslate">${esc([nomB(m), ...K.cuentasDe(g.ds, nomB)].join(' '))}</span> · ${K.monedaDe(g.ds, simD)}</small><small class="bbc-res">${esc(`${plu(g.ds.filter((d) => d.linea).length, 'boleta', 'boletas')} · ${K.cuentaEst(g.ds.filter((d) => d.linea))}`)}</small>` : ''}</button></li>`; }).join('') || `<li class="vacio">${f.sit === 'CARGADA' ? 'No hay boletas cargadas por registrar.' : 'No hay boletas con esos filtros.'}</li>`}</ul></div>`;
    }
    // Maestro: quién aplicó la carga, cuándo y su resultado, con las acciones sobre la carga completa.
    function maestroCarga(r) {
      const k = kDe(r), ds = codigos.maestros?.get(k); if (!ds) return '';
      return `<section class="bbc-ma" aria-label="Maestro de la carga">${K.maestroHtml(ds, simD, nomB)}${accionesCarga(ds)}</section>`;
    }
    function accionesCarga(ds) {
      if (!ds) return '';
      const cp = ds.filter((d) => d.copia).length, ic = (a, i, t) => `<button type="button" class="boton secundario-sm" data-mrep="${a}" title="${t}" aria-label="${t}">${ico(i)} <span>${{ graf: 'Gráficas', pdf: 'PDF', excel: 'Excel' }[a]}</span></button>`;
      const b = (a, t, i, cls, tit) => `<button type="button" class="boton secundario-sm ${cls}" data-mac="${a}" title="${tit}" aria-label="${tit}" ${ocupado || editando ? 'disabled' : ''}>${ico(i)} <span>${t}</span></button>`;
      const rep = `<div class="bbc-ac">${ic('graf', 'ti-chart-bar', 'Gráficas por estado de la carga')}${ic('pdf', 'ti-printer', 'Imprimir el reporte de la carga en PDF')}${ic('excel', 'ti-file-spreadsheet', 'Descargar el reporte de la carga en Excel')}</div>`; if (!ctx.admin) return rep;
      return `<div class="bbc-acs">${rep}<div class="bbc-ac">${cp ? b('COPIAS', `Eliminar ${cp === 1 ? 'la copia' : `${cp} copias`}`, 'ti-copy-off', 'rp-peligro', 'Eliminar las boletas que son copia de otra') : ''}<button type="button" class="boton secundario-sm" data-a="auto" title="Registrar en contabilidad lo que falte, sin duplicar lo ya registrado" ${ocupado || editando ? 'disabled' : ''}>${ico('ti-wand')} <span>Registrar pendientes</span></button>${ds.some((d) => d.boleta_id && d.nota_folio) ? b('REVERSAR', 'Reversar la carga', 'ti-arrow-back-up', 'rp-peligro', 'Reversar la carga') : ''}${ds.some((d) => d.boleta_id || d.carga_id) ? b('ELIMINAR', 'Eliminar la carga', 'ti-trash', 'rp-peligro', 'Eliminar la carga') : ''}</div></div>`;
    }
    // Detalle: todas las boletas vigentes de la carga; la elegida abre sus paletas al lado.
    function detalleCarga(r) {
      const k = kDe(r), todos = codigos.maestros?.get(k), ds = todos?.filter((d) => d.linea), ncs = noReg(r), no = ncs.length, nc = elegidoNc(r), sueltos = !ds ? [...rev.map((x, i) => [x, i]).filter(([x]) => !kDe(x))] : [];
      const tr = (o) => `<tr class="${o.act ? 'act' : ''}" data-id="${o.id}" ${o.at} tabindex="0" title="${esc(o.archivo || '')}"><td class="bbp-n" data-c="No."><b>${o.no || '—'}</b></td><td class="bbc-ck">${o.ck || ''}</td><td data-c="Lote" class="notranslate${o.lote ? '' : ' bbc-arch'}"><b>${esc(o.lote || o.archivo || '—')}</b></td><td data-c="Fecha">${o.fecha ? fmt.fechaDia(o.fecha) : ''}</td><td class="num" data-c="Valor">${o.valor == null ? '' : `<b>${esc(o.sim)} ${m2(o.valor)}</b>`}</td><td data-c="Estado">${o.chip}</td></tr>`;
      const pend = (x, i, n) => { const [c, t] = estadoRev(x); return tr({ act: i === act && !nc, id: `r${i}`, at: `data-ri="${i}"`, archivo: x.archivo.name, no: n, lote: x.lote, fecha: x.fecha, sim: simDe(x.cuenta_bancaria_id), valor: x.monto_total, ck: `<input type="checkbox" data-rs="${i}" ${x.sel && !impide(x) ? 'checked' : ''} ${impide(x) ? 'disabled' : ''} aria-label="Registrar esta boleta" title="Registrar esta boleta">`, chip: `<span class="bbc-es"><span class="bec-chip ${c}">${t}</span><button type="button" class="icono-boton" data-rq="${i}" title="Quitar de la revisión" aria-label="Quitar de la revisión">${ico('ti-x')}</button></span>` }); };
      const reg = (x, n) => tr({ act: x.id === sel && !enRev() && !nc, id: `b${x.id}`, at: `data-b="${x.id}"`, archivo: x.archivo, no: n, lote: x.lote, fecha: x.fecha, sim: x.sim, valor: x.valor, chip: x.chip });
      const fila = (d) => { const i = d.carga_id && !d.boleta_id ? rev.findIndex((x) => x.carga_id === d.carga_id) : -1; if (i >= 0) return pend(rev[i], i, d.linea);
        const x = lista.find((b) => b.id === d.boleta_id); return reg({ ...d, id: d.boleta_id, sim: simD(d), chip: x ? `<span class="bbc-es">${d.copia ? K.chip(d.estado) : chipDe(x)}${irPol(x, true)}</span>` : K.chip(d.estado) }, d.linea); };
      const fs = ds ? ds.map(fila) : [...sueltos.map(([x, i]) => pend(x, i)), ...lista.filter((x) => !kDe(x)).map((x) => reg({ ...x, sim: simDe(x.cuenta_bancaria_id), chip: chipDe(x) }, x.numero))], hay = (ds || []).some((d) => d.carga_id && !d.boleta_id) || sueltos.length; if (!fs.length) return '';
      const pals = `<div class="rp-pestanas bbc-pal" role="tablist" aria-label="Documentos de la carga"><button type="button" role="tab" data-nc="0" class="${nc ? '' : 'on activa'}" aria-selected="${!nc}">${ico('ti-files')} Boletas de la carga <b class="bbc-n">${fs.length}</b></button>${no ? `<button type="button" role="tab" data-nc="${ncs[0].id}" class="${nc ? 'on activa' : ''}" aria-selected="${!!nc}">${ico('ti-file-alert')} No registradas <b class="bbc-n mal">${no}</b></button>` : ''}</div>`;
      const filaNc = (d) => `<tr class="${d.id === nc.id ? 'act' : ''}" data-id="n${d.id}" data-nc="${d.id}" tabindex="0"><td data-c="Documento" class="notranslate"><b>${esc(d.archivo || '—')}</b></td><td data-c="Lote" class="notranslate">${esc(d.lote || '—')}</td><td class="num" data-c="Valor">${d.valor == null ? '' : `<b>${esc(simD(d))} ${m2(d.valor)}</b>`}</td><td data-c="Error"><span class="bec-chip rj">${d.resultado === 'DUPLICADO' ? 'Duplicado' : 'No se cargó'}</span><small>${d.resultado === 'DUPLICADO' ? (d.original ? `Original: <span class="notranslate">${esc(d.original)}</span>` : '') : esc(d.motivo || '')}</small></td></tr>`;
      return `<section class="bbc-de" aria-label="Boletas de la carga"><div class="bbc-h">${pals}<span class="bbp-pgr" data-pager="${nc ? 'nocarg' : 'detalle'}"></span></div>
        ${nc ? `<div class="bbp-tw bbc-tw" data-pag="nocarg"><table class="bbp-t bbp-sel bbc-tn"><thead><tr><th>Documento</th><th>Lote</th><th class="num">Valor</th><th>Error</th></tr></thead><tbody>${ncs.map(filaNc).join('')}</tbody></table></div>`
        : `<div class="bbp-tw bbc-tw" data-pag="detalle"><table class="bbp-t bbp-sel bbc-t${hay ? '' : ' bbc-sin'}"><thead><tr><th class="bbp-n">No.</th><th class="bbc-ck"></th><th>Lote</th><th>Fecha</th><th class="num">Valor</th><th>Estado</th></tr></thead><tbody>${fs.join('')}</tbody></table></div>`}</section>`;
    }
    // No registradas: el error de cada documento y, si es duplicado, el registro original con los datos de su carga.
    const noReg = (r) => (codigos.maestros?.get(kDe(r)) || []).filter((d) => !d.linea), elegidoNc = (r) => (f.nc ? noReg(r).find((d) => d.id === f.nc) || null : null);
    function noRegistrada(d) {
      const dup = d.resultado === 'DUPLICADO', o = d.original_id ? codigos.todos?.get(d.original_id) : null, el = o?.estado === 'ELIMINADA', cta = (x) => { const c = cb(x.cuenta_bancaria_id); return [nomB(x), c?.numero].filter(Boolean).join(' '); }, val = (x) => (x.valor == null ? '' : `${simD(x)} ${m2(x.valor)}`), fe = (x) => (x.fecha ? fmt.fechaDia(x.fecha) : ''), nt = (t) => `<span class="notranslate">${esc(t || '—')}</span>`;
      const fila = (t, a, b) => `<tr><th scope="row">${t}</th><td data-c="Documento no registrado">${a || '—'}</td>${o ? `<td data-c="Registro original">${b || '—'}</td>` : ''}</tr>`;
      const que = !dup ? 'Corrige el archivo y vuelve a cargarlo.' : !o ? 'Busca el lote en la lista para encontrar el registro original.' : el ? 'El registro original se eliminó después. Restáuralo desde la Bitácora o vuelve a cargar el archivo.' : 'No tienes que hacer nada: el pago ya está ingresado y no se duplica.';
      return `<div class="bbp-fc bbp-fcod"><div><h3>Documento no registrado ${nt(d.archivo)}</h3><small>${dup ? 'El sistema no permite registrar dos veces el mismo documento.' : ''}</small></div><span class="bec-chip rj">${dup ? 'Duplicado' : 'No se cargó'}</span></div>
        <p class="cg-aviso bbc-err">${ico('ti-alert-triangle')} <span><b>${esc(d.motivo || 'No se cargó')}</b><br>${que}</span></p>
        <div class="bbp-tw bbc-cmp"><table class="bbp-t"><thead><tr><th>Dato</th><th>Documento no registrado</th>${o ? '<th>Registro original</th>' : ''}</tr></thead><tbody>
          ${fila('Carga', nt(d.codigo), o && `<b>${nt(o.codigo)}</b>`)}${o ? fila('No. en la carga', 'Sin número', `<b>${o.linea}</b>`) : ''}${fila('Archivo', nt(d.archivo), o && nt(o.archivo))}${fila('Lote', nt(d.lote), o && nt(o.lote))}${fila('Valor', nt(val(d)), o && nt(val(o)))}${o ? fila('Fecha del documento', fe(d), fe(o)) : ''}${fila('Banco y cuenta', nt(cta(d)), o && nt(cta(o)))}
          ${fila('Aplicada por', nt(d.usuario), o && nt(o.usuario))}${fila('Fecha y hora de la carga', fmt.fechaHora(d.cargada_en), o && fmt.fechaHora(o.cargada_en))}${fila('Estado', K.chip(d.estado), o && K.chip(o.estado))}${o ? fila('Boleta', '', o.boleta_numero ? `<b>${o.boleta_numero}</b>` : '') + (o.nota_folio ? fila('Nota y partida', '', `Nota ${o.nota_folio}${o.partida_numero ? ` · partida ${o.partida_mes}-${o.partida_numero}` : ''}`) : '') : ''}</tbody></table></div>
        ${o ? `<div class="bbc-ac">${el ? `<button type="button" class="boton primario" data-pestana="bitacora">${ico('ti-history')} Ir a la Bitácora</button>` : `<button type="button" class="boton primario" data-orig="${o.id}">${ico('ti-eye')} Abrir el registro original</button>`}<button type="button" class="boton secundario-sm" data-maestro="${o.maestro_id}">${ico('ti-folder')} Ver la carga del original</button></div>` : ''}`;
    }

    const cuentaTxt = (id) => { const c = contables.find((x) => x.id === id); return c ? `${c.nombre} — ${c.codigo}` : ''; };
    function vistaConta() {
      const r = enRev() ? null : det, por = lista.filter((x) => /^POR/.test(x.situacion)), M = [['REGISTRAR', 'Al registrar la boleta', 'Se crea la nota del banco y su partida, y se liquidan las facturas, en cuanto la boleta queda completa.'], ['CUADRAR', 'Al cuadrar con el estado de cuenta', 'Espera a que el débito aparezca en el estado de cuenta del banco.'], ['MANUAL', 'Solo cuando lo pida', 'Se contabiliza con el botón de esta pestaña.']];
      const campo = (k, t, a) => `<label class="campo"><span>${t}</span><input list="bbp-ctas" data-rg="${k}" value="${esc(cuentaTxt(reglas?.[k]))}" placeholder="${esc(a)}" ${ctx.admin ? '' : 'disabled'} autocomplete="off"></label>`;
      const sub = `<div class="bbp-pal"><div class="rp-pestanas" role="tablist">${[['lista', 'ti-book-2', 'Boletas y su partida'], ['reglas', 'ti-settings-automation', 'Reglas de la empresa']].map(([k, i, t]) => `<button type="button" role="tab" data-con="${k}" class="${f.con === k ? 'activa' : ''}" aria-selected="${f.con === k}">${ico(i)} ${t}</button>`).join('')}</div><span class="bbp-pgr" data-pager="conta"></span>${f.con === 'lista' && ctx.admin && por.length ? `<button type="button" class="boton primario-sm" data-a="conta-todas" ${ocupado ? 'disabled' : ''}>${ico('ti-checks')} Contabilizar ${por.length} pendiente(s)</button>` : ''}</div>`;
      if (f.con === 'reglas') return `${sub}<div class="bbp-pc"><form class="bbp-rg"><section><h4>${ico('ti-clock-play')} Cuándo se contabiliza</h4>
          ${M.map(([k, t, a]) => `<label class="bbp-rd"><input type="radio" name="momento" value="${k}" ${reglas?.momento === k ? 'checked' : ''} ${ctx.admin ? '' : 'disabled'}><span><b>${t}</b><small>${a}</small></span></label>`).join('')}
          <label class="bbp-rd"><input type="checkbox" name="sin_registrar" ${reglas?.sin_registrar === false ? '' : 'checked'} ${ctx.admin ? '' : 'disabled'}><span><b>Aunque falten facturas en compras</b><small>Se contabiliza sola; esas facturas se liquidan con la boleta cuando se registren.</small></span></label></section>
          <section><h4>${ico('ti-wand')} Registro automático</h4><label class="bbp-rd"><input type="checkbox" name="automatico" ${reglas?.automatico === false ? '' : 'checked'} ${ctx.admin ? '' : 'disabled'}><span><b>Registrar lo que falte en contabilidad</b><small>Al cargar o cruzar un estado de cuenta y al registrar boletas, si el banco permite identificarlo.</small></span></label>${campo('cuenta_identificar_id', 'Documentos por identificar', 'Vacía: quedan por revisar')}
          <small class="tk-tenue">Si eliges una cuenta, también se registra contra ella lo que no se pueda identificar.</small></section>
          <section><h4>${ico('ti-file-dollar')} Pago de facturas</h4>${campo('cuenta_bienes_id', 'Cuentas por pagar de bienes', 'Cuenta contable')}${campo('cuenta_servicios_id', 'Cuentas por pagar de servicios', 'Cuenta contable')}${campo('cuenta_sin_factura_id', 'Valores sin factura registrada', 'La que se usa con cada proveedor')}
          <small class="tk-tenue">Si la compra tiene su propia cuenta por pagar, se usa esa. El haber es la cuenta contable del banco.</small></section>
          <section><h4>${ico('ti-currency-dollar')} Comisiones y dólares</h4>${campo('cuenta_comision_id', 'Comisiones bancarias', 'Cuenta contable')}${campo('cuenta_dif_ganado_id', 'Diferencial cambiario a favor', 'Cuenta contable')}${campo('cuenta_dif_perdido_id', 'Diferencial cambiario en contra', 'Cuenta contable')}
          <small class="tk-tenue">El diferencial aparece cuando una cuenta en dólares paga una factura en quetzales.</small></section>
          ${ctx.admin ? `<button type="button" class="boton secundario-sm" data-a="reglas">${ico('ti-device-floppy')} Guardar reglas</button>` : ''}</form></div>`;
      return `${sub}<div class="bbp-pc">${avisosLiq.map((t) => `<p class="cg-aviso">${ico('ti-alert-triangle')} ${esc(t)}</p>`).join('')}<div class="bbp-tw bbp-llena" data-pag="conta"><table class="bbp-t bbp-sel"><thead><tr><th>Lote</th><th>Fecha</th><th>Banco y cuenta</th><th class="num">Valor</th><th>Cargada</th><th>Nota del banco</th><th>Partida</th><th>Estado de cuenta</th><th>Situación</th></tr></thead><tbody>
          ${visibles().map((x) => `<tr class="${x.id === sel ? 'act' : ''}" data-id="${x.id}" data-b="${x.id}" tabindex="0"><td data-c="Lote" class="notranslate"><b>${esc(x.lote)}</b></td><td data-c="Fecha">${fmt.fechaDia(x.fecha)}</td><td data-c="Cuenta">${esc(ctx.nombreCuentaBancaria(cb(x.cuenta_bancaria_id)))}</td><td class="num" data-c="Valor">${esc(simDe(x.cuenta_bancaria_id))} ${m2(x.valor)}</td><td data-c="Cargada">${fmt.fechaHora(x.cargada_en || x.creado_en)}<small>${esc(x.cargada_por || x.usuario || '')}</small></td><td data-c="Nota">${x.nota_folio || '—'}</td><td data-c="Partida">${x.partida_id ? `${x.partida_mes}-${x.partida_numero}` : '—'}</td><td data-c="Estado de cuenta">${x.ec_fecha ? fmt.fechaDia(x.ec_fecha) : '—'}</td><td data-c="Situación">${chipSit(x.situacion)}</td></tr>`).join('') || '<tr><td colspan="9" class="vacio">No hay boletas con esos filtros.</td></tr>'}</tbody></table></div>
          ${r && r.estado !== 'ANULADA' ? `<div class="bbp-fc"><h4>${ico('ti-book-2')} ${r.partida_id ? `Partida ${r.partida_mes}-${r.partida_numero}` : 'Asiento propuesto'} · lote <span class="notranslate">${esc(r.lote)}</span></h4><span class="bec-esp"></span><span class="bbp-pgr" data-pager="asiento"></span>${ctx.admin ? (r.nota_folio ? `<button type="button" class="boton secundario-sm rp-peligro" data-a="reversar" ${r.conciliado ? 'disabled title="La nota ya está conciliada"' : ''}>${ico('ti-arrow-back-up')} Reversar</button>` : `<button type="button" class="boton primario-sm" data-a="contabilizar">${ico('ti-book-2')} Contabilizar</button>`) : ''}</div>${r.nota_folio ? lazos(r) : ''}${tablaAsiento(asiento)}` : ''}</div>`;
    }
    function pintar() {
      const r = r0(), ca = comp.activa(r), conCtas = f.tab === 'conta' || enRev() || editando || ca;
      const por = lista.filter((x) => /^POR/.test(x.situacion)).length;
      ctx.pDet.innerHTML = `<div class="bbp-form"><div class="bbp-cab">${pestanas([{ id: 'boletas', icono: 'ti-receipt-2', texto: 'Boletas', n: rev.length + lista.length }, { id: 'conta', icono: 'ti-settings-automation', texto: 'Contabilización automática', n: por || '' }, { id: 'reporte', icono: 'ti-report', texto: 'Reporte de boletas' }, { id: 'bitacora', icono: 'ti-history', texto: 'Bitácora' }], f.tab)}${f.tab === 'boletas' ? zona() : ''}</div>
        ${/reporte|bitacora/.test(f.tab) ? '<div class="bbp-repc"></div>' : f.tab === 'conta' ? vistaConta() : `<div class="bbp-cuerpo bbc"><aside class="bbp-izq">${listaHtml()}</aside><section class="bbp-der">${r ? `${maestroCarga(r)}<div class="bbc-dos">${detalleCarga(r)}<section class="bbc-ap" aria-label="Aplicación del documento">${elegidoNc(r) ? noRegistrada(elegidoNc(r)) : ficha(r, enRev() || editando)}</section></div>` : `${repesHtml()}${ctx.vacio('Arrastra las boletas de pago del banco para registrarlas.', 'ti-receipt-2')}`}</section></div>`}
        <datalist id="bbp-prov">${enRev() || editando || ca ? provs.map((p) => `<option value="${esc(etqP(p))}"></option>`).join('') : ''}</datalist><datalist id="bbp-ctas">${conCtas ? contables.map((c) => `<option value="${esc(`${c.nombre} — ${c.codigo}`)}"></option>`).join('') : ''}</datalist>${enRev() || editando || ca ? EMP.datalist() : ''}</div>`;
      V.paginar(ctx.pDet);
      if (f.tab === 'boletas' && f.pal === 'banco' && r?.id && !r.bx) V.leerBanco(sb, r).then((x) => x, (e) => ({ error: errorDe(e) })).then((x) => { r.bx = x; if (r === r0()) pintar(); });
      if (f.tab === 'boletas' && f.pal === 'cxp' && r && !V.esIgss(r) && !cx) { r.cta = r.cta || ctaDe(r); V.leerCxp(sb, r).then((x) => x, (e) => ({ error: errorDe(e) })).then((x) => { if (r !== r0() || cx) return; cx = x; pintar(); }); }
      if (/reporte|bitacora/.test(f.tab)) { const caja = cont.querySelector('.bbp-repc'), solo = f.tab === 'bitacora'; if (!rep || rep.solo !== solo) rep = window.BOLETAS.reporte(ctx, { cuentas, solo, restaurada, cambio: refrescar, abrir: (x) => { if (x.boleta_id) return ventana(sb, x.boleta_id, () => cargar(x.boleta_id)); const i = rev.findIndex((q) => q.carga_id === x.carga_id); f.tab = 'boletas'; if (i >= 0) elegirRev(i); else pintar(); } }); rep.montar(caja); }
    }
    // Después de eliminar, reversar o restaurar una carga completa: se vuelve a leer todo, sin perder lo que no se ha guardado.
    const refrescar = async () => { const sueltas = rev.filter((r) => !r.carga_id); marcas.t = 0; rep = null; rev = []; act = -1; sel = null; repes = []; resumen = null; pend = null; editando = false; await traerCargas(ctx.sel.loc); rev = [...rev, ...sueltas]; await cargar(); if (!sel && rev.length && f.tab === 'boletas') await elegirRev(0); };
    const verCarga = (id) => (editando ? aviso('Guarda o cancela la modificación.') : K.ventana(sb, id, { puede: ctx.admin, sim: simD, cta: (d) => cb(d.cuenta_bancaria_id)?.numero || 'Sin cuenta identificada', nomB }, refrescar));
    // Lo que se restauró desde la bitácora vuelve a verse en su lugar.
    async function restaurada(d) {
      marcas.t = 0; rep = null; f.tab = 'boletas'; f.mes = 0; f.sit = ''; f.buscar = ''; f.pal = 'pagos';
      if (d.boleta_id) { f.anio = Number(d.fecha.slice(0, 4)); act = -1; return cargar(d.boleta_id); }
      await traerCargas(ctx.sel.loc); await cargar(); return elegirRev(Math.max(0, rev.findIndex((r) => r.carga_id === d.carga_id)));
    }
    // Vuelve a dibujar sin perder el campo en el que se estaba escribiendo.
    async function repintar(guarda) {
      cx = null; if (guarda && enRev()) anotar(r0());
      const e = document.activeElement, q = e?.closest?.('.bbp-form') && ['data-m', 'data-k', 'data-q', 'data-qf', 'data-qa'].map((a) => e.getAttribute(a) && `${e.closest('[data-l]') ? `[data-l="${e.closest('[data-l]').dataset.l}"] ` : ''}${e.closest('[data-f]') ? `[data-f="${e.closest('[data-f]').dataset.f}"] ` : ''}[${a}="${e.getAttribute(a)}"]`).find(Boolean);
      await verAsiento(); pintar(); if (q) cont.querySelector(q)?.focus();
    }

    // ---------- Eventos ----------
    const motivo = (t) => { const m = window.prompt(t); if (m == null) return null; if (!m.trim()) { aviso('Escribe el motivo.'); return null; } return m.trim(); };
    const A = {
      ver() { const r = r0(); if (r.ruta && !(r.archivo instanceof File)) return verGuardada(sb, r); const u = URL.createObjectURL(r.archivo); window.CRE.verDocumentos({ storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: u } }) }) } }, [{ id: 1, ruta: u, nombre: r.archivo.name, tipo: r.archivo.type || 'application/pdf', grupo: `Lote ${r.lote || ''}` }], 1); },
      descartar() { return quitarDocs([...rev], async () => { rep = null; await leerCodigos(); if (!rev.some((r) => r.carga_id)) rev = []; pend = null; if (rev.length) { act = 0; return repintar(); } await elegir(visibles()[0]?.id ?? null); }); },
      eliminar() { return V.eliminar(sb, { r: det }, async ([h]) => { aviso(`Boleta eliminada: queda en la Bitácora con la constancia ${h.constancia}${h.anulada ? `. Se anularon la nota de débito ${h.folio} y su partida, y las facturas recuperaron su saldo` : h.folio ? `. La nota de débito ${h.folio} ya existía y sigue en bancos` : ''}.`); marcas.t = 0; rep = null; sel = null; f.pal = 'pagos'; await cargar(); }, errorDe); },
      async 'otra-empresa'() { const o = r0().otra, xs = rev.filter((r) => r.otra === o).map((r) => r.archivo), l = ctx.localidad(o); ctx.sel.loc = l.id; ctx.sel.org = l.organizacion_id; await empresa(); await leer(xs); },
      async verificar() { const { error } = await sb.rpc('banco_boleta_paso', { p_boleta: sel, p_paso: 'VERIFICAR' }); if (error) return aviso(errorDe(error)); rep = null; aviso('Boleta verificada.'); await cargar(sel); },
      async liquidar() { if (await liquidar(sb, sel)) { rep = null; await cargar(sel); } },
      'a-banco'() { f.pal = 'banco'; pintar(); },
      async 'cerrar-b'() { const { error } = await sb.rpc('banco_boleta_paso', { p_boleta: sel, p_paso: 'CERRAR' }); if (error) return aviso(errorDe(error)); rep = null; aviso('Boleta cerrada.'); await cargar(sel); },
      async reabrir() { const m = motivo(`Motivo para reabrir la boleta del lote ${det.lote}:`); if (!m) return; const { error } = await sb.rpc('banco_boleta_paso', { p_boleta: sel, p_paso: 'REABRIR', p_motivo: m }); if (error) return aviso(errorDe(error)); rep = null; aviso('Boleta reabierta.'); await cargar(sel); },
      registrar, ...comp.A, async editar() { comp.cerrar(); editando = true; pend = null; det.tcFijo = Number(det.tipo_cambio) > 0; f.pal = f.pal === 'datos' ? 'datos' : 'pagos'; if (det.lineas.some((l) => l.esEmp)) await EMP.leer(det.id); topes(det); await ponerCambio(det); await revisar(det); pintar(); }, cancelar() { elegir(sel); },
      'ver-ya'() { return abrirIngresada(r0().yaB); }, 'repes-x'() { repes = []; resumen = null; pintar(); }, resumen() { verResumen(); },
      'nota-si'() { const r = r0(); r.nota_enlazar_id = r.notas[0].id; r.nota_nueva = false; repintar(true); }, 'nota-no'() { const r = r0(); r.nota_enlazar_id = null; r.nota_nueva = true; repintar(true); },
      async 'completar-ya'(_l, _i, _j, a) { if (ocupado) return; if (editando) return aviso('Guarda o cancela la modificación.'); const x = repes[Number(a.dataset.corrige)]; repes = []; resumen = null; await abrirIngresada(x.boleta); if (det?.id !== x.boleta.id) return; await A.editar(); return A.releer(); },
      async releer() { const r = r0(); ocupado = true; avance = 'Leyendo el documento…'; pintar(); try { await releer(r); aviso('Documento leído de nuevo.'); } catch (e) { aviso(`No se pudo volver a leer: ${errorDe(e)}`); } ocupado = false; avance = ''; await repintar(true); },
      async pista(l, i, j, a) { const p = l.pistas, v = a.dataset.v, n = Number(v.slice(1)), r = r0(); if (v[0] === 'c') { const { data } = await sb.from('compras_saldo').select(COLS_SALDO).eq('id', p.compras[n].id).maybeSingle(); if (!data) return aviso('La factura ya no está disponible.'); const q = provDeCompra(data); if (!q) return aviso('El proveedor de la factura no está en el catálogo.'); Object.assign(l, { prov: q.id, provTxt: etqP(q), via: 'Factura por pagar del mismo valor', pistas: null, facturas: [tope({ numero: data.documento, compra_id: data.id, c: data, abono: q2(l.monto) }, r)] }); } else { const q = porNombre(p.antes[n].nombre); if (!q) return aviso(`«${p.antes[n].nombre}» no está en los proveedores de la empresa: elige la cuenta contable.`); Object.assign(l, { prov: q.id, provTxt: etqP(q), via: 'Como un pago anterior del mismo valor' }); } await revisar(r); await repintar(true); },
      'cta-mas'(l) { l.verCta = true; pintar(); },
      async guardar() { ocupado = true; const { data, error } = await guardarBoleta(carga(det)); ocupado = false; if (error) return aviso(errorDe(error)); aviso(data.contable ? `Boleta guardada y contabilizada: nota ${data.contable.folio}, partida ${data.contable.partida}.` : `Boleta guardada.${data.aviso ? ` Pendiente de aplicar: ${data.aviso}` : ''}`); await cargar(sel); },
      async anular() { const m = motivo(`Motivo para anular la boleta del lote ${det.lote}:`); if (!m) return; const { error } = await sb.rpc('banco_boleta_anular', { p_boleta: sel, p_motivo: m }); if (error) return aviso(errorDe(error)); rep = null; aviso('Boleta anulada.'); await cargar(sel); },
      async contabilizar() { if (await contabilizar(sb, sel)) { rep = null; await cargar(sel); } },
      async reversar() { await V.reversar(sb, det, async (d) => { aviso(`Documento de reversión ${d.reversion}: ${d.anulada ? `se anularon la nota de débito ${d.folio} y su partida, y las facturas recuperaron su saldo` : `la boleta se separó de la nota de débito ${d.folio}`}. Corrige lo necesario y vuelve a aplicarla.`); marcas.t = 0; rep = null; f.tab = 'boletas'; f.pal = 'rev'; await cargar(sel); }, errorDe); },
      async auto() {
        if (!window.confirm('¿Registrar en contabilidad lo que falte? Lo que ya está registrado solo se enlaza, los cobros rebajan su factura y lo que no se pueda identificar queda pendiente con su motivo.')) return;
        ocupado = true; pintar(); try { const a = await auto(sb, ctx.sel.loc, null, true); ocupado = false; marcas.t = 0; rep = null; await cargar(sel); autoVer(a, simMon); } catch (e) { ocupado = false; pintar(); aviso(errorDe(e)); }
      },
      async 'conta-todas'() {
        const xs = lista.filter((x) => /^POR/.test(x.situacion)); if (!window.confirm(`¿Contabilizar ${xs.length} boleta(s) por ${m2(xs.reduce((t, x) => t + Number(x.valor), 0))}? Las que tengan datos incompletos quedan pendientes.`)) return;
        ocupado = true; pintar(); let ok = 0; const mal = []; for (const x of xs) { const { error } = await sb.rpc('banco_boleta_contabilizar', { p_boleta: x.id, p_forzar: false }); if (error) mal.push(`Lote ${x.lote}: ${errorDe(error)}`); else ok += 1; }
        ocupado = false; aviso(`Se contabilizaron ${ok} boleta(s).${mal.length ? ` Pendientes · ${mal.join(' · ')}` : ''}`); await cargar(sel);
      },
      async reglas() {
        const v = {}; for (const i of cont.querySelectorAll('[data-rg]')) { const t = i.value.trim(), c = t ? contables.find((x) => `${x.nombre} — ${x.codigo}` === t || x.codigo === t) : null; if (t && !c) { i.focus(); return aviso(`«${t}» no es una cuenta de movimiento de la empresa.`); } v[i.dataset.rg] = c?.id || null; }
        const momento = cont.querySelector('[name="momento"]:checked')?.value || 'REGISTRAR';
        const { error } = await sb.rpc('banco_boleta_reglas_guardar', { p_loc: ctx.sel.loc, p_momento: momento, p_bienes: v.cuenta_bienes_id, p_servicios: v.cuenta_servicios_id, p_sin_factura: v.cuenta_sin_factura_id }); if (error) return aviso(errorDe(error));
        const sr = !!cont.querySelector('[name="sin_registrar"]')?.checked, e2 = (await sb.rpc('banco_boleta_reglas_sin_registrar', { p_loc: ctx.sel.loc, p_si: sr })).error || (await sb.rpc('banco_boleta_reglas_otras', { p_loc: ctx.sel.loc, p: { cuenta_comision_id: v.cuenta_comision_id, cuenta_dif_ganado_id: v.cuenta_dif_ganado_id, cuenta_dif_perdido_id: v.cuenta_dif_perdido_id } })).error || (await sb.rpc('banco_auto_reglas', { p_loc: ctx.sel.loc, p_automatico: !!cont.querySelector('[name="automatico"]')?.checked, p_identificar: v.cuenta_identificar_id })).error; if (e2) return aviso(errorDe(e2));
        reglas = { ...reglas, ...v, momento, sin_registrar: sr, automatico: !!cont.querySelector('[name="automatico"]')?.checked }; aviso('Reglas de contabilización guardadas.'); await elegir(sel);
      },
      'lin-mas'() { r0().lineas.push({ cuenta: '', nombre: '', descripcion: '', estatus: '', monto: 0, operada: true, facturas: [], numeros: [] }); pintar(); },
      'lin-quitar'(l, i) { const r = r0(); r.lineas.splice(i, 1); if (V.esIgss(r)) V.igss.ajustar(r); if (r.datos?.formato === 'LOTE') { r.monto_total = suma(r); r.avisos = (r.avisos || []).filter((t) => !/comisión/i.test(t)); } repintar(true); },
      'igss-mas'() { r0().lineas.push(V.igss.linea({ descripcion: 'Recargos y multas' })); repintar(true); },
      async 'a-igss'() { const r = r0(); r.datos = { formato: 'IGSS', patrono: '', recibo: '', vencimiento: '', firma: '' }; r.convenio = V.igss.TIPO; r.manual = false; f.pal = 'pagos'; await repartirIgss(r); await revisar(r); await repintar(true); },
      'fac-mas'(l) { l.facturas.push({ numero: '', compra_id: null, c: null, abono: Math.max(0, q2(l.monto - sumaFac(l))) }); repintar(true); },
      'fac-quitar'(l, i, j) { l.facturas.splice(j, 1); repintar(true); },
      async 'fac-pend'(l, i) {
        if (pend?.i === i) { pend = null; return pintar(); } pend = { i, xs: null }; const yo = pend; pintar(); const p = provDe(l.prov);
        const { data } = await sb.from('compras_saldo').select(COLS_SALDO).eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVA').gt('pendiente', 0).or(`proveedor_id.eq.${p.id},and(proveedor_id.is.null,proveedor_codigo.eq.${p.codigo})`).order('fecha_documento', { ascending: false }).limit(300);
        if (pend !== yo) return; pend.xs = data || []; pintar();
      }
    };
    cont.addEventListener('click', (e) => {
      // Lo escrito para completar la boleta se pierde al salir de ella.
      if (comp.sucia() && comp.activa(det) && !enRev() && e.target.closest('[data-b], [data-ri], [data-carga], [data-nc], [data-pestana], [data-orig], [data-copia], [data-repe], [data-maestro], [data-mac]')) { if (!window.confirm('Todavía no grabas lo que completaste de esta boleta. ¿Salir sin grabarlo?')) return; comp.cerrar(); }
      const ip = e.target.closest('[data-ir-pol]'); if (ip) return window.DETALLE.abrir(window.DETALLE.doc.partida(Number(ip.dataset.irPol)));
      const im = e.target.closest('[data-ir-mov]'); if (im) return window.DETALLE.abrir(window.DETALLE.doc.banco(Number(im.dataset.irMov)));
      const p = e.target.closest('[data-pestana]'); if (p) { if (editando) return aviso('Guarda o cancela la modificación.'); f.tab = p.dataset.pestana; if (f.tab === 'conta' && enRev()) return elegir(visibles()[0]?.id ?? null); if (f.tab === 'boletas' && !sel && !enRev() && rev.length) return elegirRev(0); return pintar(); }
      const ca = e.target.closest('[data-carga]'); if (ca) { if (editando) return aviso('Guarda o cancela la modificación.'); return ocupado ? null : abreCarga(Number(ca.dataset.carga)); }
      const nc = e.target.closest('[data-nc]'); if (nc) { if (editando) return aviso('Guarda o cancela la modificación.'); f.nc = Number(nc.dataset.nc) || null; return repintar(); }
      const og = e.target.closest('[data-orig]'); if (og) { const o = codigos.todos.get(Number(og.dataset.orig)); if (o.boleta_id) return abrirIngresada({ id: o.boleta_id, fecha: o.fecha }); const i = rev.findIndex((x) => x.carga_id === o.carga_id); return i >= 0 ? elegirRev(i) : null; }
      const mr = e.target.closest('[data-mrep]'); if (mr) { const ds = codigos.maestros?.get(kDe(r0())), o = { sim: simD, cta: (d) => cb(d.cuenta_bancaria_id)?.numero || '', nomB }, x = (t) => K.reporteCarga(ctx, t, ds, o); return mr.dataset.mrep === 'graf' ? K.verGraficas(ctx, ds, o, `Carga ${ds[0].codigo}`, x) : x(mr.dataset.mrep); }
      const mcp = e.target.closest('[data-mac="COPIAS"]'); if (mcp) { const ds = codigos.maestros?.get(kDe(r0())); return K.proceso(sb, 'ELIMINAR', ds[0].codigo, ds.filter((d) => d.copia), simD, refrescar, { t: 'Eliminar las copias de la carga', s: 'Las boletas originales se quedan como están.', n: 'Son el mismo documento que otra boleta. Salen del proceso y quedan en la bitácora, desde donde se pueden restaurar.' }); }
      const co = e.target.closest('[data-copia]'); if (co) return abrirIngresada({ id: Number(co.dataset.copia), fecha: co.dataset.fecha });
      const mc = e.target.closest('[data-mac]'); if (mc) return K.accion(sb, mc.dataset.mac, kDe(r0()), simD, refrescar);
      const ma = e.target.closest('[data-maestro]'); if (ma && !ma.closest('.bbp-repc')) return verCarga(Number(ma.dataset.maestro));
      const ep = e.target.closest('[data-ecp]'); if (ep) { const r = r0(); return estadoProv(sb, r, r.lineas[Number(ep.dataset.ecp)], (c) => enCuenta(c, r)); }
      const bp = e.target.closest('[data-bpal]'); if (bp) { f.pal = bp.dataset.bpal; return pintar(); }
      const bc = e.target.closest('[data-bac]'); if (bc) return V.accionBanco(sb, det, bc, async () => { marcas.t = 0; rep = null; await cargar(sel); }, errorDe);
      const cn = e.target.closest('[data-con]'); if (cn) { f.con = cn.dataset.con; return pintar(); }
      const rd = e.target.closest('[data-rdoc]'); if (rd) { const v = revs.find((x) => x.id === Number(rd.dataset.rdoc)); return V.documento(v, v.nota); }
      const rp = e.target.closest('[data-repe]'); if (rp) { if (editando) return aviso('Guarda o cancela la modificación.'); const x = repes[Number(rp.dataset.repe)]; if (x.boleta) return abrirIngresada(x.boleta); const i = rev.findIndex((r) => r.carga_id === x.carga.id); return i >= 0 ? elegirRev(i) : null; }
      if (ocupado) return;
      const a = e.target.closest('[data-a]'); if (a && !a.disabled) { const i = Number(a.closest('[data-l]')?.dataset.l), j = Number(a.closest('[data-f]')?.dataset.f); return /^comp-/.test(a.dataset.a) ? A[a.dataset.a](a) : A[a.dataset.a]?.(r0()?.lineas?.[i], i, j, a); }
      const ri = e.target.closest('[data-rs], [data-rq]') ? null : e.target.closest('[data-ri]'); if (ri) { if (editando) return aviso('Guarda o cancela la modificación.'); return elegirRev(Number(ri.dataset.ri)); }
      const rq = e.target.closest('[data-rq]'); if (rq) { const r = rev[Number(rq.dataset.rq)], ver = enRev(); return quitarDocs([r], async () => { await leerCodigos(); rev = rev.filter((x) => x !== r); rep = null; pend = null; if (!ver) return pintar(); act = Math.min(act, rev.length - 1); return enRev() ? repintar() : elegir(visibles()[0]?.id ?? null); }); }
      const b = e.target.closest('[data-b]'); if (b) { if (editando) return aviso('Guarda o cancela la modificación.'); return elegir(Number(b.dataset.b)); }
    });
    V.vigilar(ctx.pDet, () => ctx.pDet);
    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-b], tr[data-ri], tr[data-nc]')) e.target.click(); });
    cont.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.closest('.bk-filtros')) {
        if (t.name === 'loc' && rev.some((r) => !r.carga_id && !r.ya) && !window.confirm('Hay boletas que todavía no se guardan. ¿Cambiar de empresa y descartarlas?')) return filtros();
        const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return empresa();
        f[t.name] = ['anio', 'mes'].includes(t.name) ? Number(t.value) : t.value; if (t.name === 'anio') return cargar(); return pintar();
      }
      if (t.matches('[data-archivos]')) { const xs = [...t.files]; t.value = ''; if (xs.length) leer(xs); return; }
      if (t.closest('.bbp-repc')) return;
      if (t.dataset.rs != null) { rev[Number(t.dataset.rs)].sel = t.checked; return pintar(); }
      const r = r0(); if (r && !editando && comp.activa(r) && (t.dataset.q || t.dataset.qf || t.dataset.qa)) return comp.cambio(t);
      if (!r || !(enRev() || editando)) return;
      if (t.dataset.m) {
        const k = t.dataset.m; if (/^d:/.test(k)) { r.datos = { ...r.datos, [k.slice(2)]: t.value.trim() }; if (k === 'd:clase') { const c = r.datos.clase; r.tipo_convenio = CLASES.find((x) => x[0] === c)?.[1]; r.lineas.forEach((l) => Object.assign(l, { tipo: /IMPUESTO|COMISION/.test(c) ? c : 'PAGO', prov: null, provTxt: '', via: '', cuenta_id: null, ctaTxt: '', viaCta: '', verCta: false, facturas: [] })); await reconocer(r); } return repintar(true); } r[k] = k === 'monto_total' ? q2(t.value) : k === 'tipo_cambio' ? Number(t.value) || null : k === 'cuenta_bancaria_id' ? Number(t.value) || null : t.value.trim();
        if (k === 'monto_total' && V.esIgss(r)) V.igss.ajustar(r);
        if (k === 'tipo_cambio') { r.tcFijo = !!r.tipo_cambio; r.tcDe = r.tcFijo ? 'Escrito a mano' : ''; if (!r.tcFijo) await ponerCambio(r); topes(r); }
        if (k === 'cuenta_bancaria_id') { r.avisos = []; r.otra = null; } if (k === 'cuenta_bancaria_id' || k === 'fecha') { if (!/documento/.test(r.tcDe || '')) await ponerCambio(r); topes(r); }
        if (k === 'cuenta_bancaria_id') for (const l of r.lineas) if (l.tipo && l.tipo !== 'PAGO' && !l.cuenta_id && r.cuenta_bancaria_id) { const { data } = await sb.rpc('banco_boleta_sugerir', { p_loc: ctx.sel.loc, p_cuenta_bancaria: r.cuenta_bancaria_id, p_prov: null, p_monto: l.monto, p_tipo: l.tipo }); if (data && cuentaTxt(data.cuenta_id)) Object.assign(l, { cuenta_id: data.cuenta_id, ctaTxt: cuentaTxt(data.cuenta_id), viaCta: data.via }); }
        if (k !== 'observaciones' && k !== 'tipo_cambio') await revisar(r); return repintar(true);
      }
      const l = r.lineas[Number(t.closest('[data-l]')?.dataset.l)]; if (!l) return;
      if (/^(tipo|emp|pla)$/.test(t.dataset.k || '')) { if (await EMP.cambio(l, t.dataset.k, t.value.trim(), r)) { pend = null; await revisar(r); return repintar(true); } }
      if (t.dataset.pend) { const c = pend.xs.find((x) => x.id === Number(t.dataset.pend)); if (t.checked) { const max = enCuenta(c, r), fx = cruzada(c, r); l.facturas = l.facturas.filter((x) => x.numero || x.compra_id); l.facturas.push({ numero: c.documento, compra_id: c.id, c, max, fx, abono: Math.max(0, Math.min(max ?? 0, q2(l.monto - l.facturas.filter((x) => x.compra_id).reduce((s, x) => s + x.abono, 0)))) }); const sin = l.facturas.find((x) => !x.compra_id); if (sin) { sin.abono = Math.max(0, q2(l.monto - l.facturas.filter((x) => x.compra_id).reduce((s, x) => s + x.abono, 0))); if (!sin.abono) l.facturas = l.facturas.filter((x) => x !== sin); } } else l.facturas = l.facturas.filter((x) => x.compra_id !== c.id); return repintar(true); }
      const k = t.dataset.k, fa = l.facturas[Number(t.closest('[data-f]')?.dataset.f)];
      if (k === 'prov') { const v = t.value.trim(), p = provs.find((x) => etqP(x) === v) || provs.find((x) => String(x.codigo) === v) || (v && provs.find((x) => norm(x.nombre_comercial) === norm(v))); l.prov = p?.id || null; l.provTxt = p ? etqP(p) : v; l.via = ''; if (pend) pend = null; await revisar(r); }
      else if (k === 'cta') { const v = t.value.trim(), c = v && (contables.find((x) => `${x.nombre} — ${x.codigo}` === v) || contables.find((x) => x.codigo === v)); l.cuenta_id = c?.id || null; l.ctaTxt = c ? cuentaTxt(c.id) : v; l.viaCta = ''; l.verCta = !!v; if (v && !c) aviso(`«${v}» no es una cuenta de movimiento de la empresa.`); }
      else if (k === 'numero' && fa) { fa.numero = t.value.trim(); const cs = fa.numero ? await buscarFacturas([fa.numero]) : [], c = cs.find((x) => provDeCompra(x)?.id === l.prov) || cs[0] || null; fa.c = c; fa.compra_id = c?.id || null; if (c) { tope(fa, r); fa.abono = Math.max(0, Math.min(fa.max ?? 0, q2(l.monto - l.facturas.filter((x) => x !== fa).reduce((s, x) => s + (Number(x.abono) || 0), 0)))); if (!l.prov) { const p = provDeCompra(c); if (p) { l.prov = p.id; l.provTxt = etqP(p); l.via = 'Por sus facturas'; } } } else { fa.max = undefined; fa.fx = false; } await revisar(r); }
      else if (k === 'abono' && fa) { fa.abono = Math.max(0, q2(t.value)); if (fa.max != null && fa.abono > (fa.fx ? q2(fa.max * 1.02) : fa.max)) { fa.abono = fa.max; aviso(`El saldo de la factura es ${m2(fa.max)}.`); } }
      else if (k === 'monto') { l.monto = Math.max(0, q2(t.value)); if (V.esIgss(r)) V.igss.ajustar(r, l); if (r.datos?.formato === 'LOTE') r.monto_total = suma(r); await revisar(r); } else if (k) l[k] = t.value.trim(); else return;
      return repintar(true);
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
