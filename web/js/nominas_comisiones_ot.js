// Nóminas › Registros › Departamento técnico › Comisiones por órdenes de trabajo (script 418).
//   Con la fecha inicial y final (fecha de ingreso de la orden) muestra las órdenes agrupadas por técnico (el
//   técnico 1), con su factura, botones para ver la orden y la factura, el % de comisión, el valor (el % sobre el
//   total de la orden; se puede corregir) y la casilla «Pagar». Arriba y al pie, los totales de las órdenes y de
//   lo marcado para pagar. «Guardar» graba en cada orden el %, el valor y la marca.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { num, q, sum, col, kpi, botonesExp, exportar, empresaDe, nombre, baseNomina } = N;
  window.PANTALLAS = window.PANTALLAS || {};

  const nro = (n) => String(n || 0).padStart(6, '0');
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const AVISO = 'Falta ejecutar en Supabase el script 418_nominas_ot_comisiones.sql (comisiones de las órdenes de trabajo).';
  const MOSTRAR = [['FACTURADAS', 'Facturadas'], ['TODAS', 'Todas'], ['SIN', 'Sin facturar']];

  window.PANTALLAS['nom-comisiones-ot'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Comisiones por órdenes de trabajo', icono: 'ti-percentage', clase: 'bk-movimientos bm-solo cx-rep af-pant co-pant', grupo: 'Nóminas · Registros' });
    const { sb } = ctx;
    const h = new Date();
    const f = { desde: `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-01`, hasta: fmt.hoy(), mostrar: 'FACTURADAS', pct: Number(localStorage.getItem('fin-com-ot-pct') || 0) || 0 };
    // ordenes: filas con su comisión en edición (pct, valor, pagar) y la marca «sucio» si cambió.
    const S = { B: null, ordenes: [], ok: true, facturas: new Map() };

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-percentage'); return; }
      try { S.B = await baseNomina(ctx); } catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(e))}</p>`; return; }
      const prueba = await sb.from('nom_ordenes_trabajo').select('comision_pct').limit(1);
      S.ok = !prueba.error;
      const o = await sb.from('nom_ordenes_trabajo').select('*').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').order('numero');
      ctx.filtros(`<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label>
        <label class="campo"><span>Mostrar</span><select name="mostrar">${MOSTRAR.map(([k, t]) => `<option value="${k}" ${f.mostrar === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`,
        `${botonesExp}${ctx.admin && S.ok ? '<button type="button" class="boton primario-sm" data-accion="guardar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>' : ''}`);
      if (o.error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(o.error))}</p>`; return; }
      S.ordenes = (o.data || []).map((x) => ({ ...x, _pct: x.comision_pct, _valor: x.comision_valor, _pagar: !!x.comision_pagar, _sucio: false }));
      // Facturas de venta enlazadas (para el botón «Factura» y su estado).
      const ids = [...new Set(S.ordenes.map((x) => x.factura_venta_id).filter(Boolean))];
      S.facturas = new Map();
      if (ids.length) { const r = await sb.from('facturas_venta').select('id, serie, numero_dte, autorizacion, fecha_emision, total, estado').in('id', ids); (r.data || []).forEach((x) => S.facturas.set(x.id, x)); }
      pintar();
    }

    const emp = (id) => S.B.empleados.find((e) => e.id === id);
    const facturada = (o) => !!(o.factura_venta_id || o.fel_numero);
    const visibles = () => S.ordenes.filter((o) => o.fecha_ingreso >= f.desde && o.fecha_ingreso <= f.hasta
      && (f.mostrar === 'TODAS' || (f.mostrar === 'FACTURADAS' ? facturada(o) : !facturada(o))));
    // % y valor efectivos: lo guardado en la orden o, si no tiene, el % general.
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
    function pintar() {
      const vs = visibles(), gs = grupos(vs);
      const tot = sum(vs.map((o) => num(o.total))), com = sum(vs.map(valorDe));
      const pag = vs.filter((o) => o._pagar), totPag = sum(pag.map((o) => num(o.total))), comPag = sum(pag.map(valorDe));
      const fact = sum(vs.filter((o) => factTxt(o).ok).map((o) => num(o.fel_monto || S.facturas.get(o.factura_venta_id)?.total || o.total)));
      const dis = ctx.admin && S.ok ? '' : 'disabled';
      const fila = (o) => {
        const ft = factTxt(o), t2 = o.tecnico2_id ? nombre(emp(o.tecnico2_id)) : '';
        return `<tr data-o="${o.id}" class="${o._pagar ? 'co-pagar' : ''}">
          <td><b class="ot-nro">${nro(o.numero)}</b><small class="texto-suave">${esc(fmt.fechaDia(o.fecha_ingreso))}</small></td>
          <td><b>${esc(o.cliente_nombre || '')}</b><small class="texto-suave">${esc([o.equipo, t2 ? `con ${t2}` : ''].filter(Boolean).join(' · '))}</small></td>
          <td>${esc(ft.t)}<small class="texto-suave">${esc(ft.s)}</small></td>
          <td class="num">${fmt.monto(o.total)}</td>
          <td class="co-docs"><button type="button" class="co-doc" data-ver="orden" title="${o.adj_firmada ? 'Ver la orden firmada por el cliente' : 'Abrir la orden de trabajo'}"><i class="ti ti-file-text" aria-hidden="true"></i> Orden</button>
            ${ft.ok || o.adj_factura ? '<button type="button" class="co-doc fac" data-ver="factura" title="Ver la factura"><i class="ti ti-file-invoice" aria-hidden="true"></i> Factura</button>' : ft.pend ? '<button type="button" class="co-doc pend" data-ver="factura" title="Abrir la factura (aún sin certificar)"><i class="ti ti-clock" aria-hidden="true"></i> Por certificar</button>' : '<span class="co-doc no"><i class="ti ti-file-off" aria-hidden="true"></i> Sin factura</span>'}</td>
          <td class="num"><input type="number" step="0.01" min="0" max="100" class="num co-pct" data-c="pct" value="${pctDe(o).toFixed(2)}" aria-label="Porcentaje de comisión" ${dis}></td>
          <td class="num"><input type="number" step="0.01" min="0" class="num co-val" data-c="valor" value="${valorDe(o).toFixed(2)}" aria-label="Valor de la comisión" ${dis}></td>
          <td class="co-c"><input type="checkbox" class="co-ck" data-c="pagar" ${o._pagar ? 'checked' : ''} aria-label="Pagar" ${dis}></td></tr>`;
      };
      ctx.pDet.innerHTML = `<div class="co-wrap">
        ${S.ok ? '' : `<p class="tk-aviso">${AVISO}</p>`}
        <div class="ec-kpis co-kpis">${kpi('Órdenes', vs.length)}${kpi('Total órdenes', q(tot))}${kpi('Facturado (certificado)', q(fact))}${kpi('Comisión total', q(com))}${kpi('Marcadas para pagar', pag.length, 'co-v')}${kpi('Comisión a pagar', q(comPag), 'co-v')}</div>
        <div class="co-barra">${ctx.admin && S.ok ? `<span>% general</span><input type="number" step="0.01" min="0" max="100" class="num" name="pct_general" value="${num(f.pct).toFixed(2)}" aria-label="Porcentaje general">
          <button type="button" class="boton secundario-sm" data-accion="aplicar" title="Pone este % en todas las órdenes visibles y recalcula su valor"><i class="ti ti-percentage" aria-hidden="true"></i> Aplicar a todas</button>
          <button type="button" class="boton secundario-sm" data-accion="marcar"><i class="ti ti-checks" aria-hidden="true"></i> Marcar todas</button><button type="button" class="boton secundario-sm" data-accion="desmarcar"><i class="ti ti-square" aria-hidden="true"></i> Desmarcar</button>` : ''}
          <span class="co-sucio" data-sucio>${S.ordenes.some((o) => o._sucio) ? '<i class="ti ti-alert-circle" aria-hidden="true"></i> Hay cambios sin guardar' : ''}</span></div>
        <div class="co-tabla pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th>Orden</th><th>Cliente · equipo</th><th>Factura</th><th class="num">Total orden</th><th class="co-c">Documentos</th><th class="num">% comisión</th><th class="num">Valor Q</th><th class="co-c">Pagar</th></tr></thead>
        <tbody>${gs.map((g) => { const pg = g.os.filter((o) => o._pagar); return `<tr class="co-grupo"><td colspan="3"><i class="ti ti-user" aria-hidden="true"></i> ${esc(g.nombre)} <small>${g.os.length} ${g.os.length === 1 ? 'orden' : 'órdenes'} · a pagar ${q(sum(pg.map(valorDe)))}</small></td><td class="num">${fmt.monto(sum(g.os.map((o) => num(o.total))))}</td><td></td><td></td><td class="num">${fmt.monto(sum(g.os.map(valorDe)))}</td><td class="co-c">${pg.length}</td></tr>${g.os.map(fila).join('')}`; }).join('')
          || '<tr><td colspan="8" class="tk-vacio">Sin órdenes con esos parámetros.</td></tr>'}</tbody>
        <tfoot><tr><td colspan="3">Totales · ${vs.length} ${vs.length === 1 ? 'orden' : 'órdenes'}</td><td class="num">${fmt.monto(tot)}</td><td></td><td></td><td class="num">${fmt.monto(com)}</td><td class="co-c">${pag.length}</td></tr>
          <tr class="co-tpag"><td colspan="3">Marcadas para pagar · ${pag.length} ${pag.length === 1 ? 'orden' : 'órdenes'}</td><td class="num">${fmt.monto(totPag)}</td><td></td><td></td><td class="num">${fmt.monto(comPag)}</td><td></td></tr></tfoot></table></div></div>`;
    }
    const marcarSucio = () => { const e = ctx.pDet.querySelector('[data-sucio]'); if (e) e.innerHTML = '<i class="ti ti-alert-circle" aria-hidden="true"></i> Hay cambios sin guardar'; };

    async function guardar() {
      const cambios = S.ordenes.filter((o) => o._sucio);
      if (!cambios.length) return window.FIN.aviso('No hay cambios por guardar');
      const rs = await Promise.all(cambios.map((o) => sb.from('nom_ordenes_trabajo').update({ comision_pct: r2(pctDe(o)), comision_valor: r2(valorDe(o)), comision_pagar: !!o._pagar }).eq('id', o.id)));
      const mal = rs.find((r) => r.error);
      if (mal) return window.FIN.aviso(/comision_/.test(mal.error.message || '') ? AVISO : window.UI.traducirError(mal.error));
      localStorage.setItem('fin-com-ot-pct', String(num(f.pct)));
      window.FIN.aviso(`Comisiones guardadas (${cambios.length} ${cambios.length === 1 ? 'orden' : 'órdenes'})`);
      await cargar();
    }
    async function ver(o, que) {
      const ruta = que === 'orden' ? o.adj_firmada : o.adj_factura;
      if (ruta) { const r = await sb.storage.from('ordenes-trabajo').createSignedUrl(ruta, 3600); if (r.data?.signedUrl) return window.open(r.data.signedUrl, '_blank', 'noopener'); }
      if (que === 'orden') { location.hash = `#/nominas/nom-ordenes-trabajo/${o.id}`; return; }
      if (o.factura_venta_id) { location.hash = `#/facturacion/facturas-ventas/${o.factura_venta_id}`; return; }
      window.FIN.aviso('La orden no tiene factura enlazada ni imagen de la factura.');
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
      return { titulo: 'Comisiones por órdenes de trabajo', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Comisiones', archivo: 'comisiones_ordenes_trabajo',
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, `Mostrar: ${MOSTRAR.find(([k]) => k === f.mostrar)[1]}`],
        columnas: [col('Orden', 'texto', 10), col('Fecha', 'texto', 11), col('Cliente', 'texto', 34), col('Factura', 'texto', 24), col('Total orden', 'monto', 13), col('% comisión', 'numero', 10), col('Comisión', 'monto', 12), col('Pagar', 'texto', 7)],
        filas };
    };

    cont.addEventListener('change', (ev) => {
      const cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') return cargar();
      const t = ev.target;
      if (t.closest('.bk-filtros') && ['desde', 'hasta', 'mostrar'].includes(t.name)) { f[t.name] = t.value; return pintar(); }
      if (t.name === 'pct_general') { f.pct = num(t.value); return; }
      const tr = t.closest('tr[data-o]'); if (!tr || !t.dataset.c) return;
      const o = S.ordenes.find((x) => String(x.id) === tr.dataset.o); if (!o) return;
      if (t.dataset.c === 'pct') { o._pct = Math.min(100, Math.max(0, num(t.value))); o._valor = r2(num(o.total) * o._pct / 100); }
      if (t.dataset.c === 'valor') o._valor = r2(Math.max(0, num(t.value)));
      if (t.dataset.c === 'pagar') o._pagar = t.checked;
      o._sucio = true; pintar(); marcarSucio();
    });
    cont.addEventListener('click', (ev) => {
      const ex = ev.target.closest('[data-exp]'); if (ex) return exportar(cfgExp(), ex.dataset.exp, false);
      const v = ev.target.closest('[data-ver]');
      if (v) { const o = S.ordenes.find((x) => String(x.id) === v.closest('tr').dataset.o); if (o) ver(o, v.dataset.ver); return; }
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'guardar') return guardar();
      const vs = visibles();
      if (a === 'aplicar') { const p = num(ctx.pDet.querySelector('[name=pct_general]')?.value); f.pct = p; vs.forEach((o) => { o._pct = p; o._valor = r2(num(o.total) * p / 100); o._sucio = true; }); pintar(); return marcarSucio(); }
      if (a === 'marcar' || a === 'desmarcar') { vs.forEach((o) => { if (o._pagar !== (a === 'marcar')) { o._pagar = a === 'marcar'; o._sucio = true; } }); pintar(); return marcarSucio(); }
    });
    iniciar();
  };
})();
