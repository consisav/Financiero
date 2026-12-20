// Importaciones y exportaciones · Catálogos · Parámetros generales por empresa (script 519).
(function () {
  'use strict';
  window.PANTALLAS = window.PANTALLAS || {};
  const { esc } = window.UI;
  const { montar } = window.BANCOS;
  const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const q = (n) => 'Q ' + n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const DEF = {
    imp_gastos_operativos_pct: 0, imp_rentabilidad_pct: 0, imp_descuento_max_pct: 0, imp_rentabilidad_base: 'COSTO',
    imp_metodo_prorrateo: 'VALOR', imp_seguro_presunto_pct: 0,
    exp_gastos_operacion_pct: 0, exp_rentabilidad_pct: 0, exp_incoterm: 'FOB', exp_moneda: 'USD', exp_calificado: false,
    iva_importacion_pct: 12, iva_exportacion_pct: 0, tipo_cambio_fuente: 'BANGUAT', aduana_id: null, decimales_costo: 4
  };
  const pct = (k, t, ayuda, max = 100) => ({ k, t, ayuda, tipo: 'pct', max });
  const sel = (k, t, ops, ayuda) => ({ k, t, ayuda, tipo: 'sel', ops });
  const GRUPOS = [
    { t: 'Importación', i: 'ti-file-import', campos: [
      pct('imp_gastos_operativos_pct', 'Gastos operativos %', 'Sobre el costo liquidado'),
      pct('imp_rentabilidad_pct', 'Rentabilidad %', '', 1000),
      pct('imp_descuento_max_pct', 'Descuento máximo %', 'Tope sobre el precio con rentabilidad'),
      sel('imp_rentabilidad_base', 'Rentabilidad calculada', [['COSTO', 'Sobre el costo'], ['VENTA', 'Sobre la venta']]),
      sel('imp_metodo_prorrateo', 'Prorrateo por defecto', [['VALOR', 'Valor FOB'], ['PESO', 'Peso'], ['CANTIDAD', 'Cantidad']]),
      pct('imp_seguro_presunto_pct', 'Seguro presunto %', 'Si no hay póliza de seguro')
    ] },
    { t: 'Exportación', i: 'ti-file-export', campos: [
      pct('exp_gastos_operacion_pct', 'Gastos de operación %', ''),
      pct('exp_rentabilidad_pct', 'Rentabilidad esperada %', '', 1000),
      sel('exp_incoterm', 'Incoterm por defecto', [['EXW', 'EXW'], ['FCA', 'FCA'], ['FOB', 'FOB'], ['CFR', 'CFR'], ['CIF', 'CIF'], ['CPT', 'CPT'], ['CIP', 'CIP'], ['DAP', 'DAP'], ['DDP', 'DDP']]),
      sel('exp_moneda', 'Moneda por defecto', [['USD', 'USD'], ['GTQ', 'GTQ'], ['EUR', 'EUR']]),
      sel('exp_calificado', 'Exportador calificado', [['false', 'No'], ['true', 'Sí']], 'Decreto 29-89 / 65-89')
    ] },
    { t: 'Guatemala', i: 'ti-flag', campos: [
      pct('iva_importacion_pct', 'IVA importación %', ''),
      pct('iva_exportacion_pct', 'IVA exportación %', 'Exenta, Ley del IVA'),
      sel('tipo_cambio_fuente', 'Tipo de cambio', [['BANGUAT', 'Banguat del día'], ['MANUAL', 'Manual']]),
      { k: 'aduana_id', t: 'Aduana por defecto', tipo: 'aduana' },
      sel('decimales_costo', 'Decimales costo unitario', [['4', '4'], ['2', '2']])
    ] }
  ];
  const CAMPOS = GRUPOS.flatMap((g) => g.campos);

  window.PANTALLAS['com-parametros'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Parámetros de importaciones y exportaciones', icono: 'ti-adjustments', clase: 'bk-movimientos bm-solo cx-rep cp-par', grupo: 'Import. y export. · Catálogos' });
    const { sb } = ctx;
    let p = { ...DEF }, aduanas = [], existe = false, sucio = false, costoSim = 1000;

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      const acciones = ctx.admin ? '<button type="button" class="boton primario-sm" data-cp="guardar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>' : '';
      ctx.filtros('', acciones);
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-adjustments'); return; }
      const [r, a] = await Promise.all([
        sb.from('com_parametros').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle(),
        sb.from('com_aduanas').select('id, codigo, nombre, activo').order('codigo')
      ]);
      if (r.error) {
        ctx.pDet.innerHTML = `<p class="vacio">${/com_parametros/.test(r.error.message || '') ? 'Falta instalar en Supabase el script 519 (parámetros de importaciones y exportaciones).' : esc(window.UI.traducirError(r.error))}</p>`;
        return;
      }
      aduanas = (a.data || []).filter((x) => x.activo !== false);
      existe = !!r.data; p = { ...DEF, ...(r.data || {}) }; sucio = false;
      pintar();
    }

    function control(c) {
      const ro = ctx.admin ? '' : 'disabled';
      const v = p[c.k];
      if (c.tipo === 'pct') return `<input type="number" step="0.01" min="0" max="${c.max}" data-k="${c.k}" value="${num(v)}" ${ro}>`;
      if (c.tipo === 'aduana') return `<select data-k="${c.k}" ${ro}><option value="">—</option>${aduanas.map((x) => `<option value="${x.id}" ${Number(v) === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>`;
      return `<select data-k="${c.k}" ${ro}>${c.ops.map(([val, t]) => `<option value="${val}" ${String(v) === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    }

    function pintar() {
      const loc = ctx.localidad(ctx.sel.loc);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cp-form">
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Parámetros de ${esc(loc ? `${loc.codigo} · ${loc.nombre_comercial || loc.nombre || ''}` : 'la empresa')}. ${existe ? '' : '<b>Aún no se han guardado:</b> se muestran los valores iniciales.'} ${ctx.admin ? '' : 'Solo lectura.'}</p>
        <div class="cp-grupos">${GRUPOS.map((g) => `<section class="cp-card"><h3><i class="ti ${g.i}" aria-hidden="true"></i> ${g.t}</h3>
          ${g.campos.map((c) => `<label class="cp-f"><span>${c.t}${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ''}</span>${control(c)}</label>`).join('')}</section>`).join('')}</div>
        <section class="cp-card cp-sim"><h3><i class="ti ti-calculator" aria-hidden="true"></i> Simulación del precio de un producto importado
          <label class="cp-costo">Costo unitario liquidado <input type="number" step="0.01" min="0" data-cp="costo" value="${costoSim}"></label></h3>
          <div class="cp-res"></div></section>
      </div>`;
      simular();
    }

    function simular() {
      const box = ctx.pDet.querySelector('.cp-res'); if (!box) return;
      const c = num(costoSim), go = num(p.imp_gastos_operativos_pct), re = num(p.imp_rentabilidad_pct), de = num(p.imp_descuento_max_pct);
      const cg = c * (1 + go / 100);
      const precio = p.imp_rentabilidad_base === 'VENTA' ? (re >= 100 ? 0 : cg / (1 - re / 100)) : cg * (1 + re / 100);
      const minimo = precio * (1 - de / 100), ut = minimo - cg;
      const filas = [
        ['Costo unitario liquidado', q(c)],
        [`Costo con gastos operativos (${go} %)`, q(cg)],
        [`Precio sugerido (rentabilidad ${re} % ${p.imp_rentabilidad_base === 'VENTA' ? 'sobre la venta' : 'sobre el costo'})`, precio ? q(precio) : '—', 1],
        [`Precio mínimo (descuento máximo ${de} %)`, precio ? q(minimo) : '—', 1],
        ['Utilidad al precio mínimo', q(ut), 0, ut < 0],
        ['Margen al precio mínimo', minimo ? (ut / minimo * 100).toFixed(1) + ' %' : '—', 0, ut < 0]
      ];
      box.innerHTML = filas.map(([a, b, f, neg]) => `<div class="cp-r${f ? ' cp-fuerte' : ''}${neg ? ' cp-neg' : ''}"><span>${esc(a)}</span><b>${b}</b></div>`).join('')
        + (re >= 100 && p.imp_rentabilidad_base === 'VENTA' ? '<p class="cp-aviso">La rentabilidad sobre la venta debe ser menor de 100 %.</p>' : '')
        + (ut < 0 ? '<p class="cp-aviso">Con este descuento máximo se vende con pérdida.</p>' : '');
    }

    async function guardar() {
      const fila = { localidad_id: ctx.sel.loc, organizacion_id: ctx.localidad(ctx.sel.loc)?.organizacion_id ?? ctx.sel.org };
      for (const c of CAMPOS) fila[c.k] = p[c.k];
      if (fila.imp_rentabilidad_base === 'VENTA' && num(fila.imp_rentabilidad_pct) >= 100) return window.FIN.aviso('La rentabilidad sobre la venta debe ser menor de 100 %.');
      const { error } = await sb.from('com_parametros').upsert(fila, { onConflict: 'localidad_id' });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      existe = true; sucio = false;
      window.FIN.aviso('Parámetros guardados.');
      pintar();
    }

    function leer(el) {
      const k = el.dataset.k; const c = CAMPOS.find((x) => x.k === k); if (!c) return;
      let v = el.value;
      if (c.tipo === 'pct') v = Math.min(c.max, Math.max(0, num(v)));
      else if (c.tipo === 'aduana') v = v ? Number(v) : null;
      else if (k === 'exp_calificado') v = v === 'true';
      else if (k === 'decimales_costo') v = Number(v);
      p[k] = v; sucio = true; simular();
    }

    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e);
      if (cm === 'org' || cm === 'loc') { if (sucio && !confirm('Hay cambios sin guardar. ¿Cambiar de empresa?')) return; return cargar(); }
      if (e.target.dataset.k) leer(e.target);
    });
    cont.addEventListener('input', (e) => {
      if (e.target.dataset.cp === 'costo') { costoSim = num(e.target.value); return simular(); }
      if (e.target.dataset.k && e.target.type === 'number') leer(e.target);
    });
    cont.addEventListener('click', (e) => { if (e.target.closest('[data-cp="guardar"]')) guardar(); });
    iniciar();
  };
})();
