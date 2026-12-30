// Reportes de Facturación/Ventas y de Compras (mismo diseño que los de Inventarios):
//   Ventas por período · Ventas por cliente · Cuentas por cobrar · Gráfica de ventas
//   Compras por período · Compras por proveedor · Cuentas por pagar · Gráfica de compras
// Parámetros: organización, localidad, fecha (hoy por defecto; los de período también «desde», el 1 de enero),
// un producto o todos, contenido resumido o detallado y gráficas. Vista previa en pantalla y PDF o Excel con
// las gráficas al final. Montos en quetzales (los documentos en otra moneda se pasan con su tipo de cambio).
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
  const cant = (n) => Number(n || 0).toLocaleString('es-GT', { maximumFractionDigits: 4 });
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b></div>`;
  const diaLocal = (v) => (!v ? '' : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }));
  const sumarDias = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + Number(n || 0)); return x.toLocaleDateString('en-CA'); };
  const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);
  const G = () => window.GRAFICAS;
  const MAX_VISTA = 1500, MAX_VISTA_ITEMS = 6000;
  const BANDAS = [['No vencido', (d) => d <= 0], ['1 a 30', (d) => d > 0 && d <= 30], ['31 a 60', (d) => d > 30 && d <= 60], ['61 a 90', (d) => d > 60 && d <= 90], ['Más de 90', (d) => d > 90]];
  const ini = (x) => `${x}T00:00:00-06:00`, fin = (x) => `${x}T23:59:59.999-06:00`;

  // Lado de cada módulo: de dónde se leen los documentos y cómo se llaman las cosas.
  const LADOS = {
    VENTAS: {
      grupo: 'Facturación/Ventas · Reportes', conIva: false, tercero: 'Cliente', terceros: 'Clientes', doc: 'Facturas', verbo: 'Ventas', cxx: 'Cuentas por cobrar',
      camposDoc: 'id, numero, no_interno, serie, numero_dte, fecha_emision, fecha_cobro, dias_credito, cliente_id, cliente_codigo, nombre, nit, moneda_id, tipo_cambio, total, total_mi, iva, saldo, estado',
      docs: (sb, loc, desde, hasta) => sb.from('facturas_venta').select(LADOS.VENTAS.camposDoc).eq('localidad_id', loc).neq('estado', 'ANULADA').gte('fecha_emision', ini(desde)).lte('fecha_emision', fin(hasta)).order('fecha_emision').order('id'),
      lineas: (sb, loc, desde, hasta, pid) => { let q = sb.from('factura_venta_lineas').select(`id, producto_id, descripcion, cantidad, precio, total, facturas_venta!inner(${LADOS.VENTAS.camposDoc})`).eq('facturas_venta.localidad_id', loc).neq('facturas_venta.estado', 'ANULADA').gte('facturas_venta.fecha_emision', ini(desde)).lte('facturas_venta.fecha_emision', fin(hasta)).order('id'); if (pid) q = q.eq('producto_id', pid); return q; },
      deLinea: (l) => l.facturas_venta,
      norm: (d, k) => ({ id: d.id, fecha: diaLocal(d.fecha_emision), doc: [d.serie, d.numero_dte].filter(Boolean).join('-') || d.no_interno || String(d.numero), tId: d.cliente_id || d.nit || d.nombre, tCod: d.cliente_codigo ?? '', tNom: d.nombre || '', nit: d.nit || '', valor: Number(d.total) * k, iva: Number(d.iva || 0) * k, vence: d.fecha_cobro || sumarDias(diaLocal(d.fecha_emision), d.dias_credito || 0) })
    },
    COMPRAS: {
      grupo: 'Compras · Reportes', conIva: true, tercero: 'Proveedor', terceros: 'Proveedores', doc: 'Compras', verbo: 'Compras', cxx: 'Cuentas por pagar',
      camposDoc: 'id, numero, serie, documento, fecha_documento, fecha_vencimiento, proveedor_id, proveedor_codigo, proveedor_nombre, nit, moneda_id, tipo_cambio, valor_total, iva, estado, tipo_operacion, clasificacion, tipo_documento, tipo_dte, iva_importacion, dai',
      docs: (sb, loc, desde, hasta) => sb.from('compras').select(LADOS.COMPRAS.camposDoc).eq('localidad_id', loc).eq('estado', 'ACTIVA').gte('fecha_documento', desde).lte('fecha_documento', hasta).order('fecha_documento').order('id'),
      lineas: (sb, loc, desde, hasta, pid) => { let q = sb.from('compra_articulos').select(`id, producto_id, cantidad, costo_unitario, costo_total, compras!inner(${LADOS.COMPRAS.camposDoc})`).eq('compras.localidad_id', loc).eq('compras.estado', 'ACTIVA').gte('compras.fecha_documento', desde).lte('compras.fecha_documento', hasta).order('id'); if (pid) q = q.eq('producto_id', pid); return q; },
      deLinea: (l) => l.compras,
      norm: (d, k) => ({ id: d.id, fecha: d.fecha_documento, doc: [d.serie, d.documento].filter(Boolean).join('-') || String(d.numero), tId: d.proveedor_id || d.nit || d.proveedor_nombre, tCod: d.proveedor_codigo ?? '', tNom: d.proveedor_nombre || '', nit: d.nit || '', valor: Number(d.valor_total) * k, iva: Number(d.iva || 0) * k, vence: d.fecha_vencimiento || d.fecha_documento })
    }
  };

  const REPORTES = {
    'ventas-por-periodo': { lado: 'VENTAS', tipo: 'PERIODO', titulo: 'Ventas por período', icono: 'ti-calendar-stats' },
    'ventas-por-cliente': { lado: 'VENTAS', tipo: 'TERCERO', titulo: 'Ventas por cliente', icono: 'ti-users' },
    'reporte-cuentas-por-cobrar': { lado: 'VENTAS', tipo: 'SALDOS', titulo: 'Cuentas por cobrar', icono: 'ti-cash' },
    'grafica-de-ventas': { lado: 'VENTAS', tipo: 'GRAFICA', titulo: 'Gráfica de ventas', icono: 'ti-chart-histogram' },
    'compras-por-periodo': { lado: 'COMPRAS', tipo: 'PERIODO', titulo: 'Compras por período', icono: 'ti-calendar-stats' },
    'compras-por-proveedor': { lado: 'COMPRAS', tipo: 'TERCERO', titulo: 'Compras por proveedor', icono: 'ti-truck' },
    'reporte-cuentas-por-pagar': { lado: 'COMPRAS', tipo: 'SALDOS', titulo: 'Cuentas por pagar', icono: 'ti-receipt-2' },
    'grafica-de-compras': { lado: 'COMPRAS', tipo: 'GRAFICA', titulo: 'Gráfica de compras', icono: 'ti-chart-histogram' }
  };

  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await hacer().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
    return out;
  }

  // Motor de un reporte: lee los documentos y arma el reporte (columnas, filas, KPIs y gráficas) sin pantalla.
  // env: { sb, f: { desde, fecha, producto, contenido }, productos(), loc(), org(), moneda(id), empresa() }.
  // Lo usan la pantalla de cada reporte y los Reportes gerenciales.
  // Orden de clientes o proveedores (filtro y renglones): por código (por omisión ascendente), nombre o valor.
  const ORDEN_TER = [['codigo:asc', 'Código ↑'], ['codigo:desc', 'Código ↓'], ['nombre:asc', 'Nombre ↑'], ['nombre:desc', 'Nombre ↓'], ['valor:desc', 'Valor ↓'], ['valor:asc', 'Valor ↑']];
  function ordenarTerceros(xs, orden = 'codigo:asc') {
    const [c, dir] = (orden || 'codigo:asc').split(':'), s = dir === 'desc' ? -1 : 1;
    const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? Infinity : Number(v));
    return [...xs].sort((a, b) => {
      let d = c === 'valor' ? (a.valor || 0) - (b.valor || 0) : c === 'nombre' ? String(a.nom || '').localeCompare(String(b.nom || ''), 'es') : num(a.cod) - num(b.cod) || String(a.cod ?? '').localeCompare(String(b.cod ?? ''));
      if (!d) d = String(a.nom || '').localeCompare(String(b.nom || ''), 'es');
      return d * s;
    });
  }
  function motor(id, env) {
    const R = REPORTES[id], L = LADOS[R.lado];
    const { sb, f } = env;
    const prod = (pid) => env.productos().find((p) => p.id === pid);
    const etiqueta = (p) => `${p.nombre} — ${p.codigo_producto || p.codigo}`;
    const empresa = env.empresa;
    const k = (d) => (R.lado === 'VENTAS' ? window.TC_VENTA(d, env.moneda(d.moneda_id)?.iso) : env.moneda(d.moneda_id)?.iso && env.moneda(d.moneda_id).iso !== 'GTQ' ? Number(d.tipo_cambio) || 1 : 1);
    const conPeriodo = R.tipo !== 'SALDOS';
    // Tipo de compra (solo compras): f.tipoCompra = TODOS (por omisión), LOCAL o IMPORTACION; cada documento lleva el suyo en .tc.
    const O = R.lado === 'COMPRAS' ? window.ORIGEN_COMPRA : null, tipoC = () => (O && f.tipoCompra && f.tipoCompra !== 'TODOS' ? f.tipoCompra : '');
    let exteriores = null;
    const norm = (d, kk) => (O ? { ...L.norm(d, kk), tc: O.de(d, exteriores) } : L.norm(d, kk));
    const delTipo = (xs) => (tipoC() ? xs.filter((x) => x.tc === tipoC()) : xs);
    // Vendedor (solo ventas): f.vendedor = id; env.vendedores() da los nombres para el encabezado.
    const vend = () => (f.vendedor && R.lado === 'VENTAS' ? Number(f.vendedor) : null);
    const conV = (q, lineas) => (vend() ? q.eq(lineas ? 'facturas_venta.vendedor_id' : 'vendedor_id', vend()) : q);
    async function leerPeriodo() {
      const loc = env.loc(), pid = f.producto ? Number(f.producto) : null;
      const out = { regs: [], lineas: [] };
      if (pid || R.tipo === 'GRAFICA') {
        const ls = await leerTodo(() => conV(L.lineas(sb, loc, desdeQ(), f.fecha, pid), true));
        out.lineas = ls.map((l) => { const d = L.deLinea(l); const kk = k(d); const cantidad = Number(l.cantidad) || 0; const valor = Number(l.total ?? l.costo_total) * kk;
          return { ...norm(d, kk), producto_id: l.producto_id, nomProd: prod(l.producto_id)?.nombre || l.descripcion || `Producto ${l.producto_id ?? ''}`, cantidad, valor, iva: 0, precio: cantidad ? valor / cantidad : 0 }; });
      }
      if (pid) out.regs = out.lineas;
      else out.regs = (await leerTodo(() => conV(L.docs(sb, loc, desdeQ(), f.fecha)))).map((d) => ({ ...norm(d, k(d)), k: k(d), cantidad: null }));
      return out;
    }
    // Saldo a la fecha = saldo actual + lo cobrado/pagado después de la fecha (y notas posteriores en ventas).
    async function leerSaldos() {
      const loc = env.loc(), al = f.fecha;
      let docs, despues = new Map();
      const sumar = (id, v) => despues.set(id, (despues.get(id) || 0) + v);
      if (R.lado === 'VENTAS') {
        const [fs, pg, nt] = await Promise.all([
          leerTodo(() => conV(sb.from('facturas_venta').select(L.camposDoc).eq('localidad_id', loc).neq('estado', 'ANULADA').lte('fecha_emision', fin(al)).order('fecha_emision').order('id'))),
          leerTodo(() => sb.from('factura_venta_pagos').select('id, factura_id, valor, facturas_venta!inner(localidad_id)').eq('facturas_venta.localidad_id', loc).gt('fecha', fin(al)).order('id')),
          leerTodo(() => sb.from('notas_venta').select('id, factura_id, tipo, valor').eq('localidad_id', loc).neq('estado', 'ANULADA').not('factura_id', 'is', null).gt('fecha_emision', fin(al)).order('id'))
        ]);
        pg.forEach((x) => sumar(x.factura_id, Number(x.valor)));
        nt.forEach((x) => sumar(x.factura_id, x.tipo === 'DÉBITO' ? -Number(x.valor) : Number(x.valor)));
        docs = fs.map((d) => ({ d, saldo: Math.max(0, r2(Number(d.saldo || 0) + (despues.get(d.id) || 0))) }));
      } else {
        const cs = await leerTodo(() => sb.from('compras_saldo').select(`${L.camposDoc}, neto, pendiente`).eq('localidad_id', loc).eq('estado', 'ACTIVA').lte('fecha_documento', al).order('fecha_documento').order('id'));
        const ids = cs.map((x) => x.id);
        for (let i = 0; i < ids.length; i += 300) {
          const ab = await leerTodo(() => sb.from('compra_abonos').select('compra_id, valor').in('compra_id', ids.slice(i, i + 300)).gt('fecha', al).order('compra_id'));
          ab.forEach((x) => sumar(x.compra_id, Number(x.valor)));
        }
        docs = cs.map((d) => ({ d, saldo: Math.max(0, r2(Number(d.pendiente || 0) + (despues.get(d.id) || 0))) }));
      }
      let ids = null;
      if (f.producto) ids = new Set((await leerTodo(() => L.lineas(sb, loc, '2000-01-01', al, Number(f.producto)))).map((l) => L.deLinea(l).id));
      return { regs: docs.filter((x) => x.saldo > 0.004 && (!ids || ids.has(x.d.id))).map(({ d, saldo }) => { const kk = k(d); const n = norm(d, kk); const dias = n.vence ? diasEntre(n.vence, al) : 0; return { ...n, k: kk, saldo: saldo * kk, dias }; }) };
    }

    // Productos y servicios de cada documento (reportes por período y por cliente o proveedor, detallados): documento → sus líneas.
    //   Se leen por bloques; con el filtro de un producto no hacen falta (cada renglón ya es la línea del producto).
    //   Una compra sin artículos (gastos y servicios) lleva su descripción como único renglón, sin cantidades.
    const conItems = () => ['PERIODO', 'TERCERO'].includes(R.tipo) && f.contenido === 'DETALLADO' && !f.producto && !!f.items;
    async function leerItems(regs) {
      const ids = [...new Set(regs.map((x) => x.id))], m = new Map();
      const porBloques = async (xs, leer) => { const bs = []; for (let i = 0; i < xs.length; i += 150) bs.push(xs.slice(i, i + 150)); for (let i = 0; i < bs.length; i += 6) (await Promise.all(bs.slice(i, i + 6).map((b) => leerTodo(() => leer(b))))).flat().forEach(poner); };
      const poner = (l) => { const a = m.get(l.doc); if (a) a.push(l); else m.set(l.doc, [l]); };
      if (R.lado === 'VENTAS') await porBloques(ids, (b) => sb.from('factura_venta_lineas').select('id, linea, doc:factura_id, descripcion, cantidad, precio, descuento, total').in('factura_id', b).order('factura_id').order('linea').order('id'));
      else {
        await porBloques(ids, (b) => sb.from('compra_articulos').select('id, linea, doc:compra_id, producto_id, producto_codigo, cantidad, precio:costo_unitario, descuento, total:costo_total, productos(codigo_producto, nombre)').in('compra_id', b).order('compra_id').order('linea').order('id'));
        m.forEach((ls) => ls.forEach((l) => { l.descripcion = l.productos ? [l.productos.codigo_producto, l.productos.nombre].filter(Boolean).join(' · ') : `Producto ${l.producto_codigo ?? l.producto_id ?? ''}`; }));
        await porBloques(ids.filter((x) => !m.has(x)), (b) => sb.from('compras').select('doc:id, descripcion').in('id', b).not('descripcion', 'is', null).order('id'));
      }
      return m;
    }

    const parametros = (extra = []) => [`Empresa: ${empresa()}`, conPeriodo ? (historia() ? `Toda la historia${f.inicioHist ? ` (del ${fmt.fechaDia(f.inicioHist)})` : ''} al ${fmt.fechaDia(f.fecha)}` : `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.fecha)}`) : `Saldo al ${fmt.fechaDia(f.fecha)}`,
      `Producto: ${f.producto ? etiqueta(prod(Number(f.producto))) : 'Todos'}`, ...(O ? [`Tipo de compra: ${O.opcion(f.tipoCompra)}`] : []), ...parametrosTer(),
      ...(R.lado === 'VENTAS' ? [`Vendedor: ${vend() ? ((env.vendedores ? env.vendedores() : []).find((v) => v.id === vend())?.nombre || vend()) : 'Todos'}`] : []), ...extra];
    const agrupar = (xs, key) => { const m = new Map(); xs.forEach((x) => { const kk = key(x); const a = m.get(kk) || []; a.push(x); m.set(kk, a); }); return m; };
    const suma = (xs, c) => xs.reduce((t, x) => t + (Number(x[c]) || 0), 0);
    const mesDe = (x) => x.fecha.slice(0, 7);
    const mesTxt = (ym) => `${MES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
    const top = (xs, n = 10) => [...xs].sort((a, b) => b.valor - a.valor).slice(0, n);
    const parametrosTer = () => (R.tipo !== 'TERCERO' && R.lado === 'COMPRAS' ? [`${L.tercero}: ${f.tercero ? (env.terceroTxt ? env.terceroTxt() : f.tercero) : 'Todos'}`] : R.tipo === 'TERCERO' && f.ordenTer ? [`${L.tercero}: ${f.tercero ? (env.terceroTxt ? env.terceroTxt() : f.tercero) : 'Todos'}`, `Orden: ${(ORDEN_TER.find(([k]) => k === (f.ordenTer || 'codigo:asc')) || ORDEN_TER[0])[1]}`] : []);
    // Toda la historia: se lee desde 1990 y los meses empiezan en el primer documento.
    const historia = () => f.periodo === 'HISTORIA';
    const desdeQ = () => (historia() ? '1990-01-01' : f.desde);
    const meses = () => { const out = []; let d = (historia() ? f.inicioHist || f.fecha : f.desde).slice(0, 7); const h = f.fecha.slice(0, 7); while (d <= h && out.length < 240) { out.push(d); const [y, m] = d.split('-').map(Number); d = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; } return out; };

    function construir(datos) {
      const delT = delTipo(datos.regs), suyo = (R.tipo === 'TERCERO' || R.lado === 'COMPRAS') && f.tercero, regs = suyo ? delT.filter((x) => String(x.tId) === f.tercero) : delT, conProd = !!f.producto, det = f.contenido === 'DETALLADO';
      const base = { titulo: tipoC() ? `${R.titulo} · ${O.opcion(tipoC())}` : R.titulo, orgId: env.org(), locId: env.loc(), hoja: R.titulo.slice(0, 30), archivo: `${id}${tipoC() ? `_${tipoC().toLowerCase()}` : ''}_${f.fecha}` };
      // Columna con el tipo de cada compra; con todos los tipos, también los totales de cada uno.
      const tv = (v) => (O ? [v] : []), tcDe = (x) => O.nombre(x.tc), tcTer = (xs) => { const s = [...new Set(xs.map((x) => x.tc))]; return s.length > 1 ? 'Local e importación' : O.nombre(s[0]); }, colTc = () => tv(col('Tipo de compra', 'texto', 13));
      const porTipo = O && !tipoC() ? ['LOCAL', 'IMPORTACION'] : [], xsTipo = (xs, t) => xs.filter((x) => x.tc === t);
      const total = suma(regs, 'valor'), nDocs = new Set(regs.map((x) => x.id)).size;
      const colsDet = [col('Fecha', 'texto', 11), col('Documento', 'texto', 20), col(L.tercero, 'texto', 40), col('NIT', 'texto', 13), ...colTc(), ...(conProd ? [col('Cantidad', 'numero', 11), col('Precio prom.', 'monto', 13)] : L.conIva ? [col('IVA Q', 'monto', 13)] : []), col('Valor Q', 'monto', 15)];
      const filaDet = (x) => ({ valores: [fmt.fechaDia(x.fecha), x.doc, x.tNom, x.nit, ...(O ? [tcDe(x)] : []), ...(conProd ? [r4(x.cantidad), r2(x.precio)] : L.conIva ? [r2(x.iva)] : []), r2(x.valor)] });
      const subDet = (t, xs) => ({ valores: [t, '', '', '', ...tv(''), ...(conProd ? [r4(suma(xs, 'cantidad')), ''] : L.conIva ? [r2(suma(xs, 'iva'))] : []), r2(suma(xs, 'valor'))], tipo: 'subtotal' });
      // Detalle de los valores: los documentos (o las líneas del producto) que los integran, y cada uno a su documento.
      const D = window.DET_COMERCIAL, sub = parametros()[1], docDe = (x) => window.DETALLE.doc[R.lado === 'VENTAS' ? 'venta' : 'compra'](x.id);
      const colsD = [['Fecha', 'texto', (x) => fmt.fechaDia(x.fecha)], ['Documento', 'texto', (x) => x.doc], [L.tercero, 'texto', (x) => x.tNom], ...tv(['Tipo de compra', 'texto', (x) => tcDe(x)]), ...(conProd ? [['Cantidad', 'numero', (x) => r4(x.cantidad), true], ['Precio prom.', 'monto', (x) => x.precio, false]] : L.conIva ? [['IVA Q', 'monto', (x) => x.iva]] : []), ['Valor Q', 'monto', (x) => x.valor]];
      const dDocs = (titulo, xs) => (xs.length ? D.lista({ titulo, sub, xs, cols: colsD, det: docDe }) : null);
      const dTer = (xs, campo, det) => D.lista({ titulo: L.terceros, sub, xs, det, cols: [['Código', 'texto', (t) => String(t.cod ?? '')], [L.tercero, 'texto', (t) => t.nom], [L.doc, 'numero', (t) => new Set(t.xs.map((x) => x.id)).size, true], [campo === 'saldo' ? 'Saldo Q' : 'Valor Q', 'monto', (t) => t[campo]]] });
      const nomTer = (t) => `${t.cod ? `${t.cod} · ` : ''}${t.nom}`;
      const dTodo = dDocs(R.titulo, regs), dClientes = () => dTer(porTer, 'valor', (t) => dDocs(nomTer(t), t.xs))();
      const kpisBase = [[L.doc, nDocs, '', dTodo], [`Total ${L.verbo.toLowerCase()}`, `Q ${fmt.monto(total)}`, 'ec-fin', dTodo], ...(conProd ? [['Cantidad', cant(suma(regs, 'cantidad')), '', dTodo]] : L.conIva ? [['IVA', `Q ${fmt.monto(suma(regs, 'iva'))}`, '', dTodo]] : []), ['Promedio por documento', `Q ${fmt.monto(nDocs ? total / nDocs : 0)}`],
        ...porTipo.map((t) => { const xs = xsTipo(regs, t); return [O.opcion(t), `Q ${fmt.monto(suma(xs, 'valor'))}`, '', dDocs(O.opcion(t), xs)]; })];
      const porMes = agrupar(regs, mesDe), ms = meses();
      const grafMeses = () => G().columnas(`${L.verbo} por mes (Q)`, ms.map((m) => MES[Number(m.slice(5, 7)) - 1].slice(0, 3) + (ms.length > 12 ? ` ${m.slice(2, 4)}` : '')), porTipo.length ? porTipo.map((t, i) => ({ nombre: O.opcion(t), color: i ? G().COLORES.NARANJA : G().COLORES.AZUL, valores: ms.map((m) => suma(xsTipo(porMes.get(m) || [], t), 'valor')) })) : [{ nombre: L.verbo, color: G().COLORES.AZUL, valores: ms.map((m) => suma(porMes.get(m) || [], 'valor')) }], (v) => fmt.monto(v).replace(/\.00$/, ''));
      const porTer = ordenarTerceros([...agrupar(regs, (x) => x.tId)].map(([, xs]) => ({ cod: xs[0].tCod, nom: xs[0].tNom, nit: xs[0].nit, xs, valor: suma(xs, 'valor') })), f.ordenTer || 'valor:desc');
      const grafTer = () => G().barras(`${L.terceros} principales (10)`, top(porTer).map((t) => ({ etiqueta: t.nom, valor: t.valor, texto: `Q ${fmt.monto(t.valor)} · ${total ? ((t.valor / total) * 100).toFixed(1) : 0} %` })));

      // Cada documento con sus productos y servicios debajo. El importe de cada línea va en su propia columna para no mezclarlo con el valor del documento.
      function conDetalle(grupos, totalTxt, kpis, graficas) {
        const lineasDe = (x) => datos.items.get(x.id) || [], conDes = regs.some((x) => lineasDe(x).some((l) => Number(l.descuento)));
        const hueco = ['', '', ...(conDes ? [''] : []), ''], iva = (v) => (L.conIva ? [v] : []), filas = []; let nLineas = 0;
        const columnas = [{ ...col('Fecha', 'texto', 11), fijo: true }, { ...col('Documento', 'texto', 21), fijo: true }, col(`${L.tercero} / Producto o servicio`, 'texto', 58), { ...col('NIT', 'texto', 13), fijo: true }, ...tv({ ...col('Tipo de compra', 'texto', 13), fijo: true }), col('Cantidad', 'numero', 10), col(L.conIva ? 'Costo Q' : 'Precio Q', 'monto', 13), ...(conDes ? [col('Descuento Q', 'monto', 12)] : []), col('Importe Q', 'monto', 14), ...iva(col('IVA Q', 'monto', 13)), col('Valor Q', 'monto', 15)];
        const tot = (t, xs) => ({ valores: [t, '', '', '', ...tv(''), ...hueco, ...iva(r2(suma(xs, 'iva'))), r2(suma(xs, 'valor'))], tipo: 'subtotal' });
        const item = (valores) => filas.push({ valores: ['', '', ...valores, ...iva(''), ''], tipo: 'item', envolver: 2 });
        grupos.forEach((g) => {
          filas.push({ valores: [g.titulo], tipo: 'grupo', combinar: true });
          g.xs.forEach((x) => {
            const ls = lineasDe(x);
            filas.push({ valores: [fmt.fechaDia(x.fecha), x.doc, x.tNom, x.nit, ...(O ? [tcDe(x)] : []), ...hueco, ...iva(r2(x.iva)), r2(x.valor)], negrita: true, det: docDe(x) });
            ls.forEach((l) => {
              const t = String(l.descripcion || '').replace(/\s+/g, ' ').trim();
              if (l.total === undefined) return item([t || 'Sin detalle registrado', '', ...tv(''), ...hueco]); // compra sin artículos: solo su descripción
              nLineas += 1; item([t, '', ...tv(''), r4(l.cantidad), r2(Number(l.precio) * x.k), ...(conDes ? [Number(l.descuento) ? r2(Number(l.descuento) * x.k) : ''] : []), r2(Number(l.total) * x.k)]);
            });
            if (!ls.length) item([L.conIva ? 'Sin detalle registrado' : 'Sin productos registrados en esta factura', '', ...tv(''), ...hueco]);
          });
          filas.push({ ...tot(`${g.total} (${g.xs.length})`, g.xs), det: g.det });
        });
        filas.push({ ...tot(`${totalTxt} (${regs.length})`, regs), tipo: 'total', det: dTodo });
        return { ...base, parametros: parametros(['Detallado con productos y servicios']), columnas, filas, n: regs.length, conItems: true, kpis: [...kpis, ['Productos y servicios', nLineas.toLocaleString('es-GT')]], graficas };
      }

      if (R.tipo === 'PERIODO') {
        if (det && conItems() && datos.items) return conDetalle(ms.filter((m) => porMes.get(m)).map((m) => ({ titulo: mesTxt(m), total: `Total ${mesTxt(m)}`, xs: porMes.get(m), det: dDocs(mesTxt(m), porMes.get(m)) })), 'Total del período', kpisBase, [grafMeses()]);
        if (det) {
          const filas = [];
          ms.forEach((m) => { const xs = porMes.get(m); if (!xs) return; filas.push({ valores: [mesTxt(m)], tipo: 'grupo', combinar: true }); xs.forEach((x) => filas.push({ ...filaDet(x), det: docDe(x) })); filas.push({ ...subDet(`Total ${mesTxt(m)} (${xs.length})`, xs), det: dDocs(mesTxt(m), xs) }); });
          filas.push({ ...subDet(`Total del período (${regs.length})`, regs), tipo: 'total', det: dTodo });
          return { ...base, parametros: parametros(['Detallado']), columnas: colsDet, filas, n: regs.length, kpis: kpisBase, graficas: [grafMeses()] };
        }
        const filas = ms.map((m) => { const xs = porMes.get(m) || []; const v = suma(xs, 'valor');
          return { valores: [mesTxt(m), new Set(xs.map((x) => x.id)).size, ...(conProd ? [r4(suma(xs, 'cantidad'))] : L.conIva ? [r2(suma(xs, 'iva'))] : []), ...porTipo.map((t) => r2(suma(xsTipo(xs, t), 'valor'))), r2(v), total ? v / total : 0], det: dDocs(mesTxt(m), xs) }; });
        filas.push({ valores: ['Total del período', nDocs, ...(conProd ? [r4(suma(regs, 'cantidad'))] : L.conIva ? [r2(suma(regs, 'iva'))] : []), ...porTipo.map((t) => r2(suma(xsTipo(regs, t), 'valor'))), r2(total), total ? 1 : 0], tipo: 'total', det: dTodo });
        return { ...base, parametros: parametros(['Resumido por mes']), n: regs.length, kpis: kpisBase, graficas: [grafMeses()], filas,
          columnas: [col('Mes', 'texto', 20), col(L.doc, 'entero', 11), ...(conProd ? [col('Cantidad', 'numero', 12)] : L.conIva ? [col('IVA Q', 'monto', 14)] : []), ...porTipo.map((t) => col(`${O.opcion(t)} Q`, 'monto', 16)), col('Valor Q', 'monto', 16), col('% del total', 'porcentaje', 11)] };
      }
      if (R.tipo === 'TERCERO') {
        const recientes = (xs) => [...xs].sort((x1, x2) => x2.fecha.localeCompare(x1.fecha) || String(x2.doc).localeCompare(String(x1.doc)));
        if (det && conItems() && datos.items) return conDetalle(porTer.map((t) => ({ titulo: `${t.cod ? `${t.cod} · ` : ''}${t.nom}${t.nit ? ` · NIT ${t.nit}` : ''}`, total: `Total ${L.tercero.toLowerCase()}`, xs: recientes(t.xs), det: dDocs(nomTer(t), t.xs) })), 'Total general', [[L.terceros, porTer.length, '', dClientes], ...kpisBase], [grafTer()]);
        if (det) {
          const filas = [];
          porTer.forEach((t) => { filas.push({ valores: [`${t.cod ? `${t.cod} · ` : ''}${t.nom}${t.nit ? ` · NIT ${t.nit}` : ''}`], tipo: 'grupo', combinar: true }); recientes(t.xs).forEach((x) => filas.push({ ...filaDet(x), det: docDe(x) })); filas.push({ ...subDet(`Total ${L.tercero.toLowerCase()} (${t.xs.length})`, t.xs), det: dDocs(nomTer(t), t.xs) }); });
          filas.push({ ...subDet(`Total general (${regs.length})`, regs), tipo: 'total', det: dTodo });
          return { ...base, parametros: parametros(['Detallado']), columnas: colsDet, filas, n: regs.length, kpis: [[L.terceros, porTer.length, '', dClientes], ...kpisBase], graficas: [grafTer()] };
        }
        const filas = porTer.map((t) => ({ valores: [String(t.cod ?? ''), t.nom, t.nit, ...(O ? [tcTer(t.xs)] : []), new Set(t.xs.map((x) => x.id)).size, ...(conProd ? [r4(suma(t.xs, 'cantidad'))] : []), r2(t.valor), total ? t.valor / total : 0], det: dDocs(nomTer(t), t.xs) }));
        filas.push({ valores: [`Total (${porTer.length} ${L.terceros.toLowerCase()})`, '', '', ...tv(''), nDocs, ...(conProd ? [r4(suma(regs, 'cantidad'))] : []), r2(total), total ? 1 : 0], tipo: 'total', det: dTodo });
        return { ...base, parametros: parametros(['Resumido por ' + L.tercero.toLowerCase()]), n: regs.length, kpis: [[L.terceros, porTer.length, '', dClientes], ...kpisBase], graficas: [grafTer()], filas,
          columnas: [col('Código', 'texto', 10), col(L.tercero, 'texto', 44), col('NIT', 'texto', 13), ...tv(col('Tipo de compra', 'texto', 18)), col(L.doc, 'entero', 10), ...(conProd ? [col('Cantidad', 'numero', 12)] : []), col('Valor Q', 'monto', 16), col('% del total', 'porcentaje', 11)] };
      }
      if (R.tipo === 'SALDOS') {
        const tot = suma(regs, 'saldo');
        const bandas = BANDAS.map(([t, en]) => ({ t, v: suma(regs.filter((x) => en(x.dias)), 'saldo') }));
        const ters = [...agrupar(regs, (x) => x.tId)].map(([, xs]) => ({ cod: xs[0].tCod, nom: xs[0].tNom, nit: xs[0].nit, xs, saldo: suma(xs, 'saldo'), mora: Math.max(...xs.map((x) => x.dias)) })).sort((a, b) => b.saldo - a.saldo);
        const graficas = [G().barras('Antigüedad de saldos (Q)', bandas.map((b) => ({ etiqueta: b.t, valor: b.v, texto: `Q ${fmt.monto(b.v)} · ${tot ? ((b.v / tot) * 100).toFixed(1) : 0} %` }))),
          G().barras(`${L.terceros} con mayor saldo (10)`, ters.slice(0, 10).map((t) => ({ etiqueta: t.nom, valor: t.saldo, texto: `Q ${fmt.monto(t.saldo)}` })), G().COLORES.NARANJA)];
        // Saldos: los documentos pendientes y, de cada uno, el documento con sus pagos y notas hasta la fecha.
        const colsS = [['Documento', 'texto', (x) => x.doc], ['Fecha', 'texto', (x) => fmt.fechaDia(x.fecha)], ['Vence', 'texto', (x) => fmt.fechaDia(x.vence)], ['Días mora', 'numero', (x) => (x.dias > 0 ? x.dias : 0)], [L.tercero, 'texto', (x) => x.tNom], ...tv(['Tipo de compra', 'texto', (x) => tcDe(x)]), ['Valor Q', 'monto', (x) => x.valor], ['Saldo Q', 'monto', (x) => x.saldo]];
        const saldoDe = (x) => D.saldo(R.lado, x.id, { al: f.fecha, k: x.k, saldo: x.saldo });
        const dSal = (titulo, xs) => (xs.length ? D.lista({ titulo, sub, xs, cols: colsS, det: saldoDe }) : null);
        const deBanda = (xs, i) => xs.filter((x) => BANDAS[i][1](x.dias)), dSaldos = dSal(R.titulo, regs);
        const detBandas = (titulo, xs) => Object.fromEntries(BANDAS.map(([t], i) => [i + (O ? 4 : 3), dSal(titulo ? `${titulo} · ${t}` : t, deBanda(xs, i))]));
        const kpis = [[L.terceros, ters.length, '', dTer(ters, 'saldo', (t) => dSal(nomTer(t), t.xs))], [L.doc + ' con saldo', regs.length, '', dSaldos], ['Saldo total', `Q ${fmt.monto(tot)}`, 'ec-fin', dSaldos], ['Vencido', `Q ${fmt.monto(tot - bandas[0].v)}`, tot - bandas[0].v > 0 ? 'ec-alerta' : '', dSal('Vencido', regs.filter((x) => x.dias > 0))], ['Más de 90 días', `Q ${fmt.monto(bandas[4].v)}`, bandas[4].v > 0 ? 'ec-alerta' : '', dSal('Más de 90 días', deBanda(regs, 4))], ...porTipo.map((t) => { const xs = xsTipo(regs, t); return [O.opcion(t), `Q ${fmt.monto(suma(xs, 'saldo'))}`, '', dSal(O.opcion(t), xs)]; })];
        if (det) {
          const filas = [];
          ters.forEach((t) => { filas.push({ valores: [`${t.cod ? `${t.cod} · ` : ''}${t.nom}${t.nit ? ` · NIT ${t.nit}` : ''}`], tipo: 'grupo', combinar: true });
            [...t.xs].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach((x) => filas.push({ valores: [x.doc, ...(O ? [tcDe(x)] : []), fmt.fechaDia(x.fecha), fmt.fechaDia(x.vence), x.dias > 0 ? x.dias : 0, r2(x.valor), r2(x.saldo)], resaltar: x.dias > 90, det: saldoDe(x) }));
            filas.push({ valores: [`Total ${L.tercero.toLowerCase()} (${t.xs.length})`, '', '', '', ...tv(''), r2(suma(t.xs, 'valor')), r2(t.saldo)], tipo: 'subtotal', det: dSal(nomTer(t), t.xs) }); });
          filas.push({ valores: [`Total general (${regs.length})`, '', '', '', ...tv(''), r2(suma(regs, 'valor')), r2(tot)], tipo: 'total', det: dSaldos });
          return { ...base, parametros: parametros(['Detallado', 'Días de mora desde el vencimiento']), n: regs.length, kpis, graficas, filas,
            columnas: [col('Documento', 'texto', 20), ...colTc(), col('Fecha', 'texto', 11), col('Vence', 'texto', 11), col('Días mora', 'entero', 10), col('Valor Q', 'monto', 15), col('Saldo Q', 'monto', 15)] };
        }
        const filas = ters.map((t) => ({ valores: [String(t.cod ?? ''), t.nom, ...(O ? [tcTer(t.xs)] : []), t.xs.length, ...BANDAS.map(([, en]) => r2(suma(t.xs.filter((x) => en(x.dias)), 'saldo')) || ''), r2(t.saldo)], resaltar: t.mora > 90, det: dSal(nomTer(t), t.xs), dets: detBandas(nomTer(t), t.xs) }));
        filas.push({ valores: [`Total (${ters.length})`, '', ...tv(''), regs.length, ...bandas.map((b) => r2(b.v)), r2(tot)], tipo: 'total', det: dSaldos, dets: detBandas('', regs) });
        return { ...base, parametros: parametros(['Resumido · antigüedad de saldos']), n: regs.length, kpis, graficas, filas,
          columnas: [col('Código', 'texto', 10), col(L.tercero, 'texto', 40), ...tv(col('Tipo de compra', 'texto', 18)), col(L.doc, 'entero', 9), ...BANDAS.map(([t]) => col(t, 'monto', 13)), col('Saldo Q', 'monto', 15)] };
      }
      // Gráfica: datos por mes y las gráficas de meses, terceros y productos.
      const idsS = suyo && new Set(regs.map((x) => x.id)), lin = delTipo(datos.lineas).filter((x) => !idsS || idsS.has(x.id));
      const porProd = [...agrupar(lin, (x) => x.producto_id || x.nomProd)].map(([, xs]) => ({ etiqueta: xs[0].nomProd, valor: suma(xs, 'valor'), cantidad: suma(xs, 'cantidad') })).sort((a, b) => b.valor - a.valor);
      const filas = ms.map((m) => { const xs = porMes.get(m) || []; const v = suma(xs, 'valor'); return { valores: [mesTxt(m), new Set(xs.map((x) => x.id)).size, ...porTipo.map((t) => r2(suma(xsTipo(xs, t), 'valor'))), r2(v), total ? v / total : 0], det: dDocs(mesTxt(m), xs) }; });
      filas.push({ valores: ['Total', nDocs, ...porTipo.map((t) => r2(suma(xsTipo(regs, t), 'valor'))), r2(total), total ? 1 : 0], tipo: 'total', det: dTodo });
      return { ...base, parametros: parametros(), n: regs.length, kpis: kpisBase, filas,
        columnas: [col('Mes', 'texto', 20), col(L.doc, 'entero', 11), ...porTipo.map((t) => col(`${O.opcion(t)} Q`, 'monto', 16)), col('Valor Q', 'monto', 16), col('% del total', 'porcentaje', 11)],
        graficas: [grafMeses(), grafTer(), ...(conProd ? [] : [G().barras('Productos principales (10)', porProd.slice(0, 10).map((p) => ({ ...p, texto: `Q ${fmt.monto(p.valor)} · ${cant(p.cantidad)} u.` })), G().COLORES.VERDE)])] };
    }

    async function leer() {
      if (O) exteriores = await O.exteriores(sb, env.loc());
      return R.tipo === 'SALDOS' ? leerSaldos() : leerPeriodo();
    }
    return { leer, construir, conItems, leerItems, delTipo };
  }

  function reporte(cont, id) {
    const R = REPORTES[id], L = LADOS[R.lado];
    const ctx = montar(cont, { titulo: R.titulo, icono: R.icono, clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: L.grupo });
    const { sb } = ctx;
    const hoy = fmt.hoy();
    const f = { desde: `${hoy.slice(0, 4)}-01-01`, fecha: hoy, producto: '', tipoCompra: 'TODOS', tercero: '', ordenTer: 'codigo:asc', periodo: 'RANGO', inicioHist: '', contenido: R.tipo === 'SALDOS' || R.tipo === 'TERCERO' ? 'RESUMIDO' : 'RESUMIDO', graficas: true, items: true };
    let productos = [], datos = null, cargado = '', cfg = null;
    const prod = (pid) => productos.find((p) => p.id === pid);
    const etiqueta = (p) => `${p.nombre} — ${p.codigo_producto || p.codigo}`;
    const empresa = () => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
    const conPeriodo = R.tipo !== 'SALDOS', llevaItems = ['PERIODO', 'TERCERO'].includes(R.tipo);
    // Clientes (o proveedores) con documentos en el período, para el filtro.
    const terceros = () => ordenarTerceros([...new Map(M.delTipo(datos?.regs || []).map((x) => [String(x.tId), { id: String(x.tId), cod: x.tCod, nom: x.tNom }])).values()], f.ordenTer);
    const terceroTxt = () => { const t = terceros().find((x) => x.id === f.tercero); return t ? `${t.cod ? `${t.cod} · ` : ''}${t.nom}` : f.tercero; };
    const M = motor(id, { sb, f, productos: () => productos, loc: () => ctx.sel.loc, org: () => ctx.sel.org, moneda: (x) => ctx.moneda(x), empresa, terceroTxt });

    function pintarFiltros() {
      const p = f.producto ? prod(Number(f.producto)) : null;
      ctx.filtros(`${conPeriodo ? `<label class="campo"><span>Fechas</span><select name="periodo">${[['RANGO', 'Rango de fechas'], ['HISTORIA', 'Toda la historia']].map(([k, t]) => `<option value="${k}" ${f.periodo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.periodo === 'HISTORIA' ? f.inicioHist || '' : f.desde}" max="${f.fecha}" ${f.periodo === 'HISTORIA' ? 'disabled title="Toda la historia: desde el primer documento"' : ''}></label>` : ''}
        <label class="campo"><span>${conPeriodo ? 'Al' : 'Saldo al'}</span><input type="date" name="fecha" value="${f.fecha}" max="${hoy}"></label>
        <label class="campo cx-prov pr-prod"><span>Producto</span><input name="producto" list="rc-prods" value="${esc(p ? etiqueta(p) : '')}" placeholder="Todos los productos" autocomplete="off"></label>
        ${R.lado === 'COMPRAS' ? `<label class="campo rc-tc"><span>Tipo de compra</span><select name="tipoCompra" title="Todos, solo las compras locales o solo las importaciones">${window.ORIGEN_COMPRA.OPCIONES.map(([k, t]) => `<option value="${k}" ${f.tipoCompra === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
        ${R.tipo === 'TERCERO' || R.lado === 'COMPRAS' ? `<label class="campo cx-prov rc-ter"><span>${esc(L.tercero)}</span><select name="tercero"><option value="">Todos (${terceros().length})</option>${terceros().map((t) => `<option value="${esc(t.id)}" ${f.tercero === t.id ? 'selected' : ''}>${esc(`${t.cod ? `${t.cod} · ` : ''}${t.nom}`)}</option>`).join('')}</select></label>
          ${R.tipo === 'TERCERO' ? `<label class="campo"><span>Ordenar ${esc(L.terceros.toLowerCase())}</span><select name="ordenTer">${ORDEN_TER.map(([k, t]) => `<option value="${k}" ${f.ordenTer === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}` : ''}
        ${R.tipo !== 'GRAFICA' ? `<label class="campo"><span>Contenido</span><select name="contenido">${[['RESUMIDO', 'Resumido'], ['DETALLADO', 'Detallado']].map(([x, t]) => `<option value="${x}" ${f.contenido === x ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
        <span class="rc-checks">${llevaItems && f.contenido === 'DETALLADO' && !f.producto ? `<label class="pc-check" title="Incluye los productos y servicios de cada documento en la pantalla, el PDF y el Excel"><input type="checkbox" name="items" ${f.items ? 'checked' : ''}> Productos y servicios</label>` : ''}<label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label></span>
        <datalist id="rc-prods">${productos.map((x) => `<option value="${esc(etiqueta(x))}"></option>`).join('')}</datalist>`,
        `<button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button>
         <button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
    }
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargarLocalidad(); }
    async function cargarLocalidad() {
      const loc = ctx.sel.loc; f.producto = ''; f.tercero = ''; cargado = '';
      if (!loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', R.icono); return; }
      productos = await leerTodo(() => sb.from('productos').select('id, codigo, codigo_producto, nombre').eq('localidad_id', loc).order('nombre')).catch(() => []);
      pintarFiltros(); await consultar();
    }

    // Documentos del período (o con el producto: sus líneas) normalizados.
    async function consultar() {
      const clave = `${ctx.sel.loc}|${f.periodo === 'HISTORIA' ? 'HISTORIA' : f.desde}|${f.fecha}|${f.producto}`;
      if (clave !== cargado) {
        ctx.pDet.innerHTML = `<p class="vacio">Leyendo ${R.tipo === 'SALDOS' ? 'los saldos' : 'los documentos'}…</p>`;
        try { datos = await M.leer(); cargado = clave; f.inicioHist = f.periodo === 'HISTORIA' ? (datos.regs || []).reduce((m, x) => (x.fecha && (!m || x.fecha < m) ? x.fecha : m), '') : ''; if (f.periodo === 'HISTORIA' && conPeriodo) pintarFiltros(); if (R.tipo === 'TERCERO' || R.lado === 'COMPRAS') { if (f.tercero && !terceros().some((t) => t.id === f.tercero)) f.tercero = ''; pintarFiltros(); } }
        catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(e))}</p>`; return; }
      }
      if (M.conItems() && !datos.items) {
        const d = datos;
        ctx.pDet.innerHTML = '<p class="vacio">Leyendo los productos y servicios…</p>';
        try { d.items = await M.leerItems(d.regs); }
        catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(e))}</p>`; cfg = null; return; }
        if (d !== datos) return;
      }
      cfg = M.construir(datos); pintar();
    }

    const graficasDe = (c) => (c.graficas || []).filter(Boolean);
    function celda(v, c, det) {
      if (v === '' || v == null) return '<td></td>';
      if (typeof v === 'number') return `<td class="num"${window.DETALLE.attr(det)}>${c.tipo === 'monto' ? fmt.monto(v) : c.tipo === 'porcentaje' ? `${(v * 100).toFixed(1)} %` : c.tipo === 'entero' ? v.toLocaleString('es-GT') : cant(v)}</td>`;
      return `<td>${esc(String(v))}</td>`;
    }
    // Totales del detallado: el título ocupa las columnas vacías que le siguen, para que no ensanche la de la fecha.
    function totales(r, c) {
      let n = 1; while (n < c.columnas.length && r.valores[n] === '') n += 1;
      return `<td colspan="${n}">${esc(String(r.valores[0]))}</td>${c.columnas.slice(n).map((x, i) => celda(r.valores[n + i], x, r.dets?.[n + i])).join('')}`;
    }
    function pintar() {
      const c = cfg, n = c.columnas.length, tope = c.conItems ? MAX_VISTA_ITEMS : MAX_VISTA, vista = c.filas.slice(0, tope);
      const gs = f.graficas ? graficasDe(c) : [];
      ctx.pDet.innerHTML = `
        <div class="bm-form cx-form cl-clasico">
          <div class="cl-banda">${esc(c.titulo)} · ${esc(c.parametros.slice(0, 3).join(' · '))}</div>
          <div class="ec-kpis"${c.kpis.length > 6 ? ` data-n="${c.kpis.length}"` : ''}>${c.kpis.map(([t, v, cls, d]) => kpi(t, v, cls, d)).join('')}</div>
          <div class="pc-lineas cx-tabla iv-tabla pr-tabla${c.conItems ? ' rc-items' : ''}${R.lado === 'COMPRAS' ? ' rc-comp' : ''}"><table>
            <thead><tr>${c.columnas.map((x) => `<th class="${x.tipo === 'texto' ? '' : 'num'}">${esc(x.titulo)}</th>`).join('')}</tr></thead>
            <tbody>${c.n ? vista.map((r) => (r.tipo === 'grupo' ? `<tr class="pr-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>`
              : `<tr class="${r.tipo === 'subtotal' ? 'pr-s' : r.tipo === 'total' ? 'pr-t' : r.tipo === 'item' ? 'pr-i' : r.negrita ? 'pr-f' : ''}${r.resaltar ? ' pr-alerta' : ''}"${window.DETALLE.attr(r.det)}>${c.conItems && ['subtotal', 'total'].includes(r.tipo) ? totales(r, c) : c.columnas.map((x, i) => celda(r.valores[i], x, r.dets?.[i])).join('')}</tr>`)).join('')
              : `<tr><td colspan="${n}" class="tk-vacio">No hay ${R.tipo === 'SALDOS' ? 'saldos' : 'documentos'} con esos parámetros.</td></tr>`}
              ${c.filas.length > tope ? `<tr><td colspan="${n}" class="tk-vacio">Vista previa de ${tope} de ${c.filas.length} renglones: el PDF y el Excel llevan el reporte completo.</td></tr>` : ''}</tbody>
          </table>${gs.length && c.n ? `<section class="pr-graficas"><h3><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</h3>${gs.join('')}</section>` : ''}</div>
        </div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function exportar(formato) {
      if (!cfg || !cfg.n) return window.FIN.aviso('No hay información con esos parámetros');
      const gs = f.graficas ? graficasDe(cfg) : [];
      if (formato === 'PDF') return window.CUENTAS_XLSX.pdf({ ...cfg, graficas: gs.join('') });
      Promise.all(gs.map((g) => G().png(g))).then((imagenes) => window.REPORTE_XLSX.generar({ ...cfg, imagenes })).catch((e) => window.FIN.aviso(e.message || 'No se pudo generar el Excel'));
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargarLocalidad();
      const n = e.target.name;
      if (n === 'periodo') { f.periodo = e.target.value; pintarFiltros(); return consultar(); }
      if (n === 'desde' || n === 'fecha') { f[n] = e.target.value || (n === 'fecha' ? hoy : f.desde); if (f.desde > f.fecha) f.desde = `${f.fecha.slice(0, 4)}-01-01`; pintarFiltros(); return consultar(); }
      if (n === 'contenido') { f.contenido = e.target.value; pintarFiltros(); return consultar(); }
      if (n === 'items') { f.items = e.target.checked; return consultar(); }
      if (n === 'tipoCompra') { f.tipoCompra = e.target.value; if (!datos) return; if (f.tercero && !terceros().some((t) => t.id === f.tercero)) f.tercero = ''; if (R.tipo === 'TERCERO' || R.lado === 'COMPRAS') pintarFiltros(); return consultar(); }
      if (n === 'tercero' || n === 'ordenTer') { f[n] = e.target.value; if (n === 'ordenTer') pintarFiltros(); cfg = M.construir(datos); return pintar(); }
      if (n === 'graficas') { f.graficas = e.target.checked; return pintar(); }
      if (n === 'producto') {
        const t = e.target.value.trim().toUpperCase();
        const p = t ? productos.find((x) => etiqueta(x).toUpperCase() === t || (x.codigo_producto || '').toUpperCase() === t || String(x.codigo) === t) : null;
        if (t && !p) { window.FIN.aviso('Ese producto no está en el catálogo'); e.target.value = ''; }
        f.producto = p ? String(p.id) : ''; if (p) e.target.value = etiqueta(p);
        if (llevaItems) pintarFiltros(); // la opción de productos y servicios depende del producto elegido
        return consultar();
      }
    });
    cont.addEventListener('click', (e) => { const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'pdf') exportar('PDF'); if (a === 'excel') exportar('EXCEL'); });
    iniciar();
  }
  Object.keys(REPORTES).forEach((id) => { window.PANTALLAS[id] = (cont) => reporte(cont, id); });
  window.REPORTES_COMERCIALES = REPORTES;
  window.REPORTES_COMERCIALES_MOTOR = { motor, leerTodo };

  // ---------- Detalle de los valores comerciales (lo usan también CxC, CxP, antigüedades y estados de cuenta) ----------
  // lista: ventana con los renglones de xs. cols = [título, tipo, x => valor, ¿sumar?] (los montos se suman salvo false).
  const lista = ({ titulo, sub = '', nota = '', xs, cols, det = () => null }) => () => ({ titulo, sub, nota, columnas: cols.map(([t, tipo]) => window.DETALLE.col(t, tipo)),
    filas: xs.map((x) => ({ valores: cols.map((c) => c[2](x)), det: det(x) })),
    total: cols.map((c, i) => (c[3] || (c[1] === 'monto' && c[3] !== false) ? r2(xs.reduce((t, x) => t + (Number(c[2](x)) || 0), 0)) : i ? '' : `Total (${xs.length})`)) });
  // saldo: explica el saldo de un documento de venta o de compra con su valor, retenciones, notas y pagos.
  //   neto: en compras, solo la compra con sus bonificaciones, notas y descuentos (el valor neto), sin los pagos.
  //   al: hasta esa fecha (sin ella, el saldo de hoy); k: tipo de cambio a quetzales; saldo: el valor que muestra la pantalla.
  function saldo(lado, id, { al = '', k = 1, saldo: visto = null, neto = false } = {}) {
    return async () => {
      const sb = window.FIN.sb, doc = window.DETALLE.doc, venta = lado === 'VENTAS', uno = async (q) => { const { data, error } = await q.maybeSingle(); if (error) throw error; if (!data) throw new Error('El documento ya no existe o tu usuario no puede verlo.'); return data; };
      const movs = [], mov = (fecha, concepto, documento, valor, det) => { if (Math.abs(Number(valor) || 0) >= 0.005) movs.push({ fecha: diaLocal(fecha), concepto, documento: documento || '', valor: Number(valor) * k, det }); };
      const enFecha = (d) => !al || diaLocal(d) <= al;
      let d, num, nom, enlace;
      if (venta) {
        const [f, pg, nt] = await Promise.all([
          uno(sb.from('facturas_venta').select('id, numero, serie, numero_dte, fecha_emision, nombre, total, monto_retencion_iva, monto_retencion_isr').eq('id', id)),
          leerTodo(() => sb.from('factura_venta_pagos').select('id, fecha, forma, documento, valor, recibo_id, movimiento_id').eq('factura_id', id).order('fecha').order('id')),
          leerTodo(() => sb.from('notas_venta').select('id, numero, serie, numero_dte, tipo, fecha_emision, valor').eq('factura_id', id).neq('estado', 'ANULADA').order('id'))]);
        d = f; num = [f.serie, f.numero_dte].filter(Boolean).join('-') || String(f.numero); nom = f.nombre; enlace = { href: `#/facturacion/facturas-ventas/${id}`, texto: 'Abrir la factura' };
        mov(f.fecha_emision, 'Factura', num, f.total, doc.venta(id));
        mov(f.fecha_emision, 'Retención de IVA', num, -Number(f.monto_retencion_iva || 0)); mov(f.fecha_emision, 'Retención de ISR', num, -Number(f.monto_retencion_isr || 0));
        nt.filter((n) => enFecha(n.fecha_emision)).forEach((n) => mov(n.fecha_emision, n.tipo === 'DÉBITO' ? 'Nota de débito' : 'Nota de crédito', [n.serie, n.numero_dte].filter(Boolean).join('-') || String(n.numero ?? ''), n.tipo === 'DÉBITO' ? n.valor : -Number(n.valor), doc.notaVenta(n.id)));
        pg.filter((p) => enFecha(p.fecha)).forEach((p) => mov(p.fecha, p.recibo_id ? 'Recibo' : p.forma === 'RETENCIÓN' ? 'Retención' : 'Pago', [p.forma === 'RETENCIÓN' ? '' : p.forma, p.documento].filter(Boolean).join(' '), -Number(p.valor), p.recibo_id ? doc.recibo(p.recibo_id) : p.movimiento_id ? doc.banco(p.movimiento_id) : null));
      } else {
        const [c, ab, nt] = await Promise.all([
          uno(sb.from('compras_saldo').select('id, numero, serie, documento, fecha_documento, proveedor_nombre, valor_total, bonificaciones, notas_credito, descuentos_nd').eq('id', id)),
          neto ? [] : leerTodo(() => sb.from('compra_abonos').select('fecha, valor, origen, documento, movimiento_id').eq('compra_id', id).order('fecha').order('documento')),
          leerTodo(() => sb.from('notas_compra').select('id, numero, serie, documento, tipo, fecha, valor').eq('compra_id', id).eq('estado', 'OPERADA').order('id'))]);
        d = c; num = [c.serie, c.documento].filter(Boolean).join('-') || String(c.numero); nom = c.proveedor_nombre;
        mov(c.fecha_documento, 'Compra', num, c.valor_total, doc.compra(id));
        mov(c.fecha_documento, 'Bonificaciones', num, -Number(c.bonificaciones || 0)); mov(c.fecha_documento, 'Notas de crédito en la compra', num, -Number(c.notas_credito || 0)); mov(c.fecha_documento, 'Descuentos', num, -Number(c.descuentos_nd || 0));
        nt.forEach((n) => mov(n.fecha, n.tipo === 'NOTA DE CRÉDITO' ? 'Nota de crédito' : 'Nota de débito', [n.serie, n.documento].filter(Boolean).join('-') || String(n.numero ?? ''), n.tipo === 'NOTA DE CRÉDITO' ? -Number(n.valor) : n.valor));
        ab.filter((a) => enFecha(a.fecha)).forEach((a) => mov(a.fecha, a.origen === 'RETENCIÓN' ? 'Retención' : 'Pago', [a.origen === 'RETENCIÓN' ? '' : a.origen, a.documento].filter(Boolean).join(' '), -Number(a.valor), a.movimiento_id ? doc.banco(a.movimiento_id) : null));
      }
      const [primero, ...resto] = movs; resto.sort((a, b) => a.fecha.localeCompare(b.fecha));
      const filas = [primero, ...resto].filter(Boolean), suma = r2(filas.reduce((t, x) => t + x.valor, 0)), fin = visto == null ? suma : r2(visto);
      // Lo que el sistema tiene como saldo y ningún documento registrado explica (documentos de sistemas anteriores): se dice, no se oculta.
      const dif = r2(fin - suma); if (Math.abs(dif) > 0.02) filas.push({ fecha: '', concepto: suma < 0 && !fin ? 'Pagado de más' : 'Diferencia sin documento registrado', documento: '', valor: dif });
      return { titulo: `${neto ? 'Valor neto' : 'Saldo'} ${venta ? 'de la factura' : 'de la compra'} ${num}`, sub: `${nom || ''}${al ? ` · Saldo al ${fmt.fechaDia(al)}` : ''}`, enlace, nota: k !== 1 ? 'Valores en quetzales con el tipo de cambio del documento.' : '',
        columnas: [['Fecha'], ['Concepto'], ['Documento'], ['Valor', 'monto']].map(([t, x]) => window.DETALLE.col(t, x)), total: [neto ? 'Valor neto' : 'Saldo', '', '', fin],
        filas: filas.map((x) => ({ valores: [x.fecha ? fmt.fechaDia(x.fecha) : '', x.concepto, x.documento, x.valor], det: x.det })) };
    };
  }
  window.DET_COMERCIAL = { lista, saldo };
})();
