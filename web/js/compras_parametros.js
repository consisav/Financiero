// Compras · Catálogos · Generales · Parámetros módulo (script 101, diseño A): parámetros del módulo de
// compras de la empresa conectada, en tres bloques: encargados (compras, pedidos y facturación, cada uno
// con su usuario del sistema), inventario y ventas (quién recibe los traslados y la transacción principal
// de ventas) y avisos por correo (orden cotizada y orden autorizada). Una fila por empresa.
// Selector de empresa por organización: el Super Administrador Global ve todas; los demás, las empresas
// a las que tienen acceso (empieza en la empresa conectada).
(function () {
  const { esc } = window.UI;
  const ENCARGADOS = [
    { k: 'compras', t: 'Compras', ayuda: 'Responsable de las compras y de firmar las órdenes.' },
    { k: 'pedidos', t: 'Pedidos', ayuda: 'Responsable de las solicitudes y pedidos.' },
    { k: 'facturacion', t: 'Facturación', ayuda: 'Responsable de recibir y registrar las facturas.' }
  ];
  const CAMPOS = ['encargado_compras', 'usuario_compras_id', 'encargado_pedidos', 'usuario_pedidos_id', 'encargado_facturacion', 'usuario_facturacion_id',
    'recibe_traslados', 'transaccion_ventas_id', 'transaccion_compras_id', 'avisos_cotizado', 'avisos_autorizado'];
  const correoValido = (c) => /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/.test(c);

  let elegida = null, seccion = 'GENERAL';
  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS['parametros-compras'] = async function (cont) {
    const sb = window.FIN.sb;
    const yo = window.FIN.perfil();
    const ed = window.FIN.puedeEditarCatalogos();
    cont.innerHTML = '<section class="panel pcm"><p class="vacio">Cargando…</p></section>';
    const panel = cont.querySelector('.pcm');
    if (!yo.localidad_id) { panel.innerHTML = '<p class="vacio">Conéctate a una empresa para ver sus parámetros.</p>'; return; }

    // Empresas visibles (la regla de empresa conectada de app.js ya limita a quien no es el Global).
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

    const vacio = Object.fromEntries(CAMPOS.map((k) => [k, null]));
    let emp = null, usuarios = [], transacciones = [], guardado = null, datos = { ...vacio };
    // Etiquetas (script 612): giro, precio y formato de cada etiqueta de la empresa. et: lo que se ve; etG: lo guardado.
    const E = window.ETIQUETAS; let et = null, etG = '', etFila = null, etFalta = false, precios = [];
    const etTxt = () => JSON.stringify({ g: et.giro, p: et.tipo_precio_id, f: et.formatos });
    const cambiosEt = () => !etFalta && etTxt() !== etG;
    async function cargarEt() {
      const [p, t] = await Promise.all([E.parametros(elegida), sb.from('tipos_precio').select('id, codigo, nombre, activo').eq('localidad_id', elegida).order('codigo')]);
      et = { giro: p.giro, tipo_precio_id: p.tipo_precio_id, formatos: p.formatos }; etFila = p.fila; etFalta = p.falta; precios = (t.data || []).filter((x) => x.activo !== false || x.id === p.tipo_precio_id); etG = etTxt();
    }
    async function cargar() {
      emp = empresas.find((x) => x.id === elegida);
      emp.org = orgs.find((x) => x.id === emp.organizacion_id);
      const [p, u, t] = await Promise.all([
        sb.from('parametros_compras').select('*').eq('localidad_id', elegida).maybeSingle(),
        sb.from('perfiles').select('id, usuario, nombre, activo').eq('organizacion_id', emp.organizacion_id).order('usuario', { nullsFirst: false }),
        sb.from('transacciones_contables').select('id, numero, descripcion, modulo, estado').eq('localidad_id', elegida).order('numero')
      ]);
      if (p.error) {
        panel.innerHTML = `<p class="vacio">${/parametros_compras|schema cache|does not exist/.test(p.error.message) ? 'Falta instalar en Supabase el script <b>20261106000101_compras_generales_parametros.sql</b>.' : esc(p.error.message)}</p>`;
        return false;
      }
      usuarios = (u.data || []).filter((x) => x.activo !== false);
      transacciones = (t.data || []).filter((x) => x.estado !== 'INACTIVO');
      guardado = p.data || null;
      datos = { ...vacio, ...(guardado || {}) };
      await cargarEt();
      return true;
    }

    const valorDe = (k) => datos[k] ?? '';
    const cambiosGen = () => CAMPOS.some((k) => String(valorDe(k)) !== String((guardado || vacio)[k] ?? ''));
    const cambios = () => cambiosGen() || cambiosEt();
    const enSeccion = () => (seccion === 'ETIQUETAS' ? etFila : guardado);
    // Lo que resulta de «Por hoja» con la medida: columnas y filas, tope y aviso si lo escrito no cabía.
    let etTope = {};
    const hojaEt = (t, f, c) => (etTope[t] ? `<b class="etq-ojo">No caben ${etTope[t]} de ${f.ancho} × ${f.alto} mm: el máximo es ${c.max}.</b>` : `${c.c} × ${c.r} en la hoja · caben hasta ${c.max}${c.n > c.normal ? ' · con menos separación' : ''}`);
    // «Por hoja» nunca pasa de lo que admite la medida: se baja al tope y se avisa. La cantidad normal no se guarda (sigue a la medida).
    function ajustarHoja(t, tj, k) {
      const f = et.formatos[t], c = E.cabida(f), p = Number(f.por_hoja) || 0; etTope[t] = p > c.max ? p : 0;
      if (p > c.max) f.por_hoja = c.max; if (Number(f.por_hoja) === c.normal) delete f.por_hoja;
      const i = tj.querySelector('[data-ef=por_hoja]'), x = tj.querySelector('[data-hoja]'); if (!i) return;
      i.max = c.max; i.title = `Caben hasta ${c.max} de ${f.ancho} × ${f.alto} mm en una hoja carta`; if (k !== 'por_hoja') i.value = c.n; x.innerHTML = hojaEt(t, f, c);
    }
    // Tarjeta de cada etiqueta: muestra a escala, medida, papel y datos.
    function tarjetaEt(t) {
      const f = et.formatos[t], x = E.TIPOS[t], est = E.MEDIDAS.some(([a, b]) => a === Number(f.ancho) && b === Number(f.alto)), dE = ed && !etFalta ? '' : 'disabled', c = E.cabida(f);
      return `<section class="pcm-bloque pcm-et" data-et="${t}"><h3><i class="ti ${x.icono}" aria-hidden="true"></i> ${x.t}</h3><p class="pcm-ayuda">${x.ayuda}</p>
        <div class="etq-lienzo"><div data-muestra></div></div><p class="etq-ojo" data-estrecha></p>
        <div class="pcm-et-m"><label class="campo"><span>Medida (mm)</span><select data-ef="medida" ${dE}>${E.MEDIDAS.map(([a, b]) => `<option value="${a}x${b}" ${a === Number(f.ancho) && b === Number(f.alto) ? 'selected' : ''}>${a} × ${b}</option>`).join('')}<option value="" ${est ? '' : 'selected'}>Otra medida</option></select></label>
          <label class="campo"><span>Ancho</span><input type="number" min="25" max="200" data-ef="ancho" value="${f.ancho}" ${dE}></label><label class="campo"><span>Alto</span><input type="number" min="20" max="250" data-ef="alto" value="${f.alto}" ${dE}></label>
          <label class="campo"><span>Papel</span><select data-ef="papel" ${dE}><option value="ROLLO" ${f.papel === 'ROLLO' ? 'selected' : ''}>Rollo</option><option value="CARTA" ${f.papel === 'CARTA' ? 'selected' : ''}>Carta</option></select></label>
          ${f.papel === 'ROLLO' ? `<label class="campo"><span>Por fila</span><select data-ef="columnas" ${dE}>${[1, 2, 3, 4].map((n) => `<option ${n === Number(f.columnas) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : `<label class="campo"><span>Por hoja</span><input type="number" min="1" max="${c.max}" data-ef="por_hoja" value="${c.n}" title="${`Caben hasta ${c.max} de ${f.ancho} × ${f.alto} mm en una hoja carta`}" ${dE}></label>`}</div>
        ${f.papel === 'CARTA' ? `<p class="pcm-ayuda pcm-et-h" data-hoja>${hojaEt(t, f, c)}</p>` : ''}
        <div class="pcm-et-d" role="group" aria-label="Datos de la etiqueta">${Object.entries(E.DATOS[t]).map(([k, n]) => `<label><input type="checkbox" data-ed="${k}" ${f.datos.includes(k) ? 'checked' : ''} ${dE}> ${n}</label>`).join('')}</div></section>`;
    }
    function muestraEt(t) {
      const s = panel.querySelector(`[data-et="${t}"]`), x = E.muestra(s.querySelector('[data-muestra]'), t, et.formatos[t], { ...E.ejemplo(t, et.giro), empresa: emp.nombre_comercial }, 330, 190);
      s.querySelector('[data-estrecha]').textContent = x.estrecha ? 'Un código largo queda muy fino en esta medida: usa una etiqueta más ancha.' : '';
    }
    const pintarEt = () => `<div class="pcm-giro"><div><span class="pcm-etq">Giro del negocio</span><small>Al elegirlo se proponen la medida y los datos; después puedes cambiarlos.</small></div>
        <div class="pcm-giros">${Object.entries(E.GIROS).map(([k, g]) => `<button type="button" class="sat-chip ${k === et.giro ? 'on' : ''}" data-giro="${k}" aria-pressed="${k === et.giro}" ${ed && !etFalta ? '' : 'disabled'}>${g.t}</button>`).join('')}</div>
        <label class="campo"><span>Precio que se imprime</span><select data-etp ${ed && !etFalta ? '' : 'disabled'}><option value="">Primer tipo de precio</option>${precios.map((p) => `<option value="${p.id}" ${p.id === et.tipo_precio_id ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label></div>
      ${etFalta ? '<p class="pcm-nota etq-ojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Para guardar las medidas falta ejecutar en Supabase el script 612. Mientras tanto se imprimen con esta propuesta.</p>' : ''}
      <div class="pcm-ets">${Object.keys(E.TIPOS).map(tarjetaEt).join('')}</div>
      <p class="pcm-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Son etiquetas de control interno: no sustituyen la del fabricante ni el registro sanitario. El «Dato del artículo» (talla, conservación, registro…) se escribe en Productos y servicios.</p>`;
    const repintarEt = (foco) => { pintar(); if (foco) panel.querySelector(foco)?.focus(); };
    const opcUsuarios = (sel) => '<option value="">— Sin usuario —</option>' + usuarios.map((x) =>
      `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.usuario || '—')} · ${esc(x.nombre || '')}</option>`).join('');
    // Ventas primero, luego las demás transacciones de la empresa.
    const esVentas = (x) => /VENT|FAC/i.test(`${x.modulo || ''}`);
    const esCompras = (x) => /COMP|GAST|CAJA/i.test(`${x.modulo || ''} ${x.descripcion || ''}`);
    const opcTransacciones = (sel, primero = esVentas, rotulo = 'Ventas') => {
      const fila = (x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.descripcion)} · ${x.numero}</option>`;
      const orden = transacciones.slice().sort((a, b) => String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es'));
      const v = orden.filter(primero), o = orden.filter((x) => !primero(x));
      return '<option value="">— Sin transacción —</option>'
        + (v.length ? `<optgroup label="${rotulo}">${v.map(fila).join('')}</optgroup>` : '')
        + (o.length ? `<optgroup label="${v.length ? 'Otras transacciones' : 'Transacciones de la empresa'}">${o.map(fila).join('')}</optgroup>` : '');
    };
    const dis = ed ? '' : 'disabled';

    function pintar() {
      const g0 = enSeccion(), quien = g0?.modificado_por_nombre || g0?.creado_por_nombre;
      const cuando = g0?.modificado_en || g0?.creado_en;
      panel.innerHTML = `
        <header class="pcm-cab">
          <span class="tk-icono"><i class="ti ti-adjustments" aria-hidden="true"></i></span>
          <div class="pcm-titulo">
            <small>${location.hash.startsWith('#/inventarios/') ? 'Inventarios' : 'Compras'} · Catálogos · Generales</small>
            <h2>${location.hash.startsWith('#/inventarios/') ? 'Parámetros de inventarios y compras' : 'Parámetros del módulo de compras'}</h2>
          </div>
          <label class="pcm-empresa"><span>Empresa</span>
            ${empresas.length > 1 ? `<select data-empresa aria-label="Empresa">${orgs.map((g) => `<optgroup label="${esc(`${g.codigo} · ${g.nombre}`)}">${empresas.filter((x) => x.organizacion_id === g.id).map((x) =>
              `<option value="${x.id}" ${x.id === elegida ? 'selected' : ''}>${esc(x.codigo)} · ${esc(x.nombre_comercial)}</option>`).join('')}</optgroup>`).join('')}</select>`
              : `<b>${esc(`${emp.codigo} · ${emp.nombre_comercial}`)}</b>`}
            <small>${esc(emp.org ? `${emp.org.codigo} · ${emp.org.nombre}` : '')}${emp.id === yo.localidad_id ? ' · empresa conectada' : ''}</small></label>
          <div class="pcm-acciones">
            <span class="pcm-estado ${cambios() ? 'pendientes' : ''}">${cambios() ? 'Cambios sin guardar' : g0 ? `Guardado${quien ? ` por ${esc(quien)}` : ''}${cuando ? ` · ${window.UI.fecha(cuando).slice(0, 10)}` : ''}` : 'Sin parámetros todavía'}</span>
            ${ed ? `<button type="button" class="boton secundario-sm" data-accion="descartar" ${cambios() ? '' : 'disabled'}>Descartar</button>
              <button type="button" class="boton primario-sm" data-accion="guardar" ${cambios() ? '' : 'disabled'}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>` : ''}
          </div>
        </header>
        <p class="modal-error pcm-error" role="alert"></p>
        <div class="pcm-secs" role="tablist" aria-label="Parámetros"><button type="button" role="tab" data-sec="GENERAL" aria-selected="${seccion === 'GENERAL'}"><i class="ti ti-adjustments" aria-hidden="true"></i> Generales</button><button type="button" role="tab" data-sec="ETIQUETAS" aria-selected="${seccion === 'ETIQUETAS'}"><i class="ti ti-barcode" aria-hidden="true"></i> Etiquetas</button></div>
        ${seccion === 'ETIQUETAS' ? pintarEt() : `<div class="pcm-bloques">
          <section class="pcm-bloque">
            <h3><i class="ti ti-user-check" aria-hidden="true"></i> Encargados</h3>
            <p class="pcm-ayuda">Nombre que aparece en los documentos y el usuario del sistema responsable.</p>
            ${ENCARGADOS.map((e) => `
              <div class="pcm-encargado">
                <span class="pcm-etq">${e.t}</span>
                <label class="campo"><span>Encargado de ${e.t.toLowerCase()}</span>
                  <input type="text" data-k="encargado_${e.k}" value="${esc(valorDe(`encargado_${e.k}`))}" maxlength="80" placeholder="Nombre del encargado" ${dis}></label>
                <label class="campo"><span>Usuario</span>
                  <select data-k="usuario_${e.k}_id" ${dis}>${opcUsuarios(datos[`usuario_${e.k}_id`])}</select></label>
                <small>${e.ayuda}</small>
              </div>`).join('')}
          </section>
          <section class="pcm-bloque">
            <h3><i class="ti ti-arrows-exchange" aria-hidden="true"></i> Inventario y ventas</h3>
            <p class="pcm-ayuda">Datos que usan los traslados entre bodegas y la facturación de lo comprado.</p>
            <label class="campo"><span>Recibe traslados</span>
              <input type="text" data-k="recibe_traslados" value="${esc(valorDe('recibe_traslados'))}" maxlength="80" placeholder="Nombre de quien recibe" ${dis}></label>
            <label class="campo"><span>Transacción principal de ventas</span>
              <select data-k="transaccion_ventas_id" ${dis}>${opcTransacciones(datos.transaccion_ventas_id)}</select></label>
            <label class="campo" title="Contabiliza las facturas de la Carga SAT de compras cuyo proveedor no tiene transacción ni compras anteriores"><span>Transacción de compras · Carga SAT</span>
              <select data-k="transaccion_compras_id" ${dis}>${opcTransacciones(datos.transaccion_compras_id, esCompras, 'Compras y gastos')}</select></label>
            <p class="pcm-nota">${transacciones.length ? `${transacciones.length} transacciones contables de la empresa.` : 'La empresa aún no tiene transacciones contables (Contabilidad › Catálogos › Objetos contables).'}</p>
          </section>
          <section class="pcm-bloque">
            <h3><i class="ti ti-mail" aria-hidden="true"></i> Avisos por correo</h3>
            <p class="pcm-ayuda">A quién se avisa cuando una orden de compra cambia de estado. Varios correos, separados por coma.</p>
            <label class="campo"><span>Orden cotizada</span>
              <textarea data-k="avisos_cotizado" rows="3" placeholder="compras@empresa.com, gerencia@empresa.com" ${dis}>${esc(valorDe('avisos_cotizado'))}</textarea></label>
            <label class="campo"><span>Orden autorizada</span>
              <textarea data-k="avisos_autorizado" rows="3" placeholder="bodega@empresa.com" ${dis}>${esc(valorDe('avisos_autorizado'))}</textarea></label>
          </section>
        </div>`}`;
      if (seccion === 'ETIQUETAS') Object.keys(E.TIPOS).forEach(muestraEt);
    }

    const estadoBotones = () => {
      const c = cambios();
      panel.querySelectorAll('[data-accion=guardar], [data-accion=descartar]').forEach((b) => { b.disabled = !c; });
      const e = panel.querySelector('.pcm-estado');
      if (e && c) { e.textContent = 'Cambios sin guardar'; e.classList.add('pendientes'); }
    };

    panel.addEventListener('input', (e) => {
      const tj = e.target.closest('[data-et]');
      if (tj) {
        const t = tj.dataset.et, f = et.formatos[t], k = e.target.dataset.ef, d = e.target.dataset.ed;
        if (d) f.datos = Object.keys(E.DATOS[t]).filter((x) => (x === d ? e.target.checked : f.datos.includes(x)));
        else if (k === 'medida') { if (!e.target.value) return tj.querySelector('[data-ef=ancho]').focus(); [f.ancho, f.alto] = e.target.value.split('x').map(Number); }
        else if (k === 'ancho' || k === 'alto') { const v = Number(e.target.value), [a, b] = k === 'ancho' ? [25, 200] : [20, 250]; e.target.setCustomValidity(v >= a && v <= b ? '' : `De ${a} a ${b} mm`); if (!e.target.reportValidity()) return; f[k] = v; tj.querySelector('[data-ef=medida]').value = E.MEDIDAS.some(([x, y]) => x === Number(f.ancho) && y === Number(f.alto)) ? `${f.ancho}x${f.alto}` : ''; }
        else if (k === 'por_hoja') { const v = Math.floor(Number(e.target.value)); if (e.target.value === '') { delete f.por_hoja; etTope[t] = 0; } else if (!(v >= 1)) { e.target.setCustomValidity('Al menos 1 por hoja'); e.target.reportValidity(); return; } else f.por_hoja = v; e.target.setCustomValidity(''); }
        else if (k === 'columnas') f.columnas = Number(e.target.value); else if (k === 'papel') f.papel = e.target.value;
        if (['medida', 'papel', 'ancho', 'alto', 'por_hoja'].includes(k)) ajustarHoja(t, tj, k);
        if (k === 'medida' || k === 'papel') return repintarEt(`[data-et="${t}"] [data-ef=${k}]`);
        muestraEt(t); return estadoBotones();
      }
      if (e.target.matches('[data-etp]')) { et.tipo_precio_id = Number(e.target.value) || null; return estadoBotones(); }
      const k = e.target.dataset.k;
      if (!k) return;
      datos[k] = e.target.value === '' ? null : /^transaccion_/.test(k) ? Number(e.target.value) : e.target.value;
      // Al elegir el usuario, si el encargado está vacío se llena con su nombre.
      const m = k.match(/^usuario_(\w+)_id$/);
      if (m && e.target.value && !datos[`encargado_${m[1]}`]) {
        const x = usuarios.find((y) => y.id === e.target.value);
        if (x) { datos[`encargado_${m[1]}`] = (x.nombre || '').toUpperCase(); panel.querySelector(`[data-k=encargado_${m[1]}]`).value = datos[`encargado_${m[1]}`]; }
      }
      estadoBotones();
    });
    panel.addEventListener('change', async (e) => {
      if (e.target.dataset.ef === 'por_hoja') { const t = e.target.closest('[data-et]').dataset.et; e.target.value = E.cabida(et.formatos[t]).n; return; }
      if (!e.target.matches('[data-empresa]')) return;
      if (cambios() && !confirm('Hay cambios sin guardar en esta empresa. ¿Cambiar de empresa y descartarlos?')) { e.target.value = String(elegida); return; }
      elegida = Number(e.target.value);
      etTope = {};
      if (await cargar()) pintar();
    });
    panel.addEventListener('click', async (e) => {
      const sc = e.target.closest('[data-sec]'); if (sc) { seccion = sc.dataset.sec; return repintarEt(`[data-sec=${seccion}]`); }
      const gi = e.target.closest('[data-giro]');
      if (gi) { if (gi.dataset.giro === et.giro) return; const p = E.propuesta(gi.dataset.giro); if (cambiosEt() && !confirm('¿Reemplazar las medidas y los datos por la propuesta de este giro?')) return; et = { ...et, giro: gi.dataset.giro, formatos: p }; return repintarEt(`[data-giro=${et.giro}]`); }
      const a = e.target.closest('[data-accion]');
      if (!a) return;
      if (a.dataset.accion === 'descartar') { datos = { ...vacio, ...(guardado || {}) }; const y = JSON.parse(etG); et = { giro: y.g, tipo_precio_id: y.p, formatos: y.f }; etTope = {}; pintar(); return; }
      if (a.dataset.accion !== 'guardar') return;
      const err = panel.querySelector('.pcm-error');
      const malos = ['avisos_cotizado', 'avisos_autorizado'].flatMap((k) => String(datos[k] || '').split(/[,;\s]+/).filter(Boolean).filter((c) => !correoValido(c)));
      if (malos.length) { err.textContent = `Revisa estos correos: ${malos.join(', ')}.`; return; }
      err.textContent = '';
      a.disabled = true;
      if (cambiosEt()) {
        const reg = { localidad_id: elegida, organizacion_id: emp.organizacion_id, giro: et.giro, tipo_precio_id: et.tipo_precio_id, formatos: et.formatos };
        const r = etFila ? await sb.from('parametros_etiquetas').update(reg).eq('id', etFila.id).select().single() : await sb.from('parametros_etiquetas').insert(reg).select().single();
        if (r.error) { a.disabled = false; err.textContent = window.UI.traducirError(r.error); return; }
        etFila = r.data; etG = etTxt();
        if (!cambiosGen()) { pintar(); return window.FIN.aviso('Parámetros guardados'); }
      }
      const fila = { localidad_id: elegida, organizacion_id: emp.organizacion_id, ...Object.fromEntries(CAMPOS.map((k) => [k, datos[k] === '' ? null : datos[k]])) };
      ['avisos_cotizado', 'avisos_autorizado'].forEach((k) => { if (fila[k]) fila[k] = fila[k].split(/[,;\s]+/).filter(Boolean).join(', '); });
      const res = guardado
        ? await sb.from('parametros_compras').update(fila).eq('id', guardado.id).select().single()
        : await sb.from('parametros_compras').insert(fila).select().single();
      if (res.error) { a.disabled = false; err.textContent = /transaccion_compras_id/.test(res.error.message || '') ? 'Falta ejecutar en Supabase el script 536 (contabilización de la Carga SAT con las transacciones).' : window.UI.traducirError(res.error); return; }
      guardado = res.data;
      datos = { ...vacio, ...guardado };
      pintar();
      window.FIN.aviso('Parámetros guardados');
    });

    if (await cargar()) pintar();
  };
})();
