// Nóminas › Registros › Órdenes de trabajo (script 408): la orden del departamento técnico como el talonario en papel.
//   Lista de órdenes a la izquierda (filtros de fecha, estado y búsqueda) y la orden a la derecha, por bloques:
//   encabezado (número, ingreso, entrega, técnicos y estado), datos del cliente, datos del equipo y motivo,
//   descripción del trabajo (problema, horas, tarifa, falla), trabajos realizados, materiales utilizados con su
//   valor (el total se suma solo) y observaciones.
//   «Imprimir PDF» arma la orden en una hoja carta con el logo y los datos de la empresa, el bloque de tarifas,
//   las condiciones, la distribución de copias y las líneas de firma del técnico y del encargado (el cliente).
//   «Configuración» guarda por empresa el teléfono, correo, sitio web, redes, número inicial y esos textos.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { num, q, sum, col, kpi, botonesExp, exportar, empresaDe, nombre, marca, baseNomina } = N;
  window.PANTALLAS = window.PANTALLAS || {};

  const AVISO = 'Falta ejecutar en Supabase el script 408_nominas_ordenes_trabajo.sql (órdenes de trabajo).';
  const err = (e) => (/nom_(ordenes_trabajo|orden_trabajo_materiales|ot_config)/.test(e?.message || '') ? AVISO : window.UI.traducirError(e));
  const MOTIVOS = ['MONTAJE', 'SERVICIO', 'REPARACIÓN', 'GARANTÍA', 'EMERGENCIA'];
  const ESTADOS = ['ABIERTA', 'TERMINADA', 'ENTREGADA', 'ANULADA'];
  const UNIDADES = ['UNIDAD', 'PIEZA', 'JUEGO', 'METRO', 'LITRO', 'GALÓN', 'LIBRA', 'KILO', 'HORA', 'SERVICIO', 'GLOBAL'];
  const nro = (n) => String(n || 0).padStart(6, '0');
  const hora = (t) => String(t || '').slice(0, 5);
  // Textos del talonario: {empresa} se cambia por el nombre de la empresa.
  const TEXTOS = {
    departamento: 'DEPARTAMENTO TÉCNICO',
    tarifas: 'A = Trabajo en la ciudad en horario normal.\nB = Trabajo después de las 6:00 p. m. o trabajos fuera de la ciudad.',
    condiciones: [
      'Pago por medio de transferencia electrónica o cheque a nombre de {empresa}.',
      'Si es montaje, el cliente provee todas las instalaciones de servicios en el punto de montaje.',
      'Nuestros técnicos no deben requerir ningún tipo de bonificación o regalía por servicios prestados.',
      'La empresa no se responsabiliza por trabajos realizados fuera de los que ampara esta orden de trabajo.',
      'Todo trabajo goza de garantía por mano de obra de 5 días después de su realización.',
      'Los repuestos utilizados se cobran adicionalmente al costo de la mano de obra.'].join('\n'),
    copias: 'ORIGINAL: Blanco · Cliente    DUPLICADO: Verde · Contabilidad    TRIPLICADO: Rosado · Archivo'
  };

  window.PANTALLAS['nom-ordenes-trabajo'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Órdenes de trabajo', icono: 'ti-tool', clase: 'bk-movimientos bm-solo cx-rep af-pant ot-pant', grupo: 'Nóminas · Registros' });
    const { sb } = ctx;
    const h = new Date();
    const f = { desde: `${h.getFullYear()}-01-01`, hasta: fmt.hoy(), estado: 'TODOS', buscar: '' };
    // modo: 'ver' | 'nueva' | 'config'. mats: materiales en edición.
    const S = { B: null, ordenes: [], actual: null, modo: 'ver', mats: [], conf: null, empresa: null, ok: true, clientes: [] };

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = S.actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-tool'); return; }
      try { S.B = await baseNomina(ctx); } catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${esc(err(e))}</p>`; return; }
      const [o, c, l, cl] = await Promise.all([
        sb.from('nom_ordenes_trabajo').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }),
        sb.from('nom_ot_config').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle(),
        sb.from('localidades').select('id, codigo, nombre_comercial, logo_ruta, organizacion_id').eq('id', ctx.sel.loc).maybeSingle(),
        // Clientes de la empresa (Facturación/Ventas › Clientes) para elegir el cliente de la orden.
        window.UI.todo(sb.from('clientes').select('id, codigo, documento, nombre, contacto, telefono, direccion, estado').eq('localidad_id', ctx.sel.loc).order('nombre'))]);
      S.clientes = cl.error ? [] : (cl.data || []).filter((x) => x.estado !== 'INACTIVO' && x.estado !== 'BAJA');
      S.ok = !o.error;
      if (o.error) { ctx.filtros(''); ctx.pDet.innerHTML = `<p class="vacio">${esc(err(o.error))}</p>`; return; }
      S.ordenes = o.data || [];
      S.empresa = l.data || null;
      S.conf = c.data || null;
      S.actual = S.ordenes.find((x) => x.id === id) || (S.modo === 'ver' ? S.ordenes[0] || null : null);
      ctx.filtros(`<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label>
        <label class="campo"><span>Estado</span><select name="estado">${['TODOS', ...ESTADOS].map((x) => `<option ${f.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar value="${esc(f.buscar)}" placeholder="No., cliente, equipo, técnico…"></label>`,
        `${ctx.admin ? '<button type="button" class="boton secundario-sm" data-accion="config"><i class="ti ti-settings" aria-hidden="true"></i> Configuración</button><button type="button" class="boton primario-sm" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Nueva orden</button>' : ''}${botonesExp}`);
      if (S.actual && S.modo === 'ver') await cargarMats(S.actual.id); else if (S.modo === 'ver') S.mats = [];
      pintar();
    }
    async function cargarMats(id) {
      const r = await sb.from('nom_orden_trabajo_materiales').select('*').eq('orden_id', id).order('linea');
      S.mats = (r.data || []).map((m) => ({ cantidad: m.cantidad, unidad: m.unidad, descripcion: m.descripcion, valor: m.valor }));
    }

    const emp = (id) => S.B.empleados.find((e) => e.id === id);
    const tecnicos = (o) => [emp(o.tecnico_id), emp(o.tecnico2_id)].filter(Boolean).map(nombre).join(' / ');
    const visibles = () => S.ordenes.filter((o) => (f.estado === 'TODOS' || o.estado === f.estado) && o.fecha_ingreso >= f.desde && o.fecha_ingreso <= f.hasta
      && (!f.buscar || `${o.numero} ${nro(o.numero)} ${o.cliente_nombre} ${o.equipo || ''} ${o.modelo_serie || ''} ${tecnicos(o)}`.toLowerCase().includes(f.buscar.toLowerCase())));
    const nombreEmpresa = () => S.empresa?.nombre_comercial || empresaDe(ctx);
    const conf = () => ({ departamento: TEXTOS.departamento, tarifas: TEXTOS.tarifas, condiciones: TEXTOS.condiciones, copias: TEXTOS.copias, numero_inicial: 1, ...Object.fromEntries(Object.entries(S.conf || {}).filter(([, v]) => v != null && v !== '')) });

    function pintar() {
      const vs = visibles(), vivas = vs.filter((o) => o.estado !== 'ANULADA'), cuenta = (e) => vs.filter((o) => o.estado === e).length;
      // Totales arriba; abajo la lista (con su propio desplazamiento) y la orden completa, ajustadas al alto de la ventana.
      ctx.pDet.innerHTML = `<div class="ot-wrap">
        <div class="ec-kpis ot-kpis">${kpi('Órdenes', vs.length)}${kpi('Abiertas', cuenta('ABIERTA'), 'ec-fin')}${kpi('Terminadas', cuenta('TERMINADA'))}${kpi('Entregadas', cuenta('ENTREGADA'))}${kpi('Anuladas', cuenta('ANULADA'))}${kpi('Total del período', q(sum(vivas.map((o) => num(o.total)))))}</div>
        <div class="ot-cuerpo"><div class="ot-lista pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th>No. · ingreso</th><th>Cliente · equipo</th><th class="num">Total</th></tr></thead><tbody>
        ${vs.map((o) => `<tr data-ot="${o.id}" class="${S.modo === 'ver' && S.actual?.id === o.id ? 'af-sel' : ''} ${o.estado === 'ANULADA' ? 'pc-anulada' : ''}"><td><b class="ot-nro">${nro(o.numero)}</b><small class="texto-suave">${fmt.fechaDia(o.fecha_ingreso)}</small></td><td><b>${esc(o.cliente_nombre)}</b><small class="texto-suave">${esc([o.equipo, o.motivo].filter(Boolean).join(' · '))}</small></td><td class="num">${fmt.monto(o.total)}<small>${marca(o.estado)}</small></td></tr>`).join('')
          || `<tr><td colspan="3" class="tk-vacio">Sin órdenes en el período.${ctx.admin ? ' Presiona «Nueva orden».' : ''}</td></tr>`}
        </tbody></table></div>
        <div class="ot-ficha">${S.modo === 'config' ? formConfig() : S.modo === 'nueva' || S.actual ? formOrden(S.modo === 'nueva' ? null : S.actual) : `<p class="vacio"><i class="ti ti-tool" aria-hidden="true"></i><br>Elige una orden de la lista${ctx.admin ? ' o presiona «Nueva orden»' : ''}.</p>`}</div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      encajar();
    }
    // Alto disponible hasta el borde inferior de la ventana (mínimo 560 px; en pantallas más bajas se desplaza la página).
    function encajar() {
      const w = ctx.pDet.querySelector('.ot-wrap'); if (!w) return;
      w.style.height = `${Math.max(560, Math.floor(window.innerHeight - w.getBoundingClientRect().top - 12))}px`;
      // Lo que aún sobresale de la ventana (márgenes del contenedor) se descuenta para que la página no se desplace.
      const sobra = document.documentElement.scrollHeight - window.innerHeight;
      if (sobra > 0) w.style.height = `${Math.max(560, w.offsetHeight - sobra)}px`;
    }
    const alRedimensionar = () => { if (!cont.isConnected) return window.removeEventListener('resize', alRedimensionar); encajar(); };
    window.addEventListener('resize', alRedimensionar);

    // Técnicos: empleados activos cuya unidad organizacional o puesto dice «técnico» (Técnico, Técnicos, Técnica…).
    // Se conserva el ya asignado aunque no lo sea (órdenes anteriores). En el técnico 2 se excluye el técnico 1.
    const esTecnico = (e) => [S.B.deptos.find((d) => d.id === e.departamento_id)?.nombre, S.B.puestos.find((p) => p.id === e.puesto_id)?.nombre]
      .some((t) => /T[EÉ]CNIC/i.test(String(t || '')));
    function opcTecnicos(actual, excluir) {
      const ok = (e) => e.estado !== 'BAJA' && esTecnico(e);
      const l = S.B.empleados.filter((e) => (ok(e) || e.id === actual) && (!excluir || e.id !== excluir));
      return `<option value="">${l.length ? '—' : 'Sin técnicos (unidad o puesto «Técnico»)'}</option>${l.map((e) => `<option value="${e.id}" ${e.id === actual ? 'selected' : ''}>${e.codigo} · ${esc(nombre(e))}</option>`).join('')}`;
    }

    // ---------- Formulario de la orden ----------
    function formOrden(o) {
      const v = o || { fecha_ingreso: fmt.hoy(), estado: 'ABIERTA', motivo: 'SERVICIO', tarifa: 'A' };
      const bloq = !ctx.admin || v.estado === 'ANULADA' || v.estado === 'ENTREGADA';
      const dis = bloq ? 'disabled' : '';
      const t = (k, l, extra = '', cls = '') => `<label class="campo ${cls}"><span>${l}</span><input name="${k}" value="${esc(String(v[k] ?? ''))}" ${dis} ${extra}></label>`;
      const tecs = (k) => `<select name="${k}" ${dis}>${opcTecnicos(v[k], k === 'tecnico2_id' ? v.tecnico_id : null)}</select>`;
      const chips = (k, xs, tit = {}) => xs.map((m) => `<label class="ot-chip" ${tit[m] ? `title="${tit[m]}"` : ''}><input type="radio" name="${k}" value="${m}" ${v[k] === m ? 'checked' : ''} ${dis}><span>${m.length > 1 ? m.charAt(0) + m.slice(1).toLowerCase() : m}</span></label>`).join('');
      // Lista del cliente: el catálogo de clientes (código y NIT como ayuda) y los nombres usados en órdenes anteriores.
      const delCat = new Set(S.clientes.map((c) => String(c.nombre || '').toUpperCase()));
      const anteriores = [...new Set(S.ordenes.map((x) => x.cliente_nombre))].filter((n) => n && !delCat.has(String(n).toUpperCase())).sort();
      const total = sum(S.mats.map((m) => num(m.valor)));
      return `<form class="ot-form" novalidate>
        <header class="ot-cab">
          <div class="ot-no"><small>Orden de trabajo</small><b>N.º ${o ? nro(o.numero) : 'NUEVA'}</b>${o ? marca(o.estado) : '<span class="ot-nueva">Sin guardar</span>'}</div>
          <label class="campo"><span>Ingreso *</span><input type="date" name="fecha_ingreso" value="${v.fecha_ingreso || ''}" ${dis}></label>
          <label class="campo"><span>Entrega</span><input type="date" name="fecha_entrega" value="${v.fecha_entrega || ''}" ${dis}></label>
          <label class="campo"><span>Técnico 1 *</span>${tecs('tecnico_id')}</label>
          <label class="campo"><span>Técnico 2</span>${tecs('tecnico2_id')}</label>
          <div class="ot-total"><small>Total</small><b data-ot-total>${q(total)}</b></div>
          <div class="ot-acc">${o ? '<button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir PDF</button>' : ''}
            ${bloq ? '' : `<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button><button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>`}</div>
        </header>
        ${v.estado === 'ANULADA' ? `<p class="ot-anulada"><i class="ti ti-ban" aria-hidden="true"></i> Orden anulada${v.motivo_anulacion ? `: ${esc(v.motivo_anulacion)}` : ''}.</p>` : ''}
        <p class="modal-error tk-error" role="alert"></p>
        <div class="ot-g3">
          <section class="ot-sec"><h4><i class="ti ti-building-store" aria-hidden="true"></i> Datos del cliente</h4><div class="ot-g ot-c4">
            ${t('cliente_nombre', 'Nombre de la empresa *', 'list="ot-clientes" autocomplete="off"', 'ot-s3')}<datalist id="ot-clientes">${S.clientes.map((c) => `<option value="${esc(c.nombre)}" label="${esc(`${c.codigo} · ${c.documento === 'CF' ? 'consumidor final' : c.documento ? `NIT ${c.documento}` : 'sin NIT'}`)}">`).join('')}${anteriores.map((n) => `<option value="${esc(n)}" label="órdenes anteriores">`).join('')}</datalist>
            ${t('cliente_nit', 'NIT')}${t('cliente_direccion', 'Dirección', '', 'ot-s2')}${t('cliente_encargado', 'Encargado')}${t('cliente_telefono', 'Teléfono', 'inputmode="tel"')}</div></section>
          <section class="ot-sec"><h4><i class="ti ti-tools" aria-hidden="true"></i> Datos del equipo</h4><div class="ot-g">
            ${t('equipo', 'Equipo y marca')}${t('modelo_serie', 'Modelo y serie')}
            <fieldset class="ot-motivo ot-todo"><legend>Motivo del trabajo</legend>${chips('motivo', MOTIVOS)}</fieldset></div></section>
          <section class="ot-sec"><h4><i class="ti ti-clipboard-text" aria-hidden="true"></i> Descripción del trabajo</h4><div class="ot-g ot-c4 ot-trab">
            ${t('problema', 'Problema reportado', 'title="Problema reportado por el cliente"', 'ot-s2')}${t('detalle_falla', 'Detalle de la falla', '', 'ot-s2')}
            <label class="campo"><span>Hora inicio</span><input type="time" name="hora_inicio" value="${hora(v.hora_inicio)}" ${dis}></label>
            <label class="campo"><span>Hora salida</span><input type="time" name="hora_salida" value="${hora(v.hora_salida)}" ${dis}></label>
            <fieldset class="ot-motivo ot-s2"><legend>Tarifa</legend>${chips('tarifa', ['A', 'B'], { A: 'A: trabajo en la ciudad en horario normal', B: 'B: después de las 6:00 p. m. o fuera de la ciudad' })}</fieldset></div></section>
        </div>
        <div class="ot-g2">
          <section class="ot-sec ot-flex"><h4><i class="ti ti-checklist" aria-hidden="true"></i> Trabajos realizados <small>uno por línea</small></h4>
            <textarea name="trabajos" placeholder="Se desmontó la manguera y el depósito de aceite para limpieza…" aria-label="Trabajos realizados" ${dis}>${esc(v.trabajos || '')}</textarea></section>
          <section class="ot-sec ot-flex"><h4><i class="ti ti-package" aria-hidden="true"></i> Materiales utilizados <small>y mano de obra</small>
            ${bloq ? '' : '<span class="ot-h4-acc"><button type="button" class="boton secundario-sm" data-accion="agregar-mat"><i class="ti ti-plus" aria-hidden="true"></i> Línea</button><button type="button" class="boton secundario-sm" data-accion="mano-obra"><i class="ti ti-hammer" aria-hidden="true"></i> Mano de obra</button></span>'}</h4>
            <div class="ot-mat-caja"><table class="ot-mat"><thead><tr><th class="num">#</th><th class="num">Cantidad</th><th>Unidad</th><th>Descripción</th><th class="num">Valor Q</th>${bloq ? '' : '<th></th>'}</tr></thead>
              <tbody>${S.mats.map((m, i) => `<tr data-m="${i}"><td class="num">${i + 1}</td>
                <td><input type="number" step="any" min="0" class="num" data-mk="cantidad" value="${m.cantidad ?? ''}" aria-label="Cantidad" ${dis}></td>
                <td><input data-mk="unidad" list="ot-unidades" value="${esc(m.unidad || '')}" aria-label="Unidad" ${dis}></td>
                <td><input data-mk="descripcion" value="${esc(m.descripcion || '')}" aria-label="Descripción" ${dis}></td>
                <td><input type="number" step="0.01" min="0" class="num" data-mk="valor" value="${m.valor != null && m.valor !== '' ? num(m.valor).toFixed(2) : ''}" aria-label="Valor" ${dis}></td>
                ${bloq ? '' : '<td><button type="button" class="icono-boton rp-peligro" data-quitar-mat title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button></td>'}</tr>`).join('') || `<tr><td colspan="6" class="tk-vacio">Sin materiales.${bloq ? '' : ' Usa «Línea» o «Mano de obra».'}</td></tr>`}</tbody>
              <tfoot><tr><td colspan="4">Total de la orden</td><td class="num" data-ot-total>${q(total)}</td>${bloq ? '' : '<td></td>'}</tr></tfoot></table></div>
            <datalist id="ot-unidades">${UNIDADES.map((u) => `<option value="${u}">`).join('')}</datalist>
          </section>
        </div>
        <footer class="ot-pie">
          <label class="campo ot-obs"><span>Observaciones</span><input name="observaciones" value="${esc(v.observaciones || '')}" ${dis}></label>
          ${o && ctx.admin ? `<div class="ot-estado">${o.creado_por_nombre ? `<small>Registró ${esc(o.creado_por_nombre)}${o.creado_en ? `<br>${new Date(o.creado_en).toLocaleString('es-GT')}` : ''}</small>` : ''}
            ${o.estado === 'ABIERTA' ? '<button type="button" class="boton secundario-sm" data-accion="terminar"><i class="ti ti-circle-check" aria-hidden="true"></i> Terminar</button>' : ''}
            ${o.estado === 'TERMINADA' ? '<button type="button" class="boton secundario-sm" data-accion="reabrir">Reabrir</button><button type="button" class="boton secundario-sm" data-accion="entregar"><i class="ti ti-truck-delivery" aria-hidden="true"></i> Entregar al cliente</button>' : ''}
            ${o.estado !== 'ANULADA' ? '<button type="button" class="boton secundario-sm rp-peligro" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''}</div>` : ''}
        </footer>
      </form>`;
    }
    function datosOrden(form) {
      const el = form.elements, val = (k) => (el[k]?.value || '').trim();
      const up = (k) => val(k).toUpperCase() || null;
      const radio = (k) => form.querySelector(`[name="${k}"]:checked`)?.value || null;
      const o = {
        fecha_ingreso: val('fecha_ingreso'), fecha_entrega: val('fecha_entrega') || null,
        tecnico_id: Number(val('tecnico_id')) || null, tecnico2_id: Number(val('tecnico2_id')) || null,
        cliente_nombre: up('cliente_nombre'), cliente_direccion: up('cliente_direccion'), cliente_encargado: up('cliente_encargado'), cliente_telefono: val('cliente_telefono') || null, cliente_nit: up('cliente_nit'),
        equipo: up('equipo'), modelo_serie: up('modelo_serie'), motivo: radio('motivo'), tarifa: radio('tarifa'),
        problema: val('problema') || null, detalle_falla: val('detalle_falla') || null, hora_inicio: val('hora_inicio') || null, hora_salida: val('hora_salida') || null,
        trabajos: val('trabajos') || null, observaciones: val('observaciones') || null
      };
      return o;
    }
    function leerOrden(form) {
      const o = datosOrden(form);
      if (!o.fecha_ingreso) return 'Escribe la fecha de ingreso.';
      if (o.fecha_entrega && o.fecha_entrega < o.fecha_ingreso) return 'La fecha de entrega no puede ser anterior a la de ingreso.';
      if (!o.cliente_nombre) return 'Escribe el nombre de la empresa del cliente.';
      if (!o.tecnico_id) return 'Elige el técnico.';
      if (o.tecnico2_id && o.tecnico2_id === o.tecnico_id) return 'El técnico 2 debe ser distinto del técnico 1.';
      const mats = S.mats.filter((m) => String(m.descripcion || '').trim() || num(m.valor) || num(m.cantidad));
      const mal = mats.findIndex((m) => !String(m.descripcion || '').trim());
      if (mal >= 0) return `Escribe la descripción del material de la línea ${mal + 1}.`;
      if (mats.some((m) => num(m.valor) < 0 || num(m.cantidad) < 0)) return 'Las cantidades y valores no pueden ser negativos.';
      return { o, mats };
    }
    async function guardar(form) {
      const msg = form.querySelector('.modal-error'); msg.textContent = '';
      const r0 = leerOrden(form);
      if (typeof r0 === 'string') { msg.textContent = r0; return; }
      const { o, mats } = r0;
      let id = S.modo === 'nueva' ? null : S.actual?.id;
      if (id) {
        const r = await sb.from('nom_ordenes_trabajo').update(o).eq('id', id);
        if (r.error) { msg.textContent = err(r.error); return; }
        const d = await sb.from('nom_orden_trabajo_materiales').delete().eq('orden_id', id);
        if (d.error) { msg.textContent = err(d.error); return; }
      } else {
        const r = await sb.from('nom_ordenes_trabajo').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, ...o }).select('id, numero').single();
        if (r.error) { msg.textContent = err(r.error); return; }
        id = r.data.id;
      }
      if (mats.length) {
        const r = await sb.from('nom_orden_trabajo_materiales').insert(mats.map((m, i) => ({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, orden_id: id, linea: i + 1, cantidad: m.cantidad === '' || m.cantidad == null ? null : num(m.cantidad), unidad: String(m.unidad || '').trim().toUpperCase() || null, descripcion: String(m.descripcion).trim().toUpperCase(), valor: num(m.valor) })));
        if (r.error) { msg.textContent = `La orden se guardó, pero no sus materiales: ${err(r.error)}`; S.modo = 'ver'; return cargar(id); }
      }
      window.FIN.aviso('Orden de trabajo guardada');
      S.modo = 'ver'; cargar(id);
    }

    // ---------- Configuración ----------
    function formConfig() {
      const c = conf();
      const sug = /TECNOALSA/i.test(nombreEmpresa()) && !S.conf ? { telefono: 'PBX: +502 2506-6400', correo: 'info@grupotecnoalsa.com', sitio_web: 'www.tecnoalsa.com.gt' } : {};
      const t = (k, l, ph = '') => `<label class="campo"><span>${l}</span><input name="${k}" value="${esc(String(c[k] ?? sug[k] ?? ''))}" placeholder="${esc(ph)}"></label>`;
      const a = (k, l, filas) => `<label class="campo ot-2"><span>${l}</span><textarea name="${k}" rows="${filas}">${esc(c[k] || '')}</textarea></label>`;
      return `<form class="ot-form ot-conf" novalidate>
        <header class="ot-cab"><div class="ot-no"><small>Órdenes de trabajo</small><b>Configuración</b></div><span></span><span></span><span></span><span></span>
          <div class="ot-acc"><button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button><button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button></div></header>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Datos que se imprimen en la orden de ${esc(nombreEmpresa())}. El logo y el nombre son los de la empresa (Administración › Localidades). En las condiciones, {empresa} se cambia por el nombre de la empresa.</p>
        <p class="modal-error tk-error" role="alert"></p>
        <section class="ot-sec"><h4><i class="ti ti-address-book" aria-hidden="true"></i> Encabezado</h4><div class="ot-g">
          ${t('departamento', 'Título del departamento')}${t('telefono', 'Teléfono / PBX', 'PBX: +502 0000-0000')}${t('correo', 'Correo', 'info@empresa.com')}${t('sitio_web', 'Sitio web', 'www.empresa.com')}${t('redes', 'Redes sociales', '@empresa')}
          <label class="campo"><span>Número inicial</span><input type="number" min="1" step="1" name="numero_inicial" value="${c.numero_inicial || 1}"></label></div>
          <p class="ot-ayuda">Número inicial: para seguir la numeración del talonario en papel (si la última orden en papel fue la 198, escribe 199). Las órdenes nuevas toman el mayor entre este número y la última orden + 1.</p></section>
        <section class="ot-sec"><h4><i class="ti ti-file-text" aria-hidden="true"></i> Textos del pie</h4><div class="ot-g">
          ${a('tarifas', 'Tarifas (una por línea)', 2)}${a('condiciones', 'Condiciones (una por línea; se numeran solas)', 7)}${a('copias', 'Distribución de copias', 1)}</div></section>
      </form>`;
    }
    async function guardarConfig(form) {
      const el = form.elements, v = (k) => (el[k]?.value || '').trim() || null;
      const msg = form.querySelector('.modal-error'); msg.textContent = '';
      const n = Number(v('numero_inicial')) || 1;
      if (n < 1 || !Number.isInteger(n)) { msg.textContent = 'El número inicial debe ser un entero mayor que cero.'; return; }
      const fila = { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, departamento: v('departamento') || TEXTOS.departamento, telefono: v('telefono'), correo: v('correo'), sitio_web: v('sitio_web'), redes: v('redes'), numero_inicial: n, tarifas: v('tarifas'), condiciones: v('condiciones'), copias: v('copias') };
      const r = await sb.from('nom_ot_config').upsert(fila, { onConflict: 'localidad_id' });
      if (r.error) { msg.textContent = err(r.error); return; }
      window.FIN.aviso('Configuración guardada'); S.modo = 'ver'; cargar();
    }

    // ---------- PDF de la orden (hoja carta, para firmar) ----------
    async function pdf(o) {
      await cargarMats(o.id);
      const c = conf(), empresa = nombreEmpresa();
      let logo = S.empresa?.logo_ruta;
      if (!logo) { const r = await sb.from('organizaciones').select('logo_ruta').eq('id', ctx.sel.org).maybeSingle(); logo = r.data?.logo_ruta; }
      const logoUrl = logo ? sb.storage.from('organizaciones').getPublicUrl(logo).data.publicUrl : '';
      const e = (x) => esc(String(x ?? ''));
      const linea = (l, val, cls = '') => `<div class="f ${cls}"><span>${l}</span><b>${e(val)}</b></div>`;
      const chk = (on, l) => `<span class="ck"><i>${on ? '✔' : ''}</i>${l}</span>`;
      const trabajos = String(o.trabajos || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const filasTrab = Math.max(8, trabajos.length);
      const filasMat = Math.max(10, S.mats.length);
      const total = sum(S.mats.map((m) => num(m.valor)));
      const lista = (txt) => String(txt || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const cond = lista(c.condiciones).map((x) => x.replace(/\{empresa\}/gi, empresa));
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden de trabajo ${nro(o.numero)}</title><style>
        @page{size:letter;margin:10mm 11mm}*{box-sizing:border-box}body{font:10px/1.3 Arial,Helvetica,sans-serif;color:#111;margin:0}
        .cab{display:grid;grid-template-columns:1.2fr 1fr 1.1fr;gap:10px;align-items:center;border-bottom:2px solid #1f3a5f;padding-bottom:6px}
        .logo{display:flex;gap:8px;align-items:center}.logo img{max-height:58px;max-width:150px}.logo b{font-size:15px;color:#1f3a5f}
        .cont{font-size:9.5px;text-align:center;color:#333;line-height:1.45}.der{text-align:right}.der h2{margin:0;font-size:13px;letter-spacing:.04em;color:#1f3a5f}
        .der .ot{font-size:11px;margin-top:3px}.der .ot b{color:#c0161d;font-size:20px;letter-spacing:.06em;margin-left:6px}
        .fechas{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #555;margin-top:6px}.fechas div{padding:3px 5px;border-right:1px solid #555}.fechas div:last-child{border-right:0}
        .fechas span,.f span{display:block;font-size:7.5px;color:#555;text-transform:uppercase;letter-spacing:.03em}.fechas b{font-size:10.5px}
        h3{margin:7px 0 3px;font-size:9px;letter-spacing:.06em;color:#fff;background:#1f3a5f;padding:3px 6px;text-transform:uppercase}
        .g{display:grid;gap:0 10px}.g2{grid-template-columns:2fr 1fr 1fr}.g3{grid-template-columns:1fr 1fr}.f{border-bottom:1px solid #999;padding:2px 2px 1px;min-height:22px}.f b{font-weight:normal;font-size:10.5px}
        .ck{display:inline-flex;align-items:center;gap:3px;margin-right:12px;font-size:9.5px}.ck i{display:inline-grid;place-items:center;width:11px;height:11px;border:1px solid #333;font-style:normal;font-size:9px;line-height:1}
        .mot{display:flex;flex-wrap:wrap;align-items:center;padding:4px 2px;border-bottom:1px solid #999}.mot>span:first-child{font-size:7.5px;color:#555;text-transform:uppercase;margin-right:8px}
        table{width:100%;border-collapse:collapse}td,th{border:1px solid #555;padding:2px 5px;height:17px;font-size:10px;vertical-align:top}th{background:#e8edf4;font-size:8px;text-transform:uppercase;letter-spacing:.03em}
        td.n,th.n{text-align:right;white-space:nowrap}td.c,th.c{text-align:center}tfoot td{font-weight:bold;background:#f1f4f9}
        .firmas{display:grid;grid-template-columns:1fr 1fr;gap:50px;margin-top:34px;text-align:center}.firmas div{border-top:1px solid #111;padding-top:3px;font-size:8.5px;text-transform:uppercase}.firmas b{display:block;font-size:10px;text-transform:none;margin-bottom:1px}
        .pie{display:grid;grid-template-columns:1fr 2.2fr;gap:12px;margin-top:10px;font-size:8.3px;color:#222}.pie h4{margin:0 0 2px;font-size:8.5px}.pie ol{margin:0;padding-left:13px}.pie p{margin:0}
        .copias{margin-top:6px;text-align:right;font-size:7.8px;color:#444;border-top:1px dashed #999;padding-top:3px}.anul{color:#c0161d;font-weight:bold;font-size:12px;text-align:center;border:2px solid #c0161d;padding:3px;margin-top:5px}
      </style></head><body>
        <div class="cab"><div class="logo">${logoUrl ? `<img src="${e(logoUrl)}" alt="">` : ''}<b>${e(empresa)}</b></div>
          <div class="cont">${[c.telefono, c.correo, c.sitio_web, c.redes].filter(Boolean).map(e).join('<br>')}</div>
          <div class="der"><h2>${e(c.departamento)}</h2><div class="ot">ORDEN DE TRABAJO <b>N.º ${nro(o.numero)}</b></div></div></div>
        <div class="fechas"><div><span>Ingreso</span><b>${e(fmt.fechaDia(o.fecha_ingreso))}</b></div><div><span>Entrega</span><b>${e(o.fecha_entrega ? fmt.fechaDia(o.fecha_entrega) : '')}</b></div><div><span>Técnico</span><b>${e(nombre(emp(o.tecnico_id)) || '')}</b></div><div><span>Técnico 2</span><b>${e(o.tecnico2_id ? nombre(emp(o.tecnico2_id)) : '')}</b></div></div>
        ${o.estado === 'ANULADA' ? `<div class="anul">ORDEN ANULADA${o.motivo_anulacion ? ` · ${e(o.motivo_anulacion)}` : ''}</div>` : ''}
        <h3>Datos del cliente</h3>
        <div class="g g2">${linea('Nombre de la empresa', o.cliente_nombre)}${linea('Encargado', o.cliente_encargado)}${linea('NIT', o.cliente_nit)}${linea('Dirección', o.cliente_direccion)}${linea('Teléfono', o.cliente_telefono)}<div></div></div>
        <h3>Datos del equipo</h3>
        <div class="g g3">${linea('Nombre y marca del equipo', o.equipo)}${linea('Modelo y serie', o.modelo_serie)}</div>
        <div class="mot"><span>Motivo del trabajo</span>${MOTIVOS.map((m) => chk(o.motivo === m, m.charAt(0) + m.slice(1).toLowerCase())).join('')}</div>
        <h3>Descripción del trabajo</h3>
        <div class="g g3">${linea('Problema reportado por el cliente', o.problema)}${linea('Detalle de la falla', o.detalle_falla)}</div>
        <div class="g g2" style="grid-template-columns:1fr 1fr 1.4fr">${linea('Hora de inicio', hora(o.hora_inicio))}${linea('Hora de salida', hora(o.hora_salida))}<div class="mot" style="border-bottom:1px solid #999"><span>Tarifa</span>${chk(o.tarifa === 'A', 'A')}${chk(o.tarifa === 'B', 'B')}</div></div>
        <h3>Trabajos realizados</h3>
        <table><thead><tr><th class="c" style="width:26px">#</th><th>Descripción</th></tr></thead><tbody>${Array.from({ length: filasTrab }, (_, i) => `<tr><td class="c">${trabajos[i] ? i + 1 : ''}</td><td>${e(trabajos[i] || '')}</td></tr>`).join('')}</tbody></table>
        <h3>Materiales utilizados</h3>
        <table><thead><tr><th class="c" style="width:26px">#</th><th class="n" style="width:62px">Cantidad</th><th style="width:90px">Unidad de medida</th><th>Descripción</th><th class="n" style="width:95px">Contabilidad Q</th></tr></thead>
          <tbody>${Array.from({ length: filasMat }, (_, i) => { const m = S.mats[i]; return `<tr><td class="c">${i + 1}</td><td class="n">${m && m.cantidad != null && m.cantidad !== '' ? e(num(m.cantidad).toLocaleString('es-GT')) : ''}</td><td>${e(m?.unidad || '')}</td><td>${e(m?.descripcion || '')}</td><td class="n">${m ? fmt.monto(m.valor) : ''}</td></tr>`; }).join('')}</tbody>
          <tfoot><tr><td colspan="4" class="n">TOTAL</td><td class="n">Q ${fmt.monto(total)}</td></tr></tfoot></table>
        ${o.observaciones ? `<div class="f" style="margin-top:5px"><span>Observaciones</span><b>${e(o.observaciones)}</b></div>` : ''}
        <div class="firmas"><div><b>${e([emp(o.tecnico_id), emp(o.tecnico2_id)].filter(Boolean).map(nombre).join(' / '))}</b>Nombre y firma del técnico</div><div><b>${e(o.cliente_encargado || '')}</b>Nombre y firma del encargado (cliente)</div></div>
        <div class="pie"><div><h4>TARIFAS</h4>${lista(c.tarifas).map((x) => `<p>${e(x)}</p>`).join('')}</div><div><h4>CONDICIONES</h4><ol>${cond.map((x) => `<li>${e(x)}</li>`).join('')}</ol></div></div>
        ${c.copias ? `<div class="copias">${e(c.copias)}</div>` : ''}
      </body></html>`;
      const { v, imprimirYa } = window.FIN_IMPRESION();
      v.document.open(); v.document.write(html); v.document.close();
      const img = v.document.querySelector('img');
      if (img && !img.complete) { img.onload = img.onerror = () => setTimeout(imprimirYa, 100); setTimeout(imprimirYa, 2500); } else setTimeout(imprimirYa, 300);
    }

    // ---------- Exportar el listado ----------
    const cfgExp = () => ({ titulo: 'Órdenes de trabajo', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Órdenes de trabajo', archivo: 'ordenes_trabajo',
      parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, `Estado: ${f.estado}`],
      columnas: [col('No.', 'texto', 9), col('Ingreso', 'texto', 11), col('Entrega', 'texto', 11), col('Cliente', 'texto', 30), col('Equipo', 'texto', 26), col('Motivo', 'texto', 12), col('Técnicos', 'texto', 30), col('Total', 'numero', 12), col('Estado', 'texto', 11)],
      filas: visibles().map((o) => ({ valores: [nro(o.numero), fmt.fechaDia(o.fecha_ingreso), o.fecha_entrega ? fmt.fechaDia(o.fecha_entrega) : '', o.cliente_nombre, [o.equipo, o.modelo_serie].filter(Boolean).join(' · '), o.motivo || '', tecnicos(o), num(o.total), o.estado] })) });

    // ---------- Eventos ----------
    const totalVivo = () => { const t = q(sum(S.mats.map((m) => num(m.valor)))); ctx.pDet.querySelectorAll('[data-ot-total]').forEach((x) => { x.textContent = t; }); };
    const conservar = () => { const fm = ctx.pDet.querySelector('form.ot-form:not(.ot-conf)'); return fm ? datosOrden(fm) : null; };
    cont.addEventListener('change', (ev) => {
      const cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') { S.modo = 'ver'; S.actual = null; return cargar(null); }
      const t = ev.target;
      if (t.closest('.bk-filtros') && ['desde', 'hasta', 'estado'].includes(t.name)) { f[t.name] = t.value; return pintar(); }
      // Al cambiar el técnico 1, la lista del técnico 2 lo excluye (y se limpia si era el mismo).
      if (t.name === 'tecnico_id' && t.form) {
        const s2 = t.form.querySelector('[name=tecnico2_id]'), t1 = Number(t.value) || null;
        if (s2) { const v2 = Number(s2.value) || null; s2.innerHTML = opcTecnicos(v2 === t1 ? null : v2, t1); }
      }
    });
    cont.addEventListener('input', (ev) => {
      const t = ev.target;
      // Cliente elegido de la lista: completa NIT, dirección, encargado y teléfono con los datos del catálogo.
      if (t.name === 'cliente_nombre' && t.form) {
        const c = S.clientes.find((x) => String(x.nombre || '').toUpperCase() === t.value.trim().toUpperCase());
        if (c) [['cliente_nit', c.documento], ['cliente_direccion', c.direccion], ['cliente_encargado', c.contacto], ['cliente_telefono', c.telefono]]
          .forEach(([k, x]) => { const i = t.form.querySelector(`[name=${k}]`); if (i && x && !i.disabled) i.value = x; });
        return;
      }
      if (t.matches('[data-buscar]')) { f.buscar = t.value; const tb = ctx.pDet.querySelector('.af-lista'); pintar(); void tb; const i = ctx.pFil.querySelector('[data-buscar]'); i?.focus(); return; }
      const tr = t.closest('tr[data-m]');
      if (tr && t.dataset.mk) { S.mats[Number(tr.dataset.m)][t.dataset.mk] = t.value; if (t.dataset.mk === 'valor') totalVivo(); }
    });
    cont.addEventListener('submit', (ev) => {
      if (!ev.target.matches('.ot-form')) return; ev.preventDefault();
      if (ev.target.matches('.ot-conf')) guardarConfig(ev.target); else guardar(ev.target);
    });
    cont.addEventListener('click', async (ev) => {
      const ex = ev.target.closest('[data-exp]'); if (ex) return exportar(cfgExp(), ex.dataset.exp, false);
      const tr = ev.target.closest('tr[data-ot]');
      if (tr) { S.modo = 'ver'; S.actual = S.ordenes.find((o) => String(o.id) === tr.dataset.ot); await cargarMats(S.actual.id); return pintar(); }
      if (ev.target.closest('[data-quitar-mat]')) { const i = Number(ev.target.closest('tr').dataset.m); const keep = conservar(); S.mats.splice(i, 1); return repintarForm(keep); }
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      const o = S.actual;
      if (a === 'nueva') { S.modo = 'nueva'; S.actual = null; S.mats = []; return pintar(); }
      if (a === 'config') { S.modo = 'config'; return pintar(); }
      if (a === 'cancelar') { S.modo = 'ver'; S.actual = S.actual || S.ordenes[0] || null; if (S.actual) await cargarMats(S.actual.id); else S.mats = []; return pintar(); }
      if (a === 'agregar-mat' || a === 'mano-obra') { const keep = conservar(); S.mats.push(a === 'mano-obra' ? { cantidad: 1, unidad: 'SERVICIO', descripcion: 'MANO DE OBRA', valor: '' } : { cantidad: '', unidad: 'UNIDAD', descripcion: '', valor: '' }); repintarForm(keep); const ins = ctx.pDet.querySelectorAll('tr[data-m] [data-mk="' + (a === 'mano-obra' ? 'valor' : 'cantidad') + '"]'); ins[ins.length - 1]?.focus(); return; }
      if (a === 'pdf' && o) return pdf(o);
      if (!o) return;
      const cambio = async (datos, aviso) => { const r = await sb.from('nom_ordenes_trabajo').update(datos).eq('id', o.id); if (r.error) return window.FIN.aviso(err(r.error)); window.FIN.aviso(aviso); cargar(o.id); };
      if (a === 'terminar') return cambio({ estado: 'TERMINADA', fecha_entrega: o.fecha_entrega || fmt.hoy() }, `Orden ${nro(o.numero)} terminada`);
      if (a === 'reabrir') return cambio({ estado: 'ABIERTA' }, `Orden ${nro(o.numero)} reabierta`);
      if (a === 'entregar') { if (!confirm(`¿Registrar la orden ${nro(o.numero)} como entregada al cliente? Ya no se podrá modificar.`)) return; return cambio({ estado: 'ENTREGADA', fecha_entrega: o.fecha_entrega || fmt.hoy() }, `Orden ${nro(o.numero)} entregada`); }
      if (a === 'anular') { const m = prompt(`Motivo de la anulación de la orden ${nro(o.numero)}:`); if (!m || !m.trim()) return; return cambio({ estado: 'ANULADA', motivo_anulacion: m.trim().toUpperCase() }, `Orden ${nro(o.numero)} anulada`); }
    });
    // Repinta el formulario sin perder lo escrito (al agregar o quitar materiales).
    function repintarForm(keep) {
      const base = S.modo === 'nueva' ? null : S.actual;
      const fic = ctx.pDet.querySelector('.ot-ficha');
      const v = keep ? { ...(base || { estado: 'ABIERTA' }), ...keep } : base;
      if (fic) fic.innerHTML = formOrden(S.modo === 'nueva' ? null : v);
      if (S.modo === 'nueva' && keep) { const fm = fic.querySelector('form'); Object.entries(keep).forEach(([k, val]) => { const el = fm.elements[k]; if (!el || val == null) return; if (el instanceof RadioNodeList) { [...el].forEach((r) => { r.checked = r.value === val; }); } else el.value = k.startsWith('hora') ? String(val).slice(0, 5) : val; }); }
    }
    iniciar();
  };
})();
