// Nóminas, Planillas y RRHH › Registros › Órdenes de trabajo (script 408): la orden del departamento técnico como el talonario en papel.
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
  const err = (e) => (/(fel_|adj_)[a-z]+|ordenes-trabajo|Bucket not found/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 417_nominas_ot_factura_adjuntos.sql (factura y adjuntos de la orden).' : /nom_(ordenes_trabajo|orden_trabajo_materiales|ot_config)/.test(e?.message || '') ? AVISO : window.UI.traducirError(e));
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

  window.PANTALLAS['nom-ordenes-trabajo'] = function (cont, m, extra) {
    const ctx = montar(cont, { titulo: 'Órdenes de trabajo', icono: 'ti-tool', clase: 'bk-movimientos bm-solo cx-rep af-pant ot-pant', grupo: 'Nóminas, Planillas y RRHH · Registros' });
    const { sb } = ctx;
    const h = new Date();
    const f = { desde: `${h.getFullYear()}-01-01`, hasta: fmt.hoy(), estado: 'TODOS', buscar: '' };
    // modo: 'ver' | 'nueva' | 'config'. mats: materiales en edición.
    const S = { B: null, ordenes: [], actual: null, modo: 'ver', mats: [], conf: null, empresa: null, ok: true, clientes: [], adj: {}, adjDe: null, facturas: [], ok417: true };

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(Number(extra) || undefined); }
    const diaLocal = (t) => { if (!t) return null; const d = new Date(t); if (isNaN(d)) return String(t).slice(0, 10); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
    async function completarFel() {
      const enl = S.ordenes.filter((x) => x.factura_venta_id);
      if (!enl.length) return;
      const r = await sb.from('facturas_venta').select('id, serie, numero_dte, autorizacion, fecha_certificacion, fecha_emision, total, nombre, estado').in('id', [...new Set(enl.map((x) => x.factura_venta_id))]);
      for (const fv of (r.data || []).filter((x) => x.estado === 'ANULADA')) {
        const libre = { factura_venta_id: null, fel_serie: null, fel_numero: null, fel_autorizacion: null, fel_fecha: null, fel_monto: null, fel_cliente: null };
        const suyas = enl.filter((x) => x.factura_venta_id === fv.id);
        if (ctx.admin) await sb.from('nom_ordenes_trabajo').update(libre).eq('factura_venta_id', fv.id);
        suyas.forEach((x) => Object.assign(x, libre));
      }
      const falta = enl.filter((x) => x.factura_venta_id && !x.fel_numero);
      for (const fv of (r.data || []).filter((x) => x.autorizacion && x.estado !== 'ANULADA' && falta.some((o) => o.factura_venta_id === x.id))) {
        const datos = { fel_serie: fv.serie || null, fel_numero: fv.numero_dte || null, fel_autorizacion: fv.autorizacion, fel_fecha: diaLocal(fv.fecha_certificacion || fv.fecha_emision), fel_monto: Number(fv.total || 0), fel_cliente: fv.nombre || null };
        falta.filter((x) => x.factura_venta_id === fv.id).forEach((x) => Object.assign(x, datos));
        if (ctx.admin) await sb.from('nom_ordenes_trabajo').update(datos).eq('factura_venta_id', fv.id);
      }
    }
    async function cargar(id = S.actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-tool'); return; }
      try { S.B = await baseNomina(ctx); } catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${esc(err(e))}</p>`; return; }
      const [o, c, l, cl, p417] = await Promise.all([
        sb.from('nom_ordenes_trabajo').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }),
        sb.from('nom_ot_config').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle(),
        sb.from('localidades').select('id, codigo, nombre_comercial, logo_ruta, organizacion_id').eq('id', ctx.sel.loc).maybeSingle(),
        // Clientes de la empresa (Facturación/Ventas › Clientes) para elegir el cliente de la orden.
        window.UI.todo(sb.from('clientes').select('id, codigo, documento, nombre, contacto, telefono, direccion, estado').eq('localidad_id', ctx.sel.loc).order('nombre')),
        sb.from('nom_ordenes_trabajo').select('fel_serie, adj_factura').limit(1)]);
      S.ok417 = !p417.error;
      S.clientes = cl.error ? [] : (cl.data || []).filter((x) => x.estado !== 'INACTIVO' && x.estado !== 'BAJA');
      S.ok = !o.error;
      if (o.error) { ctx.filtros(''); ctx.pDet.innerHTML = `<p class="vacio">${esc(err(o.error))}</p>`; return; }
      S.ordenes = o.data || [];
      if (S.ok417) await completarFel();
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
      const det = (t, os) => (os.length ? N.detLista(t, os, [['No.', 'texto', (o) => nro(o.numero)], ['Ingreso', 'texto', (o) => fmt.fechaDia(o.fecha_ingreso)], ['Cliente', 'texto', (o) => o.cliente_nombre || ''], ['Técnicos', 'texto', tecnicos], ['Estado', 'texto', (o) => o.estado], N.dm('Total', 'total')], { sub: `${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, det: N.detOrden }) : null), de = (t, e) => det(t, vs.filter((o) => o.estado === e));
      // Totales arriba; abajo la lista (con su propio desplazamiento) y la orden completa, ajustadas al alto de la ventana.
      ctx.pDet.innerHTML = `<div class="ot-wrap">
        <div class="ec-kpis ot-kpis">${kpi('Órdenes', vs.length, '', det('Órdenes', vs))}${kpi('Abiertas', cuenta('ABIERTA'), 'ec-fin', de('Abiertas', 'ABIERTA'))}${kpi('Terminadas', cuenta('TERMINADA'), '', de('Terminadas', 'TERMINADA'))}${kpi('Entregadas', cuenta('ENTREGADA'), '', de('Entregadas', 'ENTREGADA'))}${kpi('Anuladas', cuenta('ANULADA'), '', de('Anuladas', 'ANULADA'))}${kpi('Total del período', q(sum(vivas.map((o) => num(o.total)))), '', det('Total del período', vivas))}</div>
        <div class="ot-cuerpo"><div class="ot-lista pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th>No. · ingreso</th><th>Cliente · equipo</th><th class="num">Total</th></tr></thead><tbody>
        ${vs.map((o) => `<tr data-ot="${o.id}" class="${S.modo === 'ver' && S.actual?.id === o.id ? 'af-sel' : ''} ${o.estado === 'ANULADA' ? 'pc-anulada' : ''}"><td><b class="ot-nro">${nro(o.numero)}</b><small class="texto-suave">${fmt.fechaDia(o.fecha_ingreso)}</small></td><td><b>${esc(o.cliente_nombre)}</b><small class="texto-suave">${esc([o.equipo, o.motivo].filter(Boolean).join(' · '))}</small></td><td class="num">${fmt.monto(o.total)}<small>${marca(o.estado)}${o.fel_numero || o.factura_venta_id ? ` <span class="ot-fact" title="Factura ${esc(o.fel_numero ? ((o.fel_serie || '') + ' ' + o.fel_numero).trim() : 'registrada, por certificar')}">FACTURADA</span>` : ''}</small></td></tr>`).join('')
          || `<tr><td colspan="3" class="tk-vacio">Sin órdenes en el período.${ctx.admin ? ' Presiona «Nueva orden».' : ''}</td></tr>`}
        </tbody></table></div>
        <div class="ot-ficha">${S.modo === 'config' ? formConfig() : S.modo === 'nueva' || S.actual ? formOrden(S.modo === 'nueva' ? null : S.actual) : `<p class="vacio"><i class="ti ti-tool" aria-hidden="true"></i><br>Elige una orden de la lista${ctx.admin ? ' o presiona «Nueva orden»' : ''}.</p>`}</div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      encajar();
      despuesForm();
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

    // ---------- Factura de venta (FEL) y documentos adjuntos (script 417) ----------
    // Adjuntos: la imagen o PDF de la factura y la orden firmada por el cliente. Se guardan en el bucket privado
    // «ordenes-trabajo» al guardar la orden; mientras tanto quedan pendientes en S.adj (archivo nuevo o «quitar»).
    const ADJ = { factura: { col: 'adj_factura', titulo: 'Factura', icono: 'ti-file-invoice', vacio: 'Imagen o PDF de la factura' }, firmada: { col: 'adj_firmada', titulo: 'Orden firmada', icono: 'ti-signature', vacio: 'Orden firmada por el cliente' } };
    const esPdf = (x) => /\.pdf$/i.test(String(x || '')) || x?.type === 'application/pdf';
    const claveOrden = () => (S.modo === 'nueva' ? 'nueva' : S.actual?.id || null);
    function adjEstado() { if (S.adjDe !== claveOrden()) { (Object.values(S.adj || {})).forEach((a) => a?.url && URL.revokeObjectURL(a.url)); S.adj = {}; S.adjDe = claveOrden(); } return S.adj; }
    const AVISO417 = 'Falta ejecutar en Supabase el script 417_nominas_ot_factura_adjuntos.sql para guardar la factura y los adjuntos.';
    // Reduce las fotos (máximo 1800 px, JPEG); los PDF se guardan tal cual.
    async function prepararArchivo(file) {
      if (esPdf(file) || !/^image\//.test(file.type)) return file;
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = URL.createObjectURL(file); });
      const k = Math.min(1, 1800 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
      return await new Promise((ok) => c.toBlob((b) => ok(b || file), 'image/jpeg', 0.85));
    }
    async function urlFirmada(ruta, descarga = false) {
      const r = await sb.storage.from('ordenes-trabajo').createSignedUrl(ruta, 3600, descarga ? { download: true } : undefined);
      return r.data?.signedUrl || null;
    }
    function tileAdj(k, ruta, bloq) {
      const a = adjEstado()[k], d = ADJ[k];
      const tiene = a?.archivo || (ruta && !a?.quitar);
      if (!tiene) return `<label class="ot-tile${bloq ? ' bloq' : ''}" data-adj-zona="${k}"><span class="ot-tile-ico"><i class="ti ${d.icono}" aria-hidden="true"></i></span><span class="ot-tile-tx"><b>${d.vacio}</b><small>${bloq ? 'Sin archivo' : 'Arrastra o haz clic · JPG, PNG o PDF'}</small></span>${bloq ? '' : `<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-adj-archivo="${k}" hidden>`}</label>`;
      const pdfx = a?.archivo ? esPdf(a.archivo) : esPdf(ruta);
      return `<div class="ot-tile con" data-adj="${k}">${pdfx ? '<span class="ot-tile-min pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i></span>' : `<button type="button" class="ot-tile-min" data-adj-acc="ver" title="Ver en grande"><img alt="${d.titulo}" data-adj-img="${k}" ${a?.url ? `src="${a.url}"` : ''}></button>`}
        <span class="ot-tile-tx"><b title="${d.vacio}">${d.titulo}</b><small>${a?.archivo ? '<em>Sin guardar</em>' : pdfx ? 'PDF' : 'Imagen'}</small></span>
        <span class="ot-tile-acc"><button type="button" data-adj-acc="ver" title="Ver en grande" aria-label="Ver"><i class="ti ti-eye" aria-hidden="true"></i></button>${a?.archivo ? '' : '<button type="button" data-adj-acc="bajar" title="Descargar" aria-label="Descargar"><i class="ti ti-download" aria-hidden="true"></i></button>'}${bloq ? '' : '<button type="button" class="peligro" data-adj-acc="quitar" title="Quitar" aria-label="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>'}</span></div>`;
    }
    // Estado de la factura frente al total de la orden.
    function chipFel(form) {
      const el = form?.querySelector('[data-fel-chip]'); if (!el) return;
      const m = num(form.elements.fel_monto?.value), t = sum(S.mats.map((x) => num(x.valor))), hay = (form.elements.fel_numero?.value || '').trim();
      el.className = 'ot-fel-chip'; el.innerHTML = '';
      if (!hay) { el.classList.add('pend'); el.innerHTML = '<i class="ti ti-clock" aria-hidden="true"></i> Sin facturar'; return; }
      if (!m) return;
      const d = Math.round((m - t) * 100) / 100;
      if (!d) el.innerHTML = '<i class="ti ti-circle-check" aria-hidden="true"></i> Igual al total';
      else { el.classList.add('dif'); el.innerHTML = `<i class="ti ti-alert-triangle" aria-hidden="true"></i> ${q(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que la orden`; }
    }
    // Facturas de venta (Facturación/Ventas) del NIT del cliente, para elegir la de la orden.
    async function cargarFacturas(form) {
      const s = form?.querySelector('[data-fel-sel]'); if (!s) return;
      const nit = (form.elements.cliente_nit?.value || '').trim().toUpperCase();
      if (!nit || nit === 'CF') { s.innerHTML = `<option value="">${nit === 'CF' ? 'Consumidor final: escribe los datos de la factura' : 'Escribe el NIT del cliente para ver sus facturas'}</option>`; s.disabled = true; return; }
      const nits = [...new Set([nit, nit.replace(/-/g, '')])];
      const r = await sb.from('facturas_venta').select('id, serie, numero_dte, autorizacion, fecha_emision, total, nombre, nit, estado').eq('localidad_id', ctx.sel.loc).in('nit', nits).order('fecha_emision', { ascending: false }).limit(80);
      if (!s.isConnected) return;
      S.facturas = r.error ? [] : (r.data || []).filter((x) => !/ANULAD/i.test(String(x.estado || '')));
      const actual = form.elements.factura_venta_id?.value || '';
      s.innerHTML = `<option value="">${S.facturas.length ? `Elegir factura del cliente (${S.facturas.length})…` : 'El cliente no tiene facturas registradas: escribe los datos'}</option>${S.facturas.map((x) => `<option value="${x.id}" ${String(x.id) === actual ? 'selected' : ''}>${esc(fmt.fechaDia(x.fecha_emision))} · ${esc(x.serie || '')} ${esc(x.numero_dte || '')} · ${q(x.total)} · ${esc(x.nombre || '')}</option>`).join('')}`;
      s.disabled = !S.facturas.length || form.elements.fel_serie?.disabled;
    }
    // Después de pintar la orden: facturas del cliente, vistas previas de los adjuntos y estado de la factura.
    async function despuesForm() {
      const form = ctx.pDet.querySelector('form.ot-form:not(.ot-conf)'); if (!form) return;
      chipFel(form);
      cargarFacturas(form);
      const o = S.modo === 'nueva' ? null : S.actual;
      for (const k of Object.keys(ADJ)) {
        const img = form.querySelector(`[data-adj-img="${k}"]`); const ruta = o?.[ADJ[k].col];
        if (img && !img.getAttribute('src') && ruta) { const u = await urlFirmada(ruta); if (u && img.isConnected) img.src = u; }
      }
    }
    async function subirAdjuntos(id, previo) {
      const cambios = {};
      for (const [k, d] of Object.entries(ADJ)) {
        const a = adjEstado()[k], viejo = previo?.[d.col] || null;
        if (a?.archivo) {
          const ext = esPdf(a.archivo) ? 'pdf' : 'jpg';
          const ruta = `${ctx.sel.loc}/${id}/${k}-${Date.now()}.${ext}`;
          const r = await sb.storage.from('ordenes-trabajo').upload(ruta, a.archivo, { contentType: esPdf(a.archivo) ? 'application/pdf' : 'image/jpeg', upsert: true });
          if (r.error) throw r.error;
          cambios[d.col] = ruta; if (viejo) await sb.storage.from('ordenes-trabajo').remove([viejo]);
        } else if (a?.quitar && viejo) { cambios[d.col] = null; await sb.storage.from('ordenes-trabajo').remove([viejo]); }
      }
      if (Object.keys(cambios).length) { const r = await sb.from('nom_ordenes_trabajo').update(cambios).eq('id', id); if (r.error) throw r.error; }
      S.adj = {}; S.adjDe = null;
    }
    function bandaCierre(v, bloq, bloqF) {
      if (!S.ok417) return `<section class="ot-sec ot-aviso417"><i class="ti ti-info-circle" aria-hidden="true"></i> ${AVISO417}</section>`;
      const d = bloqF ? 'disabled' : '';
      const c = (k, l, extra = '', cls = '') => `<label class="campo ${cls}"><span>${l}</span><input name="${k}" value="${esc(String(v[k] ?? ''))}" ${d} ${extra}></label>`;
      return `<div class="ot-cierre">
        <section class="ot-sec ot-fel"><div class="ot-fel-cab"><h4><i class="ti ti-file-invoice" aria-hidden="true"></i> Factura de venta (FEL)</h4>
            <select data-fel-sel aria-label="Elegir factura del cliente" ${d}><option value="">Cargando facturas…</option></select>
            <span data-fel-chip class="ot-fel-chip"></span>${bloqF ? '' : '<button type="button" class="icono-boton" data-accion="fel-quitar" title="Quitar los datos de la factura" aria-label="Quitar factura"><i class="ti ti-eraser" aria-hidden="true"></i></button>'}</div>
          <input type="hidden" name="factura_venta_id" value="${esc(String(v.factura_venta_id ?? ''))}"><input type="hidden" name="fel_cliente" value="${esc(String(v.fel_cliente ?? ''))}">
          <div class="ot-fel-g">${c('fel_serie', 'Serie', 'maxlength="20" autocomplete="off"')}${c('fel_numero', 'No. DTE', 'maxlength="30" autocomplete="off"')}${c('fel_autorizacion', 'No. de autorización', 'maxlength="60" autocomplete="off"', 'ot-fel-aut')}
            <label class="campo"><span>Fecha</span><input type="date" name="fel_fecha" value="${esc(String(v.fel_fecha || ''))}" ${d}></label>
            <label class="campo"><span>Monto Q</span><input type="number" step="0.01" min="0" class="num" name="fel_monto" value="${v.fel_monto != null && v.fel_monto !== '' ? num(v.fel_monto).toFixed(2) : ''}" ${d}></label></div>
        </section>
        <section class="ot-sec ot-adj"><h4><i class="ti ti-paperclip" aria-hidden="true"></i> Documentos adjuntos
            ${bloq && !bloqF ? '<button type="button" class="boton primario-sm ot-h4-acc" data-accion="guardar-cierre"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar factura y adjuntos</button>' : ''}</h4>
          <div class="ot-adj-g">${tileAdj('factura', v.adj_factura, bloqF)}${tileAdj('firmada', v.adj_firmada, bloqF)}</div>
        </section></div>`;
    }
    const datosFel = (form) => {
      const el = form.elements, val = (k) => (el[k]?.value || '').trim();
      if (!S.ok417 || !el.fel_serie) return {};
      const idf = Number(val('factura_venta_id'));
      return { factura_venta_id: Number.isFinite(idf) && idf > 0 ? idf : null, fel_serie: val('fel_serie').toUpperCase() || null, fel_numero: val('fel_numero') || null, fel_autorizacion: val('fel_autorizacion').toUpperCase() || null,
        fel_fecha: val('fel_fecha') || null, fel_monto: val('fel_monto') === '' ? null : num(val('fel_monto')), fel_cliente: val('fel_cliente').toUpperCase() || null };
    };

    // ---------- Formulario de la orden ----------
    function formOrden(o) {
      const v = o || { fecha_ingreso: fmt.hoy(), estado: 'ABIERTA', motivo: 'SERVICIO', tarifa: 'A' };
      const bloq = !ctx.admin || v.estado === 'ANULADA' || v.estado === 'ENTREGADA';
      const dis = bloq ? 'disabled' : '';
      // La factura y los adjuntos se pueden completar aun con la orden entregada (la firma y la factura llegan al final).
      const bloqF = !ctx.admin || v.estado === 'ANULADA';
      const t = (k, l, extra = '', cls = '') => `<label class="campo ${cls}"><span>${l}</span><input name="${k}" value="${esc(String(v[k] ?? ''))}" ${dis} ${extra}></label>`;
      const tecs = (k) => `<select name="${k}" ${dis}>${opcTecnicos(v[k], k === 'tecnico2_id' ? v.tecnico_id : null)}</select>`;
      const chips = (k, xs, tit = {}) => xs.map((m) => `<label class="ot-chip" ${tit[m] ? `title="${tit[m]}"` : ''}><input type="radio" name="${k}" value="${m}" ${v[k] === m ? 'checked' : ''} ${dis}><span>${m.length > 1 ? m.charAt(0) + m.slice(1).toLowerCase() : m}</span></label>`).join('');
      // Lista del cliente: el catálogo de clientes (código y NIT como ayuda) y los nombres usados en órdenes anteriores.
      const delCat = new Set(S.clientes.map((c) => String(c.nombre || '').toUpperCase()));
      const anteriores = [...new Set(S.ordenes.map((x) => x.cliente_nombre))].filter((n) => n && !delCat.has(String(n).toUpperCase())).sort();
      const total = sum(S.mats.map((m) => num(m.valor)));
      return `<form class="ot-form" novalidate>
        <header class="ot-cab">
          <div class="ot-no"><small>Orden de trabajo</small><b>N.º ${o ? nro(o.numero) : 'NUEVA'}</b>${o ? marca(o.estado) : '<span class="ot-nueva">Sin guardar</span>'}${o?.fel_numero || o?.factura_venta_id ? ' <span class="ot-fact">FACTURADA</span>' : ''}</div>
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
        ${bandaCierre(v, bloq, bloqF)}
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
        trabajos: val('trabajos') || null, observaciones: val('observaciones') || null,
        ...datosFel(form)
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
      if (S.ok417) {
        try { await subirAdjuntos(id, S.modo === 'nueva' ? null : S.actual); }
        catch (x) { window.FIN.aviso(`La orden se guardó, pero no sus adjuntos: ${err(x)}`); S.modo = 'ver'; return cargar(id); }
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
      const trabajos = String(o.trabajos || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const total = sum(S.mats.map((m) => num(m.valor)));
      const lista = (txt) => String(txt || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const cond = lista(c.condiciones).map((x) => x.replace(/\{empresa\}/gi, empresa));
      // Réplica del formulario impreso «Orden de trabajo» (Departamento Técnico): líneas para llenar, casillas y tablas rayadas.
      const tec1 = nombre(emp(o.tecnico_id)) || '', tec2 = o.tecnico2_id ? nombre(emp(o.tecnico2_id)) : '';
      const dma = (f) => { if (!f) return '<b></b><i>/</i><b></b><i>/</i><b></b>'; const [a, m, d] = String(f).slice(0, 10).split('-'); return `<b>${d}</b><i>/</i><b>${m}</b><i>/</i><b>${a.slice(2)}</b>`; };
      const ln = (l, val, ancho = '') => `<span class="ln" ${ancho ? `style="flex:${ancho}"` : ''}><span class="et">${l}</span><span class="va">${e(val)}</span></span>`;
      const caja = (on, l) => `<span class="cj">${l}<i>${on ? '✔' : ''}</i></span>`;
      const filasT = Math.max(12, trabajos.length), filasM = Math.max(10, S.mats.length);
      // Contacto del centro del encabezado: el de Configuración; si está vacío y la empresa es TECNOALSA, el del formulario impreso.
      const base = /TECNOALSA/i.test(empresa) ? { telefono: 'PBX: +502 2506-6400', correo: 'info@grupotecnoalsa.com', sitio_web: 'www.tecnoalsa.com.gt' } : {};
      const tel = c.telefono || base.telefono || '', correo = c.correo || base.correo || '', web = c.sitio_web || base.sitio_web || '';
      // Íconos de Instagram, Facebook, YouTube y TikTok (cuadros negros redondeados, como en el formulario).
      const ico = (d) => `<svg viewBox="0 0 24 24" width="15" height="15"><rect width="24" height="24" rx="5" fill="#111"/>${d}</svg>`;
      const iconos = [
        ico('<rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16.3" cy="7.7" r="1.1" fill="#fff"/>'),
        ico('<path d="M13.2 20v-6.3h2.2l.4-2.6h-2.6V9.5c0-.8.3-1.3 1.4-1.3h1.3V5.9c-.3 0-1-.1-2-.1-2 0-3.3 1.2-3.3 3.4v1.9H8.4v2.6h2.2V20z" fill="#fff"/>'),
        ico('<rect x="4" y="7" width="16" height="10.5" rx="3" fill="#fff"/><path d="M10.5 9.6v5.3l4.4-2.65z" fill="#111"/>'),
        ico('<path d="M15.6 5c.3 1.7 1.4 2.8 3.1 3v2.3c-1.2 0-2.2-.4-3.1-1v4.6c0 2.8-2.2 4.6-4.6 4.6S6.4 16.7 6.4 14.1c0-2.7 2.3-4.6 5-4.3v2.4c-1.3-.3-2.6.6-2.6 1.9 0 1.1.9 2 2 2 1.2 0 2.1-.8 2.1-2.3V5z" fill="#fff"/>')
      ].join('');
      const redes = `<div class="redes">${c.redes ? `<small>${e(c.redes)}</small>` : iconos}</div>`;
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden de trabajo ${nro(o.numero)}</title><style>
        @page{size:letter;margin:9mm 10mm}*{box-sizing:border-box}body{font:9.5px/1.25 Arial,Helvetica,sans-serif;color:#111;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .cab{display:grid;grid-template-columns:1.25fr 1fr 1.35fr;gap:8px;align-items:start}
        .logo img{max-height:64px;max-width:190px;display:block}.logo b{font-size:22px;font-weight:900;letter-spacing:.02em}
        .cont{text-align:center;font-size:11px;line-height:1.3;padding-top:2px;font-style:italic}.cont .pbx{font-weight:bold;font-size:12px}.redes{margin-top:3px;display:flex;justify-content:center;gap:3px;font-style:normal}.redes svg{display:block}.redes small{font-size:9px}
                .der{text-align:right}.der h1{margin:4px 0 6px;font-size:15px;letter-spacing:.03em}
        .der .no{font-size:9.5px;font-weight:bold;display:flex;justify-content:flex-end;align-items:baseline;gap:8px}.der .no b{color:#c0161d;font-size:21px;font-weight:normal;letter-spacing:.08em}.der .no b small{font-size:15px;margin-right:4px}
        .fila1{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end;margin-top:2px}
        .izq h2{font-size:10px;margin:0;font-weight:bold}
        .bx{display:grid;grid-template-columns:62px 62px 170px 150px;border:1px solid #111}.bx>div{border-right:1px solid #111;padding:1px 4px 2px}.bx>div:last-child{border-right:0}
        .bx .t{display:flex;justify-content:space-between;font-size:7px;font-weight:bold}.bx .t em{font-style:normal;font-weight:normal}
        .bx .v{display:flex;justify-content:center;gap:2px;font-size:11px;color:#1d3f8f;min-height:15px}.bx .v b{font-weight:bold;min-width:12px;text-align:center}.bx .v i{font-style:normal;color:#111}
        .bx .tec{font-size:10px;color:#1d3f8f;font-weight:bold;padding-top:2px}
        .r{display:flex;align-items:flex-end;gap:10px;min-height:16px;margin-top:5px}
        .ln{display:flex;align-items:flex-end;flex:1;min-width:0;gap:4px}.et{font-size:8px;white-space:nowrap;text-transform:uppercase}
        .va{flex:1;border-bottom:1px solid #111;min-height:13px;font-size:10.5px;color:#1d3f8f;font-weight:bold;padding:0 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .tit{font-size:8.5px;font-weight:bold;text-transform:uppercase;white-space:nowrap}
        .cj{display:inline-flex;align-items:center;gap:5px;font-size:8px;text-transform:uppercase;margin-right:12px}.cj i{display:inline-grid;place-items:center;width:28px;height:13px;border:1px solid #111;border-radius:4px;font-style:normal;color:#1d3f8f;font-size:10px;font-weight:bold}
        .tf{display:inline-flex;align-items:flex-end;gap:3px;font-size:8px}.tf .va{width:50px;flex:none;text-align:center}
        table{width:100%;border-collapse:collapse;margin-top:6px}th{border:1px solid #111;font-size:8px;font-weight:normal;text-transform:uppercase;padding:2px 4px;text-align:center}
        td{border:1px solid #111;height:18.5px;padding:0 5px;font-size:10.5px;color:#1d3f8f;font-weight:bold;vertical-align:bottom}
        .tr td{border-left:1px solid #111;border-right:1px solid #111;border-top:0;border-bottom:1px solid #9a9a9a}.tr tr:last-child td{border-bottom:1px solid #111}
        td.n{text-align:right;white-space:nowrap}td.c{text-align:center}td.no{color:#111;font-weight:normal;font-size:8.5px;text-align:left}
        .tm{margin-top:4px}.tm caption{text-align:left;font-size:8.5px;font-weight:bold;text-transform:uppercase;padding-bottom:2px}
        tfoot td{border:0;font-size:11px}tfoot td.tot{border:1px solid #111;border-top:2px solid #111}tfoot td.lb{text-align:right;color:#111;font-size:8px;font-weight:bold;padding-right:6px}
        .extra{display:flex;gap:14px;margin-top:4px}
        .firmas{display:grid;grid-template-columns:1fr 1fr;gap:70px;margin:38px 10px 0}.firmas div{border-top:1px solid #111;text-align:center;font-size:8px;text-transform:uppercase;padding-top:2px;position:relative}
        .firmas b{position:absolute;bottom:100%;left:0;right:0;font-size:10.5px;color:#1d3f8f;text-transform:none;padding-bottom:2px}
        .pie{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end;margin-top:8px;font-size:7.8px}.pie h4{margin:4px 0 1px;font-size:8px}.pie p{margin:0}.pie ol{margin:0;padding-left:12px}
        .copias{font-size:8px;text-align:right;white-space:pre-wrap;line-height:1.5}
        .anul{color:#c0161d;font-weight:bold;font-size:12px;text-align:center;border:2px solid #c0161d;padding:3px;margin-top:5px}
      </style></head><body>
        <div class="cab"><div class="logo">${logoUrl ? `<img src="${e(logoUrl)}" alt="${e(empresa)}">` : `<b>${e(empresa)}</b>`}</div>
          <div class="cont">${tel ? `<div class="pbx">${e(tel)}</div>` : ''}${[correo, web].filter(Boolean).map(e).join('<br>')}${redes}</div>
          <div class="der"><h1>${e(c.departamento)}</h1><div class="no">ORDEN DE TRABAJO <b><small>Nº</small>${nro(o.numero)}</b></div></div></div>
        <div class="fila1"><div class="izq"><h2>DATOS DEL CLIENTE</h2></div>
          <div class="bx"><div><div class="t">INGRESO <em>D/M/A</em></div><div class="v">${dma(o.fecha_ingreso)}</div></div><div><div class="t">ENTREGA <em>D/M/A</em></div><div class="v">${dma(o.fecha_entrega)}</div></div><div><div class="t">TÉCNICO</div><div class="tec">${e(tec1)}</div></div><div><div class="t">TÉCNICO 2</div><div class="tec">${e(tec2)}</div></div></div></div>
        ${o.estado === 'ANULADA' ? `<div class="anul">ORDEN ANULADA${o.motivo_anulacion ? ` · ${e(o.motivo_anulacion)}` : ''}</div>` : ''}
        <div class="r">${ln('Nombre de la empresa', o.cliente_nombre)}</div>
        <div class="r">${ln('Dirección', o.cliente_direccion, 1.6)}${ln('Encargado', o.cliente_encargado)}</div>
        <div class="r"><span class="tit" style="flex:1.6">Datos del equipo</span>${ln('Teléfono', o.cliente_telefono, .55)}${ln('NIT', o.cliente_nit, .45)}</div>
        <div class="r">${ln('Nombre y marca de equipo', o.equipo, 1.4)}${ln('Modelo y serie', o.modelo_serie)}</div>
        <div class="r" style="align-items:center;margin-top:4px"><span class="et" style="margin-right:6px">Motivo de trabajo:</span>${MOTIVOS.map((m) => caja(o.motivo === m, m)).join('')}</div>
        <div class="r"><span class="tit">Descripción del trabajo</span></div>
        <div class="r">${ln('Problema reportado por el cliente', o.problema)}</div>
        <div class="r">${ln('Hora de inicio', hora(o.hora_inicio))}${ln('Hora de salida', hora(o.hora_salida))}<span class="tf">TARIFA: A <span class="va">${o.tarifa === 'A' ? '✔' : ''}</span> B <span class="va">${o.tarifa === 'B' ? '✔' : ''}</span></span></div>
        <div class="r">${ln('Detalle de la falla', o.detalle_falla)}</div>
        <table class="tr"><thead><tr><th>Trabajos realizados</th><th style="width:120px">Contabilidad</th></tr></thead>
          <tbody>${Array.from({ length: filasT }, (_, i) => `<tr><td>${e(trabajos[i] || '')}</td><td></td></tr>`).join('')}</tbody></table>
        <table class="tm"><caption>Materiales utilizados</caption><thead><tr><th style="width:26px">No.</th><th style="width:70px">Cantidad</th><th style="width:78px">Unidad de<br>medida</th><th>Descripción</th><th style="width:120px">Contabilidad</th></tr></thead>
          <tbody>${Array.from({ length: filasM }, (_, i) => { const m = S.mats[i]; return `<tr><td class="no">${i + 1}</td><td class="c">${m && m.cantidad != null && m.cantidad !== '' ? e(num(m.cantidad).toLocaleString('es-GT')) : ''}</td><td class="c">${e(m?.unidad || '')}</td><td>${e(m?.descripcion || '')}</td><td class="n">${m && num(m.valor) ? fmt.monto(m.valor) : ''}</td></tr>`; }).join('')}</tbody>
          <tfoot><tr><td colspan="4" class="lb">TOTAL Q</td><td class="n tot">${fmt.monto(total)}</td></tr></tfoot></table>
        ${o.observaciones || o.fel_numero ? `<div class="extra">${o.observaciones ? ln('Observaciones', o.observaciones) : ''}${o.fel_numero ? ln('Factura', `${o.fel_serie || ''} ${o.fel_numero}${o.fel_fecha ? ` · ${fmt.fechaDia(o.fel_fecha)}` : ''}`.trim(), .8) : ''}</div>` : ''}
        <div class="firmas"><div><b>${e(tec1)}</b>Nombre y firma del técnico</div><div><b>${e(o.cliente_encargado || '')}</b>Firma del encargado</div></div>
        <div class="pie"><div><h4>TARIFAS</h4>${lista(c.tarifas).map((x) => `<p>${e(x)}</p>`).join('')}<h4>CONDICIONES</h4><ol>${cond.map((x) => `<li>${e(x)}</li>`).join('')}</ol></div>
          ${c.copias ? `<div class="copias">${e(String(c.copias).replace(/\s{2,}(?=TRIPLICADO)/i, '\n').replace(/\s{3,}/g, '   '))}</div>` : ''}</div>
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
    const totalVivo = () => { const t = q(sum(S.mats.map((m) => num(m.valor)))); ctx.pDet.querySelectorAll('[data-ot-total]').forEach((x) => { x.textContent = t; }); chipFel(ctx.pDet.querySelector('form.ot-form:not(.ot-conf)')); };
    const conservar = () => { const fm = ctx.pDet.querySelector('form.ot-form:not(.ot-conf)'); return fm ? datosOrden(fm) : null; };
    cont.addEventListener('change', (ev) => {
      const cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') { S.modo = 'ver'; S.actual = null; return cargar(null); }
      const t = ev.target;
      if (t.closest('.bk-filtros') && ['desde', 'hasta', 'estado'].includes(t.name)) { f[t.name] = t.value; return pintar(); }
      // Factura elegida de la lista: copia sus datos FEL.
      if (t.matches('[data-fel-sel]') && t.form) {
        const x = S.facturas.find((y) => String(y.id) === t.value), el = t.form.elements;
        if (x) { el.factura_venta_id.value = x.id; el.fel_serie.value = x.serie || ''; el.fel_numero.value = x.numero_dte || ''; el.fel_autorizacion.value = x.autorizacion || ''; el.fel_fecha.value = x.fecha_emision ? String(x.fecha_emision).slice(0, 10) : ''; el.fel_monto.value = num(x.total).toFixed(2); el.fel_cliente.value = x.nombre || ''; }
        return chipFel(t.form);
      }
      if (t.name === 'cliente_nit' && t.form) return cargarFacturas(t.form);
      // Adjunto elegido con el explorador de archivos.
      if (t.matches('[data-adj-archivo]') && t.files?.[0]) return ponerAdjunto(t.dataset.adjArchivo, t.files[0]);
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
        if (c) cargarFacturas(t.form);
        return;
      }
      if ((t.name === 'fel_monto' || t.name === 'fel_numero') && t.form) {
        if (t.form.elements.factura_venta_id && t.name === 'fel_numero') { const s = t.form.querySelector('[data-fel-sel]'); const x = S.facturas.find((y) => String(y.id) === s?.value); if (x && x.numero_dte !== t.value.trim()) { t.form.elements.factura_venta_id.value = ''; s.value = ''; } }
        return chipFel(t.form);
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
      const ad = ev.target.closest('[data-adj-acc]');
      if (ad) return accionAdjunto(ad.closest('[data-adj]').dataset.adj, ad.dataset.adjAcc);
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      const o = S.actual;
      if (a === 'fel-quitar') { const fm = ev.target.closest('form'); ['factura_venta_id', 'fel_serie', 'fel_numero', 'fel_autorizacion', 'fel_fecha', 'fel_monto', 'fel_cliente'].forEach((k) => { if (fm.elements[k]) fm.elements[k].value = ''; }); const s = fm.querySelector('[data-fel-sel]'); if (s) s.value = ''; return chipFel(fm); }
      if (a === 'guardar-cierre' && o) return guardarCierre(ev.target.closest('form'), o);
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
    // ---------- Adjuntos: elegir, arrastrar, ver, descargar y quitar ----------
    const formActual = () => ctx.pDet.querySelector('form.ot-form:not(.ot-conf)');
    function repintarTile(k) {
      const fm = formActual(); const el = fm?.querySelector(`[data-adj-zona="${k}"], [data-adj="${k}"]`); if (!el) return;
      const o = S.modo === 'nueva' ? null : S.actual, v = o || {};
      const bloqF = !ctx.admin || v.estado === 'ANULADA';
      el.outerHTML = tileAdj(k, v[ADJ[k].col], bloqF);
      despuesForm();
    }
    async function ponerAdjunto(k, file) {
      if (!/^image\/(jpeg|png|webp)$|^application\/pdf$/.test(file.type)) return window.FIN.aviso('Adjunta una imagen JPG, PNG o WEBP, o un PDF.');
      if (file.size > 10 * 1024 * 1024 && esPdf(file)) return window.FIN.aviso('El PDF pasa de 10 MB.');
      let archivo; try { archivo = await prepararArchivo(file); } catch { return window.FIN.aviso('No se pudo leer la imagen.'); }
      if (archivo.size > 10 * 1024 * 1024) return window.FIN.aviso('El archivo pasa de 10 MB.');
      if (esPdf(file) && !archivo.type) archivo = new Blob([archivo], { type: 'application/pdf' });
      const st = adjEstado(); if (st[k]?.url) URL.revokeObjectURL(st[k].url);
      st[k] = { archivo, url: URL.createObjectURL(archivo) };
      repintarTile(k);
    }
    async function accionAdjunto(k, acc) {
      const st = adjEstado(), a = st[k], ruta = (S.modo === 'nueva' ? null : S.actual)?.[ADJ[k].col];
      if (acc === 'quitar') { if (a?.archivo) { URL.revokeObjectURL(a.url); delete st[k]; } else st[k] = { quitar: true }; return repintarTile(k); }
      if (a?.archivo) return window.open(a.url, '_blank', 'noopener');
      if (!ruta) return;
      const u = await urlFirmada(ruta, acc === 'bajar');
      if (!u) return window.FIN.aviso('No se pudo abrir el archivo.');
      if (acc === 'bajar') { const l = document.createElement('a'); l.href = u; l.rel = 'noopener'; document.body.appendChild(l); l.click(); l.remove(); } else window.open(u, '_blank', 'noopener');
    }
    // Orden entregada: guarda solo la factura y los adjuntos.
    async function guardarCierre(form, o) {
      const msg = form.querySelector('.modal-error'); msg.textContent = '';
      const r = await sb.from('nom_ordenes_trabajo').update(datosFel(form)).eq('id', o.id);
      if (r.error) { msg.textContent = err(r.error); return; }
      try { await subirAdjuntos(o.id, o); } catch (x) { msg.textContent = `Se guardó la factura, pero no los adjuntos: ${err(x)}`; return; }
      window.FIN.aviso('Factura y adjuntos guardados'); cargar(o.id);
    }
    cont.addEventListener('dragover', (ev) => { const z = ev.target.closest?.('[data-adj-zona]'); if (!z || !z.querySelector('input')) return; ev.preventDefault(); z.classList.add('sobre'); });
    cont.addEventListener('dragleave', (ev) => { ev.target.closest?.('[data-adj-zona]')?.classList.remove('sobre'); });
    cont.addEventListener('drop', (ev) => { const z = ev.target.closest?.('[data-adj-zona]'); if (!z || !z.querySelector('input')) return; ev.preventDefault(); z.classList.remove('sobre'); const fl = ev.dataTransfer?.files?.[0]; if (fl) ponerAdjunto(z.dataset.adjZona, fl); });

    // Repinta el formulario sin perder lo escrito (al agregar o quitar materiales).
    function repintarForm(keep) {
      const base = S.modo === 'nueva' ? null : S.actual;
      const fic = ctx.pDet.querySelector('.ot-ficha');
      const v = keep ? { ...(base || { estado: 'ABIERTA' }), ...keep } : base;
      if (fic) fic.innerHTML = formOrden(S.modo === 'nueva' ? null : v);
      setTimeout(despuesForm, 0);
      if (S.modo === 'nueva' && keep) { const fm = fic.querySelector('form'); Object.entries(keep).forEach(([k, val]) => { const el = fm.elements[k]; if (!el || val == null) return; if (el instanceof RadioNodeList) { [...el].forEach((r) => { r.checked = r.value === val; }); } else el.value = k.startsWith('hora') ? String(val).slice(0, 5) : val; }); }
    }
    iniciar();
  };
})();
