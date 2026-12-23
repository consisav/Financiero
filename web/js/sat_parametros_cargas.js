// Integraciones SAT · Catálogos · Parámetros · Parámetros de cargas (script 580): reglas de la Carga Facturas SAT
// de compras por empresa, en tres bloques que caben en una pantalla:
//   · Destino de las facturas cargadas: compras directas o caja chica (y la caja). La carga lo propone en cada carga nueva.
//   · Alcance: si aplica a las sucursales (empresas de la organización sin parámetros propios) y si se consulta la
//     transacción contable para proponer las cuentas.
//   · Cuentas contables que aplican cuando la transacción, la caja o el proveedor no traen la suya.
(function () {
  const { esc } = window.UI;
  const CAMPOS = ['destino', 'caja_id', 'aplica_sucursales', 'consultar_transaccion', 'transaccion_id', 'cuenta_gasto_id', 'cuenta_iva_id',
    'cuenta_otros_impuestos_id', 'cuenta_proveedores_id', 'cuenta_caja_id', 'centro_costo_id', 'aplica_varias_cuentas', 'varias_cuentas_alcance'];
  const CUENTAS = [
    ['cuenta_gasto_id', 'Gasto / compra (subtotal)', 'Débito por la base de la factura.'],
    ['cuenta_iva_id', 'IVA crédito fiscal', 'Débito por el IVA de la factura.'],
    ['cuenta_otros_impuestos_id', 'IDP / otros impuestos', 'Petróleo, timbre, bomberos, tasa municipal y demás impuestos sin IVA.'],
    ['cuenta_proveedores_id', 'Proveedores (compras directas)', 'Crédito por el total cuando la factura va a compras.', 'COMPRAS'],
    ['cuenta_caja_id', 'Caja chica (crédito)', 'Crédito por el total cuando la caja no tiene cuenta propia.', 'CAJA_CHICA']
  ];
  const BASE = { destino: 'COMPRAS', caja_id: null, aplica_sucursales: false, consultar_transaccion: true, transaccion_id: null, cuenta_gasto_id: null,
    cuenta_iva_id: null, cuenta_otros_impuestos_id: null, cuenta_proveedores_id: null, cuenta_caja_id: null, centro_costo_id: null, aplica_varias_cuentas: false, varias_cuentas_alcance: 'EMPRESA' };

  async function todas(consulta) {
    const filas = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await consulta().range(i, i + 999);
      if (error) return filas;
      filas.push(...(data || []));
      if (!data || data.length < 1000) return filas;
    }
  }

  let elegida = null;
  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS['sat-parametros-cargas'] = async function (cont) {
    const sb = window.FIN.sb;
    const yo = window.FIN.perfil();
    const ed = window.FIN.puedeEditarCatalogos();
    cont.innerHTML = '<section class="panel pcg"><p class="vacio">Cargando…</p></section>';
    const panel = cont.querySelector('.pcg');
    if (!yo.localidad_id) { panel.innerHTML = '<p class="vacio">Conéctate a una empresa para ver sus parámetros.</p>'; return; }

    const [o, l] = await Promise.all([
      sb.from('organizaciones').select('id, codigo, nombre').eq('activo', true).order('codigo'),
      sb.from('localidades').select('id, codigo, nombre_comercial, organizacion_id').eq('activo', true).order('organizacion_id').order('correlativo')
    ]);
    let empresas = l.data || [];
    const permitidas = window.FIN.empresas && window.FIN.empresas();
    if (permitidas) { const ids = new Set(permitidas.map((x) => x.id)); empresas = empresas.filter((x) => ids.has(x.id)); }
    const orgs = (o.data || []).filter((x) => empresas.some((y) => y.organizacion_id === x.id));
    if (!empresas.some((x) => x.id === elegida)) elegida = empresas.some((x) => x.id === yo.localidad_id) ? yo.localidad_id : empresas[0]?.id || null;
    if (!elegida) { panel.innerHTML = '<p class="vacio">No tienes acceso a ninguna empresa.</p>'; return; }

    let emp = null, guardado = null, heredado = null, variasGrupo = null, datos = { ...BASE }, cajasCargas = null, cajas = [], transacciones = [], cuentas = [], centros = [];
    async function cargar() {
      emp = empresas.find((x) => x.id === elegida);
      emp.org = orgs.find((x) => x.id === emp.organizacion_id);
      const [p, k, t, kc, kk] = await Promise.all([
        sb.from('parametros_cargas').select('*').eq('localidad_id', elegida).maybeSingle(),
        sb.from('cajas_chicas').select('id, codigo, nombre, activa').eq('localidad_id', elegida).order('codigo'),
        sb.from('transacciones_contables').select('id, numero, descripcion, modulo, estado').eq('localidad_id', elegida).order('numero'),
        sb.from('catalogos_cuentas').select('id').eq('localidad_id', elegida).eq('activo', true).order('version', { ascending: false }).limit(1),
        sb.from('catalogos_centros').select('id').eq('localidad_id', elegida).eq('activo', true).order('version', { ascending: false }).limit(1)
      ]);
      if (p.error) {
        panel.innerHTML = `<p class="vacio">${/parametros_cargas|schema cache|does not exist/.test(p.error.message) ? 'Falta ejecutar en Supabase el script <b>580_parametros_de_cargas.sql</b>.' : esc(p.error.message)}</p>`;
        return false;
      }
      cajas = (k.data || []).filter((x) => x.activa !== false);
      transacciones = (t.data || []).filter((x) => x.estado !== 'INACTIVO');
      const cat = kc.data?.[0]?.id, catC = kk.data?.[0]?.id;
      const [cs, ce] = await Promise.all([
        cat ? todas(() => sb.from('cuentas').select('id, codigo, nombre, cuenta_mayor_id, vigente').eq('catalogo_id', cat).order('codigo')) : [],
        catC ? todas(() => sb.from('centros_costo').select('id, codigo, nombre, centro_mayor_id, vigente').eq('catalogo_id', catC).order('codigo')) : []
      ]);
      const padres = new Set(cs.map((x) => x.cuenta_mayor_id).filter(Boolean));
      cuentas = cs.filter((x) => !padres.has(x.id) && x.vigente !== false);
      const padresC = new Set(ce.map((x) => x.centro_mayor_id).filter(Boolean));
      centros = ce.filter((x) => !padresC.has(x.id) && x.vigente !== false);
      guardado = p.data || null;
      heredado = null; variasGrupo = null;
      // Parámetros efectivos: los heredados de otra empresa y el grupo que activa varias cuentas (script 584).
      const [h, cc] = await Promise.all([sb.rpc('parametros_carga_de', { p_loc: elegida }), sb.rpc('cargas_sat_por_caja', { p_loc: elegida })]);
      // Cajas chicas con cargas aplicadas (script 587), agrupadas por caja.
      cajasCargas = null;
      if (!cc.error) { const m = new Map(); (cc.data || []).forEach((x) => { const g = m.get(x.caja_id) || { id: x.caja_id, codigo: x.caja, nombre: x.caja_nombre, cargas: 0, facturas: 0, total: 0 }; g.cargas++; g.facturas += x.facturas; g.total += Number(x.total || 0); m.set(x.caja_id, g); }); cajasCargas = [...m.values()]; }
      if (!h.error && h.data?.varias_cuentas && h.data.varias_cuentas_de && h.data.varias_cuentas_de !== elegida) variasGrupo = empresas.find((x) => x.id === h.data.varias_cuentas_de) || { codigo: '', nombre_comercial: 'otra empresa del grupo' };
      if (!guardado) {
        if (!h.error && h.data?.localidad_id && h.data.localidad_id !== elegida) heredado = empresas.find((x) => x.id === h.data.localidad_id) || { codigo: '', nombre_comercial: 'otra empresa de la organización' };
      }
      datos = { ...BASE, ...(guardado || {}) };
      return true;
    }

    const cambios = () => CAMPOS.some((k) => String(datos[k] ?? '') !== String((guardado || BASE)[k] ?? ''));
    const dis = ed ? '' : 'disabled';
    const cuentaTxt = (id) => { const c = cuentas.find((x) => x.id === id); return c ? `${c.codigo} · ${c.nombre}` : ''; };
    const interruptor = (k, et, ayuda) => `
      <label class="pcg-fila pcg-sw" title="${esc(ayuda)}"><span>${et}<small>${ayuda}</small></span>
        <span class="modal-interruptor"><input type="checkbox" data-k="${k}" ${datos[k] ? 'checked' : ''} ${dis}><span class="pista" aria-hidden="true"></span></span></label>`;
    const opcTx = () => {
      const esCompras = (x) => /COMP|GAST|CAJA/i.test(`${x.modulo || ''} ${x.descripcion || ''}`);
      const fila = (x) => `<option value="${x.id}" ${x.id === datos.transaccion_id ? 'selected' : ''}>${esc(x.descripcion)} · ${x.numero}</option>`;
      const orden = transacciones.slice().sort((a, b) => String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es'));
      const c = orden.filter(esCompras), r = orden.filter((x) => !esCompras(x));
      return '<option value="">— La del proveedor o la de Parámetros de compras —</option>'
        + (c.length ? `<optgroup label="Compras y gastos">${c.map(fila).join('')}</optgroup>` : '')
        + (r.length ? `<optgroup label="${c.length ? 'Otras transacciones' : 'Transacciones de la empresa'}">${r.map(fila).join('')}</optgroup>` : '');
    };

    function pintar() {
      const quien = guardado?.modificado_por_nombre || guardado?.creado_por_nombre;
      const cuando = guardado?.modificado_en || guardado?.creado_en;
      const caja = datos.destino === 'CAJA_CHICA';
      panel.innerHTML = `
        <header class="pcm-cab">
          <span class="tk-icono"><i class="ti ti-file-import" aria-hidden="true"></i></span>
          <div class="pcm-titulo"><small>Integraciones SAT · Catálogos · Parámetros</small><h2>Parámetros de cargas</h2></div>
          <label class="pcm-empresa"><span>Empresa</span>
            ${empresas.length > 1 ? `<select data-empresa aria-label="Empresa">${orgs.map((g) => `<optgroup label="${esc(`${g.codigo} · ${g.nombre}`)}">${empresas.filter((x) => x.organizacion_id === g.id).map((x) =>
              `<option value="${x.id}" ${x.id === elegida ? 'selected' : ''}>${esc(x.codigo)} · ${esc(x.nombre_comercial)}</option>`).join('')}</optgroup>`).join('')}</select>`
              : `<b>${esc(`${emp.codigo} · ${emp.nombre_comercial}`)}</b>`}
            <small>${esc(emp.org ? `${emp.org.codigo} · ${emp.org.nombre}` : '')}${emp.id === yo.localidad_id ? ' · empresa conectada' : ''}</small></label>
          <div class="pcm-acciones">
            <span class="pcm-estado ${cambios() ? 'pendientes' : ''}">${cambios() ? 'Cambios sin guardar' : guardado ? `Guardado${quien ? ` por ${esc(quien)}` : ''}${cuando ? ` · ${window.UI.fecha(cuando).slice(0, 10)}` : ''}` : 'Sin parámetros todavía'}</span>
            ${ed ? `<button type="button" class="boton secundario-sm" data-accion="descartar" ${cambios() ? '' : 'disabled'}>Descartar</button>
              <button type="button" class="boton primario-sm" data-accion="guardar" ${cambios() ? '' : 'disabled'}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>` : ''}
          </div>
        </header>
        <p class="modal-error pcm-error" role="alert"></p>
        ${heredado && !guardado ? `<p class="pcg-aviso"><i class="ti ti-info-circle" aria-hidden="true"></i> Esta empresa no tiene parámetros propios: hoy usa los de <b>${esc(`${heredado.codigo} · ${heredado.nombre_comercial}`)}</b> (aplica a sucursales). Si guardas aquí, tendrá los suyos.</p>` : ''}
        <div class="pcg-grid">
          <section class="pg-b">
            <h3><i class="ti ti-arrows-split-2" aria-hidden="true"></i> Destino de las facturas cargadas</h3>
            <p class="pcg-ayuda">Las facturas de cada carga nueva se registran en:</p>
            <div class="pg-seg pcg-seg" role="radiogroup" aria-label="Destino de las facturas cargadas">
              <label><input type="radio" name="pcg-destino" data-k="destino" value="COMPRAS" ${!caja ? 'checked' : ''} ${dis}><b><i class="ti ti-shopping-cart" aria-hidden="true"></i> Compras directas</b></label>
              <label><input type="radio" name="pcg-destino" data-k="destino" value="CAJA_CHICA" ${caja ? 'checked' : ''} ${dis}><b><i class="ti ti-cash" aria-hidden="true"></i> Caja chica</b></label>
            </div>
            ${caja ? `<label class="campo pcg-campo"><span>Caja chica</span><select data-k="caja_id" ${dis}><option value="">— Se elige en cada carga —</option>${cajas.map((x) =>
              `<option value="${x.id}" ${x.id === datos.caja_id ? 'selected' : ''}>${esc(String(x.codigo ?? ''))} · ${esc(x.nombre)}</option>`).join('')}</select></label>
              <p class="pcg-nota">La subcaja (período) se elige en cada carga. ${cajas.length ? '' : 'La empresa no tiene cajas chicas activas.'}</p>`
              : '<p class="pcg-nota">Cada factura se registra como compra con su cuenta por pagar.</p>'}
            ${cajasCargas ? `<div class="pcg-cajas"><span class="pcg-cajas-t"><i class="ti ti-history" aria-hidden="true"></i> Cajas chicas con cargas aplicadas <small>${cajasCargas.length}</small></span>
              ${cajasCargas.length ? cajasCargas.map((g) => `<a class="pcg-caja" href="#/caja-bancos/definicion-cajas" data-accion="ver-caja" data-caja="${g.id}" title="Ver la definición de la caja y sus cargas">
                <b>Caja ${esc(String(g.codigo))} · ${esc(g.nombre || '')}</b><small>${g.cargas} ${g.cargas === 1 ? 'carga' : 'cargas'} · ${g.facturas} fact. · Q ${Number(g.total).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</small><i class="ti ti-chevron-right" aria-hidden="true"></i></a>`).join('')
                : '<p class="pcg-nota">Ninguna carga de la empresa tiene facturas en una caja chica.</p>'}</div>` : ''}
          </section>
          <section class="pg-b">
            <h3><i class="ti ti-adjustments" aria-hidden="true"></i> Alcance</h3>
            ${interruptor('aplica_sucursales', 'Aplica a sucursales', 'Las demás empresas de la organización sin parámetros propios usan estos.')}
            ${interruptor('aplica_varias_cuentas', 'Aplica varias cuentas contables', 'En la carga a caja chica, cada factura reparte el gasto en varias cuentas (gasto 2, 3, 4 y diferencia).')}
            ${datos.aplica_varias_cuentas ? `<div class="pcg-alc"><span>Aplica a</span><div class="pg-seg pcg-seg pcg-seg-sm" role="radiogroup" aria-label="Alcance de varias cuentas contables">
              <label title="Solo la empresa que se está definiendo"><input type="radio" name="pcg-varias" data-k="varias_cuentas_alcance" value="EMPRESA" ${datos.varias_cuentas_alcance !== 'GRUPO' ? 'checked' : ''} ${dis}><b><i class="ti ti-building" aria-hidden="true"></i> Esta empresa</b></label>
              <label title="Todas las empresas de la organización, tengan o no parámetros propios"><input type="radio" name="pcg-varias" data-k="varias_cuentas_alcance" value="GRUPO" ${datos.varias_cuentas_alcance === 'GRUPO' ? 'checked' : ''} ${dis}><b><i class="ti ti-building-community" aria-hidden="true"></i> Todo el grupo corporativo</b></label>
            </div></div>` : variasGrupo ? `<p class="pcg-nota pcg-grupo"><i class="ti ti-info-circle" aria-hidden="true"></i> Ya aplica a esta empresa por el grupo corporativo (parámetros de ${esc(`${variasGrupo.codigo || ''} ${variasGrupo.nombre_comercial || ''}`.trim())}).</p>` : ''}
            ${interruptor('consultar_transaccion', 'Consultar la transacción contable', 'La transacción propone las cuentas; si está apagado, solo se usan las cuentas de la derecha.')}
            <label class="campo pcg-campo"><span>Transacción</span><select data-k="transaccion_id" ${dis || (datos.consultar_transaccion ? '' : 'disabled')}>${opcTx()}</select></label>
            <p class="pcg-nota">Orden: la transacción del proveedor, esta, la de la caja y la de Parámetros de compras.</p>
          </section>
          <section class="pg-b">
            <h3><i class="ti ti-report-money" aria-hidden="true"></i> Cuentas contables que aplican</h3>
            ${CUENTAS.map(([k, et, ayuda, solo]) => `
              <label class="pcg-fila pcg-cta ${solo && solo !== datos.destino ? 'pcg-tenue' : ''}" title="${esc(ayuda)}"><span>${et}</span>
                <span class="pcg-in"><input type="text" data-cta="${k}" value="${esc(cuentaTxt(datos[k]))}" placeholder="Código o nombre de la cuenta" ${dis}></span></label>`).join('')}
            <label class="pcg-fila pcg-cta"><span>Centro de costo</span>
              <select data-k="centro_costo_id" ${dis}><option value="">— Sin centro —</option>${centros.map((x) => `<option value="${x.id}" ${x.id === datos.centro_costo_id ? 'selected' : ''}>${esc(x.codigo)} · ${esc(x.nombre)}</option>`).join('')}</select></label>
            <p class="pcg-nota">${cuentas.length ? 'Se usan cuando la transacción, la caja o el proveedor no traen la suya.' : 'La empresa no tiene catálogo de cuentas activo.'}</p>
          </section>
        </div>`;
      panel.querySelectorAll('[data-cta]').forEach((inp) => window.UI.autocompletar(inp, () => cuentas.map((c) => ({ valor: `${c.codigo} · ${c.nombre}`, texto: `${c.codigo} · ${c.nombre}` }))));
    }

    const estadoBotones = () => {
      const c = cambios();
      panel.querySelectorAll('[data-accion=guardar], [data-accion=descartar]').forEach((b) => { b.disabled = !c; });
      const e = panel.querySelector('.pcm-estado');
      if (e && c) { e.textContent = 'Cambios sin guardar'; e.classList.add('pendientes'); }
    };

    panel.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.matches('[data-empresa]')) {
        if (cambios() && !confirm('Hay cambios sin guardar en esta empresa. ¿Cambiar de empresa y descartarlos?')) { t.value = String(elegida); return; }
        elegida = Number(t.value);
        if (await cargar()) pintar();
        return;
      }
      const err = panel.querySelector('.pcm-error');
      if (t.dataset.cta) {
        const v = t.value.trim();
        const cod = v.split(' · ')[0].trim();
        const c = cuentas.find((x) => x.codigo === cod) || cuentas.find((x) => `${x.codigo} · ${x.nombre}` === v);
        if (v && !c) { err.textContent = `«${v}» no es una cuenta de movimiento del catálogo de la empresa.`; t.value = cuentaTxt(datos[t.dataset.cta]); return; }
        err.textContent = '';
        datos[t.dataset.cta] = c ? c.id : null;
        t.value = cuentaTxt(datos[t.dataset.cta]);
        return estadoBotones();
      }
      const k = t.dataset.k;
      if (!k) return;
      if (t.type === 'checkbox') datos[k] = t.checked;
      else if (k === 'destino' || k === 'varias_cuentas_alcance') datos[k] = t.value;
      else datos[k] = t.value === '' ? null : Number(t.value);
      if (k === 'destino' || k === 'consultar_transaccion' || k === 'aplica_varias_cuentas') return pintar();
      estadoBotones();
    });
    panel.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-accion]');
      if (!a) return;
      if (a.dataset.accion === 'ver-caja') {
        // Abre Definición de Cajas en esta empresa con la caja elegida.
        try { sessionStorage.setItem('fin.caja', a.dataset.caja); } catch { /* sin almacenamiento */ }
        const s = window.BANCOS?.seleccion; if (s) { s.loc = elegida; s.org = emp?.organizacion_id || s.org; }
        return;
      }
      if (a.dataset.accion === 'descartar') { datos = { ...BASE, ...(guardado || {}) }; panel.querySelector('.pcm-error').textContent = ''; pintar(); return; }
      if (a.dataset.accion !== 'guardar') return;
      const err = panel.querySelector('.pcm-error');
      err.textContent = '';
      a.disabled = true;
      const fila = { localidad_id: elegida, organizacion_id: emp.organizacion_id, ...Object.fromEntries(CAMPOS.map((k) => [k, datos[k] ?? null])) };
      if (fila.destino !== 'CAJA_CHICA') fila.caja_id = null;
      const res = guardado
        ? await sb.from('parametros_cargas').update(fila).eq('id', guardado.id).select().single()
        : await sb.from('parametros_cargas').insert(fila).select().single();
      if (res.error) { a.disabled = false; err.textContent = /varias_cuentas_alcance/.test(res.error.message) ? 'Falta ejecutar en Supabase el script 584_varias_cuentas_alcance.sql.' : /aplica_varias_cuentas/.test(res.error.message) ? 'Falta ejecutar en Supabase el script 583_carga_sat_varias_cuentas.sql.' : window.UI.traducirError(res.error); return; }
      guardado = res.data;
      heredado = null;
      datos = { ...BASE, ...guardado };
      pintar();
      window.FIN.aviso('Parámetros de cargas guardados');
    });

    if (await cargar()) pintar();
  };
})();
