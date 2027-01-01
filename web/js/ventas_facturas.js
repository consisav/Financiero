// Facturación/Ventas · Registros · Facturas Ventas: ingreso de la factura con el diseño en bandas del sistema.
//   Franja de control (interno, tipo, emisión, certificación, usuario); banda del documento electrónico FEL con el valor,
//   el valor en la moneda de integración y el saldo; banda del cliente; venta y crédito; impuestos y cobro; y pestañas:
//   Detalle factura (productos con su lote, registro sanitario y fechas), Detalle contable, Detalle inventario, Pagos y
//   Procedimientos (certificación FEL con COFIDI, anulación e impresión). Totales, IVA, saldo y la salida del inventario
//   los calcula el servidor (script 130). Las facturas registradas se buscan en «Consulta de Facturas».
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const TIPOS_FACTURA = ['FACTURA NORMAL', 'FACTURA CAMBIARIA', 'FACTURA ESPECIAL', 'FACTURA DE EXPORTACIÓN', 'FACTURA PEQUEÑO CONTRIBUYENTE'];
  const TIPOS_DTE = [['FACT', 'Factura'], ['FCAM', 'Factura cambiaria'], ['FESP', 'Factura especial'], ['FPEQ', 'Pequeño contribuyente'], ['FEXP', 'Exportación']];
  const DTE_DE = { 'FACTURA NORMAL': 'FACT', 'FACTURA CAMBIARIA': 'FCAM', 'FACTURA ESPECIAL': 'FESP', 'FACTURA DE EXPORTACIÓN': 'FEXP', 'FACTURA PEQUEÑO CONTRIBUYENTE': 'FPEQ' };
  const ENTREGAS = ['OFICINA', 'RUTA', 'MENSAJERÍA', 'GUATEX', 'CARGO EXPRESO', 'OTRO'];
  const CLASIFICACIONES = ['BIENES', 'SERVICIOS', 'BIENES Y SERVICIOS'];
  const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'];
  const FORMAS_PAGO = ['EFECTIVO', 'CHEQUE', 'DEPÓSITO', 'TRANSFERENCIA', 'TARJETA', 'NOTA DE CRÉDITO'];
  const PESTANAS = [['DETALLE', 'Detalle factura', 'ti-list-details'], ['CONTABLE', 'Detalle contable', 'ti-notebook'], ['INVENTARIO', 'Detalle inventario', 'ti-packages'], ['PAGOS', 'Pagos', 'ti-cash'], ['LISTADO', 'Listado de facturas', 'ti-list-search'], ['PROCESOS', 'Procedimientos', 'ti-settings-automation']];

  window.PANTALLAS['facturas-ventas'] = function (cont, m, extra) {
    const ctx = montar(cont, { titulo: 'Facturas Ventas', icono: 'ti-file-invoice', clase: 'bk-movimientos bm-solo vf-facturas', grupo: 'Ventas · Registros' });
    const { sb } = ctx;
    let clientes = [], vendedores = [], precios = [], bodegas = [], productos = [], preciosProd = [], contables = [], centros = [];
    let actual = null, modificando = false, pestana = 'DETALLE', lineaSel = 0, paleta = 'CLIENTE';
    let lineas = [], conta = [], pagos = [], inventario = [], transacciones = [];
    let conRecibos = false; // la base ya tiene recibos (script 132): los pagos de un recibo se manejan en Recibos
    // Listado de facturas del cliente: null = sin consultar; vista FACTURAS o PRODUCTOS (productos vendidos).
    let listado = null, listaTexto = '', listaVista = 'FACTURAS', vendidos = null;
    let poliza = null, guiaTamano = 'COMPLETA';
    let cobroAlm = null; // cobro del almacén que se está facturando: queda enlazado al registrar la factura
    let envioOrigen = null; // envío (Envíos de productos) que se está facturando: queda OPERADO al registrar la factura
    let ventaVI = null; // venta de Ventas Inteligentes que se está facturando (queda FACTURADA al registrar la factura)
    // Órdenes de trabajo (Nóminas · solo TECNOALSA): la orden elegida llena la factura y queda enlazada al registrarla.
    let ordenesOT = [], otSel = null;
    const esTecnoalsa = () => /TECNOALSA/i.test(ctx.localidad(ctx.sel.loc)?.nombre_comercial || '');
    const nroOT = (n) => String(n ?? '').padStart(6, '0');
    const fechaOT = (f) => (f ? fmt.fechaDia(f) : '');
    const textoOT = (o) => `${nroOT(o.numero)} · ${o.cliente_nombre || ''}${o.cliente_nit ? ` · NIT ${o.cliente_nit}` : ''} · ${fechaOT(o.fecha_ingreso)}`;
    const ordenDeFactura = (id) => (id ? ordenesOT.find((o) => o.factura_venta_id === id) : null);

    const cliente = (id) => clientes.find((c) => c.id === id);
    const producto = (id) => productos.find((p) => p.id === id);
    const porCodigoProd = (cod) => productos.find((p) => String(p.codigo) === String(cod).trim());
    const cuentaPorCodigo = (cod) => contables.find((c) => c.codigo === String(cod || '').trim() && c.movimiento);
    const cuenta = (id) => contables.find((c) => c.id === id);
    const centro = (id) => centros.find((c) => c.id === id);
    const certificada = () => !!actual?.autorizacion;
    const editable = () => ctx.admin && (!actual || (modificando && actual.estado === 'FACTURADA' && !certificada()));
    const sim = (id) => ctx.moneda(id)?.simbolo || 'Q';
    // Datos de la línea que vienen del producto: descripción, tipo (servicio o bien), unidad de medida, lote, registro sanitario y precio del tipo de precio.
    const llenarLinea = (x, p, tp) => {
      x.producto_id = p.id; x.producto_codigo = p.codigo; x.descripcion = p.nombre;
      x.tipo = /SERVICIO/i.test(p.tipos_producto?.nombre || '') ? 'SERVICIO' : 'BIEN'; x.inventario = x.tipo === 'BIEN';
      x.unidad_medida = p.tipos_medida?.nombre || x.unidad_medida || '';
      const otro = x.producto_id !== p.id;
      x.producto_id = p.id;
      x.lote = p.lote || (otro ? '' : x.lote) || ''; if (otro) x.fecha_vencimiento = ''; x.registro_sanitario = p.registro_sanitario || x.registro_sanitario || '';
      const pr = tp ? precioDe(p.id, tp) : 0; if (pr) x.precio = pr;
    };
    const precioDe = (productoId, tipoPrecioId) => Number(preciosProd.find((x) => x.producto_id === productoId && x.tipo_precio_id === tipoPrecioId)?.precio || 0);
    // Lotes con existencia del producto en el inventario de la empresa (medicamentos y perecederos), el que vence primero arriba.
    // Si la factura tiene bodega, se usan los de esa bodega cuando los hay.
    const lotesInv = new Map();
    async function lotesDe(pid) {
      if (!lotesInv.has(pid)) {
        const { data } = await window.UI.todo(sb.from('inventario_movimientos').select('bodega_id, lote, fecha_vencimiento, cantidad').eq('localidad_id', ctx.sel.loc).eq('producto_id', pid).order('id'));
        const g = new Map();
        (data || []).filter((m) => m.lote).forEach((m) => { const k = `${m.bodega_id}|${m.lote}`; const a = g.get(k) || { bodega: m.bodega_id, lote: m.lote, vence: null, q: 0 }; a.q += Number(m.cantidad || 0); if (m.fecha_vencimiento) a.vence = m.fecha_vencimiento; g.set(k, a); });
        lotesInv.set(pid, [...g.values()].filter((a) => a.q > 0.00005).sort((a, b) => String(a.vence || '9').localeCompare(String(b.vence || '9'))));
      }
      const todos = lotesInv.get(pid); const bod = Number(ctx.pDet.querySelector('[name=bodega_id]')?.value) || null;
      const enBodega = bod ? todos.filter((a) => a.bodega === bod) : [];
      const lista = enBodega.length ? enBodega : todos; const uno = new Map();
      lista.forEach((a) => { const u = uno.get(a.lote); if (u) u.q += a.q; else uno.set(a.lote, { ...a }); });
      return [...uno.values()];
    }
    // ---------- Lector de código de barras: agrega el producto con el precio del tipo de precio; si ya está, le suma 1 ----------
    const enCola = window.LECTOR.cola();
    async function existenciaDe(pid) {
      const bod = Number(ctx.pDet.querySelector('[name=bodega_id]')?.value) || null;
      let q = sb.from('existencias').select('existencia').eq('localidad_id', ctx.sel.loc).eq('producto_id', pid);
      if (bod) q = q.eq('bodega_id', bod);
      const { data, error } = await q;
      return error ? null : (data || []).reduce((t, x) => t + Number(x.existencia || 0), 0);
    }
    async function escanear(codigo) {
      const L = window.LECTOR;
      if (!editable()) return;
      const p = L.buscar(productos, codigo);
      if (!p || p.estado !== 'ACTIVO') { L.pitar(false); return L.mensaje(ctx.pDet, p ? `${p.nombre} está inactivo` : `El código ${L.limpio(codigo)} no existe en el catálogo de productos`, 'error'); }
      leerTablas();
      const tp = Number(ctx.pDet.querySelector('[name=tipo_precio_id]')?.value) || null;
      let x = lineas.find((y) => y.producto_id === p.id);
      if (x) x.cantidad = Math.round(((Number(x.cantidad) || 0) + 1) * 10000) / 10000;
      else {
        x = lineas.find((y) => !y.producto_id && !String(y.descripcion || '').trim());
        if (!x) { x = nuevaLinea(); lineas.push(x); }
        llenarLinea(x, p, tp); x.cantidad = 1;
        await ponerLote(x);
      }
      lineaSel = lineas.indexOf(x);
      repintar();
      let texto = `${p.nombre} · cantidad ${x.cantidad}${x.precio ? ` · Q ${fmt.monto(x.precio)}` : ' · sin precio en este tipo de precio'}`, tipo = x.precio ? 'ok' : 'aviso';
      if (x.tipo === 'BIEN' && x.inventario) {
        const ex = await existenciaDe(p.id);
        if (ex != null) { texto += ` · existencia ${fmt.monto(ex)}`; if (x.cantidad > ex + 0.00005) { tipo = 'aviso'; texto += ' · la cantidad supera la existencia'; } }
      }
      L.pitar(tipo === 'ok'); L.mensaje(ctx.pDet, texto, tipo);
      const tr = ctx.pDet.querySelector(`tr[data-linea="${lineaSel}"]`); if (tr) { tr.classList.add('lb-ultima'); tr.scrollIntoView({ block: 'nearest' }); }
      L.enfocar(ctx.pDet);
    }
    const lineaVacia = (y) => !y.producto_id && !String(y.descripcion || '').trim();
    // Lecturas en cola: la que llega mientras se procesa la anterior va a la fila siguiente (i = null).
    let lecturasPend = 0, filaSiguiente = null;
    async function leerEnFila(i, codigo) {
      const L = window.LECTOR;
      if (!editable()) return;
      leerTablas();
      if (i == null) i = filaSiguiente != null && lineas[filaSiguiente] && lineaVacia(lineas[filaSiguiente]) ? filaSiguiente : lineas.findIndex(lineaVacia);
      if (i < 0) { lineas.push(nuevaLinea()); i = lineas.length - 1; }
      const p = porCodigoProd(codigo) || L.buscar(productos, codigo);
      // Texto que no es un código (sin dígitos o con espacios): es la descripción de un servicio o producto escrita en el código.
      const txt = String(codigo || '').trim();
      if (!p && txt && (!/\d/.test(txt) || /\s/.test(txt))) {
        const x = lineas[i]; x.producto_id = null; x.producto_codigo = null; x.inventario = false;
        x.descripcion = [x.descripcion, txt.toUpperCase()].filter((y) => String(y || '').trim()).join(' ');
        lineaSel = i; repintar();
        const d = ctx.pDet.querySelector(`tr[data-linea="${i}"] [data-l=descripcion]`); if (d) { d.focus(); d.setSelectionRange(d.value.length, d.value.length); }
        return;
      }
      if (!p || p.estado !== 'ACTIVO') {
        L.pitar(false); repintar();
        L.mensaje(ctx.pDet, p ? `${p.nombre} está inactivo` : `El código ${L.limpio(codigo)} no existe en el catálogo de productos`, 'error');
        const inp = ctx.pDet.querySelector(`tr[data-linea="${i}"] [data-l=producto]`); if (inp) { inp.value = ''; inp.focus(); }
        return;
      }
      const tp = Number(ctx.pDet.querySelector('[name=tipo_precio_id]')?.value) || null;
      const x = lineas[i];
      // Si el producto ya está en otra fila se le suma 1 allí: no se repite el producto en otra línea.
      let destino = lineas.find((y, j) => j !== i && y.producto_id === p.id);
      if (destino) {
        destino.cantidad = Math.round(((Number(destino.cantidad) || 0) + 1) * 10000) / 10000;
        if (x && x.producto_id !== p.id) Object.assign(x, nuevaLinea());
      } else if (x && x.producto_id === p.id) {
        destino = x; x.cantidad = Math.round(((Number(x.cantidad) || 0) + 1) * 10000) / 10000;
      } else {
        destino = x || nuevaLinea(); if (!x) lineas.push(destino);
        llenarLinea(destino, p, tp); destino.cantidad = 1;
        await ponerLote(destino);
      }
      // La fila siguiente para la próxima lectura: la primera vacía después; si no hay, se crea sola.
      const k = lineas.indexOf(destino);
      let sig = lineas.findIndex((y, j) => j > Math.max(i, k) && lineaVacia(y));
      if (sig < 0) sig = lineas.findIndex((y) => lineaVacia(y));
      if (sig < 0) { lineas.push(nuevaLinea()); sig = lineas.length - 1; }
      lineaSel = k; filaSiguiente = sig;
      repintar();
      L.pitar(true);
      L.mensaje(ctx.pDet, `${p.nombre} · cantidad ${destino.cantidad}${destino.precio ? ` · Q ${fmt.monto(destino.precio)}` : ' · sin precio en este tipo de precio'}`, destino.precio ? 'ok' : 'aviso');
      ctx.pDet.querySelector(`tr[data-linea="${k}"]`)?.classList.add('lb-ultima');
      const tr = ctx.pDet.querySelector(`tr[data-linea="${sig}"]`);
      if (tr) { tr.scrollIntoView({ block: 'nearest' }); tr.querySelector('[data-l=producto]')?.focus(); }
    }
    async function ponerLote(x) {
      if (!x?.producto_id || x.tipo !== 'BIEN') return;
      try {
        const ls = await lotesDe(x.producto_id);
        const l = ls.find((a) => a.lote === x.lote) || ls[0];
        if (l) { x.lote = l.lote; if (l.vence) x.fecha_vencimiento = l.vence; }
      } catch { /* sin inventario: queda el lote del producto */ }
    }
    async function listaLotes(l) {
      const dl = ctx.pDet.querySelector('#vf-lotes'); if (!dl || !l?.producto_id) { if (dl) dl.innerHTML = ''; return; }
      const ls = await lotesDe(l.producto_id).catch(() => []);
      dl.innerHTML = ls.map((a) => `<option value="${esc(a.lote)}">Existencia ${fmt.monto(a.q)}${a.vence ? ` · vence ${esc(fmt.fechaDia(a.vence))}` : ''}</option>`).join('');
    }
    const nuevaLinea = () => ({ producto_id: null, producto_codigo: null, descripcion: '', tipo: 'BIEN', cantidad: 1, precio: 0, inventario: true, cpa: false, fecha_compromiso: '', unidad_medida: '', lote: '', registro_sanitario: '', fecha_vencimiento: '', fecha_fabricacion: '' });

    function pintarFiltros() {
      ctx.filtros('', '');
    }

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      const prueba = await sb.from('facturas_venta').select('id').limit(1);
      if (prueba.error) { ctx.espacio.innerHTML = `<section class="panel"><p class="vacio">${/facturas_venta/.test(prueba.error.message) ? 'Falta instalar el script 130 (facturas de venta) en Supabase.' : esc(prueba.error.message)}</p></section>`; return; }
      // Venta trasladada desde Ventas Inteligentes (factura preliminar aceptada): factura nueva ya llenada.
      let vi = null;
      if (extra === 'inteligente') {
        try { vi = JSON.parse(sessionStorage.getItem('fin-venta-inteligente') || 'null'); sessionStorage.removeItem('fin-venta-inteligente'); } catch { /* sin almacenamiento */ }
        vi = vi || window.VENTA_INTELIGENTE || null; window.VENTA_INTELIGENTE = null;
        if (vi) { ctx.sel.org = vi.org; ctx.sel.loc = vi.loc; ventaVI = vi.venta_id || null; envioOrigen = vi.envio_id || null; cobroAlm = vi.alm_cobro_id || null; }
      }
      let pedida = null;
      if (extra && /^\d+$/.test(String(extra))) {
        pedida = (await sb.from('facturas_venta').select('*').eq('id', Number(extra)).maybeSingle()).data;
        const l = pedida && ctx.localidad(pedida.localidad_id);
        if (l) { ctx.sel.org = l.organizacion_id; ctx.sel.loc = l.id; }
      }
      pintarFiltros();
      await cargarLocalidad();
      if (vi) {
        await abrir(null);
        const c = cliente(vi.cliente_id);
        const fecha = new Date(`${vi.fecha}T${new Date().toTimeString().slice(0, 5)}:00`).toISOString();
        lineas = vi.lineas.map((x) => ({ ...nuevaLinea(), ...x }));
        pintar({ ...valoresNuevos(), fecha_emision: fecha, ...(c ? datosCliente(c, fecha) : {}) });
        window.FIN.aviso(vi.origen === 'ENVIO' ? `Envío ${vi.envio_numero || ''} trasladado: revisa la factura y guárdala` : (vi.alm_cobro_id ? 'Cobro del almacén: revisa la factura y guárdala' : 'Venta trasladada desde Ventas Inteligentes: revisa la factura y guárdala'));
        return;
      }
      if (pedida) return abrir(pedida);
      abrir(null);
    }
    let locCargada = null; // empresa cuyos clientes, vendedores, bodegas y catálogos están cargados
    async function cargarLocalidad() {
      lotesInv.clear();
      const loc = ctx.sel.loc || 0;
      locCargada = loc;
      const [c, v, p, b, pr, pp] = await Promise.all([
        window.UI.todo(sb.from('clientes').select('*').eq('localidad_id', loc).order('nombre').order('id')),
        window.UI.todo(sb.from('vendedores').select('id, codigo, nombre, activo').eq('localidad_id', loc).order('codigo').order('id')),
        sb.from('tipos_precio').select('id, codigo, nombre, activo').eq('localidad_id', loc).order('codigo'),
        sb.from('bodegas').select('id, codigo, nombre, estado').eq('localidad_id', loc).order('codigo'),
        sb.from('productos').select('*, tipos_medida(nombre), tipos_producto(nombre)').eq('localidad_id', loc).order('codigo'),
        sb.from('producto_precios').select('producto_id, tipo_precio_id, precio').eq('localidad_id', loc)
      ]);
      clientes = c.data || []; vendedores = v.data || []; precios = p.data || []; bodegas = b.data || []; productos = pr.data || []; preciosProd = pp.data || [];
      [contables, centros] = await Promise.all([ctx.cuentasContables(), centrosLocalidad()]);
      const { data: tr } = await sb.from('transacciones_contables').select('numero, descripcion').eq('localidad_id', loc);
      transacciones = tr || [];
      await cargarOrdenesOT();
    }
    // Datos FEL de la factura certificada → orden de trabajo enlazada (tarjeta «Factura de venta» de la orden).
    const diaLocal = (t) => { if (!t) return null; const d = new Date(t); if (isNaN(d)) return String(t).slice(0, 10); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
    async function felAOrden(fv) {
      if (!esTecnoalsa() || !fv?.autorizacion) return;
      const datos = { fel_serie: fv.serie || null, fel_numero: fv.numero_dte || null, fel_autorizacion: fv.autorizacion || null, fel_fecha: diaLocal(fv.fecha_certificacion || fv.fecha_emision), fel_monto: Number(fv.total || 0), fel_cliente: fv.nombre || null };
      const u = await sb.from('nom_ordenes_trabajo').update(datos).eq('factura_venta_id', fv.id).select('id, numero');
      if (u.error) return window.FIN.aviso(`La factura se certificó, pero no se guardó en su orden de trabajo: ${window.UI.traducirError(u.error)}`);
      (u.data || []).forEach((x) => { const o = ordenesOT.find((y) => y.id === x.id); if (o) Object.assign(o, datos); });
      if (u.data?.length) setTimeout(() => window.FIN.aviso(`Datos FEL guardados en la orden de trabajo Nº ${u.data.map((x) => nroOT(x.numero)).join(', ')}`), 2600);
    }
    async function cargarOrdenesOT() {
      ordenesOT = []; otSel = null;
      if (!esTecnoalsa()) return;
      const r = await sb.from('nom_ordenes_trabajo').select('*').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').order('numero', { ascending: false }).limit(500);
      ordenesOT = r.error ? [] : (r.data || []);
    }
    // Campo «Orden de trabajo» del encabezado: buscador en una factura nueva; la orden enlazada en una registrada.
    function campoOT(f, ed) {
      if (!esTecnoalsa()) return '';
      const o = f ? ordenDeFactura(f.id) : ordenesOT.find((x) => x.id === otSel);
      const ficha = (x) => `<span class="vf-ot-ficha" title="Orden de trabajo ${esc(textoOT(x))}"><b>Nº ${nroOT(x.numero)}</b><span>${esc(x.cliente_nombre || '')}</span><span>${x.cliente_nit ? `NIT ${esc(x.cliente_nit)}` : 'Sin NIT'}</span><span>${esc(fechaOT(x.fecha_ingreso))}</span></span>`;
      if (o) return `<div class="vf-ot"><span class="vf-ot-et"><i class="ti ti-tool" aria-hidden="true"></i> Orden de trabajo</span>${ficha(o)}${!f && ed ? '<button type="button" class="icono-boton" data-accion="ot-quitar" title="Quitar la orden de trabajo" aria-label="Quitar la orden"><i class="ti ti-x" aria-hidden="true"></i></button>' : ''}</div>`;
      if (f || !ed) return '';
      const pend = ordenesOT.filter((x) => !x.factura_venta_id);
      return `<label class="vf-ot"><span class="vf-ot-et"><i class="ti ti-tool" aria-hidden="true"></i> Orden de trabajo</span>
        <input list="vf-ots" data-ot-buscar placeholder="${pend.length ? `No., cliente, NIT o fecha (${pend.length} sin facturar)` : 'No hay órdenes sin facturar'}" autocomplete="off" aria-label="Orden de trabajo" ${pend.length ? '' : 'disabled'}>
        <datalist id="vf-ots">${pend.map((x) => `<option value="${esc(textoOT(x))}">${esc(x.estado || '')}</option>`).join('')}</datalist></label>`;
    }
    // Llena la factura con la orden: cliente (del catálogo por NIT o nombre; si no, los datos de la orden) y líneas (materiales y mano de obra).
    async function aplicarOT(o) {
      const form = ctx.pDet.querySelector('.vf-form'); if (!form) return;
      if (!confirm(`¿Llenar la factura con la orden de trabajo Nº ${nroOT(o.numero)} de ${o.cliente_nombre || ''}?\nSe reemplazan el cliente y las líneas del detalle.`)) { const i = form.querySelector('[data-ot-buscar]'); if (i) i.value = ''; return; }
      const r = await sb.from('nom_orden_trabajo_materiales').select('*').eq('orden_id', o.id).order('linea');
      const mats = (r.data || []).filter((m) => String(m.descripcion || '').trim() && Number(m.valor || 0) > 0);
      const limpio = (x) => String(x || '').replace(/[^0-9A-Z]/gi, '').toUpperCase();
      const nit = limpio(o.cliente_nit);
      const c = (nit && nit !== 'CF' && clientes.find((x) => limpio(x.documento) === nit)) || clientes.find((x) => String(x.nombre || '').trim().toUpperCase() === String(o.cliente_nombre || '').trim().toUpperCase());
      const esServ = (m) => /SERVICIO|HORA/i.test(m.unidad || '') || /MANO DE OBRA|SERVICIO|REVISI[OÓ]N|DIAGN[OÓ]STICO|VISITA/i.test(m.descripcion || '');
      lineas = mats.map((m) => { const q = Number(m.cantidad) > 0 ? Number(m.cantidad) : 1; return { ...nuevaLinea(), descripcion: String(m.descripcion).trim().toUpperCase(), tipo: esServ(m) ? 'SERVICIO' : 'BIEN', cantidad: q, precio: Math.round(Number(m.valor) / q * 1e6) / 1e6, inventario: false, unidad_medida: m.unidad || '' }; });
      if (!lineas.length) lineas = [{ ...nuevaLinea(), descripcion: `SERVICIO TÉCNICO SEGÚN ORDEN DE TRABAJO No. ${nroOT(o.numero)}`.trim(), tipo: 'SERVICIO', cantidad: 1, precio: Number(o.total || 0), inventario: false }];
      const hayB = lineas.some((x) => x.tipo === 'BIEN'), hayS = lineas.some((x) => x.tipo === 'SERVICIO');
      const fecha = new Date().toISOString();
      const deCliente = c ? datosCliente(c, fecha) : { cliente_id: null, cliente_codigo: '', nombre: o.cliente_nombre || '', nit: o.cliente_nit || 'CF', consumidor_final: !o.cliente_nit || /^C\.?F\.?$/i.test(o.cliente_nit), contacto: o.cliente_encargado || '', telefono: o.cliente_telefono || '', direccion: o.cliente_direccion || '' };
      otSel = o.id; lineaSel = 0;
      repintar({ ...deCliente, ...(c ? {} : { correo: '', direccion_envio: '' }), contacto: deCliente.contacto || o.cliente_encargado || '', clasificacion: hayB && hayS ? 'BIENES Y SERVICIOS' : hayS ? 'SERVICIOS' : 'BIENES' });
      window.FIN.aviso(`Factura llenada con la orden Nº ${nroOT(o.numero)}${c ? '' : ' (el cliente no está en el catálogo: revisa sus datos)'}`);
    }
    async function centrosLocalidad() {
      if (!ctx.sel.loc) return [];
      const { data: k } = await sb.from('catalogos_centros').select('id').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('version', { ascending: false }).limit(1);
      if (!k?.[0]) return [];
      const { data } = await sb.from('centros_costo').select('id, codigo, nombre, centro_mayor_id, vigente').eq('catalogo_id', k[0].id).order('codigo');
      const padres = new Set((data || []).map((x) => x.centro_mayor_id).filter(Boolean));
      return (data || []).map((x) => ({ ...x, movimiento: !padres.has(x.id) && x.vigente }));
    }

    // Certificación en línea con COFIDI (Edge Function «fel-cofidi»).
    async function certificar() {
      const f = actual; if (!f || certificada() || f.estado !== 'FACTURADA') return;
      if (!confirm(`¿Certificar con COFIDI la factura interna ${f.numero} por ${fmt.monto(f.total)}?`)) return;
      window.FIN.aviso('Enviando la factura a COFIDI…');
      try {
        const r = await window.FEL_COFIDI.enviar(sb, { origen: 'FACTURA', id: f.id, proceso: 'CERTIFICAR' });
        if (!r?.ok) throw new Error(r?.mensaje || r?.error || 'COFIDI no certificó la factura.');
        const { data } = await sb.from('facturas_venta').select('*').eq('id', f.id).single();
        if (data) await felAOrden(data);
        await abrir(data);
        window.FIN.aviso(`Factura certificada · Serie ${r.serie || ''} · DTE ${r.numero_dte || ''}`);
      } catch (e) { alert(`No se certificó la factura: ${e.message}`); }
    }

    async function abrir(f) {
      // La factura se muestra con los catálogos de su propia empresa (aunque la pantalla se haya iniciado con otra).
      if (f && f.localidad_id !== locCargada) { ctx.sel.loc = f.localidad_id; ctx.sel.org = f.organizacion_id; pintarFiltros(); await cargarLocalidad(); }
      else if (f && ctx.pFil.querySelector('[name=loc]')?.value !== String(f.localidad_id)) pintarFiltros();
      actual = f; modificando = false; lineaSel = 0; otSel = null; paleta = f ? null : 'CLIENTE';
      lineas = []; conta = []; pagos = []; inventario = [];
      // Abierta desde el listado: el listado se conserva y se refresca; si no, se vuelve a consultar con el cliente de la factura.
      if (f && pestana === 'LISTADO' && listado) await cargarListado();
      else { listado = null; vendidos = null; listaVista = 'FACTURAS'; listaTexto = f?.nombre || ''; if (pestana === 'LISTADO' && !f) pestana = 'DETALLE'; }
      if (f) {
        const [l, c, p] = await Promise.all([
          sb.from('factura_venta_lineas').select('*').eq('factura_id', f.id).order('linea'),
          sb.from('factura_venta_contable').select('*, cuentas(codigo, nombre)').eq('factura_id', f.id).order('linea'),
          sb.from('factura_venta_pagos').select('*').eq('factura_id', f.id).order('fecha')
        ]);
        lineas = (l.data || []).map((x) => ({ ...x, fecha_compromiso: x.fecha_compromiso || '', fecha_vencimiento: x.fecha_vencimiento || '', fecha_fabricacion: x.fecha_fabricacion || '' }));
        // La cuenta puede ser de otro catálogo (p. ej. la versión 1 de las facturas migradas): su código y nombre vienen con la línea.
        conta = (c.data || []).map((x) => ({ cuenta_id: x.cuenta_id, codigo: x.cuentas?.codigo || '', nombre: x.cuentas?.nombre || '', centro_id: x.centro_id, concepto: x.concepto || '', debe: Number(x.debe), haber: Number(x.haber), debe_mi: x.debe_mi == null ? null : Number(x.debe_mi), haber_mi: x.haber_mi == null ? null : Number(x.haber_mi) }));
        let pd = p.data || [];
        if (!p.error) {
          const pr = await sb.from('factura_venta_pagos').select('id, recibos_venta(id, numero, serie, recibo_fisico, fecha, estado, situacion)').eq('factura_id', f.id);
          conRecibos = !pr.error;
          if (conRecibos) { const rec = new Map((pr.data || []).map((x) => [x.id, x.recibos_venta])); pd = pd.map((x) => ({ ...x, recibo: rec.get(x.id) || null })); }
        }
        pagos = pd.map((x) => ({ fecha: x.fecha, forma: x.forma, documento: x.documento || '', banco: x.banco || '', valor: Number(x.valor), recibo_id: x.recibo_id || null, recibo: x.recibo || null }));
        poliza = null;
        if (f.partida_id) { const { data: pz } = await sb.from('partidas').select('anio, mes, numero').eq('id', f.partida_id).maybeSingle(); poliza = pz || null; }
        const ids = lineas.map((x) => x.id);
        if (ids.length) { const { data } = await sb.from('inventario_movimientos').select('fecha, cantidad, costo_unitario, lote, fecha_vencimiento, bodega_id, producto_id, factura_linea_id').in('factura_linea_id', ids); inventario = data || []; }
      } else lineas = [nuevaLinea()];
      pintar();
    }

    // Datos de la factura que vienen del cliente.
    function datosCliente(c, fecha) {
      return { cliente_codigo: c.codigo, cliente_id: c.id, nombre: c.nombre, nit: c.tipo_documento === 'CF' ? 'CF' : c.documento, consumidor_final: c.tipo_documento === 'CF', contacto: c.contacto || '', telefono: c.telefono || '',
        correo: c.correo || '', direccion: c.direccion || '', direccion_envio: c.direccion_envio || '', nit_externo: c.nit_externo || '', vendedor_id: c.vendedor_id, tipo_precio_id: c.tipo_precio_id, bodega_id: c.bodega_id,
        forma_pago: c.forma_pago || 'CONTADO', dias_credito: c.dias_credito || 0, fecha_cobro: c.forma_pago === 'CRÉDITO' ? sumar(c.dias_credito, fecha) : '', modo_entrega: c.modo_entrega || 'OFICINA',
        agente_retenedor: !!c.agente_retenedor, incoterm: c.exp_incoterm || '' };
    }
    const valoresNuevos = () => {
      const gtq = ctx.monedaBase();
      return { tipo_factura: 'FACTURA NORMAL', tipo_dte: 'FACT', tipo_documento: '', serie: '', numero_dte: '', autorizacion: '', fecha_emision: new Date().toISOString(), moneda_id: gtq?.id, tipo_cambio: 7.7,
        cliente_id: null, cliente_codigo: '', nombre: '', nit: '', consumidor_final: false, nit_externo: '', contacto: '', telefono: '', correo: '', direccion: '', direccion_envio: '', lab_fab: '', generico: false,
        vendedor_id: null, tipo_precio_id: null, bodega_id: null, forma_pago: 'CONTADO', dias_credito: 0, contrasena: '', fecha_cobro: '', modo_entrega: 'OFICINA', unificar_productos: false,
        exento_iva: false, agente_retenedor: false, pct_retencion_iva: 0, retencion_isr: false, monto_retencion_isr: 0, clasificacion: 'BIENES', cuenta_por_cobrar: 'C X C', incoterm: '', observaciones: '' };
    };
    const opt = (l, id, txt = (x) => `${x.codigo} · ${esc(x.nombre)}`) => `<option value="">—</option>${l.filter((x) => (x.activo !== false && (x.estado === undefined || x.estado === 'ACTIVO' || x.estado === 'A')) || x.id === id).map((x) => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${txt(x)}</option>`).join('')}`;
    const fechaLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
    const sumar = (dias, desde) => { const d = desde ? new Date(desde) : new Date(); d.setDate(d.getDate() + Number(dias || 0)); return d.toISOString().slice(0, 10); };

    // Resumen de cada paleta plegada (se actualiza al cambiar el encabezado).
    function resumenPal(v) {
      const nom = (lista, id) => lista.find((x) => x.id === id)?.nombre || '';
      return {
        CLIENTE: [v.cliente_codigo, v.nombre, v.consumidor_final ? 'CF' : v.nit ? `NIT ${v.nit}` : ''].filter((x) => x != null && x !== '').join(' · ') || 'Elija el cliente',
        FEL: [v.tipo_dte, v.serie ? `${v.serie}-${v.numero_dte || ''}` : '', ctx.monedas.find((x) => x.id === v.moneda_id)?.nombre || ''].filter(Boolean).join(' · '),
        VENTA: [v.forma_pago === 'CRÉDITO' ? `Crédito ${v.dias_credito || 0} días` : v.forma_pago, nom(bodegas, v.bodega_id), nom(precios, v.tipo_precio_id)].filter(Boolean).join(' · '),
        IMP: [v.exento_iva ? 'Exento' : 'Con IVA', v.agente_retenedor ? `Ret. IVA ${v.pct_retencion_iva || 0}%` : '', v.retencion_isr ? 'Ret. ISR' : ''].filter(Boolean).join(' · '),
        CONTROL: `Interno ${actual ? actual.numero : 'automático'}`,
      };
    }
    function pintar(v0) {
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-file-invoice'); return; }
      const f = actual;
      const ed = editable();
      const dis = ed ? '' : 'disabled';
      const v = v0 || (f ? { ...f } : valoresNuevos());
      const total = fmt.redondear(lineas.reduce((t, l) => t + Number(l.cantidad || 0) * Number(l.precio || 0), 0));
      const tc = Number(v.tipo_cambio || 1) || 1;
      const pagado = fmt.redondear(pagos.reduce((t, p) => t + Number(p.valor || 0), 0));
      const iva = v.exento_iva ? 0 : fmt.redondear(total * 12 / 112);
      const retIva = v.agente_retenedor ? fmt.redondear(iva * Number(v.pct_retencion_iva || 0) / 100) : 0;
      const saldo = v.estado === 'ANULADA' ? 0 : Math.max(0, fmt.redondear(total - retIva - Number(v.monto_retencion_isr || 0) - pagado));
      const marca = !f ? '<span class="pc-marca pendiente">Sin registrar</span>' : f.estado === 'ANULADA' ? '<span class="pc-marca anulada">Anulada</span>' : `<span class="pc-marca aprobada">Facturada</span>${certificada() ? ' <span class="pc-marca definitiva">Certificada</span>' : ''}`;
      const puede = ctx.admin && f && f.estado === 'FACTURADA' && !modificando;
      const l = lineas[lineaSel] || null;
      const res = resumenPal(v);
      const pal = (k, ic, t, html, extra = '') => `<section class="vfp-pal${paleta === k ? ' abierta' : ''}" data-pal="${k}">
                <button type="button" class="vfp-cab" data-paleta="${k}" aria-expanded="${paleta === k}"><i class="ti ${ic}" aria-hidden="true"></i><b>${t}</b>${extra}<small data-pal-res="${k}">${esc(res[k] || '')}</small><i class="ti ti-chevron-down vfp-flecha" aria-hidden="true"></i></button>
                <div class="vfp-cuerpo">${html}</div></section>`;
      ctx.pDet.innerHTML = `
        <form class="tk-form ta-form bm-form vf-form vf-b" novalidate>
          <header class="tk-titulo bm-titulo">
            <div class="tk-titulo-texto"><small>Facturas Ventas · ${esc(ctx.localidad(f?.localidad_id || ctx.sel.loc)?.codigo || '')} ${esc(ctx.localidad(f?.localidad_id || ctx.sel.loc)?.nombre_comercial || '')}</small><h2>${f ? `Factura ${esc(f.serie ? `${f.serie}-${f.numero_dte || f.numero}` : `interna ${f.numero}`)}` : 'Nueva factura'}</h2></div>
            ${campoOT(f, ed)}
            <div class="tk-marcas">${marca}${modificando ? '<span class="pc-marca pendiente"><i class="ti ti-pencil" aria-hidden="true"></i> Modificando</span>' : ''}</div>
            <div class="tk-titulo-acciones">
              ${f && window.FIN.puedeVerModulo?.('canalizacion') ? `<a class="boton secundario-sm" href="canalizacion.html?empresa=${f.localidad_id}#/factura/${f.id}" target="_blank" rel="noopener"><i class="ti ti-filter-dollar" aria-hidden="true"></i> Canalización Clientes</a>` : ''}
              <a class="boton secundario-sm" href="#/facturacion/consulta-de-facturas"><i class="ti ti-file-search" aria-hidden="true"></i> Consulta</a>
              <button type="button" class="boton secundario-sm bca-pdf" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> Imprimir en PDF</button>
              <button type="button" class="boton cqc-excel" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Generar Excel</button>
              ${ctx.admin && !modificando ? `<button type="button" class="boton ${ed ? 'secundario-sm' : 'primario-sm'}" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Nueva</button>` : ''}
              ${puede ? '<button type="button" class="boton secundario-sm rp-peligro" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''}
              ${puede && !certificada() ? '<button type="button" class="boton primario-sm" data-accion="modificar"><i class="ti ti-pencil" aria-hidden="true"></i> Modificar</button>' : ''}
              ${modificando ? '<button type="button" class="boton secundario-sm" data-accion="cancelar"><i class="ti ti-x" aria-hidden="true"></i> Cancelar</button>' : ''}
              ${ed ? `<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${f ? 'Guardar cambios' : 'Registrar'}</button>` : ''}
            </div>
          </header>
          <p class="modal-error tk-error" role="alert"></p>
          ${f?.estado === 'ANULADA' ? `<p class="tk-aviso bm-anulado"><i class="ti ti-ban" aria-hidden="true"></i> Anulada por ${esc(f.anulada_por || '')} el ${esc(fmt.fechaHora(f.anulada_en))}: ${esc(f.motivo_anulacion || '')}</p>` : ''}
          <div class="vfa vfb2">
            <aside class="vfp" aria-label="Datos de la factura">
              <section class="vfb-card vfb-resumen vfa-resumen vfp-resumen">
                <div><span>Subtotal</span><b data-calc="subtotal">${fmt.monto(total - iva)}</b></div>
                <div><span>IVA</span><b data-calc="iva">${fmt.monto(iva)}</b></div>
                ${retIva || v.agente_retenedor ? `<div><span>Retención IVA</span><b data-calc="retiva2">${fmt.monto(retIva)}</b></div>` : ''}
                ${Number(v.monto_retencion_isr || 0) ? `<div><span>Retención ISR</span><b>${fmt.monto(v.monto_retencion_isr)}</b></div>` : ''}
                <div class="vfb-total"><span>Total</span><b data-calc="total">${esc(sim(v.moneda_id))} ${fmt.monto(total)}</b></div>
                <div><span>Valor MI</span><b data-calc="mi">${fmt.monto(total / tc)}</b></div>
                <div><span>Pagado</span><b data-calc="pagado">${fmt.monto(pagado)}</b></div>
                <div class="vf-saldo"><span>Saldo</span><b data-calc="saldo">${fmt.monto(saldo)}</b></div>
              </section>
              ${pal('CLIENTE', 'ti-user', 'Cliente', `
                <div class="dpb-g vfb-g1">
                  <div class="campo"><span>Código</span><div class="lov-campo"><input list="vf-clientes" name="cliente_codigo" value="${esc(String(v.cliente_codigo ?? ''))}" placeholder="Código o nombre" aria-label="Código del cliente" ${dis}><button type="button" class="icono-boton lov-btn" data-accion="lov-clientes" title="Lista de clientes (${clientes.length})" aria-label="Lista de clientes" ${dis}><i class="ti ti-dots" aria-hidden="true"></i></button></div></div>
                  <label class="campo"><span>Cliente *</span><input name="nombre" value="${esc(v.nombre || '')}" maxlength="150" ${dis}></label>
                  <label class="campo"><span>NIT</span><input name="nit" value="${esc(v.consumidor_final ? 'CF' : v.nit || '')}" maxlength="25" ${dis || (v.consumidor_final ? 'disabled' : '')}></label>
                  <label class="pc-check vf-chk"><input type="checkbox" name="consumidor_final" ${v.consumidor_final ? 'checked' : ''} ${dis}> C. F.</label>
                  <label class="campo"><span>Teléfono</span><input name="telefono" value="${esc(v.telefono || '')}" maxlength="40" ${dis}></label>
                  <label class="campo"><span>Contacto</span><input name="contacto" value="${esc(v.contacto || '')}" maxlength="100" ${dis}></label>
                </div>
                <div class="dpb-g vfb-g2">
                  <label class="campo"><span>Dirección</span><input name="direccion" value="${esc(v.direccion || '')}" maxlength="300" ${dis}></label>
                  <label class="campo"><span>Dirección de envío</span><input name="direccion_envio" value="${esc(v.direccion_envio || '')}" maxlength="300" ${dis}></label>
                  <label class="campo"><span>Correo</span><input name="correo" value="${esc(v.correo || '')}" maxlength="120" ${dis}></label>
                  <label class="campo"><span>NIT externo</span><input name="nit_externo" value="${esc(v.nit_externo || '')}" maxlength="40" ${dis}></label>
                  <label class="campo"><span>Lab. fab.</span><input name="lab_fab" value="${esc(v.lab_fab || '')}" maxlength="120" ${dis}></label>
                  <label class="pc-check vf-chk"><input type="checkbox" name="generico" ${v.generico ? 'checked' : ''} ${dis}> Genérico</label>
                </div>
                <datalist id="vf-clientes">${clientes.map((c) => `<option ${c.estado === 'INACTIVO' ? 'label="Inactivo" ' : ''}value="${esc(c.nombre)}${c.tipo_documento !== 'CF' && c.documento ? ` · NIT ${esc(c.documento)}` : ''} — ${c.codigo}"></option>`).join('')}</datalist>`)}
              ${pal('FEL', 'ti-certificate', 'Documento FEL', `
                ${window.UI.felBanda([{ t: 'Serie', name: 'serie', v: v.serie, max: 20 }, { t: 'No. DTE', name: 'numero_dte', v: v.numero_dte, max: 20 }, { t: 'No. de autorización', name: 'autorizacion', v: v.autorizacion, max: 60, ph: 'Lo asigna COFIDI al certificar' }], { dis, clase: 'fel-tres' })}
                <div class="vfb-g fel-g5">
                  <label class="campo"><span>Tipo de factura</span><select name="tipo_factura" ${dis}>${TIPOS_FACTURA.map((t) => `<option ${v.tipo_factura === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
                  <label class="campo"><span>Tipo DTE</span><select name="tipo_dte" ${dis}>${TIPOS_DTE.map(([k, t]) => `<option value="${k}" ${v.tipo_dte === k ? 'selected' : ''} title="${t}">${k}</option>`).join('')}</select></label>
                  <label class="campo"><span>Tipo de documento</span><input name="tipo_documento" value="${esc(v.tipo_documento || '')}" maxlength="80" placeholder="Ej. Factura cambiaria · genéricos" ${dis}></label>
                  <label class="campo"><span>Moneda</span><select name="moneda_id" ${dis}>${ctx.monedas.map((x) => `<option value="${x.id}" ${v.moneda_id === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>
                  <label class="campo"><span>Cambio</span><input type="number" step="any" min="0" name="tipo_cambio" value="${esc(String(v.tipo_cambio ?? 1))}" ${dis}></label>
                </div>`, window.UI.felMarca(!!v.autorizacion, v.estado === 'ANULADA'))}
              ${pal('VENTA', 'ti-briefcase', 'Venta y crédito', `
                <div class="vfb-g">
                  <label class="campo vfb-c2"><span>Vendedor</span><select name="vendedor_id" ${dis}>${opt(vendedores, v.vendedor_id)}</select></label>
                  <label class="campo vfb-c2"><span>Tipo de precio</span><select name="tipo_precio_id" ${dis}>${opt(precios, v.tipo_precio_id)}</select></label>
                  <label class="campo vfb-c2"><span>Bodega</span><select name="bodega_id" ${dis}>${opt(bodegas, v.bodega_id)}</select></label>
                  <label class="campo"><span>Pago</span><select name="forma_pago" ${dis}>${['CONTADO', 'CRÉDITO'].map((x) => `<option ${v.forma_pago === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
                  <label class="campo"><span>Días</span><input type="number" min="0" max="365" name="dias_credito" value="${esc(String(v.dias_credito ?? 0))}" ${dis || (v.forma_pago === 'CONTADO' ? 'disabled' : '')}></label>
                  <label class="campo"><span>Cobro</span><input type="date" name="fecha_cobro" value="${esc(v.fecha_cobro || '')}" ${dis}></label>
                  <label class="campo"><span>Contraseña</span><input name="contrasena" value="${esc(v.contrasena || '')}" maxlength="40" ${dis}></label>
                  <label class="campo"><span>Entrega</span><select name="modo_entrega" ${dis}>${ENTREGAS.map((x) => `<option ${v.modo_entrega === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
                  <label class="pc-check vf-chk"><input type="checkbox" name="unificar_productos" ${v.unificar_productos ? 'checked' : ''} ${dis}> Unificar</label>
                </div>`)}
              ${pal('IMP', 'ti-receipt-tax', 'Impuestos y cobro', `
                <div class="vf-checks">
                  <label class="pc-check"><input type="checkbox" name="exento_iva" ${v.exento_iva ? 'checked' : ''} ${dis}> Exento de IVA</label>
                  <label class="pc-check"><input type="checkbox" name="agente_retenedor" ${v.agente_retenedor ? 'checked' : ''} ${dis}> Agente retenedor</label>
                  <label class="pc-check"><input type="checkbox" name="retencion_isr" ${v.retencion_isr ? 'checked' : ''} ${dis}> Retención ISR</label>
                </div>
                <div class="vfb-g">
                  <label class="campo"><span>% ret. IVA</span><input type="number" step="0.01" min="0" max="100" name="pct_retencion_iva" value="${esc(String(v.pct_retencion_iva ?? 0))}" ${dis || (v.agente_retenedor ? '' : 'disabled')}></label>
                  <label class="campo"><span>Retenido</span><input value="${fmt.monto(retIva)}" disabled data-calc="retiva"></label>
                  <label class="campo"><span>Ret. ISR</span><input type="number" step="0.01" min="0" name="monto_retencion_isr" value="${esc(String(v.monto_retencion_isr ?? 0))}" ${dis || (v.retencion_isr ? '' : 'disabled')}></label>
                  <label class="campo"><span>Clasif.</span><select name="clasificacion" ${dis}>${CLASIFICACIONES.map((x) => `<option ${v.clasificacion === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
                  <label class="campo vfb-c2"><span>Cuenta x cobrar</span><select name="cuenta_por_cobrar" ${dis}>${['C X C', 'CONTADO'].map((x) => `<option ${v.cuenta_por_cobrar === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
                  <label class="campo vfb-c2"><span>Incoterm</span><select name="incoterm" ${dis}><option value="">—</option>${INCOTERMS.map((x) => `<option ${v.incoterm === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
                </div>`)}
              ${pal('CONTROL', 'ti-info-circle', 'Datos de control', `<div class="vfp-control">
              <span><small>Interno</small><b>${f ? `${f.no_interno ? `${esc(f.no_interno)} · ` : ''}${f.numero}` : 'Automático'}</b></span>
              <span><small>Emisión</small><b>${esc(fmt.fechaHora(v.fecha_emision))}</b></span>
              <span><small>Certificación</small><b>${v.fecha_certificacion ? esc(fmt.fechaHora(v.fecha_certificacion)) : '—'}</b></span>
              <span><small>Usuario</small><b>${esc(f ? f.usuario || '' : (ctx.yo.usuario || '').toUpperCase())}</b></span>
              <span><small>Certificador</small><b>COFIDI</b></span>
              ${v.autorizacion ? `<span><small>Autorización</small><b>${esc(v.autorizacion)}</b></span>` : ''}
              </div>`)}
            </aside>
          <section class="bm-pestanas">
            <div class="bm-tabs-barra">
              <div class="rp-pestanas" role="tablist">${PESTANAS.map(([k, t, i]) => `<button type="button" role="tab" data-pestana="${k}" class="${pestana === k ? 'activa' : ''}" aria-selected="${pestana === k}"><i class="ti ${i}" aria-hidden="true"></i> ${t}${k === 'DETALLE' ? ` <b>${lineas.length}</b>` : k === 'PAGOS' && pagos.length ? ` <b>${pagos.length}</b>` : ''}</button>`).join('')}</div>
              <span class="vf-tab-acc">${pestana === 'CONTABLE' ? (() => { const t = v.transaccion_anterior != null ? transacciones.find((x) => Number(x.numero) === Number(v.transaccion_anterior)) : null; return `<span class="vf-transaccion" title="Transacción contable"><span class="vf-tr-rotulo">Transacción</span><b class="vf-tr-num">${v.transaccion_anterior != null ? esc(String(v.transaccion_anterior)) : '—'}</b><span class="vf-tr-desc">${esc(t?.descripcion || (v.transaccion_anterior != null ? 'Transacción del sistema anterior' : 'Sin transacción contable'))}</span><span class="vf-tr-cuadre" data-cuadre></span></span>`; })() : ''}${ed && pestana === 'DETALLE' ? '<button type="button" class="boton secundario-sm" data-accion="linea"><i class="ti ti-plus" aria-hidden="true"></i> Producto</button><button type="button" class="boton secundario-sm" data-accion="linea-servicio" title="Agrega una línea de servicio: se describe a mano y no descarga inventario"><i class="ti ti-plus" aria-hidden="true"></i> Servicio</button>' : ''}${ed && pestana === 'CONTABLE' ? '<button type="button" class="boton secundario-sm" data-accion="conta"><i class="ti ti-plus" aria-hidden="true"></i> Línea contable</button>' : ''}${pestana === 'PAGOS' && f && conRecibos && f.estado === 'FACTURADA' && Number(f.saldo) > 0 ? `<a class="boton secundario-sm" href="#/facturacion/recibos/factura-${f.id}" title="Nuevo recibo con esta factura"><i class="ti ti-receipt-2" aria-hidden="true"></i> Registrar recibo</a>` : ''}${ctx.admin && pestana === 'PAGOS' && (ed || puede) ? '<button type="button" class="boton secundario-sm" data-accion="pago"><i class="ti ti-plus" aria-hidden="true"></i> Pago manual</button>' : ''}</span>
            </div>
            <div class="bm-panel" data-panel="DETALLE" ${pestana === 'DETALLE' ? '' : 'hidden'}>
              <div class="vf-detalle">
                ${ed ? window.LECTOR.barra({ placeholder: 'Escanee para vender (repetir suma 1)' }) : ''}
                <div class="pc-lineas"><table class="vf-lineas"><thead><tr><th class="pc-n">#</th><th class="vf-c-prod">Código</th><th class="vf-c-desc">Descripción del producto o servicio</th><th class="vf-c-tipo">Bien / servicio</th><th class="num vf-c-num">Cantidad</th><th class="num vf-c-num">Precio Q</th><th class="num vf-c-num">Total Q</th><th class="num vf-c-num">Precio MI</th><th class="num vf-c-num">Total MI</th><th class="vf-c-chk" title="Descarga del inventario">Inv.</th><th class="vf-c-chk" title="C.P.A.">CPA</th><th class="vf-c-fecha">Fecha comp.</th><th class="pq-x"></th></tr></thead>
                  <tbody>${lineas.map((x, i) => filaLinea(x, i, ed, tc)).join('') || '<tr><td colspan="13" class="tk-vacio">Sin productos.</td></tr>'}</tbody>
                  <tfoot><tr><td colspan="4">Totales</td><td class="num" data-calc="cant">${fmt.monto(lineas.reduce((t, x) => t + Number(x.cantidad || 0), 0))}</td><td></td><td class="num" data-calc="tq">${fmt.monto(total)}</td><td></td><td class="num" data-calc="tmi">${fmt.monto(total / tc)}</td><td colspan="4"></td></tr></tfoot></table></div>
                <aside class="vf-lado vfd-lado" aria-label="Datos de la línea">${l ? `
                <small>Línea ${lineaSel + 1}</small>
                <label class="campo"><span>Unidad de medida</span><input data-lado="unidad_medida" value="${esc(l.unidad_medida || '')}" maxlength="60" ${dis}></label>
                ${l.tipo === 'SERVICIO' ? '<p class="vf-serv-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Servicio: no lleva lote, registro sanitario ni vencimiento, y no descarga inventario.</p>' : `<label class="campo"><span>Lote</span><input data-lado="lote" list="vf-lotes" value="${esc(l.lote || '')}" maxlength="40" placeholder="Lote del inventario" ${dis}></label>
                <label class="campo"><span>Registro sanitario</span><input data-lado="registro_sanitario" value="${esc(l.registro_sanitario || '')}" maxlength="60" ${dis}></label>
                <label class="campo"><span>Fecha de vencimiento</span><input type="date" data-lado="fecha_vencimiento" value="${esc(l.fecha_vencimiento || '')}" ${dis}></label>
                <label class="campo"><span>Fecha de fabricación</span><input type="date" data-lado="fecha_fabricacion" value="${esc(l.fecha_fabricacion || '')}" ${dis}></label>`}` : '<small>Sin línea</small>'}</aside>
              </div>
              <datalist id="vf-lotes"></datalist><datalist id="vf-productos">${productos.filter((p) => p.estado !== 'INACTIVO').map((p) => `<option value="${esc(p.nombre)} — ${p.codigo}"></option>`).join('')}</datalist>
            </div>
            <div class="bm-panel" data-panel="CONTABLE" ${pestana === 'CONTABLE' ? '' : 'hidden'}>
              <div class="pc-lineas"><table class="vf-conta"><thead><tr><th class="pc-n">#</th><th class="vf-k-cta">Cuenta</th><th>Nombre de la cuenta</th><th class="vf-k-cc">Centro de costo</th><th class="vf-k-con">Nombre del centro de costo</th><th class="num vf-k-m">Débito</th><th class="num vf-k-m">Débito MI</th><th class="num vf-k-m">Crédito</th><th class="num vf-k-m">Crédito MI</th><th class="pq-x"></th></tr></thead>
                <tbody>${conta.map((x, i) => filaConta(x, i, ed, tc)).join('') || '<tr><td colspan="10" class="tk-vacio">Sin detalle contable.</td></tr>'}</tbody>
                <tfoot><tr><td colspan="5">Totales</td><td class="num" data-calc="debe">${fmt.monto(conta.reduce((t, x) => t + Number(x.debe || 0), 0))}</td><td class="num" data-calc="dmi">${fmt.monto(conta.reduce((t, x) => t + miConta(x, 'debe', tc), 0))}</td><td class="num" data-calc="haber">${fmt.monto(conta.reduce((t, x) => t + Number(x.haber || 0), 0))}</td><td class="num" data-calc="hmi">${fmt.monto(conta.reduce((t, x) => t + miConta(x, 'haber', tc), 0))}</td><td></td></tr></tfoot></table></div>
              <datalist id="vf-cuentas">${contables.filter((x) => x.movimiento).map((x) => `<option value="${esc(x.nombre)} — ${esc(x.codigo)}"></option>`).join('')}</datalist>
              <datalist id="vf-centros">${centros.filter((x) => x.movimiento).map((x) => `<option value="${esc(x.nombre)} — ${esc(x.codigo)}"></option>`).join('')}</datalist>
            </div>
            <div class="bm-panel" data-panel="INVENTARIO" ${pestana === 'INVENTARIO' ? '' : 'hidden'}>
              <div class="pc-lineas"><table><thead><tr><th>Fecha</th><th>Producto</th><th>Bodega</th><th>Lote</th><th>Vence</th><th class="num">Cantidad</th><th class="num">Costo unitario</th></tr></thead>
                <tbody>${inventario.map((x) => { const p = producto(x.producto_id); const b = bodegas.find((y) => y.id === x.bodega_id); return `<tr><td>${esc(fmt.fechaDia(x.fecha))}</td><td>${esc(p ? `${p.codigo} · ${p.nombre}` : '')}</td><td>${esc(b ? `${b.codigo} · ${b.nombre}` : '')}</td><td>${esc(x.lote || '')}</td><td>${esc(x.fecha_vencimiento ? fmt.fechaDia(x.fecha_vencimiento) : '')}</td><td class="num">${fmt.monto(x.cantidad)}</td><td class="num">${fmt.monto(x.costo_unitario)}</td></tr>`; }).join('')
                  || `<tr><td colspan="7" class="tk-vacio">${f ? (f.bodega_id ? 'La factura no descargó productos del inventario (revisa la casilla «Inv.» de las líneas).' : 'La factura no tiene bodega: no descarga inventario.') : 'Al registrar la factura, sus productos con «Inv.» salen del inventario de la bodega.'}</td></tr>`}</tbody></table></div>
            </div>
            <div class="bm-panel" data-panel="PAGOS" ${pestana === 'PAGOS' ? '' : 'hidden'}>
              <div class="pc-lineas"><table class="vf-pagos"><thead><tr><th class="vf-p-rec">Recibo</th><th>Fecha</th><th>Forma</th><th>Documento</th><th>Banco</th><th class="num">Valor</th><th class="pq-x"></th></tr></thead>
                <tbody>${pagos.map((x, i) => filaPago(x, i, ctx.admin && (ed || puede))).join('') || '<tr><td colspan="7" class="tk-vacio">Sin pagos.</td></tr>'}</tbody>
                <tfoot><tr><td colspan="5">Total pagado · saldo ${fmt.monto(saldo)}${pagos.some((x) => x.recibo_id) ? ' · los pagos de un recibo se cambian en Recibos' : ''}</td><td class="num">${fmt.monto(pagado)}</td><td></td></tr></tfoot></table></div>
              ${puede && !modificando ? '<div class="vf-pie"><button type="button" class="boton primario-sm" data-accion="guardar-pagos"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar pagos</button></div>' : ''}
            </div>
            <div class="bm-panel vf-listado" data-panel="LISTADO" ${pestana === 'LISTADO' ? '' : 'hidden'}>
              ${pestana === 'LISTADO' ? panelListado() : ''}
            </div>
            <div class="bm-panel vf-procesos" data-panel="PROCESOS" ${pestana === 'PROCESOS' ? '' : 'hidden'}>
              ${panelProcesos(f, v, puede)}
            </div>
          </section>
          </div>
        </form>`;
      cuadre();
    }

    // Monto en moneda de integración de una línea contable: el guardado, o el de quetzales entre el tipo de cambio.
    function miConta(x, lado, tc) {
      const q = Number(x[lado] || 0); if (!q) return 0;
      const mi = x[lado + '_mi'];
      return mi != null && !x.editada ? Number(mi) : fmt.redondear(q / (tc || 1));
    }
    function filaConta(x, i, ed, tc) {
      const k = cuenta(x.cuenta_id); const c = centro(x.centro_id); const dis = ed ? '' : 'disabled';
      const m = (lado) => { const q = Number(x[lado] || 0); return q ? fmt.monto(q) : ''; };
      const mi = (lado) => { const q = miConta(x, lado, tc); return q ? fmt.monto(q) : ''; };
      const num = (lado) => ed ? `<input type="number" step="0.01" min="0" data-c="${lado}" value="${x[lado] || ''}">` : m(lado);
      return `<tr data-conta="${i}"><td class="pc-n">${i + 1}</td>
        <td>${ed ? `<input list="vf-cuentas" data-c="cuenta" value="${esc(k?.codigo || x.codigo || '')}">` : `<span class="vf-k-codigo">${esc(k?.codigo || x.codigo || '')}</span>`}</td>
        <td class="cc-nombre">${esc(k?.nombre || x.nombre || '')}</td>
        <td>${ed ? `<input list="vf-centros" data-c="centro" value="${esc(c?.codigo || '')}">` : `<span class="vf-k-codigo">${esc(c?.codigo || '')}</span>`}</td>
        <td class="cc-nombre">${esc(c?.nombre || '')}</td>
        <td class="num">${num('debe')}</td><td class="num tk-tenue" data-mi="debe">${mi('debe')}</td>
        <td class="num">${num('haber')}</td><td class="num tk-tenue" data-mi="haber">${mi('haber')}</td>
        <td class="pq-x">${ed ? `<button type="button" class="icono-boton" data-quitar-conta="${i}" aria-label="Quitar la línea ${i + 1}" ${dis}><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</td></tr>`;
    }

    // Listado de facturas del cliente (o de los clientes cuyo nombre contiene el texto) y sus productos vendidos.
    async function cargarListado() {
      const txt = listaTexto.trim();
      let q = sb.from('facturas_venta').select('id, numero, serie, numero_dte, estado, fecha_emision, nombre, nit, cliente_id, total, total_mi, saldo').eq('localidad_id', ctx.sel.loc);
      if (actual?.cliente_id && txt === (actual.nombre || '')) q = q.eq('cliente_id', actual.cliente_id);
      else if (txt) q = q.ilike('nombre', `%${txt.replace(/[%_]/g, '')}%`);
      const { data, error } = await q.order('fecha_emision', { ascending: false }).order('numero', { ascending: false }).limit(500);
      if (error) { window.FIN.aviso(window.UI.traducirError(error)); listado = []; } else listado = data || [];
      vendidos = null;
    }
    async function cargarVendidos() {
      const ids = (listado || []).filter((x) => x.estado !== 'ANULADA').map((x) => x.id);
      const filas = [];
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await sb.from('factura_venta_lineas').select('factura_id, producto_id, descripcion, cantidad, total').in('factura_id', ids.slice(i, i + 150));
        if (error) { window.FIN.aviso(window.UI.traducirError(error)); break; }
        filas.push(...(data || []));
      }
      const g = new Map();
      for (const l of filas) {
        const p = producto(l.producto_id); const k = l.producto_id ? `p${l.producto_id}` : `d${l.descripcion}`;
        const x = g.get(k) || { codigo: p?.codigo ?? '', descripcion: p?.nombre || l.descripcion || '', cantidad: 0, total: 0, facturas: new Set() };
        x.cantidad += Number(l.cantidad || 0); x.total += Number(l.total || 0); x.facturas.add(l.factura_id); g.set(k, x);
      }
      vendidos = [...g.values()].sort((a, b) => b.total - a.total);
    }
    function panelListado() {
      const fac = listado || [];
      const vig = fac.filter((x) => x.estado !== 'ANULADA');
      const barra = `<div class="vf-lista-barra">
          <label class="campo vf-lista-cliente"><span>Consultar por cliente</span><input name="lista_texto" value="${esc(listaTexto)}" placeholder="Nombre del cliente" autocomplete="off"></label>
          <button type="button" class="boton secundario-sm" data-accion="lista-consultar"><i class="ti ti-search" aria-hidden="true"></i> Consultar</button>
          <button type="button" class="boton secundario-sm ${listaVista === 'PRODUCTOS' ? 'activo' : ''}" data-accion="lista-productos" ${fac.length ? '' : 'disabled'}><i class="ti ti-packages" aria-hidden="true"></i> ${listaVista === 'PRODUCTOS' ? 'Ver facturas' : 'Productos vendidos'}</button>
          <span class="vf-lista-resumen">${listado ? `<b>${fac.length}</b> facturas · <b>${fmt.monto(vig.reduce((t, x) => t + Number(x.total || 0), 0))}</b> vigentes · saldo <b>${fmt.monto(vig.reduce((t, x) => t + Number(x.saldo || 0), 0))}</b>` : ''}</span>
        </div>`;
      if (!listado) return barra + '<div class="pc-lineas"><p class="tk-vacio">Cargando…</p></div>';
      if (listaVista === 'PRODUCTOS') {
        if (!vendidos) return barra + '<div class="pc-lineas"><p class="tk-vacio">Cargando productos vendidos…</p></div>';
        return barra + `<div class="pc-lineas"><table class="vf-lista"><thead><tr><th>Producto</th><th>Descripción</th><th class="num">Facturas</th><th class="num">Cantidad</th><th class="num">Total Q</th></tr></thead>
          <tbody>${vendidos.map((x) => `<tr><td class="fuerte">${esc(String(x.codigo))}</td><td>${esc(x.descripcion)}</td><td class="num">${x.facturas.size}</td><td class="num">${fmt.monto(x.cantidad)}</td><td class="num fuerte">${fmt.monto(x.total)}</td></tr>`).join('') || '<tr><td colspan="5" class="tk-vacio">Las facturas no tienen productos.</td></tr>'}</tbody>
          <tfoot><tr><td colspan="3">Totales</td><td class="num">${fmt.monto(vendidos.reduce((t, x) => t + x.cantidad, 0))}</td><td class="num">${fmt.monto(vendidos.reduce((t, x) => t + x.total, 0))}</td></tr></tfoot></table></div>`;
      }
      return barra + `<div class="pc-lineas"><table class="vf-lista"><thead><tr><th>#</th><th>Serie</th><th>Número</th><th>Estado</th><th>Fecha y hora de emisión</th><th>Cliente</th><th class="num">Valor</th><th class="num">Valor MI</th><th class="num">Saldo</th><th class="pq-x"></th></tr></thead>
        <tbody>${fac.map((x) => `<tr data-ver-factura="${x.id}" class="${x.id === actual?.id ? 'actual' : ''}" title="Abrir la factura">
          <td class="fuerte">${esc(String(x.numero))}</td><td>${esc(x.serie || '')}</td><td>${esc(x.numero_dte || '')}</td>
          <td>${x.estado === 'ANULADA' ? '<span class="pc-marca anulada">Anulada</span>' : '<span class="pc-marca aprobada">Facturada</span>'}</td>
          <td>${esc(fmt.fechaHora(x.fecha_emision))}</td><td>${esc(x.nombre || '')}</td>
          <td class="num fuerte">${fmt.monto(x.total)}</td><td class="num tk-tenue">${fmt.monto(x.total_mi)}</td><td class="num">${Number(x.saldo) ? fmt.monto(x.saldo) : ''}</td>
          <td class="pq-x">${ctx.admin && x.estado === 'FACTURADA' ? `<button type="button" class="boton secundario-sm rp-peligro" data-anular-id="${x.id}">Anular</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="10" class="tk-vacio">No hay facturas para ese cliente.</td></tr>'}</tbody></table></div>`;
    }

    // Procedimientos: acciones de la factura, impresiones de despacho y datos de control (póliza y auditoría).
    function panelProcesos(f, v, puede) {
      const dato = (r, val) => `<div class="vf-pr-dato"><span>${r}</span><b>${esc(val || '') || '—'}</b></div>`;
      const tf = { M: 'MANUAL', A: 'AUTOMÁTICA' }[v.tipo_factura_anterior] || v.tipo_factura_anterior || (f ? 'MANUAL' : '');
      const nf = !f ? 'disabled title="Registra primero la factura"' : '';
      // Cada botón desactivado dice por qué; se activan al registrar la factura.
      const motivoCert = !f ? 'Registra primero la factura' : f.estado !== 'FACTURADA' ? 'La factura está anulada' : certificada() ? 'La factura ya está certificada' : '';
      const motivoAnul = !f ? 'Registra primero la factura' : f.estado !== 'FACTURADA' ? 'La factura ya está anulada' : !ctx.admin ? 'Solo un administrador puede anular facturas' : modificando ? 'Termina o cancela la modificación' : '';
      const des = (m) => m ? `disabled title="${m}"` : '';
      return `<div class="vf-pr-grid">
        <section class="vf-pr-col">
          <h3 class="ta-col-titulo"><i class="ti ti-file-invoice" aria-hidden="true"></i> Factura</h3>
          <button type="button" class="boton secundario-sm" data-accion="certificar" ${des(motivoCert)}><i class="ti ti-certificate" aria-hidden="true"></i> Certificar factura</button>
          <button type="button" class="boton secundario-sm" data-accion="pdf" ${nf}><i class="ti ti-printer" aria-hidden="true"></i> Imprimir factura</button>
          ${window.ETIQUETAS.boton(!!f && lineas.some((l) => l.producto_id))}
          <button type="button" class="boton secundario-sm rp-peligro" data-accion="anular" ${puede ? '' : des(motivoAnul || 'No se puede anular')}><i class="ti ti-ban" aria-hidden="true"></i> Anular factura</button>
          <button type="button" class="boton secundario-sm" data-accion="validar" ${nf}><i class="ti ti-checklist" aria-hidden="true"></i> Validar factura</button>
          ${window.FEL_COFIDI.botonesXml(!!f, certificada())}
          ${f && f.estado === 'FACTURADA' ? `<div class="vf-pr-notas"><span>Emitir nota</span>${[['notas-de-credito-electronicas', 'Crédito', 'ti-file-minus'], ['notas-de-debito-electronicas', 'Débito', 'ti-file-plus'], ['notas-de-abono-electronicas', 'Abono', 'ti-file-dollar']].map(([r, t, i]) => `<a class="boton secundario-sm" href="#/facturacion/${r}/factura-${f.id}" title="Nota de ${t.toLowerCase()} con esta factura de referencia"><i class="ti ${i}" aria-hidden="true"></i> ${t}</a>`).join('')}</div>` : ''}
          ${f?.estado === 'ANULADA' && f.motivo_anulacion ? `<p class="cc-ingreso">Anulada: ${esc(f.motivo_anulacion)}</p>` : ''}
        </section>
        <section class="vf-pr-col">
          <h3 class="ta-col-titulo"><i class="ti ti-truck-delivery" aria-hidden="true"></i> Despacho</h3>
          <button type="button" class="boton secundario-sm" data-accion="rep-salida" ${nf}><i class="ti ti-package-export" aria-hidden="true"></i> Imprimir rep. salida</button>
          <button type="button" class="boton secundario-sm" data-accion="rep-envio" ${nf}><i class="ti ti-send" aria-hidden="true"></i> Imprimir rep. envío</button>
          <div class="vf-pr-guia">
            <button type="button" class="boton secundario-sm" data-accion="guia" ${nf}><i class="ti ti-tag" aria-hidden="true"></i> Imprimir guía</button>
            <div class="vf-pr-tamanos" role="radiogroup" aria-label="Tamaño de la guía">${[['COMPLETA', 'Completa'], ['MEDIANA', 'Mediana'], ['PEQUEÑA', 'Pequeña']].map(([k, t]) => `<label><input type="radio" name="guia_tamano" value="${k}" ${guiaTamano === k ? 'checked' : ''}> ${t}</label>`).join('')}</div>
          </div>
        </section>
        <section class="vf-pr-col">
          <h3 class="ta-col-titulo"><i class="ti ti-notebook" aria-hidden="true"></i> Póliza y tipo</h3>
          <div class="vf-pr-poliza"><span>Póliza</span><b>${poliza ? esc(String(poliza.anio)) : '—'}</b><b>${poliza ? esc(String(poliza.mes).padStart(2, '0')) : '—'}</b><b>${poliza ? esc(String(poliza.numero)) : '—'}</b></div>
          ${dato('Tipo de factura', tf)}
          <label class="vf-pr-check"><input type="checkbox" disabled ${v.autoriza_credito_extra_anterior ? 'checked' : ''}> ¿Autoriza crédito extra?</label>
          ${dato('Usuario autoriza crédito extra', v.usuario_autoriza_credito_anterior)}
          ${dato('Fecha autoriza crédito extra', v.fecha_autoriza_credito_anterior ? fmt.fechaHora(v.fecha_autoriza_credito_anterior) : '')}
        </section>
        <section class="vf-pr-col">
          <h3 class="ta-col-titulo"><i class="ti ti-history" aria-hidden="true"></i> Auditoría</h3>
          <table class="vf-pr-audit"><thead><tr><th></th><th>Usuario</th><th>Fecha</th></tr></thead><tbody>
            ${[['Ingresa', v.usuario_ingresa_anterior || v.creado_por_nombre || v.usuario, v.fecha_ingresa_anterior || v.creado_en], ['Modifica', v.usuario_modifica_anterior || v.modificado_por_nombre, v.fecha_modifica_anterior || v.modificado_en], ['Anula', v.anulada_por, v.anulada_en]].map(([r, u, d]) => `<tr><th>${r}</th><td>${esc(u || '') || '—'}</td><td>${d ? esc(fmt.fechaHora(d)) : '—'}</td></tr>`).join('')}
          </tbody></table>
        </section>
      </div>`;
    }

    // Revisa la factura y muestra lo que falta o no cuadra.
    function validar() {
      const f = actual; if (!f) return;
      const tq = fmt.redondear(lineas.reduce((t, l) => t + Number(l.cantidad || 0) * Number(l.precio || 0), 0));
      const d = fmt.redondear(conta.reduce((t, x) => t + Number(x.debe || 0), 0)), h = fmt.redondear(conta.reduce((t, x) => t + Number(x.haber || 0), 0));
      const obs = [];
      if (!f.cliente_id) obs.push('el cliente no está en el catálogo');
      if (!f.nit) obs.push('no tiene NIT');
      if (!lineas.length) obs.push('no tiene productos');
      else if (Math.abs(tq - Number(f.total || 0)) > 0.05) obs.push(`el total (${fmt.monto(f.total)}) no cuadra con sus productos (${fmt.monto(tq)})`);
      if (!conta.length) obs.push('no tiene detalle contable');
      else { if (d !== h) obs.push(`el detalle contable no cuadra (diferencia ${fmt.monto(Math.abs(d - h))})`); if (Math.abs(d - Number(f.total || 0)) > 0.05) obs.push(`el débito contable (${fmt.monto(d)}) no es igual al total`); }
      if (conta.some((x) => !x.cuenta_id)) obs.push('hay líneas contables sin cuenta');
      if (!f.vendedor_id) obs.push('no tiene vendedor');
      if (!f.bodega_id) obs.push('no tiene bodega');
      if (f.estado === 'FACTURADA' && !certificada()) obs.push('no está certificada');
      window.FIN.aviso(obs.length ? `Factura con observaciones: ${obs.join('; ')}.` : 'Factura válida: cliente, productos, total y detalle contable en orden.');
    }

    // Reporte de salida (bodega), reporte de envío y guía para el paquete.
    const nombreFactura = (f) => f.serie ? `${f.serie}-${f.numero_dte || ''}` : `interna ${f.numero}`;
    function repSalida() {
      const f = actual; if (!f) return;
      const b = bodegas.find((x) => x.id === f.bodega_id);
      imprimir(`Salida ${f.numero}`, `<h1>Reporte de salida · factura ${esc(nombreFactura(f))}</h1><h2>${esc([`Interno: ${f.numero}`, `Emisión: ${fmt.fechaHora(f.fecha_emision)}`, `Cliente: ${f.cliente_codigo || ''} · ${f.nombre}`, `Bodega: ${b ? `${b.codigo} · ${b.nombre}` : '—'}`, `Entrega: ${f.modo_entrega || ''}`].join(' · '))}</h2>
        <table><thead><tr><th>#</th><th>Producto</th><th>Descripción</th><th>Unidad</th><th>Lote</th><th>Registro sanitario</th><th>Vence</th><th class="n">Cantidad</th></tr></thead><tbody>
        ${lineas.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(String(x.producto_codigo ?? ''))}</td><td>${esc(x.descripcion)}</td><td>${esc(x.unidad_medida || '')}</td><td>${esc(x.lote || '')}</td><td>${esc(x.registro_sanitario || '')}</td><td>${esc(x.fecha_vencimiento ? fmt.fechaDia(x.fecha_vencimiento) : '')}</td><td class="n">${fmt.monto(x.cantidad)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="7">Total de unidades</td><td class="n">${fmt.monto(lineas.reduce((t, x) => t + Number(x.cantidad || 0), 0))}</td></tr></tfoot></table>
        <div class="firmas"><div>Despachó</div><div>Revisó</div><div>Recibió</div></div>`, { locId: f.localidad_id, orgId: f.organizacion_id });
    }
    function repEnvio() {
      const f = actual; if (!f) return;
      const fila = (r, val) => val ? `<tr><th>${r}</th><td>${esc(String(val))}</td></tr>` : '';
      imprimir(`Envío ${f.numero}`, `<h1>Reporte de envío · factura ${esc(nombreFactura(f))}</h1><h2>${esc([`Interno: ${f.numero}`, `Emisión: ${fmt.fechaHora(f.fecha_emision)}`, `Valor: ${fmt.monto(f.total)}`].join(' · '))}</h2>
        <table>${fila('Cliente', `${f.cliente_codigo || ''} · ${f.nombre}`)}${fila('NIT', f.nit)}${fila('Dirección de envío', f.direccion_envio || f.direccion)}${fila('Contacto', f.contacto)}${fila('Teléfono', f.telefono)}
          ${fila('Modo de entrega', f.modo_entrega)}${fila('Transporte', f.transporte_anterior)}${fila('No. de guía', f.no_guia_anterior)}${fila('Piloto', f.piloto_anterior)}${fila('Mensajero', f.mensajero_nombre_anterior)}
          ${fila('Consignatario', f.consignatario_nombre_anterior)}${fila('Dirección del consignatario', f.consignatario_direccion_anterior)}${fila('Observaciones', f.observaciones_transporte_anterior || f.observaciones)}</table>
        <table><thead><tr><th>#</th><th>Descripción</th><th>Lote</th><th class="n">Cantidad</th></tr></thead><tbody>${lineas.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.descripcion)}</td><td>${esc(x.lote || '')}</td><td class="n">${fmt.monto(x.cantidad)}</td></tr>`).join('')}</tbody></table>
        <div class="firmas"><div>Entregó</div><div>Transportista</div><div>Recibió conforme</div></div>`, { locId: f.localidad_id, orgId: f.organizacion_id });
    }
    function guia() {
      const f = actual; if (!f) return;
      const loc = ctx.localidad(f.localidad_id);
      const t = { COMPLETA: { w: '190mm', fs: 22 }, MEDIANA: { w: '140mm', fs: 16 }, 'PEQUEÑA': { w: '95mm', fs: 12 } }[guiaTamano];
      imprimir(`Guía ${f.numero}`, `<style>.g{width:${t.w};border:2px solid #111;border-radius:6px;padding:${t.fs * .8}px;font-size:${t.fs}px;line-height:1.35}.g small{display:block;font-size:.55em;letter-spacing:.08em;text-transform:uppercase;color:#555;margin-top:.5em}.g b{display:block}.g .d{font-size:1.25em}.g .p{display:flex;justify-content:space-between;border-top:1px solid #999;margin-top:.8em;padding-top:.4em;font-size:.7em}</style>
        <div class="g"><small>Para</small><b class="d">${esc(f.consignatario_nombre_anterior || f.nombre)}</b>
          <small>Dirección</small><b>${esc(f.consignatario_direccion_anterior || f.direccion_envio || f.direccion || '')}</b>
          ${f.contacto || f.telefono ? `<small>Contacto</small><b>${esc([f.contacto, f.telefono].filter(Boolean).join(' · '))}</b>` : ''}
          <small>De</small><b>${esc(loc ? `${loc.codigo} · ${loc.nombre_comercial}` : '')}</b>
          <div class="p"><span>Factura ${esc(nombreFactura(f))}</span><span>Interno ${f.numero}</span><span>${esc(f.modo_entrega || '')}${f.no_guia_anterior ? ` · guía ${esc(String(f.no_guia_anterior))}` : ''}</span></div></div>`, { sinEncabezado: true });
    }

    // Pago de la factura: el de un recibo se muestra con su recibo (se cambia en Recibos); el manual, editable.
    function filaPago(x, i, editar) {
      const rec = x.recibo;
      const nrec = rec ? [rec.serie, rec.recibo_fisico].filter((y) => y != null && y !== '').join('-') || `Interno ${rec.numero}` : '';
      if (x.recibo_id) return `<tr data-pago="${i}" class="vf-p-recibo"><td><a class="vf-p-link" href="#/facturacion/recibos/${x.recibo_id}" title="Abrir el recibo en Recibos"><i class="ti ti-receipt-2" aria-hidden="true"></i> ${esc(nrec || 'Recibo')}</a>${rec?.estado === 'ANULADO' ? ' <span class="pc-marca anulada">Anulado</span>' : ''}</td><td>${esc(fmt.fechaDia(x.fecha))}</td><td>${esc(x.forma || '')}</td><td>${esc(x.documento || '')}</td><td>${esc(x.banco || '')}</td><td class="num fuerte">${fmt.monto(x.valor)}</td><td></td></tr>`;
      if (x.forma === 'RETENCIÓN') return `<tr data-pago="${i}" class="vf-p-recibo"><td><a class="vf-p-link" href="#/sat/retenciones-periodo" title="Se maneja en Integraciones SAT · Retenciones del período"><i class="ti ti-receipt-refund" aria-hidden="true"></i> Retención</a></td><td>${esc(fmt.fechaDia(x.fecha))}</td><td>Retención</td><td>${esc(x.documento || '')}</td><td></td><td class="num fuerte">${fmt.monto(x.valor)}</td><td></td></tr>`;
      const dp = editar ? '' : 'disabled';
      return `<tr data-pago="${i}"><td class="tk-tenue">Manual</td><td><input type="date" data-p="fecha" value="${esc(x.fecha || '')}" ${dp}></td><td><select data-p="forma" ${dp}>${FORMAS_PAGO.map((y) => `<option ${x.forma === y ? 'selected' : ''}>${y}</option>`).join('')}</select></td><td><input data-p="documento" value="${esc(x.documento || '')}" maxlength="40" ${dp}></td><td><input data-p="banco" value="${esc(x.banco || '')}" maxlength="60" ${dp}></td><td class="num"><input type="number" step="0.01" min="0" data-p="valor" value="${x.valor || ''}" ${dp}></td><td class="pq-x">${!dp ? `<button type="button" class="icono-boton" data-quitar-pago="${i}" aria-label="Quitar el pago"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</td></tr>`;
    }

    function filaLinea(x, i, ed, tc) {
      const dis = ed ? '' : 'disabled';
      const tq = Number(x.cantidad || 0) * Number(x.precio || 0);
      return `<tr data-linea="${i}" class="${i === lineaSel ? 'actual' : ''}">
        <td class="pc-n">${i + 1}</td>
        <td><div class="lov-campo"><input list="vf-productos" data-l="producto" value="${esc(x.producto_codigo != null ? String(x.producto_codigo) : '')}" placeholder="${ed ? (x.tipo === 'SERVICIO' ? 'Opcional' : 'Código') : ''}" aria-label="Código del producto de la línea ${i + 1}" ${dis}>${ed ? `<button type="button" class="icono-boton lov-btn" data-accion="lov-producto" data-lov-linea="${i}" title="Lista de productos" aria-label="Lista de productos de la línea ${i + 1}"><i class="ti ti-dots" aria-hidden="true"></i></button>` : ''}</div></td>
        <td class="vf-c-desc"><textarea data-l="descripcion" rows="${Math.max(x.tipo === 'SERVICIO' ? 2 : 1, Math.ceil(String(x.descripcion || '').length / 45))}" maxlength="300" placeholder="${ed ? (x.tipo === 'SERVICIO' ? 'Describe el servicio que se factura' : 'Descripción del producto o servicio') : ''}" aria-label="Descripción de la línea ${i + 1}" ${dis}>${esc(x.descripcion || '')}</textarea></td>
        <td><select data-l="tipo" ${dis}>${['BIEN', 'SERVICIO'].map((y) => `<option ${x.tipo === y ? 'selected' : ''}>${y}</option>`).join('')}</select></td>
        <td class="num"><input type="number" step="any" min="0" data-l="cantidad" value="${esc(String(x.cantidad ?? ''))}" ${dis}></td>
        <td class="num"><input type="number" step="any" min="0" data-l="precio" value="${esc(String(x.precio ?? ''))}" ${dis}></td>
        <td class="num fuerte" data-tq>${fmt.monto(tq)}</td>
        <td class="num tk-tenue" data-pmi>${fmt.monto(Number(x.precio || 0) / tc)}</td>
        <td class="num tk-tenue" data-tmi>${fmt.monto(tq / tc)}</td>
        <td class="vf-c-chk">${x.tipo === 'BIEN' && x.producto_id ? `<input type="checkbox" data-l="inventario" ${x.inventario ? 'checked' : ''} ${dis} aria-label="Descarga del inventario">` : `<span class="tk-tenue" title="${x.tipo === 'SERVICIO' ? 'Los servicios no descargan inventario' : 'Sin producto del catálogo: no descarga inventario'}">—</span>`}</td>
        <td class="vf-c-chk"><input type="checkbox" data-l="cpa" ${x.cpa ? 'checked' : ''} ${dis} aria-label="C.P.A."></td>
        <td><input type="date" data-l="fecha_compromiso" value="${esc(x.fecha_compromiso || '')}" ${dis}></td>
        <td class="pq-x">${ed ? `<button type="button" class="icono-boton" data-quitar-linea="${i}" aria-label="Quitar la línea ${i + 1}"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</td></tr>`;
    }

    function cuadre() {
      const d = fmt.redondear(conta.reduce((t, x) => t + Number(x.debe || 0), 0));
      const h = fmt.redondear(conta.reduce((t, x) => t + Number(x.haber || 0), 0));
      const e = ctx.pDet.querySelector('[data-cuadre]');
      if (e) e.innerHTML = !conta.length ? '' : d === h ? '<span class="pc-cuadre ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Cuadra</span>' : `<span class="pc-cuadre no"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Diferencia ${fmt.monto(Math.abs(d - h))}</span>`;
    }

    // Lee el encabezado del formulario.
    function encabezado(form) {
      const el = form.elements;
      const t = (n) => el[n] && el[n].value.trim() !== '' ? el[n].value.trim() : null;
      const id = (n) => el[n] && el[n].value ? Number(el[n].value) : null;
      const ck = (n) => !!el[n]?.checked;
      const c = clientes.find((x) => String(x.codigo) === String(el.cliente_codigo.value).trim());
      return { tipo_factura: el.tipo_factura.value, tipo_dte: el.tipo_dte.value, tipo_documento: t('tipo_documento'), serie: t('serie'), numero_dte: t('numero_dte'), autorizacion: t('autorizacion'),
        moneda_id: id('moneda_id'), tipo_cambio: Number(el.tipo_cambio.value) || 1, cliente_id: c ? c.id : null, cliente_codigo: c ? c.codigo : (Number(el.cliente_codigo.value) || null),
        nombre: el.nombre.value.trim(), nit: ck('consumidor_final') ? 'CF' : t('nit'), consumidor_final: ck('consumidor_final'), nit_externo: t('nit_externo'), contacto: t('contacto'), telefono: t('telefono'),
        correo: t('correo'), direccion: t('direccion'), direccion_envio: t('direccion_envio'), lab_fab: t('lab_fab'), generico: ck('generico'),
        vendedor_id: id('vendedor_id'), tipo_precio_id: id('tipo_precio_id'), bodega_id: id('bodega_id'), forma_pago: el.forma_pago.value, dias_credito: Number(el.dias_credito.value) || 0,
        contrasena: t('contrasena'), fecha_cobro: t('fecha_cobro'), modo_entrega: el.modo_entrega.value, unificar_productos: ck('unificar_productos'),
        exento_iva: ck('exento_iva'), agente_retenedor: ck('agente_retenedor'), pct_retencion_iva: Number(el.pct_retencion_iva.value) || 0, retencion_isr: ck('retencion_isr'),
        monto_retencion_isr: ck('retencion_isr') ? Number(el.monto_retencion_isr.value) || 0 : 0, clasificacion: el.clasificacion.value, cuenta_por_cobrar: el.cuenta_por_cobrar.value, incoterm: t('incoterm') };
    }
    function leerTablas() {
      ctx.pDet.querySelectorAll('tr[data-linea]').forEach((tr) => {
        const x = lineas[Number(tr.dataset.linea)]; if (!x) return;
        const v = (k) => tr.querySelector(`[data-l=${k}]`);
        x.descripcion = v('descripcion').value; x.tipo = v('tipo').value; x.cantidad = Number(v('cantidad').value) || 0; x.precio = Number(v('precio').value) || 0;
        x.inventario = x.tipo === 'BIEN' && !!x.producto_id && !!v('inventario')?.checked; x.cpa = v('cpa').checked; x.fecha_compromiso = v('fecha_compromiso').value;
      });
      ctx.pDet.querySelectorAll('[data-lado]').forEach((inp) => { const x = lineas[lineaSel]; if (x) x[inp.dataset.lado] = inp.value; });
      ctx.pDet.querySelectorAll('tr[data-conta]').forEach((tr) => {
        const x = conta[Number(tr.dataset.conta)]; if (!x || !tr.querySelector('[data-c=debe]')) return; // solo lectura: no hay campos
        const v = (k) => tr.querySelector(`[data-c=${k}]`).value.trim();
        // Si no cambió el código se conserva la cuenta original aunque sea de otro catálogo.
        if (!(x.cuenta_id && v('cuenta') === x.codigo && !cuenta(x.cuenta_id))) { const k = cuentaPorCodigo(v('cuenta')); x.cuenta_id = k ? k.id : null; x.nombre = k?.nombre || ''; x.codigo = v('cuenta'); }
        const c = centros.find((y) => y.codigo === v('centro') && y.movimiento); x.centro_id = c ? c.id : null; x.centro_codigo = v('centro');
        const d0 = x.debe, h0 = x.haber;
        x.debe = Number(v('debe')) || 0; x.haber = Number(v('haber')) || 0;
        if (x.debe !== d0 || x.haber !== h0) x.editada = true;
      });
      ctx.pDet.querySelectorAll('tr[data-pago]').forEach((tr) => {
        const x = pagos[Number(tr.dataset.pago)]; if (!x || x.recibo_id || !tr.querySelector('[data-p=valor]')) return;
        const v = (k) => tr.querySelector(`[data-p=${k}]`).value;
        x.fecha = v('fecha'); x.forma = v('forma'); x.documento = v('documento'); x.banco = v('banco'); x.valor = Number(v('valor')) || 0;
      });
    }
    function repintar(cambios = {}) {
      const form = ctx.pDet.querySelector('.vf-form'); if (!form) return;
      pintar({ ...(actual || valoresNuevos()), ...encabezado(form), estado: actual?.estado, fecha_emision: actual?.fecha_emision || new Date().toISOString(), fecha_certificacion: actual?.fecha_certificacion, ...cambios });
      listaLotes(lineas[lineaSel]);
    }
    // Totales en vivo (sin repintar el formulario mientras se escribe).
    function totalizar() {
      const form = ctx.pDet.querySelector('.vf-form'); if (!form) return;
      leerTablas();
      const h = encabezado(form);
      const tc = h.tipo_cambio || 1;
      const total = fmt.redondear(lineas.reduce((t, x) => t + x.cantidad * x.precio, 0));
      const pagado = pagos.reduce((t, p) => t + Number(p.valor || 0), 0);
      const iva = h.exento_iva ? 0 : fmt.redondear(total * 12 / 112);
      const retIva = h.agente_retenedor ? fmt.redondear(iva * h.pct_retencion_iva / 100) : 0;
      const set = (k, t) => { const e = form.querySelector(`[data-calc=${k}]`); if (e) { if ('value' in e && e.tagName === 'INPUT') e.value = t; else e.textContent = t; } };
      set('total', `${sim(h.moneda_id)} ${fmt.monto(total)}`); set('mi', fmt.monto(total / tc)); set('tq', fmt.monto(total)); set('tmi', fmt.monto(total / tc)); set('retiva', fmt.monto(retIva));
      set('cant', fmt.monto(lineas.reduce((t, x) => t + x.cantidad, 0)));
      set('iva', fmt.monto(iva)); set('subtotal', fmt.monto(total - iva)); set('pagado', fmt.monto(pagado)); set('retiva2', fmt.monto(retIva));
      set('saldo', fmt.monto(Math.max(0, total - retIva - h.monto_retencion_isr - pagado)));
      { const r = resumenPal(h); form.querySelectorAll('[data-pal-res]').forEach((e) => { const k = e.dataset.palRes; if (k !== 'CONTROL') e.textContent = r[k] || ''; }); }
      { const ft = form.querySelector('[data-franja=total]'), fs = form.querySelector('[data-franja=saldo]'); if (ft) ft.textContent = `${sim(h.moneda_id)} ${fmt.monto(total)}`; if (fs) fs.textContent = fmt.monto(Math.max(0, total - retIva - h.monto_retencion_isr - pagado)); }
      form.querySelectorAll('tr[data-linea]').forEach((tr) => { const x = lineas[Number(tr.dataset.linea)]; tr.querySelector('[data-tq]').textContent = fmt.monto(x.cantidad * x.precio); tr.querySelector('[data-pmi]').textContent = fmt.monto(x.precio / tc); tr.querySelector('[data-tmi]').textContent = fmt.monto(x.cantidad * x.precio / tc); });
      set('debe', fmt.monto(conta.reduce((t, x) => t + x.debe, 0))); set('haber', fmt.monto(conta.reduce((t, x) => t + x.haber, 0)));
      { const tcc = Number(form.elements.tipo_cambio?.value || 1) || 1;
        form.querySelectorAll('tr[data-conta]').forEach((tr) => { const x = conta[Number(tr.dataset.conta)]; if (!x) return; tr.querySelectorAll('[data-mi]').forEach((c) => { const q = miConta(x, c.dataset.mi, tcc); c.textContent = q ? fmt.monto(q) : ''; }); });
        set('dmi', fmt.monto(conta.reduce((t, x) => t + miConta(x, 'debe', tcc), 0))); set('hmi', fmt.monto(conta.reduce((t, x) => t + miConta(x, 'haber', tcc), 0))); }
      cuadre();
    }

    async function guardar(form) {
      const error = form.querySelector('.modal-error');
      leerTablas();
      const h = encabezado(form);
      const ir = (t) => { pestana = t; ctx.pDet.querySelector(`[data-pestana=${t}]`)?.click(); };
      if (!h.nombre) { error.textContent = 'Escribe el nombre del cliente.'; return form.elements.nombre.focus(); }
      const ls = lineas.filter((x) => x.descripcion.trim() || x.producto_id);
      if (!ls.length) { ir('DETALLE'); error.textContent = 'Agrega al menos un producto o servicio.'; return; }
      const mala = ls.findIndex((x) => !x.descripcion.trim() || !(x.cantidad > 0));
      if (mala >= 0) { ir('DETALLE'); error.textContent = `Revisa la línea ${lineas.indexOf(ls[mala]) + 1}: ${!ls[mala].descripcion.trim() ? 'escribe la descripción del producto o servicio' : 'la cantidad debe ser mayor que cero'}.`; ctx.pDet.querySelector(`tr[data-linea="${lineas.indexOf(ls[mala])}"] [data-l=${!ls[mala].descripcion.trim() ? 'descripcion' : 'cantidad'}]`)?.focus(); return; }
      const cs = conta.filter((x) => x.codigo || x.debe || x.haber);
      if (cs.some((x) => !x.cuenta_id)) { ir('CONTABLE'); error.textContent = 'Hay líneas del detalle contable sin una cuenta de movimiento válida.'; return; }
      const ps = pagos.filter((x) => !x.recibo_id && x.forma !== 'RETENCIÓN' && x.valor > 0);
      error.textContent = '';
      const boton = form.querySelector('[type=submit]');
      boton.disabled = true;
      try {
        let id = actual?.id;
        if (actual) {
          const r = await sb.from('facturas_venta').update(h).eq('id', id); if (r.error) throw r.error;
          for (const t of ['factura_venta_lineas', 'factura_venta_contable']) { const d = await sb.from(t).delete().eq('factura_id', id); if (d.error) throw d.error; }
          // Pagos: solo los manuales; los de un recibo se quedan ligados a su recibo.
          { let q = sb.from('factura_venta_pagos').delete().eq('factura_id', id); if (conRecibos) q = q.is('recibo_id', null); const d = await q; if (d.error) throw d.error; }
        } else {
          const r = await sb.from('facturas_venta').insert({ ...h, numero: 0, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc }).select('id').single(); if (r.error) throw r.error;
          id = r.data.id;
        }
        const r1 = await sb.from('factura_venta_lineas').insert(ls.map((x, i) => ({ factura_id: id, linea: i + 1, producto_id: x.producto_id, producto_codigo: x.producto_codigo, descripcion: x.descripcion, tipo: x.tipo,
          cantidad: x.cantidad, precio: x.precio, inventario: x.tipo === 'BIEN' && !!x.producto_id && !!x.inventario, cpa: x.cpa, fecha_compromiso: x.fecha_compromiso || null, unidad_medida: x.unidad_medida || null, lote: x.lote || null,
          registro_sanitario: x.registro_sanitario || null, fecha_vencimiento: x.fecha_vencimiento || null, fecha_fabricacion: x.fecha_fabricacion || null })));
        if (r1.error) throw r1.error;
        if (cs.length) { const r2 = await sb.from('factura_venta_contable').insert(cs.map((x, i) => ({ factura_id: id, linea: i + 1, cuenta_id: x.cuenta_id, centro_id: x.centro_id, concepto: x.concepto || null, debe: x.debe, haber: x.haber, debe_mi: miConta(x, 'debe', Number(h.tipo_cambio || 1) || 1), haber_mi: miConta(x, 'haber', Number(h.tipo_cambio || 1) || 1) }))); if (r2.error) throw r2.error; }
        if (ps.length) { const r3 = await sb.from('factura_venta_pagos').insert(ps.map((x) => ({ factura_id: id, fecha: x.fecha || fmt.hoy(), forma: x.forma, documento: x.documento || null, banco: x.banco || null, valor: x.valor, usuario: (ctx.yo.usuario || '').toUpperCase() }))); if (r3.error) throw r3.error; }
        if (!actual && envioOrigen) { const u = await sb.from('envios_venta').update({ factura_id: id }).eq('id', envioOrigen); if (!u.error) envioOrigen = null; }
        // Cobro del almacén pasado a factura: quedan enlazados y la factura lleva el saldo y la póliza.
        if (!actual && cobroAlm) { const u = await sb.rpc('alm_cobro_enlazar', { p_id: cobroAlm, p_factura: id }); if (u.error) window.FIN.aviso(`La factura se registró, pero no se enlazó con el cobro del almacén: ${window.UI.traducirError(u.error)}`); cobroAlm = null; }
        if (!actual && otSel) {
          const u = await sb.from('nom_ordenes_trabajo').update({ factura_venta_id: id, fel_cliente: (h.nombre || '').toUpperCase() || null, fel_monto: fmt.redondear(ls.reduce((t, x) => t + Number(x.cantidad || 0) * Number(x.precio || 0), 0)) }).eq('id', otSel);
          if (u.error) window.FIN.aviso(`La factura se registró, pero no se enlazó con la orden de trabajo: ${window.UI.traducirError(u.error)}`);
          else { const o = ordenesOT.find((x) => x.id === otSel); if (o) o.factura_venta_id = id; }
          otSel = null;
        }
        if (!actual && ventaVI) { const u = await sb.from('ventas_inteligentes').update({ estado: 'FACTURADA', factura_id: id }).eq('id', ventaVI); if (!u.error) ventaVI = null; }
        window.FIN.aviso(actual ? 'Factura guardada' : 'Factura registrada');
        const { data } = await sb.from('facturas_venta').select('*').eq('id', id).single();
        await abrir(data);
      } catch (err) {
        error.textContent = /facturas_venta|factura_venta/.test(err.message || '') && /does not exist|schema cache/.test(err.message || '') ? 'Falta instalar el script 130 (facturas de venta) en Supabase.' : window.UI.traducirError(err);
      } finally { boton.disabled = false; }
    }
    async function guardarPagos() {
      leerTablas();
      let q = sb.from('factura_venta_pagos').delete().eq('factura_id', actual.id);
      if (conRecibos) q = q.is('recibo_id', null); // los de un recibo se manejan en Recibos
      const d = await q;
      if (d.error) return window.FIN.aviso(window.UI.traducirError(d.error));
      const ps = pagos.filter((x) => !x.recibo_id && x.forma !== 'RETENCIÓN' && x.valor > 0);
      if (ps.length) { const r = await sb.from('factura_venta_pagos').insert(ps.map((x) => ({ factura_id: actual.id, fecha: x.fecha || fmt.hoy(), forma: x.forma, documento: x.documento || null, banco: x.banco || null, valor: x.valor, usuario: (ctx.yo.usuario || '').toUpperCase() }))); if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error)); }
      window.FIN.aviso('Pagos guardados');
      const { data } = await sb.from('facturas_venta').select('*').eq('id', actual.id).single();
      pestana = 'PAGOS'; await abrir(data);
    }
    // La anulación se registra en Anulación de documentos DTE (quién, cuándo, motivo y, si se quiere, la factura nueva).
    async function anular() {
      if (!actual) return;
      location.hash = `#/facturacion/anulacion-de-documentos-dte/factura-${actual.id}`;
    }


    // ---------- Impresión y Excel de la factura ----------
    function datosImpresion() {
      const f = actual;
      const v = vendedores.find((x) => x.id === f.vendedor_id);
      return [`Factura: ${f.serie ? `${f.serie}-${f.numero_dte || ''}` : `interna ${f.numero}`}`, `Autorización: ${f.autorizacion || 'sin certificar'}`, `Emisión: ${fmt.fechaHora(f.fecha_emision)}`,
        `Cliente: ${f.cliente_codigo || ''} · ${f.nombre}`, `NIT: ${f.nit || ''}`, `Forma de pago: ${f.forma_pago}${f.forma_pago === 'CRÉDITO' ? ` ${f.dias_credito} días` : ''}`, `Vendedor: ${v ? v.nombre : '—'}`, `Estado: ${f.estado}`];
    }
    function pdf() {
      const f = actual;
      if (!f) return window.FIN.aviso('Registra primero la factura');
      // Representación gráfica FEL (diseño del sistema anterior); si el módulo no cargó, el formato sencillo.
      if (window.FACTURA_FEL) return window.FACTURA_FEL.aplica(f).then((si) => (si ? window.FACTURA_FEL.imprimir(f, lineas, { vendedor: vendedores.find((x) => x.id === f.vendedor_id), moneda: ctx.moneda(f.moneda_id) }) : formatoSencillo(f)));
      return formatoSencillo(f);
    }
    function formatoSencillo(f) {
      imprimir(`Factura ${f.numero}`, `<h1>Factura ${esc(f.serie ? `${f.serie}-${f.numero_dte || ''}` : `interna ${f.numero}`)}${f.estado === 'ANULADA' ? ' · ANULADA' : ''}</h1><h2>${esc(datosImpresion().join(' · '))}</h2>
        <table><thead><tr><th>#</th><th>Producto</th><th>Descripción</th><th>Lote</th><th>Vence</th><th class="n">Cantidad</th><th class="n">Precio</th><th class="n">Total</th></tr></thead><tbody>
        ${lineas.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(String(x.producto_codigo ?? ''))}</td><td>${esc(x.descripcion)}</td><td>${esc(x.lote || '')}</td><td>${esc(x.fecha_vencimiento ? fmt.fechaDia(x.fecha_vencimiento) : '')}</td><td class="n">${fmt.monto(x.cantidad)}</td><td class="n">${fmt.monto(x.precio)}</td><td class="n">${fmt.monto(x.cantidad * x.precio)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="7">Total (IVA incluido ${fmt.monto(f.iva)})</td><td class="n">${fmt.monto(f.total)}</td></tr><tr><td colspan="7">Pagado</td><td class="n">${fmt.monto(f.pagado)}</td></tr><tr><td colspan="7">Saldo</td><td class="n">${fmt.monto(f.saldo)}</td></tr></tfoot></table>
        <div class="firmas"><div>Elaboró: ${esc(f.usuario || '')}</div><div>Recibí conforme</div></div>`, { locId: f.localidad_id, orgId: f.organizacion_id });
    }
    function excel() {
      const f = actual;
      if (!f) return window.FIN.aviso('Registra primero la factura');
      if (!window.REPORTE_XLSX) return;
      const filas = lineas.map((x, i) => ({ valores: [i + 1, x.producto_codigo ?? '', x.descripcion, x.tipo, x.lote || '', x.fecha_vencimiento ? fmt.fechaDia(x.fecha_vencimiento) : '', Number(x.cantidad), Number(x.precio), fmt.redondear(x.cantidad * x.precio)] }));
      filas.push({ tipo: 'total', valores: ['', '', 'Total', '', '', '', lineas.reduce((t, x) => t + Number(x.cantidad), 0), null, Number(f.total)] },
        { tipo: 'nota', valores: ['', '', `IVA ${fmt.monto(f.iva)} · pagado ${fmt.monto(f.pagado)} · saldo ${fmt.monto(f.saldo)}`] });
      window.REPORTE_XLSX.generar({ titulo: `Factura ${f.serie ? `${f.serie}-${f.numero_dte || ''}` : `interna ${f.numero}`}`, parametros: datosImpresion(), orgId: f.organizacion_id, locId: f.localidad_id, hoja: 'Factura', archivo: `factura_${f.numero}`,
        columnas: [{ titulo: '#', ancho: 5 }, { titulo: 'Producto', ancho: 10 }, { titulo: 'Descripción', ancho: 50 }, { titulo: 'Tipo', ancho: 10 }, { titulo: 'Lote', ancho: 14 }, { titulo: 'Vence', ancho: 11 }, { titulo: 'Cantidad', ancho: 11, tipo: 'numero' }, { titulo: 'Precio', ancho: 13, tipo: 'monto' }, { titulo: 'Total', ancho: 15, tipo: 'monto' }],
        filas });
    }

    // Listas de valores: cada opción es «descripción — código» (se busca por cualquiera de los dos); al elegirla el campo queda con el código.
    cont.addEventListener('change', (e) => { const i = e.target; if (i && i.matches && i.matches('input[list]')) { const k = i.value.lastIndexOf(' — '); if (k >= 0) i.value = i.value.slice(k + 3).trim(); } }, true);
    // ---------- Eventos ----------
    cont.addEventListener('change', (e) => {
      if (e.target.dataset?.lado === 'lote') { const x = lineas[lineaSel]; const p = x?.producto_id && lotesInv.get(x.producto_id); const a = p && p.find((y) => y.lote === e.target.value); if (a?.vence) { const fv = ctx.pDet.querySelector('[data-lado=fecha_vencimiento]'); if (fv) fv.value = a.vence; x.fecha_vencimiento = a.vence; } }
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargarLocalidad().then(() => abrir(null));
      const form = e.target.closest('.vf-form');
      if (!form) return;
      const n = e.target.name;
      leerTablas();
      if (e.target.matches('[data-ot-buscar]')) {
        const v = e.target.value.trim(); const num = Number((v.match(/^\d+/) || [])[0]);
        const o = ordenesOT.find((x) => !x.factura_venta_id && (x.numero === num || textoOT(x) === v));
        if (o) return aplicarOT(o);
        if (v) window.FIN.aviso('Elige una orden de trabajo de la lista.');
        return;
      }
      if (n === 'cliente_codigo') {
        const c = clientes.find((x) => String(x.codigo) === e.target.value.trim());
        if (c) return repintar(datosCliente(c, actual?.fecha_emision));
      }
      if (n === 'tipo_factura') return repintar({ tipo_dte: DTE_DE[e.target.value] || 'FACT' });
      if (n === 'forma_pago' || n === 'dias_credito') { const h = encabezado(form); return repintar({ fecha_cobro: h.forma_pago === 'CRÉDITO' ? sumar(h.dias_credito, actual?.fecha_emision) : '' }); }
      if (['consumidor_final', 'agente_retenedor', 'retencion_isr'].includes(n)) return repintar();
      if (n === 'tipo_precio_id') { leerTablas(); const tp = Number(e.target.value) || null; lineas.forEach((x) => { if (x.producto_id && tp) { const p = precioDe(x.producto_id, tp); if (p) x.precio = p; } }); return repintar(); }
      if (n === 'moneda_id') form.elements.tipo_cambio.value = ctx.moneda(Number(e.target.value))?.iso === 'GTQ' ? form.elements.tipo_cambio.value : ctx.moneda(Number(e.target.value))?.cambio || 1;
      if (e.target.matches('tr[data-linea] [data-l=tipo]')) { leerTablas(); const x = lineas[Number(e.target.closest('tr').dataset.linea)]; if (x && x.tipo === 'SERVICIO') x.inventario = false; else if (x && x.producto_id) x.inventario = true; return repintar(); }
      const prod = e.target.closest('[data-l=producto]');
      if (prod && prod.dataset.leido) return;
      if (prod) {
        leerTablas();
        const tr = prod.closest('tr'); const x = lineas[Number(tr.dataset.linea)];
        const p = porCodigoProd(prod.value) || window.LECTOR.buscar(productos, prod.value);
        if (p) { llenarLinea(x, p, Number(form.elements.tipo_precio_id.value) || null); lineaSel = Number(tr.dataset.linea); return ponerLote(x).then(() => repintar()); }
        x.producto_id = null; x.inventario = false;
        const txt = prod.value.trim();
        if (txt && !/^d+$/.test(txt)) { x.producto_codigo = null; x.descripcion = [x.descripcion, txt.toUpperCase()].filter((y) => String(y || '').trim()).join(' '); if (!String(x.descripcion).trim()) x.descripcion = txt.toUpperCase(); }
        else x.producto_codigo = Number(txt) || null;
        repintar();
        if (txt && !/^d+$/.test(txt)) { const d = ctx.pDet.querySelector(`tr[data-linea="${tr.dataset.linea}"] [data-l=descripcion]`); if (d) { d.focus(); d.setSelectionRange(d.value.length, d.value.length); } }
        return;
      }
      if (e.target.closest('[data-c=cuenta], [data-c=centro]')) { leerTablas(); return repintar(); }
      totalizar();
    });
    cont.addEventListener('input', (e) => {
      if (e.target.closest('tr[data-linea], tr[data-conta], tr[data-pago]') || ['tipo_cambio', 'pct_retencion_iva', 'monto_retencion_isr'].includes(e.target.name)) {
        const tr = e.target.closest('tr[data-conta]');
        if (tr && e.target.dataset.c === 'debe' && e.target.value) tr.querySelector('[data-c=haber]').value = '';
        if (tr && e.target.dataset.c === 'haber' && e.target.value) tr.querySelector('[data-c=debe]').value = '';
        totalizar();
      }
    });
    cont.addEventListener('focusin', (e) => {
      const tr = e.target.closest('tr[data-linea]');
      if (!tr || Number(tr.dataset.linea) === lineaSel) return;
      leerTablas();
      lineaSel = Number(tr.dataset.linea);
      ctx.pDet.querySelectorAll('tr[data-linea]').forEach((x) => x.classList.toggle('actual', x === tr));
      const lado = ctx.pDet.querySelector('.vf-lado');
      const l = lineas[lineaSel]; const dis = editable() ? '' : 'disabled';
      if (lado && l) lado.innerHTML = `<small>Línea ${lineaSel + 1}</small>
        <label class="campo"><span>Unidad de medida</span><input data-lado="unidad_medida" value="${esc(l.unidad_medida || '')}" maxlength="60" ${dis}></label>
        ${l.tipo === 'SERVICIO' ? '<p class="vf-serv-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Servicio: no lleva lote, registro sanitario ni vencimiento, y no descarga inventario.</p>' : `<label class="campo"><span>Lote</span><input data-lado="lote" list="vf-lotes" value="${esc(l.lote || '')}" maxlength="40" placeholder="Lote del inventario" ${dis}></label>
        <label class="campo"><span>Registro sanitario</span><input data-lado="registro_sanitario" value="${esc(l.registro_sanitario || '')}" maxlength="60" ${dis}></label>
        <label class="campo"><span>Fecha de vencimiento</span><input type="date" data-lado="fecha_vencimiento" value="${esc(l.fecha_vencimiento || '')}" ${dis}></label>
        <label class="campo"><span>Fecha de fabricación</span><input type="date" data-lado="fecha_fabricacion" value="${esc(l.fecha_fabricacion || '')}" ${dis}></label>`}`;
      listaLotes(l);
    });
    cont.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && e.target.matches('tr[data-linea] [data-l=descripcion]')) { e.preventDefault(); e.target.closest('tr').querySelector('[data-l=cantidad]')?.select(); return; }
      if (e.key === 'Enter' && e.target.matches('tr[data-linea] [data-l=producto]')) { e.preventDefault(); const c = e.target.value; if (!c.trim()) return; e.target.dataset.leido = '1'; e.target.value = ''; const i = lecturasPend ? null : Number(e.target.closest('tr').dataset.linea); lecturasPend++; enCola(() => leerEnFila(i, c).finally(() => { lecturasPend--; })); return; }
      if (e.key === 'Enter' && e.target.matches('[data-escanear]')) { e.preventDefault(); const c = e.target.value; e.target.value = ''; if (c.trim()) enCola(() => escanear(c)); }
    });
    cont.addEventListener('click', async (e) => {
      const pb = e.target.closest('[data-paleta]');
      if (pb) { const k = pb.dataset.paleta; paleta = paleta === k ? null : k; ctx.pDet.querySelectorAll('.vfp-pal').forEach((x) => { const ab = x.dataset.pal === paleta; x.classList.toggle('abierta', ab); x.querySelector('.vfp-cab').setAttribute('aria-expanded', ab); }); if (paleta) ctx.pDet.querySelector(`.vfp-pal[data-pal="${paleta}"] .vfp-cuerpo`)?.querySelector('input:not([disabled]), select:not([disabled])')?.focus(); return null; }
      const tab = e.target.closest('[data-pestana]');
      if (tab) {
        leerTablas(); pestana = tab.dataset.pestana; const form = ctx.pDet.querySelector('.vf-form'); if (!form) return null;
        repintar();
        if (pestana === 'LISTADO' && !listado) { await cargarListado(); if (pestana === 'LISTADO') repintar(); }
        return null;
      }
      const ver = e.target.closest('tr[data-ver-factura]');
      const anu = e.target.closest('[data-anular-id]');
      if (anu || (ver && Number(ver.dataset.verFactura) !== actual?.id)) {
        const id = Number((anu || ver).dataset.anularId || (anu || ver).dataset.verFactura);
        const { data } = await sb.from('facturas_venta').select('*').eq('id', id).single();
        if (!data) return null;
        await abrir(data);
        return anu ? anular() : null;
      }
      const ql = e.target.closest('[data-quitar-linea]'); if (ql) { leerTablas(); lineas.splice(Number(ql.dataset.quitarLinea), 1); if (!lineas.length) lineas.push(nuevaLinea()); lineaSel = 0; return repintar(); }
      const qc = e.target.closest('[data-quitar-conta]'); if (qc) { leerTablas(); conta.splice(Number(qc.dataset.quitarConta), 1); return repintar(); }
      const qp = e.target.closest('[data-quitar-pago]'); if (qp) { leerTablas(); pagos.splice(Number(qp.dataset.quitarPago), 1); return repintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (!a) return;
      if (a === 'nueva') { pestana = 'DETALLE'; return abrir(null); }
      if (a === 'modificar') { modificando = true; return repintar(); }
      if (a === 'cancelar') return abrir(actual);
      if (a === 'ot-quitar') { otSel = null; return repintar(); }
      if (a === 'linea-servicio') { leerTablas(); const v0 = lineas.findIndex((y) => lineaVacia(y)); if (v0 >= 0) lineas.splice(v0, 1); lineas.push({ ...nuevaLinea(), tipo: 'SERVICIO', inventario: false }); lineaSel = lineas.length - 1; repintar(); return ctx.pDet.querySelector(`tr[data-linea="${lineaSel}"] [data-l=descripcion]`)?.focus(); }
      if (a === 'linea') { leerTablas(); lineas.push(nuevaLinea()); lineaSel = lineas.length - 1; repintar(); return ctx.pDet.querySelector(`tr[data-linea="${lineaSel}"] [data-l=producto]`)?.focus(); }
      if (a === 'conta') { leerTablas(); conta.push({ cuenta_id: null, centro_id: null, concepto: '', debe: 0, haber: 0 }); return repintar(); }
      if (a === 'pago') { leerTablas(); pagos.push({ fecha: fmt.hoy(), forma: 'EFECTIVO', documento: '', banco: '', valor: 0 }); return repintar(); }
      if (a === 'guardar-pagos') return guardarPagos();
      if (a === 'anular') return anular();
      if (a === 'lista-consultar') { listaTexto = ctx.pDet.querySelector('[name=lista_texto]')?.value || ''; listado = null; listaVista = 'FACTURAS'; repintar(); await cargarListado(); return repintar(); }
      if (a === 'lista-productos') {
        listaVista = listaVista === 'PRODUCTOS' ? 'FACTURAS' : 'PRODUCTOS'; repintar();
        if (listaVista === 'PRODUCTOS' && !vendidos) { await cargarVendidos(); repintar(); }
        return null;
      }
      if (a === 'certificar') return certificar();
      if (a === 'xml-fel') return actual && window.FEL_COFIDI.descargarXml(sb, { origen: 'FACTURA', id: actual.id, cual: e.target.closest('[data-xml]').dataset.xml });
      if (a === 'pdf') return pdf();
      if (a === 'etiquetas') return window.ETIQUETAS.deDocumento(ctx.sel.loc, `Factura ${[actual.serie, actual.numero_dte].filter(Boolean).join('-') || actual.numero}`, lineas);
      if (a === 'validar') return validar();
      if (a === 'rep-salida') return repSalida();
      if (a === 'rep-envio') return repEnvio();
      if (a === 'guia') { guiaTamano = ctx.pDet.querySelector('[name=guia_tamano]:checked')?.value || 'COMPLETA'; return guia(); }
      if (a === 'excel') return excel();
      if (a === 'lov-producto') {
        leerTablas();
        const i = Number(e.target.closest('[data-lov-linea]').dataset.lovLinea); const x = lineas[i]; if (!x) return null;
        const id = await window.LOV({ titulo: 'Productos', columnas: ['Código', 'Nombre', 'Unidad', 'Lote', 'Precio'], actual: x.producto_id,
          filas: productos.filter((p) => p.estado === 'ACTIVO').map((p) => { const tp = Number(ctx.pDet.querySelector('[name=tipo_precio_id]')?.value) || null; const pr = tp ? precioDe(p.id, tp) : 0;
            return { id: p.id, celdas: [p.codigo, p.nombre, p.tipos_medida?.nombre || '', p.lote || '', pr ? fmt.monto(pr) : ''] }; }) });
        const p = id ? productos.find((y) => y.id === id) : null;
        if (!p) return null;
        llenarLinea(x, p, Number(ctx.pDet.querySelector('[name=tipo_precio_id]')?.value) || null); lineaSel = i;
        await ponerLote(x);
        return repintar();
      }
      if (a === 'lov-clientes') {
        // Lista de valores de clientes: al elegir uno se traen NIT, dirección, correo, teléfono, contacto, vendedor, precio, bodega, crédito y entrega.
        leerTablas();
        const id = await window.LOV({ titulo: 'Clientes', columnas: ['Código', 'Nombre', 'NIT', 'Dirección', 'Teléfono'], actual: clientes.find((x) => String(x.codigo) === String(ctx.pDet.querySelector('[name=cliente_codigo]')?.value || '').trim())?.id,
          filas: clientes.filter((x) => x.estado !== 'INACTIVO').map((x) => ({ id: x.id, celdas: [x.codigo, x.nombre, x.tipo_documento === 'CF' ? 'CF' : x.documento || '', x.direccion || '', x.telefono || ''] })) });
        const c = id ? cliente(id) : null;
        if (c) return repintar(datosCliente(c, actual?.fecha_emision));
        return null;
      }
    });
    cont.addEventListener('submit', (e) => {
      if (!e.target.matches('.vf-form')) return;
      e.preventDefault();
      // Enter en «Consultar por cliente» consulta el listado; no guarda la factura.
      if (document.activeElement?.name === 'lista_texto') return ctx.pDet.querySelector('[data-accion=lista-consultar]')?.click();
      guardar(e.target);
    });

    iniciar();
  };
})();
