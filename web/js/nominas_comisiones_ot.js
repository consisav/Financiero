// Nóminas, Planillas y RRHH › Registros › Departamento técnico › Comisiones por órdenes de trabajo (scripts 418 y 419).
//   Con la fecha inicial y final (fecha de ingreso de la orden) muestra las órdenes agrupadas por técnico (el
//   técnico 1), con su factura, botones para ver la orden y la factura, el % de comisión, el valor (el % sobre el
//   total de la orden; se puede corregir) y la casilla «Pagar». Arriba y al pie, los totales.
//   Corte de comisiones (419): guarda el período; «Aprobar comisiones» registra usuario, fecha y hora, deja en el corte
//   las órdenes marcadas para pagar y bloquea sus valores; se adjunta la autorización firmada; «Revertir aprobación»
//   lo devuelve a editable (si su nómina no está aprobada ni pagada); «Recalcular» vuelve a calcular los valores.
//   Nómina de comisiones: con el corte aprobado y un tipo de planilla de clase COMISIONES (sus marcas IGSS / ISR /
//   descuentos y sus operaciones por nómina se editan aquí mismo) genera la planilla de tipo COMISIONES con una línea
//   por técnico; después sigue el flujo de cualquier nómina: aprobar, registrar pago, póliza, recibos y Excel.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { num, q, sum, col, kpi, botonesExp, exportar, empresaDe, nombre, baseNomina, deptoTxt, parPeriodo, isrPeriodo, extrasPeriodo } = N;
  window.PANTALLAS = window.PANTALLAS || {};

  const nro = (n) => String(n || 0).padStart(6, '0');
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const x = (s) => esc(String(s ?? ''));
  const AVISO = 'Falta ejecutar en Supabase el script 418_nominas_ot_comisiones.sql (comisiones de las órdenes de trabajo).';
  const AVISO419 = 'Falta ejecutar en Supabase el script 419_nominas_ot_cortes_comisiones.sql (cortes y nómina de comisiones).';
  const err = (e) => (/comision_corte|nom_ot_comision_cortes|COMISIONES|tipo_check|clase_check/i.test(e?.message || '') ? AVISO419 : /comision_/.test(e?.message || '') ? AVISO : window.UI.traducirError(e));
  const MOSTRAR = [['FACTURADAS', 'Facturadas'], ['TODAS', 'Todas'], ['SIN', 'Sin facturar']];
  const FORMAS = ['TRANSFERENCIA', 'CHEQUE', 'SELECTIVO POR EMPLEADO', 'EFECTIVO'];
  const ESTP = { CALCULADA: 'lp-e-calc', APROBADA: 'lp-e-apr', PAGADA: 'lp-e-pag', ANULADA: 'lp-e-anu' };
  const fechaHora = (t) => { if (!t) return ['', '']; const d = new Date(t); return [d.toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' }), d.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false })]; };
  function imprimir(html) { const { v, imprimirYa } = window.FIN_IMPRESION(); v.document.open(); v.document.write(html); v.document.close(); setTimeout(imprimirYa, 300); }

  // Línea de la nómina de comisiones de un técnico: la comisión es ingreso afecto a IGSS e ISR; las operaciones por
  // nómina del tipo de planilla (% de la comisión o valor fijo) y los conceptos de la ficha que son un % (los de
  // valor fijo ya se cobran en la planilla ordinaria) se suman como bonificaciones o descuentos.
  function calcularComision(e, comision, ordenes, B, X, tp, ops) {
    const par = parPeriodo(B.par, X);
    const cDe = (id) => B.conceptos.find((c) => c.id === id);
    const items = [];
    const deFicha = (X.fijos || []).filter((f) => f.empleado_id === e.id && cDe(f.concepto_id));
    const enFicha = new Set(deFicha.map((f) => f.concepto_id));
    deFicha.filter((f) => !f.suspender && num(f.porcentaje) > 0 && cDe(f.concepto_id).activo !== false)
      .forEach((f) => items.push({ concepto_id: f.concepto_id, tipo: cDe(f.concepto_id).tipo, origen: 'FICHA', monto: r2(comision * num(f.porcentaje) / 100) }));
    ops.filter((o) => o.activo !== false && !enFicha.has(o.concepto_id) && cDe(o.concepto_id) && cDe(o.concepto_id).activo !== false)
      .forEach((o) => items.push({ concepto_id: o.concepto_id, tipo: cDe(o.concepto_id).tipo, origen: 'PLANILLA', monto: r2(num(o.porcentaje) ? comision * num(o.porcentaje) / 100 : num(o.valor)) }));
    const its = items.filter((i) => i.monto > 0 && (i.tipo !== 'DESCUENTO' || tp?.incluye_descuentos !== false));
    const ing = its.filter((i) => i.tipo === 'INGRESO'), des = its.filter((i) => i.tipo === 'DESCUENTO');
    const con = (i) => cDe(i.concepto_id) || { afecto_igss: true, afecto_isr: true };
    const bonif = sum(ing.map((i) => i.monto));
    const afIgss = comision + sum(ing.filter((i) => con(i).afecto_igss).map((i) => i.monto));
    const afIsr = comision + sum(ing.filter((i) => con(i).afecto_isr).map((i) => i.monto));
    const sinIgss = tp?.calcula_igss === false;
    const igss = sinIgss ? 0 : afIgss * num(par.igss_laboral) / 100, patronal = sinIgss ? 0 : afIgss * num(par.igss_patronal) / 100;
    const isr = tp?.calcula_isr ? Math.max(0, isrPeriodo(par, afIsr, igss, 1)) : 0;
    const otrosD = sum(des.map((i) => i.monto));
    const ti = comision + bonif, td = igss + isr + otrosD;
    return { empleado_id: e.id, departamento_id: e.departamento_id, dias: 0, salario: 0, horas_extra: 0, monto_horas_extra: 0, bonificacion: 0, otros_ingresos: r2(ti), prestaciones: 0,
      total_ingresos: r2(ti), igss_laboral: r2(igss), isr: r2(isr), prestamos: 0, otros_descuentos: r2(otrosD), total_descuentos: r2(td), liquido: r2(ti - td), igss_patronal: r2(patronal),
      detalle: { comision: r2(comision), bonificaciones: r2(bonif), ordenes, conceptos: its } };
  }

  window.PANTALLAS['nom-comisiones-ot'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Comisiones por órdenes de trabajo', icono: 'ti-percentage', clase: 'bk-movimientos bm-solo cx-rep af-pant co-pant', grupo: 'Nóminas, Planillas y RRHH · Registros' });
    const { sb } = ctx;
    const h = new Date();
    const f = { desde: `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-01`, hasta: fmt.hoy(), mostrar: 'FACTURADAS', pct: Number(localStorage.getItem('fin-com-ot-pct') || 0) || 0,
      corteId: null, tipoId: null, fechaPago: fmt.hoy(), formaPago: 'TRANSFERENCIA', tab: 'DESCUENTO' };
    const S = { B: null, ordenes: [], ok: true, ok419: true, facturas: new Map(), cortes: [], corte: null, tipos: [], ops: [], planilla: null, lineas: [], corteSucio: false, pol: null };

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-percentage'); return; }
      try { S.B = await baseNomina(ctx); } catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(e))}</p>`; return; }
      const [p418, p419] = await Promise.all([sb.from('nom_ordenes_trabajo').select('comision_pct').limit(1), sb.from('nom_ot_comision_cortes').select('id').limit(1)]);
      S.ok = !p418.error; S.ok419 = S.ok && !p419.error;
      const o = await sb.from('nom_ordenes_trabajo').select('*').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').order('numero');
      if (o.error) { ctx.filtros(''); ctx.pDet.innerHTML = `<p class="vacio">${esc(err(o.error))}</p>`; return; }
      S.ordenes = (o.data || []).map((y) => ({ ...y, _pct: y.comision_pct, _valor: y.comision_valor, _pagar: !!y.comision_pagar, _sucio: false }));
      const ids = [...new Set(S.ordenes.map((y) => y.factura_venta_id).filter(Boolean))];
      S.facturas = new Map();
      if (ids.length) { const r = await sb.from('facturas_venta').select('id, serie, numero_dte, autorizacion, fecha_emision, total, estado').in('id', ids); (r.data || []).forEach((y) => S.facturas.set(y.id, y)); }
      S.cortes = []; S.tipos = []; S.corte = null; S.planilla = null; S.lineas = []; S.ops = []; S.corteSucio = false; S.pol = null;
      if (S.ok419) {
        const [c, t] = await Promise.all([
          sb.from('nom_ot_comision_cortes').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }),
          sb.from('nom_tipos_planilla').select('*').eq('localidad_id', ctx.sel.loc).eq('clase', 'COMISIONES').order('codigo')]);
        S.cortes = c.data || []; S.tipos = t.data || [];
        S.corte = S.cortes.find((y) => y.id === f.corteId) || null;
        if (!S.corte) f.corteId = null;
        if (S.corte) {
          f.desde = S.corte.desde; f.hasta = S.corte.hasta;
          if (S.corte.planilla_id) {
            const [p, l] = await Promise.all([sb.from('nom_planillas').select('*').eq('id', S.corte.planilla_id).maybeSingle(), sb.from('nom_planilla_lineas').select('*').eq('planilla_id', S.corte.planilla_id).order('id')]);
            S.planilla = p.data || null; S.lineas = l.data || [];
            if (S.planilla) S.pol = await window.NOM_POLIZA.leer(ctx, S.planilla);
            if (S.planilla) { f.fechaPago = S.planilla.fecha_pago || f.fechaPago; f.formaPago = S.planilla.forma_pago || f.formaPago; }
          }
        }
        const act = S.tipos.filter((y) => y.activo !== false);
        if (!S.tipos.find((y) => y.id === f.tipoId)) f.tipoId = S.planilla?.tipo_planilla_id || act[0]?.id || null;
        await cargarOps();
      }
      pintarFiltros();
      pintar();
    }
    async function cargarOps() {
      S.ops = [];
      if (!f.tipoId) return;
      const r = await sb.from('nom_tipo_planilla_operaciones').select('*').eq('tipo_planilla_id', f.tipoId);
      S.ops = r.error ? [] : r.data || [];
    }
    function pintarFiltros() {
      const ap = S.corte?.estado === 'APROBADO';
      ctx.filtros(`${S.ok419 ? `<label class="campo co-corte"><span>Corte</span><select name="corte"><option value="">Borrador (sin corte)</option>${S.cortes.map((c) => `<option value="${c.id}" ${c.id === f.corteId ? 'selected' : ''}>No. ${c.numero} · ${fmt.fechaDia(c.desde)} al ${fmt.fechaDia(c.hasta)} · ${c.estado}</option>`).join('')}</select></label>` : ''}
        <label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}" ${ap ? 'disabled' : ''}></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}" ${ap ? 'disabled' : ''}></label>
        <label class="campo"><span>Mostrar</span><select name="mostrar" ${ap ? 'disabled' : ''}>${MOSTRAR.map(([k, t]) => `<option value="${k}" ${f.mostrar === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`,
        `${ctx.admin && S.ok419 && !S.corte ? '<button type="button" class="boton secundario-sm" data-accion="nuevo-corte" title="Guarda este período como un corte de comisiones"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo corte</button>' : ''}${botonesExp}${ctx.admin && S.ok && !ap ? '<button type="button" class="boton primario-sm" data-accion="guardar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>' : ''}`);
    }

    const emp = (id) => S.B.empleados.find((e) => e.id === id);
    const facturada = (o) => !!(o.factura_venta_id || o.fel_numero);
    const bloqueado = () => !ctx.admin || !S.ok || S.corte?.estado === 'APROBADO';
    const visibles = () => {
      if (S.corte?.estado === 'APROBADO') return S.ordenes.filter((o) => o.comision_corte_id === S.corte.id);
      return S.ordenes.filter((o) => o.fecha_ingreso >= f.desde && o.fecha_ingreso <= f.hasta && (!o.comision_corte_id || o.comision_corte_id === S.corte?.id)
        && (f.mostrar === 'TODAS' || (f.mostrar === 'FACTURADAS' ? facturada(o) : !facturada(o))));
    };
    const pctDe = (o) => (o._pct != null && o._pct !== '' ? num(o._pct) : num(f.pct));
    const valorDe = (o) => (o._valor != null && o._valor !== '' ? num(o._valor) : r2(num(o.total) * pctDe(o) / 100));
    function grupos(vs) {
      const g = new Map();
      vs.forEach((o) => { const k = o.tecnico_id || 0; if (!g.has(k)) g.set(k, []); g.get(k).push(o); });
      return [...g.entries()].map(([k, os]) => ({ k, nombre: k ? nombre(emp(k)) || `Empleado ${k}` : 'Sin técnico', os })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    }
    function factTxt(o) {
      const fv = S.facturas.get(o.factura_venta_id);
      if (o.fel_numero) return { t: `${o.fel_serie || ''} · ${o.fel_numero}`, s: o.fel_fecha ? fmt.fechaDia(o.fel_fecha) : '', ok: true };
      if (fv?.autorizacion) return { t: `${fv.serie || ''} · ${fv.numero_dte || ''}`, s: fmt.fechaDia(String(fv.fecha_emision).slice(0, 10)), ok: true };
      if (o.factura_venta_id) return { t: '—', s: 'registrada, por certificar', ok: false, pend: true };
      return { t: '—', s: 'sin factura', ok: false };
    }
    const tipoSel = () => S.tipos.find((y) => y.id === f.tipoId) || null;
    const hayCambios = () => S.ordenes.some((o) => o._sucio) || S.corteSucio;

    function banda() {
      const c = S.corte; if (!c) return S.ok419 ? '<p class="co-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Borrador: marca las comisiones y guárdalas; con «Nuevo corte» el período queda como corte para aprobarlo y generar su nómina.</p>' : '';
      const ap = c.estado === 'APROBADO', [fa, ha] = fechaHora(c.aprobado_en), [fe, he] = fechaHora(c.elaborado_en);
      return `<div class="co-banda ${ap ? 'ap' : ''}"><span class="co-est">${ap ? 'APROBADO' : 'POR APROBAR'}</span>
        <div class="co-dato"><small>Corte</small><b>No. ${c.numero}</b></div>
        ${ap ? `<div class="co-dato"><small>Aprobado por</small><b>${x(c.aprobado_por)}</b></div><div class="co-dato"><small>Fecha</small><b>${fa}</b></div><div class="co-dato"><small>Hora</small><b>${ha}</b></div>` : ''}
        <div class="co-dato"><small>Elaborado por</small><b>${x(c.elaborado_por || '')} · ${fe} ${he}</b></div>
        ${c.adj_autorizacion ? `<button type="button" class="co-tile" data-accion="ver-aut" title="Ver la autorización firmada"><span class="co-mini"><i class="ti ${/\.pdf$/i.test(c.adj_autorizacion) ? 'ti-file-type-pdf' : 'ti-photo'}" aria-hidden="true"></i></span><span><b>Autorización firmada</b><small>${x(c.adj_autorizacion.split('/').pop())} · Ver</small></span></button>`
          : '<span class="co-tile vacio"><i class="ti ti-paperclip" aria-hidden="true"></i> Sin autorización firmada</span>'}</div>`;
    }

    // Las órdenes que forman un total; cada una se abre en sus materiales y servicios.
    const detOrdenes = (t, os) => (os.length ? N.detLista(t, os, [['N.º orden', 'texto', (o) => nro(o.numero)], ['Fecha', 'texto', (o) => fmt.fechaDia(o.fecha_ingreso)], ['Cliente', 'texto', (o) => o.cliente_nombre || ''], ['Técnico', 'texto', (o) => nombre(emp(o.tecnico_id))], ['Total orden', 'monto', (o) => num(o.total)], ['% comisión', 'numero', pctDe], ['Comisión', 'monto', valorDe]], { sub: `${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, det: N.detOrden }) : null);
    const valorFact = (o) => num(o.fel_monto || S.facturas.get(o.factura_venta_id)?.total || o.total);
    const detFacturas = (os) => (os.length ? N.detLista('Facturado (certificado)', os, [['Factura', 'texto', (o) => factTxt(o).t], ['Fecha', 'texto', (o) => factTxt(o).s], ['N.º orden', 'texto', (o) => nro(o.numero)], ['Cliente', 'texto', (o) => o.cliente_nombre || ''], ['Facturado', 'monto', valorFact]], { det: (o) => (o.factura_venta_id ? window.DETALLE.doc.venta(o.factura_venta_id) : N.detOrden(o)) }) : null);
    function pintar() {
      const vs = visibles(), gs = grupos(vs), dis = bloqueado() ? 'disabled' : '';
      const tot = sum(vs.map((o) => num(o.total))), com = sum(vs.map(valorDe));
      const pag = vs.filter((o) => o._pagar), totPag = sum(pag.map((o) => num(o.total))), comPag = sum(pag.map(valorDe));
      const fact = sum(vs.filter((o) => factTxt(o).ok).map((o) => num(o.fel_monto || S.facturas.get(o.factura_venta_id)?.total || o.total)));
      const fila = (o) => {
        const ft = factTxt(o), t2 = o.tecnico2_id ? nombre(emp(o.tecnico2_id)) : '';
        return `<tr data-o="${o.id}" class="${o._pagar ? 'co-pagar' : ''}">
          <td><b class="ot-nro">${nro(o.numero)}</b><small class="texto-suave">${esc(fmt.fechaDia(o.fecha_ingreso))}</small></td>
          <td><b>${x(o.cliente_nombre)}</b><small class="texto-suave">${x([o.equipo, t2 ? `con ${t2}` : ''].filter(Boolean).join(' · '))}</small></td>
          <td>${x(ft.t)}<small class="texto-suave">${x(ft.s)}</small></td>
          <td class="num"${window.DETALLE.attr(N.detOrden(o))}>${fmt.monto(o.total)}</td>
          <td class="co-docs"><button type="button" class="co-doc" data-ver="orden" title="${o.adj_firmada ? 'Ver la orden firmada por el cliente' : 'Abrir la orden de trabajo'}"><i class="ti ti-file-text" aria-hidden="true"></i> Orden</button>
            ${ft.ok || o.adj_factura ? '<button type="button" class="co-doc fac" data-ver="factura" title="Ver la factura"><i class="ti ti-file-invoice" aria-hidden="true"></i> Factura</button>' : ft.pend ? '<button type="button" class="co-doc pend" data-ver="factura" title="Abrir la factura (aún sin certificar)"><i class="ti ti-clock" aria-hidden="true"></i> Por certificar</button>' : '<span class="co-doc no"><i class="ti ti-file-off" aria-hidden="true"></i> Sin factura</span>'}</td>
          <td class="num"><input type="number" step="0.01" min="0" max="100" class="num co-pct" data-c="pct" value="${pctDe(o).toFixed(2)}" aria-label="Porcentaje de comisión" ${dis}></td>
          <td class="num"><input type="number" step="0.01" min="0" class="num co-val" data-c="valor" value="${valorDe(o).toFixed(2)}" aria-label="Valor de la comisión" ${dis}></td>
          <td class="co-c"><input type="checkbox" class="co-ck" data-c="pagar" ${o._pagar ? 'checked' : ''} aria-label="Pagar" ${dis}></td></tr>`;
      };
      ctx.pDet.innerHTML = `<div class="co-wrap"><div class="co-main">
        ${S.ok ? (S.ok419 ? '' : `<p class="tk-aviso">${AVISO419}</p>`) : `<p class="tk-aviso">${AVISO}</p>`}
        ${banda()}
        <div class="ec-kpis co-kpis">${kpi('Órdenes', vs.length, '', detOrdenes('Órdenes', vs))}${kpi('Total órdenes', q(tot), '', detOrdenes('Total órdenes', vs))}${kpi('Facturado (certificado)', q(fact), '', detFacturas(vs.filter((o) => factTxt(o).ok)))}${kpi('Comisión total', q(com), '', detOrdenes('Comisión total', vs))}${kpi('Marcadas para pagar', pag.length, 'co-v', detOrdenes('Marcadas para pagar', pag))}${kpi('Comisión a pagar', q(comPag), 'co-v', detOrdenes('Comisión a pagar', pag))}</div>
        ${bloqueado() ? (S.corte?.estado === 'APROBADO' ? '<p class="co-nota"><i class="ti ti-lock" aria-hidden="true"></i> Corte aprobado: el %, el valor y la casilla quedan bloqueados. Para cambiarlos, «Revertir aprobación» (solo si su nómina no está aprobada ni pagada).</p>' : '') : `<div class="co-barra"><span>% general</span><input type="number" step="0.01" min="0" max="100" class="num" name="pct_general" value="${num(f.pct).toFixed(2)}" aria-label="Porcentaje general">
          <button type="button" class="boton secundario-sm" data-accion="aplicar" title="Pone este % en todas las órdenes visibles y recalcula su valor"><i class="ti ti-percentage" aria-hidden="true"></i> Aplicar a todas</button>
          <button type="button" class="boton secundario-sm" data-accion="marcar"><i class="ti ti-checks" aria-hidden="true"></i> Marcar todas</button><button type="button" class="boton secundario-sm" data-accion="desmarcar"><i class="ti ti-square" aria-hidden="true"></i> Desmarcar</button>
          <span class="co-sucio" data-sucio>${hayCambios() ? '<i class="ti ti-alert-circle" aria-hidden="true"></i> Hay cambios sin guardar' : ''}</span></div>`}
        <div class="co-tabla pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th>N.º orden</th><th>Cliente · equipo</th><th>Factura</th><th class="num">Total orden</th><th class="co-c">Documentos</th><th class="num">% comisión</th><th class="num">Valor Q</th><th class="co-c">Pagar</th></tr></thead>
        <tbody>${gs.map((g) => { const pg = g.os.filter((o) => o._pagar); return `<tr class="co-grupo"${window.DETALLE.attr(detOrdenes(g.nombre, g.os))}><td colspan="3"><i class="ti ti-user" aria-hidden="true"></i> ${x(g.nombre)} <small>${g.os.length} ${g.os.length === 1 ? 'orden' : 'órdenes'} · a pagar ${q(sum(pg.map(valorDe)))}</small></td><td class="num">${fmt.monto(sum(g.os.map((o) => num(o.total))))}</td><td></td><td></td><td class="num">${fmt.monto(sum(g.os.map(valorDe)))}</td><td class="co-c">${pg.length}</td></tr>${g.os.map(fila).join('')}`; }).join('')
          || '<tr><td colspan="8" class="tk-vacio">Sin órdenes con esos parámetros.</td></tr>'}</tbody>
        <tfoot><tr${window.DETALLE.attr(detOrdenes('Comisión total', vs))}><td colspan="3">Totales · ${vs.length} ${vs.length === 1 ? 'orden' : 'órdenes'}</td><td class="num">${fmt.monto(tot)}</td><td></td><td></td><td class="num">${fmt.monto(com)}</td><td class="co-c">${pag.length}</td></tr>
          <tr class="co-tpag"${window.DETALLE.attr(detOrdenes('Marcadas para pagar', pag))}><td colspan="3">Marcadas para pagar · ${pag.length} ${pag.length === 1 ? 'orden' : 'órdenes'}</td><td class="num">${fmt.monto(totPag)}</td><td></td><td></td><td class="num">${fmt.monto(comPag)}</td><td></td></tr></tfoot></table></div>
        ${S.ok419 ? seccionNomina() + seccionParametros() : ''}
      </div>${S.ok419 ? lateral() : ''}</div>`;
    }
    const marcarSucio = () => { const e = ctx.pDet.querySelector('[data-sucio]'); if (e) e.innerHTML = '<i class="ti ti-alert-circle" aria-hidden="true"></i> Hay cambios sin guardar'; };

    function lateral() {
      const c = S.corte, ap = c?.estado === 'APROBADO', p = S.planilla, est = p?.estado, ad = ctx.admin;
      const pVivo = p && est !== 'ANULADA', fijo = pVivo && est !== 'CALCULADA' ? 'disabled' : '';
      return `<aside class="co-lado">
        <div class="co-caja co-c1"><small>Corte de comisiones</small>
          ${!c ? `<p class="co-nota">Guarda el período como corte para aprobarlo.</p>${ad ? '<button type="button" class="boton co-b" data-accion="nuevo-corte"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo corte</button>' : ''}` : `
          ${ad && !ap ? '<button type="button" class="boton co-b" data-accion="recalcular"><i class="ti ti-refresh" aria-hidden="true"></i> Recalcular</button><button type="button" class="boton co-b co-verde" data-accion="aprobar"><i class="ti ti-circle-check" aria-hidden="true"></i> Aprobar comisiones</button>' : ''}
          ${ad && ap ? `<button type="button" class="boton co-b co-rojo" data-accion="revertir" ${['APROBADA', 'PAGADA'].includes(est) ? 'disabled title="Su nómina ya está aprobada o pagada"' : ''}><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir aprobación</button>` : ''}
          ${ad ? `<button type="button" class="boton co-b" data-accion="adjuntar"><i class="ti ti-paperclip" aria-hidden="true"></i> ${c.adj_autorizacion ? 'Cambiar autorización firmada' : 'Adjuntar autorización firmada'}</button><input type="file" name="aut" accept="image/jpeg,image/png,image/webp,application/pdf" hidden>` : ''}
          ${ad && !ap ? '<button type="button" class="boton co-b co-suave" data-accion="eliminar-corte"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar corte</button>' : ''}
          <p class="co-nota">${ap ? 'Aprobado: las órdenes marcadas quedan en el corte y sus valores bloqueados.' : 'Aprobar guarda fecha, hora y usuario y bloquea el corte.'}</p>`}
        </div>
        <div class="co-caja co-c2"><small>Nómina de comisiones</small>
          <label class="campo"><span>Tipo de planilla</span><select name="tipo_pla" ${fijo}>${S.tipos.length ? S.tipos.map((y) => `<option value="${y.id}" ${y.id === f.tipoId ? 'selected' : ''}>${y.codigo} · ${x(y.nombre)}${y.activo === false ? ' (inactivo)' : ''}</option>`).join('') : '<option value="">Sin tipos de clase COMISIONES</option>'}</select></label>
          <label class="campo"><span>Fecha de pago</span><input type="date" name="fecha_pago" value="${f.fechaPago}" ${fijo}></label>
          <label class="campo"><span>Forma de pago</span><select name="forma_pago" ${fijo}>${FORMAS.map((y) => `<option ${f.formaPago === y ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
          ${ad && ap && (!pVivo || est === 'CALCULADA') ? '<button type="button" class="boton co-b co-navy" data-accion="generar-nomina"><i class="ti ti-player-play" aria-hidden="true"></i> Generar (recalcular)</button>' : ''}
          ${ad && pVivo && ['CALCULADA', 'APROBADA'].includes(est) ? '<button type="button" class="boton co-b co-rojo" data-accion="ANULAR"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button>' : ''}
          ${ad && est === 'CALCULADA' ? '<button type="button" class="boton co-b co-navy" data-accion="APROBAR"><i class="ti ti-circle-check" aria-hidden="true"></i> Aprobar nómina</button>' : ''}
          ${ad && est === 'APROBADA' ? '<button type="button" class="boton co-b co-navy" data-accion="PAGAR"><i class="ti ti-cash" aria-hidden="true"></i> Registrar pago</button>' : ''}
          ${!ap ? '<p class="co-nota">Se genera con el corte aprobado.</p>' : ''}
          <button type="button" class="boton co-b co-celeste" data-imp="recibos" ${pVivo && S.lineas.length ? '' : 'disabled'}><i class="ti ti-receipt" aria-hidden="true"></i> Recibos de pago</button>
          <button type="button" class="boton co-b co-celeste" data-imp="excel" ${pVivo && S.lineas.length ? '' : 'disabled'}><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>
        </div>
        <div class="co-c3">${window.NOM_POLIZA.caja(ctx, S.pol, 'Pago y póliza').replace('ds-caja np-caja', 'co-caja np-caja').replace(/class="boton/g, 'class="boton co-b')}
          <button type="button" class="boton co-b" data-ir="nominas/nom-pago-banco">Cheques y pagos</button></div></aside>`;
    }

    function seccionNomina() {
      const p = S.planilla, ls = S.lineas;
      if (!S.corte || S.corte.estado !== 'APROBADO') return '';
      const tit = p ? `Nómina de comisiones · nómina ${p.numero} · corte ${S.corte.numero}` : `Nómina de comisiones · corte ${S.corte.numero}`;
      const sub = p ? ` · ${x(tipoSel()?.nombre || '')} · pago ${fmt.fechaDia(p.fecha_pago)} · <span class="pc-marca ${ESTP[p.estado] || ''}">${p.estado}</span>${p.aprobado_por ? ` · aprobada por ${x(p.aprobado_por)}` : ''}` : ' · aún sin generar';
      const t = (k) => sum(ls.map((l) => num(l[k]))), d = (l, k) => num(l.detalle?.[k]);
      const det = N.detEmpleados(S.B, tit, ls, [['Comisión', 'monto', (l) => d(l, 'comision')], ['Bonificaciones', 'monto', (l) => d(l, 'bonificaciones')], N.dm('Total ingresos', 'total_ingresos'), N.dm('Total descuentos', 'total_descuentos'), N.dm('Líquido', 'liquido')], { det: (l) => N.detLinea(S.B, l, p) });
      const deLinea = (l) => { const ns = new Set((l.detalle?.ordenes || []).map(String)); return detOrdenes('Comisión', S.ordenes.filter((o) => o.comision_corte_id === S.corte.id && ns.has(String(o.numero)))); };
      return `<section class="co-nom"><div class="co-nom-tit">${tit}<span>${sub}</span></div>
        ${p && p.estado !== 'ANULADA' && ls.length ? `<div class="co-nom-t pc-lineas"><table><thead><tr><th>Emp.</th><th>Nombre</th><th class="num">Órdenes</th><th class="num">Comisión</th><th class="num">Bonificaciones</th><th class="num">Total ingresos</th><th class="num">IGSS</th><th class="num">ISR</th><th class="num">Otros desc.</th><th class="num">Total desc.</th><th class="num">Líquido</th></tr></thead>
          <tbody>${ls.map((l) => { const e = emp(l.empleado_id); return `<tr${window.DETALLE.attr(N.detLinea(S.B, l, p))}><td>${e?.codigo ?? ''}</td><td title="${x(deptoTxt(S.B, l.departamento_id))}">${x(nombre(e))}</td><td class="num">${(l.detalle?.ordenes || []).length}</td><td class="num"${window.DETALLE.attr(deLinea(l))}>${fmt.monto(d(l, 'comision'))}</td><td class="num">${fmt.monto(d(l, 'bonificaciones'))}</td><td class="num">${fmt.monto(l.total_ingresos)}</td><td class="num">${fmt.monto(l.igss_laboral)}</td><td class="num">${fmt.monto(l.isr)}</td><td class="num">${fmt.monto(l.otros_descuentos)}</td><td class="num">${fmt.monto(l.total_descuentos)}</td><td class="num"><b>${fmt.monto(l.liquido)}</b></td></tr>`; }).join('')}</tbody>
          <tfoot><tr${window.DETALLE.attr(det)}><td colspan="2">Totales (${ls.length})</td><td class="num">${sum(ls.map((l) => (l.detalle?.ordenes || []).length))}</td><td class="num">${fmt.monto(sum(ls.map((l) => d(l, 'comision'))))}</td><td class="num">${fmt.monto(sum(ls.map((l) => d(l, 'bonificaciones'))))}</td><td class="num">${fmt.monto(t('total_ingresos'))}</td><td class="num">${fmt.monto(t('igss_laboral'))}</td><td class="num">${fmt.monto(t('isr'))}</td><td class="num">${fmt.monto(t('otros_descuentos'))}</td><td class="num">${fmt.monto(t('total_descuentos'))}</td><td class="num">${fmt.monto(t('liquido'))}</td></tr></tfoot></table></div>`
          : `<p class="co-nota">${p?.estado === 'ANULADA' ? `La nómina ${p.numero} se reversó (${x(p.motivo_anulacion || '')}). ` : ''}Elige el tipo de planilla y la fecha de pago y presiona «Generar (recalcular)»: cada técnico recibe una línea con el total de sus comisiones del corte.</p>`}</section>`;
    }

    function seccionParametros() {
      const tp = tipoSel();
      if (!tp) return '<section class="co-par"><p class="co-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> No hay tipo de planilla de clase COMISIONES: créalo en Nóminas, Planillas y RRHH › Parámetros › Tipos de planillas.</p></section>';
      const ed = ctx.admin ? '' : 'disabled';
      const chk = (k, t) => `<label class="co-chip ${tp[k] ? 'on' : ''}"><input type="checkbox" data-tp="${k}" ${tp[k] ? 'checked' : ''} ${ed}> ${t}</label>`;
      const cDe = (id) => S.B.conceptos.find((c) => c.id === id);
      const de = (tipo) => S.ops.filter((o) => cDe(o.concepto_id)?.tipo === tipo);
      const lista = de(f.tab);
      const usados = new Set(S.ops.map((o) => o.concepto_id));
      const libres = S.B.conceptos.filter((c) => c.tipo === f.tab && c.activo !== false && !usados.has(c.id));
      return `<section class="co-par"><div class="co-par-a"><h4><i class="ti ti-adjustments" aria-hidden="true"></i> Parámetros · tipo de planilla ${tp.codigo} ${x(tp.nombre)} <span>(clase COMISIONES, frecuencia ${x(tp.frecuencia)})</span></h4>
          <div class="co-chips">${chk('calcula_igss', 'IGSS')}${chk('calcula_isr', 'ISR')}${chk('incluye_bonificacion', 'Bonif. incentivo')}${chk('incluye_descuentos', 'Descuentos')}${chk('genera_partida', 'Partida')}
            <label class="co-cta"><span>Cuenta contable</span><input type="text" data-tp="cuenta_codigo" value="${x(tp.cuenta_codigo || '')}" placeholder="6101-05" ${ed}></label></div>
          <p class="co-nota">ISR: la comisión se suma al ingreso del año para el cálculo anual; márcalo solo si se debe retener en esta nómina. La bonificación incentivo ya se paga en la planilla ordinaria. Se editan aquí o en Nóminas, Planillas y RRHH › Parámetros › Tipos de planillas.</p></div>
        <div class="co-par-b"><div class="co-tabs"><button type="button" data-tab="DESCUENTO" class="${f.tab === 'DESCUENTO' ? 'on' : ''}"><i class="ti ti-receipt" aria-hidden="true"></i> Descuentos <em>${de('DESCUENTO').length}</em></button><button type="button" data-tab="INGRESO" class="${f.tab === 'INGRESO' ? 'on' : ''}"><i class="ti ti-gift" aria-hidden="true"></i> Bonificaciones <em>${de('INGRESO').length}</em></button></div>
          <div class="pc-lineas co-ops"><table><thead><tr><th>Tipo</th><th>Descripción</th><th class="num">Porcentaje %</th><th class="num">Valor Q</th><th class="co-c">Activo</th><th></th></tr></thead><tbody>
          ${lista.map((o) => { const c = cDe(o.concepto_id); return `<tr data-op="${o.id}"><td>${c?.codigo ?? ''}</td><td>${x(c?.nombre || '')}</td><td class="num"><input type="number" step="0.001" min="0" max="100" class="num" data-opc="porcentaje" value="${num(o.porcentaje).toFixed(3)}" ${ed}></td><td class="num"><input type="number" step="0.01" min="0" class="num" data-opc="valor" value="${num(o.valor).toFixed(2)}" ${ed}></td><td class="co-c"><input type="checkbox" data-opc="activo" ${o.activo !== false ? 'checked' : ''} ${ed}></td><td>${ctx.admin ? '<button type="button" class="icono-boton peligro" data-accion="quitar-op" aria-label="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td></tr>`; }).join('')
            || `<tr><td colspan="6" class="tk-vacio">Sin ${f.tab === 'DESCUENTO' ? 'descuentos' : 'bonificaciones'} en este tipo de planilla.</td></tr>`}</tbody></table></div>
          ${ctx.admin ? `<label class="campo co-agregar"><span>Agregar ${f.tab === 'DESCUENTO' ? 'descuento' : 'bonificación'}</span><select name="agregar_op"><option value="">Elige…</option>${libres.map((c) => `<option value="${c.id}">${c.codigo} · ${x(c.nombre)}</option>`).join('')}</select></label>` : ''}
          <p class="co-nota">Porcentaje sobre la comisión del técnico, o un valor fijo.</p></div></section>`;
    }

    // ---------- Guardar, cortes y aprobación ----------
    async function guardarOrdenes() {
      const cambios = S.ordenes.filter((o) => o._sucio);
      if (!cambios.length) return true;
      const rs = await Promise.all(cambios.map((o) => sb.from('nom_ordenes_trabajo').update({ comision_pct: r2(pctDe(o)), comision_valor: r2(valorDe(o)), comision_pagar: !!o._pagar }).eq('id', o.id)));
      const mal = rs.find((r) => r.error);
      if (mal) { window.FIN.aviso(err(mal.error)); return false; }
      cambios.forEach((o) => { o.comision_pct = r2(pctDe(o)); o.comision_valor = r2(valorDe(o)); o.comision_pagar = !!o._pagar; o._sucio = false; });
      localStorage.setItem('fin-com-ot-pct', String(num(f.pct)));
      return true;
    }
    const totalesCorte = () => { const pag = visibles().filter((o) => o._pagar); return { ordenes: pag.length, total_ordenes: r2(sum(pag.map((o) => num(o.total)))), total_comision: r2(sum(pag.map(valorDe))) }; };
    async function guardar(silencio) {
      const n = S.ordenes.filter((o) => o._sucio).length;
      if (!n && !S.corteSucio) { if (!silencio) window.FIN.aviso('No hay cambios por guardar'); return true; }
      if (f.hasta < f.desde) { window.FIN.aviso('La fecha final es anterior a la inicial'); return false; }
      if (!(await guardarOrdenes())) return false;
      if (S.corte && S.corte.estado !== 'APROBADO') {
        const r = await sb.from('nom_ot_comision_cortes').update({ desde: f.desde, hasta: f.hasta, ...totalesCorte() }).eq('id', S.corte.id);
        if (r.error) { window.FIN.aviso(err(r.error)); return false; }
        S.corteSucio = false;
      }
      if (!silencio) { window.FIN.aviso(`Comisiones guardadas${n ? ` (${n} ${n === 1 ? 'orden' : 'órdenes'})` : ''}`); await cargar(); }
      return true;
    }
    async function nuevoCorte() {
      if (f.hasta < f.desde) return window.FIN.aviso('La fecha final es anterior a la inicial');
      if (!(await guardar(true))) return;
      const r = await sb.from('nom_ot_comision_cortes').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, desde: f.desde, hasta: f.hasta, ...totalesCorte() }).select('id, numero').single();
      if (r.error) return window.FIN.aviso(err(r.error));
      f.corteId = r.data.id;
      window.FIN.aviso(`Corte ${r.data.numero || ''} creado: revisa las comisiones y apruébalo`);
      await cargar();
    }
    async function aprobar() {
      if (!(await guardar(true))) return;
      const pag = visibles().filter((o) => o._pagar);
      if (!pag.length) return window.FIN.aviso('Marca al menos una orden para pagar');
      const tc = totalesCorte();
      if (!confirm(`¿Aprobar el corte ${S.corte.numero}? ${pag.length} ${pag.length === 1 ? 'orden' : 'órdenes'} · comisión a pagar ${q(tc.total_comision)}. Quedan bloqueadas.`)) return;
      const u = await sb.from('nom_ordenes_trabajo').update({ comision_corte_id: S.corte.id }).in('id', pag.map((o) => o.id));
      if (u.error) return window.FIN.aviso(err(u.error));
      const r = await sb.from('nom_ot_comision_cortes').update({ estado: 'APROBADO', desde: f.desde, hasta: f.hasta, ...tc }).eq('id', S.corte.id);
      if (r.error) { await sb.from('nom_ordenes_trabajo').update({ comision_corte_id: null }).in('id', pag.map((o) => o.id)); return window.FIN.aviso(err(r.error)); }
      window.FIN.aviso(`Corte ${S.corte.numero} aprobado`);
      await cargar();
    }
    async function revertir() {
      const p = S.planilla;
      if (p && ['APROBADA', 'PAGADA'].includes(p.estado)) return window.FIN.aviso(`La nómina ${p.numero} está ${p.estado.toLowerCase()}: no se revierte la aprobación`);
      let motivo = '';
      if (p && p.estado === 'CALCULADA') { motivo = prompt(`Se reversa también la nómina de comisiones ${p.numero}. Motivo:`); if (!motivo) return; }
      else if (!confirm(`¿Revertir la aprobación del corte ${S.corte.numero}? Las órdenes vuelven a ser editables.`)) return;
      if (p && p.estado === 'CALCULADA') { const a = await sb.rpc('nom_cambiar_estado_planilla', { p_id: p.id, p_accion: 'ANULAR', p_motivo: motivo }); if (a.error) return window.FIN.aviso(err(a.error)); }
      const r = await sb.from('nom_ot_comision_cortes').update({ estado: 'CALCULADO', planilla_id: null }).eq('id', S.corte.id);
      if (r.error) return window.FIN.aviso(err(r.error));
      // El servidor libera las órdenes del corte; se repite aquí por si el disparador aún no existe.
      await sb.from('nom_ordenes_trabajo').update({ comision_corte_id: null }).eq('comision_corte_id', S.corte.id);
      window.FIN.aviso(`Aprobación del corte ${S.corte.numero} revertida`);
      await cargar();
    }
    async function eliminarCorte() {
      if (!confirm(`¿Eliminar el corte ${S.corte.numero}? Las comisiones de las órdenes se conservan.`)) return;
      const r = await sb.from('nom_ot_comision_cortes').delete().eq('id', S.corte.id);
      if (r.error) return window.FIN.aviso(err(r.error));
      f.corteId = null; window.FIN.aviso('Corte eliminado'); await cargar();
    }
    async function subirAutorizacion(file) {
      if (!file) return;
      if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type)) return window.FIN.aviso('Adjunta un PDF o una imagen JPG, PNG o WEBP');
      if (file.size > 10 * 1024 * 1024) return window.FIN.aviso('El archivo pasa de 10 MB');
      const ext = file.type === 'application/pdf' ? 'pdf' : file.type.split('/')[1].replace('jpeg', 'jpg');
      const ruta = `${ctx.sel.loc}/cortes/${S.corte.id}/autorizacion-${Date.now()}.${ext}`;
      const up = await sb.storage.from('ordenes-trabajo').upload(ruta, file, { contentType: file.type, upsert: false });
      if (up.error) return window.FIN.aviso(/Bucket not found/i.test(up.error.message || '') ? 'Falta ejecutar en Supabase el script 417 (bucket «ordenes-trabajo»).' : window.UI.traducirError(up.error));
      const r = await sb.from('nom_ot_comision_cortes').update({ adj_autorizacion: ruta }).eq('id', S.corte.id);
      if (r.error) return window.FIN.aviso(err(r.error));
      if (S.corte.adj_autorizacion) sb.storage.from('ordenes-trabajo').remove([S.corte.adj_autorizacion]);
      window.FIN.aviso('Autorización firmada adjunta'); await cargar();
    }
    async function abrirRuta(ruta) {
      const r = await sb.storage.from('ordenes-trabajo').createSignedUrl(ruta, 3600);
      if (r.data?.signedUrl) window.open(r.data.signedUrl, '_blank', 'noopener'); else window.FIN.aviso('No se pudo abrir el archivo');
    }
    async function ver(o, que) {
      const ruta = que === 'orden' ? o.adj_firmada : o.adj_factura;
      if (ruta) return abrirRuta(ruta);
      if (que === 'orden') { location.hash = `#/nominas/nom-ordenes-trabajo/${o.id}`; return; }
      if (o.factura_venta_id) { location.hash = `#/facturacion/facturas-ventas/${o.factura_venta_id}`; return; }
      window.FIN.aviso('La orden no tiene factura enlazada ni imagen de la factura.');
    }

    // ---------- Nómina de comisiones ----------
    async function generarNomina() {
      const tp = tipoSel();
      if (!tp) return window.FIN.aviso('Crea un tipo de planilla de clase COMISIONES en Nóminas, Planillas y RRHH › Parámetros › Tipos de planillas');
      if (!f.fechaPago) return window.FIN.aviso('Escribe la fecha de pago');
      const os = S.ordenes.filter((o) => o.comision_corte_id === S.corte.id && o.comision_pagar);
      const sinTec = os.filter((o) => !o.tecnico_id || !emp(o.tecnico_id));
      const g = new Map();
      os.filter((o) => o.tecnico_id && emp(o.tecnico_id)).forEach((o) => { if (!g.has(o.tecnico_id)) g.set(o.tecnico_id, []); g.get(o.tecnico_id).push(o); });
      if (!g.size) return window.FIN.aviso('El corte no tiene órdenes con técnico para pagar');
      const p = S.planilla && S.planilla.estado === 'CALCULADA' ? S.planilla : null;
      if (p && !confirm(`¿Recalcular la nómina ${p.numero}? Se reemplazan sus líneas.`)) return;
      const anio = Number(f.fechaPago.slice(0, 4)), mes = Number(f.fechaPago.slice(5, 7));
      const X = await extrasPeriodo(sb, ctx.sel.loc, anio, mes, S.B);
      const ops = S.ops.filter((o) => o.tipo_planilla_id === tp.id);
      const ls = [...g.entries()].map(([id, lst]) => calcularComision(emp(id), r2(sum(lst.map((o) => num(o.comision_valor)))), lst.map((o) => o.numero), S.B, X, tp, ops));
      let pid = p?.id;
      if (p) {
        const d = await sb.from('nom_planilla_lineas').delete().eq('planilla_id', p.id); if (d.error) return window.FIN.aviso(err(d.error));
        await sb.from('nom_planillas').update({ fecha_pago: f.fechaPago, tipo_planilla_id: tp.id, forma_pago: f.formaPago, anio, mes }).eq('id', p.id);
      } else {
        const r = await sb.from('nom_planillas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, tipo: 'COMISIONES', anio, mes, quincena: 0, fecha_pago: f.fechaPago,
          descripcion: `COMISIONES · CORTE ${S.corte.numero} · DEL ${fmt.fechaDia(S.corte.desde)} AL ${fmt.fechaDia(S.corte.hasta)}`, tipo_planilla_id: tp.id, forma_pago: f.formaPago }).select('id').single();
        if (r.error) return window.FIN.aviso(err(r.error));
        pid = r.data.id;
        const u = await sb.from('nom_ot_comision_cortes').update({ planilla_id: pid }).eq('id', S.corte.id);
        if (u.error) return window.FIN.aviso(err(u.error));
      }
      const { error } = await sb.from('nom_planilla_lineas').insert(ls.map((l) => ({ ...l, detalle: { ...l.detalle, corte: S.corte.numero }, planilla_id: pid })));
      if (error) return window.FIN.aviso(err(error));
      window.FIN.aviso(`Nómina de comisiones generada: ${ls.length} ${ls.length === 1 ? 'técnico' : 'técnicos'}${sinTec.length ? ` · ${sinTec.length} orden(es) sin técnico en nómina quedaron fuera` : ''}`);
      await cargar();
    }
    async function estadoNomina(a) {
      const p = S.planilla; let motivo = null;
      if (a === 'ANULAR') { motivo = prompt(`Motivo de la reversión de la nómina ${p.numero}:`); if (!motivo) return; }
      else if (!confirm({ APROBAR: `¿Aprobar la nómina de comisiones ${p.numero}?`, PAGAR: `¿Registrar el pago de la nómina ${p.numero}?` }[a])) return;
      const { error } = await sb.rpc('nom_cambiar_estado_planilla', { p_id: p.id, p_accion: a, p_motivo: motivo });
      if (error) return window.FIN.aviso(err(error));
      window.FIN.aviso({ APROBAR: 'Nómina aprobada', PAGAR: 'Pago registrado', ANULAR: 'Nómina reversada' }[a]);
      await cargar();
      if (a === 'PAGAR') window.NOM_POLIZA.avisar(S.pol);
    }
    function cfgNomina() {
      const p = S.planilla, ls = S.lineas, d = (l, k) => num(l.detalle?.[k]);
      const fila = (l) => { const e = emp(l.empleado_id); return { valores: [String(e?.codigo ?? ''), nombre(e), deptoTxt(S.B, l.departamento_id), (l.detalle?.ordenes || []).length, d(l, 'comision'), d(l, 'bonificaciones'), num(l.total_ingresos), num(l.igss_laboral), num(l.isr), num(l.otros_descuentos), num(l.total_descuentos), num(l.liquido)] }; };
      const t = (k) => r2(sum(ls.map((l) => num(l[k]))));
      return { titulo: `Nómina de comisiones ${p.numero} · corte ${S.corte.numero}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Comisiones', archivo: `nomina_comisiones_${p.numero}`,
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Corte ${S.corte.numero}: del ${fmt.fechaDia(S.corte.desde)} al ${fmt.fechaDia(S.corte.hasta)}`, `Pago: ${fmt.fechaDia(p.fecha_pago)} · ${p.forma_pago || ''}`, `Estado: ${p.estado}`],
        columnas: [col('Emp.', 'texto', 6), col('Nombre', 'texto', 28), col('Centro de costo', 'texto', 16), col('Órdenes', 'numero', 8), col('Comisión', 'monto', 11), col('Bonificaciones', 'monto', 11), col('Total ingresos', 'monto', 12), col('IGSS', 'monto', 9), col('ISR', 'monto', 9), col('Otros desc.', 'monto', 10), col('Total desc.', 'monto', 11), col('Líquido', 'monto', 12)],
        filas: [...ls.map(fila), { tipo: 'total', valores: [`Total (${ls.length})`, '', '', sum(ls.map((l) => (l.detalle?.ordenes || []).length)), r2(sum(ls.map((l) => d(l, 'comision')))), r2(sum(ls.map((l) => d(l, 'bonificaciones')))), t('total_ingresos'), t('igss_laboral'), t('isr'), t('otros_descuentos'), t('total_descuentos'), t('liquido')] }] };
    }
    function recibos() {
      const p = S.planilla, cDe = (id) => S.B.conceptos.find((c) => c.id === id);
      const est = '<style>@page { size: letter; margin: 12mm 15mm; } body { font: 11.5px/1.4 Arial, sans-serif; color: #111; } .rec { border: 1px solid #999; border-radius: 6px; padding: 10px 14px; margin-bottom: 14px; page-break-inside: avoid; } .rec h3 { margin: 0 0 4px; font-size: 13px; text-align: center; } .rec h4 { margin: 0 0 8px; font-size: 11.5px; text-align: center; font-weight: normal; } table { width: 100%; border-collapse: collapse; } td, th { padding: 2px 5px; vertical-align: top; } th { text-align: left; border-bottom: 1px solid #999; font-size: 10.5px; } .n { text-align: right; } .tot td { font-weight: bold; border-top: 1px solid #999; } .firma { margin-top: 30px; display: flex; justify-content: flex-end; } .firma div { width: 45%; border-top: 1px solid #111; text-align: center; padding-top: 3px; } .salto { page-break-after: always; }</style>';
      imprimir(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibos comisiones ${p.numero}</title>${est}</head><body>${S.lineas.map((l, i) => {
        const e = emp(l.empleado_id), cs = l.detalle?.conceptos || [];
        const ing = [['Comisiones por órdenes de trabajo', num(l.detalle?.comision)], ...cs.filter((c) => c.tipo === 'INGRESO').map((c) => [cDe(c.concepto_id)?.nombre || 'Bonificación', c.monto])];
        const des = [['IGSS laboral', num(l.igss_laboral)], ['ISR', num(l.isr)], ...cs.filter((c) => c.tipo === 'DESCUENTO').map((c) => [cDe(c.concepto_id)?.nombre || 'Descuento', c.monto])];
        const n = Math.max(ing.length, des.length);
        return `<div class="rec ${i % 2 === 1 && i < S.lineas.length - 1 ? 'salto' : ''}"><h3>${x(empresaDe(ctx))}</h3><h4>Recibo de pago de comisiones · nómina ${p.numero} · corte ${S.corte.numero} (del ${fmt.fechaDia(S.corte.desde)} al ${fmt.fechaDia(S.corte.hasta)}) · pago ${fmt.fechaDia(p.fecha_pago)}</h4>
          <table><tr><td><b>Empleado:</b> ${e?.codigo ?? ''} · ${x(nombre(e))}</td><td><b>DPI:</b> ${x(e?.dpi || '—')}</td><td><b>Órdenes:</b> ${(l.detalle?.ordenes || []).map(nro).join(', ')}</td></tr></table>
          <table><thead><tr><th>Ingresos</th><th class="n">Monto</th><th>Descuentos</th><th class="n">Monto</th></tr></thead><tbody>
          ${Array.from({ length: n }, (_, k) => `<tr><td>${x(ing[k]?.[0] || '')}</td><td class="n">${ing[k] ? fmt.monto(ing[k][1]) : ''}</td><td>${x(des[k]?.[0] || '')}</td><td class="n">${des[k] ? fmt.monto(des[k][1]) : ''}</td></tr>`).join('')}
          <tr class="tot"><td>Total ingresos</td><td class="n">${fmt.monto(l.total_ingresos)}</td><td>Total descuentos</td><td class="n">${fmt.monto(l.total_descuentos)}</td></tr>
          <tr class="tot"><td colspan="3">LÍQUIDO A RECIBIR</td><td class="n">${q(l.liquido)}</td></tr></tbody></table><div class="firma"><div>Recibí conforme</div></div></div>`; }).join('')}</body></html>`);
    }

    // ---------- Parámetros del tipo de planilla ----------
    async function cambiarTipo(k, v) {
      const tp = tipoSel(); if (!tp) return;
      const r = await sb.from('nom_tipos_planilla').update({ [k]: v }).eq('id', tp.id);
      if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error));
      tp[k] = v; pintar();
    }
    async function cambiarOp(id, k, v) {
      const o = S.ops.find((y) => y.id === id); if (!o) return;
      const r = await sb.from('nom_tipo_planilla_operaciones').update({ [k]: v }).eq('id', id);
      if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error));
      o[k] = v; pintar();
    }
    async function agregarOp(cid) {
      const c = S.B.conceptos.find((y) => y.id === cid); if (!c) return;
      const pct = c.calculo === 'PORCENTAJE';
      const r = await sb.from('nom_tipo_planilla_operaciones').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, tipo_planilla_id: f.tipoId, concepto_id: cid, porcentaje: pct ? num(c.valor) : 0, valor: pct ? 0 : num(c.valor) }).select('*').single();
      if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error));
      S.ops.push(r.data); pintar();
    }
    async function quitarOp(id) {
      const r = await sb.from('nom_tipo_planilla_operaciones').delete().eq('id', id);
      if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error));
      S.ops = S.ops.filter((y) => y.id !== id); pintar();
    }

    const cfgExp = () => {
      const vs = visibles(), filas = [];
      grupos(vs).forEach((g) => {
        filas.push({ tipo: 'grupo', combinar: true, valores: [`${g.nombre} · ${g.os.length} ${g.os.length === 1 ? 'orden' : 'órdenes'}`, '', '', '', '', '', '', ''] });
        g.os.forEach((o) => { const ft = factTxt(o); filas.push({ valores: [nro(o.numero), fmt.fechaDia(o.fecha_ingreso), o.cliente_nombre || '', ft.ok ? ft.t : ft.s, num(o.total), r2(pctDe(o)), r2(valorDe(o)), o._pagar ? 'SÍ' : 'NO'] }); });
        filas.push({ tipo: 'subtotal', valores: [`Subtotal ${g.nombre}`, '', '', '', sum(g.os.map((o) => num(o.total))), '', sum(g.os.map(valorDe)), `${g.os.filter((o) => o._pagar).length}`] });
      });
      const pag = vs.filter((o) => o._pagar);
      filas.push({ tipo: 'total', valores: ['TOTAL', '', '', '', sum(vs.map((o) => num(o.total))), '', sum(vs.map(valorDe)), `${pag.length}`] });
      filas.push({ tipo: 'total', valores: ['MARCADAS PARA PAGAR', '', '', '', sum(pag.map((o) => num(o.total))), '', sum(pag.map(valorDe)), ''] });
      const c = S.corte, [fa, ha] = fechaHora(c?.aprobado_en);
      return { titulo: 'Comisiones por órdenes de trabajo', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Comisiones', archivo: 'comisiones_ordenes_trabajo',
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, c ? `Corte ${c.numero} · ${c.estado}${c.aprobado_por ? ` por ${c.aprobado_por} el ${fa} ${ha}` : ''}` : `Mostrar: ${MOSTRAR.find(([k]) => k === f.mostrar)[1]}`],
        columnas: [col('N.º orden', 'texto', 10), col('Fecha', 'texto', 11), col('Cliente', 'texto', 34), col('Factura', 'texto', 24), col('Total orden', 'monto', 13), col('% comisión', 'numero', 10), col('Comisión', 'monto', 12), col('Pagar', 'texto', 7)],
        filas };
    };

    cont.addEventListener('change', (ev) => {
      const cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') { f.corteId = null; return cargar(); }
      const t = ev.target;
      if (t.closest('.bk-filtros')) {
        if (t.name === 'corte') { if (hayCambios() && !confirm('Hay cambios sin guardar. ¿Cambiar de corte sin guardarlos?')) { t.value = f.corteId || ''; return; } f.corteId = Number(t.value) || null; return cargar(); }
        if (['desde', 'hasta', 'mostrar'].includes(t.name)) { f[t.name] = t.value; if (S.corte && t.name !== 'mostrar') S.corteSucio = true; pintar(); return; }
      }
      if (t.name === 'pct_general') { f.pct = num(t.value); return; }
      if (t.name === 'aut') return subirAutorizacion(t.files[0]);
      if (t.name === 'tipo_pla') { f.tipoId = Number(t.value) || null; return cargarOps().then(pintar); }
      if (t.name === 'fecha_pago') { f.fechaPago = t.value; return; }
      if (t.name === 'forma_pago') { f.formaPago = t.value; return; }
      if (t.name === 'agregar_op') return t.value && agregarOp(Number(t.value));
      if (t.dataset.tp) return cambiarTipo(t.dataset.tp, t.type === 'checkbox' ? t.checked : t.value.trim() || null);
      if (t.dataset.opc) { const id = Number(t.closest('tr[data-op]').dataset.op); return cambiarOp(id, t.dataset.opc, t.type === 'checkbox' ? t.checked : Math.max(0, num(t.value))); }
      const tr = t.closest('tr[data-o]'); if (!tr || !t.dataset.c || bloqueado()) return;
      const o = S.ordenes.find((y) => String(y.id) === tr.dataset.o); if (!o) return;
      if (t.dataset.c === 'pct') { o._pct = Math.min(100, Math.max(0, num(t.value))); o._valor = r2(num(o.total) * o._pct / 100); }
      if (t.dataset.c === 'valor') o._valor = r2(Math.max(0, num(t.value)));
      if (t.dataset.c === 'pagar') o._pagar = t.checked;
      o._sucio = true; pintar(); marcarSucio();
    });
    cont.addEventListener('click', async (ev) => {
      const ir = ev.target.closest('[data-ir]'); if (ir && !ir.disabled) { location.hash = `#/${ir.dataset.ir}`; return; }
      const ex = ev.target.closest('[data-exp]'); if (ex) return exportar(cfgExp(), ex.dataset.exp, false);
      const im = ev.target.closest('[data-imp]')?.dataset.imp;
      if (im === 'recibos') return recibos();
      if (im === 'excel') return exportar(cfgNomina(), 'EXCEL', false);
      const tb = ev.target.closest('[data-tab]'); if (tb) { f.tab = tb.dataset.tab; return pintar(); }
      const v = ev.target.closest('[data-ver]');
      if (v) { const o = S.ordenes.find((y) => String(y.id) === v.closest('tr').dataset.o); if (o) ver(o, v.dataset.ver); return; }
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'guardar') return guardar();
      if (a === 'nuevo-corte') return nuevoCorte();
      if (a === 'aprobar') return aprobar();
      if (a === 'revertir') return revertir();
      if (a === 'eliminar-corte') return eliminarCorte();
      if (a === 'adjuntar') return ctx.pDet.querySelector('input[name=aut]')?.click();
      if (a === 'ver-aut') return abrirRuta(S.corte.adj_autorizacion);
      if (a === 'generar-nomina') return generarNomina();
      if (['APROBAR', 'PAGAR', 'ANULAR'].includes(a)) return estadoNomina(a);
      if (a === 'quitar-op') { const id = Number(ev.target.closest('tr[data-op]').dataset.op); if (confirm('¿Quitar esta operación del tipo de planilla?')) quitarOp(id); return; }
      const vs = visibles();
      if (a === 'recalcular') { vs.forEach((o) => { o._pct = pctDe(o); o._valor = r2(num(o.total) * o._pct / 100); o._sucio = true; }); S.corteSucio = true; pintar(); return window.FIN.aviso('Valores recalculados con su % sobre el total de cada orden: revisa y guarda'); }
      if (bloqueado()) return;
      if (a === 'aplicar') { const p = num(ctx.pDet.querySelector('[name=pct_general]')?.value); f.pct = p; vs.forEach((o) => { o._pct = p; o._valor = r2(num(o.total) * p / 100); o._sucio = true; }); pintar(); return marcarSucio(); }
      if (a === 'marcar' || a === 'desmarcar') { vs.forEach((o) => { if (o._pagar !== (a === 'marcar')) { o._pagar = a === 'marcar'; o._sucio = true; } }); pintar(); return marcarSucio(); }
    });
    window.NOM_POLIZA.eventos(cont, ctx, () => S.pol, () => cargar());
    iniciar();
  };
})();
