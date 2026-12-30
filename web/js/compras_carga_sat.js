// Compras · Procesos · Carga Facturas SAT (pasos guiados).
//   1 Cargar: el archivo de facturas recibidas descargado del portal de la SAT (.xls, .xlsx o .csv), con las columnas
//     agregadas «Clasificación» (siglas del catálogo Clasificación compras) y «Cuenta» (cuenta contable) al final.
//     Las columnas se reconocen por su nombre; las que no se conocen se guardan en «extras». Una factura que ya se
//     había cargado (misma autorización) solo se actualiza.
//   2 Revisar: totales, filtros y la tabla de facturas; la clasificación, la cuenta y las observaciones se eligen en
//     la fila (al elegirlas se proponen para las demás facturas pendientes del mismo NIT). Cada fila se despliega con
//     todos los datos del archivo: receptor, certificador, moneda e impuestos especiales.
//   3 Generar: crea las compras (con su detalle contable) o los documentos de la subcaja elegida; «Reversar facturas»
//     los quita mientras no tengan partida, pagos ni la subcaja esté liquidada.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const SHEETJS = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  const MESES = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  // Columnas del archivo de la SAT: [expresión sobre el nombre normalizado, campo]. El orden importa.
  const COLUMNAS = [
    [/^fecha (de )?emision/, 'fecha_emision'], [/autorizacion/, 'numero_autorizacion'], [/^tipo (de )?(dte|docto|documento)/, 'tipo_dte'],
    [/^serie/, 'serie'], [/^numero( del dte)?$/, 'numero'], [/^nit (del )?emisor/, 'nit_emisor'], [/^nombre (completo )?(del )?emisor/, 'nombre_emisor'],
    [/^clasificacion (del )?emisor/, 'clasificacion_emisor'], [/exportacion/, 'exportacion'], [/ubicacion temporal/, 'ubicacion_temporal'],
    [/^codigo (de |del )?establecimiento/, 'codigo_establecimiento'], [/^nombre (del )?establecimiento/, 'nombre_establecimiento'],
    [/^id (del )?receptor/, 'id_receptor'], [/^nombre (completo )?(del )?receptor/, 'nombre_receptor'], [/^nit (del )?certificador/, 'nit_certificador'],
    [/^nombre (completo )?(del )?certificador/, 'nombre_certificador'], [/^estado/, 'estado'], [/^moneda/, 'moneda'], [/^gran total/, 'gran_total'],
    [/^iva/, 'iva'], [/^fecha (de )?anulacion/, 'fecha_anulacion'], [/anulad/, 'anulada'], [/^petroleo/, 'petroleo'], [/^turismo hospedaje/, 'turismo_hospedaje'],
    [/^turismo pasaje/, 'turismo_pasaje'], [/^timbre/, 'timbre_prensa'], [/^bomberos/, 'bomberos'], [/^tasa municipal/, 'tasa_municipal'],
    [/^bebidas no alcohol/, 'bebidas_no_alcohol'], [/^bebidas/, 'bebidas_alcohol'], [/^tabaco/, 'tabaco'], [/^cemento/, 'cemento'],
    [/^tarifa portuaria/, 'tarifa_portuaria'], [/^clasificacion/, 'clasificacion'],
    [/^cuenta (de )?gastos? 1$/, 'cuenta1_codigo'], [/^cuenta (de )?gastos? 2$/, 'cuenta2_codigo'], [/^cuenta (de )?gastos? 3$/, 'cuenta3_codigo'], [/^cuenta (de )?gastos? 4$/, 'cuenta4_codigo'], [/^cuenta (de )?(diferencia|gastos? 5$)/, 'cuenta_diferencia_codigo'],
    [/^valor ?1$/, 'valor1'], [/^valor ?2$/, 'valor2'], [/^valor ?3$/, 'valor3'], [/^valor ?4$/, 'valor4'], [/^valor (de )?diferencia|^valor ?5$/, 'valor_diferencia'], [/^cuenta/, 'cuenta_codigo'], [/^observacion/, 'observaciones']
  ];
  // Distribución de gastos por varias cuentas (scripts 583 y 590): cuenta y valor de gasto 1, 2, 3, 4 y diferencia, como en el sistema anterior.
  const DIST = [['cuenta1_id', 'valor1', 'Cuenta gasto 1', 'Valor 1'], ['cuenta2_id', 'valor2', 'Cuenta gasto 2', 'Valor 2'], ['cuenta3_id', 'valor3', 'Cuenta gasto 3', 'Valor 3'], ['cuenta4_id', 'valor4', 'Cuenta gasto 4', 'Valor 4'], ['cuenta_diferencia_id', 'valor_diferencia', 'Cuenta diferencia', 'Valor diferencia']];
  const NUMEROS = ['gran_total', 'iva', 'petroleo', 'turismo_hospedaje', 'turismo_pasaje', 'timbre_prensa', 'bomberos', 'tasa_municipal', 'bebidas_alcohol', 'tabaco', 'cemento', 'bebidas_no_alcohol', 'tarifa_portuaria'];
  const ESPECIALES = [['petroleo', 'Petróleo'], ['turismo_hospedaje', 'Turismo hospedaje'], ['turismo_pasaje', 'Turismo pasaje'], ['timbre_prensa', 'Timbre prensa'], ['bomberos', 'Bomberos'], ['tasa_municipal', 'Tasa municipal'], ['bebidas_alcohol', 'Bebidas alcohol'], ['bebidas_no_alcohol', 'Bebidas no alcohol'], ['tabaco', 'Tabaco'], ['cemento', 'Cemento'], ['tarifa_portuaria', 'Tarifa portuaria']];
  const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

  let cargaLib = null;
  const libreria = () => cargaLib || (cargaLib = new Promise((ok, mal) => {
    if (window.XLSX) return ok(window.XLSX);
    const s = document.createElement('script'); s.src = SHEETJS; s.onload = () => ok(window.XLSX); s.onerror = () => { cargaLib = null; mal(new Error('No se pudo cargar el lector de Excel. Revisa la conexión.')); };
    document.head.appendChild(s);
  }));

  function valorFecha(v, X) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return v.toISOString();
    if (typeof v === 'number') { const d = X.SSF.parse_date_code(v); return d ? new Date(Date.UTC(d.y, d.m - 1, d.d, d.H + 6, d.M, Math.floor(d.S))).toISOString() : null; }
    const s = String(v).trim();
    const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return new Date(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T${(m[4] || '0').padStart(2, '0')}:${m[5] || '00'}:${m[6] || '00'}-06:00`).toISOString();
    const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s.length <= 10 ? `${s}T00:00:00` : s}-06:00`;
    const d = new Date(iso); return isNaN(d) ? null : d.toISOString();
  }
  const numero = (v) => { if (v == null || v === '') return 0; if (typeof v === 'number') return v; const n = Number(String(v).replace(/[Q,\s]/g, '')); return isNaN(n) ? 0 : n; };
  async function leerArchivo(file) {
    const X = await libreria();
    // Un CSV se decodifica como UTF-8 (o Windows-1252 si no lo es) para que los encabezados con tilde se reconozcan.
    const bytes = await file.arrayBuffer();
    let libro;
    if (/\.(csv|txt)$/i.test(file.name)) {
      let texto = new TextDecoder('utf-8').decode(bytes);
      if (texto.includes('\uFFFD')) texto = new TextDecoder('windows-1252').decode(bytes);
      libro = X.read(texto.replace(/^\uFEFF/, ''), { type: 'string', cellDates: true, dateNF: 'dd/mm/yyyy' });
    } else libro = X.read(bytes, { type: 'array', cellDates: true });
    const hoja = libro.Sheets[libro.SheetNames[0]];
    const filas = X.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: null, blankrows: false });
    const fi = filas.findIndex((r) => r.some((c) => /autorizaci/i.test(normal(c))));
    if (fi < 0) throw new Error('El archivo no tiene la columna «Número de autorización»: verifica que sea el archivo descargado de la SAT.');
    const enc = filas[fi].map((c) => String(c ?? '').trim());
    const mapa = enc.map((h) => { const n = normal(h); const m = COLUMNAS.find(([re]) => re.test(n)); return m ? m[1] : null; });
    const usados = new Set();
    mapa.forEach((k, i) => { if (k && usados.has(k)) mapa[i] = null; else if (k) usados.add(k); });
    const out = [];
    filas.slice(fi + 1).forEach((r) => {
      const x = { extras: {} };
      r.forEach((v, i) => {
        const k = mapa[i];
        if (!k) { if (enc[i] && v !== null && v !== '') x.extras[enc[i]] = v instanceof Date ? v.toISOString() : v; return; }
        if (k === 'fecha_emision' || k === 'fecha_anulacion') x[k] = valorFecha(v, X);
        else if (NUMEROS.includes(k)) x[k] = numero(v);
        else if (k === 'anulada') x[k] = /^(s|si|true|1|anulad)/i.test(normal(v));
        else x[k] = v == null ? null : String(v instanceof Date ? v.toISOString() : v).trim();
      });
      if (!x.numero_autorizacion) return;
      if (!Object.keys(x.extras).length) x.extras = null;
      out.push(x);
    });
    return { lineas: out, columnas: usados };
  }
  const FALTAN = (datos) => ['fecha_emision', 'numero', 'nit_emisor', 'gran_total'].filter((k) => !datos.columnas.has(k));
  // Guarda las facturas leídas en una carga nueva (las que ya estaban, misma autorización, solo se actualizan sin perder lo
  // clasificado) y devuelve { id, filas, previas }. Si falla, la carga que quedó sin facturas se quita.
  // tipo VENTAS: facturas emitidas (cargas_sat.tipo_carga VENTAS y carga_sat_ventas_lineas, script 380), sin propuesta de clasificación.
  async function guardar(sb, { org, loc, archivo, datos, cajaPeriodo = null, tipo = 'COMPRAS', cuentas = [], extra = {} }) {
    const ventas = tipo === 'VENTAS', tabla = ventas ? 'carga_sat_ventas_lineas' : 'carga_sat_lineas';
    let creada = null;
    try {
      // Facturas que ya estaban (misma autorización en la empresa): solo se actualizan, sin perder lo clasificado.
      const auts = datos.lineas.map((x) => x.numero_autorizacion);
      const previas = new Map();
      for (let i = 0; i < auts.length; i += 300) {
        const { data } = await sb.from(tabla).select('numero_autorizacion, clasificacion_id, cuenta_id, observaciones').eq('localidad_id', loc).in('numero_autorizacion', auts.slice(i, i + 300));
        (data || []).forEach((x) => previas.set(x.numero_autorizacion, x));
      }
      // Propuesta por NIT: la última clasificación y cuenta que se usaron con ese emisor.
      const nits = [...new Set(datos.lineas.map((x) => String(x.nit_emisor || '').toUpperCase().replace(/-/g, '')).filter(Boolean))];
      const hist = new Map();
      for (let i = 0; !ventas && i < nits.length; i += 200) {
        const { data } = await sb.from(tabla).select('nit_emisor, clasificacion_id, cuenta_id').eq('localidad_id', loc).in('nit_emisor', nits.slice(i, i + 200)).not('clasificacion_id', 'is', null).order('id', { ascending: false }).limit(2000);
        (data || []).forEach((x) => { if (!hist.has(x.nit_emisor)) hist.set(x.nit_emisor, x); });
      }
      const { data: nueva, error: e1 } = await sb.from('cargas_sat').insert({ organizacion_id: org, localidad_id: loc, archivo, caja_periodo_id: cajaPeriodo, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v != null)), ...(ventas ? { tipo_carga: 'VENTAS' } : {}) }).select('*').single();
      if (e1) throw /mes_contable|anio_contable/.test(e1.message) ? new Error('Falta ejecutar en Supabase el script 588_carga_sat_mes_anio.sql.') : e1;
      creada = nueva.id;
      const filas = datos.lineas.map((x, i) => {
        const nit = String(x.nit_emisor || '').toUpperCase().replace(/-/g, '');
        const pr = previas.get(x.numero_autorizacion), h = hist.get(nit);
        const r = { ...x, carga_id: nueva.id, localidad_id: loc, linea: i + 1 };
        const conClas = datos.columnas.has('clasificacion') && x.clasificacion;
        r.clasificacion = conClas ? x.clasificacion : null;
        r.clasificacion_id = conClas ? null : pr?.clasificacion_id || h?.clasificacion_id || null;
        const conCta = datos.columnas.has('cuenta_codigo') && x.cuenta_codigo;
        r.cuenta_codigo = conCta ? x.cuenta_codigo : null;
        r.cuenta_id = conCta ? null : pr?.cuenta_id || h?.cuenta_id || null;
        r.observaciones = x.observaciones || pr?.observaciones || null;
        // Distribución que trae el archivo: el código se busca en el catálogo; si no existe, queda en Otras columnas.
        DIST.forEach(([kc, kv, tc]) => {
          const cod0 = String(x[kc.replace('_id', '_codigo')] ?? '').trim(), cod = cod0 === '0' ? '' : cod0; // «0» = sin cuenta, como en el sistema anterior.
          delete r[kc.replace('_id', '_codigo')];
          if (!cod && x[kv] == null) return;
          const c = cod && (cuentas.find((y) => y.codigo === cod) || cuentas.find((y) => y.codigo.replace(/\./g, '') === cod.replace(/\./g, '')));
          if (cod && !c) { r.extras = { ...(r.extras || {}), [tc]: cod }; }
          r[kc] = c ? c.id : null;
          r[kv] = x[kv] == null || x[kv] === '' ? null : Number(x[kv]) || 0;
        });
        return r;
      });
      const llaves = [...new Set(filas.flatMap((x) => Object.keys(x)))];
      for (let i = 0; i < filas.length; i += 400) {
        const parte = filas.slice(i, i + 400).map((x) => Object.fromEntries(llaves.map((k) => [k, x[k] ?? (NUMEROS.includes(k) ? 0 : k === 'anulada' ? false : null)])));
        const r = await sb.from(tabla).upsert(parte, { onConflict: 'localidad_id,numero_autorizacion' });
        if (r.error) throw r.error;
      }
      return { id: nueva.id, filas: filas.length, previas: previas.size };
    } catch (e) {
      if (creada) { const { count } = await sb.from(tabla).select('id', { count: 'exact', head: true }).eq('carga_id', creada); if (!count) await sb.from('cargas_sat').delete().eq('id', creada); }
      throw e;
    }
  }
  window.CARGA_SAT = { leerArchivo, guardar, faltan: FALTAN, libreria };

  // La misma pantalla está en Compras · Procesos y en Facturación/Ventas · Procesos.
  window.PANTALLAS['carga-facturas-sat'] = function (cont, m) {
    const ctx = montar(cont, { titulo: 'Carga Facturas SAT', icono: 'ti-file-import', clase: 'bk-movimientos bm-solo vf-facturas sat-sat', grupo: m && m.id === 'facturacion' ? 'Ventas · Procesos' : 'Compras · Procesos' });
    const pv = window.PROV.usar(ctx, cont, () => pintar(), { si: () => !(m && m.id === 'facturacion') });
    const { sb } = ctx;
    // En Facturación/Ventas la pantalla trabaja con las cargas de facturas emitidas (póliza de la carga); en Compras, con las recibidas.
    const V = !!(m && m.id === 'facturacion'), TIPO = V ? 'VENTAS' : 'COMPRAS', TABLA = V ? 'carga_sat_ventas_lineas' : 'carga_sat_lineas';
    // borrador: destino, caja, subcaja, sucursal y transacción elegidos antes de cargar el archivo de una carga nueva.
    // cajasCarga: cajas y subcajas en las que están las facturas de la carga abierta (script 586).
    let borrador = {}, cajasCarga = null, paramCarga = null, txs = [], cargas = [], carga = null, lineas = [], clasif = [], contables = [], cajas = [], periodos = [], abiertas = new Set(), filtro = 'TODAS', buscar = '', ocupado = false;
    // Detalle contable (script 459): guardado por factura, en edición por factura, centros de costo y póliza de la carga de ventas.
    let guardados = new Map(), edicion = new Map(), centros = [], poliza = null, falta459 = false, fechaPoliza = '';
    // Clasificación masiva: facturas marcadas y los valores elegidos en la barra.
    let marcadas = new Set(), masClas = '', masCta = '';
    const contable = (id) => contables.find((x) => x.id === id);
    const clasificacion = (id) => clasif.find((x) => x.id === id);
    const vigente = (l) => !l.anulada && (l.estado || 'VIGENTE').toUpperCase() === 'VIGENTE';
    const sigla = (k) => k ? (k.siglas || String(k.codigo)) : '';
    const editable = (l) => !V && ctx.admin && !l.generado && vigente(l);
    let COLS = V ? 8 : 9, gridDist = false;
    const polVig = () => !!(poliza && poliza.estado !== 'ANULADA');
    // La distribución por varias cuentas se muestra en cargas a caja chica cuando los Parámetros de cargas la activan (o la factura ya la trae).
    const conDist = (l) => DIST.some(([kc, kv]) => l[kc] || Number(l[kv]));
    // Distribución a mostrar: la de la pantalla o, si aún no se pasó (scripts 589 y 590), la que trajo el sistema anterior
    // en CUENTA1..CUENTA5 / VALOR1..VALOR5 (gasto 1 a 4 y diferencia).
    const ET_DIST = ['1', '2', '3', '4', 'Dif.'];
    function distLista(l) {
      if (conDist(l)) return DIST.map(([kc, kv, tc], i) => { const c = contable(l[kc]); return { et: ET_DIST[i], cod: c?.codigo, nombre: c?.nombre, val: Number(l[kv] || 0), tc, ant: false }; }).filter((x) => x.val);
      return [1, 2, 3, 4, 5].map((n, i) => ({ n, i, cod: String(l[`cuenta${n}_anterior`] ?? '').trim(), val: Number(l[`valor${n}_anterior`] || 0) }))
        .filter((x) => x.val).map((x) => { const c = x.cod && x.cod !== '0' ? contables.find((y) => y.codigo === x.cod) : null; return { et: ET_DIST[x.i], cod: x.cod && x.cod !== '0' ? x.cod : '', nombre: c?.nombre, val: x.val, tc: DIST[x.i][2], ant: true }; });
    }
    const generalDeGasto1 = (l) => { const x = distLista(l).find((y) => y.et === '1' && y.cod); if (!x) return null; const c = contables.find((y) => y.codigo === x.cod); return { ...x, nombre: c?.nombre || x.nombre }; };
    const verDist = (l) => !V && distLista(l).length > 0;
    const distActiva = (l) => !V && !!carga && (carga.caja_periodo_id || carga._destino === 'CAJA') && (!!(paramCarga?.varias_cuentas ?? paramCarga?.aplica_varias_cuentas) || conDist(l));
    // Lista para generar: clasificada y con cuenta (la de la fila o la del detalle contable editado).
    const lista = (l) => !!(l.clasificacion_id && (l.cuenta_id || guardados.has(l.id)));
    // El detalle se edita mientras la compra no se ha generado o, en ventas, mientras la carga no tiene póliza.
    const dcEditable = (l) => ctx.admin && vigente(l) && !falta459 && (V ? !polVig() : !l.generado);
    // Cuenta escrita o elegida de la lista («Nombre — código»): la cuenta de movimiento del catálogo, o null.
    const cuentaDe = (txt) => { const v = txt.includes(' — ') ? txt.slice(txt.lastIndexOf(' — ') + 3).trim() : txt.trim(); return { v, c: v ? contables.find((x) => x.codigo === v) || contables.find((x) => x.codigo.replace(/\./g, '') === v.replace(/\./g, '')) : null }; };

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      const prueba = await sb.from('cargas_sat').select('id').limit(1);
      if (prueba.error) { ctx.espacio.innerHTML = `<section class="panel"><p class="vacio">${/cargas_sat/.test(prueba.error.message) ? 'Falta instalar el script 140 (Carga Facturas SAT) en Supabase.' : esc(prueba.error.message)}</p></section>`; return; }
      ctx.filtros('', '');
      const { data } = await sb.from('clasificaciones_compra').select('id, codigo, nombre, siglas, aplica_iva, activo').order('codigo');
      clasif = (data || []).filter((x) => x.activo);
      await cargarLocalidad();
    }
    // Cada lectura lleva su turno: si mientras tanto se cambió de empresa o de carga, la respuesta vieja se descarta.
    let turno = 0;
    async function cargarLocalidad(id) {
      const t = ++turno;
      if (!ctx.sel.loc) { pintar(); return; }
      const loc = ctx.sel.loc;
      const [c, k, cc, ce, pcr, tr] = await Promise.all([
        sb.from('cargas_sat').select('*').eq('localidad_id', loc).eq('tipo_carga', TIPO).order('numero', { ascending: false }).limit(200),
        sb.from('cajas_chicas').select('id, codigo, nombre, activa').eq('localidad_id', loc).order('codigo'),
        ctx.cuentasContables(loc),
        leerCentros(loc),
        // Parámetros de cargas (script 580): destino y caja que se proponen en cada carga nueva.
        V ? Promise.resolve({ data: null }) : sb.rpc('parametros_carga_de', { p_loc: loc }),
        // Transacciones con número de sucursal (script 581): la carga a caja chica elige la de su sucursal.
        V ? Promise.resolve({ data: [] }) : sb.from('transacciones_contables').select('id, numero, descripcion, estado, sucursal').eq('localidad_id', loc).order('numero')
      ]);
      if (t !== turno) return;
      paramCarga = pcr?.error ? null : pcr?.data || null;
      txs = tr?.error ? [] : (tr?.data || []).filter((x) => x.estado !== 'INACTIVO');
      cargas = c.data || []; cajas = (k.data || []).filter((x) => x.activa !== false); contables = (cc || []).filter((x) => x.movimiento); centros = ce;
      // Carga pedida desde otra pantalla (Definición de Cajas o Parámetros de cargas).
      let pedida = null; try { pedida = Number(sessionStorage.getItem('fin.carga-sat')) || null; sessionStorage.removeItem('fin.carga-sat'); } catch { /* sin almacenamiento */ }
      await abrir(cargas.find((x) => x.id === (id || pedida)) || cargas[0] || null);
    }
    async function abrir(c) {
      const t = ++turno;
      const todas = [], dets = []; let pers = [], pol = null, sin459 = false;
      if (c) {
        for (let i = 0; ; i += 1000) {
          const { data } = await sb.from(TABLA).select('*').eq('carga_id', c.id).order('linea').range(i, i + 999);
          todas.push(...(data || [])); if (!data || data.length < 1000) break;
        }
        for (let i = 0; ; i += 1000) {
          const { data, error } = await sb.from('carga_sat_detalle').select('*').eq('carga_id', c.id).order('linea').range(i, i + 999);
          if (error) { sin459 = true; break; }
          dets.push(...(data || [])); if (!data || data.length < 1000) break;
        }
        if (V && c.partida_id) {
          const { data } = await sb.from('partidas').select('id, numero, anio, mes, estado, total_debe').eq('id', c.partida_id).maybeSingle();
          pol = data || null;
        }
        if (c.caja_periodo_id) {
          const { data } = await sb.from('caja_periodos').select('id, caja_id, numero, anio, mes, estado').eq('id', c.caja_periodo_id).maybeSingle();
          if (data) { const r = await sb.from('caja_periodos').select('id, caja_id, numero, anio, mes, estado').eq('caja_id', data.caja_id).order('numero', { ascending: false }); pers = r.data || []; }
        }
      }
      let cjs = null;
      if (!V && c) { const rc = await sb.rpc('carga_sat_cajas', { p_carga: c.id }); cjs = rc.error ? null : rc.data || null; }
      if (t !== turno) return;
      carga = c; lineas = todas; cajasCarga = cjs; periodos = pers; abiertas = new Set(); marcadas = new Set();
      guardados = new Map(); edicion = new Map(); poliza = pol; falta459 = sin459; fechaPoliza = '';
      dets.forEach((d) => { const id = d.compra_linea_id || d.venta_linea_id; if (!guardados.has(id)) guardados.set(id, []); guardados.get(id).push(d); });
      if (!V && !c) await nuevoBorrador(t);
      // Carga sin subcaja ni facturas generadas: propone el destino y la caja de los Parámetros de cargas.
      if (!V && c && !c.caja_periodo_id && c._destino === undefined && paramCarga?.destino === 'CAJA_CHICA' && !todas.some((l) => l.generado)) {
        c._destino = 'CAJA';
        if (paramCarga.caja_id && cajas.some((x) => x.id === paramCarga.caja_id)) { c._caja = String(paramCarga.caja_id); await leerPeriodos(paramCarga.caja_id); if (t !== turno) return; }
      }
      pintar();
    }
    // Transacciones de una sucursal (Objetos contables › Transacciones, script 581): solo las que tienen ese número de sucursal.
    function txsDe(n, incluir) {
      const base = txs.filter((x) => x.sucursal === n);
      const lista = base.concat(txs.filter((x) => x.id === incluir && !base.includes(x)));
      const compras = (x) => /COMP|GAST|CAJA/i.test(x.descripcion || '') ? 0 : 1;
      return lista.slice().sort((a, b) => compras(a) - compras(b) || String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es'));
    }
    // Carga nueva: propone el destino y la caja de los Parámetros de cargas; la sucursal y la transacción se piden antes de cargar el archivo.
    async function nuevoBorrador(t) {
      const hoy = new Date();
      borrador = { anio_contable: hoy.getFullYear(), mes_contable: hoy.getMonth() + 1 };
      if (paramCarga?.destino === 'CAJA_CHICA') {
        borrador._destino = 'CAJA';
        if (paramCarga.caja_id && cajas.some((x) => x.id === paramCarga.caja_id)) { borrador._caja = String(paramCarga.caja_id); await leerPeriodos(paramCarga.caja_id); }
      }
      return t;
    }
    async function leerCentros(loc) {
      const { data: k } = await sb.from('catalogos_centros').select('id').eq('localidad_id', loc).eq('activo', true).order('version', { ascending: false }).limit(1);
      if (!k?.[0]) return [];
      const { data } = await sb.from('centros_costo').select('id, codigo, nombre, centro_mayor_id, vigente').eq('catalogo_id', k[0].id).order('codigo');
      const padres = new Set((data || []).map((x) => x.centro_mayor_id).filter(Boolean));
      return (data || []).filter((x) => !padres.has(x.id) && x.vigente !== false);
    }
    async function leerPeriodos(cajaId) {
      if (!cajaId) { periodos = []; return; }
      const { data } = await sb.from('caja_periodos').select('id, caja_id, numero, anio, mes, estado').eq('caja_id', cajaId).order('numero', { ascending: false });
      periodos = data || [];
    }

    // ---------- Pintado ----------
    function paso() { return !carga ? 1 : (V ? polVig() : lineas.some((l) => l.generado)) ? 3 : 2; }
    function visibles() {
      const q = normal(buscar);
      return lineas.filter((l) => {
        if (filtro === 'PENDIENTES' && (l.generado || !vigente(l))) return false;
        if (filtro === 'SIN' && (l.generado || !vigente(l) || lista(l))) return false;
        if (filtro === 'EDITADAS' && !guardados.has(l.id)) return false;
        if (V) return !q || normal(`${l.nombre_receptor} ${l.id_receptor} ${l.serie} ${l.numero} ${l.numero_autorizacion} ${l.observaciones || ''}`).includes(q);
        if (filtro === 'GENERADAS' && !l.generado) return false;
        if (filtro === 'ANULADAS' && vigente(l)) return false;
        if (filtro === 'DIST' && !verDist(l)) return false;
        if (filtro === 'AVISOS' && !(l.resultado && !l.generado && vigente(l))) return false;
        if (!pv.pasa(l)) return false;
        return !q || normal(`${l.nombre_emisor} ${l.nit_emisor} ${l.serie} ${l.numero} ${l.numero_autorizacion} ${l.observaciones || ''}`).includes(q);
      });
    }
    function pintar() {
      // Solo si el parámetro de la carga aplica varias cuentas contables: columnas de cuenta y valor de gasto 1 a 4 y diferencia, como en el sistema anterior.
      gridDist = !V && !!carga && !!(paramCarga?.varias_cuentas ?? paramCarga?.aplica_varias_cuentas);
      COLS = V ? 8 : 9 + (gridDist ? DIST.length : 0);
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-file-import'); return; }
      const ed = ctx.admin;
      const p = paso();
      const vig = lineas.filter(vigente);
      const tot = fmt.redondear(vig.reduce((t, l) => t + Number(l.gran_total || 0), 0));
      const iva = fmt.redondear(vig.reduce((t, l) => t + Number(l.iva || 0), 0));
      const sin = V ? 0 : vig.filter((l) => !l.generado && !lista(l)).length;
      const gen = V ? (polVig() ? vig.length : 0) : lineas.filter((l) => l.generado).length;
      const editadas = lineas.filter((l) => guardados.has(l.id)).length;
      const pol = polVig() ? poliza : null;
      const pend = vig.filter((l) => !l.generado).length;
      const cg = carga || borrador;
      const per = periodos.find((x) => x.id === cg.caja_periodo_id);
      const cajaId = per?.caja_id || cg._caja || '';
      const destinoCaja = !!(cg.caja_periodo_id || cg._destino === 'CAJA');
      const txSuc = cg.sucursal == null ? txs.filter((x) => x.id === cg.transaccion_id) : txsDe(cg.sucursal, cg.transaccion_id);

      const fijo = !ed || gen > 0;
      const mesAnio = cg.anio_contable && cg.mes_contable ? `${cg.anio_contable}-${String(cg.mes_contable).padStart(2, '0')}` : '';
      const campoMes = `<label class="campo satc-mes" title="Año y mes a los que corresponde la carga"><span>Mes y año *</span><input type="month" data-accion="mes-anio" value="${mesAnio}" ${fijo ? 'disabled' : ''}></label>`;
      const vis = visibles();
      const visEd = vis.filter(editable);
      marcadas = new Set([...marcadas].filter((id) => lineas.some((l) => l.id === id && editable(l))));
      const todasMarcadas = visEd.length > 0 && visEd.every((l) => marcadas.has(l.id));
      ctx.pDet.innerHTML = `
        <div class="tk-form ta-form bm-form vf-form sat-form satc">
          <header class="satc-cab">
            <div class="satc-id"><small>Facturas ${V ? 'emitidas' : 'recibidas'} del portal SAT · ${esc(ctx.localidad(ctx.sel.loc)?.codigo || '')} ${esc(ctx.localidad(ctx.sel.loc)?.nombre_comercial || '')}</small><h2>${carga ? `Carga ${carga.numero}` : 'Nueva carga'}${carga ? ` <span class="pc-marca ${carga.estado === 'GENERADA' ? 'definitiva' : 'pendiente'}">${carga.estado === 'GENERADA' ? (V ? 'Con póliza' : 'Generada') : 'Cargada'}</span>${marcaMigrada()}` : ''}</h2></div>
            <ol class="satc-pasos">${(V ? [['Cargar archivo'], ['Revisar el detalle contable'], ['Generar póliza']] : [['Cargar archivo'], ['Revisar y clasificar'], ['Generar facturas']]).map(([t, i], n) => `<li class="${p > n + 1 ? 'hecho' : p === n + 1 ? 'actual' : ''}"><b>${p > n + 1 ? '<i class="ti ti-check" aria-hidden="true"></i>' : n + 1}</b><span>${t}</span></li>`).join('<li class="satc-sep" aria-hidden="true"></li>')}</ol>
            <div class="satc-acc">
              ${cargas.length ? `<label class="campo sat-cargas"><span>Carga</span><select data-accion="carga">${!carga ? '<option value="">Nueva carga</option>' : ''}${cargas.map((x) => `<option value="${x.id}" ${carga?.id === x.id ? 'selected' : ''}>${x.numero} · ${esc(fmt.fechaDia ? fmt.fechaDia(x.fecha) : x.fecha)} · ${esc((x.archivo || '').slice(0, 40))}</option>`).join('')}</select></label>` : ''}
              ${ed && carga ? '<button type="button" class="boton secundario-sm" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Nueva carga</button>' : ''}
            </div>
          </header>
          <p class="modal-error tk-error" role="alert"></p>

          <section class="satc-banda ${!V && destinoCaja ? 'satc-compacta' : ''}">
            <div class="satc-archivo">
              <i class="ti ti-file-spreadsheet" aria-hidden="true"></i>
              <div class="satc-arch-txt"><span class="satc-r">Archivo SAT</span><b title="${esc(carga?.archivo || '')}">${esc(carga?.archivo || 'Ningún archivo cargado')}</b><small>${carga ? `${lineas.length} facturas · ${esc(fmt.fechaDia ? fmt.fechaDia(carga.fecha) : carga.fecha)} · ${esc(carga.usuario || '')}` : '.xls, .xlsx o .csv de «Consulta de DTE» en la Agencia Virtual'}</small></div>
              ${ed ? `<label class="boton ${carga ? 'secundario-sm' : 'primario-sm'} sat-subir" title="${carga ? 'Cargar otro archivo' : 'Cargar archivo'}"><i class="ti ti-upload" aria-hidden="true"></i> ${carga ? 'Otro archivo' : 'Cargar archivo'}<input type="file" accept=".xls,.xlsx,.csv" data-accion="archivo" hidden></label>
              ${carga ? `<button type="button" class="boton secundario-sm rp-peligro" data-accion="reversar-carga" ${gen ? `disabled title="${V ? 'Primero reversa la póliza' : 'Primero reversa las facturas generadas'}"` : 'title="Reversar la carga"'}><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button>` : ''}` : ''}
            </div>
            ${V ? `<div class="satc-destino"><span class="satc-r">Póliza de la carga</span><b class="satc-pol">${pol ? `PD ${pol.mes}-${pol.numero} de ${pol.anio} <i>Q ${fmt.monto(pol.total_debe)}</i>` : carga ? 'Sin generar' : '—'}</b></div>
            <p class="satc-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Las facturas emitidas se contabilizan en una sola póliza por carga: clientes al debe; ventas e IVA débito al haber, con el detalle contable de cada factura. Las cargas de facturas recibidas están en Compras · Procesos.</p>` : `<div class="satc-destino">
              <span class="satc-r">Destino</span>
              <div class="satc-seg" role="radiogroup" aria-label="Destino de las facturas">
                <label class="${destinoCaja ? '' : 'activa'}"><input type="radio" name="sat-destino" value="COMPRAS" ${destinoCaja ? '' : 'checked'} ${fijo ? 'disabled' : ''}><i class="ti ti-shopping-cart" aria-hidden="true"></i> Compras</label>
                <label class="${destinoCaja ? 'activa' : ''}"><input type="radio" name="sat-destino" value="CAJA" ${destinoCaja ? 'checked' : ''} ${fijo ? 'disabled' : ''}><i class="ti ti-cash" aria-hidden="true"></i> Caja chica</label>
              </div>
            </div>
            ${destinoCaja ? `<div class="satc-caja">
              ${campoMes}
              <label class="campo satc-suc" title="Sucursal a la que pertenecen las facturas de la carga"><span>Sucursal *</span><input type="number" min="1" step="1" data-accion="sucursal" value="${cg.sucursal ?? ''}" placeholder="—" ${fijo ? 'disabled' : ''}></label>
              <label class="campo satc-tx" title="Transacciones de la sucursal (Contabilidad › Objetos contables › Transacciones)"><span>Transacción *</span><select data-accion="transaccion" ${fijo || cg.sucursal == null ? 'disabled' : ''}><option value="">${cg.sucursal == null ? 'Indica la sucursal' : txSuc.length ? 'Elige la transacción' : `Sin transacciones de la sucursal ${cg.sucursal}`}</option>${txSuc.map((x) => `<option value="${x.id}" ${cg.transaccion_id === x.id ? 'selected' : ''}>${esc(x.descripcion)} · ${x.numero}</option>`).join('')}</select></label>
              <label class="campo"><span>Caja</span><select data-accion="caja" ${fijo ? 'disabled' : ''}><option value="">Elige la caja</option>${cajas.map((x) => `<option value="${x.id}" ${String(cajaId) === String(x.id) ? 'selected' : ''}>${esc(String(x.codigo))} · ${esc(x.nombre || '')}</option>`).join('')}</select></label>
              <label class="campo" title="${per ? `Período: ${MESES[per.mes] || per.mes} ${per.anio}` : ''}"><span>Subcaja</span><select data-accion="subcaja" ${fijo || !cajaId ? 'disabled' : ''}><option value="">Elige la subcaja</option>${periodos.filter((x) => x.estado !== 'LIQUIDADA' || x.id === cg.caja_periodo_id).map((x) => `<option value="${x.id}" ${cg.caja_periodo_id === x.id ? 'selected' : ''}>Subcaja ${x.numero}</option>`).join('')}</select></label>
              <span class="satc-per"><small>Período</small><b>${per ? `${MESES[per.mes] || per.mes} ${per.anio}` : '—'}</b></span>
            </div>` : `<div class="satc-caja">${campoMes}</div><p class="satc-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Cada factura se registra como compra: cuenta de la factura (o la de gastos del proveedor), IVA por cobrar y cuenta por pagar.</p>`}`}
            <details class="satc-ayuda"><summary title="Instrucciones"><i class="ti ti-help-circle" aria-hidden="true"></i> Instrucciones</summary><ol>${V ? `
              <li>Descarga el archivo de facturas emitidas desde el portal de la SAT (.xls, .xlsx o .csv) sin cambiar sus columnas.</li>
              <li>Revisa la tabla: despliega una factura para ver su detalle contable (cuenta, débito, crédito y centro de costo). El sistema lo propone; puedes cambiar cuentas, montos y centro, agregar o quitar líneas y guardarlo.</li>
              <li>Presiona «Generar póliza»: se crea una partida con el detalle de todas las facturas vigentes (las anuladas no entran). Si alguna factura no cuadra o no tiene cuenta, la póliza no se genera.</li>
              <li>«Reversar póliza» anula la partida para corregir el detalle y generarla de nuevo.</li>` : `
              <li>Descarga el archivo de facturas recibidas desde el portal de la SAT (.xls, .xlsx o .csv) sin cambiar sus columnas.</li>
              <li>Al final de cada fila agrega las columnas <b>Clasificación</b> (siglas del catálogo Clasificación compras) y <b>Cuenta</b> (cuenta contable de movimiento). También puedes elegirlas aquí, en cada fila.</li>
              <li>Al terminar la carga, revisa la tabla: si no aparecen datos, verifica el paso 2. Una factura que ya se había cargado solo se actualiza.</li>
              <li>Con todo clasificado presiona «Generar facturas»: se crean las compras (o los documentos de la subcaja) de las facturas vigentes; las anuladas y las notas no se generan.</li>
              <li>Para cambiar el detalle contable de una factura, despliégala: el sistema lo propone (gasto, IVA y proveedor) y puedes cambiar cuentas, montos y centro de costo. Una factura con detalle guardado que no cuadra no se genera.</li>`}
            </ol></details>
          </section>

          ${!V && carga && cajasCarga ? bandaCajas(gen) : ''}
          ${carga ? `
          <section class="bm-bloque sat-revision satc-rev">
            <div class="sat-barra satc-barra">
              <div class="rp-pestanas sat-filtros" role="tablist">${(V ? [['TODAS', 'Todas', lineas.length], ['EDITADAS', 'Detalle editado', editadas], ['ANULADAS', 'Anuladas', lineas.length - vig.length]] : [['TODAS', 'Todas', lineas.length], ['PENDIENTES', 'Pendientes', pend], ['SIN', 'Sin clasificar', sin], ['EDITADAS', 'Detalle editado', editadas], ['GENERADAS', 'Generadas', gen], ['ANULADAS', 'Anuladas', lineas.length - vig.length], ['DIST', 'Con distribución', lineas.filter(verDist).length], ['AVISOS', 'Con aviso', lineas.filter((l) => l.resultado && !l.generado && vigente(l)).length]]).filter(([k, , n]) => n || k === 'TODAS' || k === filtro).map(([k, t, n]) => `<button type="button" role="tab" data-filtro="${k}" class="${filtro === k ? 'activa' : ''}">${t} <b>${n}</b></button>`).join('')}</div>
              <div class="satc-kpis">
                <span><small>Documentos</small><b>${vig.length}${lineas.length - vig.length ? ` <i>+ ${lineas.length - vig.length} anul.</i>` : ''}</b></span>
                <span><small>Total vigente</small><b>Q ${fmt.monto(tot)}</b></span>
                <span><small>IVA</small><b>Q ${fmt.monto(iva)}</b></span>
                ${V ? `<span class="${pol ? 'satc-ok' : 'satc-alerta'}"><small>Póliza</small><b>${pol ? `PD ${pol.mes}-${pol.numero}` : 'Pendiente'}</b></span>` : `<span class="${sin ? 'satc-alerta' : 'satc-ok'}"><small>${sin ? 'Sin clasificar o sin cuenta' : 'Generadas'}</small><b>${sin || `${gen} <i>de ${vig.length}</i>`}</b></span>`}
              </div>
              <label class="campo sat-buscar"><span class="sr-only">Buscar</span><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-accion="buscar" value="${esc(buscar)}" placeholder="${V ? 'Cliente, NIT, serie o número' : 'Proveedor, NIT, serie o número'}"></label>
            </div>
            ${ed && lineas.some(editable) ? `<div class="sat-masiva ${marcadas.size ? 'activa' : ''}">
              <span class="sat-masiva-n"><i class="ti ti-checkbox" aria-hidden="true"></i> ${marcadas.size ? `<b>${marcadas.size}</b> seleccionada${marcadas.size === 1 ? '' : 's'}` : 'Marca las facturas (o todas con la casilla del encabezado) para darles la misma clasificación y cuenta'}</span>
              <select data-masiva="clas" aria-label="Clasificación para las seleccionadas"><option value="">Clasificación…</option>${clasif.map((x) => `<option value="${x.id}" ${String(masClas) === String(x.id) ? 'selected' : ''}>${esc(sigla(x))} · ${esc(x.nombre)}</option>`).join('')}</select>
              <input list="sat-cuentas" data-masiva="cta" value="${esc(masCta)}" placeholder="Cuenta contable…" aria-label="Cuenta contable para las seleccionadas">
              <button type="button" class="boton primario-sm" data-accion="aplicar-masiva" ${marcadas.size && (masClas || masCta) ? '' : 'disabled'}><i class="ti ti-checks" aria-hidden="true"></i> Aplicar a seleccionadas</button>
              ${marcadas.size ? '<button type="button" class="boton secundario-sm" data-accion="limpiar-marcas"><i class="ti ti-x" aria-hidden="true"></i> Quitar selección</button>' : ''}
            </div>` : ''}
            <div class="pc-lineas sat-tabla ${V ? '' : 'satc-tc'} ${gridDist ? 'satc-dg' : ''}"><table>${gridDist ? colsDist() : ''}
              <thead>${gridDist ? `<tr class="satc-dg-grupo"><th colspan="8"></th><th colspan="${DIST.length}"><i class="ti ti-arrows-split" aria-hidden="true"></i> Distribución de los gastos por varias cuentas contables</th><th></th></tr>` : ''}<tr><th class="sat-c-sel">${ed && visEd.length ? `<input type="checkbox" data-marcar="todas" ${todasMarcadas ? 'checked' : ''} title="Marcar todas las facturas visibles por clasificar" aria-label="Marcar todas">` : ''}</th><th class="sat-c-x"></th><th>Documento</th><th>${V ? 'Cliente' : 'Emisor'}</th><th class="num">Total</th><th class="num">IVA</th>${V ? '<th class="sat-c-clas">Detalle contable</th>' : `<th class="sat-c-clas">Clasificación</th><th class="sat-c-cta">${gridDist ? 'Cuenta general' : 'Cuenta contable'}</th>${gridDist ? DIST.map(([, , tc]) => `<th class="satc-dg-s" title="${tc} y su valor">${tc.replace('Cuenta gasto', 'Gasto').replace('Cuenta diferencia', 'Diferencia')}<small><span>Cuenta</span><span>Valor</span></small></th>`).join('') : ''}`}<th class="sat-c-est">Estado</th></tr></thead>
              <tbody>${vis.map(fila).join('') || `<tr><td colspan="${COLS}" class="tk-vacio">No hay facturas con ese filtro.</td></tr>`}</tbody>
              ${vis.length ? `<tfoot><tr><td colspan="2"></td><td colspan="2">${vis.length} facturas</td><td class="num">${fmt.monto(vis.reduce((t, l) => t + Number(l.gran_total || 0), 0))}</td><td class="num">${fmt.monto(vis.reduce((t, l) => t + Number(l.iva || 0), 0))}</td>${gridDist ? `<td colspan="2"></td>${DIST.map(([, kv], i) => `<td class="num">${(() => { const s = fmt.redondear(vis.filter(vigente).reduce((t, l) => t + Number(celdasDist(l)[i].val || 0), 0)); return s ? fmt.monto(s) : ''; })()}</td>`).join('')}<td></td>` : `<td colspan="${COLS - 6}"></td>`}</tr></tfoot>` : ''}
            </table></div>
            <datalist id="sat-cuentas">${contables.map((x) => `<option value="${esc(x.nombre)} — ${esc(x.codigo)}"></option>`).join('')}</datalist>
          </section>
          ${ed && V ? `<footer class="sat-generar">
            <p>${pol ? `Póliza PD ${pol.mes}-${pol.numero} de ${pol.anio} por Q ${fmt.monto(pol.total_debe)}: revérsala para cambiar el detalle.` : vig.length ? `${vig.length} facturas vigentes para la póliza${editadas ? ` (${editadas} con detalle editado)` : ''}; cada una debe cuadrar y tener sus cuentas.` : 'No hay facturas vigentes para la póliza.'}</p>
            <label class="campo sat-fecha-pol"><span>Fecha de la póliza</span><input type="date" data-accion="fecha-poliza" value="${esc(fechaPoliza || finMes())}" ${pol ? 'disabled' : ''}></label>
            <button type="button" class="boton secundario-sm rp-peligro" data-accion="reversar-poliza" ${pol ? '' : 'disabled'}><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar póliza</button>
            <button type="button" class="boton primario-sm" data-accion="generar-poliza" ${!pol && vig.length && !falta459 ? '' : 'disabled'}><i class="ti ti-file-invoice" aria-hidden="true"></i> Generar póliza</button>
          </footer>` : ed ? `<footer class="sat-generar">
            <p>${pend ? `${pend - sin} de ${pend} facturas pendientes listas para generar${destinoCaja ? (per ? ` en la subcaja ${per.numero} (${MESES[per.mes] || ''} ${per.anio})` : ' — elige la subcaja') : ' como compras'}.` : gen ? 'Todas las facturas vigentes ya están generadas.' : 'No hay facturas vigentes por generar.'}</p>
            <button type="button" class="boton secundario-sm rp-peligro" data-accion="reversar" ${gen ? '' : 'disabled'}><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar facturas</button>
            <button type="button" class="boton primario-sm" data-accion="generar" ${pend - sin > 0 && !(destinoCaja && !per) ? '' : 'disabled'}><i class="ti ti-file-invoice" aria-hidden="true"></i> Generar facturas</button>
          </footer>` : ''}` : `<section class="bm-bloque sat-vacio">${ctx.vacio('Carga el archivo de facturas recibidas de la SAT para empezar.', 'ti-file-spreadsheet')}</section>`}
        </div>`;
      if (ocupado) ctx.pDet.querySelectorAll('button, input, select').forEach((x) => { x.disabled = true; });
      // Facturas desplegadas sin su detalle contable leído: se lee (guardado, propuesto o el de la compra generada).
      abiertas.forEach((id) => { const l = lineas.find((x) => x.id === id); if (l && !edicion.has(id)) cargarDC(l); });
    }
    // Último día del mes de la factura más reciente (fecha propuesta de la póliza de ventas).
    function finMes() {
      const f = lineas.filter(vigente).map((l) => l.fecha_emision).filter(Boolean).map((x) => new Date(x).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })).sort().pop();
      if (!f) return '';
      const [a, m] = f.split('-').map(Number);
      return `${a}-${String(m).padStart(2, '0')}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`;
    }
    function fila(l) {
      if (V) return filaVenta(l);
      const ed = ctx.admin && !l.generado && vigente(l);
      const k = clasificacion(l.clasificacion_id), cc0 = contable(l.cuenta_id);
      // Sin cuenta general: como en el sistema anterior, la cuenta de gasto 1 es la cuenta contable de la factura.
      const ga = !cc0 && !l.cuenta_codigo && !V ? generalDeGasto1(l) : null;
      const cc = cc0 || (ga ? { codigo: ga.cod, nombre: ga.nombre || '' } : null);
      const ab = abiertas.has(l.id);
      const est = !vigente(l) ? ['anulada', 'Anulada'] : l.generado ? ['definitiva', l.compra_id ? 'Compra' : 'Caja'] : l.resultado && !/^Reversada/.test(l.resultado) ? ['pendiente', 'Aviso'] : lista(l) ? ['aprobada', 'Lista'] : ['pendiente', 'Pendiente'];
      const dia = diaDe(l);
      return `<tr data-l="${l.id}" class="${ab ? 'abierta' : ''} ${vigente(l) ? '' : 'sat-anulada'} ${marcadas.has(l.id) ? 'sat-marcada' : ''}">
        <td class="sat-c-sel">${ed ? `<input type="checkbox" data-marcar="${l.id}" ${marcadas.has(l.id) ? 'checked' : ''} aria-label="Marcar factura">` : ''}</td>
        <td class="sat-c-x"><button type="button" class="icono-boton" data-abrir="${l.id}" aria-expanded="${ab}" aria-label="Ver detalle"><i class="ti ti-chevron-${ab ? 'down' : 'right'}" aria-hidden="true"></i></button></td>
        <td><b>${esc(l.tipo_dte || '')} ${esc(l.serie || '')}</b><small>${esc(l.numero || '')} · ${dia}</small></td>
        <td><b title="${esc(l.nombre_emisor || '')}">${esc(l.nombre_emisor || '')}</b><small>NIT ${esc(l.nit_emisor || '')}${l.nombre_establecimiento ? ` · ${esc(l.codigo_establecimiento || '')} ${esc(l.nombre_establecimiento)}` : ''}</small></td>
        <td class="num">${l.moneda && l.moneda !== 'GTQ' ? `<small>${esc(l.moneda)}</small>` : ''}${fmt.monto(l.gran_total)}</td>
        <td class="num">${fmt.monto(l.iva)}</td>
        <td class="sat-c-clas">${ed ? `<select data-c="clasificacion_id"><option value="">—</option>${clasif.map((x) => `<option value="${x.id}" ${l.clasificacion_id === x.id ? 'selected' : ''} title="${esc(x.nombre)}">${esc(sigla(x))} · ${esc(x.nombre)}</option>`).join('')}</select>` : `<span title="${esc(k?.nombre || '')}">${esc(k ? `${sigla(k)} · ${k.nombre}` : l.clasificacion || '')}</span>`}</td>
        <td class="sat-c-cta">${ed ? `<input list="sat-cuentas" data-c="cuenta" value="${esc(cc ? cc.codigo : l.cuenta_codigo || '')}" placeholder="Cuenta del proveedor" title="${esc(cc?.nombre || '')}">` : `<span title="${esc(cc?.nombre || '')}">${esc(cc ? cc.codigo : l.cuenta_codigo || '')}</span>`}${cc ? `<small>${esc(cc.nombre)}</small>` : ''}${ga ? `<small class="sat-ga" title="Cuenta de gasto 1 del sistema anterior: ejecuta el script 590 para guardarla como cuenta de la factura">Q ${fmt.monto(ga.val)}</small>` : ''}${verDist(l) && !gridDist ? filaDist(l, cc0 || cc, ga) : ''}</td>${gridDist ? celdasDist(l).map((x, i) => tdDist(l, x, i, ed && !x.ant)).join('') : ''}
        <td class="sat-c-est"><span class="pc-marca ${est[0]}" title="${esc(l.resultado || '')}">${est[1]}</span>${(() => { const u = cajasCarga?.lineas?.find((x) => x.id === l.id); const s = u && cajasCarga.subcajas.find((x) => x.periodo_id === u.periodo_id); return s ? `<i class="ti ti-cash sat-dc-marca" title="En la caja ${esc(String(s.caja))} · subcaja ${s.numero} (${MESES[s.mes] || s.mes} ${s.anio})" aria-label="En caja chica"></i>` : ''; })()}${verDist(l) ? '<i class="ti ti-arrows-split sat-dc-marca" title="Gasto distribuido en varias cuentas" aria-label="Gasto distribuido en varias cuentas"></i>' : ''}${guardados.has(l.id) ? '<i class="ti ti-list-details sat-dc-marca" title="Con detalle contable editado" aria-label="Con detalle contable editado"></i>' : ''}${l.compra_id ? `<a href="#/compras/facturas-compra/${l.compra_id}" class="sat-enlace">Ver</a>` : ''}</td>
      </tr>${ab ? `<tr class="sat-detalle"><td colspan="2"></td><td colspan="${COLS - 2}">${detalle(l, ed)}</td></tr>` : ''}`;
    }
    // Cajas y subcajas donde quedaron las facturas de la carga (script 586): del documento enlazado o buscadas por NIT, serie y número.
    function bandaCajas(gen) {
      const k = cajasCarga, subs = k.subcajas || [];
      const libre = ctx.admin && !carga.caja_periodo_id && !gen;
      const est = (e) => ({ ABIERTA: 'Abierta', LIQUIDADA: 'Liquidada', CERRADA: 'Cerrada' }[e] || e || '');
      return `<section class="satc-cajas" aria-label="Cajas donde se aplicó la carga">
        <span class="satc-r"><i class="ti ti-cash" aria-hidden="true"></i> Aplicada en</span>
        <div class="satc-cajas-l">${subs.length ? subs.map((s) => `<span class="satc-cj ${s.asignada ? 'asig' : ''}" title="Caja ${esc(String(s.caja))} · ${esc(s.caja_nombre || '')} · subcaja ${s.numero} de ${MESES[s.mes] || s.mes} ${s.anio} (${esc(est(s.estado))})">
            <b>Caja ${esc(String(s.caja))} · ${esc(s.caja_nombre || '')}</b><i>Subcaja ${s.numero} · ${MESES[s.mes] || s.mes} ${s.anio} · ${esc(est(s.estado))}</i><em>${s.facturas} fact. · Q ${fmt.monto(s.total)}</em>
            ${s.asignada ? '<small class="satc-cj-ok"><i class="ti ti-check" aria-hidden="true"></i> De la carga</small>' : libre ? `<button type="button" class="rp-enlace" data-accion="usar-subcaja" data-per="${s.periodo_id}" title="Asignar esta subcaja a la carga">Usar</button>` : ''}</span>`).join('')
          : '<span class="satc-cj-nada">Ninguna factura está en una caja chica.</span>'}</div>
        <span class="satc-cj-res">${k.en_compras ? `<b>${k.en_compras}</b> en compras` : ''}${k.en_compras && k.sin_ubicar ? ' · ' : ''}${k.sin_ubicar ? `<b>${k.sin_ubicar}</b> sin registrar` : ''}${!k.en_compras && !k.sin_ubicar && subs.length ? 'Todas ubicadas' : ''}</span>
      </section>`;
    }
    function diaDe(l) { return l.fecha_emision ? new Date(l.fecha_emision).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; }
    function filaVenta(l) {
      const ab = abiertas.has(l.id), ed = ctx.admin && vigente(l) && !polVig();
      const est = !vigente(l) ? ['anulada', 'Anulada'] : polVig() ? ['definitiva', 'En póliza'] : ['pendiente', 'Pendiente'];
      return `<tr data-l="${l.id}" class="${ab ? 'abierta' : ''} ${vigente(l) ? '' : 'sat-anulada'}">
        <td class="sat-c-sel"></td>
        <td class="sat-c-x"><button type="button" class="icono-boton" data-abrir="${l.id}" aria-expanded="${ab}" aria-label="Ver detalle"><i class="ti ti-chevron-${ab ? 'down' : 'right'}" aria-hidden="true"></i></button></td>
        <td><b>${esc(l.tipo_dte || '')} ${esc(l.serie || '')}</b><small>${esc(l.numero || '')} · ${diaDe(l)}</small></td>
        <td><b title="${esc(l.nombre_receptor || '')}">${esc(l.nombre_receptor || '')}</b><small>NIT ${esc(l.id_receptor || '')}</small></td>
        <td class="num">${l.moneda && l.moneda !== 'GTQ' ? `<small>${esc(l.moneda)}</small>` : ''}${fmt.monto(l.gran_total)}</td>
        <td class="num">${fmt.monto(l.iva)}</td>
        <td class="sat-c-clas">${!vigente(l) ? '<span class="sat-nota">No entra en la póliza</span>' : guardados.has(l.id) ? '<span class="pc-marca aprobada">Editado</span>' : '<span class="sat-nota">Propuesto</span>'}</td>
        <td class="sat-c-est"><span class="pc-marca ${est[0]}" title="${esc(l.resultado || '')}">${est[1]}</span></td>
      </tr>${ab ? `<tr class="sat-detalle"><td colspan="2"></td><td colspan="${COLS - 2}">${detalle(l, ed)}</td></tr>` : ''}`;
    }

    // ---------- Detalle contable de la factura ----------
    const dcLinea = (t) => { const b = t.closest('[data-dc]'), tr = t.closest('tr[data-i]'); return b && tr ? edicion.get(Number(b.dataset.dc))?.lineas[Number(tr.dataset.i)] : null; };
    const copia = (x) => ({ cuenta_id: x.cuenta_id ?? null, centro_id: x.centro_id ?? null, debe: fmt.redondear(Number(x.debe || 0)), haber: fmt.redondear(Number(x.haber || 0)) });
    async function cargarDC(l, propuesta = false) {
      const id = l.id;
      if (!propuesta && !V && l.generado && l.compra_id) {
        edicion.set(id, { origen: 'cargando', lineas: [] });
        const { data, error } = await sb.from('compra_lineas').select('linea, cuenta_id, centro_id, debe, haber').eq('compra_id', l.compra_id).order('linea');
        edicion.set(id, error ? { origen: 'error', lineas: [], msg: window.UI.traducirError(error) } : { origen: 'compra', lineas: (data || []).map(copia) });
      } else if (!propuesta && guardados.has(id)) {
        edicion.set(id, { origen: 'guardado', lineas: guardados.get(id).map(copia) });
      } else if (!vigente(l)) {
        edicion.set(id, { origen: 'propuesta', lineas: [] });
      } else if (falta459) {
        edicion.set(id, { origen: 'error', lineas: [], msg: 'Falta instalar el script 459 (detalle contable de la Carga SAT) en Supabase.' });
      } else {
        edicion.set(id, { origen: 'cargando', lineas: [] });
        refrescarDC(id);
        const { data, error } = await sb.rpc('carga_sat_detalle_propuesto', { p_tipo: TIPO, p_linea: id });
        if (edicion.get(id)?.origen !== 'cargando') return;
        edicion.set(id, error ? { origen: 'error', lineas: [], msg: window.UI.traducirError(error) } : { origen: 'propuesta', lineas: (data || []).map(copia) });
      }
      refrescarDC(id);
    }
    // La propuesta depende de la clasificación y la cuenta de la fila: al cambiarlas se vuelve a pedir (si no se ha editado).
    function invalidarPropuesta(ids) { ids.forEach((id) => { const e = edicion.get(id); if (e && e.origen === 'propuesta' && !e.sucio) edicion.delete(id); }); }
    function refrescarDC(id) {
      const b = ctx.pDet.querySelector(`[data-dc="${id}"]`), l = lineas.find((x) => x.id === id);
      if (b && l) b.outerHTML = bloqueDC(l);
    }
    function sumas(e) {
      const d = fmt.redondear(e.lineas.reduce((t, x) => t + Number(x.debe || 0), 0)), h = fmt.redondear(e.lineas.reduce((t, x) => t + Number(x.haber || 0), 0));
      return { d, h, dif: fmt.redondear(d - h) };
    }
    const centro = (id) => centros.find((x) => x.id === id);
    function bloqueDC(l) {
      const e = edicion.get(l.id);
      const ed = !!(e && ['guardado', 'propuesta'].includes(e.origen) && dcEditable(l));
      const marca = { guardado: ['aprobada', 'Editado'], propuesta: ['pendiente', 'Propuesta del sistema'], compra: ['definitiva', 'De la compra generada'] }[e?.origen];
      let cuerpo;
      if (!e || e.origen === 'cargando') cuerpo = '<p class="sat-nota">Leyendo el detalle contable…</p>';
      else if (e.origen === 'error') cuerpo = `<p class="sat-nota sat-dc-mal"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(e.msg)}</p>`;
      else if (!e.lineas.length && !ed) cuerpo = `<p class="sat-nota">${vigente(l) ? 'Sin detalle contable.' : 'Anulada: no lleva detalle contable.'}</p>`;
      else {
        const s = sumas(e);
        const nombre = (x) => { const c = contable(x.cuenta_id); return c ? esc(c.nombre) : x.cuenta_id ? `Cuenta ${x.cuenta_id}` : (x.debe || x.haber) ? '<span class="sat-dc-mal">Falta la cuenta</span>' : ''; };
        cuerpo = `<table class="sat-dc-t">
          <thead><tr><th class="num">Línea</th><th>Cuenta</th><th>Nombre cuenta</th><th class="num">Débito</th><th class="num">Crédito</th><th>Centro de costo</th>${ed ? '<th></th>' : ''}</tr></thead>
          <tbody>${e.lineas.map((x, i) => ed ? `<tr data-i="${i}">
            <td class="num">${i + 1}</td>
            <td><input list="sat-cuentas" data-dcc="cuenta" value="${esc(contable(x.cuenta_id)?.codigo || '')}" placeholder="Cuenta" aria-label="Cuenta de la línea ${i + 1}"></td>
            <td class="sat-dc-nom">${nombre(x)}</td>
            <td class="num"><input data-dcc="debe" inputmode="decimal" value="${x.debe ? x.debe.toFixed(2) : ''}" aria-label="Débito de la línea ${i + 1}"></td>
            <td class="num"><input data-dcc="haber" inputmode="decimal" value="${x.haber ? x.haber.toFixed(2) : ''}" aria-label="Crédito de la línea ${i + 1}"></td>
            <td><select data-dcc="centro" aria-label="Centro de costo de la línea ${i + 1}"><option value="">—</option>${centros.map((c) => `<option value="${c.id}" ${x.centro_id === c.id ? 'selected' : ''}>${esc(c.codigo)} · ${esc(c.nombre)}</option>`).join('')}</select></td>
            <td><button type="button" class="icono-boton" data-dca="quitar" aria-label="Quitar la línea ${i + 1}" title="Quitar línea"><i class="ti ti-trash" aria-hidden="true"></i></button></td>
          </tr>` : `<tr>
            <td class="num">${i + 1}</td><td>${esc(contable(x.cuenta_id)?.codigo || '')}</td><td class="sat-dc-nom">${nombre(x)}</td>
            <td class="num">${x.debe ? fmt.monto(x.debe) : ''}</td><td class="num">${x.haber ? fmt.monto(x.haber) : ''}</td>
            <td>${x.centro_id ? esc(`${centro(x.centro_id)?.codigo || ''} ${centro(x.centro_id)?.nombre || `Centro ${x.centro_id}`}`) : ''}</td>
          </tr>`).join('')}</tbody>
          <tfoot><tr><td></td><td colspan="2">Total</td><td class="num" data-dct="debe">${fmt.monto(s.d)}</td><td class="num" data-dct="haber">${fmt.monto(s.h)}</td>
            <td colspan="${ed ? 2 : 1}"><span data-dct="dif" class="sat-dc-dif ${s.dif ? 'mal' : 'ok'}">${s.dif ? `Diferencia Q ${fmt.monto(s.dif)}` : 'Cuadra'}</span></td></tr></tfoot>
        </table>`;
      }
      return `<div class="sat-dc" data-dc="${l.id}">
        <div class="sat-dc-cab"><h4>Detalle contable</h4>${marca ? `<span class="pc-marca ${marca[0]}">${marca[1]}</span>` : ''}<span class="sat-dc-sucio" ${e?.sucio ? '' : 'hidden'}>Cambios sin guardar</span>
          ${ed ? `<div class="sat-dc-acc">
            <button type="button" class="boton secundario-sm" data-dca="linea"><i class="ti ti-plus" aria-hidden="true"></i> Línea</button>
            ${e.origen === 'guardado' || e.sucio ? '<button type="button" class="boton secundario-sm" data-dca="propuesta" title="Descarta el detalle editado y usa el que propone el sistema"><i class="ti ti-refresh" aria-hidden="true"></i> Volver a la propuesta</button>' : ''}
            <button type="button" class="boton primario-sm" data-dca="guardar" ${e.sucio ? '' : 'disabled'}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar detalle</button>
          </div>` : ''}</div>
        ${cuerpo}
        <p class="sat-dc-error" role="alert"></p>
      </div>`;
    }
    // Totales y diferencia sin volver a pintar las líneas (para no perder el cursor mientras se escribe).
    function refrescarTotales(id) {
      const b = ctx.pDet.querySelector(`[data-dc="${id}"]`), e = edicion.get(id);
      if (!b || !e) return;
      const s = sumas(e);
      const q = (k) => b.querySelector(`[data-dct="${k}"]`);
      if (q('debe')) q('debe').textContent = fmt.monto(s.d);
      if (q('haber')) q('haber').textContent = fmt.monto(s.h);
      if (q('dif')) { q('dif').textContent = s.dif ? `Diferencia Q ${fmt.monto(s.dif)}` : 'Cuadra'; q('dif').className = `sat-dc-dif ${s.dif ? 'mal' : 'ok'}`; }
      b.querySelector('.sat-dc-sucio').hidden = !e.sucio;
      const g = b.querySelector('[data-dca=guardar]'); if (g) g.disabled = !e.sucio;
    }
    async function guardarDC(l) {
      const e = edicion.get(l.id), b = ctx.pDet.querySelector(`[data-dc="${l.id}"]`);
      const err = b?.querySelector('.sat-dc-error');
      const ls = e.lineas.filter((x) => x.debe || x.haber);
      const sinCta = ls.findIndex((x) => !x.cuenta_id);
      if (sinCta >= 0) { if (err) err.textContent = `Línea ${e.lineas.indexOf(ls[sinCta]) + 1}: falta la cuenta contable.`; return; }
      if (ls.some((x) => x.debe < 0 || x.haber < 0)) { if (err) err.textContent = 'Los montos no pueden ser negativos.'; return; }
      if (!ls.length) { if (err) err.textContent = 'El detalle no tiene montos. Para usar la propuesta del sistema, presiona «Volver a la propuesta».'; return; }
      const { error } = await sb.rpc('carga_sat_guardar_detalle', { p_tipo: TIPO, p_linea: l.id, p_lineas: ls.map((x) => ({ cuenta_id: x.cuenta_id, centro_id: x.centro_id, debe: x.debe, haber: x.haber })) });
      if (error) { if (err) err.textContent = window.UI.traducirError(error); return; }
      const s = sumas({ lineas: ls });
      guardados.set(l.id, ls.map((x, i) => ({ ...copia(x), linea: i + 1 })));
      edicion.set(l.id, { origen: 'guardado', lineas: ls.map(copia) });
      window.FIN.aviso(s.dif ? `Detalle guardado, pero no cuadra (diferencia Q ${fmt.monto(s.dif)}): la factura no se ${V ? 'incluye en la póliza' : 'genera'} hasta que cuadre` : 'Detalle contable guardado');
      pintar();
    }
    async function volverPropuesta(l) {
      if (guardados.has(l.id)) {
        const { error } = await sb.rpc('carga_sat_guardar_detalle', { p_tipo: TIPO, p_linea: l.id, p_lineas: [] });
        if (error) { const err = ctx.pDet.querySelector(`[data-dc="${l.id}"] .sat-dc-error`); if (err) err.textContent = window.UI.traducirError(error); return; }
        guardados.delete(l.id);
      }
      edicion.delete(l.id);
      pintar();
    }

    // Datos con que la carga llegó del sistema anterior (script 569): mes contable, transacción, póliza, usuario y facturas generadas.
    function marcaMigrada() {
      if (carga?.origen_anterior !== 'MIGRADO') return '';
      const d = [carga.mes_contable_anterior && carga.anio_contable_anterior ? `Mes contable ${MESES[carga.mes_contable_anterior] || carga.mes_contable_anterior} ${carga.anio_contable_anterior}` : '',
        carga.transaccion_anterior ? `Transacción ${carga.transaccion_anterior}` : '', carga.poliza_anterior ? `Póliza ${carga.poliza_anterior}` : '',
        carga.facturas_generadas != null ? `Facturas generadas: ${carga.facturas_generadas ? 'sí' : 'no'}` : '',
        carga.usuario_anterior ? `Cargó ${carga.usuario_anterior}${carga.fecha_anterior ? ` el ${String(carga.fecha_anterior).slice(0, 10).split('-').reverse().join('/')}` : ''}` : ''].filter(Boolean);
      return ` <span class="pc-marca satc-mig" title="${esc(['Migrada del sistema anterior', ...d].join(' · '))}"><i class="ti ti-database-import" aria-hidden="true"></i> Migrada${d.length ? ` · ${esc(d.slice(0, 2).join(' · '))}` : ''}</span>`;
    }
    // Cuentas y valores de la distribución a la vista en la fila: la general con el resto de la base y las cuentas 2, 3, 4 y diferencia.
    function colsDist() {
      return `<colgroup><col style="width:28px"><col style="width:26px"><col style="width:8.5%"><col><col style="width:88px"><col style="width:74px"><col style="width:96px"><col style="width:140px">${DIST.map(() => '<col style="width:134px">').join('')}<col style="width:84px"></colgroup>`;
    }
    // Las cinco parejas cuenta / valor de una factura: las guardadas o, si aún no se pasaron (scripts 589 y 590), las del sistema anterior.
    // Si la factura no tiene cuenta general, la cuenta de gasto 1 del sistema anterior es su cuenta contable y no se repite aquí.
    function celdasDist(l) {
      if (conDist(l)) { const sinG = !contable(l.cuenta_id) && !l.cuenta_codigo; return DIST.map(([kc, kv], i) => { const c = contable(l[kc]); if (i === 0 && sinG && c) return { cod: '', nombre: '', val: null, ant: false, comoGeneral: true }; return { cod: c?.codigo || '', nombre: c?.nombre || '', val: l[kv] != null && Number(l[kv]) ? Number(l[kv]) : null, ant: false }; }); }
      const sinGral = !contable(l.cuenta_id) && !l.cuenta_codigo;
      return [1, 2, 3, 4, 5].map((n) => {
        const cod0 = String(l[`cuenta${n}_anterior`] ?? '').trim(), cod = cod0 === '0' ? '' : cod0, v = Number(l[`valor${n}_anterior`] || 0);
        if (n === 1 && sinGral && cod) return { cod: '', nombre: '', val: null, ant: false };
        const c = cod ? contables.find((y) => y.codigo === cod) : null;
        return { cod, nombre: c?.nombre || '', val: v || null, ant: !!(cod || v) };
      });
    }
    // Una celda por cuenta de gasto: código y valor en una línea y, debajo, el nombre de la cuenta.
    function tdDist(l, x, i, ed) {
      const [kc, kv, tc, tv] = DIST[i];
      const tit = x.cod ? `${tc}: ${x.cod}${x.nombre ? ` · ${x.nombre}` : ''}${x.ant ? ' (sistema anterior: ejecuta los scripts 589 y 590)' : ''}` : x.comoGeneral ? `${tc}: es la cuenta general de la factura` : tc;
      const nom = x.cod ? `<small class="satc-dg-n" title="${esc(tit)}">${esc(x.nombre || 'Cuenta no encontrada en el catálogo')}</small>` : '';
      if (!ed || !vigente(l) || x.comoGeneral) return `<td class="satc-dg-s ${x.ant ? 'ant' : ''} ${x.cod || x.val ? '' : 'vacia'}" title="${esc(tit)}"><div class="satc-dg-p"><span>${esc(x.cod)}</span><span class="num">${x.val ? fmt.monto(x.val) : ''}</span></div>${nom}</td>`;
      return `<td class="satc-dg-s ${x.cod || x.val ? '' : 'vacia'}"><div class="satc-dg-p"><input list="sat-cuentas" data-dist="${kc}" value="${esc(x.cod)}" title="${esc(tit)}" aria-label="${esc(tc)}"><input data-dist="${kv}" inputmode="decimal" value="${x.val ? Number(x.val).toFixed(2) : ''}" aria-label="${esc(tv)}"></div>${nom}</td>`;
    }
    function filaDist(l, cc, ga) {
      const lst = distLista(l).filter((x) => !(ga && x.et === '1'));
      if (!lst.length) return '';
      const base = fmt.redondear(Number(l.gran_total || 0) - Number(l.iva || 0));
      const resto = fmt.redondear(base - lst.reduce((t, x) => t + x.val, 0));
      const ant = lst.some((x) => x.ant);
      const chip = (e, c, v, tit, nom) => `<span class="sat-dist-chip ${ant ? 'ant' : ''}" title="${esc(tit)}"><i>${e}</i> ${esc(c || '—')}${nom ? ` <em>${esc(nom)}</em>` : ''} <b>${fmt.monto(v)}</b></span>`;
      return `<div class="sat-dist-fila" title="${ant ? 'Distribución del sistema anterior: ejecuta los scripts 589 y 590 para usarla en la contabilización' : ''}">${resto && !ant ? chip('Gral.', cc?.codigo || l.cuenta_codigo, resto, `Cuenta general: ${cc ? `${cc.codigo} · ${cc.nombre}` : 'sin cuenta'}`, cc?.nombre) : ''}${lst.map((x) => chip(x.et, x.cod, x.val, `${x.tc}: ${x.cod ? `${x.cod}${x.nombre ? ` · ${x.nombre}` : ''}` : 'sin cuenta'}${x.ant ? ' (sistema anterior)' : ''}`, x.nombre || contables.find((y) => y.codigo === x.cod)?.nombre)).join('')}</div>`;
    }
    function bloqueDist(l, ed) {
      const base = fmt.redondear(Number(l.gran_total || 0) - Number(l.iva || 0));
      const rep = fmt.redondear(DIST.reduce((t, [, kv]) => t + Number(l[kv] || 0), 0));
      const gen = contable(l.cuenta_id);
      return `<section class="sat-dist">
        <h4><i class="ti ti-arrows-split" aria-hidden="true"></i> Distribución de los gastos por varias cuentas contables</h4>
        <div class="sat-dist-g">
          ${DIST.map(([kc, kv, tc, tv]) => { const c = contable(l[kc]); return `<div class="sat-dist-par">
            <label class="campo"><span>${tc}</span><input list="sat-cuentas" data-dist="${kc}" value="${esc(c ? c.codigo : '')}" placeholder="Cuenta" title="${esc(c?.nombre || '')}" ${ed ? '' : 'disabled'}></label>
            <label class="campo"><span>${tv}</span><input data-dist="${kv}" inputmode="decimal" value="${l[kv] != null && Number(l[kv]) ? Number(l[kv]).toFixed(2) : ''}" placeholder="0.00" ${ed ? '' : 'disabled'}></label>
          </div>`; }).join('')}
          <div class="sat-dist-resto ${rep > base ? 'mal' : ''}"><span>Cuenta general${gen ? ` · ${esc(gen.codigo)}` : ''}</span><b>Q ${fmt.monto(fmt.redondear(base - rep))}</b><small>Resto de la base Q ${fmt.monto(base)}</small></div>
        </div>
      </section>`;
    }
    function detalle(l, ed) {
      const dato = (t, v) => `<div><span>${t}</span><b>${esc(v == null || v === '' ? '—' : String(v))}</b></div>`;
      const fh = (v) => v ? new Date(v).toLocaleString('es-GT', { timeZone: 'America/Guatemala' }) : '';
      const esp = ESPECIALES.filter(([k]) => Number(l[k]));
      const extras = Object.entries(l.extras || {}).filter(([, v]) => v !== null && v !== '');
      return `<div class="sat-det">
        ${distActiva(l) ? bloqueDist(l, ed) : ''}
        ${bloqueDC(l)}
        <div class="sat-det-g"><h4>Documento</h4>${dato('Autorización', l.numero_autorizacion)}${dato('Emisión', fh(l.fecha_emision))}${dato('Tipo', l.tipo_dte)}${dato('Estado', l.estado)}${dato('Anulada', l.anulada ? `Sí ${fh(l.fecha_anulacion)}` : 'No')}${dato('Moneda', l.moneda)}</div>
        <div class="sat-det-g"><h4>Emisor</h4>${dato('Clasificación emisor', l.clasificacion_emisor)}${dato('Exportación', l.exportacion)}${dato('Ubicación temporal', l.ubicacion_temporal)}${dato('Establecimiento', `${l.codigo_establecimiento || ''} ${l.nombre_establecimiento || ''}`.trim())}</div>
        <div class="sat-det-g"><h4>Receptor y certificador</h4>${dato('Receptor', `${l.id_receptor || ''} ${l.nombre_receptor || ''}`.trim())}${dato('Certificador', `${l.nit_certificador || ''} ${l.nombre_certificador || ''}`.trim())}</div>
        <div class="sat-det-g"><h4>Impuestos especiales</h4>${esp.length ? esp.map(([k, t]) => dato(t, fmt.monto(l[k]))).join('') : '<p class="sat-nota">Sin impuestos especiales.</p>'}</div>
        ${extras.length ? `<div class="sat-det-g"><h4>Otras columnas</h4>${extras.map(([k, v]) => dato(k, v)).join('')}</div>` : ''}
        <label class="campo sat-obs"><span>Observaciones</span><input data-c="observaciones" value="${esc(l.observaciones || '')}" maxlength="300" placeholder="Descripción de la ${V ? 'venta' : 'compra'}" ${ed ? '' : 'disabled'}></label>
        ${l.resultado ? `<p class="sat-resultado"><i class="ti ti-info-circle" aria-hidden="true"></i> ${esc(l.resultado)}</p>` : ''}
      </div>`;
    }

    // ---------- Archivo ----------
    async function subir(file) {
      const error = ctx.pDet.querySelector('.tk-error');
      error.textContent = '';
      let datos;
      try { datos = await leerArchivo(file); } catch (e) { error.textContent = e.message; return; }
      if (!datos.lineas.length) { error.textContent = 'El archivo no trae facturas debajo de los encabezados.'; return; }
      const faltan = FALTAN(datos);
      if (faltan.length) { error.textContent = `Al archivo le faltan columnas de la SAT: ${faltan.join(', ')}.`; return; }
      // Carga nueva a caja chica en una empresa con transacciones por sucursal: primero la sucursal y la transacción.
      const cg = !V && !carga ? borrador : null;
      if (cg && !(cg.anio_contable && cg.mes_contable)) { error.textContent = 'Indica el mes y año al que corresponde la carga antes de cargar el archivo.'; return; }
      if (cg && cg._destino === 'CAJA' && (cg.sucursal == null || !cg.transaccion_id)) { error.textContent = cg.sucursal != null && !txsDe(cg.sucursal).length ? `La sucursal ${cg.sucursal} no tiene transacciones: asígnale su número de sucursal a las transacciones en Contabilidad › Objetos contables › Transacciones.` : 'Indica la sucursal y la transacción de la carga antes de cargar el archivo.'; return; }
      ocupado = true; pintar();
      try {
        const r = await guardar(sb, { org: ctx.sel.org, loc: ctx.sel.loc, archivo: file.name, datos, cajaPeriodo: !V ? (carga ? (!lineas.length ? carga.caja_periodo_id : null) : borrador.caja_periodo_id || null) : null, tipo: TIPO, cuentas: contables,
          extra: !V && !carga ? { anio_contable: borrador.anio_contable ?? null, mes_contable: borrador.mes_contable ?? null, ...(borrador._destino === 'CAJA' ? { sucursal: borrador.sucursal ?? null, transaccion_id: borrador.transaccion_id ?? null } : {}) } : {} });
        // Una carga vacía anterior (todas sus facturas pasaron a esta) se quita.
        if (carga && carga.id !== r.id && !lineas.length) await sb.from('cargas_sat').delete().eq('id', carga.id);
        ocupado = false;
        filtro = 'TODAS'; buscar = '';
        window.FIN.aviso(`${r.filas} facturas cargadas${r.previas ? ` (${r.previas} ya estaban y se actualizaron)` : ''}`);
        await cargarLocalidad(r.id);
      } catch (e) {
        ocupado = false; pintar();
        ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(e);
      }
    }

    // ---------- Cambios en las filas ----------
    async function guardarLinea(l, cambios, mismoNit) {
      const { error } = await sb.from(TABLA).update(cambios).eq('id', l.id);
      if (error) { ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(error); return; }
      Object.assign(l, cambios);
      if (!('observaciones' in cambios)) invalidarPropuesta([l.id]);
      if (mismoNit && !V) {
        const k = Object.keys(cambios)[0];
        const otras = lineas.filter((x) => x !== l && !x.generado && vigente(x) && x.nit_emisor && x.nit_emisor === l.nit_emisor && !x[k]);
        if (otras.length) {
          const r = await sb.from('carga_sat_lineas').update(cambios).in('id', otras.map((x) => x.id));
          if (!r.error) { otras.forEach((x) => Object.assign(x, cambios)); invalidarPropuesta(otras.map((x) => x.id)); window.FIN.aviso(`También se aplicó a ${otras.length} factura${otras.length === 1 ? '' : 's'} más de ${l.nombre_emisor || 'ese NIT'}`); }
        }
      }
      pintar();
    }

    // Asigna la clasificación y/o la cuenta elegidas en la barra a todas las facturas marcadas.
    async function aplicarMasiva() {
      const error = ctx.pDet.querySelector('.tk-error');
      const cambios = {};
      if (masClas) cambios.clasificacion_id = Number(masClas);
      if (masCta.trim()) {
        const { v, c } = cuentaDe(masCta);
        if (!c) { error.textContent = `La cuenta ${v} no es una cuenta de movimiento del catálogo de la empresa.`; return; }
        cambios.cuenta_id = c.id; cambios.cuenta_codigo = c.codigo;
      }
      const ls = lineas.filter((l) => marcadas.has(l.id) && editable(l));
      if (!ls.length || !Object.keys(cambios).length) return;
      ocupado = true; pintar();
      for (let i = 0; i < ls.length; i += 200) {
        const parte = ls.slice(i, i + 200);
        const r = await sb.from('carga_sat_lineas').update(cambios).in('id', parte.map((x) => x.id));
        if (r.error) { ocupado = false; pintar(); ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(r.error); return; }
        parte.forEach((x) => Object.assign(x, cambios));
        invalidarPropuesta(parte.map((x) => x.id));
      }
      ocupado = false; marcadas = new Set(); masClas = ''; masCta = '';
      window.FIN.aviso(`Se aplicó a ${ls.length} factura${ls.length === 1 ? '' : 's'}`);
      pintar();
    }

    cont.addEventListener('change', async (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { filtro = 'TODAS'; buscar = ''; return cargarLocalidad(); }
      const t = e.target;
      if (t.dataset.dcc === 'cuenta' || t.dataset.dcc === 'centro') {
        const b = t.closest('[data-dc]'), x = dcLinea(t);
        if (!x) return;
        const err = b.querySelector('.sat-dc-error'); err.textContent = '';
        if (t.dataset.dcc === 'centro') x.centro_id = t.value ? Number(t.value) : null;
        else {
          const { v, c } = cuentaDe(t.value);
          x.cuenta_id = c ? c.id : null;
          t.value = c ? c.codigo : v;
          const nom = t.closest('tr').querySelector('.sat-dc-nom');
          nom.innerHTML = c ? esc(c.nombre) : v ? '<span class="sat-dc-mal">No es una cuenta de movimiento</span>' : '';
          if (v && !c) err.textContent = `La cuenta ${v} no es una cuenta de movimiento del catálogo de la empresa.`;
        }
        edicion.get(Number(b.dataset.dc)).sucio = true;
        return refrescarTotales(Number(b.dataset.dc));
      }
      if (t.dataset.dcc) return;
      if (t.dataset.dist) {
        const trd = t.closest('tr[data-l]') || t.closest('tr.sat-detalle')?.previousElementSibling;
        const ld = trd && lineas.find((x) => x.id === Number(trd.dataset.l));
        if (!ld) return;
        const err = ctx.pDet.querySelector('.tk-error'); err.textContent = '';
        const k = t.dataset.dist;
        let val;
        if (k.endsWith('_id')) {
          const { v, c } = cuentaDe(t.value);
          if (v && !c) {
            // Solo cuentas de movimiento del catálogo de la empresa de la carga: se rechaza y se devuelve la cuenta que tenía.
            const msg = `La cuenta ${v} no existe como cuenta de movimiento en el catálogo de la empresa ${ctx.localidad(ctx.sel.loc)?.codigo || ''}`.trim() + '.';
            err.textContent = msg; const prev = contable(ld[k]); t.value = prev ? prev.codigo : '';
            t.classList.add('satc-invalida'); t.title = msg; t.setAttribute('aria-invalid', 'true'); t.closest('td')?.setAttribute('data-error', msg);
            setTimeout(() => { t.classList.remove('satc-invalida'); t.removeAttribute('aria-invalid'); t.closest('td')?.removeAttribute('data-error'); }, 4000);
            t.focus(); t.select?.(); return;
          }
          val = c ? c.id : null;
        } else {
          const n = t.value.trim() === '' ? null : Number(t.value.replace(/,/g, ''));
          if (n != null && (!Number.isFinite(n) || (n < 0 && k !== 'valor_diferencia'))) { err.textContent = k === 'valor_diferencia' ? 'Escribe un número.' : 'Escribe un valor mayor o igual a cero.'; t.focus(); return; }
          val = n == null ? null : fmt.redondear(n);
          const base = fmt.redondear(Number(ld.gran_total || 0) - Number(ld.iva || 0));
          const rep = fmt.redondear(DIST.reduce((s, [, kv]) => s + (kv === k ? Number(val || 0) : Number(ld[kv] || 0)), 0));
          if (rep > base) { err.textContent = `La distribución (Q ${fmt.monto(rep)}) pasa de la base de la factura (Q ${fmt.monto(base)}).`; t.value = ld[k] != null && Number(ld[k]) ? Number(ld[k]).toFixed(2) : ''; t.focus(); return; }
        }
        const r = await sb.from(TABLA).update({ [k]: val }).eq('id', ld.id);
        if (r.error) { err.textContent = /cuenta1_id|valor1/.test(r.error.message) && /column|columna|schema/i.test(r.error.message) ? 'Falta ejecutar en Supabase el script 590_carga_sat_cuenta_gasto_1.sql.' : /cuenta2_id|valor2|cuenta3_id|valor3|cuenta4_id|valor4|diferencia/.test(r.error.message) && /column|columna|schema/i.test(r.error.message) ? 'Falta ejecutar en Supabase el script 583_carga_sat_varias_cuentas.sql.' : window.UI.traducirError(r.error); return; }
        ld[k] = val; invalidarPropuesta([ld.id]); return pintar();
      }
      if (t.matches('[data-accion=fecha-poliza]')) { fechaPoliza = t.value; return; }
      if (t.matches('[data-accion=archivo]')) { const f = t.files?.[0]; if (f) subir(f); return; }
      if (t.matches('[data-accion=carga]')) return abrir(cargas.find((x) => x.id === Number(t.value)) || null);
      if (t.name === 'sat-destino' && !V && !carga) { const ma = { anio_contable: borrador.anio_contable, mes_contable: borrador.mes_contable }; borrador = t.value === 'COMPRAS' ? ma : { ...borrador, _destino: 'CAJA' }; if (t.value === 'COMPRAS') periodos = []; return pintar(); }
      if (t.name === 'sat-destino' && carga) {
        if (t.value === 'COMPRAS') {
          const r = await sb.from('cargas_sat').update({ caja_periodo_id: null }).eq('id', carga.id);
          if (r.error) { ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(r.error); return; }
          carga.caja_periodo_id = null; carga._destino = null; periodos = [];
        } else carga._destino = 'CAJA';
        return pintar();
      }
      if (t.matches('[data-accion=mes-anio]') && !V) {
        const [a, m] = (t.value || '').split('-').map(Number);
        const v = a && m ? { anio_contable: a, mes_contable: m } : { anio_contable: null, mes_contable: null };
        if (!carga) { Object.assign(borrador, v); return; }
        const r = await sb.from('cargas_sat').update(v).eq('id', carga.id);
        if (r.error) { ctx.pDet.querySelector('.tk-error').textContent = /mes_contable|anio_contable/.test(r.error.message) ? 'Falta ejecutar en Supabase el script 588_carga_sat_mes_anio.sql.' : window.UI.traducirError(r.error); return; }
        Object.assign(carga, v); return;
      }
      if (t.matches('[data-accion=sucursal]') && !V) {
        const n = t.value ? Number(t.value) : null;
        if (n != null && (!Number.isInteger(n) || n < 1)) { ctx.pDet.querySelector('.tk-error').textContent = 'La sucursal debe ser un número entero mayor que cero (1, 2, 3…).'; t.focus(); return; }
        ctx.pDet.querySelector('.tk-error').textContent = '';
        // Si la sucursal tiene una sola transacción, queda elegida.
        const cg = carga || borrador;
        const deSuc = n != null ? txsDe(n) : [];
        const tx = deSuc.some((x) => x.id === cg.transaccion_id) ? cg.transaccion_id : deSuc.length === 1 ? deSuc[0].id : null;
        const aviso = n != null && !deSuc.length ? `La sucursal ${n} no tiene transacciones: asígnale su número de sucursal a las transacciones en Contabilidad › Objetos contables › Transacciones.` : '';
        if (!carga) { borrador.sucursal = n; borrador.transaccion_id = tx; pintar(); ctx.pDet.querySelector('.tk-error').textContent = aviso; return; }
        const r = await sb.from('cargas_sat').update({ sucursal: n, transaccion_id: tx }).eq('id', carga.id);
        if (r.error) { ctx.pDet.querySelector('.tk-error').textContent = /sucursal|transaccion_id/.test(r.error.message) ? 'Falta ejecutar en Supabase el script 582_carga_sat_sucursal_transaccion.sql.' : window.UI.traducirError(r.error); return; }
        carga.sucursal = n; carga.transaccion_id = tx; return pintar();
      }
      if (t.matches('[data-accion=transaccion]') && !V) {
        const id = t.value ? Number(t.value) : null;
        if (!carga) { borrador.transaccion_id = id; return pintar(); }
        const r = await sb.from('cargas_sat').update({ transaccion_id: id }).eq('id', carga.id);
        if (r.error) { ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(r.error); return; }
        carga.transaccion_id = id; return pintar();
      }
      if (t.matches('[data-accion=caja]') && !V) { const cg = carga || borrador; if (!carga) borrador.caja_periodo_id = null; cg._caja = t.value; await leerPeriodos(Number(t.value) || null); return pintar(); }
      if (t.matches('[data-accion=subcaja]') && !V) {
        const id = t.value ? Number(t.value) : null;
        if (!carga) { borrador.caja_periodo_id = id; return pintar(); }
        const r = await sb.from('cargas_sat').update({ caja_periodo_id: id }).eq('id', carga.id);
        if (r.error) { ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(r.error); return; }
        carga.caja_periodo_id = id; return pintar();
      }
      if (t.matches('[data-marcar]')) {
        if (t.dataset.marcar === 'todas') { const ids = visibles().filter(editable).map((x) => x.id); if (t.checked) ids.forEach((id) => marcadas.add(id)); else ids.forEach((id) => marcadas.delete(id)); }
        else if (t.checked) marcadas.add(Number(t.dataset.marcar)); else marcadas.delete(Number(t.dataset.marcar));
        return pintar();
      }
      if (t.dataset.masiva === 'clas') { masClas = t.value; return pintar(); }
      if (t.dataset.masiva === 'cta') { masCta = t.value; return pintar(); }
      const tr = t.closest('tr[data-l]') || t.closest('tr.sat-detalle')?.previousElementSibling;
      const l = tr && lineas.find((x) => x.id === Number(tr.dataset.l));
      if (!l || !t.dataset.c) return;
      if (t.dataset.c === 'clasificacion_id') return guardarLinea(l, { clasificacion_id: t.value ? Number(t.value) : null }, !!t.value);
      if (t.dataset.c === 'observaciones') return guardarLinea(l, { observaciones: t.value.trim() || null }, false);
      if (t.dataset.c === 'cuenta') {
        const v = t.value.includes(' — ') ? t.value.slice(t.value.lastIndexOf(' — ') + 3).trim() : t.value.trim();
        if (!v) return guardarLinea(l, { cuenta_id: null, cuenta_codigo: null }, false);
        const c = contables.find((x) => x.codigo === v) || contables.find((x) => x.codigo.replace(/\./g, '') === v.replace(/\./g, ''));
        if (!c) {
          const msg = `La cuenta ${v} no existe como cuenta de movimiento en el catálogo de la empresa ${ctx.localidad(ctx.sel.loc)?.codigo || ''}`.trim() + '.';
          const prev = contable(l.cuenta_id); t.value = prev ? prev.codigo : l.cuenta_codigo || '';
          ctx.pDet.querySelector('.tk-error').textContent = msg; t.classList.add('satc-invalida'); t.title = msg; t.setAttribute('aria-invalid', 'true');
          setTimeout(() => { t.classList.remove('satc-invalida'); t.removeAttribute('aria-invalid'); }, 4000);
          t.focus(); t.select?.(); return;
        }
        ctx.pDet.querySelector('.tk-error').textContent = '';
        return guardarLinea(l, { cuenta_id: c.id, cuenta_codigo: c.codigo }, true);
      }
    });
    cont.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.dcc === 'debe' || t.dataset.dcc === 'haber') {
        const b = t.closest('[data-dc]'), x = dcLinea(t);
        if (!x) return;
        const otro = t.dataset.dcc === 'debe' ? 'haber' : 'debe';
        x[t.dataset.dcc] = fmt.redondear(numero(t.value));
        // Una línea lleva débito o crédito: al escribir uno se borra el otro.
        if (x[t.dataset.dcc] && x[otro]) { x[otro] = 0; const o = t.closest('tr').querySelector(`[data-dcc=${otro}]`); if (o) o.value = ''; }
        edicion.get(Number(b.dataset.dc)).sucio = true;
        return refrescarTotales(Number(b.dataset.dc));
      }
      if (!e.target.matches('[data-accion=buscar]')) return;
      buscar = e.target.value;
      const pos = e.target.selectionStart;
      pintar();
      const b = ctx.pDet.querySelector('[data-accion=buscar]'); if (b) { b.focus(); b.setSelectionRange(pos, pos); }
    });
    cont.addEventListener('click', async (e) => {
      const ab = e.target.closest('[data-abrir]');
      if (ab) { const id = Number(ab.dataset.abrir); if (abiertas.has(id)) abiertas.delete(id); else abiertas.add(id); return pintar(); }
      const dca = e.target.closest('[data-dca]');
      if (dca && !dca.disabled) {
        const b = dca.closest('[data-dc]'), id = Number(b.dataset.dc), l = lineas.find((x) => x.id === id), ed = edicion.get(id);
        if (!l || !ed) return;
        if (dca.dataset.dca === 'guardar') return guardarDC(l);
        if (dca.dataset.dca === 'propuesta') return volverPropuesta(l);
        if (dca.dataset.dca === 'linea') {
          // La línea nueva lleva la diferencia que falta para cuadrar.
          const s = sumas(ed);
          ed.lineas.push({ cuenta_id: null, centro_id: null, debe: s.dif < 0 ? -s.dif : 0, haber: s.dif > 0 ? s.dif : 0 });
        }
        if (dca.dataset.dca === 'quitar') ed.lineas.splice(Number(dca.closest('tr').dataset.i), 1);
        ed.sucio = true;
        refrescarDC(id);
        if (dca.dataset.dca === 'linea') ctx.pDet.querySelector(`[data-dc="${id}"] tbody tr:last-child [data-dcc=cuenta]`)?.focus();
        return;
      }
      const fl = e.target.closest('[data-filtro]');
      if (fl) { filtro = fl.dataset.filtro; return pintar(); }
      const b = e.target.closest('[data-accion]');
      if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
      const error = ctx.pDet.querySelector('.tk-error');
      if (b.dataset.accion === 'limpiar-marcas') { marcadas = new Set(); return pintar(); }
      if (b.dataset.accion === 'aplicar-masiva') return aplicarMasiva();
      if (b.dataset.accion === 'usar-subcaja' && carga) {
        const id = Number(b.dataset.per);
        const r = await sb.from('cargas_sat').update({ caja_periodo_id: id }).eq('id', carga.id);
        if (r.error) { ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(r.error); return; }
        window.FIN.aviso('Subcaja asignada a la carga: al generar, las facturas que ya están en ella solo se enlazan');
        return cargarLocalidad(carga.id);
      }
      if (b.dataset.accion === 'nueva') { carga = null; lineas = []; periodos = []; cajasCarga = null; await nuevoBorrador(); return pintar(); }
      if (b.dataset.accion === 'reversar-carga') {
        if (!confirm(`¿Quitar la carga ${carga.numero} con sus ${lineas.length} facturas? Las compras no se tocan.`)) return;
        const r = await sb.from('cargas_sat').delete().eq('id', carga.id);
        if (r.error) { error.textContent = window.UI.traducirError(r.error); return; }
        window.FIN.aviso(`Carga ${carga.numero} reversada`);
        return cargarLocalidad();
      }
      if (b.dataset.accion === 'generar-poliza' || b.dataset.accion === 'reversar-poliza') {
        const gen = b.dataset.accion === 'generar-poliza';
        const fecha = fechaPoliza || finMes() || null;
        const sinGuardar = [...edicion.values()].filter((x) => x.sucio).length;
        if (!confirm(gen ? `¿Generar la póliza de la carga ${carga.numero} con fecha ${fecha || 'de hoy'}?${sinGuardar ? ` Hay ${sinGuardar} detalle(s) con cambios sin guardar: no se toman en cuenta.` : ''}` : `¿Reversar la póliza de la carga ${carga.numero}? La partida queda anulada.`)) return;
        ocupado = true; pintar();
        const { data, error: er } = gen ? await sb.rpc('generar_poliza_ventas_sat', { p_carga: carga.id, p_fecha: fecha }) : await sb.rpc('reversar_poliza_ventas_sat', { p_carga: carga.id });
        ocupado = false;
        if (er) { pintar(); ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(er); return; }
        window.FIN.aviso(gen ? `Póliza PD ${data.mes}-${data.numero} de ${data.anio} generada con ${data.facturas} facturas` : `Póliza PD ${data.mes}-${data.numero} reversada`);
        return cargarLocalidad(carga.id);
      }
      if (b.dataset.accion === 'generar' || b.dataset.accion === 'reversar') {
        const gen = b.dataset.accion === 'generar';
        const per = periodos.find((x) => x.id === carga.caja_periodo_id);
        if (gen && carga.caja_periodo_id && txs.some((x) => x.sucursal != null) && !carga.transaccion_id) { ctx.pDet.querySelector('.tk-error').textContent = 'Indica la sucursal y la transacción de la carga antes de generar las facturas.'; return; }
        if (!confirm(gen ? `¿Generar las facturas pendientes y clasificadas ${per ? `en la subcaja ${per.numero}` : 'como compras'}?` : '¿Reversar las facturas generadas por esta carga? Se quitan las compras o documentos de caja que no tengan partida, pagos ni liquidación.')) return;
        ocupado = true; pintar();
        const { data, error: er } = await sb.rpc(gen ? 'generar_facturas_sat' : 'reversar_facturas_sat', { p_carga: carga.id });
        ocupado = false;
        if (er) { pintar(); ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(er); return; }
        window.FIN.aviso(gen ? `${data.generadas} generadas${data.enlazadas ? `, ${data.enlazadas} ya existían` : ''}${data.omitidas ? `, ${data.omitidas} omitidas` : ''}${data.errores ? `, ${data.errores} con error` : ''}` : `${data.reversadas} reversadas${data.quedan ? `, ${data.quedan} no se pudieron reversar` : ''}`);
        if ((gen && (data.errores || data.omitidas)) || (!gen && data.quedan)) filtro = gen ? 'AVISOS' : 'GENERADAS';
        return cargarLocalidad(carga.id);
      }
    });
    iniciar();
  };
})();
