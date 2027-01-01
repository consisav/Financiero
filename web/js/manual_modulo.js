// Ayuda · Manual del módulo: el manual de cada módulo como presentación (diapositivas). Si hay uno
// generado con IA (tabla manuales_modulo, Edge Function «manual-modulo» con Claude) se muestra ese;
// si no, se arma uno automático con la estructura del menú y ejemplos de la información que existe.
// Un administrador puede generarlo (o regenerarlo) con IA desde el mismo visor.
(function () {
  const { esc } = window.UI;
  const { MANUAL_IDIOMA: MI } = window;
  let dicManual = null; // diccionario (inglés o alemán) del módulo abierto (null en español)
  const tx = (s) => MI.texto(s, dicManual);
  // Tablas de ejemplo por módulo (pocas filas, de la localidad del usuario cuando la tabla la tiene).
  const TABLAS = {
    administracion: ['organizaciones', 'localidades', 'roles_funcionales', 'modulos_sistema'],
    contabilidad: ['cuentas', 'partidas', 'centros_costo', 'tipos_partida', 'transacciones_contables'],
    'caja-bancos': ['cuentas_bancarias', 'movimientos_bancarios', 'cajas_chicas', 'compras_saldo'],
    facturacion: ['clientes', 'productos', 'vendedores', 'tipos_precio'],
    compras: ['proveedores', 'compras_saldo', 'ordenes_compra', 'ingresos_compra', 'notas_compra', 'bodegas', 'regularizaciones_anticipo'],
    'presupuesto-flujo': ['rubros_presupuesto', 'presupuestos'],
    inventarios: ['productos', 'bodegas', 'existencias', 'tomas_fisicas', 'cierres_inventario'],
    'activos-fijos': ['af_tipos', 'af_activos', 'af_ubicaciones', 'af_responsables', 'af_depreciaciones'],
    distribucion: ['dr_zonas', 'dr_vehiculos', 'dr_puntos', 'dr_rutas', 'dr_geocercas', 'dr_motivos', 'dr_pedidos', 'dr_disponibilidad', 'dr_bitacora', 'dr_optimizaciones'],
    cultivo: ['cul_etapas', 'cul_variedades', 'cul_plagas', 'cul_requisitos', 'cul_controles_base', 'cul_plan_nutricion'],
    almacenes: ['alm_ubicaciones', 'alm_articulos', 'alm_tarifas', 'alm_reglas', 'alm_documentos', 'alm_tareas'],
    avicola: ['avi_razas', 'avi_fases', 'avi_tamanos', 'avi_insumos', 'avi_procesos', 'avi_enfermedades'],
    concentrados: ['con_especies', 'con_etapas', 'con_lineas', 'con_equipos', 'con_silos', 'con_materias', 'con_reglas'],
    lotificaciones: ['lot_constructoras', 'lot_tipos_casa', 'lot_tipos_servicio', 'lot_conceptos_desembolso'],
    creditos: ['cre_tipos', 'cre_amortizaciones', 'cre_dimensionales', 'cre_carteras'],
    nominas: ['nom_departamentos', 'nom_puestos', 'nom_tipos_empleado', 'nom_tipos_planilla', 'nom_conceptos', 'nom_jornadas', 'nom_turnos', 'nom_cuotas_igss', 'nom_isr_tablas', 'nom_salarios_minimos', 'nom_asuetos']
  };
  // Columnas que no se muestran ni se envían (identificadores, auditoría y datos de contacto).
  const OCULTA = /(^id$|_id$|^creado_|^modificado_|correo|telefono|ruta|firma|imagen|logo|eslogan|clave|token)/i;
  // Generación con IA desde el visor (Edge Function con clave de Anthropic): apagada; los manuales
  // escritos viven en web/manuales/<módulo>.json y se completan con ejemplos de la información actual.
  const CON_IA = false;
  const TIPO_ICONO = { empresa: 'ti-building', elementos: 'ti-layout-list', parametros: 'ti-adjustments', registro: 'ti-forms', resultado: 'ti-notebook', reporte: 'ti-report-analytics', portada: 'ti-book', indice: 'ti-list', concepto: 'ti-route', pantalla: 'ti-app-window', pasos: 'ti-list-numbers', ejemplo: 'ti-table', consejos: 'ti-bulb', cierre: 'ti-flag', grupo: 'ti-folders', opcion: 'ti-app-window', desarrollo: 'ti-hourglass', faq: 'ti-help-circle', grafica: 'ti-chart-bar' };

  async function ejemplos(sb, loc) {
    const m = window.MANUAL._modulo;
    const salida = {};
    for (const t of TABLAS[m.id] || []) {
      const { data, error } = await sb.from(t).select('*').limit(40);
      if (error || !data?.length) continue;
      const filas = data.filter((r) => !('localidad_id' in r) || !loc || r.localidad_id === loc).slice(0, 4);
      if (!filas.length) continue;
      const cols = Object.keys(filas[0]).filter((k) => !OCULTA.test(k) && filas.some((r) => r[k] !== null && r[k] !== '' && typeof r[k] !== 'object')).slice(0, 7);
      salida[t] = { total: data.length >= 40 ? '40+' : data.length, columnas: cols.map(nombreTabla), filas: filas.map((r) => cols.map((k) => (r[k] === true ? 'Sí' : r[k] === false ? 'No' : String(r[k] ?? '').slice(0, 60)))) };
    }
    return salida;
  }
  const nombreTabla = (t) => t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

  // Manual sin IA: portada, índice, una diapositiva por subgrupo, pasos de operación, ejemplos y consejos.
  function automatico(m, estructura, datos) {
    const d = [];
    const vacio = { titulo: '', columnas: [], filas: [] };
    const dia = (o) => d.push({ subtitulo: '', puntos: [], pasos: [], ejemplo: vacio, nota: '', ...o });
    dia({ tipo: 'portada', titulo: `Manual del módulo ${m.nombre}`, subtitulo: m.descripcion || '', nota: 'Manual automático generado con la estructura del menú y la información registrada.' });
    dia({ tipo: 'indice', titulo: 'Contenido', puntos: estructura.map((g) => `${g.grupo}: ${g.subgrupos.map((s) => s.subgrupo).join(', ') || g.opciones.join(', ')}`) });
    // Una diapositiva por subgrupo (también los anidados, p. ej. Compras · Órdenes de compra).
    const porRuta = [];
    estructura.forEach((g) => g.subgrupos.forEach((s) => s.pantallas.forEach((p) => { let x = porRuta.find((r) => r.g === g && r.ruta === p.ruta); if (!x) porRuta.push(x = { g, ruta: p.ruta, pantallas: [] }); x.pantallas.push(p); })));
    porRuta.forEach(({ g, ruta, pantallas }) => {
      dia({ tipo: 'pantalla', titulo: ruta.split(' · ').pop(), subtitulo: `${m.corto} › ${g.grupo} › ${ruta.replace(/ · /g, ' › ')}`, puntos: pantallas.slice(0, 6).map((p) => `${p.nombre}: ${p.descripcion || ''}`) });
      if (g.id === 'registros' || g.id === 'procesos') {
        const p = pantallas.find((x) => /ingreso|registro|generaci|solicitud|movimiento|partida|factura|nota|orden/i.test(x.nombre)) || pantallas[0];
        if (p) dia({ tipo: 'pasos', titulo: `Cómo operar ${p.nombre}`, subtitulo: `${m.corto} › ${g.grupo} › ${ruta.replace(/ · /g, ' › ')}`, pasos: [
          `Abre el módulo ${m.corto} y en el menú «${g.grupo}» elige «${ruta.replace(/ · /g, '» › «')}» › «${p.nombre}».`,
          'Elige la empresa (localidad) y los filtros de fecha o estado en la barra superior.',
          'Presiona «Nueva» (o «Modificar» en un registro existente) y llena los campos obligatorios (*).',
          'Agrega el detalle en la pestaña correspondiente y revisa los totales.',
          'Presiona «Guardar»; luego procesa, aplica o imprime según el documento.',
          'Revisa el resultado en la pestaña «Listado» y en los reportes del módulo.'] });
      }
    });
    Object.entries(datos).forEach(([t, x]) => dia({ tipo: 'ejemplo', titulo: `Ejemplo: ${nombreTabla(t)}`, subtitulo: `${x.total} registro(s) en el sistema`, ejemplo: { titulo: nombreTabla(t), columnas: x.columnas, filas: x.filas } }));
    dia({ tipo: 'consejos', titulo: 'Buenas prácticas', puntos: ['Los campos con * son obligatorios; el sistema avisa en rojo lo que falta.', 'Los documentos procesados ya no se modifican: revierte o anula primero.', 'Cada empresa (localidad) tiene sus propios catálogos y correlativos.', 'Imprime o exporta a Excel desde el botón Imprimir de cada pantalla.', 'Los permisos de cada opción se definen en Administración › Roles módulos.'] });
    dia({ tipo: 'cierre', titulo: '¡Listo para operar!', subtitulo: 'Consulta este manual desde Ayuda › Manual del módulo.' });
    return { titulo: `Manual del módulo ${m.nombre}`, resumen: m.descripcion || '', diapositivas: d };
  }

  // El manual escrito más las diapositivas de ejemplo con la información actual (antes de los consejos).
  function conEjemplos(manual, datos) {
    const vacio = { titulo: '', columnas: [], filas: [] };
    const ej = Object.entries(datos).filter(([t]) => !(manual.sinEjemplos || []).includes(t)).map(([t, x]) => ({ tipo: 'ejemplo', titulo: `Información actual: ${manual.nombresTablas?.[t] || nombreTabla(t)}`, subtitulo: `${x.total} registro(s) en el sistema · datos reales de la empresa`, puntos: [], pasos: [], ejemplo: { titulo: '', columnas: x.columnas, filas: x.filas }, nota: '' }));
    const ds = manual.diapositivas.map((d) => ({ subtitulo: '', puntos: [], pasos: [], ejemplo: vacio, nota: '', ...d }));
    let k = ds.findIndex((d) => d.tipo === 'consejos');
    if (k < 0) k = ds.length - (ds[ds.length - 1]?.tipo === 'cierre' ? 1 : 0);
    ds.splice(k, 0, ...ej);
    return { ...manual, diapositivas: ds };
  }

  // ---------- Manual completo ----------
  const MESES_TXT = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  async function valores(sb) {
    const yo = window.FIN.perfil() || {};
    const loc = window.BANCOS?.seleccion?.loc || yo.localidad_id;
    const v = { usuario: yo.usuario || '', hoy: new Date().toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' }), anio: String(new Date().getFullYear()), mes: MESES_TXT[new Date().getMonth()] };
    const uno = async (t, campos, f = (q) => q, orden = 'id', asc = true) => { try { const { data } = await f(sb.from(t).select(campos)).order(orden, { ascending: asc }).limit(1); return data?.[0] || null; } catch { return null; } };
    const enLoc = (q) => (loc ? q.eq('localidad_id', loc) : q);
    const l = loc ? await uno('localidades', 'id, codigo, nombre_comercial, organizacion_id', (q) => q.eq('id', loc)) : null;
    v.empresa = l ? `${l.codigo} · ${l.nombre_comercial}` : 'la empresa';
    const o = l ? await uno('organizaciones', 'nombre', (q) => q.eq('id', l.organizacion_id)) : null;
    v.organizacion = o?.nombre || 'la organización';
    const [p, bo, cl, pr, cb, ve, tp, pa, fa, co, re, ca, tr, cc] = await Promise.all([
      uno('productos', 'codigo, codigo_producto, nombre', (q) => enLoc(q).eq('estado', 'ACTIVO')),
      uno('bodegas', 'codigo, nombre', enLoc, 'codigo'),
      uno('clientes', 'codigo, nombre, documento', enLoc, 'codigo'),
      uno('proveedores', 'codigo, nombre_comercial, nit', enLoc, 'codigo'),
      uno('cuentas_bancarias', 'numero, nombre', enLoc),
      uno('vendedores', 'codigo, nombre', enLoc, 'codigo'),
      uno('tipos_precio', 'codigo, nombre', enLoc, 'codigo'),
      uno('partidas', 'numero, anio, mes, fecha, descripcion, total_debe', (q) => enLoc(q).eq('estado', 'VIGENTE'), 'fecha', false),
      uno('facturas_venta', 'serie, numero_dte, no_interno, numero, nombre, total, fecha_emision', (q) => enLoc(q).neq('estado', 'ANULADA'), 'fecha_emision', false),
      uno('compras', 'serie, documento, numero, proveedor_nombre, valor_total, fecha_documento', (q) => enLoc(q).eq('estado', 'ACTIVA'), 'fecha_documento', false),
      uno('recibos_venta', 'serie, recibo_fisico, nombre, valor, fecha', enLoc, 'fecha', false),
      uno('cajas_chicas', 'codigo, nombre, monto_fondo', enLoc, 'codigo'),
      uno('transacciones_contables', 'numero, descripcion', enLoc, 'numero'),
      uno('cuentas', 'codigo, nombre', (q) => q.eq('integra', false), 'codigo')
    ]);
    const q = (n) => `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    v.producto = p ? `${p.nombre} (${p.codigo_producto || p.codigo})` : 'un producto del catálogo';
    v.codigoProducto = p ? (p.codigo_producto || String(p.codigo)) : 'el código del producto';
    v.bodega = bo ? `${bo.codigo} · ${bo.nombre}` : 'la bodega principal';
    v.cliente = cl ? `${cl.nombre}${cl.documento ? ` (NIT ${cl.documento})` : ''}` : 'un cliente del catálogo';
    v.proveedor = pr ? `${pr.nombre_comercial}${pr.nit ? ` (NIT ${pr.nit})` : ''}` : 'un proveedor del catálogo';
    v.cuentaBancaria = cb ? `${cb.numero}${cb.nombre ? ` · ${cb.nombre}` : ''}` : 'la cuenta bancaria';
    v.vendedor = ve ? ve.nombre : 'el vendedor';
    v.tipoPrecio = tp ? tp.nombre : 'el tipo de precio';
    v.partida = pa ? `partida ${pa.numero} de ${MESES_TXT[(pa.mes || 1) - 1]} ${pa.anio} («${(pa.descripcion || '').slice(0, 50)}», ${q(pa.total_debe)})` : 'una partida del mes';
    v.factura = fa ? `factura ${[fa.serie, fa.numero_dte].filter(Boolean).join('-') || fa.no_interno || fa.numero} de ${fa.nombre || ''} por ${q(fa.total)}` : 'una factura del mes';
    v.compra = co ? `compra ${[co.serie, co.documento].filter(Boolean).join('-') || co.numero} de ${co.proveedor_nombre || ''} por ${q(co.valor_total)}` : 'una compra del mes';
    v.recibo = re ? `recibo ${[re.serie, re.recibo_fisico].filter(Boolean).join('-')} de ${re.nombre || ''} por ${q(re.valor)}` : 'un recibo de cobro';
    v.caja = ca ? `Caja ${ca.codigo} · ${ca.nombre} (fondo ${q(ca.monto_fondo)})` : 'la caja chica';
    v.transaccion = tr ? `${tr.numero} · ${tr.descripcion}` : 'la transacción contable';
    v.cuenta = cc ? `${cc.codigo} · ${cc.nombre}` : 'una cuenta de movimiento';
    // Nóminas y Activos Fijos: un empleado activo con su unidad y puesto, la última planilla y un activo con su tipo y ubicación.
    const [em, pl, ac, ta, ub] = await Promise.all([
      uno('nom_empleados', 'codigo, nombres, apellidos, salario_base, departamento_id, puesto_id', (q) => enLoc(q).eq('estado', 'ACTIVO'), 'codigo'),
      uno('nom_planillas', 'numero, tipo, anio, mes, quincena', (q) => enLoc(q).neq('estado', 'ANULADA'), 'id', false),
      uno('af_activos', 'codigo, descripcion', enLoc, 'codigo'),
      uno('af_tipos', 'codigo, nombre', enLoc, 'codigo'),
      uno('af_ubicaciones', 'codigo, nombre', enLoc, 'codigo')
    ]);
    const [un, pu] = await Promise.all([
      em?.departamento_id ? uno('nom_departamentos', 'nombre', (x) => x.eq('id', em.departamento_id)) : uno('nom_departamentos', 'nombre', enLoc, 'codigo'),
      em?.puesto_id ? uno('nom_puestos', 'nombre', (x) => x.eq('id', em.puesto_id)) : uno('nom_puestos', 'nombre', enLoc, 'codigo')
    ]);
    v.empleado = em ? `${em.codigo} · ${[em.nombres, em.apellidos].filter(Boolean).join(' ')}` : 'un empleado activo';
    v.salario = em?.salario_base != null ? q(em.salario_base) : 'el salario base';
    v.unidad = un?.nombre || 'ADMINISTRACIÓN';
    v.puesto = pu?.nombre || 'el puesto del empleado';
    v.planilla = pl ? `planilla ${pl.numero} ${pl.tipo} de ${MESES_TXT[(pl.mes || 1) - 1]} ${pl.anio}${pl.quincena ? ` (${pl.quincena}.ª quincena)` : ''}` : 'la planilla del mes';
    v.activo = ac ? `${ac.codigo} · ${ac.descripcion}` : 'un activo fijo';
    v.tipoActivo = ta?.nombre || 'el tipo de activo';
    v.ubicacion = ub ? `${ub.codigo} · ${ub.nombre}` : 'la ubicación';
    return v;
  }
  // En inglés, los valores de reserva («un cliente del catálogo») y los meses también se traducen.
  const valoresIdioma = (v) => (MI.en() ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'mes' ? new Date().toLocaleDateString(MI.elegir('es-GT', 'en-US', 'de-DE'), { month: 'long' }) : /^(el|la|un|una) [a-z]/.test(String(x)) ? tx(x) : x])) : v);
  const llenar = (t, v) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
  // Tabla de ejemplo de una guía ({ columnas, filas, totales }) con los datos de la empresa en sus celdas.
  const tablaEj = (x, v) => (x?.columnas?.length ? { titulo: '', columnas: x.columnas.map((t) => llenar(t, v)), filas: (x.filas || []).map((f) => f.map((t) => llenar(t, v))), totales: x.totales ? x.totales.map((t) => llenar(t, v)) : null } : { titulo: '', columnas: [], filas: [] });

  // Pasos generales cuando una opción aún no tiene guía escrita (según el grupo del menú).
  function pasosGenerales(g, p, ruta, m) {
    const abrir = `Abre ${m.corto} › «${g.grupo}» › «${ruta.replace(/ › /g, '» › «')}» › «${p.nombre}».`;
    if (g.id === 'corporativa') return [abrir, 'Elige el alcance: «Corporación» integra todas las empresas; «Empresas» deja marcar una o el conjunto que quieras, y «Sucursales» separa cada sucursal. Puedes escribir varios códigos separados por coma y guardar el conjunto con un nombre.', 'Elige las fechas y los demás parámetros del reporte.', 'Cambia entre «Resumido», «Detallado», «Por empresa» (o «Por sucursal») y «Gráficas». Presiona cualquier valor para ver de qué empresas, sucursales y partidas viene.', 'Presiona «PDF» para imprimir o «Excel» para descargar.'];
    if (g.id === 'reportes') return [abrir, 'Elige la organización y la localidad ({empresa}) y los parámetros (fechas, cuenta, producto o cliente según el reporte).', 'Revisa la vista previa con sus totales y gráficas.', 'Presiona «PDF» para imprimir o «Excel» para descargar el reporte con los mismos parámetros.'];
    if (g.id === 'catalogos') return [abrir, 'Elige la organización y la localidad ({empresa}); cada empresa tiene su propio catálogo.', 'Busca el registro en la lista o presiona «Nuevo» para crearlo.', 'Llena los campos obligatorios (*) y presiona «Guardar».', 'Para cambiarlo, selecciónalo, presiona «Modificar», corrige y guarda; para darlo de baja cambia su estado a inactivo.'];
    return [abrir, 'Elige la organización y la localidad ({empresa}) y los filtros de fecha o estado.', 'Presiona «Nuevo» (o selecciona un registro y «Modificar»), llena los campos obligatorios (*) y el detalle.', 'Presiona «Guardar» y luego procesa, aplica o imprime según corresponda.', 'Revisa el resultado en el listado y en los reportes del módulo.'];
  }

  // Manual completo: portada, índice, conceptos, cada grupo del menú con cada opción (pantalla en vivo y paso a
  // paso), las opciones en desarrollo, la información actual, consejos y cierre.
  // Cada diapositiva lleva su lugar en el menú del manual: sección (grupo del menú del módulo), subgrupo, opción y
  // página (pestaña). Así el visor muestra la misma barra de menús del sistema y las pestañas de cada opción.
  function completo(m, estructura, escrito, guias, datos, v) {
    const d = [], vistos = new Set();
    const vacio = { titulo: '', columnas: [], filas: [] };
    let ctx = {};
    const dia = (o, pag) => d.push({ subtitulo: '', puntos: [], pasos: [], ejemplo: vacio, nota: '', ...o, ...ctx, titulo: tx(o.titulo), subtitulo: tx(o.subtitulo || ''), puntos: (o.puntos || []).map(tx), nota: tx(o.nota || ''), sub: tx(ctx.sub), opNombre: tx(ctx.opNombre), pag: tx(pag || o.titulo) });
    const esc0 = escrito?.diapositivas || [];
    const preguntas = (escrito?.preguntas || []).map((x) => ({ ...x, p: llenar(x.p, v), r: llenar(x.r, v) }));
    const secciones = [{ id: 'intro', nombre: 'Introducción', icono: 'ti-book' }];
    // Introducción: portada, contenido, conceptos, información actual y buenas prácticas.
    ctx = { sec: 'intro', sub: 'Presentación del módulo', op: 'intro|inicio', opNombre: 'Inicio' };
    const port = esc0.find((x) => x.tipo === 'portada');
    dia({ tipo: 'portada', titulo: port?.titulo || `Módulo ${m.nombre}`, subtitulo: port?.subtitulo || m.descripcion || '', nota: `${MI.elegir('Manual opción por opción con ejemplos de', 'Option-by-option manual with examples from', 'Handbuch, Option für Option, mit Beispielen von')} ${v.empresa} · ${v.organizacion}` }, 'Portada');
    dia({ tipo: 'indice', titulo: 'Contenido', puntos: estructura.map((g) => `${g.grupo}: ${[...g.subgrupos.flatMap((s) => s.pantallas.map((p) => p.nombre)), ...g.opciones].filter((x, i, a) => a.indexOf(x) === i).join(', ')}`) }, 'Contenido');
    const conceptos = esc0.filter((x) => x.tipo === 'concepto');
    ctx = { sec: 'intro', sub: 'Conceptos', op: 'intro|conceptos', opNombre: 'Conceptos del módulo' };
    conceptos.forEach((x) => dia({ ...x, pasos: (x.pasos || []).map((t) => llenar(t, v)), puntos: (x.puntos || []).map((t) => llenar(t, v)) }));
    // Caso completo: páginas escritas con «tema» (una opción por tema, reunidas por «grupo»).
    const caso = esc0.filter((x) => x.tema);
    if (caso.length) secciones.push({ id: 'caso', nombre: 'Caso completo', icono: 'ti-route' });
    caso.forEach(({ tema, grupo, caso: _c, ...x }) => {
      ctx = { sec: 'caso', sub: grupo || tema, op: `caso|${tema}`, opNombre: tema };
      dia({ ...x, pasos: (x.pasos || []).map((t) => llenar(t, v)), puntos: (x.puntos || []).map((t) => llenar(t, v)), ejemplo: x.ejemplo || vacio }, String(x.titulo).split(' · ').length > 2 ? String(x.titulo).split(' · ').slice(2).join(' · ') : /^(Fase|Phase) \d/.test(x.titulo) ? 'Paso a paso' : x.titulo);
    });
    estructura.forEach((g) => {
      secciones.push({ id: g.id, nombre: g.grupo, icono: g.icono || TIPO_ICONO.grupo });
      ctx = { sec: g.id, sub: 'General', op: `${g.id}|general`, opNombre: `Vista general de ${g.grupo}` };
      dia({ tipo: 'grupo', titulo: g.grupo, subtitulo: `${m.corto} › ${g.grupo}`, puntos: [...g.subgrupos.map((s) => `${s.subgrupo}: ${s.pantallas.map((p) => p.nombre).join(', ')}`), ...(g.opciones.length ? [`En desarrollo: ${g.opciones.join(', ')}`] : [])] }, 'Vista general');
      g.subgrupos.flatMap((s) => s.pantallas).forEach((p) => {
        if (vistos.has(p.id)) return; vistos.add(p.id);
        ctx = { sec: g.id, sub: p.ruta.replace(/ · /g, ' › '), op: p.id, opNombre: p.nombre };
        const desde = d.length;
        opcion(p);
        // Preguntas frecuentes de esta opción, como su última pestaña.
        const faq = preguntas.filter((x) => x.pantalla === p.id);
        if (faq.length) dia({ tipo: 'faq', titulo: `Preguntas frecuentes · ${p.nombre}`, subtitulo: `${m.corto} › ${g.grupo}${ctx.sub !== g.grupo ? ` › ${ctx.sub}` : ""}`, faq }, `Preguntas (${faq.length})`);
        if (window.PANTALLAS?.[p.id]) d.slice(desde).forEach((s) => { s.pantalla = p.id; });
      });
      function opcion(p) {
        const gu = guias[p.id] || {};
        const ruta = p.ruta.replace(/ · /g, ' › ');
        const sub = ruta === g.grupo ? `${m.corto} › ${g.grupo}` : `${m.corto} › ${g.grupo} › ${ruta}`;
        const pasos = (gu.pasos || pasosGenerales(g, p, ruta, m)).map((t) => llenar(t, v));
        // Guía detallada (paso a paso largo, ejemplo de registro, resultado o reporte de ejemplo): la opción con su
        // pantalla en vivo y, aparte, una diapositiva para cada parte.
        const detallada = pasos.length > 6 || gu.campos || gu.ejemplo || gu.resultado || gu.reporte || gu.elementos || gu.parametros;
        dia({ tipo: 'opcion', titulo: p.nombre, subtitulo: sub, vista: window.PANTALLAS?.[p.id] ? p.id : '',
          puntos: (gu.puntos || [p.descripcion]).filter(Boolean).map((t) => llenar(t, v)),
          pasos: detallada ? [] : pasos,
          nota: llenar(detallada ? gu.notaPantalla || '' : gu.nota || '', v) }, window.PANTALLAS?.[p.id] ? 'Pantalla en vivo' : 'La opción');
        if (window.PANTALLAS?.[p.id]) dia({ tipo: 'empresa', titulo: `Ejemplo de la empresa · ${p.nombre}`, subtitulo: sub, datosDe: p.id, elementosDe: gu.elementos || [], camposDe: gu.campos || [] }, 'Ejemplo de la empresa');
        if (!detallada) return;
        // Los pasos largos se reparten en varias páginas (la numeración sigue) para que cada una quepa en la pantalla.
        const tandas = pasos.reduce((a, x) => { const u = a[a.length - 1]; if (u.length && u.join('').length + x.length > 3300) a.push([x]); else u.push(x); return a; }, [[]]);
        let van = 0;
        tandas.forEach((ps, k) => { dia({ tipo: 'pasos', titulo: `Paso a paso${tandas.length > 1 ? ` (${k + 1}/${tandas.length})` : ''} · ${p.nombre}`, subtitulo: sub, pasos: ps, inicio: van + 1, nota: k === 0 ? llenar(gu.nota || '', v) : '' }, `Paso a paso${tandas.length > 1 ? ` ${k + 1}/${tandas.length}` : ''}`); van += ps.length; });
        // Práctica guiada con los registros de ejemplo.
        if (gu.practica?.pasos?.length) dia({ tipo: 'pasos', titulo: `Práctica con los ejemplos · ${p.nombre}`, subtitulo: sub, pasos: gu.practica.pasos.map((t) => llenar(t, v)), nota: llenar(gu.practica.nota || '', v) }, 'Práctica');
        // Elementos (filtros, campos, botones, columnas…) y parámetros: tablas repartidas en varias diapositivas si son largas.
        if (gu.elementos?.length) {
          const filas = gu.elementos.flatMap((gr) => [{ grupo: llenar(gr.grupo || '', v) }, ...(gr.filas || []).map((x) => x.map((t) => llenar(String(t ?? ''), v)))]);
          partir(filas, POR_DIA).forEach((tr, k, todas) => dia({ tipo: 'elementos', titulo: `Elementos${todas.length > 1 ? ` (${k + 1}/${todas.length})` : ''} · ${p.nombre}`, subtitulo: sub, elementos: tr, nota: k === 0 ? llenar(gu.notaElementos || '', v) : '' }, `Elementos${todas.length > 1 ? ` ${k + 1}/${todas.length}` : ''}`));
        }
        if (gu.parametros?.length) {
          const filas = gu.parametros.map((x) => x.map((t) => llenar(String(t ?? ''), v)));
          partir(filas, POR_DIA).forEach((tr, k, todas) => dia({ tipo: 'parametros', titulo: `Parámetros${todas.length > 1 ? ` (${k + 1}/${todas.length})` : ''} · ${p.nombre}`, subtitulo: sub, parametros: tr, nota: k === 0 ? llenar(gu.notaParametros || '', v) : '' }, `Parámetros${todas.length > 1 ? ` ${k + 1}/${todas.length}` : ''}`));
        }
        if (gu.campos || gu.ejemplo) {
          const pag = g.id === 'catalogos' ? 'Ejemplo del catálogo' : 'Ejemplo de registro', tit = gu.ejemplo?.titulo ? llenar(gu.ejemplo.titulo, v) : `Ejemplo de registro · ${p.nombre}`;
          const cs = (gu.campos || []).map((x) => x.map((t) => llenar(t, v))), nota = llenar(gu.ejemplo?.nota || '', v);
          // Campos y tabla en la misma página si caben; si no, primero los campos y luego la tabla.
          const aparte = cs.length + (gu.ejemplo?.filas?.length || 0) > 14 && gu.ejemplo?.columnas?.length;
          const hojas = [...(cs.length ? partir(cs, 18) : [[]]).map((c) => ({ campos: c })), ...(aparte && cs.length ? [{ campos: [] }] : [])];
          hojas[hojas.length - 1].ejemplo = tablaEj(gu.ejemplo, v); hojas[hojas.length - 1].nota = nota;
          hojas.forEach((h, k) => dia({ tipo: 'registro', titulo: tit, subtitulo: sub, ...h }, `${pag}${hojas.length > 1 ? ` ${k + 1}/${hojas.length}` : ''}`));
        }
        if (gu.resultado) dia({ tipo: 'resultado', titulo: llenar(gu.resultado.titulo || `Resultado del proceso · ${p.nombre}`, v), subtitulo: sub,
          puntos: (gu.resultado.puntos || []).map((t) => llenar(t, v)), ejemplo: tablaEj(gu.resultado, v), nota: llenar(gu.resultado.nota || '', v) }, 'Resultado');
        if (gu.reporte) dia({ tipo: 'reporte', titulo: llenar(gu.reporte.titulo || `Ejemplo del reporte · ${p.nombre}`, v), subtitulo: sub,
          puntos: (gu.reporte.puntos || []).map((t) => llenar(t, v)), ejemplo: tablaEj(gu.reporte, v), voz: llenar(gu.voz || '', v), nota: llenar(gu.reporte.nota || '', v) }, 'Ejemplo del reporte');
        if (gu.grafica) dia({ tipo: 'grafica', titulo: llenar(gu.grafica.titulo || `Gráfica · ${p.nombre}`, v), subtitulo: sub,
          puntos: (gu.grafica.puntos || []).map((t) => llenar(t, v)), grafica: { tipo: gu.grafica.tipo || 'barras', series: (gu.grafica.series || []).map(([e, n]) => [llenar(e, v), Number(n) || 0]), unidad: gu.grafica.unidad || '' }, nota: llenar(gu.grafica.nota || '', v) }, 'Gráfica');
      }
      if (g.opciones.length) {
        ctx = { sec: g.id, sub: 'En desarrollo', op: `${g.id}|desarrollo`, opNombre: 'Opciones en desarrollo' };
        dia({ tipo: 'desarrollo', titulo: `${g.grupo}: opciones en desarrollo`, subtitulo: `${m.corto} › ${g.grupo}`, puntos: g.opciones.map((o) => `${o}: ${llenar(guias[`${m.id}|${o}`] || 'opción planificada; todavía no tiene pantalla. Al tocarla, el sistema avisa «en construcción».', v)}`) }, 'En desarrollo');
      }
    });
    ctx = { sec: 'intro', sub: 'Información y prácticas', op: 'intro|datos', opNombre: 'Información actual' };
    Object.entries(datos).filter(([t]) => !(escrito?.sinEjemplos || []).includes(t)).forEach(([t, x]) => dia({ tipo: 'ejemplo', titulo: `Información actual: ${escrito?.nombresTablas?.[t] || nombreTabla(t)}`, subtitulo: `${x.total} registro(s) en el sistema · ${v.empresa}`, ejemplo: { titulo: '', columnas: x.columnas, filas: x.filas } }, escrito?.nombresTablas?.[t] || nombreTabla(t)));
    ctx = { sec: 'intro', sub: 'Información y prácticas', op: 'intro|practicas', opNombre: 'Buenas prácticas' };
    const cons = esc0.find((x) => x.tipo === 'consejos');
    dia(cons ? { ...cons, puntos: (cons.puntos || []).map((t) => llenar(t, v)) } : { tipo: 'consejos', titulo: 'Buenas prácticas', puntos: ['Los campos con * son obligatorios.', 'Los documentos procesados no se modifican: revierte o anula primero.', 'Cada empresa (localidad) tiene sus propios catálogos y correlativos.'] }, 'Buenas prácticas');
    const fin = esc0.find((x) => x.tipo === 'cierre');
    dia(fin || { tipo: 'cierre', titulo: '¡Listo para operar!', subtitulo: `Consulta este manual en ${m.corto} › Ayuda › Manual del módulo` }, 'Cierre');
    // Preguntas frecuentes: una opción por tema, de 8 en 8 preguntas por página.
    if (preguntas.length) {
      secciones.push({ id: 'faq', nombre: 'Preguntas frecuentes', icono: 'ti-help-circle' });
      const temas = [...new Set(preguntas.map((x) => x.tema || 'General'))];
      temas.forEach((t) => {
        ctx = { sec: 'faq', sub: 'Temas', op: `faq|${t}`, opNombre: t };
        const ps = preguntas.filter((x) => (x.tema || 'General') === t);
        for (let k = 0; k < ps.length; k += 8) dia({ tipo: 'faq', titulo: `Preguntas frecuentes · ${t}`, subtitulo: `${m.corto} › Ayuda › Preguntas frecuentes`, faq: ps.slice(k, k + 8) }, ps.length > 8 ? `Página ${k / 8 + 1}` : 'Preguntas');
      });
    }
    return { titulo: escrito?.titulo || `Manual del módulo ${m.nombre}`, resumen: escrito?.resumen || m.descripcion || '', diapositivas: d, secciones };
  }

  // Pantalla en vivo dentro de la diapositiva: la misma pantalla del sistema con la empresa activa, reducida y sin
  // poder tocarla (es la «imagen» de la opción con su información real).
  function montarVista(fondo) {
    const marco = fondo.querySelector('[data-vista]');
    if (!marco) return;
    const id = marco.dataset.vista, fn = window.PANTALLAS?.[id];
    if (!fn) return;
    const ANCHO = 1500;
    const lienzo = document.createElement('div');
    lienzo.className = 'mm-vista-lienzo';
    lienzo.style.width = `${ANCHO}px`;
    marco.appendChild(lienzo);
    try { fn(lienzo, estado.m); } catch (e) { marco.innerHTML = `<p class="mm-vista-error">No se pudo mostrar la pantalla: ${esc(e.message)}</p>`; return; }
    const escalar = () => { const k = marco.clientWidth / ANCHO; lienzo.style.transform = `scale(${k})`; marco.style.height = `${Math.min(lienzo.scrollHeight, 900) * k}px`; };
    escalar();
    const ro = new ResizeObserver(escalar); ro.observe(lienzo); ro.observe(marco);
    marco._ro = ro;
  }

  // Ejemplo aplicado: abre la misma pantalla fuera de la vista con la empresa activa y toma de ella los filtros, los
  // indicadores y los registros reales. Cada columna del primer registro se explica con el texto de la guía.
  const visible = (x) => (x ? (x.querySelector('input:not([type=checkbox]), select, textarea') ? [...x.querySelectorAll('input, select, textarea')].map((i) => (i.tagName === 'SELECT' ? i.selectedOptions[0]?.text : i.type === 'checkbox' ? '' : i.value)).filter(Boolean).join(' ') : x.innerText || x.textContent || '').replace(/\s*\n\s*/g, ' · ').replace(/\s+/g, ' ').trim() : '');
  function leerPantalla(lienzo) {
    const tablas = [...lienzo.querySelectorAll('table')].filter((t) => !t.closest('dialog, [hidden]')).map((t) => {
      const cab = [...(t.tHead?.rows[t.tHead.rows.length - 1]?.cells || [])], n = cab.length;
      const filas = [...t.tBodies].flatMap((b) => [...b.rows]).filter((r) => r.cells.length === n && ![...r.cells].some((c) => c.colSpan > 1) && !/\b(pr-g|pr-s|pr-t|total|subtotal|tk-vacio)\b/.test(r.className));
      const usar = cab.map((c, k) => k).filter((k) => visible(cab[k]));
      return { columnas: usar.map((k) => visible(cab[k])), filas: filas.slice(0, 5).map((r) => usar.map((k) => visible(r.cells[k]).slice(0, 80))).filter((f) => f.filter(Boolean).length > 1), total: filas.length };
    }).filter((t) => t.columnas.length > 1 && t.filas.length).sort((a, b) => b.columnas.length - a.columnas.length);
    const rotulo = (l) => visible(l.querySelector('span')) || visible({ querySelector: () => null, textContent: [...l.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' ') });
    const vistos = new Set();
    const filtros = [...lienzo.querySelectorAll('label')].filter((l) => !l.closest('table, dialog, [hidden]') && l.querySelector('select, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=password]):not([type=search]), textarea, output'))
      .map((l) => [rotulo(l).replace(/[ *]+$/, ''), visible({ querySelector: (q) => l.querySelector(q), querySelectorAll: (q) => l.querySelectorAll(q), textContent: l.querySelector('output')?.textContent || '' }).slice(0, 90)])
      .filter(([a, b]) => a && b && !vistos.has(a) && vistos.add(a)).slice(0, 12);
    const kpis = [...lienzo.querySelectorAll('.ec-kpi')].map((x) => [visible(x.querySelector('small')), visible(x.querySelector('b'))]).filter(([a, b]) => a && b).slice(0, 8);
    return { tabla: tablas[0] || null, filtros, kpis };
  }
  function montarEjemplo(fondo) {
    const marco = fondo.querySelector('[data-ejemplo]'); if (!marco) return;
    const s = estado.manual.diapositivas[estado.i], fn = window.PANTALLAS?.[s.datosDe]; if (!fn) return;
    const lienzo = document.createElement('div');
    lienzo.className = 'mm-oculto'; lienzo.setAttribute('inert', ''); marco.after(lienzo);
    try { fn(lienzo, estado.m); } catch (e) { marco.innerHTML = `<p class="mm-vista-error">${esc(tx('No se pudo leer la pantalla'))}: ${esc(e.message)}</p>`; lienzo.remove(); return; }
    const inicio = Date.now(); let antes = '', iguales = 0;
    const mirar = () => {
      if (!document.body.contains(marco)) return;
      const x = leerPantalla(lienzo), firma = JSON.stringify(x), quieta = firma === antes && !/Cargando|Loading/.test(lienzo.textContent);
      iguales = quieta ? iguales + 1 : 0;
      // Con tabla basta una lectura repetida; sin tabla se espera un poco más por si aún está leyendo.
      const listo = iguales >= (x.tabla ? 1 : 4) || Date.now() - inicio > 12000;
      antes = firma;
      if (!listo) return setTimeout(mirar, 700);
      marco.innerHTML = pintarEjemplo(x, s); lienzo.remove();
    };
    setTimeout(mirar, 900);
  }
  function pintarEjemplo(x, s) {
    const clave = (t) => plano(t).replace(/[^a-z0-9%]+/g, ' ').trim(), que = new Map();
    s.camposDe.forEach((f) => que.set(clave(f[0]), f[2])); s.elementosDe.forEach((g) => (g.filas || []).forEach((f) => { if (f[3]) que.set(clave(f[0]), f[3]); }));
    const significa = (t) => { const k = clave(t); if (que.get(k)) return que.get(k); for (const [c, v] of que) if (v && k.length > 3 && c.split(' ').join(' ').includes(k)) return v; return ''; };
    const v = estado.v, lista = (tit, icono, filas) => (filas.length ? `<section class="mm-ej-b"><h3 class="mm-ej-t"><i class="ti ${icono}" aria-hidden="true"></i> ${esc(tx(tit))}</h3><div class="mm-tabla mm-ej"><table><thead><tr><th>${esc(tx('Elemento'))}</th><th>${esc(tx('Valor en la empresa'))}</th><th>${esc(tx('Para qué sirve'))}</th></tr></thead><tbody>${filas.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td class="mm-valor">${esc(b)}</td><td>${esc(llenar(significa(a), v))}</td></tr>`).join('')}</tbody></table></div></section>` : '');
    const t = x.tabla, reg = t ? t.columnas.map((c, k) => [c, t.filas[0][k]]).filter(([, b]) => b) : [];
    if (!t && !x.filtros.length && !x.kpis.length) return `<p class="mm-vista-nota">${esc(tx('La empresa todavía no tiene registros en esta opción. Consulta el paso a paso para crear el primero.'))}</p>`;
    return `${x.filtros.length || x.kpis.length ? `<div class="mm-ej-b">${lista('Filtros y datos de la pantalla', 'ti-filter', x.filtros)}${lista('Indicadores', 'ti-gauge', x.kpis)}</div>` : ''}${lista('Un registro, dato por dato', 'ti-list-details', reg)}
      ${t && t.filas.length > 1 ? `<section class="mm-ej-b ancho"><h3 class="mm-ej-t"><i class="ti ti-table" aria-hidden="true"></i> ${esc(tx('Primeros registros'))}</h3><div class="mm-tabla"><table><thead><tr>${t.columnas.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.filas.map((f) => `<tr>${f.map((c) => `<td class="${/^-?(Q|US\$|\$)?\s?-?[\d,]+\.\d{2}$/.test(c) ? 'mm-num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>` : ''}
      ${t ? '' : `<p class="mm-vista-nota">${esc(tx('Sin registros en la lista con los filtros actuales.'))}</p>`}`;
  }

  // Reparte filas en grupos de n; un encabezado de grupo nunca queda solo al final, y la continuación repite su grupo.
  const POR_DIA = 13;
  function partir(filas, n) {
    const out = []; let act = [], grupo = null;
    filas.forEach((f) => {
      if (f.grupo !== undefined) grupo = f;
      if (act.length >= n || (f.grupo !== undefined && act.length >= n - 1)) { out.push(act); act = grupo && f.grupo === undefined ? [{ grupo: `${grupo.grupo} ${tx('(continuación)')}` }] : []; }
      act.push(f);
    });
    if (act.length) out.push(act);
    return out;
  }

  // ---------- Visor ----------
  let estado = null;
  // Lee en voz alta el ejemplo de un reporte (voz en español del navegador, como Reportes gerenciales).
  function leerVoz(texto) {
    if (!texto) return;
    if (!('speechSynthesis' in window)) return window.FIN.aviso('Este navegador no tiene lectura en voz');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = 'es-GT';
    const vz = speechSynthesis.getVoices().find((x) => /^es/i.test(x.lang));
    if (vz) u.voice = vz;
    speechSynthesis.speak(u);
  }
  function cerrar() { if ('speechSynthesis' in window) speechSynthesis.cancel(); document.querySelector('.mm-fondo')?.remove(); document.removeEventListener('keydown', teclas); estado = null; }
  function teclas(e) {
    if (!estado) return;
    if (e.target.closest?.('.mm-buscar')) return;
    if (e.key === 'Escape') { if (document.querySelector('.mm-panel:not([hidden])')) return cerrarPaneles(); return cerrar(); }
    if (e.target.matches?.('input, textarea, select')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') ir(estado.i + 1);
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') ir(estado.i - 1);
  }
  function ir(i, resaltar = null) { if (!estado) return; estado.i = Math.max(0, Math.min(estado.manual.diapositivas.length - 1, i)); estado.resaltar = resaltar; pintar(); }
  function diapositiva(s, n, total) {
    // Montos (Q 1,234.56 o 1,234.56) alineados a la derecha.
    const td = (v) => `<td class="${/^-?(Q|US\$|\$)?\s?-?[\d,]+\.\d{2}$/.test(String(v).trim()) ? 'mm-num' : ''}">${esc(v)}</td>`;
    // Una columna con decimales va toda a la derecha, también sus enteros y su encabezado.
    const colNum = (s.ejemplo?.columnas || []).map((_, k) => { const xs = (s.ejemplo.filas || []).map((r) => String(r[k] ?? '').trim()).filter(Boolean); return xs.some((x) => /mm-num/.test(td(x))) && xs.every((x) => /mm-num/.test(td(x)) || /^-?[\d,]+(\.\d+)?$/.test(x)); });
    const tdc = (c, k) => (colNum[k] ? `<td class="mm-num">${esc(String(c ?? ''))}</td>` : td(c));
    const ej = s.ejemplo && s.ejemplo.columnas?.length ? `<div class="mm-tabla"><table><thead><tr>${s.ejemplo.columnas.map((c, k) => `<th class="${colNum[k] || /mm-num/.test(td((s.ejemplo.filas || [])[0]?.[k] ?? '')) ? 'mm-num' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${(s.ejemplo.filas || []).map((f) => `<tr>${f.map(tdc).join('')}</tr>`).join('')}</tbody>${s.ejemplo.totales ? `<tfoot><tr>${s.ejemplo.totales.map(tdc).join('')}</tr></tfoot>` : ''}</table></div>` : '';
    const campos = s.campos?.length ? `<div class="mm-tabla mm-campos"><table><thead><tr>${['Campo', 'Ejemplo', 'Qué se escribe o para qué sirve'].map((c) => `<th>${esc(tx(c))}</th>`).join('')}</tr></thead><tbody>${s.campos.map(([c, e, x]) => `<tr><td><b>${esc(c)}</b></td><td class="mm-valor">${esc(e || '')}</td><td>${esc(x || '')}</td></tr>`).join('')}</tbody></table></div>` : '';
    const tablaElem = s.elementos?.length ? `<div class="mm-tabla mm-elementos"><table><thead><tr>${['Elemento', 'Tipo', 'Ejemplo', 'Para qué sirve'].map((c) => `<th>${esc(tx(c))}</th>`).join('')}</tr></thead><tbody>${s.elementos.map((f) => f.grupo !== undefined ? `<tr class="mm-grupo"><td colspan="4">${esc(f.grupo)}</td></tr>` : `<tr><td><b>${esc(f[0])}</b></td><td class="mm-tipo-el">${esc(f[1] || '')}</td><td class="mm-valor">${esc(f[2] || '')}</td><td>${esc(f[3] || '')}</td></tr>`).join('')}</tbody></table></div>` : '';
    const tablaPar = s.parametros?.length ? `<div class="mm-tabla mm-parametros"><table><thead><tr>${['Parámetro', 'Valores posibles', 'Por omisión', 'Efecto'].map((c) => `<th>${esc(tx(c))}</th>`).join('')}</tr></thead><tbody>${s.parametros.map(([a, b, c, d2]) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b || '')}</td><td class="mm-valor">${esc(c || '')}</td><td>${esc(d2 || '')}</td></tr>`).join('')}</tbody></table></div>` : '';
    // Preguntas frecuentes: desplegables (abiertas al imprimir; la primera abierta en el visor).
    const faq = s.faq?.length ? `<div class="mm-faq">${s.faq.map((x, k) => `<details ${estado.imprimiendo || k === 0 ? 'open' : ''}><summary>${esc(x.p)}</summary><p>${esc(x.r)}</p>${x.pantalla && x.pantalla !== s.pantalla && !estado.imprimiendo && estado.mapa?.op[x.pantalla] ? `<button type="button" class="mm-faq-ir" data-ir="${estado.mapa.op[x.pantalla].paginas[0]}"><i class="ti ti-arrow-right" aria-hidden="true"></i> ${MI.elegir('Ver la opción', 'See the option', 'Option')} «${esc(estado.mapa.op[x.pantalla].nombre)}» ${MI.elegir('en el manual', 'in the manual', 'im Handbuch ansehen')}</button>` : ''}</details>`).join('')}</div>` : '';
    // Gráfica de ejemplo del reporte: barras horizontales finas con su valor (un solo color, texto en tinta normal).
    const fmt = (n, u) => `${u === 'Q' ? 'Q ' : ''}${Number(n).toLocaleString('es-GT', { minimumFractionDigits: u === 'Q' ? 2 : 0, maximumFractionDigits: 2 })}${u && u !== 'Q' ? ` ${u}` : ''}`;
    const maxG = s.grafica?.series?.length ? Math.max(...s.grafica.series.map(([, n]) => Math.abs(n)), 1) : 1;
    const graf = s.grafica?.series?.length ? `<div class="mm-grafica" role="img" aria-label="${esc(s.titulo)}">${s.grafica.series.map(([e, n]) => `<div class="mm-barra-g" title="${esc(e)}: ${esc(fmt(n, s.grafica.unidad))}"><span class="mm-bg-et">${esc(e)}</span><span class="mm-bg-pista"><span class="mm-bg-valor" style="width:${Math.max(1, (Math.abs(n) / maxG) * 100).toFixed(1)}%"></span></span><span class="mm-bg-num">${esc(fmt(n, s.grafica.unidad))}</span></div>`).join('')}</div>` : '';
    const voz = s.voz ? `<div class="mm-voz"><span class="mm-voz-ico"><i class="ti ti-volume" aria-hidden="true"></i></span><div><small>${esc(tx('Ejemplo de la lectura en voz del reporte'))}</small><p>«${esc(s.voz)}»</p></div>${estado.imprimiendo ? '' : `<button type="button" class="boton primario-sm" data-mm="voz"><i class="ti ti-player-play" aria-hidden="true"></i> ${esc(tx('Escuchar'))}</button>`}</div>` : '';
    return `<article class="mm-dia mm-t-${esc(s.tipo)}">
        <header><span class="mm-tipo"><i class="ti ${TIPO_ICONO[s.tipo] || 'ti-point'}" aria-hidden="true"></i></span><div><h2>${esc(s.titulo)}</h2>${s.subtitulo ? `<p>${esc(s.subtitulo)}</p>` : ''}</div></header>
        <div class="mm-cuerpo">
          ${s.puntos?.length ? `<ul>${s.puntos.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
          ${s.pasos?.length ? `<ol class="mm-pasos ${s.pasos.length > 7 || s.pasos.join('').length > 2200 ? 'mm-pasos-2' : ''}" start="${s.inicio || 1}">${s.pasos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
          ${campos}
          ${tablaElem}
          ${tablaPar}
          ${ej}
          ${graf}
          ${faq}
          ${voz}
          ${s.datosDe ? `<div data-ejemplo><p class="mm-vista-nota"><i class="ti ti-loader-2 mm-gira" aria-hidden="true"></i> ${esc(tx('Tomando los datos de la empresa…'))}</p></div>` : ''}
          ${s.pantalla && !estado.imprimiendo ? irPantalla(s.pantalla, estado.m) : ''}
          ${s.vista ? `<figure class="mm-vista-fig"><figcaption><i class="ti ti-photo" aria-hidden="true"></i> ${MI.elegir(`Pantalla «${esc(s.titulo)}» con la información de ${esc(estado.v?.empresa || 'la empresa')}`, `«${esc(s.titulo)}» screen with the information of ${esc(estado.v?.empresa || 'the company')}`, `Bildschirm «${esc(s.titulo)}» mit den Daten von ${esc(estado.v?.empresa || 'dem Unternehmen')}`)}</figcaption>${estado.imprimiendo ? `<p class="mm-vista-nota">${esc(tx('La pantalla en vivo se ve en el visor del manual.'))}</p>` : `<div class="mm-vista" data-vista="${esc(s.vista)}" inert></div>`}</figure>` : ''}
        </div>
        <footer>${s.nota ? `<span class="mm-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> ${esc(s.nota)}</span>` : '<span></span>'}<span>${esc(tx(estado.m.corto))} · ${n} / ${total}</span></footer>
      </article>`;
  }
  // «Ir a la pantalla»: abre la opción del ejemplo; en operación si el rol puede modificar el módulo, si no en consulta.
  function irPantalla(id, m) {
    const opera = window.FIN.puedeEditarModulo?.(m.id);
    return `<div class="mm-ir"><span><i class="ti ${opera ? 'ti-pencil' : 'ti-eye'}" aria-hidden="true"></i> ${tx(opera ? 'Tu rol puede <b>operar</b> esta opción: registrar, modificar y procesar.' : 'Tu rol tiene esta opción en <b>modo consulta</b>: puedes ver la información y sacar reportes, sin modificar.')}</span>
      <button type="button" class="boton primario-sm" data-mm-pantalla="${esc(id)}"><i class="ti ti-external-link" aria-hidden="true"></i> ${esc(tx(opera ? 'Ir a la pantalla para operar' : 'Ir a la pantalla en consulta'))}</button></div>`;
  }
  // Mapa del manual: secciones (barra de menús) › subgrupos › opciones › páginas (pestañas).
  function mapear(manual) {
    const op = {}, secs = (manual.secciones || []).map((s) => ({ ...s, subs: [], paginas: 0 }));
    manual.diapositivas.forEach((s, k) => {
      const sec = secs.find((x) => x.id === s.sec);
      if (!sec) return;
      sec.paginas++;
      let o = op[s.op];
      if (!o) {
        o = op[s.op] = { clave: s.op, nombre: s.opNombre, sec: sec.id, sub: s.sub, paginas: [] };
        let sb = sec.subs.find((x) => x.nombre === s.sub);
        if (!sb) sec.subs.push(sb = { nombre: s.sub, ops: [] });
        sb.ops.push(s.op);
      }
      o.paginas.push(k);
    });
    return { secs, op };
  }
  // Texto sin tildes ni mayúsculas, del mismo largo que el original (para buscar y resaltar en el mismo lugar).
  const plano = (t) => Array.from(String(t || ''), (c) => (c.normalize('NFD').replace(/[\u0300-\u036f]/g, '') || c)[0].toLowerCase()).join('');
  function textoDe(s) {
    return [s.titulo, s.subtitulo, ...(s.puntos || []), ...(s.pasos || []), ...(s.campos || []).flat(), ...(s.elementos || []).flatMap((f) => (f.grupo !== undefined ? [f.grupo] : f)),
      ...(s.parametros || []).flat(), ...(s.ejemplo?.columnas || []), ...(s.ejemplo?.filas || []).flat(), ...(s.faq || []).flatMap((x) => [x.p, x.r]),
      ...(s.grafica?.series || []).map((x) => x[0]), s.voz, s.nota].filter(Boolean).join(' · ');
  }
  // Raíces de las palabras buscadas: «liquidar» también encuentra «liquidación» y «recibo», «recibos».
  const raices = (q) => plano(q).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 2).map((w) => (w.length > 5 ? w.slice(0, Math.max(5, w.length - 3)) : w));
  // Texto con las raíces encontradas dentro de <mark>.
  function marcar(raw, rs) {
    const n = plano(raw), marcas = new Array(raw.length).fill(false);
    rs.forEach((r) => { let p = n.indexOf(r); while (p >= 0) { for (let k = p; k < p + r.length; k++) marcas[k] = true; p = n.indexOf(r, p + r.length); } });
    let html = '', dentro = false;
    Array.from(raw).forEach((c, k) => { if (marcas[k] !== dentro) { html += marcas[k] ? '<mark>' : '</mark>'; dentro = marcas[k]; } html += esc(c); });
    return html + (dentro ? '</mark>' : '');
  }
  function buscar(q) {
    const rs = raices(q);
    if (!rs.length) return [];
    const { manual, indice, mapa } = estado;
    const out = [];
    indice.forEach((t, k) => {
      const n = plano(t);
      if (!rs.every((r) => n.includes(r))) return;
      const s = manual.diapositivas[k], tt = plano(`${s.titulo} ${s.opNombre}`);
      // Primero la opción cuyo nombre tiene las palabras (su página principal y el paso a paso), luego el resto.
      const enNombre = rs.every((r) => plano(s.opNombre).includes(r));
      const puntos = rs.reduce((a, r) => a + (tt.includes(r) ? 10 : 0) + Math.min(n.split(r).length - 1, 8), 0) + (enNombre ? 30 : 0)
        + ({ opcion: 8, pasos: 6, faq: 5, registro: 4, resultado: 4, reporte: 4, concepto: 6 }[s.tipo] || 0);
      // Extracto del contenido (sin repetir el título ni la ruta) alrededor de la primera palabra encontrada.
      const cab = [s.titulo, s.subtitulo].filter(Boolean).join(' · ');
      const cuerpo = t.startsWith(cab) && t.length > cab.length + 3 ? t.slice(cab.length + 3) : t, nc = plano(cuerpo);
      const pos = rs.map((r) => nc.indexOf(r)).filter((x) => x >= 0);
      const p = pos.length ? Math.min(...pos) : 0;
      const ini = Math.max(0, p - 50), trozo = cuerpo.slice(ini, ini + 170);
      const sec = mapa.secs.find((x) => x.id === s.sec);
      out.push({ k, op: s.op, puntos, ruta: [sec?.nombre, s.sub !== 'General' ? s.sub : '', s.opNombre, s.pag].filter(Boolean).join(' › '), titulo: marcar(s.titulo, rs), trozo: `${ini ? '…' : ''}${marcar(trozo, rs)}${ini + 170 < cuerpo.length ? '…' : ''}` });
    });
    // Hasta 3 resultados por opción para que se vean más opciones distintas.
    const cuenta = {};
    return out.sort((a, b) => b.puntos - a.puntos || a.k - b.k).filter((r) => (cuenta[r.op] = (cuenta[r.op] || 0) + 1) <= 3).slice(0, 40);
  }
  function pintarResultados() {
    const caja = document.querySelector('.mm-res');
    if (!caja) return;
    const q = estado.q.trim();
    if (!q) { caja.hidden = true; return; }
    const res = estado.resultados = buscar(q);
    estado.sel = Math.min(estado.sel || 0, Math.max(0, res.length - 1));
    caja.hidden = false;
    caja.innerHTML = `<div class="mm-res-cab">${window.IDIOMA?.aleman ? (res.length ? `${res.length === 40 ? 'Die ersten 40' : res.length} Ergebnis(se) für «${esc(q)}» · Enter öffnet das ausgewählte · ↑↓ zum Bewegen` : `Keine Ergebnisse für «${esc(q)}». Versuchen Sie es mit einem anderen Wort oder weniger Wörtern.`) : MI.en() ? (res.length ? `${res.length === 40 ? 'First 40' : res.length} result(s) for «${esc(q)}» · Enter opens the selected one · ↑↓ to move` : `No results for «${esc(q)}». Try another word or fewer words.`) : res.length ? `${res.length === 40 ? 'Primeros 40' : res.length} resultado(s) para «${esc(q)}» · Enter abre el elegido · ↑↓ para moverte` : `Sin resultados para «${esc(q)}». Prueba con otra palabra o menos palabras.`}</div>
      ${res.map((r, j) => `<button type="button" data-res="${r.k}" class="${j === estado.sel ? 'sel' : ''}"><span class="mm-res-ruta">${esc(r.ruta)}</span><b>${r.titulo}</b><small>${r.trozo}</small></button>`).join('')}`;
    caja.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }
  function abrirResultado(k) {
    const rs = raices(estado.q);
    document.querySelector('.mm-res')?.setAttribute('hidden', '');
    ir(k, rs);
  }
  // Resalta en la página las palabras buscadas, abre la pregunta que las tiene y la muestra.
  function resaltar(fondo, rs) {
    const dia = fondo.querySelector('.mm-dia');
    if (!dia || !rs?.length) return;
    const nodos = [], w = document.createTreeWalker(dia, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.mm-vista, button, script') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    while (w.nextNode()) nodos.push(w.currentNode);
    nodos.forEach((n) => {
      const t = n.nodeValue, p = plano(t);
      if (!rs.some((r) => p.includes(r))) return;
      const span = document.createElement('span');
      span.innerHTML = marcar(t, rs);
      n.replaceWith(...span.childNodes);
    });
    const primera = dia.querySelector('mark');
    if (!primera) return;
    dia.querySelectorAll('.mm-faq details').forEach((x) => { x.open = !!x.querySelector('mark'); });
    primera.scrollIntoView({ block: 'center' });
  }
  function cerrarPaneles() {
    document.querySelectorAll('.mm-panel').forEach((p) => { p.hidden = true; });
    document.querySelectorAll('.mm-menu-boton.abierto').forEach((b) => { b.classList.remove('abierto'); b.setAttribute('aria-expanded', 'false'); });
  }
  function pintar() {
    const { manual, i, origen, mapa, m } = estado;
    const ds = manual.diapositivas, s = ds[i];
    const fondo = document.querySelector('.mm-fondo');
    const o = mapa.op[s.op] || { nombre: s.titulo, paginas: [i] };
    const sec = mapa.secs.find((x) => x.id === s.sec);
    const enOp = o.paginas.indexOf(i);
    // Pestañas de la opción: las páginas seguidas de una misma parte (Elementos 1/9…9/9) van en una sola pestaña.
    const pestanas = [];
    o.paginas.forEach((k) => { const nombre = String(ds[k].pag || '').replace(/ \d+\/\d+$/, ''); const u = pestanas[pestanas.length - 1]; if (u && u.nombre === nombre) u.ks.push(k); else pestanas.push({ nombre, ks: [k] }); });
    const menu = mapa.secs.map((x) => `<div class="mm-menu-item">
        <button type="button" class="mm-menu-boton ${x.id === s.sec ? 'actual' : ''}" data-sec="${esc(x.id)}" aria-expanded="false"><i class="ti ${esc(x.icono)}" aria-hidden="true"></i>${esc(tx(x.nombre))}<i class="ti ti-chevron-down flecha" aria-hidden="true"></i></button>
        <div class="mm-panel" hidden>${x.subs.map((sb) => `${x.subs.length > 1 || sb.nombre !== 'General' ? `<h6>${esc(sb.nombre)}</h6>` : ''}${sb.ops.map((k) => { const op = mapa.op[k]; return `<button type="button" data-ir="${op.paginas[0]}" class="${k === s.op ? 'on' : ''}"><span>${esc(op.nombre)}</span><small>${op.paginas.length} ${MI.elegir('pág.', 'pg.', 'S.')}</small></button>`; }).join('')}`).join('')}</div>
      </div>`).join('');
    fondo.innerHTML = `<div class="mm-visor" role="dialog" aria-modal="true" aria-label="${esc(manual.titulo)}">
        <div class="mm-barra">
          <div class="mm-titulo"><i class="ti ti-presentation" aria-hidden="true"></i><div><b>${esc(manual.titulo)}</b><small>${origen === 'COMPLETO' ? `${esc(estado.v?.empresa || '')} · ${ds.length} ${tx('páginas')} · ${tx('pantallas en vivo')}` : tx('Manual automático')}</small></div></div>
          <div class="mm-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" value="${esc(estado.q || '')}" placeholder="${esc(tx('Buscar un tema en el manual: una opción, un campo, un proceso, una pregunta…'))}" aria-label="${esc(tx('Buscar en el manual'))}" autocomplete="off"><div class="mm-res" hidden></div></div>
          <div class="mm-acc">
            ${CON_IA && window.FIN.puedeEditarCatalogos() ? `<button type="button" class="boton secundario-sm" data-mm="ia"><i class="ti ti-sparkles" aria-hidden="true"></i> ${origen === 'IA' ? 'Regenerar con IA' : 'Generar con IA'}</button>` : ''}
            <button type="button" class="boton secundario-sm" data-mm="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir / PDF</button>
            <button type="button" class="icono-boton" data-mm="cerrar" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button>
          </div>
        </div>
        <nav class="mm-menu" aria-label="Menú del manual">${menu}</nav>
        <div class="mm-migas"><i class="ti ti-map-pin" aria-hidden="true"></i> ${esc(tx(m.corto))} › ${esc(tx(sec?.nombre || ''))}${s.sub && s.sub !== 'General' ? ` › ${esc(s.sub)}` : ''} › <b>${esc(o.nombre)}</b></div>
        ${pestanas.length > 1 ? `<div class="mm-pestanas" role="tablist">${pestanas.map((t) => { const on = t.ks.includes(i); return `<button type="button" role="tab" aria-selected="${on}" data-ir="${on ? i : t.ks[0]}" class="${on ? 'on' : ''}"><i class="ti ${TIPO_ICONO[ds[t.ks[0]].tipo] || 'ti-point'}" aria-hidden="true"></i>${esc(t.nombre)}${t.ks.length > 1 ? ` <small>${on ? `${t.ks.indexOf(i) + 1}/${t.ks.length}` : `(${t.ks.length})`}</small>` : ''}</button>`; }).join('')}</div>` : ''}
        <div class="mm-escena">${diapositiva(s, i + 1, ds.length)}
          <div class="mm-nav"><button type="button" class="boton secundario-sm" data-ir="${i - 1}" ${i ? '' : 'disabled'}><i class="ti ti-chevron-left" aria-hidden="true"></i> Anterior</button><span><b>${esc(o.nombre)}</b> · ${MI.elegir(`página ${enOp + 1} de ${o.paginas.length} &nbsp;|&nbsp; ${i + 1} de ${ds.length}`, `page ${enOp + 1} of ${o.paginas.length} &nbsp;|&nbsp; ${i + 1} of ${ds.length}`, `Seite ${enOp + 1} von ${o.paginas.length} &nbsp;|&nbsp; ${i + 1} von ${ds.length}`)}</span><button type="button" class="boton primario-sm" data-ir="${i + 1}" ${i < ds.length - 1 ? '' : 'disabled'}>Siguiente <i class="ti ti-chevron-right" aria-hidden="true"></i></button></div>
        </div>
        <p class="mm-estado" data-estado></p>
      </div>`;
    const inp = fondo.querySelector('.mm-buscar input');
    inp.addEventListener('input', () => { estado.q = inp.value; estado.sel = 0; pintarResultados(); });
    inp.addEventListener('focus', () => { if (estado.q?.trim()) pintarResultados(); });
    inp.addEventListener('keydown', (e) => {
      const n = estado.resultados?.length || 0;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!n) return; estado.sel = (estado.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; pintarResultados(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (n) abrirResultado(estado.resultados[estado.sel || 0].k); }
      else if (e.key === 'Escape') { e.preventDefault(); if (inp.value) { inp.value = estado.q = ''; pintarResultados(); } else inp.blur(); }
    });
    montarVista(fondo); montarEjemplo(fondo);
    if (estado.resaltar) resaltar(fondo, estado.resaltar);
  }
  function imprimirManual() {
    const { manual } = estado;
    // Se imprime en un marco oculto de la misma página (ver «marcoImpresion» en bancos.js): no bloquea el sitio.
    const { v, imprimirYa } = window.FIN_IMPRESION();
    const guardado = estado.i;
    estado.imprimiendo = true;
    const paginas = manual.diapositivas.filter((s) => !s.datosDe).map((s, k, xs) => diapositiva(s, k + 1, xs.length)).join('');
    estado.imprimiendo = false;
    estado.i = guardado;
    v.document.write(`<!doctype html><html lang="${MI.elegir('es', 'en', 'de')}"><head><meta charset="utf-8"><title>${esc(manual.titulo)}</title>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css">
      <style>@page{size:A4 landscape;margin:10mm}body{font:14px/1.45 Arial,sans-serif;color:#111;margin:0}
      .mm-dia{page-break-after:always;height:180mm;display:flex;flex-direction:column;border:1px solid #c9d6e6;border-radius:10px;padding:14mm 16mm;box-sizing:border-box;margin-bottom:8mm}
      .mm-dia header{display:flex;gap:12px;align-items:center;border-bottom:3px solid #8b1a1a;padding-bottom:8px}.mm-dia h2{margin:0;font-size:24px;color:#8b1a1a}.mm-dia header p{margin:2px 0 0;color:#555}
      .mm-tipo{font-size:28px;color:#1f5fa8}.mm-cuerpo{flex:1;padding-top:10px;font-size:15px}.mm-cuerpo li{margin:5px 0}.mm-pasos li{margin:7px 0}
      table{border-collapse:collapse;width:100%;font-size:12px;margin-top:8px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}th{background:#e1eefb}
      footer{display:flex;justify-content:space-between;color:#666;font-size:11px;border-top:1px solid #ddd;padding-top:6px}.mm-t-portada h2{font-size:34px}
      .mm-pasos-2{columns:2;column-gap:10mm}.mm-pasos-2 li{break-inside:avoid;font-size:13px;margin:3px 0}.mm-num{text-align:right}tfoot td{font-weight:700;background:#f3f6fa}
      .mm-voz{display:flex;gap:10px;align-items:center;margin-top:8px;padding:8px 12px;border:1px solid #c9d6e6;border-radius:8px;background:#f5f9ff}.mm-voz small{color:#555}.mm-voz p{margin:2px 0 0;font-style:italic}.mm-voz-ico{font-size:22px;color:#1f5fa8}
      .mm-faq details{margin:4px 0;padding:4px 8px;border:1px solid #ddd;border-radius:6px}.mm-faq summary{font-weight:700}.mm-faq p{margin:3px 0}mark{background:none}
      .mm-grafica{margin-top:8px}.mm-barra-g{display:grid;grid-template-columns:30% 1fr 110px;gap:8px;align-items:center;font-size:12px;margin:3px 0}.mm-bg-pista{height:10px;background:#eef2f6;border-radius:3px}.mm-bg-valor{display:block;height:100%;background:#1f5fa8;border-radius:0 3px 3px 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.mm-bg-num{text-align:right;font-weight:700}
      </style></head><body>${paginas}</body></html>`);
    v.document.close();
    if (MI.en()) v.document.querySelectorAll('th, small, figcaption, .mm-vista-nota').forEach((x) => x.childNodes.forEach((n) => { if (n.nodeType === 3 && n.nodeValue.trim()) n.nodeValue = tx(n.nodeValue.trim()); }));
    setTimeout(imprimirYa, 900);
  }
  async function generarIA() {
    const sb = window.FIN.sb;
    const msg = document.querySelector('[data-estado]');
    if (!confirm(`¿Generar el manual de ${estado.m.nombre} con IA (Claude)?\n\nSe envían la estructura del menú y unos pocos registros de ejemplo (sin correos ni teléfonos). Cada generación consume la API de Anthropic configurada en Supabase y tarda uno o dos minutos.`)) return;
    const botones = document.querySelectorAll('.mm-acc button');
    botones.forEach((b) => { b.disabled = true; });
    msg.innerHTML = '<i class="ti ti-loader-2 mm-gira" aria-hidden="true"></i> Generando el manual con IA… (1 a 2 minutos)';
    try {
      const datos = await ejemplos(sb, window.FIN.perfil()?.localidad_id);
      const { data, error } = await sb.functions.invoke('manual-modulo', { body: { modulo: { id: estado.m.id, nombre: estado.m.nombre, descripcion: estado.m.descripcion }, estructura: estado.estructura, ejemplos: datos } });
      if (error) {
        if (error.context?.status === 404) throw new Error('La función «manual-modulo» no está instalada en Supabase (Edge Functions).');
        let detalle = error.message;
        try { detalle = (await error.context?.json())?.error || detalle; } catch { /* sin cuerpo */ }
        throw new Error(/Failed to send|not found|404/i.test(detalle) ? 'La función «manual-modulo» no está instalada en Supabase (Edge Functions).' : detalle);
      }
      if (!data?.manual?.diapositivas?.length) throw new Error(data?.error || 'La IA no devolvió diapositivas.');
      const g = await sb.from('manuales_modulo').upsert({ modulo: estado.m.id, contenido: data.manual, modelo: data.modelo || 'claude', generado_por: (window.FIN.perfil()?.usuario || '').toUpperCase() }, { onConflict: 'modulo' });
      Object.assign(estado, { manual: data.manual, origen: 'IA', modelo: data.modelo, fecha: new Date().toLocaleString('es-GT'), i: 0 });
      pintar();
      window.FIN.aviso(g.error ? 'Manual generado (no se pudo guardar: falta el script 73)' : 'Manual generado con IA y guardado');
    } catch (err) {
      botones.forEach((b) => { b.disabled = false; });
      msg.innerHTML = `<i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(err.message || String(err))}`;
    }
  }

  async function abrir(m, estructura) {
    cerrar();
    window.MANUAL._modulo = m;
    const fondo = document.createElement('div');
    fondo.className = 'mm-fondo';
    fondo.innerHTML = '<div class="mm-visor mm-cargando"><i class="ti ti-loader-2 mm-gira" aria-hidden="true"></i> Preparando el manual…</div>';
    document.body.appendChild(fondo);
    document.addEventListener('keydown', teclas);
    fondo.addEventListener('click', (e) => {
      if (e.target === fondo) return cerrar();
      const res = e.target.closest('[data-res]');
      if (res) return abrirResultado(Number(res.dataset.res));
      if (!e.target.closest('.mm-buscar')) document.querySelector('.mm-res')?.setAttribute('hidden', '');
      const secB = e.target.closest('[data-sec]');
      if (secB) { const p = secB.nextElementSibling, abrirP = p.hidden; cerrarPaneles(); if (abrirP) { p.hidden = false; secB.classList.add('abierto'); secB.setAttribute('aria-expanded', 'true'); } return; }
      if (!e.target.closest('.mm-panel')) cerrarPaneles();
      const irP = e.target.closest('[data-mm-pantalla]');
      if (irP) { const mod = estado?.m; cerrar(); location.hash = `#/${mod.id}/${irP.dataset.mmPantalla}`; return; }
      const irA = e.target.closest('[data-ir]');
      if (irA) return ir(Number(irA.dataset.ir));
      const a = e.target.closest('[data-mm]')?.dataset.mm;
      if (a === 'cerrar') return cerrar();
      if (a === 'imprimir') return imprimirManual();
      if (a === 'ia') return generarIA();
      if (a === 'voz') return leerVoz(estado?.manual.diapositivas[estado.i]?.voz);
    });
    const sb = window.FIN.sb;
    const ver = encodeURIComponent(document.querySelector('script[src*="manual_modulo.js"]')?.src.split('v=')[1] || '');
    const leer = (ruta) => fetch(`${ruta}?v=${ver}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // Guías detalladas del módulo (manuales/guias/<módulo>.json) sobre las guías breves comunes. En inglés, con su diccionario.
    dicManual = await MI.diccionario(m.id, ver);
    const [datos, escrito, guias, detalladas, v] = await Promise.all([ejemplos(sb, window.BANCOS?.seleccion?.loc || window.FIN.perfil()?.localidad_id), leer(`manuales/${m.id}.json`), leer('manuales/guias.json'), leer(`manuales/guias/${m.id}.json`), valores(sb)]);
    if (!document.body.contains(fondo)) return;
    const manual = completo({ ...m, corto: tx(m.corto), nombre: tx(m.nombre), descripcion: tx(m.descripcion || '') }, MI.contenido(estructura, dicManual), MI.contenido(escrito, dicManual), MI.contenido({ ...(guias || {}), ...(detalladas || {}) }, dicManual), datos, valoresIdioma(v));
    estado = { m, estructura, v, manual, mapa: mapear(manual), indice: manual.diapositivas.map(textoDe), q: '', sel: 0, origen: 'COMPLETO', version: escrito?.version, i: 0 };
    if (document.body.contains(fondo)) pintar();
  }
  window.MANUAL = { abrir, _modulo: null };
})();
