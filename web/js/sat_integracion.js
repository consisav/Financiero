// Integraciones SAT (Guatemala, script 154).
//   Catálogos: Datos del emisor (regímenes IVA/ISR, agente retenedor, certificador sin claves), Establecimientos,
//     Tipos de DTE y Frases y escenarios FEL.
//   Registros: DTE emitidos (bandeja de certificación), DTE recibidos (Carga Facturas SAT) y Constancias de retención.
//   Procesos: Conciliación fiscal, Liquidación de impuestos (IVA mensual tipo SAT-2237, ISR, ISO) con cierre del
//     período fiscal, y Calendario fiscal con las obligaciones y su presentación.
//   Reportes: Libro de ventas, Libro de compras, Resumen de IVA y DTE por estado (PDF, Excel y gráficas).
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const M3 = MES.map((m) => m.slice(0, 3));
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const q = (n) => `Q ${fmt.monto(n)}`;
  const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b></div>`;
  const G = () => window.GRAFICAS;
  const diaLocal = (v) => (!v ? '' : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }));
  const ini = (x) => `${x}T00:00:00-06:00`, fin = (x) => `${x}T23:59:59.999-06:00`;
  const finMes = (a, m) => new Date(a, m, 0).toLocaleDateString('en-CA');
  const iniMes = (a, m) => `${a}-${String(m).padStart(2, '0')}-01`;
  const nitN = (s) => String(s || '').toUpperCase().replace(/[^0-9K]/g, '');
  const empresaDe = (ctx) => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
  const faltaScript = (ctx, e) => { ctx.pDet.innerHTML = `<p class="vacio">${/sat_|periodo_fiscal/.test(e?.message || '') ? 'Falta instalar el script 154 (Integraciones SAT) en Supabase.' : esc(window.UI.traducirError(e))}</p>`; };
  const ESTADO_CLS = { CERTIFICADO: 'aprobada', PENDIENTE: 'pendiente', ANULADO: 'anulada', REGISTRADA: 'aprobada', 'SIN REGISTRAR': 'pendiente', ANULADA: 'anulada', PRESENTADA: 'aprobada', VENCIDA: 'anulada', 'PRÓXIMA': 'editando' };
  const marca = (e) => `<span class="pc-marca ${ESTADO_CLS[e] || ''}">${esc(e)}</span>`;
  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await hacer().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
    return out;
  }
  const botonesExp = '<button type="button" class="boton secundario-sm" data-exp="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-exp="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>';
  function tabla(c, graficas = true) {
    const n = c.columnas.length;
    const celda = (v, x) => (v === '' || v == null ? '<td></td>' : typeof v === 'number' ? `<td class="num${v < 0 ? ' pc-rojo' : ''}">${x.tipo === 'monto' ? fmt.monto(v) : x.tipo === 'porcentaje' ? `${(v * 100).toFixed(1)} %` : v.toLocaleString('es-GT')}</td>` : String(v).startsWith('¤') ? `<td>${marca(String(v).slice(1))}</td>` : `<td>${esc(String(v))}</td>`);
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    return `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${c.columnas.map((x) => `<th class="${x.tipo === 'texto' ? '' : 'num'}">${esc(x.titulo)}</th>`).join('')}</tr></thead>
      <tbody>${c.filas.length ? c.filas.slice(0, 2000).map((r) => (r.tipo === 'grupo' && r.combinar ? `<tr class="pr-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>` : `<tr class="${r.tipo === 'subtotal' ? 'pr-s' : r.tipo === 'total' ? 'pr-t' : ''}${r.resaltar === true ? ' pr-alerta' : ''}" ${r.attr || ''}${window.DETALLE.attr(r.det)}>${c.columnas.map((x, i) => celda(r.valores[i], x)).join('')}</tr>`)).join('') : `<tr><td colspan="${n}" class="tk-vacio">${esc(c.vacio || 'Sin información con esos parámetros.')}</td></tr>`}
      ${c.filas.length > 2000 ? `<tr><td colspan="${n}" class="tk-vacio">Vista previa de 2000 de ${c.filas.length} renglones: el PDF y el Excel llevan todo.</td></tr>` : ''}</tbody></table>${gs.length && c.filas.length ? `<section class="pr-graficas"><h3><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</h3>${gs.join('')}</section>` : ''}</div>`;
  }
  function exportar(c, formato, graficas = true) {
    if (!c || !c.filas.length) return window.FIN.aviso('No hay información con esos parámetros');
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    const s = { ...c, filas: c.filas.map((r) => ({ ...r, resaltar: r.resaltar === true ? 1 : undefined, valores: r.valores.map((v) => (typeof v === 'string' && v.startsWith('¤') ? v.slice(1) : v)) })) };
    if (formato === 'PDF') return window.CUENTAS_XLSX.pdf({ ...s, graficas: gs.join('') });
    Promise.all(gs.map((g) => G().png(g))).then((imagenes) => window.REPORTE_XLSX.generar({ ...s, imagenes })).catch((e) => window.FIN.aviso(e.message || 'No se pudo generar el Excel'));
  }

  // ---------- Detalle de los valores (window.DETALLE): los documentos que forman cada total ----------
  const DT = () => window.DETALLE, CT = () => window.CONTA;
  const docV = (d) => (d.clase === 'NOTA' ? DT().doc.notaVenta(d.id) : DT().doc.venta(d.id));
  const nDoc = (d) => [d.serie, d.documento || d.numero].filter(Boolean).join('-');
  const M_VENTAS = [['Gravado', (d) => d.gravado], ['Exento', (d) => d.exento], ['IVA débito', (d) => d.iva], ['Total', (d) => d.total]];
  const M_COMPRAS = [['Bienes y servicios', (c) => c.bienes + c.servicios], ['Exento e IDP', (c) => c.exento + c.idp], ['IVA crédito', (c) => c.iva], ['Total', (c) => c.total]];
  const listaDocs = (titulo, ds, quien, medidas, det, sub = '') => CT().detTabla(titulo, ['Fecha', 'Tipo', 'Documento', 'NIT', quien, ...medidas.map(([t]) => `$${t}`)], ds.map((d) => ({ valores: [d.fecha ? fmt.fechaDia(d.fecha) : '', d.tipo, nDoc(d), d.nit, d.anulada ? 'ANULADA' : d.nombre, ...medidas.map(([, g]) => r2(g(d)))], det: det(d) })), { sub });
  const dVentas = (titulo, ds, sub, medidas = M_VENTAS) => listaDocs(titulo, ds, 'Cliente', medidas, docV, sub);
  const dCompras = (titulo, cs, sub, medidas = M_COMPRAS) => listaDocs(titulo, cs, 'Proveedor', medidas, (c) => DT().doc.compra(c.id), sub);
  const dRecibidas = (titulo, rs, sub = '') => CT().detTabla(titulo, ['Fecha', 'Tipo', 'Origen', 'Constancia', 'Documento', 'Cliente', '$Monto'], rs.map((r) => ({ valores: [r.fecha ? fmt.fechaDia(r.fecha) : '', r.tipo, r.clase, r.constancia, r.documento, r.nombre, r2(r.monto)], det: r.reciboId ? DT().doc.recibo(r.reciboId) : null })), { sub });
  // DTE del archivo de la SAT: los que ya se registraron en compras llevan a su compra.
  const dSat = (titulo, ls, sub = '') => CT().detTabla(titulo, ['Fecha', 'Tipo', 'Documento', 'NIT', 'Emisor', '$IVA', '$Total'], ls.map((l) => ({ valores: [fmt.fechaDia(diaLocal(l.fecha_emision)), l.tipo_dte || '', [l.serie, l.numero].filter(Boolean).join('-'), l.nit_emisor || '', l.nombre_emisor || '', r2(l.iva), r2(l.gran_total)], det: l.compra_id ? DT().doc.compra(l.compra_id) : null })), { sub });
  // Rubro de la liquidación (detallesFiscales) en la ventana común; si el período se cerró y hoy suma distinto, lo dice.
  const aDet = (titulo, sub, det, v) => () => { const d = det(), t = d.filas.find((r) => r.tipo === 'total'), dif = r2(Math.abs(num(v)) - Math.abs(d.total)); return { titulo, sub, columnas: d.columnas, filas: d.filas.filter((r) => r.tipo !== 'total').map((r) => ({ valores: r.valores, tipo: r.tipo })), total: t?.valores, nota: [d.nota, Math.abs(dif) >= 0.02 ? `Diferencia por cambios posteriores al cierre: ${q(dif)}` : ''].filter(Boolean).join(' · ') }; };

  // ---------- Datos fiscales del período ----------
  async function emisorDe(sb, loc) { const { data } = await sb.from('sat_emisores').select('*').eq('localidad_id', loc).maybeSingle(); return data; }
  // También lo usan las integraciones contables (IVA débito y crédito del mes).
  window.SAT_DATOS = (...a) => datosFiscales(...a);
  async function datosFiscales(ctx, desde, hasta, op = {}) {
    const { sb } = ctx, loc = ctx.sel.loc;
    const em = await emisorDe(sb, loc);
    const tasa = (num(em?.porcentaje_iva) || 12) / 100;
    const k = (d) => (ctx.moneda(d.moneda_id)?.iso && ctx.moneda(d.moneda_id).iso !== 'GTQ' ? Number(d.tipo_cambio) || 1 : 1);
    const ivaDe = (total, ivaReg, exento, tipo) => (exento || ['FPEQ', 'FCAP', 'RECI', 'RDON'].includes(tipo) ? 0 : num(ivaReg) > 0 ? num(ivaReg) : total - total / (1 + tasa));
    const [fs, ns, cs, rs] = await Promise.all([
      op.ventas === false ? [] : leerTodo(() => sb.from('facturas_venta').select('id, numero, no_interno, tipo_dte, serie, numero_dte, autorizacion, fecha_emision, fecha_certificacion, estado, nit, nombre, total, iva, exento_iva, moneda_id, tipo_cambio, monto_retencion_iva, monto_retencion_isr').eq('localidad_id', loc).gte('fecha_emision', ini(desde)).lte('fecha_emision', fin(hasta)).order('fecha_emision').order('id')),
      op.ventas === false ? [] : leerTodo(() => sb.from('notas_venta').select('id, numero, tipo, tipo_dte, serie, numero_dte, autorizacion, fecha_emision, estado, nit, nombre, valor, exento_iva, moneda_id, tipo_cambio, factura_id').eq('localidad_id', loc).gte('fecha_emision', ini(desde)).lte('fecha_emision', fin(hasta)).order('fecha_emision').order('id')),
      op.compras === false ? [] : leerTodo(() => { const a = Number(desde.slice(0, 4)), b = Number(hasta.slice(0, 4)); return sb.from('compras').select('id, numero, tipo_dte, serie, documento, fecha_documento, nit, proveedor_nombre, valor_total, iva, base, exento, idp, no_deducible, estado, anio_presentacion, mes_presentacion, moneda_id, tipo_cambio, clasificacion, retencion, retencion_valor, retencion_iva, retencion_formulario, retencion_fecha').eq('localidad_id', loc).eq('estado', 'ACTIVA').gte('anio_presentacion', a - 1).lte('anio_presentacion', b + 1).order('fecha_documento').order('id'); }),
      op.retenciones === false ? [] : leerTodo(() => sb.from('recibos_venta').select('id, clase, serie, recibo_fisico, numero, fecha, nombre, valor, valor_retencion, tipo_retencion, pct_retencion, estado, documento').eq('localidad_id', loc).neq('estado', 'ANULADO').gte('fecha', desde).lte('fecha', hasta).order('fecha').order('id'))
    ]);
    const enPer = (d) => d >= desde && d <= hasta;
    const ventas = fs.map((f) => { const kk = k(f), anul = f.estado === 'ANULADA', total = anul ? 0 : num(f.total) * kk, iva = anul ? 0 : ivaDe(total, num(f.iva) * kk, f.exento_iva, f.tipo_dte);
      return { tipo: f.tipo_dte || 'FACT', serie: f.serie || '', numero: f.numero_dte || f.no_interno || String(f.numero), aut: f.autorizacion || '', fecha: diaLocal(f.fecha_emision), nit: f.nit || 'CF', nombre: f.nombre || '', total, iva, exento: f.exento_iva ? total : 0, gravado: f.exento_iva ? 0 : total - iva, anulada: anul, estadoDte: anul ? 'ANULADO' : f.autorizacion ? 'CERTIFICADO' : 'PENDIENTE', id: f.id, clase: 'FACTURA', certif: f.fecha_certificacion, retIva: num(f.monto_retencion_iva) * kk, retIsr: num(f.monto_retencion_isr) * kk }; });
    const notas = ns.map((n) => { const kk = k(n), anul = n.estado === 'ANULADA', sg = n.tipo === 'DÉBITO' ? 1 : -1, total = anul ? 0 : sg * num(n.valor) * kk, iva = anul ? 0 : (n.exento_iva ? 0 : total - total / (1 + tasa));
      return { tipo: n.tipo_dte || (n.tipo === 'DÉBITO' ? 'NDEB' : n.tipo === 'ABONO' ? 'NABN' : 'NCRE'), serie: n.serie || '', numero: n.numero_dte || `N-${n.numero}`, aut: n.autorizacion || '', fecha: diaLocal(n.fecha_emision), nit: n.nit || 'CF', nombre: n.nombre || '', total, iva, exento: n.exento_iva ? total : 0, gravado: n.exento_iva ? 0 : total - iva, anulada: anul, estadoDte: anul ? 'ANULADO' : n.autorizacion ? 'CERTIFICADO' : 'PENDIENTE', id: n.id, clase: 'NOTA' }; });
    const compras = cs.map((c) => { const kk = k(c), per = c.anio_presentacion && c.mes_presentacion ? iniMes(c.anio_presentacion, c.mes_presentacion) : c.fecha_documento; const total = num(c.valor_total) * kk, iva = num(c.iva) * kk, exento = num(c.exento) * kk, idp = num(c.idp) * kk;
      const cl = String(c.clasificacion || ''); const base = Math.max(0, total - iva - exento - idp);
      return { id: c.id, numero: c.numero, tipo: c.tipo_dte || 'FACTURA', serie: c.serie || '', documento: c.documento || '', fecha: c.fecha_documento, periodo: per, nit: c.nit || '', nombre: c.proveedor_nombre || '', total, iva, exento, idp, bienes: /SERVIC/.test(cl) ? 0 : base, servicios: /SERVIC/.test(cl) ? base : 0, clasificacion: cl, retencion: c.retencion, retIsr: num(c.retencion_valor) * kk, retIva: num(c.retencion_iva) * kk, formulario: c.retencion_formulario || '', fechaRet: c.retencion_fecha }; })
      .filter((c) => { const p = c.periodo.slice(0, 7); return p >= desde.slice(0, 7) && p <= hasta.slice(0, 7); });
    const retenciones = rs.map((r) => { const esRet = r.clase === 'RETENCIÓN'; const monto = esRet ? num(r.valor) : num(r.valor_retencion); return { reciboId: r.id, fecha: r.fecha, tipo: r.tipo_retencion || 'IVA', documento: `${r.serie || ''}-${r.recibo_fisico || r.numero || ''}`, nombre: r.nombre || '', monto, pct: num(r.pct_retencion), clase: esRet ? 'Constancia' : 'En recibo', constancia: r.documento || '' }; }).filter((r) => r.monto > 0 && enPer(r.fecha));
    // Retenciones cargadas desde un archivo (script 512) en Retenciones del período, sin repetir constancias ya registradas.
    let retCompras = [], falta512 = false;
    if (op.retenciones !== false) {
      const r = await leerTodo(() => sb.from('sat_retenciones_cargadas').select('*').eq('localidad_id', loc).gte('periodo', `${desde.slice(0, 7)}-01`).lte('periodo', hasta).order('fecha').order('id')).catch(() => { falta512 = true; return []; });
      // Compras con su constancia cargada y aplicada (script 609): vale la constancia, no lo registrado en la factura.
      const conCons = await leerTodo(() => sb.from('sat_retencion_documentos').select('id, compra_id, sat_retenciones_cargadas(tipo)').eq('localidad_id', loc).not('compra_id', 'is', null).order('id')).catch(() => []);
      if (conCons.length) { const porId = new Map(compras.map((c) => [c.id, c])); conCons.forEach((d) => { const c = porId.get(d.compra_id), t = d.sat_retenciones_cargadas?.tipo; if (c && t) c[t === 'ISR' ? 'retIsr' : 'retIva'] = 0; }); }
      const k = (x) => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      const yaV = new Set(retenciones.map((x) => k(x.constancia)).filter(Boolean)), yaC = new Set(compras.filter((c) => c.retIsr || c.retIva).map((c) => k(c.formulario)).filter(Boolean));
      r.forEach((x) => {
        const c = { id: x.id, lote: x.lote, cargada: true, fecha: x.fecha, tipo: x.tipo, constancia: x.constancia || '', nit: x.nit || '', nombre: x.nombre || '', serie: x.serie || '', numero: x.numero || '', base: num(x.base), monto: num(x.monto), pct: num(x.porcentaje), archivo: x.archivo || '', detalle: Array.isArray(x.detalle) ? x.detalle : [], ruta: x.archivo_ruta || '', periodo: x.periodo || '' };
        if (x.sentido === 'VENTAS') { if (!yaV.has(k(c.constancia)) || !c.constancia) retenciones.push({ ...c, documento: docsTxt(c.detalle) || [c.serie, c.numero].filter(Boolean).join('-'), clase: 'Archivo' }); }
        else if (!yaC.has(k(c.constancia)) || !c.constancia) retCompras.push(c);
      });
    }
    return { em, tasa, ventas, notas, compras, retenciones, retCompras, falta512 };
  }

  // Remanente de crédito fiscal que viene de los meses anteriores: el del último período cerrado y, si después hay meses
  // sin cerrar, se calcula mes a mes con su liquidación. Sin períodos cerrados, desde 12 meses atrás.
  async function remanenteDe(ctx, periodos, anio, mes) {
    const idx = (a, m) => a * 12 + m - 1, cur = idx(anio, mes);
    const ult = (periodos || []).filter((p) => p.estado === 'CERRADO' && idx(p.anio, p.mes) < cur).sort((a, b) => idx(a.anio, a.mes) - idx(b.anio, b.mes)).pop();
    let rem = ult ? num(ult.remanente_siguiente) : 0;
    const desde = Math.max(ult ? idx(ult.anio, ult.mes) + 1 : cur - 12, cur - 36);
    const nom = (i) => `${MES[i % 12]} ${Math.floor(i / 12)}`;
    // pasos: cómo se formó, mes a mes (lo muestra el detalle de la liquidación)
    const pasos = ult ? [{ mes: `${nom(idx(ult.anio, ult.mes))} (cerrado)`, anterior: num(ult.remanente_anterior), debito: num(ult.debito_fiscal), credito: num(ult.credito_fiscal), ret: num(ult.retenciones_iva), pagar: num(ult.iva_a_pagar), rem }] : [];
    if (desde >= cur) return { rem, pasos, origen: ult ? `Remanente de ${nom(idx(ult.anio, ult.mes))} (período cerrado)` : 'Sin remanente de meses anteriores' };
    const ym = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
    const Dm = await datosFiscales(ctx, iniMes(Math.floor(desde / 12), (desde % 12) + 1), finMes(Math.floor((cur - 1) / 12), ((cur - 1) % 12) + 1));
    for (let i = desde; i < cur; i++) {
      const k = ym(i);
      const dm = { em: Dm.em, ventas: Dm.ventas.filter((x) => String(x.fecha).slice(0, 7) === k), notas: Dm.notas.filter((x) => String(x.fecha).slice(0, 7) === k),
        compras: Dm.compras.filter((x) => String(x.periodo).slice(0, 7) === k), retenciones: Dm.retenciones.filter((x) => String(x.periodo || x.fecha).slice(0, 7) === k) };
      const x = liquidar(dm, rem, Math.floor(i / 12), (i % 12) + 1);
      rem = num(x.remanente_siguiente);
      pasos.push({ mes: nom(i), anterior: x.remanente_anterior, debito: x.debito_fiscal, credito: x.credito_fiscal, ret: x.retenciones_iva, pagar: x.iva_a_pagar, rem });
    }
    const n = cur - desde;
    return { rem, pasos, origen: ult ? `Remanente de ${nom(idx(ult.anio, ult.mes))} (cerrado) y ${n} mes${n > 1 ? 'es' : ''} sin cerrar calculado${n > 1 ? 's' : ''} (${nom(desde)} a ${nom(cur - 1)})`
      : `Calculado de ${nom(desde)} a ${nom(cur - 1)} (sin períodos cerrados antes)` };
  }
  // ---------- Liquidación (IVA, ISR, ISO) ----------
  function liquidar(D, remanenteAnterior, anio, mes) {
    const docs = [...D.ventas, ...D.notas];
    const ventasGravadas = sum(docs.map((d) => d.gravado)), ventasExentas = sum(docs.map((d) => d.exento)), debito = sum(docs.map((d) => d.iva));
    const comprasGravadas = sum(D.compras.map((c) => c.bienes + c.servicios)), credito = sum(D.compras.map((c) => c.iva));
    const retIva = sum(D.retenciones.filter((r) => r.tipo === 'IVA').map((r) => r.monto));
    const retIsr = sum(D.retenciones.filter((r) => r.tipo === 'ISR').map((r) => r.monto));
    const resultado = debito - credito - retIva - remanenteAnterior;
    const pequeno = D.em?.regimen_iva === 'PEQUEÑO CONTRIBUYENTE';
    const ivaPagar = pequeno ? sum(docs.map((d) => d.total)) * 0.05 : Math.max(0, resultado);
    const remSig = pequeno ? 0 : Math.max(0, -resultado);
    // ISR régimen opcional simplificado: 5 % sobre los primeros Q 30,000 del mes y 7 % sobre el excedente (menos lo retenido).
    const isrSimpl = Math.min(ventasGravadas, 30000) * 0.05 + Math.max(0, ventasGravadas - 30000) * 0.07;
    const isr = D.em?.regimen_isr === 'SIMPLIFICADO' ? Math.max(0, isrSimpl - retIsr) : 0;
    return { anio, mes, ventas_gravadas: r2(ventasGravadas), ventas_exentas: r2(ventasExentas), debito_fiscal: r2(debito), compras_gravadas: r2(comprasGravadas), credito_fiscal: r2(credito), retenciones_iva: r2(retIva), retenciones_isr: r2(retIsr), remanente_anterior: r2(remanenteAnterior), iva_a_pagar: r2(ivaPagar), remanente_siguiente: r2(remSig), isr_estimado: r2(isr), iso_estimado: 0, pequeno, documentos_venta: docs.length, documentos_compra: D.compras.length };
  }

  // ===================== Datos del emisor =====================
  window.PANTALLAS['sat-emisor'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Datos del emisor', icono: 'ti-id-badge-2', clase: 'bk-movimientos bm-solo cx-rep sat-emisor', grupo: 'Integraciones SAT · Catálogos' });
    const { sb } = ctx;
    let em = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-id-badge-2'); return; }
      ctx.filtros('', '');
      const r = await sb.from('sat_emisores').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle();
      if (r.error) return faltaScript(ctx, r.error);
      em = r.data; pintar();
    }
    function pintar() {
      const l = ctx.localidad(ctx.sel.loc) || {};
      const v = em || { nit: l.nit || '', nombre_emisor: l.razon_social || l.nombre_comercial || '', nombre_comercial: l.nombre_comercial || '', regimen_iva: 'GENERAL', regimen_isr: 'UTILIDADES', agente_retencion_iva: false, agente_retencion_isr: true, contribuyente_especial: false, certificador: 'COFIDI', porcentaje_iva: 12 };
      const dis = ctx.admin ? '' : 'disabled';
      const sel = (n, ops) => `<select name="${n}" ${dis}>${ops.map((o) => `<option ${v[n] === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
      const chk = (n, t) => `<label class="pc-check"><input type="checkbox" name="${n}" ${v[n] ? 'checked' : ''} ${dis}> ${t}</label>`;
      ctx.pDet.innerHTML = `<form class="bm-form cx-form cl-clasico sat-form" novalidate>
        <div class="cl-banda">Emisor ante la SAT · ${esc(empresaDe(ctx))}${em ? '' : ' · <b>sin registrar</b> (se propone con los datos de la empresa)'}</div>
        <div class="sat-g">
          <label class="campo"><span>NIT *</span><input name="nit" value="${esc(v.nit || '')}" maxlength="20" ${dis}></label>
          <label class="campo"><span>CUI (DPI) · persona individual</span><input name="cui" value="${esc(v.cui || '')}" maxlength="15" inputmode="numeric" title="Si las facturas llegan a nombre del DPI del propietario, con él también se reconocen como de esta empresa" ${dis}></label>
          <label class="campo sat-ancho"><span>Nombre del emisor (como en el RTU) *</span><input name="nombre_emisor" value="${esc(v.nombre_emisor || '')}" ${dis}></label>
          <label class="campo sat-ancho"><span>Nombre comercial</span><input name="nombre_comercial" value="${esc(v.nombre_comercial || '')}" ${dis}></label>
          <label class="campo"><span>Régimen de IVA</span>${sel('regimen_iva', ['GENERAL', 'PEQUEÑO CONTRIBUYENTE', 'EXENTO'])}</label>
          <label class="campo"><span>Régimen de ISR</span>${sel('regimen_isr', ['UTILIDADES', 'SIMPLIFICADO'])}</label>
          <label class="campo"><span>% IVA</span><input type="number" name="porcentaje_iva" step="0.01" value="${v.porcentaje_iva}" ${dis}></label>
          ${chk('agente_retencion_iva', 'Agente de retención del IVA')}${chk('agente_retencion_isr', 'Agente de retención del ISR')}${chk('contribuyente_especial', 'Contribuyente especial')}
          <label class="campo"><span>Certificador FEL</span><input name="certificador" value="${esc(v.certificador || 'COFIDI')}" ${dis}></label>
          <label class="campo"><span>NIT del certificador</span><input name="nit_certificador" value="${esc(v.nit_certificador || '')}" ${dis}></label>
          <label class="campo"><span>Usuario del certificador</span><input name="usuario_certificador" value="${esc(v.usuario_certificador || '')}" ${dis}></label>
          <label class="campo sat-ancho"><span>Correo de notificaciones</span><input name="correo_notificaciones" value="${esc(v.correo_notificaciones || '')}" ${dis}></label>
          <label class="campo sat-ancho"><span>Correo que va en la factura (XML)</span><input name="correo_emisor" type="email" value="${esc(String(v.correo_emisor || '').split(/[;,\s]+/).find((x) => x.includes('@')) || '')}" title="Un solo correo, el mismo que el certificador tiene registrado para la empresa" ${dis}></label>
        </div>
        <p class="pr-guia"><i class="ti ti-shield-lock" aria-hidden="true"></i> La clave y el token del certificador no se guardan en la aplicación: viven en los secretos del servidor. Aquí solo el usuario de referencia. El correo que va en la factura debe ser el mismo que el certificador tiene registrado; si no coincide, la rechaza.</p>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> El régimen define el cálculo: IVA general 12 % (débito − crédito); pequeño contribuyente 5 % sobre ingresos; ISR simplificado 5 % hasta Q 30,000 mensuales y 7 % sobre el excedente; ISR sobre utilidades 25 % con pagos trimestrales.</p>
        <p class="modal-error tk-error" role="alert"></p>
        ${ctx.admin ? '<div class="pr-nueva-acc"><button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button></div>' : ''}</form>`;
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') cargar(); });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.sat-form')) return; e.preventDefault();
      const el = e.target.elements;
      const v = { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, nit: nitN(el.nit.value), nombre_emisor: el.nombre_emisor.value.trim().toUpperCase(), nombre_comercial: el.nombre_comercial.value.trim().toUpperCase() || null, regimen_iva: el.regimen_iva.value, regimen_isr: el.regimen_isr.value, porcentaje_iva: num(el.porcentaje_iva.value) || 12,
        agente_retencion_iva: el.agente_retencion_iva.checked, agente_retencion_isr: el.agente_retencion_isr.checked, contribuyente_especial: el.contribuyente_especial.checked, certificador: el.certificador.value.trim().toUpperCase() || 'COFIDI', nit_certificador: el.nit_certificador.value.trim() || null, usuario_certificador: el.usuario_certificador.value.trim() || null, correo_notificaciones: el.correo_notificaciones.value.trim() || null };
      const cui = (el.cui?.value || '').replace(/\D/g, '');
      if (cui && cui.length !== 13) { e.target.querySelector('.modal-error').textContent = 'El CUI (DPI) lleva 13 dígitos.'; return; }
      if (cui || (em && 'cui' in em)) v.cui = cui || null;
      const ce = el.correo_emisor.value.trim().toLowerCase();
      if (ce && !/^[^\s;,@]+@[^\s;,@]+\.[^\s;,@]+$/.test(ce)) { e.target.querySelector('.modal-error').textContent = 'El correo que va en la factura debe ser uno solo y estar completo.'; return; }
      v.correo_emisor = ce || null;
      if (!v.nit || !v.nombre_emisor) { e.target.querySelector('.modal-error').textContent = 'El NIT y el nombre del emisor son obligatorios.'; return; }
      const { error } = await sb.from('sat_emisores').upsert(v, { onConflict: 'localidad_id' });
      if (error) { e.target.querySelector('.modal-error').textContent = window.UI.traducirError(error); return; }
      window.FIN.aviso('Datos del emisor guardados'); cargar();
    });
    iniciar();
  };

  // ===================== Establecimientos, Tipos de DTE, Frases =====================
  function lista(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pf-cat', grupo: 'Integraciones SAT · Catálogos' });
    const { sb } = ctx;
    let filas = [], aplica = new Set(), tiposFrase = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (op.porEmpresa && !ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros('', `${ctx.admin && op.nuevo ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo</button>' : ''}${botonesExp}`);
      let qy = sb.from(op.tabla).select('*'); if (op.porEmpresa) qy = qy.eq('localidad_id', ctx.sel.loc);
      const { data, error } = await qy.order(op.orden[0]).order(op.orden[1] || op.orden[0]);
      if (error) return faltaScript(ctx, error);
      filas = data || [];
      if (op.tabla === 'sat_frases') { const t = await sb.from('sat_tipos_frase').select('codigo, nombre, descripcion').order('codigo'); tiposFrase = t.data || []; filas.forEach((f) => { f.tipo_nombre = tiposFrase.find((x) => x.codigo === f.tipo)?.nombre || ''; }); }
      if (op.tabla === 'sat_frases' && ctx.sel.loc) { const r = await sb.from('sat_emisor_frases').select('frase_id').eq('localidad_id', ctx.sel.loc); aplica = new Set((r.data || []).map((x) => x.frase_id)); }
      pintar();
    }
    function pintar() {
      const ed = ctx.admin;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${op.ayuda}</p>${tiposFrase.length ? `<div class="bc-saldos sat-fel-g">${tiposFrase.map((t) => `<div><span>Tipo ${t.codigo}</span><b>${esc(t.nombre)}</b><small>${esc(t.descripcion || '')}</small></div>`).join('')}</div>` : ''}
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${op.campos.map((c) => `<th>${c.titulo}</th>`).join('')}${op.tabla === 'sat_frases' ? `<th>Aplica a ${esc(empresaDe(ctx))}</th>` : ''}</tr></thead>
        <tbody>${filas.map((f) => `<tr data-id="${f.id ?? f.codigo}">${op.campos.map((c) => `<td>${c.ro ? esc(String(f[c.k] ?? '')) : c.tipo === 'check' ? `<input type="checkbox" data-c="${c.k}" ${f[c.k] ? 'checked' : ''} ${ed ? '' : 'disabled'}>` : `<input data-c="${c.k}" value="${esc(String(f[c.k] ?? ''))}" ${c.tipo === 'numero' ? 'type="number"' : ''} ${ed ? '' : 'disabled'}>`}</td>`).join('')}
          ${op.tabla === 'sat_frases' ? `<td><input type="checkbox" data-aplica ${aplica.has(f.id) ? 'checked' : ''} ${ed && ctx.sel.loc ? '' : 'disabled'}></td>` : ''}</tr>`).join('') || `<tr><td colspan="${op.campos.length + 1}" class="tk-vacio">Sin registros.</td></tr>`}</tbody></table></div></div>`;
    }
    const cfg = () => ({ titulo: op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: op.porEmpresa ? [`Empresa: ${empresaDe(ctx)}`] : [], columnas: op.campos.map((c) => col(c.titulo, 'texto', c.ancho || 18)), filas: filas.map((f) => ({ valores: op.campos.map((c) => (c.tipo === 'check' ? (f[c.k] ? 'Sí' : 'No') : String(f[c.k] ?? ''))) })) });
    cont.addEventListener('change', async (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar();
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const idv = op.tabla === 'sat_tipos_dte' ? tr.dataset.id : Number(tr.dataset.id);
      if (e.target.matches('[data-aplica]')) { const r = e.target.checked ? await sb.from('sat_emisor_frases').insert({ localidad_id: ctx.sel.loc, frase_id: idv }) : await sb.from('sat_emisor_frases').delete().eq('localidad_id', ctx.sel.loc).eq('frase_id', idv); if (r.error) window.FIN.aviso(window.UI.traducirError(r.error)); return; }
      const k = e.target.dataset.c; if (!k) return; const c = op.campos.find((x) => x.k === k);
      const v = c.tipo === 'check' ? e.target.checked : c.tipo === 'numero' ? num(e.target.value) : e.target.value.trim().toUpperCase();
      const { error } = await sb.from(op.tabla).update({ [k]: v }).eq(op.tabla === 'sat_tipos_dte' ? 'codigo' : 'id', idv);
      if (error) { window.FIN.aviso(window.UI.traducirError(error)); cargar(); }
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      if (e.target.closest('[data-accion="nuevo"]')) { const { error } = await sb.from(op.tabla).insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, ...op.nuevo(filas) }); if (error) return window.FIN.aviso(window.UI.traducirError(error)); cargar(); }
    });
    iniciar();
  }
  window.PANTALLAS['sat-establecimientos'] = (cont) => lista(cont, { titulo: 'Establecimientos', icono: 'ti-building-store', tabla: 'sat_establecimientos', orden: ['codigo'], porEmpresa: true, ayuda: 'Establecimientos registrados en el RTU de la SAT: el código va en cada DTE que se certifica.', campos: [{ k: 'codigo', titulo: 'Código SAT', tipo: 'numero', ancho: 10 }, { k: 'nombre', titulo: 'Nombre', ancho: 36 }, { k: 'direccion', titulo: 'Dirección', ancho: 40 }, { k: 'municipio', titulo: 'Municipio' }, { k: 'departamento', titulo: 'Departamento' }, { k: 'activo', titulo: 'Activo', tipo: 'check' }], nuevo: (f) => ({ codigo: Math.max(0, ...f.map((x) => x.codigo)) + 1, nombre: 'ESTABLECIMIENTO' }) });
  window.PANTALLAS['sat-tipos-dte'] = (cont) => lista(cont, { titulo: 'Tipos de DTE', icono: 'ti-file-certificate', tabla: 'sat_tipos_dte', orden: ['uso', 'codigo'], ayuda: 'Documentos tributarios electrónicos de la FEL y su efecto en el IVA (+1 suma débito, −1 lo resta, 0 sin efecto).', campos: [{ k: 'codigo', titulo: 'Código', ro: true, ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ro: true, ancho: 36 }, { k: 'uso', titulo: 'Uso', ro: true }, { k: 'efecto_iva', titulo: 'Efecto IVA', ro: true }, { k: 'descripcion', titulo: 'Descripción', ro: true, ancho: 50 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }] });
  window.PANTALLAS['sat-frases'] = (cont) => lista(cont, { titulo: 'Frases y escenarios', icono: 'ti-quote', tabla: 'sat_frases', orden: ['tipo', 'escenario'], ayuda: 'Frases que la SAT exige en los DTE según el régimen (ISR trimestral o retención definitiva, agente de retención, exenciones, pequeño contribuyente). Marca las que aplican a la empresa.', campos: [{ k: 'tipo', titulo: 'Tipo', ro: true, ancho: 6 }, { k: 'tipo_nombre', titulo: 'Tipo de frase', ro: true, ancho: 26 }, { k: 'escenario', titulo: 'Escenario', ro: true, ancho: 8 }, { k: 'descripcion', titulo: 'Descripción', ro: true, ancho: 44 }, { k: 'texto', titulo: 'Texto en el DTE', ro: true, ancho: 44 }] });

  // ===================== Reportes / registros sobre los datos fiscales =====================
  const DEF = {
    'dte-emitidos': { titulo: 'DTE emitidos', icono: 'ti-file-certificate', grupo: 'Registros', estado: true },
    'dte-recibidos': { titulo: 'DTE recibidos', icono: 'ti-file-download', grupo: 'Registros' },
    'constancias-retencion': { titulo: 'Constancias de retención', icono: 'ti-receipt-tax', grupo: 'Registros' },
    'conciliacion-fiscal': { titulo: 'Conciliación fiscal', icono: 'ti-arrows-diff', grupo: 'Procesos' },
    'libro-ventas': { titulo: 'Libro de ventas y servicios', icono: 'ti-book', grupo: 'Reportes' },
    'libro-compras': { titulo: 'Libro de compras y servicios', icono: 'ti-book-2', grupo: 'Reportes' },
    'dte-por-estado': { titulo: 'DTE por estado', icono: 'ti-chart-pie', grupo: 'Reportes' }
  };
  function reporte(cont, id) {
    const R = DEF[id];
    const ctx = montar(cont, { titulo: R.titulo, icono: R.icono, clase: 'bk-movimientos bm-solo cx-rep pr-rep sat-rep', grupo: `Integraciones SAT · ${R.grupo}` });
    const pv = window.PROV.usar(ctx, cont, () => consultar(), { si: () => ['dte-recibidos', 'libro-compras', 'conciliacion-fiscal'].includes(id) || (id === 'constancias-retencion' && f.sentido === 'EMITIDAS') });
    const { sb } = ctx;
    const hoy = new Date();
    const f = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1, rango: 'MES', desde: iniMes(hoy.getFullYear(), 1), hasta: fmt.hoy(), estado: 'TODOS', tipo: 'TODAS', sentido: 'RECIBIDAS', graficas: true };
    let D = null, extra = null, cfg = null, cargado = '';
    const per = () => (f.rango === 'MES' ? [iniMes(f.anio, f.mes), finMes(f.anio, f.mes)] : [f.desde, f.hasta]);
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', R.icono); return; }
      ctx.filtros(`<label class="campo"><span>Período</span><select name="rango"><option value="MES" ${f.rango === 'MES' ? 'selected' : ''}>Un mes</option><option value="RANGO" ${f.rango === 'RANGO' ? 'selected' : ''}>Rango de fechas</option></select></label>
        ${f.rango === 'MES' ? `<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`
          : `<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label>`}
        ${R.estado ? `<label class="campo"><span>Estado</span><select name="estado">${['TODOS', 'CERTIFICADO', 'PENDIENTE', 'ANULADO'].map((x) => `<option ${f.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>` : ''}
        ${id === 'constancias-retencion' ? `<label class="campo"><span>Retenciones</span><select name="sentido"><option value="RECIBIDAS" ${f.sentido === 'RECIBIDAS' ? 'selected' : ''}>Recibidas de clientes</option><option value="EMITIDAS" ${f.sentido === 'EMITIDAS' ? 'selected' : ''}>Emitidas a proveedores</option></select></label><label class="campo"><span>Tipo</span><select name="tipo">${['TODAS', 'IVA', 'ISR'].map((x) => `<option ${f.tipo === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>` : ''}
        <label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>`, botonesExp);
      await consultar();
    }
    async function consultar() {
      const [a, b] = per(); const clave = `${ctx.sel.loc}|${a}|${b}|${pv.clave()}`;
      if (clave !== cargado) {
        ctx.pDet.innerHTML = '<p class="vacio">Leyendo los documentos fiscales…</p>';
        try {
          D = await datosFiscales(ctx, a, b, { compras: !['dte-emitidos', 'libro-ventas'].includes(id), ventas: !['dte-recibidos', 'libro-compras'].includes(id) });
          extra = ['dte-recibidos', 'conciliacion-fiscal'].includes(id) ? await leerTodo(() => sb.from('carga_sat_lineas').select('id, fecha_emision, numero_autorizacion, tipo_dte, serie, numero, nit_emisor, nombre_emisor, gran_total, iva, anulada, estado, compra_id, caja_documento_id, generado').eq('localidad_id', ctx.sel.loc).gte('fecha_emision', ini(a)).lte('fecha_emision', fin(b)).order('fecha_emision').order('id')) : null;
          if (pv.activo) { D = { ...D, compras: D.compras.filter(pv.pasa), retCompras: (D.retCompras || []).filter(pv.pasa), ventas: [], notas: [] }; extra = extra && extra.filter(pv.pasa); }
          cargado = clave;
        } catch (e) { return faltaScript(ctx, e); }
      }
      cfg = construir(); pintar();
    }
    const base = () => { const [a, b] = per(); return { titulo: R.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: R.titulo.slice(0, 30), archivo: `${id}_${a}_${b}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `NIT: ${D.em?.nit || '(registra los Datos del emisor)'}`, f.rango === 'MES' ? `Período: ${MES[f.mes - 1]} ${f.anio}` : `Del ${fmt.fechaDia(a)} al ${fmt.fechaDia(b)}`, ...pv.par()] }; };
    function construir() {
      if (id === 'dte-emitidos' || id === 'dte-por-estado') {
        const docs = [...D.ventas, ...D.notas].sort((x, y) => x.fecha.localeCompare(y.fecha));
        const cnt = (e) => docs.filter((d) => d.estadoDte === e);
        if (id === 'dte-por-estado') {
          const tipos = [...new Set(docs.map((d) => d.tipo))].sort();
          const filas = tipos.map((t) => { const ds = docs.filter((d) => d.tipo === t); return { det: dVentas(t, ds), valores: [t, ...['CERTIFICADO', 'PENDIENTE', 'ANULADO'].map((e) => ds.filter((d) => d.estadoDte === e).length), ds.length, r2(sum(ds.map((d) => d.total))), r2(sum(ds.map((d) => d.iva)))] }; });
          filas.push({ valores: ['Total', cnt('CERTIFICADO').length, cnt('PENDIENTE').length, cnt('ANULADO').length, docs.length, r2(sum(docs.map((d) => d.total))), r2(sum(docs.map((d) => d.iva)))], tipo: 'total', det: dVentas('Total', docs) });
          return { ...base(), filas, columnas: [col('Tipo DTE', 'texto', 12), col('Certificados', 'entero', 12), col('Pendientes', 'entero', 12), col('Anulados', 'entero', 12), col('Total', 'entero', 10), col('Valor Q', 'monto', 16), col('IVA Q', 'monto', 14)],
            kpis: [['Documentos', docs.length, '', dVentas('Documentos', docs)], ['Certificados', cnt('CERTIFICADO').length, 'ec-fin', dVentas('Certificados', cnt('CERTIFICADO'))], ['Pendientes de certificar', cnt('PENDIENTE').length, cnt('PENDIENTE').length ? 'ec-alerta' : '', dVentas('Pendientes de certificar', cnt('PENDIENTE'))], ['Anulados', cnt('ANULADO').length, '', dVentas('Anulados', cnt('ANULADO'))]],
            graficas: [G().barras('Documentos por estado', ['CERTIFICADO', 'PENDIENTE', 'ANULADO'].map((e) => ({ etiqueta: e, valor: cnt(e).length }))), G().barras('Valor por tipo de DTE (Q)', tipos.map((t) => ({ etiqueta: t, valor: Math.abs(sum(docs.filter((d) => d.tipo === t).map((d) => d.total))), texto: q(sum(docs.filter((d) => d.tipo === t).map((d) => d.total))) })))] };
        }
        const ls = docs.filter((d) => f.estado === 'TODOS' || d.estadoDte === f.estado);
        return { ...base(), filas: ls.map((d) => ({ det: docV(d), valores: [d.fecha, d.tipo, d.serie, d.numero, d.aut ? `${d.aut.slice(0, 8)}…` : '', d.nit, d.nombre, r2(d.total), r2(d.iva), `¤${d.estadoDte}`, d.certif ? new Date(d.certif).toLocaleString('es-GT') : ''], resaltar: d.estadoDte === 'PENDIENTE' })),
          columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 7), col('Serie', 'texto', 11), col('Número DTE', 'texto', 13), col('Autorización', 'texto', 12), col('NIT', 'texto', 12), col('Receptor', 'texto', 34), col('Total Q', 'monto', 14), col('IVA Q', 'monto', 12), col('Estado', 'texto', 13), col('Certificación', 'texto', 17)],
          kpis: [['Documentos', ls.length, '', dVentas('Documentos', ls)], ['Certificados', cnt('CERTIFICADO').length, 'ec-fin', dVentas('Certificados', cnt('CERTIFICADO'))], ['Pendientes', cnt('PENDIENTE').length, cnt('PENDIENTE').length ? 'ec-alerta' : '', dVentas('Pendientes', cnt('PENDIENTE'))], ['Anulados', cnt('ANULADO').length, '', dVentas('Anulados', cnt('ANULADO'))], ['IVA débito', q(sum(docs.map((d) => d.iva))), '', dVentas('IVA débito', docs)]], vacio: 'No hay DTE emitidos en el período.',
          nota: cnt('PENDIENTE').length ? 'Los pendientes se certifican desde Facturación/Ventas › Facturas Ventas (o Notas) con «Certificar».' : '' };
      }
      if (id === 'dte-recibidos') {
        const ls = extra.map((l) => { const est = l.anulada ? 'ANULADA' : l.compra_id || l.caja_documento_id || l.generado ? 'REGISTRADA' : 'SIN REGISTRAR'; return { ...l, est }; });
        const c = (e) => ls.filter((x) => x.est === e);
        return { ...base(), filas: ls.map((l) => ({ det: l.compra_id ? DT().doc.compra(l.compra_id) : null, valores: [diaLocal(l.fecha_emision), l.tipo_dte || '', l.serie || '', l.numero || '', l.nit_emisor || '', l.nombre_emisor || '', r2(l.gran_total), r2(l.iva), `¤${l.est}`], resaltar: l.est === 'SIN REGISTRAR' })),
          columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 7), col('Serie', 'texto', 12), col('Número', 'texto', 13), col('NIT emisor', 'texto', 12), col('Emisor', 'texto', 36), col('Total Q', 'monto', 14), col('IVA Q', 'monto', 12), col('Estado', 'texto', 14)],
          kpis: [['DTE recibidos', ls.length, '', dSat('DTE recibidos', ls)], ['Registrados', c('REGISTRADA').length, 'ec-fin', dSat('Registrados', c('REGISTRADA'))], ['Sin registrar', c('SIN REGISTRAR').length, c('SIN REGISTRAR').length ? 'ec-alerta' : '', dSat('Sin registrar', c('SIN REGISTRAR'))], ['IVA de lo recibido', q(sum(ls.filter((x) => !x.anulada).map((x) => num(x.iva)))), '', dSat('IVA de lo recibido', ls.filter((x) => !x.anulada))]],
          vacio: 'No hay DTE recibidos del período: cárgalos en Compras › Procesos › Carga Facturas SAT con el archivo del portal de la SAT.' };
      }
      if (id === 'constancias-retencion') {
        if (f.sentido === 'RECIBIDAS') {
          const ls = D.retenciones.filter((r) => f.tipo === 'TODAS' || r.tipo === f.tipo);
          const dT = (titulo, t) => dRecibidas(titulo, ls.filter((r) => !t || r.tipo === t));
          return { ...base(), filas: [...ls.map((r) => ({ valores: [fmt.fechaDia(r.fecha), r.tipo, r.clase, r.documento, r.constancia, r.nombre, r.pct ? r.pct / 100 : '', r2(r.monto)], det: r.reciboId ? DT().doc.recibo(r.reciboId) : null })), { valores: [`Total (${ls.length})`, '', '', '', '', '', '', r2(sum(ls.map((r) => r.monto)))], tipo: 'total', det: dT('Total') }],
            columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 6), col('Origen', 'texto', 12), col('Recibo', 'texto', 14), col('Constancia', 'texto', 16), col('Cliente', 'texto', 40), col('%', 'porcentaje', 8), col('Monto Q', 'monto', 14)],
            kpis: [['Constancias', ls.length, '', dT('Constancias')], ['IVA retenido', q(sum(ls.filter((r) => r.tipo === 'IVA').map((r) => r.monto))), 'ec-fin', dT('IVA retenido', 'IVA')], ['ISR retenido', q(sum(ls.filter((r) => r.tipo === 'ISR').map((r) => r.monto))), '', dT('ISR retenido', 'ISR')]], vacio: 'No hay retenciones recibidas en el período (se registran en Facturación › Recibos o Retenciones).' };
        }
        const ls = D.compras.filter((c) => c.retencion || c.retIsr || c.retIva).flatMap((c) => [...(c.retIsr && f.tipo !== 'IVA' ? [{ c, tipo: 'ISR', monto: c.retIsr }] : []), ...(c.retIva && f.tipo !== 'ISR' ? [{ c, tipo: 'IVA', monto: c.retIva }] : [])]);
        const dT = (titulo, t) => CT().detTabla(titulo, ['Fecha', 'Tipo', 'Constancia', 'Documento', 'Proveedor', '$Retenido'], ls.filter((x) => !t || x.tipo === t).map((x) => ({ valores: [fmt.fechaDia(x.c.fechaRet || x.c.fecha), x.tipo, x.c.formulario, nDoc(x.c), x.c.nombre, r2(x.monto)], det: DT().doc.compra(x.c.id) })));
        return { ...base(), filas: [...ls.map((x) => ({ valores: [fmt.fechaDia(x.c.fechaRet || x.c.fecha), x.tipo, x.c.formulario, `${x.c.serie}-${x.c.documento}`, x.c.nit, x.c.nombre, r2(x.c.bienes + x.c.servicios), r2(x.monto)], det: DT().doc.compra(x.c.id) })), { valores: [`Total (${ls.length})`, '', '', '', '', '', '', r2(sum(ls.map((x) => x.monto)))], tipo: 'total', det: dT('Total') }],
          columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 6), col('Constancia', 'texto', 16), col('Factura', 'texto', 16), col('NIT', 'texto', 12), col('Proveedor', 'texto', 38), col('Base Q', 'monto', 14), col('Retenido Q', 'monto', 14)],
          kpis: [['Retenciones', ls.length, '', dT('Retenciones')], ['ISR retenido a proveedores', q(sum(ls.filter((x) => x.tipo === 'ISR').map((x) => x.monto))), 'ec-fin', dT('ISR retenido a proveedores', 'ISR')], ['IVA retenido a proveedores', q(sum(ls.filter((x) => x.tipo === 'IVA').map((x) => x.monto))), '', dT('IVA retenido a proveedores', 'IVA')]], vacio: 'No hay retenciones emitidas en el período.' };
      }
      if (id === 'conciliacion-fiscal') {
        const clave = (nit, serie, numero) => `${nitN(nit)}|${String(serie || '').toUpperCase()}|${String(numero || '').replace(/^0+/, '')}`;
        const sat = extra.filter((l) => !l.anulada), comp = D.compras.filter((c) => /FACTURA|ELECTR/i.test(c.tipo));
        const mSat = new Map(sat.map((l) => [clave(l.nit_emisor, l.serie, l.numero), l])), mCom = new Map(comp.map((c) => [clave(c.nit, c.serie, c.documento), c]));
        const filas = [];
        const faltan = sat.filter((l) => !mCom.has(clave(l.nit_emisor, l.serie, l.numero)) && !l.compra_id && !l.caja_documento_id);
        const sobran = comp.filter((c) => !mSat.has(clave(c.nit, c.serie, c.documento)));
        const difer = sat.map((l) => ({ l, c: mCom.get(clave(l.nit_emisor, l.serie, l.numero)) })).filter((x) => x.c && Math.abs(num(x.l.gran_total) - x.c.total) > 0.05);
        const pend = [...D.ventas, ...D.notas].filter((d) => d.estadoDte === 'PENDIENTE');
        const sec = (t, ls, map) => { filas.push({ valores: [`${t} (${ls.length})`], tipo: 'grupo', combinar: true }); ls.slice(0, 500).forEach((x) => filas.push(map(x))); };
        sec('En la SAT y no registradas en compras (se pierde el crédito fiscal)', faltan, (l) => ({ valores: [diaLocal(l.fecha_emision), `${l.serie}-${l.numero}`, l.nit_emisor, l.nombre_emisor, r2(l.gran_total), r2(l.iva), 'Registrar en Ingreso de compras'], resaltar: true }));
        sec('Registradas en compras y no en el archivo de la SAT', extra.length ? sobran : [], (c) => ({ valores: [c.fecha, `${c.serie}-${c.documento}`, c.nit, c.nombre, r2(c.total), r2(c.iva), 'Verificar el DTE en la SAT'], det: DT().doc.compra(c.id) }));
        sec('Con monto distinto entre la SAT y compras', difer, (x) => ({ valores: [x.c.fecha, `${x.c.serie}-${x.c.documento}`, x.c.nit, x.c.nombre, r2(x.c.total), r2(num(x.l.gran_total)), `Diferencia ${fmt.monto(x.c.total - num(x.l.gran_total))}`], resaltar: true, det: DT().doc.compra(x.c.id) }));
        sec('Ventas pendientes de certificar', pend, (d) => ({ valores: [d.fecha, `${d.serie}-${d.numero}`, d.nit, d.nombre, r2(d.total), r2(d.iva), 'Certificar en Facturación'], resaltar: true, det: docV(d) }));
        return { ...base(), filas, columnas: [col('Fecha', 'texto', 11), col('Documento', 'texto', 18), col('NIT', 'texto', 12), col('Nombre', 'texto', 38), col('Valor Q', 'monto', 14), col('IVA / SAT Q', 'monto', 14), col('Acción', 'texto', 28)],
          kpis: [['DTE en la SAT', sat.length, '', dSat('DTE en la SAT', sat)], ['Sin registrar', faltan.length, faltan.length ? 'ec-alerta' : 'ec-fin', dSat('Sin registrar', faltan)], ['Sin DTE en la SAT', extra.length ? sobran.length : '—', extra.length && sobran.length ? 'ec-alerta' : '', extra.length ? dCompras('Sin DTE en la SAT', sobran) : null],
            ['Montos distintos', difer.length, difer.length ? 'ec-alerta' : '', CT().detTabla('Montos distintos', ['Fecha', 'Documento', 'Proveedor', '$En compras', '$En la SAT', '$Diferencia'], difer.map((x) => ({ valores: [fmt.fechaDia(x.c.fecha), nDoc(x.c), x.c.nombre, r2(x.c.total), r2(x.l.gran_total), r2(x.c.total - num(x.l.gran_total))], det: DT().doc.compra(x.c.id) })))], ['Ventas sin certificar', pend.length, pend.length ? 'ec-alerta' : 'ec-fin', dVentas('Ventas sin certificar', pend)]],
          nota: extra.length ? '' : 'Para conciliar las compras carga primero el archivo de facturas recibidas del portal de la SAT en Compras › Procesos › Carga Facturas SAT.' };
      }
      if (id === 'libro-ventas') {
        const docs = [...D.ventas, ...D.notas].sort((x, y) => x.fecha.localeCompare(y.fecha) || String(x.numero).localeCompare(String(y.numero)));
        const filas = docs.map((d) => ({ det: docV(d), valores: [fmt.fechaDia(d.fecha), d.tipo, d.serie, d.numero, d.nit, d.anulada ? 'ANULADA' : d.nombre, r2(d.gravado), r2(d.exento), r2(d.iva), r2(d.total)] }));
        filas.push({ det: dVentas('Total', docs), valores: [`Total (${docs.length} documentos)`, '', '', '', '', '', r2(sum(docs.map((d) => d.gravado))), r2(sum(docs.map((d) => d.exento))), r2(sum(docs.map((d) => d.iva))), r2(sum(docs.map((d) => d.total)))], tipo: 'total' });
        const porDia = new Map(); docs.forEach((d) => porDia.set(d.fecha, (porDia.get(d.fecha) || 0) + d.total));
        return { ...base(), firmas: ['Contador registrado', 'Representante legal'], filas, columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 7), col('Serie', 'texto', 12), col('Número', 'texto', 13), col('NIT', 'texto', 12), col('Cliente', 'texto', 38), col('Gravado Q', 'monto', 15), col('Exento Q', 'monto', 13), col('IVA débito Q', 'monto', 14), col('Total Q', 'monto', 15)],
          kpis: [['Documentos', docs.length, '', dVentas('Documentos', docs)], ['Ventas gravadas', q(sum(docs.map((d) => d.gravado))), '', dVentas('Ventas gravadas', docs.filter((d) => d.gravado), '', [M_VENTAS[0]])], ['Exentas', q(sum(docs.map((d) => d.exento))), '', dVentas('Exentas', docs.filter((d) => d.exento), '', [M_VENTAS[1]])], ['IVA débito fiscal', q(sum(docs.map((d) => d.iva))), 'ec-fin', dVentas('IVA débito fiscal', docs.filter((d) => d.iva), '', [M_VENTAS[3], M_VENTAS[2]])]],
          graficas: [G().columnas('Ventas por día (Q)', [...porDia.keys()].map((k) => k.slice(8)), [{ nombre: 'Ventas', color: G().COLORES.AZUL, valores: [...porDia.values()] }])], vacio: 'No hay ventas en el período.' };
      }
      // Libro de compras
      const cs = [...D.compras].sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
      const filas = cs.map((c) => ({ det: DT().doc.compra(c.id), valores: [fmt.fechaDia(c.fecha), c.tipo, c.serie, c.documento, c.nit, c.nombre, r2(c.bienes), r2(c.servicios), r2(c.idp), r2(c.exento), r2(c.iva), r2(c.total)] }));
      const dC = (titulo, ks) => dCompras(titulo, ks ? cs.filter((c) => c[ks[ks.length - 1][1]]) : cs, '', ks ? ks.map(([t, k]) => [t, (c) => c[k]]) : undefined);
      filas.push({ det: dC('Total', null), valores: [`Total (${cs.length} documentos)`, '', '', '', '', '', ...['bienes', 'servicios', 'idp', 'exento', 'iva', 'total'].map((k) => r2(sum(cs.map((c) => c[k]))))], tipo: 'total' });
      return { ...base(), firmas: ['Contador registrado', 'Representante legal'], filas, columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 10), col('Serie', 'texto', 12), col('Número', 'texto', 13), col('NIT', 'texto', 12), col('Proveedor', 'texto', 36), col('Bienes Q', 'monto', 14), col('Servicios Q', 'monto', 14), col('Combustibles IDP Q', 'monto', 13), col('Exento Q', 'monto', 12), col('IVA crédito Q', 'monto', 14), col('Total Q', 'monto', 15)],
        kpis: [['Documentos', cs.length, '', dC('Documentos', null)], ['Bienes', q(sum(cs.map((c) => c.bienes))), '', dC('Bienes', [['Bienes', 'bienes']])], ['Servicios', q(sum(cs.map((c) => c.servicios))), '', dC('Servicios', [['Servicios', 'servicios']])], ['IVA crédito fiscal', q(sum(cs.map((c) => c.iva))), 'ec-fin', dC('IVA crédito fiscal', [['Total', 'total'], ['IVA crédito', 'iva']])]],
        graficas: [G().barras('Proveedores con mayor compra del período (Q)', [...cs.reduce((m, c) => m.set(c.nombre, (m.get(c.nombre) || 0) + c.total), new Map())].map(([k, v]) => ({ etiqueta: k, valor: v, texto: q(v) })).sort((a, b) => b.valor - a.valor).slice(0, 10))],
        vacio: 'No hay compras con período de presentación en las fechas elegidas.' };
    }
    function pintar() {
      const c = cfg;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="cl-banda">${esc(c.titulo)} · ${esc(c.parametros.join(' · '))}</div>
        ${c.kpis?.length ? `<div class="ec-kpis">${c.kpis.map(([t, v, cls, d]) => kpi(t, v, cls, d)).join('')}</div>` : ''}
        ${c.nota ? `<p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${esc(c.nota)}</p>` : ''}${tabla(c, f.graficas)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { cargado = ''; return cargar(); }
      const n = e.target.name;
      if (n === 'rango') { f.rango = e.target.value; return cargar(); }
      if (['anio', 'mes'].includes(n)) { f[n] = Number(e.target.value) || f[n]; return consultar(); }
      if (['desde', 'hasta'].includes(n)) { f[n] = e.target.value || f[n]; return consultar(); }
      if (n === 'sentido') { f.sentido = e.target.value; return cargar(); }
      if (['estado', 'tipo'].includes(n)) { f[n] = e.target.value; cfg = construir(); return pintar(); }
      if (n === 'graficas') { f.graficas = e.target.checked; return pintar(); }
    });
    cont.addEventListener('click', (e) => { const ex = e.target.closest('[data-exp]'); if (ex) exportar(cfg, ex.dataset.exp, f.graficas); });
    iniciar();
  }
  Object.keys(DEF).forEach((k) => { window.PANTALLAS[k] = (cont) => reporte(cont, k); });

  // ---------- Detalle que integra cada rubro (Liquidación de impuestos y Cálculo de impuestos del régimen) ----------
  // fd = { D: datos fiscales del mes, pasos: remanente mes a mes }
  function detallesFiscales(fd) {
    // Cada función devuelve { pista, nota, columnas, filas, total }: la pista se lee junto al rubro y el resto se abre al
    // hacer clic. La columna del monto que integra el rubro es siempre la última; «total» debe dar lo mismo que el rubro.
    const pl = (n, uno, varios) => `${n.toLocaleString('es-GT')} ${n === 1 ? uno : varios}`;
    const TIPO_DOC = { FACT: 'Facturas', FCAM: 'Facturas cambiarias', FPEQ: 'Facturas de pequeño contribuyente', FESP: 'Facturas especiales', NCRE: 'Notas de crédito', NDEB: 'Notas de débito', NABN: 'Notas de abono' };
    const porTipo = (ds) => [...ds.reduce((m, d) => m.set(d.tipo, [...(m.get(d.tipo) || []), d]), new Map())].sort(([a], [b]) => a.localeCompare(b));
    // Grupos con su subtotal (si hay más de uno) y el total al final. medidas: cuántas columnas de monto lleva cada fila al final.
    function agrupar(grupos, medidas, nCols) {
      const filas = [], tot = Array(medidas).fill(0), relleno = Array(nCols - medidas - 1).fill('');
      grupos.forEach(({ titulo, filas: fs }) => {
        const st = Array(medidas).fill(0);
        if (grupos.length > 1) filas.push({ tipo: 'grupo', combinar: true, valores: [titulo] });
        fs.forEach((v) => { v.slice(-medidas).forEach((x, i) => { st[i] += num(x); tot[i] += num(x); }); filas.push({ valores: v.map((x, i) => (i >= v.length - medidas ? r2(x) : x)) }); });
        if (grupos.length > 1) filas.push({ tipo: 'subtotal', valores: [`Subtotal (${fs.length})`, ...relleno, ...st.map(r2)] });
      });
      filas.push({ tipo: 'total', valores: [`Total (${sum(grupos.map((g) => g.filas.length))})`, ...relleno, ...tot.map(r2)] });
      return { filas, total: tot[medidas - 1] };
    }
    const COLS_DOC = (quien) => [col('Fecha', 'texto', 11), col('Tipo', 'texto', 8), col('Serie', 'texto', 13), col('Número', 'texto', 14), col('NIT', 'texto', 13), col(quien, 'texto', 40)];
    const orden = (a, b) => String(a.fecha).localeCompare(String(b.fecha)) || String(a.numero || a.documento).localeCompare(String(b.numero || b.documento));
    // Ventas: facturas y notas del mes; medidas = [[título, campo]…], la última es la que integra el rubro.
    function detVentas(medidas, nota) {
      const campo = medidas[medidas.length - 1][1], ds = [...fd.D.ventas, ...fd.D.notas].filter((d) => !d.anulada && Math.abs(campo(d)) > 0.004).sort(orden);
      const grupos = porTipo(ds).map(([t, l]) => ({ titulo: TIPO_DOC[t] ? `${TIPO_DOC[t]} (${t})` : t, filas: l.map((d) => [fmt.fechaDia(d.fecha), d.tipo, d.serie, d.numero, d.nit, d.nombre, ...medidas.map(([, g]) => g(d))]) }));
      const nf = ds.filter((d) => d.clase === 'FACTURA').length, nn = ds.length - nf, anul = [...fd.D.ventas, ...fd.D.notas].filter((d) => d.anulada).length;
      return { pista: [nf && pl(nf, 'factura', 'facturas'), nn && pl(nn, 'nota', 'notas')].filter(Boolean).join(' · '), nota: `${nota}${anul ? ` No se incluyen ${pl(anul, 'documento anulado', 'documentos anulados')}.` : ''}`,
        columnas: [...COLS_DOC('Cliente'), ...medidas.map(([t]) => col(t, 'monto', 15))], ...agrupar(grupos, medidas.length, 6 + medidas.length) };
    }
    function detCompras(cs, medidas, grupos, nota, pista) {
      const fila = (c) => [fmt.fechaDia(c.fecha), c.tipo, c.serie, c.documento, c.nit, c.nombre, ...medidas.map(([, g]) => g(c))];
      return { pista: pista || pl(cs.length, 'compra', 'compras'), nota, columnas: [...COLS_DOC('Proveedor'), ...medidas.map(([t]) => col(t, 'monto', 15))],
        ...agrupar(grupos.map(([titulo, es]) => ({ titulo, filas: cs.filter(es).sort(orden).map(fila) })).filter((g) => g.filas.length), medidas.length, 6 + medidas.length) };
    }
    const baseC = (c) => c.bienes + c.servicios, conIva = (c) => Math.abs(c.iva) > 0.004;
    function detComprasGravadas() {
      const cs = fd.D.compras.filter((c) => Math.abs(baseC(c)) > 0.004), sin = cs.filter((c) => !conIva(c));
      return detCompras(cs, [['Bienes Q', (c) => c.bienes], ['Servicios Q', (c) => c.servicios], ['IVA Q', (c) => c.iva], ['Base sin IVA Q', baseC]],
        [['Compras con IVA (generan crédito fiscal)', conIva], ['Compras sin IVA registrado (no generan crédito fiscal)', (c) => !conIva(c)]],
        `Compras activas presentadas en el mes: total menos IVA, exento e IDP.${sin.length ? ` ${pl(sin.length, 'compra', 'compras')} por ${q(sum(sin.map(baseC)))} no ${sin.length === 1 ? 'tiene' : 'tienen'} IVA registrado, por eso el crédito fiscal no es el 12 % de este rubro.` : ''}`,
        `${pl(cs.length, 'compra', 'compras')}${sin.length ? ` · ${sin.length} sin IVA` : ''}`);
    }
    const detCredito = () => detCompras(fd.D.compras.filter(conIva), [['Total Q', (c) => c.total], ['Base sin IVA Q', baseC], ['IVA crédito Q', (c) => c.iva]], [['Compras', () => true]], 'IVA registrado en las compras activas presentadas en el mes.', `IVA de ${pl(fd.D.compras.filter(conIva).length, 'compra', 'compras')}`);
    function detRetenidas(tipo) { // las que hicieron los clientes
      const rs = fd.D.retenciones.filter((x) => x.tipo === tipo).sort(orden), porClase = [...new Set(rs.map((x) => x.clase))];
      return { pista: pl(rs.length, 'constancia', 'constancias'), nota: `Retenciones de ${tipo} que hicieron los clientes: registradas en los recibos de venta y cargadas desde archivo, sin repetir constancias.`,
        columnas: [col('Fecha', 'texto', 11), col('Origen', 'texto', 12), col('Constancia', 'texto', 20), col('Documento', 'texto', 22), col('Cliente', 'texto', 40), col('% ret.', 'texto', 9), col('Retenido Q', 'monto', 15)],
        ...agrupar(porClase.map((k) => ({ titulo: k, filas: rs.filter((x) => x.clase === k).map((x) => [x.fecha ? fmt.fechaDia(x.fecha) : '', x.clase, x.constancia, x.documento, x.nombre, x.pct ? `${x.pct} %` : '', x.monto]) })), 1, 7) };
    }
    const detRetFacturas = (campo) => { const cs = fd.D.compras.filter((x) => Math.abs(x[campo] || 0) > 0.004); return detCompras(cs, [['Total Q', (x) => x.total], ['Retenido Q', (x) => x[campo] || 0]], [['Compras', () => true]], 'Retención registrada en las facturas de compra presentadas en el mes.'); };
    function detRetCargadas(tipo) {
      const rs = (fd.D.retCompras || []).filter((x) => x.tipo === tipo).sort(orden);
      return { pista: pl(rs.length, 'constancia', 'constancias'), nota: `Constancias de retención de ${tipo} a proveedores cargadas desde archivo que no están en las facturas de compra.`,
        columnas: [col('Fecha', 'texto', 11), col('Constancia', 'texto', 20), col('Factura', 'texto', 22), col('NIT', 'texto', 13), col('Proveedor', 'texto', 40), col('Base Q', 'monto', 15), col('Retenido Q', 'monto', 15)],
        ...agrupar([{ titulo: tipo, filas: rs.map((x) => [x.fecha ? fmt.fechaDia(x.fecha) : '', x.constancia, [x.serie, x.numero].filter(Boolean).join('-'), x.nit, x.nombre, x.base, x.monto]) }], 2, 7) };
    }
    function detRemanente() {
      const u = fd.pasos[fd.pasos.length - 1];
      return { pista: pl(fd.pasos.length, 'mes', 'meses'), nota: 'Cada mes: IVA crédito + retenciones + remanente anterior − IVA débito. Si sobra, es el remanente que pasa al mes siguiente; si falta, es el IVA a pagar y el remanente vuelve a cero.',
        columnas: [col('Mes', 'texto', 26), col('Remanente anterior Q', 'monto', 16), col('Débito fiscal Q', 'monto', 15), col('Crédito fiscal Q', 'monto', 15), col('Retenciones IVA Q', 'monto', 15), col('IVA a pagar Q', 'monto', 15), col('Remanente siguiente Q', 'monto', 16)],
        filas: [...fd.pasos.map((p) => ({ valores: [p.mes, p.anterior, p.debito, p.credito, p.ret, p.pagar, p.rem].map((x) => (typeof x === 'number' ? r2(x) : x)) })), { tipo: 'total', valores: ['Remanente que llega a este mes', '', '', '', '', '', r2(u?.rem)] }], total: num(u?.rem) };
    }
    // Rubro que sale de una operación: sus renglones y el resultado.
    const detCalculo = (pista, nota, renglones, resultado, total) => ({ pista, nota, columnas: [col('Concepto', 'texto', 60), col('Q', 'monto', 18)],
      filas: [...renglones.map(([t, v]) => ({ valores: [t, typeof v === 'number' ? r2(v) : v] })), { tipo: 'total', valores: [resultado, r2(total)] }], total });
    // Rubro que sale de la contabilidad: cuentas con movimiento en los meses indicados (desde–hasta, AAAA-MM).
    function detCuentas(ctas, clase, desde, hasta, nota) {
      const cs = (ctas || []).filter((x) => x.clase === clase).map((x) => { const ms = Object.entries(x.meses).filter(([m]) => (!desde || m >= desde) && m <= hasta).map(([, v]) => v); return { ...x, n: sum(ms.map((v) => v.n)), monto: sum(ms.map((v) => v.monto)) }; }).filter((x) => Math.abs(x.monto) > 0.004);
      return { pista: pl(cs.length, 'cuenta contable', 'cuentas contables'), nota, columnas: [col('Cuenta', 'texto', 20), col('Nombre', 'texto', 50), col('Movimientos', 'numero', 13), col('Monto Q', 'monto', 18)],
        filas: [...cs.map((x) => ({ valores: [x.codigo, x.nombre, x.n, r2(x.monto)] })), { tipo: 'total', valores: [`Total (${cs.length})`, '', sum(cs.map((x) => x.n)), r2(sum(cs.map((x) => x.monto)))] }], total: sum(cs.map((x) => x.monto)) };
    }
    // Lo retenido a proveedores: en las facturas de compra del mes y en las constancias cargadas.
    function detRetProveedores(tipo) {
      const campo = tipo === 'IVA' ? 'retIva' : 'retIsr', cs = fd.D.compras.filter((x) => Math.abs(x[campo] || 0) > 0.004).sort(orden), rs = (fd.D.retCompras || []).filter((x) => x.tipo === tipo).sort(orden);
      const dia = (v) => (v ? fmt.fechaDia(v) : '');
      return { pista: [cs.length && pl(cs.length, 'factura', 'facturas'), rs.length && pl(rs.length, 'constancia', 'constancias')].filter(Boolean).join(' · '), nota: `Retenciones de ${tipo} registradas en las facturas de compra presentadas en el mes y constancias cargadas desde archivo, sin repetirlas.`,
        columnas: [col('Fecha', 'texto', 11), col('Constancia', 'texto', 20), col('Factura', 'texto', 22), col('NIT', 'texto', 13), col('Proveedor', 'texto', 40), col('Retenido Q', 'monto', 15)],
        ...agrupar([{ titulo: 'En facturas de compra del mes', filas: cs.map((x) => [dia(x.fecha), x.formulario, [x.serie, x.documento].filter(Boolean).join('-'), x.nit, x.nombre, x[campo]]) },
          { titulo: 'Constancias cargadas', filas: rs.map((x) => [dia(x.fecha), x.constancia, [x.serie, x.numero].filter(Boolean).join('-'), x.nit, x.nombre, x.monto]) }].filter((g) => g.filas.length), 1, 6) };
    }
    const detLibroCompras = () => detCompras(fd.D.compras, [['Base sin IVA Q', baseC], ['Exento e IDP Q', (c) => c.total - baseC(c) - c.iva], ['IVA crédito Q', (c) => c.iva], ['Total Q', (c) => c.total]], [['Compras', () => true]], 'Compras activas presentadas en el mes, como salen en el Libro de compras.');
    // Cuántos documentos hay de cada tipo.
    function detConteo(ds, nota) {
      const g = porTipo(ds), an = ds.filter((d) => d.anulada).length;
      return { pista: g.map(([t, l]) => `${l.length} ${t}`).join(' · '), nota: `${nota}${an ? ` Se cuentan también ${pl(an, 'documento anulado', 'documentos anulados')}.` : ''}`, columnas: [col('Tipo de documento', 'texto', 44), col('Total Q', 'monto', 18), col('Documentos', 'entero', 14)],
        filas: [...g.map(([t, l]) => ({ valores: [TIPO_DOC[t] ? `${TIPO_DOC[t]} (${t})` : t, r2(sum(l.map((d) => d.total))), l.length] })), { tipo: 'total', valores: ['Total', r2(sum(ds.map((d) => d.total))), ds.length] }], total: ds.length };
    }
    return { pl, detVentas, detComprasGravadas, detCredito, detRetenidas, detRetFacturas, detRetCargadas, detRetProveedores, detLibroCompras, detConteo, detRemanente, detCalculo, detCuentas };
  }

  // Ventana con el detalle de un rubro: qué documentos, cuentas o cálculo lo forman, y si cuadra con el rubro.
  function abrirDetalle({ ctx, f, em, impuesto, rubro, v, det, cerrado, archivo, boton }) {
    const conteo = typeof v === 'string'; // cantidad de documentos, no quetzales
    const d = det(), valor = Math.abs(num(v)), dif = r2(valor - Math.abs(d.total)), nom = rubro.replace(/^\(−\)\s*/, ''), texto = conteo ? v : q(valor);
    const aviso = Math.abs(dif) < 0.02 ? '' : cerrado ? `El rubro se guardó al cerrar el período. El detalle de hoy suma ${q(Math.abs(d.total))}: hay ${q(Math.abs(dif))} de diferencia por cambios posteriores al cierre.` : `El detalle suma ${q(Math.abs(d.total))} y el rubro es ${q(valor)}: diferencia de ${q(Math.abs(dif))}.`;
    const cfg = { titulo: `${nom} · ${MES[f.mes - 1]} ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Detalle', archivo: `${archivo}_${f.anio}_${String(f.mes).padStart(2, '0')}_${nrm(nom).replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`,
      parametros: [`Empresa: ${empresaDe(ctx)}`, `NIT: ${em?.nit || '—'}`, impuesto, `Rubro: ${nom} ${texto}`, ...(aviso ? [aviso] : [])], columnas: d.columnas, filas: d.filas };
    const n = d.columnas.length, celda = (v, k) => (typeof v === 'number' ? `<td class="num${v < 0 ? ' pc-rojo' : ''}">${k.tipo === 'monto' ? fmt.monto(v) : v.toLocaleString('es-GT')}</td>` : `<td class="${k.tipo === 'texto' ? '' : 'num'}" title="${esc(String(v ?? ''))}">${esc(String(v ?? ''))}</td>`);
    const m = document.createElement('div'); m.className = 'sl-modal';
    m.innerHTML = `<div class="sl-modal-c sl-det ${n < 5 ? 'sl-det-c' : ''}" role="dialog" aria-modal="true" aria-label="${esc(cfg.titulo)}">
      <header><div><small>${esc(impuesto)} · ${MES[f.mes - 1]} ${f.anio}</small><h3>${esc(nom)}</h3></div><strong>${esc(texto)}</strong><div class="sl-det-acc"><button type="button" class="boton secundario-sm" data-sacar="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-sacar="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button><button type="button" class="boton primario-sm" data-cerrar>Cerrar</button></div></header>
      ${d.nota ? `<p class="sl-det-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> <span>${esc(d.nota)}</span></p>` : ''}${aviso ? `<p class="sl-det-nota sl-det-dif"><i class="ti ti-alert-triangle" aria-hidden="true"></i> <span>${esc(aviso)}</span></p>` : ''}
      <div class="sl-det-t" tabindex="0"><table><thead><tr>${d.columnas.map((k) => `<th class="${k.tipo === 'texto' ? '' : 'num'}">${esc(k.titulo)}</th>`).join('')}</tr></thead><tbody>${d.filas.map((r) => (r.tipo === 'grupo' ? `<tr class="sl-det-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>` : `<tr class="${r.tipo ? `sl-det-${r.tipo}` : ''}">${d.columnas.map((k, j) => celda(r.valores[j], k)).join('')}</tr>`)).join('')}</tbody></table></div></div>`;
    const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); boton?.focus(); }, tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    m.addEventListener('click', (e) => { const s = e.target.closest('[data-sacar]'); if (s) return exportar(cfg, s.dataset.sacar); if (e.target === m || e.target.closest('[data-cerrar]')) cerrar(); });
    document.addEventListener('keydown', tecla); document.body.appendChild(m); m.querySelector('[data-cerrar]').focus();
  }

  // ===================== Liquidación de impuestos =====================
  window.PANTALLAS['liquidacion-impuestos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Liquidación de impuestos', icono: 'ti-calculator', clase: 'bk-movimientos bm-solo cx-rep pr-rep sat-liq sat-liq2', grupo: 'Integraciones SAT · Procesos' });
    const { sb } = ctx;
    const h = new Date(); h.setMonth(h.getMonth() - 1);
    const f = { anio: h.getFullYear(), mes: h.getMonth() + 1, imp: { IVA: true, ISRM: true, ISRA: true, ISO: true, RET: true }, opcionIsr: 'CIERRE' };
    let L = null, periodos = [], D = null, remOrigen = '', remPasos = [], vista = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    // Remanente de crédito fiscal que viene de los meses anteriores: el del último período cerrado y, si después hay meses
    // sin cerrar, se calcula mes a mes con su liquidación (como el resumen anual). Sin períodos cerrados, desde 12 meses atrás.
    async function remanenteAnterior() { return remanenteDe(ctx, periodos, f.anio, f.mes); }
    // Impuestos a calcular (IVA, ISR, ISO): se recuerdan entre visitas.
    const IMP = ['IVA', 'ISRM', 'ISRA', 'ISO', 'RET'], NOMBRE = { IVA: 'IVA', ISRM: 'ISR mensual', ISRA: 'ISR anual', ISO: 'ISO', RET: 'Retenciones' };
    try { const x = JSON.parse(sessionStorage.getItem('sat-liquidacion') || 'null'); if (x) { f.anio = x.anio; f.mes = x.mes; sessionStorage.removeItem('sat-liquidacion'); } } catch { /* sin almacenamiento */ }
    try { const x = JSON.parse(localStorage.getItem('sat-liq-imp') || 'null'); if (x && typeof x === 'object') { if ('ISR' in x && !('ISRM' in x)) x.ISRM = x.ISRA = x.ISR; IMP.forEach((k) => { if (k in x) f.imp[k] = !!x[k]; }); } } catch { /* sin almacenamiento */ }
    let T = null; // cálculo de ISR e ISO del período
    const ddmm = (d) => d.toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' });
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-calculator'); return; }
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <div class="campo sat-imp"><span>Impuestos a calcular</span><div>${IMP.map((k) => `<button type="button" class="sat-chip ${f.imp[k] ? 'on' : ''}" data-imp="${k}" aria-pressed="${f.imp[k]}"><i class="ti ${f.imp[k] ? 'ti-square-check' : 'ti-square'}" aria-hidden="true"></i> ${NOMBRE[k]}</button>`).join('')}</div></div>`,
        `<button type="button" class="boton secundario-sm" data-accion="retenciones" title="Retenciones de compras y ventas del período"><i class="ti ti-receipt-refund" aria-hidden="true"></i> Retenciones</button><button type="button" class="boton secundario-sm" data-accion="graficas"><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</button>${botonesExp}`);
      ctx.pDet.innerHTML = '<p class="vacio">Calculando la liquidación…</p>';
      try {
        const r = await sb.from('sat_periodos_fiscales').select('*').eq('localidad_id', ctx.sel.loc).order('anio').order('mes');
        if (r.error) return faltaScript(ctx, r.error);
        periodos = r.data || [];
        D = await datosFiscales(ctx, iniMes(f.anio, f.mes), finMes(f.anio, f.mes));
        const ra = await remanenteAnterior(); remOrigen = ra.origen; remPasos = ra.pasos || [];
        L = liquidar(D, ra.rem, f.anio, f.mes);
        T = await rentaYSolidaridad();
      } catch (e) { return faltaScript(ctx, e); }
      pintar();
    }
    // ISR (Decreto 10-2012) e ISO (Decreto 73-2008) según el régimen del emisor.
    async function rentaYSolidaridad() {
      const simpl = D.em?.regimen_isr === 'SIMPLIFICADO', t = Math.ceil(f.mes / 3), mFinT = t * 3;
      const out = { simpl, t, isrm: null, isra: null, iso: null };
      const [aT, mT] = sig(f.anio, mFinT);
      // ISO: no aplica a quienes están en el régimen opcional simplificado del ISR (Decreto 73-2008, art. 4).
      if (f.imp.ISO || f.imp.ISRA) {
        if (simpl) out.iso = { noAplica: 'No aplica: el emisor está en el régimen opcional simplificado del ISR (Decreto 73-2008, art. 4).' };
        else {
          try {
            const c = await contaPeriodo(sb, ctx.sel.loc, `${f.anio - 1}-01-01`, `${f.anio - 1}-12-31`);
            // Base trimestral: la mayor entre 1/4 del activo neto y 1/4 de los ingresos brutos; cuota = 1 % de esa base (arts. 7 y 8).
            const b1 = Math.max(0, c.activo) / 4, b2 = Math.max(0, c.ingresos) / 4, base = Math.max(b1, b2), cuota = base * 0.01;
            out.iso = { ctas: c.ctas, activo: c.activo, ingresos: c.ingresos, b1, b2, base, cuota, anual: cuota * 4, vence: ultimoHabil(aT, mT) };
          } catch (e) { out.iso = { error: window.UI.traducirError(e) }; }
        }
      }
      // ISR mensual: régimen opcional simplificado, 5 % hasta Q 30,000 y 7 % sobre el excedente, menos lo retenido (art. 44).
      if (f.imp.ISRM) {
        const base = sum([...D.ventas, ...D.notas].map((d) => d.gravado + d.exento)), t1 = Math.min(base, 30000) * 0.05, t2 = Math.max(0, base - 30000) * 0.07;
        const [a2, m2] = sig(f.anio, f.mes);
        out.isrm = { base, t1, t2, ret: L.retenciones_isr, pagar: Math.max(0, t1 + t2 - L.retenciones_isr), vence: nHabiles(a2, m2, 10), comparativo: !simpl };
      }
      // ISR anual sobre utilidades: 25 % de la renta imponible del año, con pagos a cuenta trimestrales (arts. 36 a 38).
      if (f.imp.ISRA) {
        try {
          const c = await contaPeriodo(sb, ctx.sel.loc, `${f.anio}-01-01`, finMes(f.anio, f.mes));
          const trim = (k) => { let ing = 0, egr = 0; for (let m = (k - 1) * 3 + 1; m <= Math.min(k * 3, f.mes); m++) { const x = c.meses[`${f.anio}-${String(m).padStart(2, '0')}`]; if (x) { ing += x.ingresos; egr += x.egresos; } } return { ingresos: ing, egresos: egr, utilidad: ing - egr }; };
          const isoQ = simpl ? 0 : out.iso?.cuota || 0, estimada = f.opcionIsr === 'ESTIMADA';
          const pagoDe = (q) => { const renta = estimada ? q.ingresos * 0.08 : Math.max(0, q.utilidad); return { renta, isr: renta * 0.25, pago: Math.max(0, renta * 0.25 - isoQ) }; };
          const Q = trim(t), P = pagoDe(Q);
          // Pagos de trimestres anteriores: los registrados como presentados en el Calendario fiscal; si no hay, los calculados.
          const pr = await sb.from('sat_obligaciones_presentadas').select('obligacion, periodo, monto').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio);
          const reg = (pr.data || []).filter((x) => x.obligacion === 'ISR-T' && x.periodo < t * 3);
          const calc = Array.from({ length: t - 1 }, (_, i) => pagoDe(trim(i + 1)).pago);
          const previosDet = reg.length ? reg.map((x) => [`Trimestre ${Math.ceil(x.periodo / 3)} · registrado en el Calendario fiscal`, num(x.monto)]) : calc.map((v, i) => [`Trimestre ${i + 1} · calculado con la contabilidad`, v]);
          const previos = reg.length ? sum(reg.map((x) => x.monto)) : sum(calc);
          // El ISO se acredita solo hasta el ISR que queda; el excedente no se devuelve (se deduce como gasto, Decreto 73-2008, art. 11).
          const anual = Math.max(0, c.utilidad) * 0.25, isoAnio = isoQ * t, isoUsa = Math.min(isoAnio, Math.max(0, anual - previos - P.pago)), isoExc = isoAnio - isoUsa, saldo = anual - previos - P.pago - isoUsa;
          const d = new Date(f.anio + 1, 2, 31); while (!habil(d)) d.setDate(d.getDate() - 1);
          out.isra = { ...c, Q, ...P, estimada, isoQ, previos, previosDet, previosReg: reg.length > 0, anual, isoAnio, isoUsa, isoExc, saldo, parcial: f.mes < mFinT, vence: nHabiles(aT, mT, 10), venceAnual: d, comparativo: simpl };
        } catch (e) { out.isra = { error: window.UI.traducirError(e) }; }
      }
      return out;
    }
    const actual = () => periodos.find((p) => p.anio === f.anio && p.mes === f.mes);
    const { pl, detVentas, detComprasGravadas, detCredito, detRetenidas, detRetFacturas, detRetCargadas, detRemanente, detCalculo, detCuentas } = detallesFiscales({ get D() { return D; }, get pasos() { return remPasos; } });

    // Renglones de cada impuesto: los usa la pantalla (una columna por impuesto) y el PDF / Excel.
    function bloques() {
      const p = actual(), cerrado = p?.estado === 'CERRADO', V = cerrado ? { ...L, ...p } : L, out = [];
      const g = (t) => ({ t, k: 'g' }), r = (t, v, k = '', det) => ({ t, v, k, det }); // det: función con el detalle que integra el rubro
      const [aM, mM] = sig(f.anio, f.mes), M = MES[f.mes - 1].toLowerCase();
      const detDebito = () => detVentas([['Total Q', (d) => d.total], ['Gravado sin IVA Q', (d) => d.gravado], ['IVA débito Q', (d) => d.iva]], 'IVA de las facturas y notas emitidas en el mes; las notas de crédito restan.');
      const detIva = (t, v) => detCalculo('Débito − crédito − retenciones − remanente', v === V.iva_a_pagar ? 'El débito fiscal es mayor que lo acreditable: la diferencia se paga.' : 'Lo acreditable es mayor que el débito fiscal: la diferencia pasa al mes siguiente.',
        [['Débito fiscal', V.debito_fiscal], ['(−) Crédito fiscal', -V.credito_fiscal], ['(−) Retenciones de IVA recibidas', -V.retenciones_iva], ['(−) Remanente meses anteriores', -V.remanente_anterior]], t, Math.abs(V.debito_fiscal - V.credito_fiscal - V.retenciones_iva - V.remanente_anterior));
      if (f.imp.IVA) {
        if (V.pequeno) out.push({ clave: 'IVA', cls: 'iva', icono: 'ti-receipt-tax', nombre: 'IVA · pequeño contribuyente', sub: 'Mensual · SAT-2046 · 5 % sobre ingresos', vence: ultimoHabil(aM, mM), pie: 'IVA A PAGAR', total: V.iva_a_pagar,
          filas: [g('Ingresos del mes'), r('Facturas y notas del mes', sum([...D.ventas, ...D.notas].map((d) => d.total)), '', () => detVentas([['Total Q', (d) => d.total]], 'Facturas y notas emitidas en el mes; las notas de crédito restan.')), r('Tasa del régimen', '5 %')],
          det: () => detCalculo('Ingresos × 5 %', 'Tarifa fija del pequeño contribuyente sobre los ingresos del mes.', [['Facturas y notas del mes', sum([...D.ventas, ...D.notas].map((d) => d.total))], ['Tasa', '5 %']], 'IVA a pagar', sum([...D.ventas, ...D.notas].map((d) => d.total)) * 0.05), nota: 'Sin crédito fiscal (Decreto 27-92, art. 47).' });
        else out.push({ clave: 'IVA', cls: 'iva', icono: 'ti-receipt-tax', nombre: 'IVA · régimen general', sub: 'Mensual · SAT-2237 · 12 %', vence: ultimoHabil(aM, mM), pie: 'IVA A PAGAR', total: V.iva_a_pagar, det: () => detIva('IVA a pagar', V.iva_a_pagar),
          filas: [g('Remanente de meses anteriores'), r(cerrado ? 'Guardado al cerrar el período' : remOrigen || 'Remanente del período anterior', V.remanente_anterior, '', detRemanente),
            g('Débitos (ventas)'), r('Ventas y servicios gravados', V.ventas_gravadas, '', () => detVentas([['Total Q', (d) => d.total], ['IVA débito Q', (d) => d.iva], ['Gravado sin IVA Q', (d) => d.gravado]], 'Facturas y notas emitidas en el mes, sin IVA; las notas de crédito restan.')),
            r('Ventas exentas', V.ventas_exentas, '', () => detVentas([['Exento Q', (d) => d.exento]], 'Facturas y notas del mes marcadas como exentas de IVA.')), r('Débito fiscal', V.debito_fiscal, 's', detDebito),
            g('Créditos (compras)'), r('Compras y servicios gravados', V.compras_gravadas, '', detComprasGravadas), r('Crédito fiscal', V.credito_fiscal, 's', detCredito),
            g('Determinación'), r('Débito fiscal', V.debito_fiscal, '', detDebito), r('(−) Crédito fiscal', -V.credito_fiscal, '', detCredito), r(`(−) Retenciones de IVA recibidas${D ? ` (${D.retenciones.filter((x) => x.tipo === 'IVA').length})` : ''}`, -V.retenciones_iva, '', () => detRetenidas('IVA')), r('(−) Remanente meses anteriores', -V.remanente_anterior, '', detRemanente),
            r('Remanente para el período siguiente', V.remanente_siguiente, 's', () => detIva('Remanente para el período siguiente', V.remanente_siguiente))] });
      }
      const tri = (k) => `${M3[(k - 1) * 3].toLowerCase()}–${M3[k * 3 - 1].toLowerCase()}`;
      const IM = T?.isrm;
      if (f.imp.ISRM && IM) out.push({ clave: 'ISRM', cls: 'isr', icono: 'ti-calendar-month', nombre: 'ISR mensual · régimen simplificado', sub: 'Mensual · SAT-1311 · 5 % / 7 %', vence: IM.vence, total: IM.pagar, pie: 'ISR MENSUAL A PAGAR', comparativo: IM.comparativo,
        filas: [g(`Ingresos de ${M}`), r('Ingresos del mes (sin IVA)', IM.base, '', () => detVentas([['Total Q', (d) => d.total], ['IVA Q', (d) => d.iva], ['Ingreso sin IVA Q', (d) => d.gravado + d.exento]], 'Facturas y notas emitidas en el mes, gravadas y exentas, sin IVA; las notas de crédito restan.')), g('Determinación'),
          r('5 % sobre los primeros Q 30,000', IM.t1, '', () => detCalculo(`${q(Math.min(IM.base, 30000))} × 5 %`, 'Primer tramo de la tarifa del régimen opcional simplificado.', [['Ingresos hasta Q 30,000', Math.min(IM.base, 30000)], ['Tarifa', '5 %']], 'ISR del primer tramo', IM.t1)),
          r('7 % sobre el excedente', IM.t2, '', () => detCalculo(`${q(IM.base - 30000)} × 7 %`, 'Segundo tramo de la tarifa del régimen opcional simplificado.', [['Ingresos del mes', IM.base], ['(−) Primer tramo', -30000], ['Excedente', IM.base - 30000], ['Tarifa', '7 %']], 'ISR del excedente', IM.t2)), r(`(−) ISR retenido por los clientes${D ? ` (${D.retenciones.filter((x) => x.tipo === 'ISR').length})` : ''}`, -IM.ret, '', () => detRetenidas('ISR'))],
        det: () => detCalculo('5 % + 7 % − retenido', 'Impuesto de los dos tramos menos lo que ya retuvieron los clientes.', [['5 % sobre los primeros Q 30,000', IM.t1], ['7 % sobre el excedente', IM.t2], ['(−) ISR retenido por los clientes', -IM.ret]], 'ISR mensual a pagar', IM.pagar),
        nota: `${IM.comparativo ? 'Comparativo: el emisor está en el régimen sobre utilidades, este monto no se paga ni suma al total. ' : ''}Sobre los ingresos de actividades lucrativas del mes (Decreto 10-2012, art. 44).` });
      const IA = T?.isra, S = T?.iso;
      const dIso = () => detCalculo('1 % de la base', 'Cuota trimestral del ISO, calculada con el cierre del año anterior.', [['Activo neto total', S.activo], ['1/4 del activo neto', S.b1], ['Ingresos brutos', S.ingresos], ['1/4 de los ingresos brutos', S.b2], ['Base: la mayor', S.base], ['Tarifa', '1 %']], 'Cuota trimestral', S.cuota);
      if (f.imp.ISRA && IA) {
        const b = { clave: 'ISRA', cls: 'isra', icono: 'ti-building-bank', nombre: 'ISR anual · sobre utilidades', pie: `PAGO TRIMESTRAL T${T.t}` };
        if (IA.error) out.push({ ...b, sub: '', filas: [], total: 0, error: IA.error });
        else {
          const ym = (m) => `${f.anio}-${String(m).padStart(2, '0')}`, mI = ym((T.t - 1) * 3 + 1), mF = ym(f.mes), nC = 'Movimiento de las partidas contables del período, por cuenta (sin las de cierre).';
          const ct = (clase, desde) => () => detCuentas(IA.ctas, clase, desde, mF, nC);
          const dPago = () => detCalculo('ISR 25 % − ISO', 'El ISO pagado se acredita al ISR; si es mayor, el pago del trimestre es cero.', [['ISR 25 %', IA.isr], ['(−) ISO acreditable', -Math.min(IA.isoQ, IA.isr)]], `Pago trimestral T${T.t}`, IA.pago);
          out.push({ ...b, sub: `Trimestral SAT-1361 · anual SAT-1411 · 25 %`, vence: IA.vence, total: IA.pago, det: dPago, pieSub: IA.parcial ? `T${T.t} a la fecha` : '', opcion: true, comparativo: IA.comparativo,
          filas: [g(`Pago trimestral T${T.t} · ${tri(T.t)}${IA.parcial ? ' (a la fecha)' : ''}`), r('Ingresos del trimestre', IA.Q.ingresos, '', ct('I', mI)),
            ...(IA.estimada ? [r('Renta imponible estimada (8 %)', IA.renta, 's', () => detCalculo('Ingresos × 8 %', 'Opción de renta imponible estimada (Decreto 10-2012, art. 38).', [['Ingresos del trimestre', IA.Q.ingresos], ['Porcentaje', '8 %']], 'Renta imponible estimada', IA.renta))] : [r('(−) Costos y gastos', -IA.Q.egresos, '', ct('E', mI)), r('Utilidad del trimestre', IA.Q.utilidad, 's', () => detCalculo('Ingresos − costos y gastos', '', [['Ingresos del trimestre', IA.Q.ingresos], ['(−) Costos y gastos', -IA.Q.egresos]], 'Utilidad del trimestre', IA.Q.utilidad))]),
            r('ISR 25 %', IA.isr, '', () => detCalculo('Renta × 25 %', '', [['Renta imponible del trimestre', IA.renta], ['Tarifa', '25 %']], 'ISR del trimestre', IA.isr)), r(`(−) ISO acreditable (cuota T${T.t})`, -IA.isoQ, '', dIso), r(`Pago trimestral T${T.t}`, IA.pago, 's', dPago),
            g(`Anual ${f.anio} · ene a ${M3[f.mes - 1].toLowerCase()} · vence ${ddmm(IA.venceAnual)}`), r('Ingresos del año', IA.ingresos, '', ct('I', ym(1))), r('(−) Costos y gastos del año', -IA.egresos, '', ct('E', ym(1))), r('Renta imponible (utilidad del año)', IA.utilidad, 's', () => detCalculo('Ingresos − costos y gastos', '', [['Ingresos del año', IA.ingresos], ['(−) Costos y gastos del año', -IA.egresos]], 'Utilidad del año', IA.utilidad)), r('ISR anual 25 %', IA.anual, '', () => detCalculo('Utilidad × 25 %', '', [['Renta imponible del año', Math.max(0, IA.utilidad)], ['Tarifa', '25 %']], 'ISR anual', IA.anual)),
            ...(T.t > 1 ? [r(`(−) Pagos trimestrales T1–T${T.t - 1} ${IA.previosReg ? '(presentados)' : '(calculados)'}`, -IA.previos, '', () => detCalculo(pl(IA.previosDet.length, 'trimestre', 'trimestres'), '', IA.previosDet, 'Pagos de trimestres anteriores', IA.previos))] : []), r(`(−) Pago trimestral T${T.t}`, -IA.pago, '', dPago), r(`(−) ISO acreditado (de cuotas T1–T${T.t}: ${fmt.monto(IA.isoAnio)})`, -IA.isoUsa, '', () => detCalculo('Hasta el ISR que queda', 'El ISO se acredita solo hasta el ISR anual que falta por pagar.', [[`Cuotas de ISO T1–T${T.t} (${T.t} × ${fmt.monto(IA.isoQ)})`, IA.isoAnio], ['(−) No acreditable', -IA.isoExc]], 'ISO acreditado', IA.isoUsa)),
            r(IA.saldo >= 0 ? 'Saldo estimado de la declaración anual' : 'Saldo a favor estimado (pagos trimestrales de más)', IA.saldo, 's', () => detCalculo('ISR anual − pagos − ISO', '', [['ISR anual 25 %', IA.anual], ['(−) Pagos de trimestres anteriores', -IA.previos], [`(−) Pago trimestral T${T.t}`, -IA.pago], ['(−) ISO acreditado', -IA.isoUsa]], 'Saldo estimado', IA.saldo)),
            ...(IA.isoExc > 0.005 ? [r('ISO no acreditable: se deduce como gasto (art. 11)', IA.isoExc, '', () => detCalculo('Cuotas − acreditado', '', [['Cuotas de ISO del año', IA.isoAnio], ['(−) ISO acreditado', -IA.isoUsa]], 'ISO no acreditable', IA.isoExc))] : [])],
          nota: `${IA.comparativo ? 'Comparativo: el emisor está en el régimen opcional simplificado, este monto no se paga ni suma al total. ' : ''}${IA.parcial ? 'El trimestre y el año están a la fecha. ' : ''}Pago trimestral por ${IA.estimada ? 'renta imponible estimada (8 % de los ingresos)' : 'cierre contable parcial'} (art. 38). En la declaración anual ajusta los gastos no deducibles y las rentas exentas.` });
        }
      }
      if (f.imp.ISO && S) {
        const b = { clave: 'ISO', cls: 'iso', icono: 'ti-heart-handshake', nombre: 'ISO · Impuesto de Solidaridad', sub: 'Trimestral · SAT-1608 · 1 %', pie: `CUOTA T${T.t}` };
        if (S.noAplica || S.error) out.push({ ...b, filas: [], total: 0, error: S.noAplica || S.error });
        else out.push({ ...b, vence: S.vence, total: S.cuota, det: dIso,
          filas: [g(`Base (cierre del año anterior, ${f.anio - 1})`), r('Activo neto total', S.activo, '', () => detCuentas(S.ctas, 'A', '', `${f.anio - 1}-12`, `Saldo de las cuentas de activo al 31/12/${f.anio - 1}, según la contabilidad.`)), r('Ingresos brutos', S.ingresos, '', () => detCuentas(S.ctas, 'I', `${f.anio - 1}-01`, `${f.anio - 1}-12`, `Ingresos contables del año ${f.anio - 1}, por cuenta (sin las partidas de cierre).`)),
            r('1/4 del activo neto', S.b1, '', () => detCalculo('Activo ÷ 4', '', [['Activo neto total', S.activo], ['Entre', '4 trimestres']], '1/4 del activo neto', S.b1)), r('1/4 de los ingresos brutos', S.b2, '', () => detCalculo('Ingresos ÷ 4', '', [['Ingresos brutos', S.ingresos], ['Entre', '4 trimestres']], '1/4 de los ingresos brutos', S.b2)),
            r('Base trimestral: la mayor', S.base, 's', () => detCalculo(S.b1 >= S.b2 ? 'La del activo neto' : 'La de los ingresos', 'Se toma la mayor de las dos (Decreto 73-2008, art. 7).', [['1/4 del activo neto', S.b1], ['1/4 de los ingresos brutos', S.b2]], 'Base trimestral', S.base)),
            g('Determinación'), r('Cuota trimestral (1 % de la base)', S.cuota, '', dIso), r('ISO del año (4 cuotas)', S.anual, '', () => detCalculo('Cuota × 4', '', [['Cuota trimestral', S.cuota], ['Cuotas', '4']], 'ISO del año', S.anual))],
          nota: 'Se paga en 4 cuotas trimestrales y es acreditable al ISR del mismo año. No aplica en los primeros 4 trimestres de operaciones.' });
      }
      // Retenciones efectuadas como agente (a proveedores): en las facturas de compra del mes y en las constancias cargadas.
      if (f.imp.RET && D) {
        const car = D.retCompras || [], tc = (t) => sum(car.filter((x) => x.tipo === t).map((x) => x.monto));
        const isrF = sum(D.compras.map((c) => c.retIsr || 0)), ivaF = sum(D.compras.map((c) => c.retIva || 0)), isrC = tc('ISR'), ivaC = tc('IVA');
        const vIsr = nHabiles(aM, mM, 10), vIva = nHabiles(aM, mM, 15), n = (t) => car.filter((x) => x.tipo === t).length;
        out.push({ clave: 'RET', cls: 'ret', icono: 'ti-receipt-refund', nombre: 'Retenciones efectuadas · compras', sub: 'A proveedores · ISR retenido y RetenIVA', vence: vIsr, pie: 'RETENCIONES A ENTERAR', total: isrF + ivaF + isrC + ivaC, det: () => detCalculo('ISR + IVA', '', [['ISR a enterar', isrF + isrC], ['IVA a enterar', ivaF + ivaC]], 'Retenciones a enterar', isrF + ivaF + isrC + ivaC),
          filas: [g(`ISR retenido · vence ${ddmm(vIsr)}`), r('En facturas de compra del mes', isrF, '', () => detRetFacturas('retIsr')), r(`Constancias cargadas (${n('ISR')})`, isrC, '', () => detRetCargadas('ISR')), r('ISR a enterar', isrF + isrC, 's', () => detCalculo('Facturas + constancias', '', [['En facturas de compra del mes', isrF], ['Constancias cargadas', isrC]], 'ISR a enterar', isrF + isrC)),
            g(`IVA retenido (RetenIVA) · vence ${ddmm(vIva)}`), r('En facturas de compra del mes', ivaF, '', () => detRetFacturas('retIva')), r(`Constancias cargadas (${n('IVA')})`, ivaC, '', () => detRetCargadas('IVA')), r('IVA a enterar', ivaF + ivaC, 's', () => detCalculo('Facturas + constancias', '', [['En facturas de compra del mes', ivaF], ['Constancias cargadas', ivaC]], 'IVA a enterar', ivaF + ivaC))],
          nota: `${D.em?.agente_retencion_iva ? '' : 'El emisor no está registrado como agente de retención del IVA. '}Lo retenido a proveedores no es gasto: se entera a la SAT con su constancia. Las retenciones que te hicieron los clientes se restan en el IVA y en el ISR mensual.` });
      }
      return { bloques: out, V, cerrado, p };
    }
    function cfgL() {
      const B = bloques(), fila = (t, v, tipo) => ({ valores: [t, typeof v === 'number' ? r2(v) : v ?? ''], tipo });
      const filas = [];
      B.bloques.forEach((b) => {
        filas.push({ valores: [`${b.nombre}${b.comparativo ? ' (COMPARATIVO)' : ''}${b.sub ? ` · ${b.sub}` : ''}${b.vence ? ` · vence ${ddmm(b.vence)}` : ''}`], tipo: 'grupo', combinar: true });
        if (b.error) filas.push(fila(b.error, ''));
        b.filas.forEach((x) => filas.push(x.k === 'g' ? fila(x.t.toUpperCase(), '') : fila(x.t, x.v, x.k === 's' ? 'subtotal' : undefined)));
        if (!b.error) filas.push(fila(`${b.pie}${b.pieSub ? ` (${b.pieSub})` : ''}`, b.total, 'total'));
      });
      if (B.bloques.length > 1) filas.push(fila('TOTAL IMPUESTOS DEL PERÍODO (sin comparativos)', sum(B.bloques.filter((b) => !b.comparativo && !b.error).map((b) => b.total)), 'total'));
      return { titulo: `Liquidación de impuestos · ${MES[f.mes - 1]} ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Liquidacion', archivo: `liquidacion_${f.anio}_${String(f.mes).padStart(2, '0')}`, firmas: ['Contador registrado', 'Representante legal'],
        parametros: [`Empresa: ${empresaDe(ctx)}`, `NIT: ${D.em?.nit || '—'}`, `Régimen IVA: ${D.em?.regimen_iva || 'GENERAL (sin registrar)'}`, `ISR: ${D.em?.regimen_isr || 'UTILIDADES'}`, `Impuestos: ${IMP.filter((k) => f.imp[k]).map((k) => NOMBRE[k]).join(', ') || 'ninguno'}`, B.cerrado ? `Período CERRADO por ${B.p.cerrado_por}` : 'Período abierto (cálculo en línea)'],
        columnas: [col('Concepto', 'texto', 70), col('Q', 'monto', 18)], filas, ...B,
        graficas: B.bloques.length ? [G().barras('Impuestos del período (Q)', B.bloques.filter((b) => !b.comparativo && !b.error).map((b) => ({ etiqueta: NOMBRE[b.clave], valor: r2(b.total), texto: q(b.total) }))),
          ...(f.imp.IVA && !B.V.pequeno ? [G().barras('IVA del período (Q)', [['Débito fiscal', B.V.debito_fiscal], ['Crédito fiscal', B.V.credito_fiscal], ['Retenciones', B.V.retenciones_iva], ['Remanente anterior', B.V.remanente_anterior], ['IVA a pagar', B.V.iva_a_pagar]].map(([t, v]) => ({ etiqueta: t, valor: r2(v), texto: q(v) })))] : [])] : [] };
    }
    function columna(b) {
      const m = (v) => (typeof v === 'number' ? fmt.monto(v) : esc(v));
      // Los rubros con valor distinto de cero se pueden abrir para ver qué los integra.
      const abre = (x, v) => x.det && typeof v === 'number' && Math.abs(v) > 0.004;
      const fl = b.filas.map((x, i) => {
        if (x.k === 'g') return `<div class="sl-g">${esc(x.t)}</div>`;
        const cls = `sl-f ${x.k === 's' ? 'sl-s' : ''} ${typeof x.v === 'number' && x.v < 0 ? 'sl-r' : ''}`;
        if (!abre(x, x.v)) return `<div class="${cls}"><span title="${esc(x.t)}">${esc(x.t)}</span><b>${m(x.v)}</b></div>`;
        return `<button type="button" class="${cls} sl-ver" data-det="${b.clave}:${i}" title="${esc(x.t)}: ver el detalle que integra este rubro"><span>${esc(x.t)}</span><em>${esc(x.det().pista)}</em><i class="ti ti-list-search" aria-hidden="true"></i><b>${m(x.v)}</b></button>`;
      }).join('');
      return `<article class="sl-col sl-${b.cls}${b.comparativo ? ' sl-es-comp' : ''}"><header><span class="sl-ic"><i class="ti ${b.icono}" aria-hidden="true"></i></span><div><b>${esc(b.nombre)}${b.comparativo ? ' <span class="sl-comp">Comparativo</span>' : ''}</b><small>${esc(b.sub || '')}</small></div>${b.vence ? `<div class="sl-vence">Vence<b>${ddmm(b.vence)}</b></div>` : ''}</header>
        <div class="sl-lin">${b.opcion ? `<div class="sl-opc">${[['CIERRE', 'Cierre contable parcial'], ['ESTIMADA', 'Renta estimada 8 %']].map(([v, t]) => `<button type="button" data-opcion="${v}" class="${f.opcionIsr === v ? 'on' : ''}">${t}</button>`).join('')}</div>` : ''}
          ${b.error ? `<p class="sl-aviso"><i class="ti ti-info-circle" aria-hidden="true"></i> ${esc(b.error)}</p>` : fl}${b.nota ? `<p class="sl-nota">${esc(b.nota)}</p>` : ''}</div>
        ${b.error ? '' : `<footer><span>${esc(b.pie)}${b.pieSub ? `<small>${esc(b.pieSub)}</small>` : ''}</span>${abre(b, b.total) ? `<button type="button" class="sl-ver" data-det="${b.clave}:T" title="Ver el detalle que integra este rubro"><i class="ti ti-list-search" aria-hidden="true"></i><b>${q(b.total)}</b></button>` : `<b>${q(b.total)}</b>`}</footer>`}</article>`;
    }
    function pintar() {
      const c = vista = cfgL(), V = c.V, termino = finMes(f.anio, f.mes) < fmt.hoy(), bs = c.bloques, de = (k) => bs.find((b) => b.clave === k);
      // Los indicadores abren el mismo detalle que su columna.
      const per = `${MES[f.mes - 1]} ${f.anio}`, dB = (t, b) => (b.det && Math.abs(num(b.total)) > 0.004 ? aDet(t, per, b.det, b.total) : null), pagan = bs.filter((b) => !b.comparativo && !b.error);
      const kp = (t, b, cls = '') => `<div class="ec-kpi ${cls}"${DT().attr(dB(t, b))}><small>${t}</small><b>${q(b.total)}</b>${b.vence ? `<em>vence ${ddmm(b.vence)}</em>` : ''}</div>`;
      const kpis = [f.imp.IVA && !V.pequeno ? `<div class="ec-kpi"${DT().attr(Math.abs(V.remanente_anterior) > 0.004 ? aDet('Remanente meses anteriores', per, detRemanente, V.remanente_anterior) : null)}><small>Remanente meses anteriores</small><b>${q(V.remanente_anterior)}</b></div>` : '',
        de('IVA') ? kp(`IVA a pagar · ${MES[f.mes - 1].toLowerCase()}`, de('IVA'), de('IVA').total > 0 ? 'ec-alerta' : 'ec-fin') : '',
        de('ISRM') ? kp(`ISR mensual · ${MES[f.mes - 1].toLowerCase()}${de('ISRM').comparativo ? ' (comparativo)' : ''}`, de('ISRM'), de('ISRM').comparativo ? 'sl-k-comp' : '') : '',
        de('ISRA') && !de('ISRA').error ? kp(`ISR anual · pago T${T.t}${T.isra?.parcial ? ' a la fecha' : ''}${de('ISRA').comparativo ? ' (comparativo)' : ''}`, de('ISRA'), de('ISRA').comparativo ? 'sl-k-comp' : '') : '',
        de('ISO') && !de('ISO').error ? kp(`ISO cuota T${T.t}`, de('ISO')) : '',
        de('RET') ? kp('Retenciones a enterar', de('RET')) : '',
        bs.filter((b) => !b.comparativo && !b.error).length > 1 ? `<div class="ec-kpi sl-total"${DT().attr(CT().detTabla('Total impuestos del período', ['Impuesto', '$Valor'], pagan.map((b) => ({ valores: [NOMBRE[b.clave], r2(b.total)], det: dB(b.nombre, b) })), { sub: per }))}><small>Total impuestos del período</small><b>${q(sum(bs.filter((b) => !b.comparativo && !b.error).map((b) => b.total)))}</b><em>${bs.filter((b) => !b.comparativo && !b.error).map((b) => NOMBRE[b.clave]).join(' + ')}</em></div>` : ''].filter(Boolean);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico sl-form">
        <section class="pr-cab"><div class="pr-id"><small>Período fiscal</small><b>${MES[f.mes - 1]} ${f.anio}</b>${marca(c.cerrado ? 'PRESENTADA' : 'PENDIENTE').replace(/>[^<]+</, `>${c.cerrado ? 'CERRADO' : c.p?.estado === 'REABIERTO' ? 'REABIERTO' : 'ABIERTO'}<`)}</div>
          <div class="pr-datos"><span><small>NIT</small>${esc(D.em?.nit || 'Registra los Datos del emisor')}</span><span><small>Régimen IVA</small>${esc(D.em?.regimen_iva || '—')}</span><span><small>Régimen ISR</small>${esc(D.em?.regimen_isr || '—')}</span><span><small>Documentos</small>${V.documentos_venta ?? '—'} de venta · ${V.documentos_compra ?? '—'} de compra</span>${c.cerrado ? `<span><small>Cerró</small>${esc(c.p.cerrado_por || '')} · ${esc(new Date(c.p.cerrado_en).toLocaleString('es-GT'))}</span>` : ''}${c.p?.motivo_reapertura ? `<span class="pc-rojo"><small>Reapertura</small>${esc(c.p.motivo_reapertura)}</span>` : ''}</div>
          <div class="pr-acc"><div class="sat-meses">${M3.map((m, i) => { const p = periodos.find((x) => x.anio === f.anio && x.mes === i + 1); return `<button type="button" data-mes="${i + 1}" class="${i + 1 === f.mes ? 'actual' : ''} ${p?.estado === 'CERRADO' ? 'cerrado' : ''}" title="${p?.estado === 'CERRADO' ? `Cerrado · IVA ${q(p.iva_a_pagar)}` : 'Abierto'}">${m}${p?.estado === 'CERRADO' ? ' <i class="ti ti-lock"></i>' : ''}</button>`; }).join('')}</div>
            ${ctx.admin && !c.cerrado && termino ? '<button type="button" class="boton primario-sm" data-accion="cerrar"><i class="ti ti-lock" aria-hidden="true"></i> Cerrar período</button>' : ''}${c.cerrado && window.FIN.esSuperAdmin() ? '<button type="button" class="boton secundario-sm" data-accion="reabrir"><i class="ti ti-lock-open" aria-hidden="true"></i> Reabrir</button>' : ''}</div></section>
        ${kpis.length ? `<div class="ec-kpis sl-kpis" style="--n:${kpis.length}">${kpis.join('')}</div>` : ''}
        ${bs.length ? `<section class="sl-cols" style="--n:${bs.length}">${bs.map(columna).join('')}</section>` : '<p class="vacio sl-vacio">Marca al menos un impuesto en «Impuestos a calcular».</p>'}
        <p class="pr-guia sl-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Cálculo de referencia para Declaraguate según el régimen del emisor; el ISR anual y el ISO salen de la contabilidad; el ISR mensual, de las facturas del mes. Lo marcado «Comparativo» es del otro régimen y no suma al total. Al cerrar el período se guarda la liquidación del IVA y se bloquean las facturas, notas y compras del mes.</p></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function verDetalle(ref, boton) {
      const [clave, i] = ref.split(':'), b = vista.bloques.find((x) => x.clave === clave), x = i === 'T' ? { t: b.pie, v: b.total, det: b.det } : b?.filas[Number(i)];
      if (x?.det) abrirDetalle({ ctx, f, em: D.em, impuesto: b.nombre, rubro: x.t, v: x.v, det: x.det, cerrado: vista.cerrado && clave === 'IVA', archivo: 'liquidacion', boton });
    }
    function graficas() {
      const c = cfgL(); if (!c.graficas.length) return window.FIN.aviso('Marca al menos un impuesto');
      const m = document.createElement('div'); m.className = 'sl-modal';
      m.innerHTML = `<div class="sl-modal-c" role="dialog" aria-label="Gráficas"><header><b><i class="ti ti-chart-bar" aria-hidden="true"></i> ${esc(c.titulo)}</b><button type="button" class="boton secundario-sm" data-cerrar>Cerrar</button></header><div class="sl-modal-g">${c.graficas.join('')}</div></div>`;
      const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); }, tecla = (e) => { if (e.key === 'Escape') cerrar(); };
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-cerrar]')) cerrar(); });
      document.addEventListener('keydown', tecla); document.body.appendChild(m);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['anio', 'mes'].includes(e.target.name)) { f[e.target.name] = Number(e.target.value) || f[e.target.name]; return cargar(); } });
    cont.addEventListener('click', async (e) => {
      const vd = e.target.closest('[data-det]'); if (vd) return verDetalle(vd.dataset.det, vd);
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfgL(), ex.dataset.exp);
      const bi = e.target.closest('[data-imp]'); if (bi) { f.imp[bi.dataset.imp] = !f.imp[bi.dataset.imp]; try { localStorage.setItem('sat-liq-imp', JSON.stringify(f.imp)); } catch { /* sin almacenamiento */ } return cargar(); }
      const bo = e.target.closest('[data-opcion]'); if (bo) { if (f.opcionIsr === bo.dataset.opcion) return; f.opcionIsr = bo.dataset.opcion; T = await rentaYSolidaridad(); return pintar(); }
      const bm = e.target.closest('[data-mes]'); if (bm) { f.mes = Number(bm.dataset.mes); return cargar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'graficas') return graficas();
      if (a === 'retenciones') { try { sessionStorage.setItem('sat-retenciones', JSON.stringify({ anio: f.anio, mes: f.mes })); } catch { /* sin almacenamiento */ } location.hash = '#/sat/retenciones-periodo'; return; }
      if (a === 'cerrar') { if (!confirm(`¿Cerrar el período fiscal ${MES[f.mes - 1]} ${f.anio}?\n\nIVA a pagar ${q(L.iva_a_pagar)} · remanente ${q(L.remanente_siguiente)}.\nYa no se podrán modificar las facturas, notas y compras del mes.`)) return;
        const { error } = await sb.rpc('cerrar_periodo_fiscal', { p_localidad: ctx.sel.loc, p_anio: f.anio, p_mes: f.mes, p_datos: L }); if (error) return window.FIN.aviso(window.UI.traducirError(error)); window.FIN.aviso('Período fiscal cerrado'); return cargar(); }
      if (a === 'reabrir') { const m = prompt('Motivo de la reapertura (por ejemplo, rectificación de la declaración):'); if (!m) return; const { error } = await sb.rpc('reabrir_periodo_fiscal', { p_id: actual().id, p_motivo: m }); if (error) return window.FIN.aviso(window.UI.traducirError(error)); return cargar(); }
    });
    iniciar();
  };

  // ===================== Retenciones del período =====================
  // Retenciones de compras (efectuadas a proveedores, por período de presentación) y de ventas (recibidas de clientes)
  // del mes fiscal, con lo que se entera a la SAT y lo que se acredita en la liquidación. Se pueden adjuntar y cargar
  // desde un archivo (Excel o CSV de la SAT) a sat_retenciones_cargadas (script 512); cada archivo se revierte completo.
  const nrm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
  const soloDig = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const COLS_RET = [
    ['constancia', /constancia|correlativo/], ['nitAgente', /nit .*(agente|retenedor)|(agente|retenedor).* nit/], ['nomAgente', /(nombre|razon).*(agente|retenedor)|^(agente|retenedor)/],
    ['nitRet', /nit .*(retenido|proveedor|contribuyente|vendedor|emisor|beneficiario)|(retenido|proveedor).* nit/], ['nomRet', /(nombre|razon).*(retenido|proveedor|contribuyente|vendedor|emisor|beneficiario)|^(retenido|proveedor)/],
    ['autorizacion', /autorizacion/], ['serie', /serie/], ['numero', /(numero|no|num) .*(factura|documento|dte)|^(factura|documento|dte)( numero)?$/],
    ['monto', /(monto|valor|total|importe) .*(retenid|retencion)|^(retenido|retencion|iva retenido|isr retenido|monto retenido)$/],
    ['base', /(monto|valor|total|importe) .*(factura|documento|base|gravad|operacion)|^base|^gravad|^total factura/], ['porcentaje', /porcentaje|%|tasa/],
    ['tipo', /impuesto|tipo .*retencion|^tipo$/], ['estado', /estado/], ['fecha', /fecha/], ['nit', /^nit$|^nit /], ['nombre', /^nombre|razon social|^cliente|^proveedor/]
  ];
  const numCel = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0);
  function fechaCel(v, X) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === 'number') { const d = X.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null; }
    const m = String(v).trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const i = String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})/); return i ? i[0] : null;
  }
  // Lee el archivo y devuelve una fila por constancia con su sentido (por el NIT de la empresa) e impuesto, si se pueden saber.
  async function leerRetenciones(file, nitPropio) {
    const X = await window.CARGA_SAT.libreria(), bytes = await file.arrayBuffer();
    let libro;
    if (/\.(csv|txt)$/i.test(file.name)) { let t = new TextDecoder('utf-8').decode(bytes); if (t.includes('�')) t = new TextDecoder('windows-1252').decode(bytes); libro = X.read(t.replace(/^﻿/, ''), { type: 'string', raw: true }); } // CSV: textos tal cual (fechas dd/mm/aaaa)
    else libro = X.read(bytes, { type: 'array', cellDates: true });
    const out = [];
    libro.SheetNames.forEach((nombreHoja) => {
      const filas = X.utils.sheet_to_json(libro.Sheets[nombreHoja], { header: 1, raw: true, defval: null, blankrows: false });
      const mapear = (r) => { const usados = new Set(); return r.map((c) => { const n = nrm(c); if (!n) return null; const m = COLS_RET.find(([k, re]) => !usados.has(k) && re.test(n)); if (m) usados.add(m[0]); return m ? m[0] : null; }); };
      const fi = filas.slice(0, 30).findIndex((r) => { const m = mapear(r); return m.includes('monto') && m.filter(Boolean).length >= 3; });
      if (fi < 0) return;
      const enc = filas[fi], mapa = mapear(enc), hojaTipo = /isr/.test(nrm(nombreHoja)) ? 'ISR' : /iva/.test(nrm(nombreHoja)) ? 'IVA' : '';
      const encMonto = nrm(enc[mapa.indexOf('monto')]);
      filas.slice(fi + 1).forEach((r) => {
        const x = {}; mapa.forEach((k, i) => { if (k) x[k] = r[i]; });
        const monto = Math.abs(numCel(x.monto));
        if (!(monto > 0) || /anulad/i.test(String(x.estado || ''))) return;
        const tTxt = `${x.tipo || ''}`.toUpperCase(), tipo = /ISR|RENTA/.test(tTxt) ? 'ISR' : /IVA|VALOR AGREGADO/.test(tTxt) ? 'IVA' : /isr/.test(encMonto) ? 'ISR' : /iva/.test(encMonto) ? 'IVA' : hojaTipo;
        const nA = nitN(x.nitAgente), nR = nitN(x.nitRet), propio = nitN(nitPropio);
        const sentido = propio && nA === propio ? 'COMPRAS' : propio && nR === propio ? 'VENTAS' : '';
        const contra = sentido === 'VENTAS' ? { nit: x.nitAgente, nombre: x.nomAgente } : sentido === 'COMPRAS' ? { nit: x.nitRet, nombre: x.nomRet } : { nit: x.nit || x.nitRet || x.nitAgente, nombre: x.nombre || x.nomRet || x.nomAgente };
        out.push({ sentido, tipo, constancia: String(x.constancia ?? '').trim(), fecha: fechaCel(x.fecha, X), nit: String(contra.nit ?? '').trim(), nombre: String(contra.nombre ?? '').trim(),
          serie: String(x.serie ?? '').trim(), numero: String(x.numero ?? '').trim(), autorizacion: String(x.autorizacion ?? '').trim(), base: Math.abs(numCel(x.base)), porcentaje: x.porcentaje == null ? null : numCel(x.porcentaje), monto });
      });
    });
    if (!out.length) throw new Error('No se encontraron retenciones en el archivo: debe tener una columna con el monto retenido y otras como constancia, fecha o NIT.');
    return out;
  }
  // ---------- Constancias en PDF (o foto) ----------
  // Cada hoja con un monto retenido es una constancia. Los datos se buscan por su rótulo (con o sin tilde, «No.»/«Número»,
  // «Agente de retención»/«Retenedor», «Retenido»/«Proveedor»/«Contribuyente»…); lo que no se encuentre queda en blanco
  // para completarlo en la revisión. El sentido sale del NIT de la empresa: agente → compras; retenido → ventas.
  const docsTxt = (det) => (Array.isArray(det) && det.length > 1 ? `${det.length} ${det[0].doc === 'LIQUIDACION' ? 'liquidaciones' : 'documentos'}` : '');
  const tablaDetalle = (det) => {
    const m = (v) => `<td class="num">${fmt.monto(v)}</td>`, e = esc;
    const fd = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
    const tb = det.reduce((a, d) => a + Number(d.base || 0), 0), tr = det.reduce((a, d) => a + Number(d.monto || 0), 0);
    return `<table class="sr-mini"><thead><tr><th>Serie</th><th>${det[0]?.doc === 'LIQUIDACION' ? 'Liquidación' : 'Documento'}</th><th>Fecha</th><th class="num">Tarifa</th><th class="num">Importe</th><th class="num">Retención</th></tr></thead>
      <tbody>${det.map((d) => `<tr><td>${e(d.serie)}</td><td>${e(d.numero)}</td><td>${fd(d.fecha)}</td><td class="num">${d.porcentaje != null ? `${d.porcentaje} %` : ''}</td>${m(d.base)}${m(d.monto)}</tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="4">Total · ${det.length}</td>${m(tb)}${m(tr)}</tr></tfoot></table>`;
  };
  const SIN = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const montoTxt = (s) => { const t = String(s || '').replace(/[^\d.,]/g, ''); if (!t) return null; const n = Number(/,\d{2}$/.test(t) && !/\.\d{2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
  const montosDe = (l) => [...String(l).replace(/\d{1,2}(?:\.\d+)?\s*%/g, ' ').matchAll(/(?:Q|US\$|\$)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?![\d/-])/g)].map((m) => montoTxt(m[1])).filter((n) => n != null);
  // Montos con forma de dinero (Q, o con centavos); los números largos sin decimales (constancias, autorizaciones) no cuentan.
  const dinero = (l) => [...String(l).replace(/\d{1,2}(?:\.\d+)?\s*%/g, ' ').matchAll(/(Q|US\$|\$)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?![\d/-])/g)]
    .filter((m) => m[1] || /[.,]\d{2}$/.test(m[2])).map((m) => montoTxt(m[2])).filter((n) => n != null);
  function constanciaDeTexto(texto, nitPropio, nombreArchivo) {
    const U = SIN(texto).replace(/N\.\s?I\.\s?T\.?/g, 'NIT'), L = U.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const FECHA = /\d{4}-\d{2}-\d{2}|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/;
    // Valor de un rótulo: lo que sigue en el renglón o, si está vacío, el renglón siguiente (o el anterior, en tablas centradas).
    const valor = (re, forma, atras) => { for (let i = 0; i < L.length; i++) { const m = L[i].match(re); if (!m) continue; const resto = L[i].slice(m.index + m[0].length).replace(/^[\s:#.-]+/, '');
      const v = (resto.match(forma) || (L[i + 1] || '').match(forma) || (atras ? (L[i - 1] || '').match(forma) : null) || [])[0]; if (v) return v.trim(); } return ''; };
    const x = { pdf: true, texto };
    // Secciones: «Identificación del agente retenedor», «… del contribuyente retenido / proveedor», «Detalle».
    const titulo = (l) => !/\d/.test(l) && l.length < 80;
    // «El suscrito agente retenedor efectuó retención a:» abre la sección del RETENIDO (se revisa antes que «agente»).
    const secDe = (l) => (/RETENCION A\b|EFECTUO (LA )?RETENCION|SE (LE )?RETUVO|RETENIDO|PROVEEDOR|BENEFICIARIO|SUJETO|VENDEDOR|EMISOR DE LA FACTURA/.test(l) ? 'RETENIDO' : /AGENTE|RETENEDOR|QUIEN RETIENE/.test(l) ? 'AGENTE' : /DETALLE|DOCUMENTO|FACTURA|LIQUIDACION/.test(l) ? 'DOC' : '');
    let sec = ''; const secs = L.map((l) => { if (titulo(l) && /IDENTIFICACION|DATOS|DETALLE|INFORMACION|SUSCRITO|EFECTUO|RETENCION A\b/.test(l)) sec = secDe(l) || sec; return sec; });
    const enc = L.find((l) => /CONSTANCIA/.test(l) && /RETEN/.test(l)) || '';
    const todo = (enc + ' ' + U);
    x.tipo = /RENTA|\bISR\b|RETENISR/.test(enc) ? 'ISR' : /VALOR AGREGADO|\bIVA\b|RETENIVA/.test(enc) ? 'IVA' : /RENTA|\bISR\b/.test(todo) && !/\bIVA\b|VALOR AGREGADO/.test(todo) ? 'ISR' : /\bIVA\b|VALOR AGREGADO|TARJETAS DE CREDITO|IMPORTE NETO DEL BIEN/.test(todo) ? 'IVA' : '';
    x.constancia = valor(/(?:NO\.?|NUMERO|NUM\.?|CORRELATIVO)\s*(?:DE\s*(?:LA\s*)?)?CONSTANCIA(?:\s*DE\s*RETENCION)?|CONSTANCIA\s*(?:NO\.?|NUMERO|#)/, /\b(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{3,40}\b/, true)
      || valor(/NUMERO DE AUTORIZACION|AUTORIZACION/, /[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/)
      || (() => { // «Número de / Constancia» en dos renglones, con el número centrado entre ambos.
        for (let i = 0; i < L.length; i++) {
          if (!/(NUMERO|NO\.?) DE$|^CONSTANCIA$|(NUMERO|NO\.?) DE\s*CONSTANCIA/.test(L[i])) continue;
          for (const k of [i, i + 1, i - 1, i + 2]) { const m = (L[k] || '').replace(/\bNIT\b.*$/, '').match(/(?:^|\s)(\d{8,20})(?:\s|$)/); if (m) return m[1]; }
        }
        return ''; })()
      || (String(nombreArchivo || '').match(/\d{8,}/) || [''])[0];
    // Fecha en columnas «Día | Mes | Año» con los números en el renglón siguiente.
    const dma = (() => { const i = L.findIndex((l) => /\bDIA\b.*\bMES\b.*\bANO\b/.test(l)); if (i < 0) return '';
      for (const k of [i + 1, i + 2]) { const m = (L[k] || '').match(/\b(\d{1,2})\s+(\d{1,2})\s+(\d{4})\b/); if (m) return `${m[1]}/${m[2]}/${m[3]}`; } return ''; })();
    const f = dma || valor(/FECHA\s*(?:DE\s*)?(?:EMISION|LA CONSTANCIA|CONSTANCIA|RETENCION|CERTIFICACION)?(?:\s*DE\s*LA\s*CONSTANCIA)?/, FECHA, true) || (U.match(FECHA) || [])[0];
    x.fecha = f ? fechaCel(f, {}) : null;
    // NIT: en el renglón del rótulo o, si el rótulo «NIT» quedó solo, en el renglón vecino. Su papel sale del rótulo o de la sección.
    const papel = (t) => (/AGENTE|RETENEDOR|QUIEN RETIENE/.test(t) ? 'AGENTE' : /RETENIDO|PROVEEDOR|VENDEDOR|BENEFICIARIO|SUJETO/.test(t) ? 'RETENIDO' : '');
    const NITV = /([0-9]{3,12}\s?-?\s?[0-9K])(?![0-9])/;
    const nits = [];
    L.forEach((l, i) => {
      let hubo = false;
      for (const m of l.matchAll(/\bNIT\b[^0-9]{0,40}?([0-9]{3,12}\s?-?\s?[0-9K])(?![0-9])/g)) { hubo = true; nits.push({ i, nit: nitN(m[1]), rol: papel(l.slice(0, m.index)) || secs[i] || papel(L[i - 1] || '') }); }
      if (!hubo && /\bNIT\b/.test(l)) { const j = [i + 1, i - 1].find((k) => L[k] && !/\bNIT\b/.test(L[k]) && NITV.test(L[k].replace(FECHA, ''))); if (j != null) nits.push({ i: j, nit: nitN(L[j].replace(FECHA, '').match(NITV)[1]), rol: papel(l) || secs[i] || (secs[i] ? '' : papel(L[i - 1] || '')) }); }
    });
    const propio = nitN(nitPropio), mio = nits.find((n) => propio && n.nit === propio), otro = nits.find((n) => n.nit && n.nit !== propio && (mio || n.rol !== 'RETENIDO')) || nits.find((n) => n.nit && n.nit !== propio);
    // Ningún NIT de la constancia es el de la empresa: es de otra empresa (se avisa y no se carga sin revisarla).
    x.ajena = !!(propio && nits.length && !mio);
    x.nitRetenido = (nits.find((n) => n.rol === 'RETENIDO') || {}).nit || '';
    const rolOtro = otro?.rol || '', rolMio = mio?.rol || (rolOtro === 'AGENTE' ? 'RETENIDO' : rolOtro === 'RETENIDO' ? 'AGENTE' : '');
    x.sentido = rolMio === 'AGENTE' ? 'COMPRAS' : rolMio === 'RETENIDO' ? 'VENTAS' : !mio && rolOtro === 'AGENTE' ? 'VENTAS' : !mio && rolOtro === 'RETENIDO' ? 'COMPRAS' : '';
    x.nit = otro?.nit || '';
    if (otro) { // Nombre: «Nombre / Razón social / Contribuyente» en el renglón del NIT o vecinos (nombres de dos renglones incluidos).
      const ROT = /(?:NOMBRE|RAZON SOCIAL|CONTRIBUYENTE|DENOMINACION)[^:A-Z0-9]*:?\s*/;
      const limpio = (t) => t.replace(/\bNIT\b.*$/, '').replace(/[^A-Z0-9 ,.&'()-]/g, ' ').replace(/\s+/g, ' ').trim();
      const letras = (t) => t && !/\d{3,}|\bNIT\b|IDENTIFICACION|TIPO AGENTE|UNIDAD|:/.test(t) && /[A-Z]{3,}/.test(t);
      let nom = '';
      for (const k of [otro.i, otro.i - 1, otro.i + 1]) { const l = L[k] || '', m = l.match(ROT); if (!m) continue; nom = limpio(l.slice(m.index + m[0].length));
        if (/RAZON|DENOMINACION|NOMBRE/.test(nom)) nom = letras(L[k + 1]) ? limpio(L[k + 1].replace(/^\d[\d-]*K?\s+/, '')) : '';
        if (!nom || nom.length < 4) { const pre = letras(L[k - 1]) && secs[k - 1] === secs[k] && !ROT.test(L[k - 1]) ? limpio(L[k - 1]) : '', pos = letras(L[k + 1]) ? limpio(L[k + 1]) : ''; nom = [pre, nom, pos].filter(Boolean).join(' '); }
        else if (letras(L[k + 1]) && !ROT.test(L[k + 1]) && !/TIPO|UNIDAD/.test(L[k + 1])) nom += ' ' + limpio(L[k + 1]);
        break; }
      x.nombre = nom.trim().slice(0, 150);
    }
    x.autorizacion = (L.filter((l) => /FACTURA|DOCUMENTO|DTE|AUTORIZACION/.test(l)).join(' ').match(/[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/) || [''])[0];
    x.serie = valor(/\bSERIE(?:\s*DE\s*(?:LA\s*)?(?:FACTURA|DOCUMENTO))?/, /\b[A-Z0-9]{1,12}\b/);
    x.numero = valor(/(?:NO\.?|NUMERO)\s*(?:DE\s*(?:LA\s*)?)?(?:FACTURA|DOCUMENTO|DTE|LIQUIDACION)|(?:FACTURA|DOCUMENTO|LIQUIDACION)\s*(?:DTE\s*)?(?:NO\.?|NUMERO|#)/, /\d{1,20}/);
    if (x.serie === x.constancia || /^(DE|LA|NO)$/.test(x.serie)) x.serie = '';
    // Detalle de retenciones: un renglón por documento (serie opcional, número, fecha y grupos «tarifa · importe · retención»).
    const DOCR = /^(?:([A-Z][A-Z0-9-]{0,11})\s+)?(\d{3,20})\s+(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\s+(.*%.*)$/;
    x.detalle = L.map((l) => {
      const m = l.match(DOCR); if (!m) return null;
      const grupos = [...m[4].matchAll(/(\d{1,3}(?:\.\d+)?)\s*%\s+(?:Q\s*)?([\d,]+\.\d{2})\s+(?:Q\s*)?([\d,]+\.\d{2})/g)].map((g) => ({ p: Number(g[1]), b: montoTxt(g[2]), r: montoTxt(g[3]) }));
      const con = grupos.filter((g) => g.r > 0 || g.b > 0); if (!con.length) return null;
      return { doc: /LIQUIDACION/.test(U) ? 'LIQUIDACION' : 'DOCUMENTO', serie: m[1] || '', numero: m[2], fecha: fechaCel(m[3], {}), porcentaje: con.find((g) => g.r > 0)?.p ?? con[0].p, base: r2(con.reduce((a, g) => a + g.b, 0)), monto: r2(con.reduce((a, g) => a + g.r, 0)) };
    }).filter(Boolean);
    // Resumen: renglón con porcentaje y dos montos (base y retención) que no es del detalle; TOTAL: el total retenido (el mayor del renglón).
    const det = L.map((l) => ({ l, ms: dinero(l.replace(FECHA, '')) })).filter((d) => /%/.test(d.l) && d.ms.length >= 2 && !DOCR.test(d.l));
    const totalRet = (() => { for (let i = 0; i < L.length; i++) { if (!/^TOTAL\b/.test(L[i]) || /FACTURA|DOCUMENTO|VENTA|COMPRA|IMPORTE|BIEN/.test(L[i])) continue; const ms = dinero(L[i]); const v = ms.length ? Math.max(...ms) : dinero(L[i + 1] || '')[0]; if (v != null) return v; } return null; })();
    const dSum = (k) => (x.detalle.length ? x.detalle.reduce((a, d) => a + d[k], 0) : null);
    const ultimo = (res, ex) => { for (const re of res) for (let i = 0; i < L.length; i++) {
      if (!re.test(L[i]) || (ex && ex.test(L[i])) || /\bNIT\b|DATOS|NOMBRE/.test(L[i])) continue;
      const ms = dinero(L[i].replace(FECHA, '')); const v = ms.length ? ms[ms.length - 1] : /\bNIT\b/.test(L[i + 1] || '') ? null : dinero(L[i + 1] || '')[0];
      if (v != null) return v; } return null; };
    x.monto = totalRet ?? (det.length ? det.reduce((a, d) => a + d.ms[d.ms.length - 1], 0) : null) ?? dSum('monto')
      ?? ultimo([/(TOTAL|MONTO|VALOR|IMPORTE|IMPUESTO)\s*(DE LA\s*)?(RETENID|RETENCION)/, /RETENIDO|A RETENER|RETENCION/], /%|PORCENTAJE|TASA/) ?? 0;
    x.base = (det.length ? det.reduce((a, d) => a + d.ms[d.ms.length - 2], 0) : null) ?? dSum('base')
      ?? ultimo([/BASE|IMPORTE NETO|(MONTO|VALOR|TOTAL|IMPORTE)\s*(TOTAL\s*)?(DE\s*(LA\s*)?)?(FACTURA|DOCUMENTO|OPERACION|COMPRA|VENTA|BIEN)|GRAVAD/], /RETENID|RETENCION|%/) ?? 0;
    const pct = ((det[0]?.l || (x.detalle[0] ? `${x.detalle[0].porcentaje}%` : '') || U).match(/(\d{1,2}(?:\.\d+)?)\s*%/) || [])[1];
    x.porcentaje = pct ? Number(pct) : null;
    x.monto = Math.abs(r2(x.monto)); x.base = Math.abs(r2(x.base));
    if (x.base && x.monto > x.base) x.monto = 0; // un retenido mayor que la base es un número mal leído
    // Un solo documento en el detalle: es la factura de la constancia. Si el detalle no cuadra con el total, se avisa en la revisión.
    if (/^(LIQUIDACION|FECHA|NUMERO|TARIFA|DOCUMENTO|FACTURA|IMPORTE|RETENCION)$/.test(x.serie)) x.serie = '';
    if (x.detalle.length > 1) { x.serie = ''; x.numero = ''; } // varios documentos: van en el detalle
    if (x.detalle.length === 1 && !x.numero) { x.serie = x.serie || x.detalle[0].serie; x.numero = x.detalle[0].numero; }
    x.detalleDif = x.detalle.length && x.monto ? r2(dSum('monto') - x.monto) : 0;
    // Constancia anulada por el agente retenedor: se marca, con la fecha de anulación si el PDF la trae.
    const ANU = (l) => (/\bANULAD[AO]S?\b|\bANULACION\b|\bA ?N ?U ?L ?A ?D ?[AO]\b/.test(l) || /\bANULAD[AO]\b/.test(l.replace(/\s+/g, ''))) && !/(PUEDE|PODRA|DEBERA|SERA)N? (SER )?ANULAD/.test(l);
    const iA = L.findIndex(ANU);
    x.anulada = iA >= 0;
    if (x.anulada) {
      const iF = L.findIndex((l) => /ANULACION|ANULAD[AO]\s+(EL|CON FECHA|EN FECHA)/.test(l));
      let fa = '';
      for (const k of iF >= 0 ? [iF, iF + 1, iF + 2] : [iA]) {
        const l = L[k] || '', m = l.match(FECHA) || l.match(/\b(\d{1,2})\s+(\d{1,2})\s+(\d{4})\b/);
        if (m) { fa = m[1] && m[3] && !m[0].includes('/') && !m[0].includes('-') ? `${m[1]}/${m[2]}/${m[3]}` : m[0]; break; }
      }
      x.fechaAnulacion = fa ? fechaCel(fa, {}) : null;
    }
    x.revisar = ['constancia', 'fecha', 'nit', 'monto'].filter((k) => !x[k]);
    return x;
  }
  // Un PDF puede traer varias constancias (una tras otra) o una constancia en varias hojas: se separan por su encabezado
  // y una hoja sin encabezado se une a la anterior.
  async function leerConstanciasPdf(file, nitPropio, avance) {
    if (!window.LECTOR_FACTURA?.paginas) throw new Error('El lector de PDF no está disponible: actualiza la página.');
    const hojas = await window.LECTOR_FACTURA.paginas(file, avance), partes = [];
    const enc = (t) => SIN(t).split('\n').some((l) => /^\s*(CONSTANCIA\s+(DE\s+)?RETENCION|RETENCION\s+(DEL|DE)\s+(IVA|ISR|IMPUESTO))/.test(l));
    const cerrada = (t) => /\n\s*TOTAL\b/.test('\n' + SIN(t));
    // Hojas de la misma constancia (mismo número) van juntas; una hoja sin número sigue a la anterior.
    let numAnt = '';
    hojas.forEach((t) => {
      const num = enc(t) ? constanciaDeTexto(t, nitPropio, '').constancia : '';
      const nueva = !partes.length || (enc(t) && (num ? num !== numAnt : cerrada(partes[partes.length - 1])));
      if (nueva) partes.push(t); else partes[partes.length - 1] += '\n' + t;
      if (num) numAnt = num;
    });
    const out = partes.map((t) => (/RETEN|ANULAD|ANULACION/.test(SIN(t)) ? constanciaDeTexto(t, nitPropio, partes.length === 1 ? file.name : '') : null)).filter((x) => x && (x.monto > 0 || x.nit || x.anulada));
    if (!out.length) throw new Error(`«${file.name}» no parece una constancia de retención: no se encontró el monto retenido ni el NIT.`);
    return out.map((x) => ({ ...x, archivo: file.name }));
  }
  function verArchivo(url, nombre, tipo, local) {
    document.querySelector('.sr-visor')?.remove();
    const v = document.createElement('div'); v.className = 'sr-visor'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', `Constancia ${nombre || ''}`);
    const img = /^image\//.test(tipo || '');
    v.innerHTML = `<div class="sr-visor-caja"><header><b><i class="ti ti-file-type-pdf" aria-hidden="true"></i> ${esc(nombre || 'Constancia')}</b><span><a class="boton secundario-sm" href="${esc(url)}" target="_blank" rel="noopener"><i class="ti ti-external-link" aria-hidden="true"></i> Abrir aparte</a><button type="button" class="boton secundario-sm" data-cerrar-visor><i class="ti ti-x" aria-hidden="true"></i> Cerrar</button></span></header>` +
      `${img ? `<div class="sr-visor-img"><img src="${esc(url)}" alt="Constancia ${esc(nombre || '')}"></div>` : `<iframe src="${esc(url)}" title="Constancia ${esc(nombre || '')}"></iframe>`}</div>`;
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); if (local) setTimeout(() => URL.revokeObjectURL(url), 60000); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('[data-cerrar-visor]')) cerrar(); });
    document.addEventListener('keydown', tecla); document.body.appendChild(v); v.querySelector('[data-cerrar-visor]').focus();
  }
  const PORTAL_SAT_RET = 'https://portal.sat.gob.gt/portal/';
  window.PANTALLAS['retenciones-periodo'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Retenciones del período', icono: 'ti-receipt-refund', clase: 'bk-movimientos bm-solo cx-rep pr-rep sat-liq sat-liq2 sat-ret', grupo: 'Integraciones SAT · Procesos' });
    const pv = window.PROV.usar(ctx, cont, () => { if (D) pintar(); });
    const { sb } = ctx;
    const h = new Date(); h.setMonth(h.getMonth() - 1);
    const f = { anio: h.getFullYear(), mes: h.getMonth() + 1, tipo: 'TODAS' };
    try { const x = JSON.parse(sessionStorage.getItem('sat-retenciones') || 'null'); if (x) { f.anio = x.anio; f.mes = x.mes; sessionStorage.removeItem('sat-retenciones'); } } catch { /* sin almacenamiento */ }
    let D = null, R = null, lotes = [], rev = null, ocupado = false, A = null, Q = null, seg = 'COMPRAS', segFijo = false, soloRev = false, agrupa = localStorage.getItem('sat-ret-agrupa') === 'si', elegida = ''; // seg: Compras o Ventas · A: a qué facturas se aplicó cada retención · Q: su contabilización
    const pasos = { abrir: false, fechas: false };
    const fechasTxt = () => `${fmt.fechaDia(iniMes(f.anio, f.mes))} - ${fmt.fechaDia(finMes(f.anio, f.mes))}`;
    const ddmm = (d) => d.toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' });
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-receipt-refund'); return; }
      rev = null; pasos.abrir = pasos.fechas = false;
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <div class="campo sat-imp"><span>Tipo de retención</span><div>${['TODAS', 'IVA', 'ISR'].map((k) => `<button type="button" class="sat-chip ${f.tipo === k ? 'on' : ''}" data-tipo="${k}" aria-pressed="${f.tipo === k}">${k === 'TODAS' ? 'IVA e ISR' : k}</button>`).join('')}</div></div>`,
        `<button type="button" class="boton secundario-sm" data-accion="liquidacion"><i class="ti ti-calculator" aria-hidden="true"></i> Liquidación</button>${ctx.admin ? '<button type="button" class="boton secundario-sm" data-accion="contabilizar" title="Partida contable de las constancias aplicadas"><i class="ti ti-notebook" aria-hidden="true"></i> Contabilizar</button>' : ''}${botonesExp}`);
      ctx.pDet.innerHTML = '<p class="vacio">Leyendo las retenciones del período…</p>';
      try {
        D = await datosFiscales(ctx, iniMes(f.anio, f.mes), finMes(f.anio, f.mes));
        lotes = [];
        if (!D.falta512) {
          const r = await sb.from('sat_retenciones_cargadas').select('lote, archivo, sentido, monto, creado_en, creado_por_nombre').eq('localidad_id', ctx.sel.loc).eq('periodo', iniMes(f.anio, f.mes));
          const m = new Map(); (r.data || []).forEach((x) => { const l = m.get(x.lote) || m.set(x.lote, { lote: x.lote, archivo: x.archivo, n: 0, total: 0, compras: 0, ventas: 0, en: x.creado_en, por: x.creado_por_nombre }).get(x.lote); l.n++; l.total += num(x.monto); l[x.sentido === 'COMPRAS' ? 'compras' : 'ventas']++; });
          lotes = [...m.values()];
        }
        await leerAplicacion();
        await leerContabilizacion();
      } catch (e) { return faltaScript(ctx, e); }
      pintar();
    }
    // Aplicación de las retenciones a cuentas por pagar y por cobrar (script 609).
    async function leerAplicacion() {
      A = { falta: false, docs: new Map(), saldos: new Map() };
      const prueba = await sb.from('sat_retencion_documentos').select('id').limit(1);
      if (prueba.error) { A.falta = true; return; }
      const ids = [...(D.retCompras || []), ...D.retenciones.filter((x) => x.cargada)].map((x) => x.id);
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await sb.from('sat_retencion_documentos').select('id, retencion_id, compra_id, factura_id, monto, compras(numero, serie, documento), facturas_venta(numero, serie, numero_dte), factura_venta_pagos(valor)').in('retencion_id', ids.slice(i, i + 200)).order('id');
        if (error) throw error;
        (data || []).forEach((d) => { if (!A.docs.has(d.retencion_id)) A.docs.set(d.retencion_id, []); A.docs.get(d.retencion_id).push(d); });
      }
      const cs = [...new Set([...D.compras.filter((c) => c.retIsr || c.retIva).map((c) => c.id), ...[...A.docs.values()].flat().map((d) => d.compra_id).filter(Boolean)])];
      for (let i = 0; i < cs.length; i += 300) { const { data } = await sb.from('compras_saldo').select('id, retencion_total, retenido, pendiente').in('id', cs.slice(i, i + 300)); (data || []).forEach((c) => A.saldos.set(c.id, c)); }
    }
    const docApl = (d) => (d.compras ? [d.compras.serie, d.compras.documento].filter(Boolean).join('-') || `Compra ${d.compras.numero}` : d.facturas_venta ? [d.facturas_venta.serie, d.facturas_venta.numero_dte].filter(Boolean).join('-') || `Interna ${d.facturas_venta.numero}` : '');
    const docsDe = (x) => (x.cargada ? (A?.docs.get(x.id) || []).map(docApl).join(', ') : '');
    // Estado de la rebaja: { t: texto, c: color, n: explicación, abre: se puede elegir la factura }
    function rebaja(x, sentido) {
      if (!A || A.falta) return null;
      const cxp = sentido === 'COMPRAS', cuenta = cxp ? 'la cuenta por pagar' : 'la cuenta por cobrar';
      if (!x.cargada && !cxp) return { t: 'En recibo', c: '', n: 'Se maneja con su recibo en Facturación/Ventas' };
      const ds = x.cargada ? A.docs.get(x.id) || [] : [];
      if (x.cargada && !ds.length) return { t: 'Por aplicar', c: 'aviso', n: 'No se encontró su factura: elígela para rebajar el saldo', abre: true };
      const comp = [...new Set(x.cargada ? ds.map((d) => d.compra_id) : [x.compraId])].map((i) => A.saldos.get(i)).filter(Boolean);
      const val = cxp ? sum(comp.map((c) => num(c.retenido))) : sum(ds.flatMap((d) => [].concat(d.factura_venta_pagos || [])).map((p) => num(p.valor)));
      const total = cxp ? sum(comp.map((c) => num(c.retencion_total))) : sum(ds.map((d) => num(d.monto)));
      const en = ds.length ? ` · ${ds.map(docApl).join(', ')}` : '';
      if (val < 0.005) return { t: 'Sin rebaja', c: '', n: `La factura ya no tenía saldo o ya tenía rebajada esta retención${en}`, abre: x.cargada };
      return { t: val < total - 0.01 ? 'Parcial' : 'Rebajada', c: val < total - 0.01 ? 'aviso' : 'ok', n: `Rebajó ${fmt.monto(val)} de ${cuenta}${en}`, abre: x.cargada };
    }
    // Ventana para elegir las facturas a las que se aplica una constancia.
    async function abrirAplicar(id, boton) {
      const x = [...(D.retCompras || []), ...D.retenciones].find((y) => y.cargada && y.id === id); if (!x) return;
      const cxp = (D.retCompras || []).includes(x), hechos = A.docs.get(id) || [], sel = new Map(hechos.map((d) => [d.compra_id || d.factura_id, num(d.monto)]));
      let lista = [], texto = '', turno = 0;
      const m = document.createElement('div'); m.className = 'sl-modal';
      m.innerHTML = `<div class="sl-modal-c sl-det sr-aplica" role="dialog" aria-modal="true" aria-label="Aplicar retención">
        <header><div><small>Retención de ${esc(x.tipo)} · ${cxp ? 'cuentas por pagar' : 'cuentas por cobrar'}</small><h3>${esc([x.constancia || 'Sin número', x.nombre].filter(Boolean).join(' · '))}</h3></div><strong>${q(x.monto)}</strong></header>
        <p class="sl-det-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> <span>Marca ${cxp ? 'la compra' : 'la factura'} que rebaja esta retención. Si son varias, reparte el monto. Se muestran ${cxp ? 'las del proveedor' : 'las del cliente'} (NIT ${esc(x.nit || '—')}); busca por número, serie o nombre para ver otras.</span></p>
        <div class="sr-apl-b"><input type="search" data-buscar placeholder="Buscar número, serie, nombre o NIT…" aria-label="Buscar factura"></div>
        <div class="sl-det-t" tabindex="0"></div>
        <footer class="sr-apl-p"><span data-suma></span>${hechos.length ? '<button type="button" class="boton secundario-sm rp-peligro" data-m="quitar">Quitar aplicación</button>' : ''}<button type="button" class="boton secundario-sm" data-m="cerrar">Cancelar</button><button type="button" class="boton primario-sm" data-m="guardar"><i class="ti ti-check" aria-hidden="true"></i> Aplicar</button></footer></div>`;
      const cuerpo = m.querySelector('.sl-det-t'), suma = () => r2(sum([...sel.values()]));
      const pie = () => { const t = suma(), mal = t > r2(x.monto) + 0.005 || t <= 0; m.querySelector('[data-suma]').innerHTML = `Aplicado <b class="${t > r2(x.monto) + 0.005 ? 'pc-rojo' : ''}">${q(t)}</b> de ${q(x.monto)}`; m.querySelector('[data-m=guardar]').disabled = mal; };
      const dibujar = () => { cuerpo.innerHTML = `<table><thead><tr><th></th><th>Factura</th><th>Fecha</th><th>${cxp ? 'Proveedor' : 'Cliente'}</th><th class="num">Total</th><th class="num">Saldo</th><th class="num">Aplicar Q</th></tr></thead><tbody>${lista.map((d) => `<tr><td><input type="checkbox" data-doc="${d.id}" ${sel.has(d.id) ? 'checked' : ''} aria-label="Elegir ${esc(d.doc)}"></td><td title="${esc(d.doc)}">${esc(d.doc)}</td><td>${esc(fmt.fechaDia(d.fecha))}</td><td title="${esc(d.nombre)}">${esc(d.nombre)}</td><td class="num">${d.sim}${fmt.monto(d.total)}</td><td class="num">${d.sim}${fmt.monto(d.saldo)}</td><td class="num">${sel.has(d.id) ? `<input type="number" step="0.01" min="0" data-monto="${d.id}" value="${sel.get(d.id)}" aria-label="Monto a aplicar">` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="sr-vacio">No hay facturas con esos datos. Busca por número o nombre.</td></tr>'}</tbody></table>`; pie(); };
      const leer = async () => {
        const t = ++turno, tabla = cxp ? 'compras_saldo' : 'facturas_venta', campos = cxp ? 'id, numero, serie, documento, fecha_documento, proveedor_nombre, nit, valor_total, pendiente, moneda_id' : 'id, numero, serie, numero_dte, fecha_emision, nombre, nit, total, saldo, moneda_id';
        const consulta = () => { const y = sb.from(tabla).select(campos).eq('localidad_id', ctx.sel.loc); return cxp ? y.eq('estado', 'ACTIVA') : y.neq('estado', 'ANULADA'); };
        const fechaC = cxp ? 'fecha_documento' : 'fecha_emision', nit = nitN(x.nit), b = texto.replace(/[,()%*"\\]/g, ' ').trim();
        cuerpo.innerHTML = '<p class="vacio">Buscando facturas…</p>';
        const partes = [];
        if (sel.size) partes.push(consulta().in('id', [...sel.keys()]));
        if (b) partes.push(consulta().or((cxp ? ['documento', 'serie', 'proveedor_nombre', 'nit'] : ['numero_dte', 'serie', 'nombre', 'nit']).map((c) => `${c}.ilike.%${b}%`).join(',')).order(fechaC, { ascending: false }).limit(100));
        else if (nit) partes.push(consulta().in('nit', [...new Set([x.nit, nit, `${nit.slice(0, -1)}-${nit.slice(-1)}`])]).order(fechaC, { ascending: false }).limit(200));
        const rs = await Promise.all(partes); if (t !== turno) return;
        const mal = rs.find((y) => y.error); if (mal) { cuerpo.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(mal.error))}</p>`; return; }
        const vistos = new Map(); rs.flatMap((y) => y.data || []).forEach((d) => vistos.set(d.id, d));
        lista = [...vistos.values()].map((d) => ({ id: d.id, doc: [d.serie, cxp ? d.documento : d.numero_dte].filter(Boolean).join('-') || `${cxp ? 'Compra' : 'Interna'} ${d.numero}`, fecha: cxp ? d.fecha_documento : diaLocal(d.fecha_emision), nombre: (cxp ? d.proveedor_nombre : d.nombre) || '', total: num(cxp ? d.valor_total : d.total), saldo: num(cxp ? d.pendiente : d.saldo), sim: ctx.moneda(d.moneda_id)?.iso && ctx.moneda(d.moneda_id).iso !== 'GTQ' ? `${ctx.moneda(d.moneda_id).simbolo || '$'} ` : '' }))
          .sort((a, c) => (sel.has(c.id) ? 1 : 0) - (sel.has(a.id) ? 1 : 0) || (c.saldo > 0 ? 1 : 0) - (a.saldo > 0 ? 1 : 0));
        dibujar();
      };
      const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); boton?.isConnected && boton.focus(); }, tecla = (e) => { if (e.key === 'Escape') cerrar(); };
      let espera; m.addEventListener('input', (e) => {
        if (e.target.matches('[data-buscar]')) { texto = e.target.value; clearTimeout(espera); espera = setTimeout(leer, 350); }
        if (e.target.matches('[data-monto]')) { sel.set(Number(e.target.dataset.monto), Math.max(0, r2(Number(e.target.value) || 0))); pie(); }
      });
      m.addEventListener('change', (e) => { if (!e.target.matches('[data-doc]')) return; const k = Number(e.target.dataset.doc); if (e.target.checked) sel.set(k, Math.max(0, r2(x.monto - suma()))); else sel.delete(k); dibujar(); });
      m.addEventListener('click', async (e) => {
        if (e.target === m) return cerrar();
        const a = e.target.closest('[data-m]'); if (!a) return;
        if (a.dataset.m === 'cerrar') return cerrar();
        if (a.dataset.m === 'quitar' && !confirm('¿Quitar la aplicación de esta retención? El saldo de la factura vuelve a como estaba.')) return;
        a.disabled = true;
        const { error } = a.dataset.m === 'quitar' ? await sb.rpc('retencion_quitar', { p_retencion: id }) : await sb.rpc('retencion_aplicar', { p_retencion: id, p_docs: [...sel].filter(([, v]) => v > 0).map(([k, v]) => ({ id: k, monto: v })) });
        if (error) { a.disabled = false; return window.FIN.aviso(window.UI.traducirError(error)); }
        cerrar(); window.FIN.aviso(a.dataset.m === 'quitar' ? 'Aplicación quitada' : 'Retención aplicada'); await cargar();
      });
      document.addEventListener('keydown', tecla); document.body.appendChild(m); m.querySelector('[data-buscar]').focus(); pie(); await leer();
    }
    // Cuenta por pagar o por cobrar de la factura con la retención ya rebajada: cargo, abonos y saldo, renglón por renglón.
    async function abrirCuenta(k, boton) {
      const x = delSeg().find((y) => claveDe(y) === k); if (!x) return;
      const cxp = seg === 'COMPRAS', cuenta = cxp ? 'cuenta por pagar' : 'cuenta por cobrar', ds = x.cargada ? A?.docs.get(x.id) || [] : [];
      const m = document.createElement('div'); m.className = 'sl-modal';
      m.innerHTML = `<div class="sl-modal-c sl-det sr-aplica sr-cuenta" role="dialog" aria-modal="true" aria-label="Aplicación en la ${cuenta}">
        <header><div><small>Retención de ${x.tipo} · aplicación en la ${cuenta}</small><h3>${esc(x.nombre || 'Sin nombre')}</h3></div><strong>${q(x.monto)}</strong></header>
        <div class="sl-det-t" tabindex="0"><p class="vacio">Consultando la ${cuenta}…</p></div>
        <footer class="sr-apl-p"><span data-suma></span><button type="button" class="boton secundario-sm" data-m="cerrar">Cerrar</button></footer></div>`;
      const cuerpo = m.querySelector('.sl-det-t'), pie = m.querySelector('footer');
      let ir = null;
      const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); boton?.isConnected && boton.focus(); }, tecla = (e) => { if (e.key === 'Escape') cerrar(); };
      m.addEventListener('click', (e) => {
        if (e.target === m) return cerrar();
        const a = e.target.closest('[data-m]')?.dataset.m; if (!a) return;
        cerrar();
        if (a === 'aplicar') return abrirAplicar(x.id, boton);
        if (a === 'estado') { try { sessionStorage.setItem('estado-cuenta', JSON.stringify(ir)); } catch { /* sin almacenamiento */ } location.hash = cxp ? '#/compras/cxp-estado' : '#/facturacion/cxc-estado'; }
      });
      document.addEventListener('keydown', tecla); document.body.appendChild(m); m.querySelector('[data-m=cerrar]').focus();
      try {
        const ok = (r) => { if (r.error) throw r.error; return r.data || []; };
        let ids = [...new Set(cxp ? (x.cargada ? ds.map((d) => d.compra_id) : [x.compraId]) : ds.map((d) => d.factura_id))].filter(Boolean);
        if (x.reciboId) ids = [...new Set(ok(await sb.from('factura_venta_pagos').select('factura_id').eq('recibo_id', x.reciboId)).map((p) => p.factura_id))];
        if (!ids.length) {
          cuerpo.innerHTML = `<p class="srm-vacio"><i class="ti ti-link-off" aria-hidden="true"></i>${x.reciboId ? 'El recibo de esta retención no tiene facturas aplicadas.' : A?.falta ? 'Falta ejecutar en Supabase el script 609.' : `Esta retención todavía no rebaja ninguna ${cuenta}: elige su factura para aplicarla.`}</p>`;
          if (x.cargada && ctx.admin && !A?.falta) pie.insertAdjacentHTML('beforeend', '<button type="button" class="boton primario-sm" data-m="aplicar"><i class="ti ti-link" aria-hidden="true"></i> Aplicar a factura</button>');
          return;
        }
        // Renglones: { fecha, tipo, doc, cargo, abono, ret } (ret: es la retención elegida).
        let cs;
        if (cxp) {
          const [c, ab] = await Promise.all([sb.from('compras_saldo').select('*').in('id', ids), sb.from('compra_abonos').select('compra_id, fecha, valor, origen, documento').in('compra_id', ids).order('fecha')]);
          const abonos = ok(ab);
          cs = ok(c).map((d) => {
            const desc = r2(num(d.valor_total) - num(d.neto));
            return { doc: [d.serie, d.documento].filter(Boolean).join('-') || `Compra ${d.numero}`, sub: `Compra No. ${d.numero}`, moneda: d.moneda_id, fecha: d.fecha_documento, vence: d.fecha_vencimiento, saldo: num(d.pendiente), key: d.proveedor_id ? `P${d.proveedor_id}` : `N${(d.nit || '').toUpperCase()}`, tot: num(d.retencion_total),
              movs: [{ fecha: d.fecha_documento, tipo: 'Compra', doc: `Compra No. ${d.numero}`, cargo: num(d.valor_total), abono: 0 }, ...(Math.abs(desc) > 0.004 ? [{ fecha: d.fecha_documento, tipo: 'Notas y descuentos', doc: '', cargo: desc < 0 ? -desc : 0, abono: desc > 0 ? desc : 0 }] : []),
                ...abonos.filter((a) => a.compra_id === d.id).map((a) => ({ fecha: a.fecha, tipo: a.origen === 'RETENCIÓN' ? 'Retención' : a.origen.charAt(0) + a.origen.slice(1).toLowerCase(), doc: a.documento || '', cargo: 0, abono: num(a.valor), ret: a.origen === 'RETENCIÓN' }))] };
          });
        } else {
          const [c, pg, nt] = await Promise.all([sb.from('facturas_venta').select('*').in('id', ids), sb.from('factura_venta_pagos').select('*, recibos_venta(serie, numero, clase)').in('factura_id', ids).order('fecha'), sb.from('notas_venta').select('factura_id, tipo, serie, numero_dte, numero, fecha_emision, valor').in('factura_id', ids).neq('estado', 'ANULADA')]);
          const pagos = ok(pg), notas = ok(nt), misDocs = new Set(ds.map((d) => d.id));
          const codigos = ok(c).filter((d) => !d.cliente_id && d.cliente_codigo != null).map((d) => d.cliente_codigo);
          const cli = codigos.length ? ok(await sb.from('clientes').select('id, codigo').eq('localidad_id', ctx.sel.loc).in('codigo', codigos)) : [];
          cs = ok(c).map((d) => {
            const f0 = diaLocal(d.fecha_emision), idc = d.cliente_id || cli.find((y) => String(y.codigo) === String(d.cliente_codigo))?.id, enFac = num(x.tipo === 'IVA' ? d.monto_retencion_iva : d.monto_retencion_isr), mios = pagos.filter((p) => p.factura_id === d.id);
            const propio = (p) => (x.reciboId ? p.recibo_id === x.reciboId : misDocs.has(p.retencion_doc_id));
            const hay = mios.some(propio);
            return { doc: [d.serie, d.numero_dte].filter(Boolean).join('-') || `Interna ${d.numero}`, sub: `Factura interna ${d.numero}`, moneda: d.moneda_id, fecha: f0, vence: d.fecha_cobro, saldo: num(d.saldo), key: idc ? `C${idc}` : `N${(d.nit || 'CF').toUpperCase()}`,
              movs: [{ fecha: f0, tipo: 'Factura', doc: '', cargo: num(d.total), abono: 0 },
                ...[['IVA', d.monto_retencion_iva], ['ISR', d.monto_retencion_isr]].filter(([, v]) => num(v) > 0).map(([t, v]) => ({ fecha: f0, tipo: 'Retención', doc: `${t} registrado en la factura`, cargo: 0, abono: num(v), ret: t === x.tipo && !hay && enFac > 0 })),
                ...notas.filter((n) => n.factura_id === d.id).map((n) => ({ fecha: diaLocal(n.fecha_emision), tipo: n.tipo === 'DÉBITO' ? 'Nota de débito' : 'Nota de crédito', doc: n.serie ? `${n.serie}-${n.numero_dte || ''}` : String(n.numero ?? ''), cargo: n.tipo === 'DÉBITO' ? num(n.valor) : 0, abono: n.tipo === 'DÉBITO' ? 0 : num(n.valor) })),
                ...mios.map((p) => ({ fecha: diaLocal(p.fecha), tipo: p.recibos_venta ? (p.recibos_venta.clase === 'RETENCIÓN' ? 'Recibo de retención' : 'Recibo') : p.forma === 'RETENCIÓN' ? 'Retención' : 'Cobro', doc: p.recibos_venta ? [p.recibos_venta.serie, p.recibos_venta.numero].filter(Boolean).join('-') : p.documento || '', cargo: 0, abono: num(p.valor), ret: propio(p) }))] };
          });
        }
        if (!m.isConnected) return;
        const sim = (id) => { const y = ctx.moneda(id); return y?.iso && y.iso !== 'GTQ' ? `${y.simbolo || '$'} ` : 'Q '; };
        cuerpo.innerHTML = cs.map((d) => {
          d.movs.sort((a, b) => (b.cargo > 0) - (a.cargo > 0) || String(a.fecha).localeCompare(String(b.fecha)));
          let s = 0; const hay = d.movs.some((y) => y.ret), S = sim(d.moneda);
          const filas = d.movs.map((y) => { s = r2(s + y.cargo - y.abono); return `<tr class="${y.ret ? 'sr-cta-r' : ''}"><td>${y.fecha ? esc(fmt.fechaDia(y.fecha)) : ''}</td><td>${esc(y.tipo)}${y.ret ? `<em>${cxp && Math.abs(y.abono - x.monto) > 0.01 && S === 'Q ' ? 'Rebaja de esta factura' : 'Esta retención'}</em>` : ''}</td><td title="${esc(y.doc)}">${esc(y.doc)}</td><td class="num">${y.cargo ? fmt.monto(y.cargo) : ''}</td><td class="num">${y.abono ? fmt.monto(y.abono) : ''}</td><td class="num">${fmt.monto(s)}</td></tr>`; }).join('');
          return `<section class="sr-cta"><header><div><small>${esc(d.sub)}${d.vence ? ` · vence ${esc(fmt.fechaDia(d.vence))}` : ''}</small><b>${esc(d.doc)}</b></div><div class="num"><small>Saldo pendiente hoy</small><b>${S}${fmt.monto(d.saldo)}</b></div></header>
            ${hay ? '' : `<p class="srm-av"><i class="ti ti-alert-triangle" aria-hidden="true"></i> La retención no rebajó esta factura: ya no tenía saldo o ya tenía rebajada la misma retención.</p>`}
            <table><thead><tr><th>Fecha</th><th>Movimiento</th><th>Documento</th><th class="num">Cargos</th><th class="num">Abonos</th><th class="num">Saldo</th></tr></thead><tbody>${filas}</tbody></table></section>`;
        }).join('') || `<p class="srm-vacio">No se encontró la factura.</p>`;
        if (cs.length) {
          const h = fmt.hoy(); ir = { clave: cxp ? 'CXP' : 'CXC', loc: ctx.sel.loc, key: cs[0].key, desde: cs.map((d) => String(d.fecha).slice(0, 10)).sort()[0], hasta: h };
          if (cs.some((d) => d.movs.some((y) => y.ret))) pie.querySelector('[data-suma]').textContent = 'Los renglones resaltados son lo que rebajó la retención.';
          pie.insertAdjacentHTML('beforeend', `<button type="button" class="boton primario-sm" data-m="estado"><i class="ti ti-file-invoice" aria-hidden="true"></i> ${cxp ? 'Estado de cuenta del proveedor' : 'Estado de cuenta del cliente'}</button>`);
        }
      } catch (e) { cuerpo.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(e))}</p>`; }
    }
    // Todas las retenciones del segmento con lo que rebajó cada una en la cuenta por pagar o por cobrar.
    function abrirAplicadas(boton) {
      const cxp = seg === 'COMPRAS', cuenta = cxp ? 'cuentas por pagar' : 'cuentas por cobrar', ls = delSeg();
      const kDe = (o) => (ctx.moneda(o?.moneda_id)?.iso && ctx.moneda(o.moneda_id).iso !== 'GTQ' ? Number(o.tipo_cambio) || 1 : 1);
      const filas = ls.map((x) => {
        const ds = x.cargada ? A?.docs.get(x.id) || [] : [], b = rebaja(x, seg);
        const ids = [...new Set(cxp ? (x.cargada ? ds.map((d) => d.compra_id) : [x.compraId]) : ds.map((d) => d.factura_id))].filter(Boolean);
        const os = ids.map((i) => (cxp ? Q.compras : Q.facturas).get(i)).filter(Boolean);
        const total = sum(os.map((o) => num(cxp ? o.valor_total : o.total) * kDe(o))), saldo = sum(os.map((o) => num(cxp ? A?.saldos.get(o.id)?.pendiente : o.saldo) * kDe(o)));
        const reb = cxp ? sum(os.map((o) => num(A?.saldos.get(o.id)?.retenido) * kDe(o))) : sum(ds.flatMap((d) => [].concat(d.factura_venta_pagos || []).map((p) => num(p.valor) * kDe(Q.facturas.get(d.factura_id)))));
        return { x, b, hay: os.length > 0, total, saldo, reb: x.reciboId ? x.monto : Math.min(r2(reb), x.monto) };
      });
      const m = document.createElement('div'); m.className = 'sl-modal';
      m.innerHTML = `<div class="sl-modal-c sl-det sr-aplica sr-cuenta sr-aplicadas" role="dialog" aria-modal="true" aria-label="Retenciones aplicadas en ${cuenta}">
        <header><div><small>${MES[f.mes - 1]} ${f.anio}</small><h3>Retenciones aplicadas en ${cuenta}</h3></div><strong>${q(sum(filas.map((y) => y.reb)))}</strong></header>
        <div class="sl-det-t" tabindex="0">${filas.length ? `<table><thead><tr><th>Fecha</th><th>${cxp ? 'Proveedor' : 'Cliente'}</th><th>${cxp ? 'Factura' : 'Documento'}</th><th>Impuesto</th><th class="num">Total de la factura</th><th class="num">Retenido</th><th class="num">Rebajado</th><th class="num">Saldo pendiente hoy</th><th>Estado</th><th></th></tr></thead><tbody>${filas.map(({ x, b, hay, total, saldo, reb }) => `<tr><td>${x.fecha ? esc(fmt.fechaDia(x.fecha)) : '—'}</td><td title="${esc(x.nombre || '')}">${esc(x.nombre || 'Sin nombre')}</td><td title="${esc(nomDoc(x))}">${esc(nomDoc(x) || 'Sin factura')}</td><td><span class="sr-tp sr-${x.tipo.toLowerCase()}">${x.tipo}</span></td><td class="num">${hay ? fmt.monto(total) : '—'}</td><td class="num">${fmt.monto(x.monto)}</td><td class="num"><b>${fmt.monto(reb)}</b></td><td class="num">${hay ? fmt.monto(saldo) : '—'}</td><td>${b ? chapa(b) : '—'}</td><td><button type="button" class="boton secundario-sm" data-ver="${esc(claveDe(x))}"><i class="ti ti-eye" aria-hidden="true"></i> Ver</button></td></tr>`).join('')}</tbody></table>`
          : `<p class="srm-vacio"><i class="ti ti-receipt-off" aria-hidden="true"></i>${cxp ? 'No hay retenciones efectuadas a proveedores en el período.' : 'No hay retenciones recibidas de clientes en el período.'}</p>`}</div>
        <footer class="sr-apl-p"><span data-suma>${filas.length ? '«Ver» muestra la factura con sus abonos y su saldo.' : 'Elige otro mes, o carga las constancias en «Subir archivo».'}</span><button type="button" class="boton secundario-sm" data-m="cerrar">Cerrar</button></footer></div>`;
      const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); boton?.isConnected && boton.focus(); }, tecla = (e) => { if (e.key === 'Escape' && m === [...document.querySelectorAll('.sl-modal')].pop()) cerrar(); };
      m.addEventListener('click', (e) => {
        if (e.target === m || e.target.closest('[data-m=cerrar]')) return cerrar();
        const v = e.target.closest('[data-ver]'); if (v) { cerrar(); if (visibles().some((y) => claveDe(y) === v.dataset.ver)) elegir(v.dataset.ver); abrirCuenta(v.dataset.ver, boton); }
      });
      document.addEventListener('keydown', tecla); document.body.appendChild(m); m.querySelector('[data-m=cerrar]').focus();
    }
    // Contabilización de cada retención: transacción de su documento, cuentas del detalle contable y partida de la constancia.
    async function leerContabilizacion() {
      Q = { compras: new Map(), facturas: new Map(), recibos: new Map(), partidas: new Map(), deDoc: new Map(), trans: new Map() };
      const docs = [...A.docs.values()].flat(), unicos = (a) => [...new Set(a.filter(Boolean))];
      const traer = async (tabla, campos, ids, destino, porLote = 150) => { for (let i = 0; i < ids.length; i += porLote) { const { data } = await sb.from(tabla).select(campos).in('id', ids.slice(i, i + porLote)); (data || []).forEach((x) => destino.set(x.id, x)); } };
      const cta = 'cuentas(codigo, nombre)';
      if (docs.length) { const m = new Map(); await traer('sat_retencion_documentos', 'id, partida_id', docs.map((d) => d.id), m); m.forEach((x) => { if (x.partida_id) Q.deDoc.set(x.id, x.partida_id); }); }
      await Promise.all([
        traer('compras', `id, numero, valor_total, moneda_id, tipo_cambio, transaccion_id, poliza_anio, poliza_mes, poliza_numero, partidas(anio, mes, numero, estado), transacciones_contables(numero, descripcion), compra_lineas(linea, debe, haber, ${cta})`, unicos([...D.compras.filter((c) => c.retIsr || c.retIva).map((c) => c.id), ...docs.map((d) => d.compra_id)]), Q.compras),
        traer('facturas_venta', `id, total, saldo, moneda_id, tipo_cambio, transaccion_anterior, poliza_anio, poliza_mes, poliza_numero, partidas(anio, mes, numero, estado), factura_venta_contable(linea, debe, haber, ${cta})`, unicos(docs.map((d) => d.factura_id)), Q.facturas),
        traer('recibos_venta', 'id, tipo_transaccion_anterior', unicos(D.retenciones.map((x) => x.reciboId)), Q.recibos),
        traer('partidas', `id, anio, mes, numero, estado, partida_lineas(linea, concepto, debe, haber, ${cta})`, unicos([...Q.deDoc.values()]), Q.partidas, 20)
      ]);
      const nums = unicos([...[...Q.facturas.values()].map((x) => Number(x.transaccion_anterior)), ...[...Q.recibos.values()].map((x) => Number(x.tipo_transaccion_anterior))]);
      if (nums.length) { const { data } = await sb.from('transacciones_contables').select(`numero, descripcion, transaccion_cuentas(linea, naturaleza, operacion, ${cta})`).eq('localidad_id', ctx.sel.loc).in('numero', nums); (data || []).forEach((t) => Q.trans.set(Number(t.numero), t)); }
    }
    const polTxt = (x) => (x?.partidas && x.partidas.estado !== 'ANULADA' ? `${x.partidas.mes}-${x.partidas.numero} de ${x.partidas.anio}` : x?.poliza_numero ? `${x.poliza_mes || ''}-${x.poliza_numero} de ${x.poliza_anio || ''}` : '');
    // Asientos de una retención: [{ doc, trans, partida, lineas, ret, nota }]; ret es la línea de la retención.
    function asientosDe(x, sentido) {
      if (!Q) return [];
      const cxp = sentido === 'COMPRAS', lado = cxp ? 'haber' : 'debe', otro = x.tipo === 'ISR' ? /\bIVA\b/i : /\bISR\b/i, propio = x.tipo === 'ISR' ? /\bISR\b/i : /IVA/i;
      const lin = (ls) => (ls || []).slice().sort((a, b) => a.linea - b.linea).map((l) => ({ codigo: l.cuentas?.codigo || '', cuenta: l.cuentas?.nombre || 'Sin cuenta', concepto: l.concepto || '', debe: num(l.debe), haber: num(l.haber) }));
      const buscar = (ls, monto) => { const c = ls.filter((l) => l[lado] > 0); return (c.length > 1 && c.find((l) => /RETEN/i.test(l.cuenta) && Math.abs(l[lado] - monto) <= 0.05)) || (c.length > 1 && c.find((l) => Math.abs(l[lado] - monto) <= 0.05)) || c.find((l) => /RETEN/i.test(l.cuenta) && !(otro.test(l.cuenta) && !propio.test(l.cuenta))) || null; };
      if (x.reciboId) {
        const n = Number(Q.recibos.get(x.reciboId)?.tipo_transaccion_anterior) || 0, t = Q.trans.get(n);
        return [{ doc: `Recibo ${x.documento}`, trans: n ? { numero: n, descripcion: t?.descripcion || '' } : null, partida: '', lineas: [], plantilla: t?.transaccion_cuentas || [], ret: null, nota: 'El recibo no guarda su detalle contable' }];
      }
      const uno = (o, d) => {
        const nom = d ? docApl(d) : x.factura, monto = d ? num(d.monto) : x.monto, out = [], lineas = lin(cxp ? o?.compra_lineas : o?.factura_venta_contable), nt = Number(o?.transaccion_anterior) || 0;
        const trans = cxp ? o?.transacciones_contables || null : nt ? { numero: nt, descripcion: Q.trans.get(nt)?.descripcion || '' } : null;
        const ret = buscar(lineas, monto), p = d ? Q.partidas.get(Q.deDoc.get(d.id)) : null;
        const propia = p && p.estado !== 'ANULADA';
        if (propia) { const ls = lin(p.partida_lineas), clave = [`RET. ${x.tipo}${x.constancia ? ` ${x.constancia}` : ''}`, nom].join(' · '), a = ls.find((l) => l.concepto.startsWith(clave)), b = ls.find((l) => l.concepto.startsWith(`RETENCIONES DE ${x.tipo}`)), v = a ? a.debe || a.haber : monto; const rl = b && { ...b, debe: cxp ? 0 : v, haber: cxp ? v : 0 }; out.push({ doc: nom, trans, partida: `${p.mes}-${p.numero} de ${p.anio}`, constancia: true, lineas: [a, rl].filter(Boolean), ret: rl || null, nota: '' }); }
        out.push({ doc: nom, trans, partida: polTxt(o), lineas, ret, secundaria: propia, nota: !lineas.length ? 'Sin detalle contable' : ret || propia ? '' : 'La retención no está en el detalle contable' });
        return out;
      };
      if (!x.cargada) return uno(Q.compras.get(x.compraId), null);
      return (A?.docs.get(x.id) || []).flatMap((d) => uno(cxp ? Q.compras.get(d.compra_id) : Q.facturas.get(d.factura_id), d));
    }
    const transTxt = (x, s) => [...new Set(asientosDe(x, s).map((a) => a.trans?.numero).filter(Boolean))].join(', ');
    const cuentaTxt = (x, s) => [...new Set(asientosDe(x, s).map((a) => a.ret && [a.ret.codigo, a.ret.cuenta].filter(Boolean).join(' ')).filter(Boolean))].join(', ');
    // Estado contable: { t: texto, c: color, n: qué hacer, rev: hay algo por corregir }
    function estadoConta(x, sentido) {
      if (x.reciboId) return { t: 'En recibo', c: 'gris', n: '' };
      const as = asientosDe(x, sentido);
      if (!as.length) return { t: 'Por aplicar', c: 'aviso', rev: true, n: A?.falta ? 'Falta aplicarla a su factura.' : 'Elige la factura de esta constancia para rebajar su saldo y ver el asiento.' };
      if (as.some((a) => a.lineas.length && !a.ret && !a.secundaria)) return { t: 'Falta en asiento', c: 'mal', rev: true, n: x.cargada ? 'La retención no está en el asiento de la factura: usa «Contabilizar» para generar su partida.' : 'La retención no está en el asiento: corrige el detalle contable de la compra.' };
      if (as.some((a) => !a.lineas.length)) return { t: 'Sin asiento', c: 'aviso', rev: true, n: 'La factura no tiene detalle contable.' };
      return { t: 'Contabilizada', c: 'ok', n: '' };
    }
    const claveDe = (x) => (x.reciboId ? `r${x.reciboId}|${x.tipo}` : x.cargada ? `c${x.id}` : `p${x.compraId}|${x.tipo}`);
    const nomDoc = (x) => docsDe(x) || x.factura || x.documento || '';
    const chapa = (e) => `<span class="sr-est sr-est-${e.c || 'gris'}" title="${esc(e.n || '')}">${esc(e.t)}</span>`;
    const delSeg = () => (seg === 'COMPRAS' ? R.compras : R.ventas);
    const visibles = () => delSeg().filter((x) => !soloRev || estadoConta(x, seg).rev);
    // Maestro: lista de retenciones del segmento, sola o agrupada por transacción.
    function listaRet() {
      const ls = visibles(), cxp = seg === 'COMPRAS';
      if (!ls.length) return `<p class="srm-vacio"><i class="ti ${soloRev && delSeg().length ? 'ti-circle-check' : 'ti-receipt-off'}" aria-hidden="true"></i>${soloRev && delSeg().length ? 'No hay retenciones por revisar.' : cxp ? 'No hay retenciones efectuadas a proveedores en el período.' : 'No hay retenciones recibidas de clientes en el período.'}</p>`;
      const fila = (x) => { const k = claveDe(x), c = estadoConta(x, seg), b = rebaja(x, seg), t = transTxt(x, seg), doc = nomDoc(x);
        return `<button type="button" class="srm-f" data-sel="${esc(k)}" aria-pressed="${k === elegida}"><span>${x.fecha ? fmt.fechaDia(x.fecha) : '—'}<small><span class="sr-tp sr-${x.tipo.toLowerCase()}">${x.tipo}</span></small></span><span><b>${esc(x.nombre || 'Sin nombre')}</b><small>${x.nit ? `NIT ${esc(x.nit)}` : ''}</small></span><span>${esc(doc || 'Sin factura')}<small>${x.constancia ? `Constancia ${esc(x.constancia)}` : 'Sin constancia'}</small></span><span class="num"><b>${fmt.monto(x.monto)}</b><small>${t ? `Trans. ${esc(t)}` : 'Sin trans.'}</small></span><span class="srm-e">${chapa(c)}${b && b.t !== c.t && !x.reciboId ? `<small>${esc(b.t)}</small>` : ''}</span></button>`; };
      if (!agrupa) return ls.map(fila).join('');
      const g = new Map(); ls.forEach((x) => { const a = asientosDe(x, seg).find((y) => y.trans)?.trans, k = a ? `Transacción ${a.numero}${a.descripcion ? ` · ${a.descripcion}` : ''}` : 'Sin transacción'; if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
      return [...g].sort((a, b) => (a[0] === 'Sin transacción') - (b[0] === 'Sin transacción') || a[0].localeCompare(b[0], 'es', { numeric: true })).map(([k, xs]) => `<div class="srm-g"><span>${esc(k)}</span><b>${xs.length} · ${q(sum(xs.map((x) => x.monto)))}</b></div>${xs.map(fila).join('')}`).join('');
    }
    // Detalle: datos de la retención elegida, cálculo del saldo y asiento contable.
    function detalleRet() {
      const x = visibles().find((y) => claveDe(y) === elegida), cxp = seg === 'COMPRAS';
      if (!x) return '<p class="srm-vacio"><i class="ti ti-notebook" aria-hidden="true"></i>Elige una retención para ver su asiento contable.</p>';
      const c = estadoConta(x, seg), b = rebaja(x, seg), as = asientosDe(x, seg), ds = x.cargada ? A?.docs.get(x.id) || [] : [];
      const enQ = (o, v) => (o ? num(v) * (ctx.moneda(o.moneda_id)?.iso && ctx.moneda(o.moneda_id).iso !== 'GTQ' ? Number(o.tipo_cambio) || 1 : 1) : 0);
      const ids = [...new Set(cxp ? (x.cargada ? ds.map((d) => d.compra_id) : [x.compraId]) : ds.map((d) => d.factura_id))].filter(Boolean);
      const total = sum(ids.map((i) => { const o = (cxp ? Q.compras : Q.facturas).get(i); return enQ(o, cxp ? o?.valor_total : o?.total); }));
      const sal = cxp ? ids.map((i) => A?.saldos.get(i)).filter(Boolean) : [], pct = x.pct || (x.base ? r2(x.monto / x.base * 100) : 0);
      const otras = cxp ? r2(sum(delSeg().filter((y) => y !== x && ids.length && (y.cargada ? (A?.docs.get(y.id) || []).some((d) => ids.includes(d.compra_id)) : ids.includes(y.compraId))).map((y) => y.monto))) : 0;
      const dato = (t, v) => `<div><dt>${t}</dt><dd>${v || '—'}</dd></div>`;
      const calc = total > 0 ? `<div class="srm-calc"><div><small>Total de la factura</small><b>${q(total)}</b></div><i aria-hidden="true">−</i><div class="srm-ret"><small>Retención de ${x.tipo}</small><b>${q(x.monto)}</b></div>${otras ? `<i aria-hidden="true">−</i><div><small>Otras retenciones</small><b>${q(otras)}</b></div>` : ''}<i aria-hidden="true">=</i><div><small>${cxp ? 'Neto por pagar al proveedor' : 'Neto por cobrar al cliente'}</small><b>${q(total - x.monto - otras)}</b></div>${sal.length ? `<div class="srm-sal"><small>Saldo pendiente hoy</small><b>${q(sum(sal.map((y) => num(y.pendiente))))}</b></div>` : ''}</div>` : '';
      const asiento = (a) => { const pl = !a.lineas.length ? a.plantilla || [] : [], d = sum(a.lineas.map((l) => l.debe)), h = sum(a.lineas.map((l) => l.haber));
        return `<section class="srm-as"><header><div><small>${a.constancia ? 'Partida de la constancia' : 'Asiento contable'}${as.length > 1 ? ` · ${esc(a.doc || '')}` : ''}</small><b>${a.trans ? `Transacción ${esc(String(a.trans.numero))}${a.trans.descripcion ? ` · ${esc(a.trans.descripcion)}` : ''}` : 'Sin transacción'}</b></div><span>${a.partida ? `Partida ${esc(a.partida)}` : 'Sin partida'}</span></header>
          ${a.lineas.length ? `<table><thead><tr><th>Cuenta</th><th>Nombre de la cuenta</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody>${a.lineas.map((l) => `<tr class="${l === a.ret ? 'srm-l' : ''}"><td>${esc(l.codigo || '—')}</td><td>${esc(l.cuenta)}${l === a.ret ? `<em>Retención de ${x.tipo}</em>` : ''}</td><td class="num">${l.debe ? fmt.monto(l.debe) : ''}</td><td class="num">${l.haber ? fmt.monto(l.haber) : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td></td><td>Total${Math.abs(d - h) > 0.01 ? ' <em class="pc-rojo">No cuadra</em>' : ''}</td><td class="num">${fmt.monto(d)}</td><td class="num">${fmt.monto(h)}</td></tr></tfoot></table>`
            : pl.length ? `<p>${esc(a.nota)}. Estas son las cuentas de su transacción:</p><table><thead><tr><th>Cuenta</th><th>Nombre de la cuenta</th><th>Lado</th></tr></thead><tbody>${pl.slice().sort((p, z) => p.linea - z.linea).map((l) => `<tr><td>${esc(l.cuentas?.codigo || '—')}</td><td>${esc(l.cuentas?.nombre || '')}</td><td>${l.naturaleza === 'D' ? 'Debe' : 'Haber'}</td></tr>`).join('')}</tbody></table>` : `<p>${esc(a.nota || 'Sin detalle contable')}.</p>`}</section>`; };
      const acc = [`<button type="button" class="boton primario-sm" data-cuenta="${esc(claveDe(x))}" title="Muestra cómo la retención rebaja el saldo de la factura"><i class="ti ti-receipt-refund" aria-hidden="true"></i> ${cxp ? 'Ver en cuenta por pagar' : 'Ver en cuenta por cobrar'}</button>`, x.ruta ? `<button type="button" class="boton secundario-sm" data-ver-arch="${esc(x.ruta)}" data-nombre="${esc(x.archivo || '')}"><i class="ti ti-file-text" aria-hidden="true"></i> Ver constancia</button>` : '',
        b?.abre && ctx.admin ? `<button type="button" class="boton ${c.t === 'Por aplicar' ? 'primario-sm' : 'secundario-sm'}" data-aplicar="${x.id}"><i class="ti ti-link" aria-hidden="true"></i> ${ds.length ? 'Cambiar factura' : 'Aplicar a factura'}</button>` : '',
        c.c === 'mal' && x.cargada && ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="contabilizar"><i class="ti ti-notebook" aria-hidden="true"></i> Contabilizar</button>' : ''].join('');
      return `<header class="srm-cab"><div><small>${cxp ? 'Proveedor' : 'Cliente'}${x.nit ? ` · NIT ${esc(x.nit)}` : ''}</small><h3>${esc(x.nombre || 'Sin nombre')}</h3></div><div class="srm-acc">${acc}</div></header>
        ${c.rev ? `<p class="srm-av srm-av-${c.c}"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(c.n)}</p>` : ''}
        <dl class="srm-d">${dato('Fecha', x.fecha ? fmt.fechaDia(x.fecha) : '')}${dato('Impuesto', `<span class="sr-tp sr-${x.tipo.toLowerCase()}">${x.tipo}</span>${pct ? ` ${pct} %` : ''}`)}${dato(x.reciboId ? 'Recibo' : 'Factura', esc(nomDoc(x)))}${dato('Constancia', esc(x.constancia || ''))}${dato('Base', x.base ? q(x.base) : '')}${dato('Retenido', `<b>${q(x.monto)}</b>`)}${dato('Contabilización', chapa(c))}${dato(cxp ? 'Cuenta por pagar' : 'Cuenta por cobrar', b ? chapa(b) : '')}</dl>
        ${calc}${as.map(asiento).join('')}${x.detalle?.length > 1 ? `<section class="srm-as"><header><div><small>Constancia</small><b>Detalle de documentos</b></div><span>${x.detalle.length} documentos</span></header><div class="srm-mini">${tablaDetalle(x.detalle)}</div></section>` : ''}`;
    }
    function elegir(k, foco) {
      elegida = k; cont.querySelectorAll('[data-sel]').forEach((b) => { const si = b.dataset.sel === k; b.setAttribute('aria-pressed', si); if (si && foco) { b.focus(); b.scrollIntoView({ block: 'nearest' }); } });
      const d = cont.querySelector('[data-det]'); if (d) { d.innerHTML = detalleRet(); d.scrollTop = 0; }
    }
    // Segmentos Retenciones Compras y Retenciones Ventas, cada uno con sus totales, su lista y su asiento.
    function panelSegmentos() {
      const cxp = seg === 'COMPRAS', rv = (l, s) => l.filter((x) => estadoConta(x, s).rev).length, vis = visibles();
      if (!vis.some((x) => claveDe(x) === elegida)) elegida = vis.length ? claveDe(vis[0]) : '';
      const tab = (s, t, sub, ic, l, isr, iva) => { const p = rv(l, s); return `<div class="srm-tabw ${s === seg ? 'on' : ''}" role="presentation"><button type="button" role="tab" id="srm-t-${s}" aria-controls="srm-p" aria-selected="${s === seg}" tabindex="${s === seg ? 0 : -1}" class="srm-tab" data-seg="${s}"><i class="ti ${ic}" aria-hidden="true"></i><span><b>${t}</b><small>${sub} · ${l.length} ${l.length === 1 ? 'retención' : 'retenciones'}${p ? ` · <em>${p} por revisar</em>` : ''}</small></span><span class="srm-tt"><small>ISR</small>${q(isr)}</span><span class="srm-tt"><small>IVA</small>${q(iva)}</span><span class="srm-tt"><small>Total retenido</small><b>${q(isr + iva)}</b></span></button><button type="button" class="boton primario-sm srm-ver" data-aplicadas="${s}" title="${s === 'COMPRAS' ? 'Muestra lo que rebajó cada retención en las cuentas por pagar' : 'Muestra lo que rebajó cada retención en las cuentas por cobrar'}"><i class="ti ti-receipt-refund" aria-hidden="true"></i> ${s === 'COMPRAS' ? 'Ver en cuentas por pagar' : 'Ver en cuentas por cobrar'}</button></div>`; };
      return `<div class="srm-tabs" role="tablist" aria-label="Retenciones">${tab('COMPRAS', 'Retenciones Compras', 'Efectuadas a proveedores', 'ti-shopping-cart', R.compras, R.cIsr, R.cIva)}${tab('VENTAS', 'Retenciones Ventas', 'Recibidas de clientes', 'ti-file-invoice', R.ventas, R.vIsr, R.vIva)}</div>
        <section class="srm" id="srm-p" role="tabpanel" aria-labelledby="srm-t-${seg}"><article class="srm-m"><header><div class="srm-fil"><button type="button" class="sat-chip ${soloRev ? '' : 'on'}" data-rfil="todas" aria-pressed="${!soloRev}">Todas</button><button type="button" class="sat-chip ${soloRev ? 'on' : ''}" data-rfil="rev" aria-pressed="${soloRev}">Por revisar</button></div><button type="button" class="sat-chip ${agrupa ? 'on' : ''}" data-agrupa aria-pressed="${agrupa}"><i class="ti ti-list-tree" aria-hidden="true"></i> Por transacción</button></header>
          <div class="srm-h" aria-hidden="true"><span>Fecha</span><span>${cxp ? 'Proveedor' : 'Cliente'}</span><span>${cxp ? 'Factura' : 'Documento'}</span><span class="num">Retenido</span><span class="srm-e">Estado</span></div><div class="srm-l0">${listaRet()}</div>
          <footer><span>${vis.length} ${vis.length === 1 ? 'retención' : 'retenciones'}</span><b>${q(sum(vis.map((x) => x.monto)))}</b></footer></article>
          <article class="srm-det" data-det tabindex="0" aria-label="Detalle de la retención">${detalleRet()}</article></section>`;
    }
    // Partida contable de las constancias aplicadas (script 610): se revisa antes de generarla.
    const EST_CONT = { PENDIENTE: ['Por contabilizar', 'aviso', 'La factura no tiene la retención en su detalle contable'], 'SIN DETALLE': ['Revisar', 'aviso', 'La factura no tiene detalle contable propio: márcala solo si su partida se hizo sin la retención'], 'EN DOCUMENTO': ['Ya en la factura', 'ok', 'La retención ya está en el detalle contable de la factura'], 'SIN SALDO': ['No rebajó', 'gris', 'No rebajó saldo: no hay nada que contabilizar'], CONTABILIZADA: ['Contabilizada', 'ok', ''] };
    const NOMC = { 'COMPRAS|ISR': 'ISR retenido a proveedores (por pagar)', 'COMPRAS|IVA': 'IVA retenido a proveedores (por pagar)', 'VENTAS|ISR': 'ISR retenido por clientes (por acreditar)', 'VENTAS|IVA': 'IVA retenido por clientes (por acreditar)', 'COMPRAS|CTA': 'Cuenta por pagar (facturas sin cuenta)', 'VENTAS|CTA': 'Cuenta por cobrar (facturas sin cuenta)' };
    async function abrirPartida(boton) {
      const per = `${MES[f.mes - 1]} ${f.anio}`, { data, error } = await sb.rpc('retenciones_contables', { p_loc: ctx.sel.loc, p_anio: f.anio, p_mes: f.mes });
      if (error) return window.FIN.aviso(/PGRST202|could not find|schema cache/i.test(`${error.code} ${error.message}`) ? 'Para contabilizar las retenciones falta ejecutar en Supabase el script 610.' : window.UI.traducirError(error));
      const filas = (data || []).map((x) => ({ ...x, monto: num(x.monto) }));
      if (!filas.length) return window.FIN.aviso(`No hay constancias aplicadas a facturas en ${per}`);
      let cs = [], K = { cuenta: () => '' };
      try { cs = (await window.CONTA.cuentasEmpresa(ctx)).filter((c) => !c.integra && c.vigente !== false); K = await window.CONTA.cuentasClave(ctx); } catch { /* sin cuentas de integración */ }
      const cta = {}, nomCta = (c) => cs.find((x) => x.codigo === c)?.nombre || '';
      // Cuenta propuesta: la configurada o, por nombre, la de activo (ventas) o pasivo (compras).
      const propuesta = (k) => { const [sen, t] = k.split('|'), clave = t === 'CTA' ? (sen === 'COMPRAS' ? 'CXP' : 'CXC') : `RET_${t}${sen === 'VENTAS' ? '_COBRAR' : ''}`; const c = K.cuenta(clave); if (c && nomCta(c)) return c; if (t === 'CTA') return ''; const m = cs.filter((x) => x.codigo.startsWith(sen === 'COMPRAS' ? '2' : '1') && /RETEN/i.test(x.nombre) && new RegExp(t, 'i').test(x.nombre)); return (m.find((x) => !/ESPECIAL/i.test(x.nombre)) || m[0])?.codigo || ''; };
      const sel = new Set(filas.filter((x) => x.estado === 'PENDIENTE' && x.monto > 0).map((x) => x.doc_id));
      const elegidas = () => filas.filter((x) => sel.has(x.doc_id)), claves = () => { const e = elegidas(), out = []; ['COMPRAS', 'VENTAS'].forEach((sen) => { ['ISR', 'IVA'].forEach((t) => { if (e.some((x) => x.sentido === sen && x.tipo === t)) out.push(`${sen}|${t}`); }); if (e.some((x) => x.sentido === sen && !x.cuenta_codigo)) out.push(`${sen}|CTA`); }); out.forEach((k) => { if (!(k in cta)) cta[k] = propuesta(k); }); return out; };
      const asiento = () => { const m = new Map(), pon = (s, c, d, h) => { const k = `${s}|${c}|${d ? 'D' : 'H'}`, a = m.get(k) || m.set(k, { s, c, d: 0, h: 0 }).get(k); a.d += d; a.h += h; }; elegidas().forEach((x) => { const doc = x.cuenta_codigo || cta[`${x.sentido}|CTA`] || '', ret = cta[`${x.sentido}|${x.tipo}`] || ''; if (x.sentido === 'COMPRAS') { pon('Compras', doc, x.monto, 0); pon('Compras', ret, 0, x.monto); } else { pon('Ventas', ret, x.monto, 0); pon('Ventas', doc, 0, x.monto); } }); return [...m.values()].sort((a, b) => a.s.localeCompare(b.s) || b.d - a.d); };
      const hechas = [...new Map(filas.filter((x) => x.partida_id).map((x) => [x.partida_id, x])).values()];
      const m = document.createElement('div'); m.className = 'sl-modal';
      m.innerHTML = `<div class="sl-modal-c sl-det sr-aplica sr-conta" role="dialog" aria-modal="true" aria-label="Contabilizar retenciones">
        <header><div><small>Partida contable · ${esc(per)}</small><h3>Contabilizar retenciones</h3></div><strong data-total></strong></header>
        <p class="sl-det-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> <span>Pasa lo retenido de proveedores a retenciones por pagar, y de clientes a retenciones por acreditar. Se genera una partida de compras y otra de ventas, ya aprobadas.</span></p>
        ${hechas.map((x) => `<p class="sl-det-nota"><i class="ti ti-notebook" aria-hidden="true"></i> <span>${x.sentido === 'COMPRAS' ? 'Compras' : 'Ventas'}: partida ${esc(x.partida)}</span> <button type="button" class="sr-revertir" data-anular="${x.partida_id}">Anular partida</button></p>`).join('')}
        <div class="sl-det-t" tabindex="0" data-lista></div><div class="sr-conta-c" data-cuentas></div><div class="sl-det-t sr-conta-a" tabindex="0" data-asiento></div>
        <datalist id="sr-ctas">${cs.map((c) => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('')}</datalist>
        <footer class="sr-apl-p"><span data-suma></span><button type="button" class="boton secundario-sm" data-m="cerrar">Cancelar</button><button type="button" class="boton primario-sm" data-m="generar"><i class="ti ti-check" aria-hidden="true"></i> Generar partida</button></footer></div>`;
      const $ = (x) => m.querySelector(x);
      const pie = () => {
        const e = elegidas(), as = asiento(), t = sum(e.map((x) => x.monto)), falta = claves().some((k) => !nomCta(cta[k]));
        $('[data-asiento]').innerHTML = as.length ? `<table><thead><tr><th>Partida</th><th>Cuenta</th><th>Nombre</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody>${as.map((x) => `<tr><td>${x.s}</td><td>${esc(x.c || '—')}</td><td>${x.c ? esc(nomCta(x.c) || filas.find((y) => y.cuenta_codigo === x.c)?.cuenta_nombre || 'No existe') : '<b class="pc-rojo">Elige la cuenta</b>'}</td><td class="num">${x.d ? fmt.monto(x.d) : ''}</td><td class="num">${x.h ? fmt.monto(x.h) : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="vacio">No hay retenciones marcadas para contabilizar.</p>';
        $('[data-total]').textContent = q(t); $('[data-suma]').textContent = `${e.length} de ${filas.length} retenciones`; $('[data-m=generar]').disabled = !e.length || falta;
      };
      const pintarC = () => { $('[data-cuentas]').innerHTML = claves().map((k) => `<label class="campo"><span>${NOMC[k]}</span><input list="sr-ctas" data-cta="${k}" value="${esc(cta[k])}" placeholder="Código de la cuenta"><small>${esc(nomCta(cta[k]) || 'Elige una cuenta de movimiento')}</small></label>`).join(''); pie(); };
      $('[data-lista]').innerHTML = `<table><thead><tr><th></th><th>Tipo</th><th>Constancia</th><th>Factura</th><th>Proveedor o cliente</th><th>Cuenta</th><th class="num">Monto Q</th><th>Estado</th></tr></thead><tbody>${['COMPRAS', 'VENTAS'].map((sen) => { const g = filas.filter((x) => x.sentido === sen); return g.length ? `<tr class="sl-det-g"><td colspan="8">${sen === 'COMPRAS' ? 'Compras' : 'Ventas'}</td></tr>${g.map((x) => { const [t, c, n] = EST_CONT[x.estado] || [x.estado, 'gris', ''], puede = ['PENDIENTE', 'SIN DETALLE'].includes(x.estado) && x.monto > 0; return `<tr><td><input type="checkbox" data-doc="${x.doc_id}" ${sel.has(x.doc_id) ? 'checked' : ''} ${puede ? '' : 'disabled'} aria-label="Contabilizar ${esc(x.constancia || x.documento)}"></td><td>${x.tipo}</td><td>${esc(x.constancia || '—')}</td><td title="${esc(x.documento)}">${esc(x.documento)}</td><td title="${esc(x.nombre || '')}">${esc(x.nombre || '')}</td><td title="${esc(x.cuenta_nombre || '')}">${esc(x.cuenta_codigo || '—')}</td><td class="num">${fmt.monto(x.monto)}</td><td><span class="sr-est sr-est-${c}" title="${esc(x.partida ? `Partida ${x.partida}` : n)}">${t}</span></td></tr>`; }).join('')}` : ''; }).join('')}</tbody></table>`;
      const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); boton?.isConnected && boton.focus(); }, tecla = (e) => { if (e.key === 'Escape') cerrar(); };
      m.addEventListener('change', (e) => {
        if (e.target.matches('[data-doc]')) { const k = Number(e.target.dataset.doc); if (e.target.checked) sel.add(k); else sel.delete(k); return pintarC(); }
        if (e.target.matches('[data-cta]')) { cta[e.target.dataset.cta] = e.target.value.trim().split(' ')[0]; pintarC(); }
      });
      m.addEventListener('click', async (e) => {
        if (e.target === m) return cerrar();
        const an = e.target.closest('[data-anular]');
        if (an) {
          const mo = prompt('Motivo de la anulación de la partida:'); if (!mo || !mo.trim()) return;
          an.disabled = true; const x = await sb.rpc('cambiar_estado_partida', { p_id: Number(an.dataset.anular), p_accion: 'ANULAR', p_motivo: mo.trim() });
          if (x.error) { an.disabled = false; return window.FIN.aviso(window.UI.traducirError(x.error)); }
          cerrar(); await cargar(); window.FIN.aviso('Partida anulada: sus retenciones quedan por contabilizar'); return abrirPartida(boton);
        }
        const a = e.target.closest('[data-m]'); if (!a) return;
        if (a.dataset.m === 'cerrar') return cerrar();
        a.disabled = true;
        const x = await sb.rpc('retenciones_contabilizar', { p_loc: ctx.sel.loc, p_anio: f.anio, p_mes: f.mes, p_docs: [...sel], p_cuentas: Object.fromEntries(claves().map((k) => [k, cta[k]])) });
        if (x.error) { a.disabled = false; return window.FIN.aviso(window.UI.traducirError(x.error)); }
        cerrar(); await cargar(); window.FIN.aviso(`Partida generada: ${(x.data || []).map((p) => `${p.sentido === 'COMPRAS' ? 'compras' : 'ventas'} ${p.mes}-${p.numero} por ${q(p.total)}`).join(' y ')}`);
      });
      document.addEventListener('keydown', tecla); document.body.appendChild(m); pintarC(); $('[data-m=cerrar]').focus();
    }
    function armar() {
      const ok = (t) => f.tipo === 'TODAS' || f.tipo === t;
      const reg = D.compras.filter((c) => c.retIsr || c.retIva).flatMap((c) => [...(c.retIsr ? [{ tipo: 'ISR', monto: c.retIsr }] : []), ...(c.retIva ? [{ tipo: 'IVA', monto: c.retIva }] : [])]
        .map((x) => ({ ...x, fecha: c.fechaRet || c.fecha, constancia: c.formulario, factura: `${c.serie}-${c.documento}`, nit: c.nit, nombre: c.nombre, base: c.bienes + c.servicios, compraId: c.id })));
      const car = (D.retCompras || []).map((x) => ({ ...x, factura: docsTxt(x.detalle) || [x.serie, x.numero].filter(Boolean).join('-') }));
      const compras = [...reg, ...car].filter((x) => ok(x.tipo) && pv.pasa(x)).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
      const ventas = D.retenciones.filter((r) => ok(r.tipo)).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
      const t = (ls, tp) => sum(ls.filter((x) => x.tipo === tp).map((x) => x.monto));
      const [a2, m2] = sig(f.anio, f.mes);
      return { compras, ventas, cIsr: t(compras, 'ISR'), cIva: t(compras, 'IVA'), vIsr: t(ventas, 'ISR'), vIva: t(ventas, 'IVA'), venceIsr: nHabiles(a2, m2, 10), venceIva: nHabiles(a2, m2, 15) };
    }
    function cfgR() {
      const per = `${MES[f.mes - 1]} ${f.anio}`, filas = [];
      filas.push({ valores: [`COMPRAS · RETENCIONES EFECTUADAS A PROVEEDORES (${R.compras.length})`], tipo: 'grupo', combinar: true });
      R.compras.forEach((x) => filas.push({ valores: [x.fecha ? fmt.fechaDia(x.fecha) : '', x.tipo, x.constancia || '', x.factura, x.nit, x.nombre, r2(x.base), r2(x.monto), x.cargada ? 'Archivo' : 'Compra', rebaja(x, 'COMPRAS')?.t || '', transTxt(x, 'COMPRAS'), cuentaTxt(x, 'COMPRAS')] }));
      filas.push({ valores: ['Total retenido a proveedores', '', '', '', '', `ISR ${fmt.monto(R.cIsr)} · IVA ${fmt.monto(R.cIva)}`, '', r2(R.cIsr + R.cIva), '', '', '', ''], tipo: 'subtotal' });
      filas.push({ valores: [`VENTAS · RETENCIONES RECIBIDAS DE CLIENTES (${R.ventas.length})`], tipo: 'grupo', combinar: true });
      R.ventas.forEach((r) => filas.push({ valores: [r.fecha ? fmt.fechaDia(r.fecha) : '', r.tipo, r.constancia || '', r.documento, r.nit || '', r.nombre, r.base ? r2(r.base) : '', r2(r.monto), r.cargada ? 'Archivo' : 'Recibo', rebaja(r, 'VENTAS')?.t || '', transTxt(r, 'VENTAS'), cuentaTxt(r, 'VENTAS')] }));
      filas.push({ valores: ['Total retenido por clientes', '', '', '', '', `ISR ${fmt.monto(R.vIsr)} · IVA ${fmt.monto(R.vIva)}`, '', r2(R.vIsr + R.vIva), '', '', '', ''], tipo: 'subtotal' });
      return { titulo: `Retenciones del período · ${per}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Retenciones', archivo: `retenciones_${f.anio}_${String(f.mes).padStart(2, '0')}`,
        parametros: [`Empresa: ${empresaDe(ctx)}`, `NIT: ${D.em?.nit || '—'}`, `Período: ${per}`, `Tipo: ${f.tipo === 'TODAS' ? 'IVA e ISR' : f.tipo}`, ...pv.par()],
        columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 6), col('Constancia', 'texto', 16), col('Documento', 'texto', 16), col('NIT', 'texto', 12), col('Proveedor / cliente', 'texto', 36), col('Base Q', 'monto', 13), col('Retenido Q', 'monto', 13), col('Origen', 'texto', 9), col('Saldo', 'texto', 11), col('Transacción', 'texto', 11), col('Cuenta de la retención', 'texto', 26)], filas,
        graficas: [G().barras('Retenciones del período (Q)', [['Compras · ISR', R.cIsr], ['Compras · IVA', R.cIva], ['Ventas · ISR', R.vIsr], ['Ventas · IVA', R.vIva]].map(([e, v]) => ({ etiqueta: e, valor: r2(v), texto: q(v) })))] };
    }
    function tablaRet(cab, filas, vacio) {
      return `<div class="sr-tabla"><table><thead><tr>${cab.map(([t, n]) => `<th class="${n ? 'num' : ''}">${t}</th>`).join('')}</tr></thead><tbody>${filas.length ? filas.join('') : `<tr><td colspan="${cab.length}" class="sr-vacio">${vacio}</td></tr>`}</tbody></table></div>`;
    }
    const td = (v, cls = '') => `<td class="${cls}" title="${esc(v)}">${esc(v)}</td>`, mt = (v) => `<td class="num">${fmt.monto(v)}</td>`;
    // Aviso de una constancia anulada: número, fecha de anulación y, si ya estaba cargada, dónde.
    const textoAnulada = (x) => `Constancia ${x.constancia || 'sin número'}${x.nombre ? ` de ${x.nombre}` : ''} ANULADA por el agente retenedor${x.fechaAnulacion ? ` el ${fmt.fechaDia(x.fechaAnulacion)}` : ' (el PDF no indica la fecha de anulación)'}: no se carga.${x.cargadaEn ? ` Ya estaba cargada${x.cargadaEn.archivo ? ` con el archivo «${x.cargadaEn.archivo}»` : ''}${x.cargadaEn.periodo ? ` en ${MES[Number(String(x.cargadaEn.periodo).slice(5, 7)) - 1] || ''} ${String(x.cargadaEn.periodo).slice(0, 4)}` : ''}: revierte ese archivo para quitarla de la liquidación.` : ''}`;
    // Revisión del archivo adjunto antes de cargarlo.
    function panelRevision() {
      const ok = rev.filas.filter((x) => x.incluir), cnt = (s) => ok.filter((x) => x.sentido === s).length, sinDef = rev.filas.filter((x) => x.incluir && (!x.sentido || !x.tipo || (x.pdf && !(x.monto > 0)))).length, pdfs = ok.filter((x) => x.pdf).length;
      const inp = (i, k, v, tipo = 'text', cls = '') => `<td class="${cls}"><input class="sr-inp ${['constancia', 'fecha', 'nit', 'monto'].includes(k) && !v ? 'sr-falta' : ''}" type="${tipo}" ${tipo === 'number' ? 'step="0.01" min="0"' : ''} data-rev-pdf="${i}" data-campo="${k}" value="${esc(v ?? '')}" title="Leído del PDF: corrígelo si hace falta" aria-label="${k}"></td>`;
      const sel = (i, k, ops) => `<select data-rev="${i}" data-campo="${k}" class="${rev.filas[i][k] ? '' : 'sr-falta'}"><option value="">—</option>${ops.map(([v, t]) => `<option value="${v}" ${rev.filas[i][k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
      const filas = rev.filas.map((x, i) => `<tr class="${x.incluir ? '' : 'sr-excl'}"><td><input type="checkbox" data-incluir="${i}" ${x.incluir ? 'checked' : ''} ${['YA CARGADA', 'OTRA EMPRESA', 'ANULADA'].includes(x.estado) ? 'disabled' : ''} aria-label="Incluir">${x.fileObj ? `<button type="button" class="sr-ver" data-ver-rev="${i}" title="Ver el PDF de la constancia" aria-label="Ver el PDF de la constancia"><i class="ti ti-eye" aria-hidden="true"></i></button>` : ''}</td><td>${sel(i, 'sentido', [['COMPRAS', 'Compras'], ['VENTAS', 'Ventas']])}</td><td>${sel(i, 'tipo', [['IVA', 'IVA'], ['ISR', 'ISR']])}</td>
        ${x.pdf ? `${inp(i, 'constancia', x.constancia)}${inp(i, 'fecha', x.fecha, 'date')}${inp(i, 'nit', x.nit)}${inp(i, 'nombre', x.nombre, 'text', 'sr-nom')}${inp(i, 'factura', [x.serie, x.numero].filter(Boolean).join('-'))}${inp(i, 'base', x.base || '', 'number')}${inp(i, 'monto', x.monto || '', 'number')}`
          : `${td(x.constancia || '—')}${td(x.fecha ? fmt.fechaDia(x.fecha) : '—')}${td(x.nit)}${td(x.nombre, 'sr-nom')}${td([x.serie, x.numero].filter(Boolean).join('-'))}${mt(x.base)}${mt(x.monto)}`}<td>${x.estado ? `<span class="sr-est sr-est-${x.estado === 'NUEVA' ? 'ok' : x.estado === 'OTRO MES' ? 'aviso' : 'no'}" ${x.anulada ? `title="${esc(textoAnulada(x))}"` : ''}>${x.estado}${x.anulada ? `<small>${x.fechaAnulacion ? fmt.fechaDia(x.fechaAnulacion) : 'sin fecha'}</small>` : ''}</span>` : ''}</td></tr>${x.detalle?.length ? `<tr class="sr-det-fila ${x.incluir ? '' : 'sr-excl'}"><td></td><td colspan="10"><b>Detalle de retenciones · ${x.detalle.length}</b>${x.detalleDif ? ` <span class="pc-rojo">el detalle suma ${q(x.detalleDif + x.monto)} y el total es ${q(x.monto)}</span>` : ''}${tablaDetalle(x.detalle)}</td></tr>` : ''}`).join('');
      return `<section class="sl-col sr-rev"><header><span class="sl-ic"><i class="ti ti-paperclip" aria-hidden="true"></i></span><div><b>Revisar archivo · ${esc(rev.archivo)}</b><small>${rev.filas.length} retenciones leídas · se cargan al período ${MES[f.mes - 1]} ${f.anio}</small></div>
          <div class="sr-todas"><span>Asignar a todas:</span><button type="button" class="sat-chip" data-todas="sentido:COMPRAS">Compras</button><button type="button" class="sat-chip" data-todas="sentido:VENTAS">Ventas</button><button type="button" class="sat-chip" data-todas="tipo:IVA">IVA</button><button type="button" class="sat-chip" data-todas="tipo:ISR">ISR</button></div></header>
        <div class="sl-lin">${tablaRet([[''], ['Sentido'], ['Impuesto'], ['Constancia'], ['Fecha'], ['NIT'], ['Proveedor / cliente'], ['Factura'], ['Base', 1], ['Retenido', 1], ['Estado']], [filas], '')}</div>
        <footer><span>${ok.length} por cargar · ${cnt('COMPRAS')} de compras · ${cnt('VENTAS')} de ventas<small>${sinDef ? `<b class="pc-rojo">${sinDef} sin sentido, impuesto o monto retenido: complétalos antes de cargar.</b> ` : ''}${rev.filas.some((x) => x.anulada) ? `<b class="pc-rojo">${esc(rev.filas.filter((x) => x.anulada).map(textoAnulada).join(' · '))}</b> ` : ''}${rev.filas.some((x) => x.ajena) ? `<b class="pc-rojo">${rev.filas.filter((x) => x.ajena).length} de otra empresa: el NIT de la constancia (${esc([...new Set(rev.filas.filter((x) => x.ajena).map((x) => x.nitRetenido).filter(Boolean))].join(', ') || 'otro')}) no es el de la empresa elegida (${esc(D.em?.nit || 'sin NIT')}). Cámbiate a la empresa de la constancia para cargarla.</b> ` : ''}${pdfs ? `${pdfs} leída${pdfs > 1 ? 's' : ''} de PDF: revisa los datos (los campos en rojo no se encontraron; <i class="ti ti-eye" aria-hidden="true"></i> abre el PDF). ` : ''}El sentido se toma del NIT de la empresa (agente o retenido); las ya cargadas no se repiten.</small></span>
          <span class="sr-acc"><button type="button" class="boton secundario-sm" data-accion="cancelar-rev">Cancelar</button><button type="button" class="boton primario-sm" data-accion="cargar-rev" ${!ok.length || sinDef || ocupado ? 'disabled' : ''}><i class="ti ti-upload" aria-hidden="true"></i> Cargar ${ok.length} retenciones · ${q(sum(ok.map((x) => x.monto)))}</button></span></footer>
        ${pdfs ? `<details class="sr-texto"><summary>Ver el texto leído del PDF</summary><pre>${esc([...new Set(rev.filas.filter((x) => x.pdf).map((x) => `── ${x.archivo} ──\n${x.texto || ''}`))].join('\n\n'))}</pre></details>` : ''}</section>`;
    }
    function pintar() {
      R = armar();
      const em = D.em || {};
      if (!segFijo) seg = !R.compras.length && R.ventas.length ? 'VENTAS' : 'COMPRAS';
      const barraLotes = lotes.length ? `<div class="sr-lotes"><span><i class="ti ti-paperclip" aria-hidden="true"></i> Archivos cargados al período:</span>${lotes.map((l) => `<span class="sr-lote" title="${esc(`${l.por || ''} · ${l.en ? new Date(l.en).toLocaleString('es-GT') : ''}`)}"><b>${esc(l.archivo || 'archivo')}</b> ${l.n} retenciones (${l.compras} compras · ${l.ventas} ventas) · ${q(l.total)}${ctx.admin ? `<button type="button" class="sr-revertir" data-revertir="${l.lote}" title="Quitar todas las retenciones de este archivo"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir</button>` : ''}</span>`).join('')}</div>` : '';
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico sl-form">
        <section class="pr-cab"><div class="pr-id"><small>Período fiscal</small><b>${MES[f.mes - 1]} ${f.anio}</b></div>
          <div class="pr-datos"><span><small>NIT</small>${esc(em.nit || 'Registra los Datos del emisor')}</span><span><small>Agente de retención</small>${[em.agente_retencion_isr !== false ? 'ISR' : '', em.agente_retencion_iva ? 'IVA' : ''].filter(Boolean).join(' e ') || 'No'}</span><span><small>Régimen ISR</small>${esc(em.regimen_isr || '—')}</span><span><small>A enterar a la SAT</small><b>${q(R.cIsr + R.cIva)}</b></span><span><small>Vence</small>ISR ${ddmm(R.venceIsr)}${em.agente_retencion_iva ? ` · IVA ${ddmm(R.venceIva)}` : ''}</span></div>
          <div class="pr-acc"><div class="sat-meses">${M3.map((m, i) => `<button type="button" data-mes="${i + 1}" class="${i + 1 === f.mes ? 'actual' : ''}">${m}</button>`).join('')}</div></div></section>
        ${D.falta512 && ctx.admin ? '<p class="pr-guia sr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Para adjuntar y cargar retenciones desde un archivo falta ejecutar en Supabase el script 512 (sat_retenciones_cargadas).</p>' : ''}
        ${A?.falta && ctx.admin ? '<p class="pr-guia sr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Para rebajar las retenciones de las cuentas por pagar y por cobrar falta ejecutar en Supabase el script 609.</p>' : ''}
        ${rev || !ctx.admin ? '' : `<div class="sf-barra sr-barra"><span class="sf-barra-t"><i class="ti ti-route" aria-hidden="true"></i> Descarga guiada</span>
          <a class="sf-pill ${pasos.abrir ? 'hecho' : ''}" href="${PORTAL_SAT_RET}" target="_blank" rel="noopener" data-accion="abrir" title="Agencia Virtual de la SAT › Retenciones (RetenIVA y Retenciones ISR) › Consulta de constancias, emitidas y recibidas"><span class="sf-n">${pasos.abrir ? '<i class="ti ti-check" aria-hidden="true"></i>' : 1}</span> Abrir Agencia Virtual <small>consulta de constancias</small></a>
          <button type="button" class="sf-pill ${pasos.fechas ? 'hecho' : ''}" data-accion="fechas" title="Copia las fechas del período para pegarlas en la consulta de constancias"><span class="sf-n">${pasos.fechas ? '<i class="ti ti-check" aria-hidden="true"></i>' : 2}</span> Copiar fechas <small>${fechasTxt()}</small></button>
          <label class="sf-pill sf-drop sf-drop-mini ${ocupado ? 'ocupado' : ''}" title="Arrastra aquí o elige el Excel o CSV descargado, o las constancias en PDF (o foto), emitidas o recibidas, de IVA o ISR. Puedes elegir varias a la vez."><input type="file" accept=".xlsx,.xls,.csv,.txt,.pdf,.jpg,.jpeg,.png" multiple hidden data-archivo><span class="sf-n">3</span><i class="ti ti-upload" aria-hidden="true"></i> Subir archivo <small>Excel, CSV o PDF</small></label>
          <span class="sf-barra-esp"></span>
          <button type="button" class="sf-pill" disabled title="Descarga automática con el web service del certificador, cuando esté disponible"><i class="ti ti-cloud-download" aria-hidden="true"></i> Descargar de la SAT <small>COFIDI · próximamente</small></button></div>`}
        ${rev ? panelRevision() : `${barraLotes}${panelSegmentos()}`}
        <p class="pr-guia sl-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${seg === 'COMPRAS' ? 'El ISR retenido se entera a la SAT dentro de los 10 días hábiles del mes siguiente y el IVA retenido (agentes de retención), por RetenIVA dentro de 15 días hábiles.' : 'El IVA retenido por clientes resta en la liquidación del IVA y el ISR retenido se acredita al ISR.'}</p></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    async function adjuntar(lista) {
      if (D.falta512) return window.FIN.aviso('Falta ejecutar en Supabase el script 512 (sat_retenciones_cargadas).');
      const files = [...(lista?.length != null ? lista : [lista])].filter(Boolean); if (!files.length) return;
      let filas = []; const fallos = [];
      ocupado = true; pintar();
      for (const fl of files) {
        try {
          if (/\.(pdf|jpe?g|png)$/i.test(fl.name) || /^image\/|pdf/.test(fl.type)) filas.push(...(await leerConstanciasPdf(fl, D.em?.nit, (t) => window.FIN.aviso(t))).map((x) => ({ ...x, fileObj: fl })));
          else filas.push(...(await leerRetenciones(fl, D.em?.nit)).map((x) => ({ ...x, archivo: fl.name })));
        } catch (e) { fallos.push(e.message || `No se pudo leer «${fl.name}»`); }
      }
      ocupado = false;
      if (!filas.length) { pintar(); return window.FIN.aviso(fallos.join(' · ') || 'No se pudo leer el archivo'); }
      if (fallos.length) window.FIN.aviso(fallos.join(' · '));
      const file = { name: files.length === 1 ? files[0].name : `${files.length} archivos (${files.map((x) => x.name).join(', ')})`.slice(0, 200) };
      // Constancias ya cargadas (en cualquier período) o ya registradas en compras y recibos.
      const k = (x) => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      const cs = [...new Set(filas.map((x) => x.constancia).filter(Boolean))], ya = new Set(), yaNum = new Map();
      for (let i = 0; i < cs.length; i += 200) { const r = await sb.from('sat_retenciones_cargadas').select('sentido, tipo, constancia, archivo, periodo').eq('localidad_id', ctx.sel.loc).in('constancia', cs.slice(i, i + 200)); (r.data || []).forEach((x) => { ya.add(`${x.sentido}|${x.tipo}|${k(x.constancia)}`); yaNum.set(k(x.constancia), x); }); }
      const reg = new Set([...D.compras.map((c) => k(c.formulario)), ...D.retenciones.filter((x) => !x.cargada).map((x) => k(x.constancia))].filter(Boolean));
      const mes = iniMes(f.anio, f.mes).slice(0, 7);
      rev = { archivo: file.name, filas: filas.map((x) => ({ ...x, incluir: true })) };
      const estado = () => { const vistos = new Set(); rev.filas.forEach((x) => {
        const c = `${x.sentido}|${x.tipo}|${k(x.constancia)}`;
        if (x.anulada) x.cargadaEn = x.constancia ? yaNum.get(k(x.constancia)) || null : null;
        x.estado = x.anulada ? 'ANULADA' : x.ajena ? 'OTRA EMPRESA' : x.constancia && ya.has(c) ? 'YA CARGADA' : x.constancia && vistos.has(c) ? 'REPETIDA' : x.constancia && reg.has(k(x.constancia)) ? 'REGISTRADA' : x.fecha && x.fecha.slice(0, 7) !== mes ? 'OTRO MES' : 'NUEVA';
        if (x.constancia) vistos.add(c);
      }); };
      estado(); rev.filas.forEach((x) => { if (['YA CARGADA', 'REPETIDA', 'REGISTRADA', 'OTRA EMPRESA', 'ANULADA'].includes(x.estado)) x.incluir = false; });
      const anuladas = rev.filas.filter((x) => x.anulada);
      if (anuladas.length) window.FIN.aviso(anuladas.map(textoAnulada).join(' · '));
      rev.estado = estado;
      const ok = rev.filas.filter((x) => x.incluir), listos = ok.length && ok.every((x) => x.sentido && x.tipo && !x.pdf);
      if (listos) {
        const n = (s) => ok.filter((x) => x.sentido === s).length, otro = ok.filter((x) => x.estado === 'OTRO MES').length, fuera = rev.filas.length - ok.length;
        if (confirm(`Se reconocieron ${ok.length} retenciones de «${file.name}»: ${n('COMPRAS')} de compras y ${n('VENTAS')} de ventas, por ${q(sum(ok.map((x) => x.monto)))}.${otro ? `
${otro} ${otro > 1 ? 'tienen' : 'tiene'} fecha de otro mes y se ${otro > 1 ? 'cargan' : 'carga'} igual a este período.` : ''}${fuera ? `
${fuera} se omiten (ya cargadas, repetidas o registradas).` : ''}

¿Cargarlas al período ${MES[f.mes - 1]} ${f.anio}?
(Cancelar para revisarlas antes.)`)) return cargarRev(true);
      }
      pintar();
    }
    async function cargarRev(sinPreguntar) {
      const ok = rev.filas.filter((x) => x.incluir && x.sentido && x.tipo); if (!ok.length || ocupado) return;
      if (!sinPreguntar && !confirm(`¿Cargar ${ok.length} retenciones (${q(sum(ok.map((x) => x.monto)))}) al período ${MES[f.mes - 1]} ${f.anio}?`)) return;
      ocupado = true;
      const lote = crypto.randomUUID(), per = iniMes(f.anio, f.mes);
      const compra = (x) => (x.sentido !== 'COMPRAS' ? null : D.compras.find((c) => nitN(c.nit) === nitN(x.nit) && soloDig(c.documento) && soloDig(c.documento) === soloDig(x.numero))?.id || null);
      // PDF o foto de cada constancia al bucket privado (script 533); sin el bucket se carga igual, sin el archivo.
      const rutas = new Map(); let sinArchivo = false;
      for (const fl of [...new Set(ok.map((x) => x.fileObj).filter(Boolean))]) {
        const ruta = `${ctx.sel.org}/${ctx.sel.loc}/${per.slice(0, 7)}/${lote}/${fl.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-120)}`;
        const { error } = await sb.storage.from('sat-retenciones').upload(ruta, fl, { contentType: fl.type || undefined, upsert: true }).catch((e) => ({ error: e }));
        if (error) sinArchivo = true; else rutas.set(fl, ruta);
      }
      const regs = ok.map((x) => ({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, periodo: per, sentido: x.sentido, tipo: x.tipo, constancia: x.constancia || null, fecha: x.fecha, nit: x.nit || null, nombre: x.nombre || null,
        serie: x.serie || null, numero: x.numero || null, autorizacion: x.autorizacion || null, base: r2(x.base), porcentaje: x.porcentaje, monto: r2(x.monto), ...(x.detalle?.length ? { detalle: x.detalle.map(({ doc, ...d }) => ({ ...d, doc })) } : {}), ...(rutas.get(x.fileObj) ? { archivo_ruta: rutas.get(x.fileObj) } : {}), compra_id: compra(x), lote, archivo: (rev.filas.length && new Set(ok.map((y) => y.archivo)).size === 1 ? ok[0].archivo : rev.archivo) || rev.archivo }));
      try {
        let sinDetalle = false;
        for (let i = 0; i < regs.length; i += 500) {
          let { error } = await sb.from('sat_retenciones_cargadas').insert(regs.slice(i, i + 500));
          if (error && /archivo_ruta/.test(error.message || '')) { sinArchivo = true; regs.forEach((r) => delete r.archivo_ruta); ({ error } = await sb.from('sat_retenciones_cargadas').insert(regs.slice(i, i + 500))); }
          if (error && /detalle/.test(error.message || '')) { sinDetalle = true; regs.forEach((r) => delete r.detalle); ({ error } = await sb.from('sat_retenciones_cargadas').insert(regs.slice(i, i + 500))); }
          if (error) throw error;
        }
        const faltan = [sinDetalle ? 'el detalle de retenciones (script 532)' : '', sinArchivo && rutas.size === 0 ? 'el PDF de la constancia (script 533)' : ''].filter(Boolean);
        if (faltan.length) setTimeout(() => window.FIN.aviso(`Se cargaron sin ${faltan.join(' ni ')}: falta ejecutarlo en Supabase.`), 2500);
      } catch (e) { ocupado = false; await sb.from('sat_retenciones_cargadas').delete().eq('lote', lote); return window.FIN.aviso(window.UI.traducirError(e)); }
      ocupado = false; if (!ok.some((x) => x.sentido === seg)) seg = ok[0].sentido; segFijo = true; soloRev = false; await cargar();
      const mias = [...(D.retCompras || []), ...D.retenciones].filter((x) => x.lote === lote), sin = A?.falta ? 0 : mias.filter((x) => !A.docs.has(x.id)).length;
      window.FIN.aviso(`${regs.length} retenciones cargadas${A?.falta ? '' : sin ? `: ${regs.length - sin} aplicadas a su factura y ${sin} por aplicar (elige la factura con «Aplicar a factura»)` : ' y aplicadas a su factura'}`);
      if (!A?.falta && mias.length > sin) await abrirPartida(cont.querySelector('[data-accion="contabilizar"]'));
    }
    cont.addEventListener('change', (e) => {
      if (e.target.matches('[data-archivo]')) { const fl = [...(e.target.files || [])]; e.target.value = ''; if (fl.length) adjuntar(fl); return; }
      if (e.target.matches('[data-rev-pdf]')) { const x = rev.filas[Number(e.target.dataset.revPdf)], k = e.target.dataset.campo, v = e.target.value.trim();
        if (k === 'factura') { const m = v.match(/^(.*)-([^-]*)$/); x.serie = m ? m[1].trim() : ''; x.numero = m ? m[2].trim() : v; }
        else if (k === 'base' || k === 'monto') x[k] = Math.abs(r2(Number(v) || 0)); else if (k === 'nit') x.nit = v.toUpperCase().replace(/[^0-9K]/g, ''); else x[k] = k === 'nombre' ? v.toUpperCase() : v || null;
        rev.estado(); return pintar(); }
      if (e.target.matches('[data-incluir]')) { rev.filas[Number(e.target.dataset.incluir)].incluir = e.target.checked; return pintar(); }
      if (e.target.matches('[data-rev]')) { rev.filas[Number(e.target.dataset.rev)][e.target.dataset.campo] = e.target.value; rev.estado(); return pintar(); }
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['anio', 'mes'].includes(e.target.name)) { f[e.target.name] = Number(e.target.value) || f[e.target.name]; return cargar(); }
    });
    cont.addEventListener('click', async (e) => {
      const vr = e.target.closest('[data-ver-rev]');
      if (vr) { const x = rev?.filas[Number(vr.dataset.verRev)]; if (x?.fileObj) verArchivo(URL.createObjectURL(x.fileObj), x.fileObj.name, x.fileObj.type, true); return; }
      const va = e.target.closest('[data-ver-arch]');
      if (va) { const { data, error } = await sb.storage.from('sat-retenciones').createSignedUrl(va.dataset.verArch, 600); if (error || !data?.signedUrl) return window.FIN.aviso('No se pudo abrir el archivo de la constancia.'); verArchivo(data.signedUrl, va.dataset.nombre, /\.(jpe?g|png)$/i.test(va.dataset.verArch) ? 'image/' : 'application/pdf'); return; }
      const co = e.target.closest('[data-accion="contabilizar"]'); if (co) { co.disabled = true; try { await abrirPartida(co); } finally { co.disabled = false; } return; }
      const sg = e.target.closest('[data-seg]'); if (sg) { seg = sg.dataset.seg; segFijo = true; soloRev = false; pintar(); return cont.querySelector(`[data-seg="${seg}"]`)?.focus(); }
      const sl = e.target.closest('[data-sel]'); if (sl) return elegir(sl.dataset.sel);
      const rf = e.target.closest('[data-rfil]'); if (rf) { soloRev = rf.dataset.rfil === 'rev'; pintar(); return cont.querySelector(`[data-rfil="${rf.dataset.rfil}"]`)?.focus(); }
      if (e.target.closest('[data-agrupa]')) { agrupa = !agrupa; localStorage.setItem('sat-ret-agrupa', agrupa ? 'si' : 'no'); pintar(); return cont.querySelector('[data-agrupa]')?.focus(); }
      const va2 = e.target.closest('[data-aplicadas]'); if (va2) { const s = va2.dataset.aplicadas; if (s !== seg) { seg = s; segFijo = true; soloRev = false; pintar(); } return abrirAplicadas(cont.querySelector(`[data-aplicadas="${s}"]`)); }
      const vc = e.target.closest('[data-cuenta]'); if (vc) return abrirCuenta(vc.dataset.cuenta, vc);
      const ap = e.target.closest('[data-aplicar]'); if (ap) return abrirAplicar(Number(ap.dataset.aplicar), ap);
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfgR(), ex.dataset.exp);
      const bt = e.target.closest('[data-tipo]'); if (bt) { f.tipo = bt.dataset.tipo; cont.querySelectorAll('[data-tipo]').forEach((b) => { b.classList.toggle('on', b === bt); b.setAttribute('aria-pressed', b === bt); }); return pintar(); }
      const bto = e.target.closest('[data-todas]'); if (bto && rev) { const [k, v] = bto.dataset.todas.split(':'); rev.filas.forEach((x) => { if (x.incluir || x.estado === 'NUEVA' || x.estado === 'OTRO MES') x[k] = v; }); rev.estado(); return pintar(); }
      const bm = e.target.closest('[data-mes]'); if (bm) { f.mes = Number(bm.dataset.mes); return cargar(); }
      const br = e.target.closest('[data-revertir]');
      if (br) { const l = lotes.find((x) => x.lote === br.dataset.revertir); if (!l || !confirm(`¿Revertir la carga «${l.archivo}»?\n\nSe quitan sus ${l.n} retenciones (${q(l.total)}) del período ${MES[f.mes - 1]} ${f.anio} y las facturas recuperan ese saldo.`)) return;
        const rs = await sb.from('sat_retenciones_cargadas').select('archivo_ruta').eq('lote', l.lote).eq('localidad_id', ctx.sel.loc);
        const { error } = await sb.from('sat_retenciones_cargadas').delete().eq('lote', l.lote).eq('localidad_id', ctx.sel.loc); if (error) return window.FIN.aviso(window.UI.traducirError(error));
        const rutasL = [...new Set((rs.data || []).map((r) => r.archivo_ruta).filter(Boolean))]; if (rutasL.length) await sb.storage.from('sat-retenciones').remove(rutasL);
        window.FIN.aviso('Carga revertida'); return cargar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'abrir') { pasos.abrir = true; setTimeout(pintar, 0); return; }
      if (a === 'fechas') { const t = fechasTxt(); try { await navigator.clipboard.writeText(t); window.FIN.aviso(`Fechas copiadas: ${t}`); } catch { window.FIN.aviso(`Fechas: ${t}`); } pasos.fechas = true; return pintar(); }
      if (a === 'cancelar-rev') { rev = null; return pintar(); }
      if (a === 'cargar-rev') return cargarRev();
      if (a === 'liquidacion') { try { sessionStorage.setItem('sat-liquidacion', JSON.stringify({ anio: f.anio, mes: f.mes })); } catch { /* sin almacenamiento */ } location.hash = '#/sat/liquidacion-impuestos'; }
    });
    // Flechas: arriba y abajo cambian de retención; izquierda y derecha, de segmento.
    cont.addEventListener('keydown', (e) => {
      const b = e.target.closest('[data-sel]'), t = e.target.closest('[data-seg]');
      if (b && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) { const l = [...cont.querySelectorAll('[data-sel]')], i = l.indexOf(b), d = e.key === 'Home' ? l[0] : e.key === 'End' ? l[l.length - 1] : l[i + (e.key === 'ArrowDown' ? 1 : -1)]; e.preventDefault(); if (d) elegir(d.dataset.sel, true); }
      if (t && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); cont.querySelector(`[data-seg="${seg === 'COMPRAS' ? 'VENTAS' : 'COMPRAS'}"]`)?.click(); }
    });
    cont.addEventListener('dragover', (e) => { const d = e.target.closest('.sr-barra .sf-drop'); if (!d) return; e.preventDefault(); d.classList.add('sobre'); });
    cont.addEventListener('dragleave', (e) => { const d = e.target.closest('.sr-barra .sf-drop'); if (d) d.classList.remove('sobre'); });
    cont.addEventListener('drop', (e) => { const d = e.target.closest('.sr-barra .sf-drop'); if (!d) return; e.preventDefault(); const fl = [...e.dataTransfer.files]; if (fl.length && !ocupado) adjuntar(fl); });
    iniciar();
  };

  // ===================== Resumen de IVA (año) =====================
  window.PANTALLAS['resumen-iva'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Resumen de IVA', icono: 'ti-chart-histogram', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Integraciones SAT · Reportes' });
    const { sb } = ctx;
    const f = { anio: new Date().getFullYear(), graficas: true };
    let cfg = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-chart-histogram'); return; }
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>`, botonesExp);
      ctx.pDet.innerHTML = '<p class="vacio">Calculando el año…</p>';
      try {
        const r = await sb.from('sat_periodos_fiscales').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio);
        if (r.error) return faltaScript(ctx, r.error);
        const hasta = `${f.anio}-12-31` < fmt.hoy() ? `${f.anio}-12-31` : fmt.hoy();
        const D = await datosFiscales(ctx, `${f.anio}-01-01`, hasta);
        let rem = 0; const filas = [], meses = [];
        // Cada casilla del mes: los documentos que la forman. En un mes cerrado, lo que cambió después del cierre va aparte.
        const CAS = [['ventas_gravadas', 'Ventas gravadas'], ['debito_fiscal', 'Débito'], ['compras_gravadas', 'Compras gravadas'], ['credito_fiscal', 'Crédito'], ['retenciones_iva', 'Retenciones'], ['iva_a_pagar', 'IVA a pagar']], doc = [];
        const casilla = (i, k) => { const L = meses[i], d = doc[i], per = `${MES[L.mes - 1]} ${f.anio}`, vs = [...d.ventas, ...d.notas], t = CAS.find((x) => x[0] === k)?.[1], rs = k === 'remanente_siguiente';
          if (rs || k === 'iva_a_pagar') { const peq = d.em?.regimen_iva === 'PEQUEÑO CONTRIBUYENTE', tot = r2(sum(vs.map((x) => x.total))), dif = r2(num(L.debito_fiscal) - num(L.credito_fiscal) - num(L.retenciones_iva) - num(L.remanente_anterior)), inv = rs ? -1 : 1;
            return peq ? CT().detTabla(t, ['Concepto', '$Valor'], [{ valores: ['Facturas y notas del mes', tot], det: dVentas('Facturas y notas del mes', vs, per) }, ['Tasa', '5 %']], { sub: per, total: ['IVA a pagar', r2(L.iva_a_pagar)] })
              : CT().detTabla(rs ? 'Remanente siguiente' : t, ['Concepto', '$Valor'], [['Débito fiscal', 'debito_fiscal', 1], ['Crédito fiscal', 'credito_fiscal', -1], ['Retenciones de IVA recibidas', 'retenciones_iva', -1], ['Remanente meses anteriores', 'remanente_anterior', -1]].map(([n, c, sg]) => ({ valores: [`${sg * inv < 0 ? '(−) ' : ''}${n}`, r2(sg * inv * num(L[c]))], det: c === 'remanente_anterior' ? remAnt(i) : casilla(i, c) })),
                { sub: per, total: rs ? ['Remanente siguiente', r2(L.remanente_siguiente)] : ['IVA a pagar', r2(L.iva_a_pagar)], nota: !rs && dif < 0 ? `Lo acreditable es mayor que el débito fiscal: ${q(-dif)} pasan al mes siguiente.` : '' }); }
          const [suma, det] = k === 'ventas_gravadas' ? [sum(vs.map((x) => x.gravado)), dVentas(t, vs.filter((x) => x.gravado), per, [M_VENTAS[0]])] : k === 'debito_fiscal' ? [sum(vs.map((x) => x.iva)), dVentas(t, vs.filter((x) => x.iva), per, [M_VENTAS[3], M_VENTAS[2]])]
            : k === 'compras_gravadas' ? [sum(d.compras.map((c) => c.bienes + c.servicios)), dCompras(t, d.compras.filter((c) => c.bienes + c.servicios), per, [M_COMPRAS[0]])] : k === 'credito_fiscal' ? [sum(d.compras.map((c) => c.iva)), dCompras(t, d.compras.filter((c) => c.iva), per, [M_COMPRAS[3], M_COMPRAS[2]])]
              : [sum(d.retenciones.filter((x) => x.tipo === 'IVA').map((x) => x.monto)), dRecibidas(t, d.retenciones.filter((x) => x.tipo === 'IVA'), per)];
          return Math.abs(num(L[k]) - suma) < 0.02 ? det : CT().detTabla(t, ['Concepto', '$Valor'], [{ valores: ['Documentos registrados hoy', r2(suma)], det }, ['Cambios posteriores al cierre', r2(num(L[k]) - suma)]], { sub: per }); };
        // El remanente que llega es el que dejó el mes anterior (si el mes se cerró con otro valor, no se puede abrir).
        const remAnt = (i) => (i && num(meses[i].remanente_anterior) && Math.abs(num(meses[i].remanente_anterior) - num(meses[i - 1].remanente_siguiente)) < 0.02 ? () => casilla(i - 1, 'remanente_siguiente')() : null);
        const dMes = (i) => () => CT().detTabla(`IVA de ${MES[meses[i].mes - 1]} ${f.anio}`, ['Casilla', '$Valor'], [...CAS.slice(0, 5), ['remanente_anterior', 'Remanente anterior'], CAS[5], ['remanente_siguiente', 'Remanente siguiente']].map(([k, t]) => ({ valores: [t, r2(meses[i][k])], det: k === 'remanente_anterior' ? remAnt(i) : num(meses[i][k]) ? casilla(i, k) : null })), { total: false })();
        const dAnio = (k) => CT().detTabla(CAS.find((x) => x[0] === k)[1], ['Mes', '$Valor'], meses.map((L, i) => ({ valores: [MES[L.mes - 1], r2(L[k])], det: casilla(i, k) })).filter((x) => x.valores[1]), { sub: String(f.anio) });
        for (let m = 1; m <= 12; m++) {
          const a = iniMes(f.anio, m); if (a > hasta) break;
          const p = (r.data || []).find((x) => x.mes === m && x.estado === 'CERRADO');
          const dm = { em: D.em, ventas: D.ventas.filter((x) => x.fecha.slice(5, 7) == m), notas: D.notas.filter((x) => x.fecha.slice(5, 7) == m), compras: D.compras.filter((x) => Number(x.periodo.slice(5, 7)) === m), retenciones: D.retenciones.filter((x) => Number(x.fecha.slice(5, 7)) === m) };
          const L = p || liquidar(dm, rem, f.anio, m); rem = num(L.remanente_siguiente);
          doc.push(dm); meses.push(L); filas.push({ det: dMes(meses.length - 1), valores: [MES[m - 1], r2(L.ventas_gravadas), r2(L.debito_fiscal), r2(L.compras_gravadas), r2(L.credito_fiscal), r2(L.retenciones_iva), r2(L.remanente_anterior), r2(L.iva_a_pagar), r2(L.remanente_siguiente), p ? 'Cerrado' : 'Calculado'] });
        }
        const S = (k) => r2(sum(meses.map((x) => x[k])));
        filas.push({ det: CT().detTabla('Total del año', ['Casilla', '$Valor'], CAS.map(([k, t]) => ({ valores: [t, S(k)], det: dAnio(k) })), { sub: String(f.anio), total: false }), valores: ['Total del año', S('ventas_gravadas'), S('debito_fiscal'), S('compras_gravadas'), S('credito_fiscal'), S('retenciones_iva'), '', S('iva_a_pagar'), '', ''], tipo: 'total' });
        cfg = { titulo: `Resumen de IVA ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Resumen IVA', archivo: `resumen_iva_${f.anio}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `NIT: ${D.em?.nit || '—'}`], filas,
          columnas: [col('Mes', 'texto', 12), col('Ventas gravadas', 'monto', 15), col('Débito', 'monto', 13), col('Compras gravadas', 'monto', 15), col('Crédito', 'monto', 13), col('Retenciones', 'monto', 13), col('Remanente ant.', 'monto', 13), col('IVA a pagar', 'monto', 13), col('Remanente sig.', 'monto', 13), col('Estado', 'texto', 10)],
          kpis: [['Débito del año', q(S('debito_fiscal')), '', dAnio('debito_fiscal')], ['Crédito del año', q(S('credito_fiscal')), '', dAnio('credito_fiscal')], ['IVA pagado / por pagar', q(S('iva_a_pagar')), 'ec-fin', dAnio('iva_a_pagar')], ['Meses cerrados', (r.data || []).filter((x) => x.estado === 'CERRADO').length, '', CT().detTabla('Meses cerrados', ['Mes', 'Cerrado por', '$IVA a pagar'], (r.data || []).filter((x) => x.estado === 'CERRADO').sort((x, y) => x.mes - y.mes).map((x) => [MES[x.mes - 1], x.cerrado_por || '', r2(x.iva_a_pagar)]))]],
          graficas: [G().columnas('IVA débito vs. crédito por mes (Q)', meses.map((x) => M3[x.mes - 1]), [{ nombre: 'Débito', color: G().COLORES.NARANJA, valores: meses.map((x) => num(x.debito_fiscal)) }, { nombre: 'Crédito', color: G().COLORES.VERDE, valores: meses.map((x) => num(x.credito_fiscal)) }]), G().columnas('IVA a pagar por mes (Q)', meses.map((x) => M3[x.mes - 1]), [{ nombre: 'IVA a pagar', color: G().COLORES.AZUL, valores: meses.map((x) => num(x.iva_a_pagar)) }])] };
      } catch (e) { return faltaScript(ctx, e); }
      pintar();
    }
    function pintar() { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="cl-banda">${esc(cfg.titulo)} · ${esc(cfg.parametros.join(' · '))}</div><div class="ec-kpis">${cfg.kpis.map(([t, v, c, d]) => kpi(t, v, c, d)).join('')}</div>${tabla(cfg, f.graficas)}</div>`; window.CUENTAS_XLSX.ajustarAlto(cont); }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (e.target.name === 'anio') { f.anio = Number(e.target.value) || f.anio; return cargar(); } if (e.target.name === 'graficas') { f.graficas = e.target.checked; pintar(); } });
    cont.addEventListener('click', (e) => { const ex = e.target.closest('[data-exp]'); if (ex) exportar(cfg, ex.dataset.exp, f.graficas); });
    iniciar();
  };

  // ===================== Calendario fiscal =====================
  // Vencimientos en días hábiles (lunes a viernes; no considera los asuetos oficiales: revisarlos en el calendario de la SAT).
  const habil = (d) => d.getDay() !== 0 && d.getDay() !== 6;
  const ultimoHabil = (a, m) => { const d = new Date(a, m, 0); while (!habil(d)) d.setDate(d.getDate() - 1); return d; };
  const nHabiles = (a, m, n) => { const d = new Date(a, m - 1, 1); let k = habil(d) ? 1 : 0; while (k < n) { d.setDate(d.getDate() + 1); if (habil(d)) k++; } return d; };
  const sig = (a, m) => (m === 12 ? [a + 1, 1] : [a, m + 1]);
  function obligaciones(em, anio) {
    const out = [];
    for (let m = 1; m <= 12; m++) {
      const [a2, m2] = sig(anio, m);
      if (em?.regimen_iva === 'PEQUEÑO CONTRIBUYENTE') out.push({ clave: 'IVA-PEQ', nombre: 'IVA pequeño contribuyente (5 %)', formulario: 'SAT-2046', periodo: m, vence: ultimoHabil(a2, m2) });
      else out.push({ clave: 'IVA', nombre: 'IVA régimen general', formulario: 'SAT-2237', periodo: m, vence: ultimoHabil(a2, m2) });
      out.push({ clave: 'LIBROS', nombre: 'Libros de compras y ventas (Asiste Libros)', formulario: 'Asiste Libros', periodo: m, vence: ultimoHabil(a2, m2) });
      if (em?.regimen_isr === 'SIMPLIFICADO') out.push({ clave: 'ISR-M', nombre: 'ISR régimen opcional simplificado', formulario: 'SAT-1311', periodo: m, vence: nHabiles(a2, m2, 10) });
      if (em?.agente_retencion_isr !== false) out.push({ clave: 'RET-ISR', nombre: 'Retenciones de ISR efectuadas', formulario: 'Declaraguate', periodo: m, vence: nHabiles(a2, m2, 10) });
      if (em?.agente_retencion_iva) out.push({ clave: 'RET-IVA', nombre: 'Retenciones de IVA (agente retenedor)', formulario: 'RetenIVA', periodo: m, vence: nHabiles(a2, m2, 15) });
      if (m % 3 === 0) {
        if (em?.regimen_isr !== 'SIMPLIFICADO') out.push({ clave: 'ISR-T', nombre: `ISR trimestral sobre utilidades (T${m / 3})`, formulario: 'SAT-1361', periodo: m, vence: nHabiles(a2, m2, 10) });
        out.push({ clave: 'ISO', nombre: `Impuesto de Solidaridad (T${m / 3})`, formulario: 'SAT-1608', periodo: m, vence: ultimoHabil(a2, m2) });
      }
    }
    out.push({ clave: 'ISR-A', nombre: 'ISR anual (declaración jurada y estados financieros)', formulario: 'SAT-1411', periodo: 0, vence: (() => { const d = new Date(anio + 1, 2, 31); while (!habil(d)) d.setDate(d.getDate() - 1); return d; })() });
    return out.sort((x, y) => x.vence - y.vence);
  }
  window.PANTALLAS['calendario-fiscal'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Calendario fiscal', icono: 'ti-calendar-due', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Integraciones SAT · Procesos' });
    const { sb } = ctx;
    const f = { anio: new Date().getFullYear(), ver: 'TODAS' };
    let em = null, pres = [], cfg = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-calendar-due'); return; }
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="campo"><span>Mostrar</span><select name="ver">${['TODAS', 'PENDIENTES', 'VENCIDAS', 'PRESENTADAS'].map((x) => `<option ${f.ver === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`, botonesExp);
      const [e, p] = await Promise.all([emisorDe(sb, ctx.sel.loc), sb.from('sat_obligaciones_presentadas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio)]);
      if (p.error) return faltaScript(ctx, p.error);
      em = e; pres = p.data || []; cfg = construir(); pintar();
    }
    function construir() {
      const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      const os = obligaciones(em, f.anio).map((o) => { const p = pres.find((x) => x.obligacion === o.clave && x.periodo === o.periodo); const dias = Math.round((o.vence - hoy) / 864e5); const est = p ? 'PRESENTADA' : dias < 0 ? 'VENCIDA' : dias <= 10 ? 'PRÓXIMA' : 'PENDIENTE'; return { ...o, p, dias, est }; })
        .filter((o) => f.ver === 'TODAS' || (f.ver === 'PENDIENTES' ? ['PENDIENTE', 'PRÓXIMA'].includes(o.est) : f.ver === 'VENCIDAS' ? o.est === 'VENCIDA' : o.est === 'PRESENTADA'));
      return { titulo: `Calendario fiscal ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Calendario fiscal', archivo: `calendario_fiscal_${f.anio}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Régimen IVA: ${em?.regimen_iva || 'GENERAL'} · ISR: ${em?.regimen_isr || 'UTILIDADES'}`, 'Vencimientos en días hábiles (sin asuetos)'], os,
        filas: os.map((o) => ({ valores: [o.vence.toLocaleDateString('es-GT'), o.nombre, o.formulario, o.periodo ? `${MES[o.periodo - 1]} ${f.anio}` : `Año ${f.anio}`, `¤${o.est}`, o.p ? `${fmt.fechaDia(o.p.fecha_presentacion)} · ${o.p.numero_acceso || ''}` : o.dias >= 0 ? `faltan ${o.dias} día(s)` : `vencida hace ${-o.dias} día(s)`, o.p ? r2(o.p.monto) : ''], attr: `data-o="${o.clave}" data-per="${o.periodo}"`, resaltar: o.est === 'VENCIDA' })),
        columnas: [col('Vence', 'texto', 11), col('Obligación', 'texto', 44), col('Formulario', 'texto', 14), col('Período', 'texto', 16), col('Estado', 'texto', 13), col('Presentación / plazo', 'texto', 28), col('Monto Q', 'monto', 14)] };
    }
    function pintar() {
      const c = cfg, n = (e) => c.os.filter((o) => o.est === e).length;
      const dO = (titulo, est) => CT().detTabla(titulo, ['Vence', 'Obligación', 'Formulario', 'Período', 'Estado', '$Monto'], c.os.filter((o) => !est || o.est === est).map((o) => [o.vence.toLocaleDateString('es-GT'), o.nombre, o.formulario, o.periodo ? `${MES[o.periodo - 1]} ${f.anio}` : `Año ${f.anio}`, o.est, o.p ? r2(o.p.monto) : '']), { sub: String(f.anio) });
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="cl-banda">${esc(c.titulo)} · ${esc(c.parametros.join(' · '))}</div>
        <div class="ec-kpis">${kpi('Obligaciones', c.os.length, '', dO('Obligaciones'))}${kpi('Presentadas', n('PRESENTADA'), 'ec-fin', dO('Presentadas', 'PRESENTADA'))}${kpi('Próximas (10 días)', n('PRÓXIMA'), n('PRÓXIMA') ? 'ec-alerta' : '', dO('Próximas (10 días)', 'PRÓXIMA'))}${kpi('Vencidas', n('VENCIDA'), n('VENCIDA') ? 'ec-alerta' : '', dO('Vencidas', 'VENCIDA'))}</div>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Las obligaciones salen del régimen registrado en Datos del emisor. Toca una obligación para ver su cálculo según el régimen y registrar su presentación. Verifica los asuetos en el calendario oficial de la SAT.</p>
        ${tabla(c, false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (e.target.name === 'anio') { f.anio = Number(e.target.value) || f.anio; return cargar(); } if (e.target.name === 'ver') { f.ver = e.target.value; cfg = construir(); pintar(); } });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg, ex.dataset.exp, false);
      const tr = e.target.closest('tr[data-o]'); if (!tr) return;
      const o = cfg.os.find((x) => x.clave === tr.dataset.o && String(x.periodo) === tr.dataset.per);
      if (!e.altKey) { try { sessionStorage.setItem('sat-obligacion', JSON.stringify({ anio: f.anio, mes: o.periodo || 12, clave: o.clave })); } catch { /* sin almacenamiento */ } location.hash = '#/sat/impuestos-regimen'; return; }
      if (!ctx.admin) return;
      if (o.p) { if (!confirm(`¿Quitar el registro de presentación de «${o.nombre}»?`)) return; await sb.from('sat_obligaciones_presentadas').delete().eq('id', o.p.id); return cargar(); }
      const acceso = prompt(`Presentación de «${o.nombre}» (${o.periodo ? MES[o.periodo - 1] : 'anual'} ${f.anio}).\nNúmero de acceso o formulario de Declaraguate:`); if (acceso == null) return;
      const monto = prompt('Monto pagado (Q):', '0'); if (monto == null) return;
      const { error } = await sb.from('sat_obligaciones_presentadas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, obligacion: o.clave, anio: f.anio, periodo: o.periodo, formulario: o.formulario, numero_acceso: acceso.trim() || null, monto: num(monto), usuario: (window.FIN.perfil()?.usuario || '').toUpperCase() });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      window.FIN.aviso('Presentación registrada'); cargar();
    });
    iniciar();
  };
  // ===================== Cálculo de impuestos del régimen =====================
  // Contabilidad del período para ISR y la base del ISO: ingresos, costos y gastos (estado de resultados) y activo.
  // Fecha contable de la partida: el día en que se registró si cae en su período (año y mes); si se registró después
  // (partidas migradas o atrasadas) cuenta el último día de su período.
  const fechaContable = (p) => { const d = new Date(p.fecha).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }); const per = `${p.anio}-${String(p.mes).padStart(2, '0')}`; if (d.slice(0, 7) === per) return d; return d < `${per}-01` ? `${per}-01` : new Date(Date.UTC(p.anio, p.mes, 0)).toISOString().slice(0, 10); };
  async function contaPeriodo(sb, loc, desde, hasta) {
    const ls = await window.LINEAS_CONTABLES.leer(sb, { locs: [loc], anioHasta: Number(hasta.slice(0, 4)) }).then((ls) => ls.map((l) => ({ ...l, partidas: { ...l.partidas, fecha: fechaContable(l.partidas) } })).filter((l) => l.partidas.fecha <= hasta && !['PCE', 'PA'].includes(l.partidas.cierre_ejercicio)));
    const ids = [...new Set(ls.map((l) => l.cuenta_id))];
    const cs = []; for (let i = 0; i < ids.length; i += 300) cs.push(...((await sb.from('cuentas').select('id, codigo, nombre, tipo_cuenta_id').in('id', ids.slice(i, i + 300))).data || []));
    const ts = window.LINEAS_CONTABLES.conReporte((await sb.from('tipos_cuenta').select('id, codigo, tipo_operacion, reporte_financiero, descripcion').eq('localidad_id', loc)).data);
    const tc = new Map(cs.map((c) => [c.id, ts.find((t) => t.id === c.tipo_cuenta_id)]));
    let ingresos = 0, egresos = 0, activo = 0; const meses = {};
    // ctas: movimiento de cada cuenta por mes (I ingresos, E costos y gastos, A activo), para el detalle de la liquidación
    const datos = new Map(cs.map((c) => [c.id, c])), ctas = new Map();
    const sumar = (clase, l, monto) => { const k = `${clase}${l.cuenta_id}`, x = datos.get(l.cuenta_id) || {}, m = l.partidas.fecha.slice(0, 7); if (!ctas.has(k)) ctas.set(k, { clase, codigo: x.codigo || '', nombre: x.nombre || '', meses: {} }); const p = ctas.get(k).meses[m] ||= { monto: 0, n: 0 }; p.monto += monto; p.n++; };
    ls.forEach((l) => { const t = tc.get(l.cuenta_id); if (!t) return; const d = num(l.debe), h = num(l.haber);
      if (t.reporte_financiero === 'E' && l.partidas.fecha >= desde) { const m = meses[l.partidas.fecha.slice(0, 7)] ||= { ingresos: 0, egresos: 0 }; if (t.tipo_operacion === 'HABER-DEBE') { ingresos += h - d; m.ingresos += h - d; sumar('I', l, h - d); } else { egresos += d - h; m.egresos += d - h; sumar('E', l, d - h); } }
      if (t.reporte_financiero === 'B' && t.tipo_operacion === 'DEBE-HABER' && /ACTIVO/i.test(t.descripcion || '')) { activo += d - h; sumar('A', l, d - h); } });
    return { ingresos, egresos, utilidad: ingresos - egresos, activo, meses, ctas: [...ctas.values()].sort((a, b) => String(a.codigo).localeCompare(String(b.codigo))) };
  }
  window.PANTALLAS['impuestos-regimen'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Cálculo de impuestos del régimen', icono: 'ti-receipt-tax', clase: 'bk-movimientos bm-solo cx-rep pr-rep sat-reg', grupo: 'Integraciones SAT · Procesos' });
    const { sb } = ctx;
    const h = new Date(); h.setMonth(h.getMonth() - 1);
    const f = { anio: h.getFullYear(), mes: h.getMonth() + 1, opcionIsr: 'CIERRE' };
    try { const x = JSON.parse(sessionStorage.getItem('sat-obligacion') || 'null'); if (x) { f.anio = x.anio; f.mes = x.mes || 12; f.foco = x.clave; sessionStorage.removeItem('sat-obligacion'); } } catch { /* sin almacenamiento */ }
    let secciones = [], pres = [], em = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-receipt-tax'); return; }
      ctx.filtros('<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="' + f.anio + '" min="2000" max="2999"></label><label class="campo"><span>Mes del período</span><select name="mes">' + MES.map((m, i) => '<option value="' + (i + 1) + '" ' + (f.mes === i + 1 ? 'selected' : '') + '>' + m + '</option>').join('') + '</select></label><label class="campo"><span>ISR trimestral</span><select name="opcionIsr"><option value="CIERRE" ' + (f.opcionIsr === 'CIERRE' ? 'selected' : '') + '>Cierre contable parcial</option><option value="ESTIMADA" ' + (f.opcionIsr === 'ESTIMADA' ? 'selected' : '') + '>Renta estimada (8 % de ingresos)</option></select></label>', '<button type="button" class="boton secundario-sm" data-ir-ret title="Retenciones de compras y ventas del período"><i class="ti ti-receipt-refund" aria-hidden="true"></i> Retenciones</button>' + botonesExp);
      ctx.pDet.innerHTML = '<p class="vacio">Calculando las obligaciones del régimen…</p>';
      try { await calcular(); } catch (e) { return faltaScript(ctx, e); }
      pintar();
    }
    async function calcular() {
      em = await emisorDe(sb, ctx.sel.loc);
      const a = iniMes(f.anio, f.mes), b = finMes(f.anio, f.mes);
      const obl = obligaciones(em, f.anio).filter((o) => o.periodo === f.mes || (o.clave === 'ISR-A' && f.mes === 12));
      const [D, pr, per] = await Promise.all([datosFiscales(ctx, a, b), sb.from('sat_obligaciones_presentadas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio), sb.from('sat_periodos_fiscales').select('*').eq('localidad_id', ctx.sel.loc)]);
      pres = pr.data || [];
      const ant = (per.data || []).find((p) => p.anio === f.anio && p.mes === f.mes && p.estado === 'CERRADO');
      const rd = await remanenteDe(ctx, per.data || [], f.anio, f.mes), ra = ant ? { ...rd, rem: num(ant.remanente_anterior) } : rd; // cerrado: el que se guardó
      const L = liquidar(D, ra.rem, f.anio, f.mes);
      // RetenIVA: si hay IVA retenido a proveedores aunque el emisor no esté marcado como agente, también se muestra.
      const ivaRetProv = sum(D.compras.map((c) => c.retIva || 0)) + sum((D.retCompras || []).filter((x) => x.tipo === 'IVA').map((x) => x.monto));
      if (ivaRetProv > 0 && !obl.some((o) => o.clave === 'RET-IVA')) { const [a2, m2] = sig(f.anio, f.mes); obl.push({ clave: 'RET-IVA', nombre: 'Retenciones de IVA (agente retenedor)', formulario: 'RetenIVA', periodo: f.mes, vence: nHabiles(a2, m2, 15) }); }
      // det: función con el detalle que integra el rubro; su resumen va en la columna «Detalle» del PDF y el Excel.
      const fila = (t, v, tipo, det) => { const d = det && Math.abs(num(v)) > 0.004 ? det : null; return { valores: [t, d ? d().pista : '', typeof v === 'number' ? r2(v) : v], tipo, det: d }; };
      const { pl, detVentas, detCredito, detRetenidas, detRetProveedores, detLibroCompras, detConteo, detRemanente, detCalculo, detCuentas } = detallesFiscales({ D, pasos: ra.pasos || [] });
      const docsV = [...D.ventas, ...D.notas], ym = (a2, m2) => `${a2}-${String(m2).padStart(2, '0')}`;
      const nC = 'Movimiento de las partidas contables del período, por cuenta (sin las de cierre).';
      const detIngresos = () => detVentas([['Total Q', (d) => d.total], ['IVA Q', (d) => d.iva], ['Ingreso sin IVA Q', (d) => d.gravado + d.exento]], 'Facturas y notas emitidas en el mes, gravadas y exentas, sin IVA; las notas de crédito restan.');
      const detIva = (t, n) => detCalculo('Débito − crédito − retenciones − remanente', n, [['Débito fiscal', L.debito_fiscal], ['(−) Crédito fiscal', -L.credito_fiscal], ['(−) Retenciones de IVA recibidas', -L.retenciones_iva], ['(−) Remanente meses anteriores', -L.remanente_anterior]], t, Math.abs(L.debito_fiscal - L.credito_fiscal - L.retenciones_iva - L.remanente_anterior));
      const presentados = (clave, t) => () => { const l = pres.filter((p) => p.obligacion === clave); return detCalculo(pl(l.length, 'presentación', 'presentaciones'), 'Presentaciones registradas en el año.', l.map((p) => [`${MES[p.periodo - 1] || p.periodo}${p.numero_acceso ? ` · ${p.numero_acceso}` : ''}`, num(p.monto)]), t, sum(l.map((p) => p.monto))); };
      const ventasNetas = sum([...D.ventas, ...D.notas].map((d) => d.gravado + d.exento));
      let conta = null, contaAnt = null;
      const necesitaConta = obl.some((o) => ['ISR-T', 'ISO', 'ISR-A'].includes(o.clave));
      if (necesitaConta) {
        const t = Math.ceil(f.mes / 3), iniT = iniMes(f.anio, (t - 1) * 3 + 1);
        conta = obl.some((o) => o.clave === 'ISR-A') && f.mes === 12 ? await contaPeriodo(sb, ctx.sel.loc, f.anio + '-01-01', f.anio + '-12-31') : await contaPeriodo(sb, ctx.sel.loc, iniT, b);
        if (obl.some((o) => o.clave === 'ISO')) contaAnt = await contaPeriodo(sb, ctx.sel.loc, (f.anio - 1) + '-01-01', (f.anio - 1) + '-12-31');
      }
      // Pagos de ISR trimestral e ISO del año ya registrados como presentados (acreditables en el anual).
      const pagado = (clave) => sum(pres.filter((p) => p.obligacion === clave).map((p) => p.monto));
      secciones = obl.map((o) => {
        let filas = [], total = 0, nota = '', det = null;
        if (o.clave === 'IVA') { filas = [fila('Débito fiscal (IVA de ventas y notas)', L.debito_fiscal, '', () => detVentas([['Total Q', (d) => d.total], ['Gravado sin IVA Q', (d) => d.gravado], ['IVA débito Q', (d) => d.iva]], 'IVA de las facturas y notas emitidas en el mes; las notas de crédito restan.')), fila('(−) Crédito fiscal (IVA de compras del período)', -L.credito_fiscal, '', detCredito), fila(`(−) Retenciones de IVA recibidas (${D.retenciones.filter((x) => x.tipo === 'IVA').length})`, -L.retenciones_iva, '', () => detRetenidas('IVA')), fila('(−) Remanente del período anterior', -L.remanente_anterior, '', detRemanente), fila('Remanente para el período siguiente', L.remanente_siguiente, 'subtotal', () => detIva('Remanente para el período siguiente', 'Lo acreditable es mayor que el débito fiscal: la diferencia pasa al mes siguiente.'))]; total = L.iva_a_pagar; det = () => detIva('IVA a pagar', 'El débito fiscal es mayor que lo acreditable: la diferencia se paga.'); nota = 'Liquidación del mes; se presenta junto con el detalle de Asiste Libros.'; }
        else if (o.clave === 'IVA-PEQ') { filas = [fila('Ingresos del mes', ventasNetas, '', detIngresos), fila('Tasa del régimen', '5 %')]; total = ventasNetas * 0.05; det = () => detCalculo('Ingresos × 5 %', 'Tarifa fija del pequeño contribuyente sobre los ingresos del mes.', [['Ingresos del mes', ventasNetas], ['Tasa', '5 %']], 'IVA a pagar', total); nota = 'Pequeño contribuyente: 5 % sobre los ingresos brutos, sin crédito fiscal.'; }
        else if (o.clave === 'LIBROS') { filas = [fila('Documentos de venta', String(docsV.length), '', () => detConteo(docsV, 'Facturas y notas emitidas en el mes.')), fila('Ventas: total del libro', sum(docsV.map((d) => d.total)), '', () => detVentas([['Gravado Q', (d) => d.gravado], ['Exento Q', (d) => d.exento], ['IVA débito Q', (d) => d.iva], ['Total Q', (d) => d.total]], 'Facturas y notas del mes, como salen en el Libro de ventas.')), fila('Documentos de compra', String(D.compras.length), '', () => detConteo(D.compras, 'Compras activas presentadas en el mes.')), fila('Compras: total del libro', sum(D.compras.map((c) => c.total)), '', detLibroCompras)]; total = 0; nota = 'Sin pago: genera el Libro de ventas y el Libro de compras (Reportes) y súbelos en Asiste Libros.'; }
        else if (o.clave === 'ISR-M') { const base = ventasNetas, tramo1 = Math.min(base, 30000) * 0.05, tramo2 = Math.max(0, base - 30000) * 0.07; filas = [fila('Ingresos del mes (sin IVA)', base, '', detIngresos), fila('5 % sobre los primeros Q 30,000', tramo1, '', () => detCalculo(`${q(Math.min(base, 30000))} × 5 %`, 'Primer tramo de la tarifa del régimen opcional simplificado.', [['Ingresos hasta Q 30,000', Math.min(base, 30000)], ['Tarifa', '5 %']], 'ISR del primer tramo', tramo1)), fila('7 % sobre el excedente', tramo2, '', () => detCalculo(`${q(base - 30000)} × 7 %`, 'Segundo tramo de la tarifa del régimen opcional simplificado.', [['Ingresos del mes', base], ['(−) Primer tramo', -30000], ['Excedente', base - 30000], ['Tarifa', '7 %']], 'ISR del excedente', tramo2)), fila(`(−) ISR retenido por los clientes (${D.retenciones.filter((x) => x.tipo === 'ISR').length})`, -L.retenciones_isr, '', () => detRetenidas('ISR'))]; total = Math.max(0, tramo1 + tramo2 - L.retenciones_isr); det = () => detCalculo('5 % + 7 % − retenido', 'Impuesto de los dos tramos menos lo que ya retuvieron los clientes.', [['5 % sobre los primeros Q 30,000', tramo1], ['7 % sobre el excedente', tramo2], ['(−) ISR retenido por los clientes', -L.retenciones_isr]], 'ISR mensual a pagar', total); nota = 'Régimen opcional simplificado sobre ingresos de actividades lucrativas (Decreto 10-2012, art. 44).'; }
        else if (o.clave === 'RET-ISR') { const prov = sum(D.compras.map((c) => c.retIsr)) + sum((D.retCompras || []).filter((x) => x.tipo === 'ISR').map((x) => x.monto)); filas = [fila('ISR retenido a proveedores (facturas del mes y constancias cargadas)', prov, '', () => detRetProveedores('ISR'))]; total = prov; det = () => detRetProveedores('ISR'); nota = 'Retenciones efectuadas como agente; el ISR de asalariados sale de las planillas pagadas en Nóminas.'; }
        else if (o.clave === 'RET-IVA') { const prov = sum(D.compras.map((c) => c.retIva)) + sum((D.retCompras || []).filter((x) => x.tipo === 'IVA').map((x) => x.monto)); filas = [fila('IVA retenido a proveedores (constancias emitidas y cargadas)', prov, '', () => detRetProveedores('IVA'))]; total = prov; det = () => detRetProveedores('IVA'); nota = 'Agente de retención del IVA: se entera mediante RetenIVA.'; }
        else if (o.clave === 'ISR-T') {
          // Solo los meses del trimestre: en diciembre la contabilidad se lee de todo el año (para el ISR anual).
          const t = Math.ceil(f.mes / 3), delT = Object.entries(conta.meses).filter(([m]) => m >= ym(f.anio, (t - 1) * 3 + 1) && m <= ym(f.anio, f.mes)).map(([, x]) => x);
          const T = { ingresos: sum(delT.map((x) => x.ingresos)), egresos: sum(delT.map((x) => x.egresos)) }; T.utilidad = T.ingresos - T.egresos;
          const ct = (clase) => () => detCuentas(conta.ctas, clase, ym(f.anio, (t - 1) * 3 + 1), ym(f.anio, f.mes), nC);
          const d25 = (base) => () => detCalculo('Renta × 25 %', '', [['Renta imponible del trimestre', base], ['Tarifa', '25 %']], 'ISR del trimestre', base * 0.25);
          if (f.opcionIsr === 'ESTIMADA') { const renta = T.ingresos * 0.08; filas = [fila('Ingresos del trimestre T' + t + ' (contabilidad)', T.ingresos, '', ct('I')), fila('Renta imponible estimada (8 %)', renta, '', () => detCalculo('Ingresos × 8 %', 'Opción de renta imponible estimada (Decreto 10-2012, art. 38).', [['Ingresos del trimestre', T.ingresos], ['Porcentaje', '8 %']], 'Renta imponible estimada', renta)), fila('ISR 25 %', renta * 0.25, '', d25(renta))]; total = renta * 0.25; det = d25(renta); nota = 'Opción de renta imponible estimada: 8 % de los ingresos brutos del trimestre (art. 38).'; }
          else { const ut = Math.max(0, T.utilidad); filas = [fila('Ingresos del trimestre T' + t, T.ingresos, '', ct('I')), fila('(−) Costos y gastos del trimestre', -T.egresos, '', ct('E')), fila('Utilidad del trimestre (cierre contable parcial)', T.utilidad, 'subtotal', () => detCalculo('Ingresos − costos y gastos', '', [['Ingresos del trimestre', T.ingresos], ['(−) Costos y gastos', -T.egresos]], 'Utilidad del trimestre', T.utilidad)), fila('ISR 25 % sobre la utilidad', ut * 0.25, '', d25(ut))]; total = ut * 0.25; det = d25(ut); nota = 'Opción de cierre contable parcial (art. 38); el ISO pagado puede acreditarse al ISR.'; }
        }
        else if (o.clave === 'ISO') { const b1 = contaAnt.activo / 4, b2 = contaAnt.ingresos / 4, base = Math.max(b1, b2), y = f.anio - 1; det = () => detCalculo('1 % de la base', 'Cuota trimestral del ISO, calculada con el cierre del año anterior.', [['Base: la mayor', base], ['Tarifa', '1 %']], 'Cuota trimestral', base * 0.01);
          filas = [fila('Activo neto al cierre del año anterior', contaAnt.activo, '', () => detCuentas(contaAnt.ctas, 'A', '', `${y}-12`, `Saldo de las cuentas de activo al 31/12/${y}, según la contabilidad.`)), fila('Ingresos brutos del año anterior', contaAnt.ingresos, '', () => detCuentas(contaAnt.ctas, 'I', `${y}-01`, `${y}-12`, `Ingresos contables del año ${y}, por cuenta (sin las partidas de cierre).`)),
            fila('Base trimestral: la mayor entre 1/4 del activo y 1/4 de los ingresos', base, 'subtotal', () => detCalculo(b1 >= b2 ? 'La del activo neto' : 'La de los ingresos', 'Se toma la mayor de las dos (Decreto 73-2008, art. 7).', [['1/4 del activo neto', b1], ['1/4 de los ingresos brutos', b2]], 'Base trimestral', base)), fila('Cuota trimestral (1 % de la base)', base * 0.01, '', det), fila('ISO del año (4 cuotas)', base * 0.01 * 4, '', () => detCalculo('Cuota × 4', '', [['Cuota trimestral', base * 0.01], ['Cuotas', '4']], 'ISO del año', base * 0.04))]; total = base * 0.01; nota = 'Ley del ISO (Decreto 73-2008): 1 % de la base, pagado en 4 cuotas; acreditable al ISR.'; }
        else if (o.clave === 'ISR-A') { const ut = Math.max(0, conta.utilidad), isr = ut * 0.25, pt = pagado('ISR-T'), iso = pagado('ISO'), ct = (clase) => () => detCuentas(conta.ctas, clase, ym(f.anio, 1), ym(f.anio, 12), nC);
          filas = [fila('Ingresos del año', conta.ingresos, '', ct('I')), fila('(−) Costos y gastos del año', -conta.egresos, '', ct('E')), fila('Renta imponible (utilidad contable; ajusta los gastos no deducibles)', conta.utilidad, 'subtotal', () => detCalculo('Ingresos − costos y gastos', '', [['Ingresos del año', conta.ingresos], ['(−) Costos y gastos del año', -conta.egresos]], 'Utilidad del año', conta.utilidad)), fila('ISR 25 %', isr, '', () => detCalculo('Utilidad × 25 %', '', [['Renta imponible del año', ut], ['Tarifa', '25 %']], 'ISR anual', isr)), fila('(−) Pagos trimestrales registrados', -pt, '', presentados('ISR-T', 'Pagos trimestrales registrados')), fila('(−) ISO acreditado registrado', -iso, '', presentados('ISO', 'ISO acreditado registrado'))]; total = Math.max(0, isr - pt - iso); det = () => detCalculo('ISR − pagos − ISO', '', [['ISR 25 %', isr], ['(−) Pagos trimestrales registrados', -pt], ['(−) ISO acreditado registrado', -iso]], 'ISR anual a pagar', total); nota = 'Declaración anual con estados financieros; antes de presentarla ajusta los gastos no deducibles y las rentas exentas.'; }
        const p = pres.find((x) => x.obligacion === o.clave && x.periodo === o.periodo);
        return { o, filas, total: r2(total), nota, p, cerrado: !!ant, det: total > 0.004 ? det : null };
      });
    }
    const cfgTodo = () => ({ titulo: 'Impuestos del régimen · ' + MES[f.mes - 1] + ' ' + f.anio, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Impuestos', archivo: 'impuestos_' + f.anio + '_' + f.mes, firmas: ['Contador registrado', 'Representante legal'],
      parametros: ['Empresa: ' + empresaDe(ctx), 'NIT: ' + (em?.nit || '—'), 'IVA ' + (em?.regimen_iva || 'GENERAL') + ' · ISR ' + (em?.regimen_isr || 'UTILIDADES')],
      columnas: [col('Concepto', 'texto', 56), col('Detalle', 'texto', 30), col('Q', 'monto', 16)],
      filas: secciones.flatMap((x) => [{ valores: [x.o.nombre + ' · ' + x.o.formulario + ' · vence ' + x.o.vence.toLocaleDateString('es-GT')], tipo: 'grupo', combinar: true }, ...x.filas, { valores: ['A PAGAR', x.p ? 'Presentada: ' + (x.p.numero_acceso || '') : '', x.total], tipo: 'total' }]) });
    // Renglón de una obligación: con valor distinto de cero se abre el detalle que lo integra.
    const ren = (cls, t, v, ref, pista) => { const val = typeof v === 'number' ? fmt.monto(v) : esc(String(v));
      return ref ? `<tr class="${cls} sat-ver" data-det="${ref}" title="${esc(t)}: ver el detalle que integra este rubro"><td><button type="button">${esc(t)}</button>${pista ? `<small>${esc(pista)}</small>` : ''}</td><td class="num"><i class="ti ti-list-search" aria-hidden="true"></i>${val}</td></tr>` : `<tr class="${cls}"><td>${esc(t)}</td><td class="num">${val}</td></tr>`; };
    function verDetalle(tr) {
      const [i, j] = tr.dataset.det.split(':'), x = secciones[Number(i)], r = j === 'T' ? null : x.filas[Number(j)];
      abrirDetalle({ ctx, f, em, impuesto: x.o.nombre, rubro: r ? r.valores[0] : 'A pagar', v: r ? r.valores[2] : x.total, det: r ? r.det : x.det, cerrado: x.cerrado && x.o.clave === 'IVA', archivo: 'impuestos', boton: tr.querySelector('button') });
    }
    function pintar() {
      const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      const per = MES[f.mes - 1] + ' ' + f.anio, dS = (titulo, xs) => CT().detTabla(titulo, ['Obligación', 'Formulario', 'Vence', '$A pagar'], xs.map((x) => ({ valores: [x.o.nombre, x.o.formulario, x.o.vence.toLocaleDateString('es-GT'), x.total], det: x.det ? aDet(x.o.nombre, per, x.det, x.total) : null })), { sub: per });
      ctx.pDet.innerHTML = '<div class="bm-form cx-form cl-clasico"><div class="cl-banda">Obligaciones de ' + MES[f.mes - 1] + ' ' + f.anio + ' · ' + esc(empresaDe(ctx)) + ' · IVA ' + esc(em?.regimen_iva || 'GENERAL (registra los Datos del emisor)') + ' · ISR ' + esc(em?.regimen_isr || 'UTILIDADES') + '</div>'
        + '<div class="ec-kpis">' + kpi('Obligaciones del período', secciones.length, '', dS('Obligaciones del período', secciones)) + kpi('Total a pagar', q(sum(secciones.map((x) => x.total))), 'ec-fin', dS('Total a pagar', secciones)) + kpi('Presentadas', secciones.filter((x) => x.p).length, '', dS('Presentadas', secciones.filter((x) => x.p))) + kpi('Pendientes', secciones.filter((x) => !x.p).length, secciones.some((x) => !x.p && x.o.vence < hoy) ? 'ec-alerta' : '', dS('Pendientes', secciones.filter((x) => !x.p))) + '</div>'
        + '<div class="sat-obl' + (secciones.length > 4 ? ' sat-obl-n' : '') + '" style="--n:' + secciones.length + '">' + secciones.map((x, i) => { const est = x.p ? 'PRESENTADA' : x.o.vence < hoy ? 'VENCIDA' : (x.o.vence - hoy) / 864e5 <= 10 ? 'PRÓXIMA' : 'PENDIENTE';
          return '<section class="sat-obl-c' + (f.foco === x.o.clave ? ' foco' : '') + '" data-i="' + i + '"><header><div><b>' + esc(x.o.nombre) + '</b><small>' + esc(x.o.formulario) + ' · vence ' + x.o.vence.toLocaleDateString('es-GT') + '</small></div>' + marca(est) + '</header>'
            + '<table>' + x.filas.map((r, j) => ren(r.tipo === 'subtotal' ? 'pr-s' : '', r.valores[0], r.valores[2], r.det && i + ':' + j, r.valores[1])).join('') + ren('pr-t', 'A pagar', x.total, x.det && i + ':T') + '</table>'
            + '<p class="tk-tenue">' + esc(x.nota) + '</p>'
            + (x.p ? '<p class="sat-pres"><i class="ti ti-circle-check"></i> Presentada el ' + fmt.fechaDia(x.p.fecha_presentacion) + ' · ' + esc(x.p.numero_acceso || '') + ' · ' + q(x.p.monto) + '</p>' : ctx.admin ? '<button type="button" class="boton secundario-sm" data-presentar="' + i + '"><i class="ti ti-send" aria-hidden="true"></i> Registrar presentación</button>' : '') + '</section>'; }).join('') + '</div>'
        + '<p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Cálculos de referencia con los documentos y la contabilidad registrados; la declaración se presenta en Declaraguate. Las obligaciones salen del régimen de Datos del emisor y del Calendario fiscal.</p></div>';
      window.CUENTAS_XLSX.ajustarAlto(cont);
      ctx.pDet.querySelector('.sat-obl-c.foco')?.scrollIntoView({ block: 'nearest' });
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['anio', 'mes'].includes(e.target.name)) { f[e.target.name] = Number(e.target.value) || f[e.target.name]; f.foco = null; return cargar(); } if (e.target.name === 'opcionIsr') { f.opcionIsr = e.target.value; return cargar(); } });
    cont.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ir-ret]')) { try { sessionStorage.setItem('sat-retenciones', JSON.stringify({ anio: f.anio, mes: f.mes })); } catch { /* sin almacenamiento */ } location.hash = '#/sat/retenciones-periodo'; return; }
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfgTodo(), ex.dataset.exp, false);
      const vd = e.target.closest('[data-det]'); if (vd) return verDetalle(vd);
      const b = e.target.closest('[data-presentar]'); if (!b) return;
      const x = secciones[Number(b.dataset.presentar)];
      const acceso = prompt('Presentación de «' + x.o.nombre + '».\nNúmero de acceso o formulario de Declaraguate:'); if (acceso == null) return;
      const monto = prompt('Monto pagado (Q):', String(x.total)); if (monto == null) return;
      const { error } = await sb.from('sat_obligaciones_presentadas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, obligacion: x.o.clave, anio: f.anio, periodo: x.o.periodo, formulario: x.o.formulario, numero_acceso: acceso.trim() || null, monto: num(monto), usuario: (window.FIN.perfil()?.usuario || '').toUpperCase() });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      window.FIN.aviso('Presentación registrada'); cargar();
    });
    iniciar();
  };

  // ===================== Operaciones SAT (Compras y Ventas) =====================
  // Todas las operaciones del mes con efecto fiscal, listas para la SAT: las de venta salen de las facturas y notas
  // certificadas en línea (FEL con el certificador); las de compra, de las compras, notas de proveedores y retenciones,
  // cruzadas con los DTE recibidos que trae el archivo del portal de la SAT (Carga Facturas SAT).
  function operaciones(cont, lado) {
    const V = lado === 'VENTAS';
    const ctx = montar(cont, { titulo: 'Operaciones SAT · ' + (V ? 'ventas' : 'compras'), icono: 'ti-building-bank', clase: 'bk-movimientos bm-solo cx-rep pr-rep sat-rep', grupo: (V ? 'Facturación/Ventas' : 'Compras') + ' · Procesos' });
    const pv = window.PROV.usar(ctx, cont, () => cargar(), { si: () => !V });
    const { sb } = ctx;
    const h = new Date(); const f = { anio: h.getFullYear(), mes: h.getMonth() + 1, graficas: true };
    let cfg = null, info = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-building-bank'); return; }
      ctx.filtros('<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="' + f.anio + '" min="2000" max="2999"></label><label class="campo"><span>Mes</span><select name="mes">' + MES.map((m, i) => '<option value="' + (i + 1) + '" ' + (f.mes === i + 1 ? 'selected' : '') + '>' + m + '</option>').join('') + '</select></label><label class="pc-check"><input type="checkbox" name="graficas" ' + (f.graficas ? 'checked' : '') + '> Gráficas</label>', '<button type="button" class="boton secundario-sm" data-accion="actualizar"><i class="ti ti-refresh" aria-hidden="true"></i> Actualizar</button>' + botonesExp);
      ctx.pDet.innerHTML = '<p class="vacio">Obteniendo las operaciones del mes…</p>';
      try { await construir(); } catch (e) { return faltaScript(ctx, e); }
      pintar();
    }
    const leerSat = async (q) => (await leerTodo(q)).filter(pv.pasa);
    async function construir() {
      const a = iniMes(f.anio, f.mes), b = finMes(f.anio, f.mes);
      const D = await datosFiscales(ctx, a, b, { ventas: V, compras: !V, retenciones: true });
      const [carga, ncp] = await Promise.all([
        sb.from('cargas_sat').select('numero, fecha, archivo, usuario').eq('localidad_id', ctx.sel.loc).order('fecha', { ascending: false }).limit(1),
        V ? { data: [] } : sb.from('notas_compra').select('numero, tipo, serie, documento, numero_autorizacion, fecha, proveedor_nombre, nit, valor, moneda_id, tipo_cambio, estado, motivo').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').gte('fecha', a).lte('fecha', b).order('fecha')]);
      const satL = V ? [] : await leerSat(() => sb.from('carga_sat_lineas').select('fecha_emision, tipo_dte, serie, numero, nit_emisor, nombre_emisor, gran_total, iva, anulada, compra_id, caja_documento_id, generado').eq('localidad_id', ctx.sel.loc).gte('fecha_emision', ini(a)).lte('fecha_emision', fin(b)).order('fecha_emision'));
      if (pv.activo) { D.compras = D.compras.filter(pv.pasa); D.retCompras = (D.retCompras || []).filter(pv.pasa); ncp.data = (ncp.data || []).filter(pv.pasa); }
      info = { carga: carga.data?.[0] || null, satL, D };
      const filas = [], porTipo = new Map();
      const sumar = (t, x) => { const p = porTipo.get(t) || { n: 0, gravado: 0, exento: 0, iva: 0, total: 0 }; p.n++; p.gravado += x.gravado; p.exento += x.exento; p.iva += x.iva; p.total += x.total; porTipo.set(t, p); };
      if (V) {
        const fac = D.ventas, notas = D.notas;
        filas.push({ valores: ['FACTURAS EMITIDAS (FEL)'], tipo: 'grupo', combinar: true });
        fac.forEach((d) => { sumar(d.tipo, d); filas.push({ det: docV(d), valores: [fmt.fechaDia(d.fecha), d.tipo, (d.serie ? d.serie + '-' : '') + d.numero, d.nit, d.anulada ? 'ANULADA' : d.nombre, r2(d.gravado), r2(d.exento), r2(d.iva), r2(d.total), '¤' + d.estadoDte], resaltar: d.estadoDte === 'PENDIENTE' }); });
        filas.push({ det: dVentas('Facturas', fac), valores: ['Subtotal facturas (' + fac.length + ')', '', '', '', '', r2(sum(fac.map((d) => d.gravado))), r2(sum(fac.map((d) => d.exento))), r2(sum(fac.map((d) => d.iva))), r2(sum(fac.map((d) => d.total))), ''], tipo: 'subtotal' });
        filas.push({ valores: ['NOTAS DE CRÉDITO, DÉBITO Y ABONO (AJUSTES)'], tipo: 'grupo', combinar: true });
        notas.forEach((d) => { sumar(d.tipo, d); filas.push({ det: docV(d), valores: [fmt.fechaDia(d.fecha), d.tipo, (d.serie ? d.serie + '-' : '') + d.numero, d.nit, d.anulada ? 'ANULADA' : d.nombre, r2(d.gravado), r2(d.exento), r2(d.iva), r2(d.total), '¤' + d.estadoDte], resaltar: d.estadoDte === 'PENDIENTE' }); });
        filas.push({ det: dVentas('Notas (ajustes)', notas), valores: ['Subtotal notas (' + notas.length + ')', '', '', '', '', r2(sum(notas.map((d) => d.gravado))), r2(sum(notas.map((d) => d.exento))), r2(sum(notas.map((d) => d.iva))), r2(sum(notas.map((d) => d.total))), ''], tipo: 'subtotal' });
        filas.push({ valores: ['RETENCIONES RECIBIDAS DE CLIENTES'], tipo: 'grupo', combinar: true });
        D.retenciones.forEach((r) => filas.push({ det: r.reciboId ? DT().doc.recibo(r.reciboId) : null, valores: [fmt.fechaDia(r.fecha), 'RET-' + r.tipo, r.constancia || r.documento, '', r.nombre, '', '', r.tipo === 'IVA' ? r2(r.monto) : '', r2(r.monto), ''] }));
        const docs = [...fac, ...notas];
        filas.push({ det: dVentas('TOTAL DE OPERACIONES DE VENTA DEL MES', docs), valores: ['TOTAL DE OPERACIONES DE VENTA DEL MES', '', '', '', '', r2(sum(docs.map((d) => d.gravado))), r2(sum(docs.map((d) => d.exento))), r2(sum(docs.map((d) => d.iva))), r2(sum(docs.map((d) => d.total))), ''], tipo: 'total' });
        const pend = docs.filter((d) => d.estadoDte === 'PENDIENTE').length;
        cfg = { titulo: 'Operaciones SAT de ventas · ' + MES[f.mes - 1] + ' ' + f.anio, archivo: 'operaciones_sat_ventas_' + f.anio + '_' + f.mes,
          columnas: [col('Fecha', 'texto', 11), col('Tipo DTE', 'texto', 9), col('Documento', 'texto', 22), col('NIT', 'texto', 12), col('Cliente', 'texto', 34), col('Gravado Q', 'monto', 14), col('Exento Q', 'monto', 13), col('IVA Q', 'monto', 13), col('Total Q', 'monto', 14), col('Estado FEL', 'texto', 12)], filas,
          kpis: [['Facturas', fac.length, '', dVentas('Facturas', fac)], ['Notas (ajustes)', notas.length, '', dVentas('Notas (ajustes)', notas)], ['Certificadas en línea', docs.filter((d) => d.estadoDte === 'CERTIFICADO').length, 'ec-fin', dVentas('Certificadas en línea', docs.filter((d) => d.estadoDte === 'CERTIFICADO'))], ['Pendientes de certificar', pend, pend ? 'ec-alerta' : '', dVentas('Pendientes de certificar', docs.filter((d) => d.estadoDte === 'PENDIENTE'))], ['IVA débito', q(sum(docs.map((d) => d.iva))), '', dVentas('IVA débito', docs)], ['Total del mes', q(sum(docs.map((d) => d.total))), '', dVentas('Total del mes', docs)]] };
      } else {
        const cs = D.compras, ns = (ncp.data || []).map((n) => { const kk = ctx.moneda(n.moneda_id)?.iso && ctx.moneda(n.moneda_id).iso !== 'GTQ' ? num(n.tipo_cambio) || 1 : 1; const total = -num(n.valor) * kk; return { ...n, total, iva: total - total / 1.12 }; });
        const clave = (nit, serie, numero) => nitN(nit) + '|' + String(serie || '').toUpperCase() + '|' + String(numero || '').replace(/^0+/, '');
        const mSat = new Set(satL.filter((l) => !l.anulada).map((l) => clave(l.nit_emisor, l.serie, l.numero)));
        filas.push({ valores: ['COMPRAS Y SERVICIOS DEL PERÍODO'], tipo: 'grupo', combinar: true });
        cs.forEach((c) => { sumar(c.tipo, { gravado: c.bienes + c.servicios, exento: c.exento + c.idp, iva: c.iva, total: c.total }); const enSat = mSat.has(clave(c.nit, c.serie, c.documento)); filas.push({ det: DT().doc.compra(c.id), valores: [fmt.fechaDia(c.fecha), c.tipo, (c.serie ? c.serie + '-' : '') + c.documento, c.nit, c.nombre, r2(c.bienes + c.servicios), r2(c.exento + c.idp), r2(c.iva), r2(c.total), satL.length ? (enSat ? '¤REGISTRADA' : '¤SIN REGISTRAR') : ''], resaltar: satL.length && !enSat && /FACTURA|ELECTR/i.test(c.tipo) }); });
        // Las notas de proveedores van en la misma lista del total, con su IVA y su valor.
        const dNotas = CT().detTabla('Notas de proveedores', ['Fecha', 'Tipo', 'Documento', 'Proveedor', '$IVA', '$Total'], ns.map((n) => [fmt.fechaDia(n.fecha), n.tipo, [n.serie, n.documento || n.numero].filter(Boolean).join('-'), n.proveedor_nombre || '', r2(n.iva), r2(n.total)]));
        const dRetE = CT().detTabla('Retenciones emitidas', ['Fecha', 'Constancia', 'Documento', 'Proveedor', '$ISR', '$IVA', '$Total'], cs.filter((c) => c.retIsr || c.retIva).map((c) => ({ valores: [fmt.fechaDia(c.fechaRet || c.fecha), c.formulario || '', nDoc(c), c.nombre, r2(c.retIsr), r2(c.retIva), r2(c.retIsr + c.retIva)], det: DT().doc.compra(c.id) })));
        filas.push({ det: dCompras('Compras', cs), valores: ['Subtotal compras (' + cs.length + ')', '', '', '', '', r2(sum(cs.map((c) => c.bienes + c.servicios))), r2(sum(cs.map((c) => c.exento + c.idp))), r2(sum(cs.map((c) => c.iva))), r2(sum(cs.map((c) => c.total))), ''], tipo: 'subtotal' });
        filas.push({ valores: ['NOTAS DE CRÉDITO Y DÉBITO DE PROVEEDORES (AJUSTES)'], tipo: 'grupo', combinar: true });
        ns.forEach((n) => filas.push({ valores: [fmt.fechaDia(n.fecha), n.tipo === 'NOTA DE DÉBITO' ? 'NDEB' : 'NCRE', (n.serie ? n.serie + '-' : '') + (n.documento || n.numero), n.nit || '', n.proveedor_nombre || '', '', '', r2(n.iva), r2(n.total), ''] }));
        filas.push({ valores: ['RETENCIONES EMITIDAS A PROVEEDORES'], tipo: 'grupo', combinar: true });
        cs.filter((c) => c.retIsr || c.retIva).forEach((c) => filas.push({ det: DT().doc.compra(c.id), valores: [fmt.fechaDia(c.fechaRet || c.fecha), 'RET', c.formulario || '', c.nit, c.nombre, '', '', r2(c.retIva), r2(c.retIsr + c.retIva), ''] }));
        const sinReg = satL.filter((l) => !l.anulada && !l.compra_id && !l.caja_documento_id && !l.generado);
        if (satL.length) { filas.push({ valores: ['DTE EN LA SAT SIN REGISTRAR EN COMPRAS (' + sinReg.length + ')'], tipo: 'grupo', combinar: true }); sinReg.forEach((l) => filas.push({ valores: [diaLocal(l.fecha_emision), l.tipo_dte || '', (l.serie ? l.serie + '-' : '') + l.numero, l.nit_emisor || '', l.nombre_emisor || '', '', '', r2(l.iva), r2(l.gran_total), '¤SIN REGISTRAR'], resaltar: true })); }
        filas.push({ det: CT().detTabla('TOTAL DE OPERACIONES DE COMPRA DEL MES', ['Concepto', '$Bienes y servicios', '$Exento e IDP', '$IVA crédito', '$Total'], [{ valores: ['Compras', ...M_COMPRAS.map(([, g]) => r2(sum(cs.map(g))))], det: dCompras('Compras', cs) }, { valores: ['Notas de proveedores', '', '', r2(sum(ns.map((n) => n.iva))), r2(sum(ns.map((n) => n.total)))], det: dNotas }]), valores: ['TOTAL DE OPERACIONES DE COMPRA DEL MES', '', '', '', '', r2(sum(cs.map((c) => c.bienes + c.servicios))), r2(sum(cs.map((c) => c.exento + c.idp))), r2(sum(cs.map((c) => c.iva)) + sum(ns.map((n) => n.iva))), r2(sum(cs.map((c) => c.total)) + sum(ns.map((n) => n.total))), ''], tipo: 'total' });
        cfg = { titulo: 'Operaciones SAT de compras · ' + MES[f.mes - 1] + ' ' + f.anio, archivo: 'operaciones_sat_compras_' + f.anio + '_' + f.mes,
          columnas: [col('Fecha', 'texto', 11), col('Tipo', 'texto', 10), col('Documento', 'texto', 20), col('NIT', 'texto', 12), col('Proveedor', 'texto', 34), col('Gravado Q', 'monto', 14), col('Exento / IDP Q', 'monto', 13), col('IVA Q', 'monto', 13), col('Total Q', 'monto', 14), col('En la SAT', 'texto', 13)], filas,
          kpis: [['Compras', cs.length, '', dCompras('Compras', cs)], ['Notas de proveedores', ns.length, '', dNotas], ['IVA crédito', q(sum(cs.map((c) => c.iva))), '', dCompras('IVA crédito', cs)], ['Retenciones emitidas', q(sum(cs.map((c) => c.retIsr + c.retIva))), '', dRetE], ['DTE en la SAT', satL.length || '—', '', satL.length ? dSat('DTE en la SAT', satL) : null], ['Sin registrar', satL.length ? sinReg.length : '—', sinReg.length ? 'ec-alerta' : '', satL.length ? dSat('Sin registrar', sinReg) : null]] };
      }
      cfg.orgId = ctx.sel.org; cfg.locId = ctx.sel.loc; cfg.hoja = 'Operaciones SAT'; cfg.firmas = ['Contador registrado', 'Representante legal'];
      cfg.parametros = ['Empresa: ' + empresaDe(ctx), 'NIT: ' + (D.em?.nit || '—'), 'Período: ' + MES[f.mes - 1] + ' ' + f.anio, ...pv.par()];
      cfg.graficas = [G().barras('Operaciones por tipo de documento (Q)', [...porTipo.entries()].map(([t, p]) => ({ etiqueta: t + ' (' + p.n + ')', valor: Math.abs(p.total), texto: q(p.total) })).sort((x, y) => y.valor - x.valor)),
        G().barras('IVA por tipo de documento (Q)', [...porTipo.entries()].map(([t, p]) => ({ etiqueta: t, valor: Math.abs(p.iva), texto: q(p.iva) })), G().COLORES.VERDE)];
    }
    function pintar() {
      const c = cfg, cg = info.carga;
      ctx.pDet.innerHTML = '<div class="bm-form cx-form cl-clasico"><div class="cl-banda">' + esc(c.titulo) + ' · ' + esc(c.parametros.slice(0, 2).join(' · ')) + '</div><div class="ec-kpis">' + c.kpis.map(([t, v, k, d]) => kpi(t, v, k, d)).join('') + '</div>'
        + '<div class="sat-con"><i class="ti ti-plug-connected" aria-hidden="true"></i><div>' + (V ? '<b>Ventas en línea con la SAT:</b> cada factura y nota se certifica en línea en la FEL con el certificador (' + esc(info.D.em?.certificador || 'COFIDI') + '); el estado FEL de cada documento es el que devolvió la SAT. Las pendientes se certifican en Facturas Ventas o Notas.'
          : '<b>Compras frente a la SAT:</b> ' + (cg ? 'último archivo de DTE recibidos cargado el ' + fmt.fechaDia(cg.fecha) + ' (carga ' + cg.numero + ' · ' + esc(cg.usuario || '') + ').' : 'todavía no se ha cargado el archivo de DTE recibidos del portal de la SAT.') + ' Descarga el archivo del mes en la Agencia Virtual y cárgalo para conciliar.') + '</div>' + (V ? '' : '<button type="button" class="boton secundario-sm" data-accion="carga"><i class="ti ti-upload" aria-hidden="true"></i> Cargar archivo de la SAT</button>') + '</div>'
        + tabla(c, f.graficas) + '</div>';
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); const n = e.target.name; if (['anio', 'mes'].includes(n)) { f[n] = Number(e.target.value) || f[n]; return cargar(); } if (n === 'graficas') { f.graficas = e.target.checked; pintar(); } });
    cont.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg, ex.dataset.exp, f.graficas);
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'actualizar') return cargar();
      if (a === 'carga') location.hash = '#/compras/carga-facturas-sat';
    });
    iniciar();
  }
  window.PANTALLAS['operaciones-sat-ventas'] = (cont) => operaciones(cont, 'VENTAS');
  window.PANTALLAS['operaciones-sat-compras'] = (cont) => operaciones(cont, 'COMPRAS');

})();
