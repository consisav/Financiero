// Integraciones SAT · Procesos · Facturas SAT · Obtener Facturas Compras y Obtener Facturas Ventas.
//   Trae de la SAT las facturas recibidas (compras) o emitidas (ventas) del NIT de la empresa (Datos del emisor) y un mes:
//   1 Descarga guiada: abre la Agencia Virtual (el usuario entra con su usuario y clave de la SAT, que no se guardan aquí),
//     indica qué consultar y con qué fechas, y recibe el archivo descargado (.xlsx, .xls o .csv). Antes de guardar valida
//     que el NIT receptor sea el de la empresa, que las fechas sean del mes y cuáles ya estaban cargadas (no se duplican).
//   2 Descarga en línea por el web service del certificador (COFIDI): pendiente del manual; el botón queda deshabilitado.
//   Las facturas se guardan igual que en Compras › Carga Facturas SAT (cargas_sat y carga_sat_lineas; las de ventas en
//   carga_sat_ventas_lineas con tipo_carga VENTAS, script 380/398) y cada una muestra su estado en el sistema: compra o venta
//   registrada, ya cargada, nueva o anulada. PDF y Excel.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const PORTAL_SAT = 'https://portal.sat.gob.gt/portal/';
  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  // propio: columna del archivo con el NIT de la empresa; otro / otroNombre: la contraparte (proveedor o cliente).
  const TIPOS = {
    COMPRAS: { id: 'obtener-facturas-sat', titulo: 'Obtener Facturas Compras', icono: 'ti-cloud-download', tabla: 'carga_sat_lineas', consulta: 'Recibidos',
      propio: 'id_receptor', propioTxt: 'NIT receptor', otro: 'nit_emisor', otroNombre: 'nombre_emisor', otroTxt: 'Emisor', otroNitTxt: 'NIT emisor', contrapartes: 'proveedores',
      enSistema: 'Ya en compras', nueva: 'Nueva · sin registrar', sinTxt: 'Sin registrar', ir: ['#/compras/carga-facturas-sat', 'Generar compras en Carga Facturas SAT'], cargas: '#/compras/carga-facturas-sat',
      alimenta: 'DTE recibidos, Conciliación fiscal, Operaciones SAT y el Libro de compras', archivo: 'facturas_compras_sat', rep: 'Facturas de compras obtenidas de la SAT' },
    VENTAS: { id: 'obtener-facturas-ventas-sat', titulo: 'Obtener Facturas Ventas', icono: 'ti-cloud-upload', tabla: 'carga_sat_ventas_lineas', consulta: 'Emitidos',
      propio: 'nit_emisor', propioTxt: 'NIT emisor', otro: 'id_receptor', otroNombre: 'nombre_receptor', otroTxt: 'Cliente', otroNitTxt: 'NIT cliente', contrapartes: 'clientes',
      enSistema: 'Ya en ventas', nueva: 'Nueva · no está en ventas', sinTxt: 'No están en ventas', ir: ['#/facturacion/facturas-fel-anteriores', 'Ver Facturas FEL anteriores'], cargas: '#/facturacion/facturas-fel-anteriores',
      alimenta: 'Facturas FEL anteriores y la comparación con las ventas del sistema', archivo: 'facturas_ventas_sat', rep: 'Facturas de ventas obtenidas de la SAT' }
  };
  const estados = (T) => ({
    REGISTRADA: ['ok', 'ti-circle-check', T.enSistema],
    NUEVA: ['az', 'ti-sparkles', T.nueva],
    CARGADA: ['am', 'ti-refresh', 'Ya cargada · sin registrar'],
    ANULADA: ['ro', 'ti-ban', 'Anulada']
  });
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const nitN = (s) => String(s || '').toUpperCase().replace(/[^0-9K]/g, '');
  const dos = (n) => String(n).padStart(2, '0');
  const ultimo = (a, m) => new Date(a, m, 0).getDate();
  const diaLocal = (v) => (!v ? '' : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }));
  const ddmm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
  const clave = (nit, serie, numero) => `${nitN(nit)}|${String(serie || '').toUpperCase().trim()}|${String(numero || '').trim().replace(/^0+/, '')}`;
  const anulada = (l) => !!l.anulada || !!l.fecha_anulacion || /ANULAD/i.test(String(l.estado || ''));

  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await hacer().range(i, i + 999);
      if (error) throw error;
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }

  function pantalla(cont, T) {
    const ESTADOS = estados(T), ventas = T === TIPOS.VENTAS;
    const ctx = montar(cont, { titulo: T.titulo, icono: T.icono, clase: 'bk-movimientos bm-solo sf-obtener', grupo: 'Integraciones SAT · Procesos' });
    const pv = window.PROV.usar(ctx, cont, () => pintar(), { si: () => !ventas });
    const { sb } = ctx;
    const hoy = new Date();
    const previo = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); // por omisión, el mes anterior (el que se declara)
    const f = { anio: previo.getFullYear(), mes: previo.getMonth() + 1, ver: 'TODAS' };
    let nit = '', cui = '', emisor = '', guardadas = [], archivo = null, filas = [], pasos = { abrir: false, fechas: false }, ocupado = false, cargado = '', revertir = null, dispo = null;
    const desde = () => `${f.anio}-${dos(f.mes)}-01`;
    const hasta = () => `${f.anio}-${dos(f.mes)}-${dos(ultimo(f.anio, f.mes))}`;
    const periodo = () => `${MES[f.mes - 1]} ${f.anio}`;
    const empresaTxt = () => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };

    // La pantalla ocupa justo el alto que queda en la ventana: la página no se desplaza; solo el detalle de facturas.
    function ajustarAlto() {
      const e = cont.querySelector('.sf-obtener'); if (!e || !e.isConnected) return;
      const vista = document.getElementById('vista');
      const abajo = vista ? parseFloat(getComputedStyle(vista).paddingBottom) || 0 : 0;
      const top = e.getBoundingClientRect().top + window.scrollY;
      e.style.height = `${Math.max(320, Math.floor(window.innerHeight - top - abajo - 2))}px`;
    }
    const alCambiarTamano = () => { if (!cont.isConnected) return window.removeEventListener('resize', alCambiarTamano); ajustarAlto(); };
    window.addEventListener('resize', alCambiarTamano);

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }

    function pintarFiltros() {
      ctx.filtros(`
        <label class="campo sf-nit"><span>${T.propioTxt} (Datos del emisor)</span><input readonly value="${esc(nit || 'Sin registrar')}" title="Se toma de Integraciones SAT › Catálogos › Datos del emisor"></label>
        ${ventas ? '' : `<div class="campo sf-ultimo"><span>Último mes cargado</span><div data-ultimo>${ultimoHtml()}</div></div>`}
        <label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2019" max="${hoy.getFullYear()}"></label>
        <label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`,
        `${ventas ? '' : `<div class="sf-ultimo sf-ultimo-movil"><small>Último mes cargado</small><div data-ultimo>${ultimoHtml()}</div></div>`}<a class="boton secundario-sm" href="${T.cargas}"><i class="ti ti-history" aria-hidden="true"></i> Cargas anteriores</a>`);
    }

    // Encabezado de compras: último mes con facturas de la SAT cargadas; un clic lo abre.
    function ultimoHtml() {
      const d = dispo?.llave === `${ctx.sel.loc}` && dispo.lista ? dispo : null, u = d?.meses[0];
      if (!d) return '<button type="button" disabled>…</button>';
      return u ? `<button type="button" data-ir-mes="${u.mes}" title="Ver las facturas del último mes cargado"><i class="ti ti-calendar-check" aria-hidden="true"></i><span><b>${mesTxt(u.mes)}</b> ${u.n} ${u.n === 1 ? 'factura' : 'facturas'}</span></button>`
        : '<button type="button" disabled><i class="ti ti-calendar-off" aria-hidden="true"></i><span>Sin facturas cargadas</span></button>';
    }
    const pintarUltimo = () => cont.querySelectorAll('[data-ultimo]').forEach((e) => { e.innerHTML = ultimoHtml(); });

    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', T.icono); return; }
      const [em, lo] = await Promise.all([
        sb.from('sat_emisores').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle(),
        sb.from('localidades').select('nit, razon_social, nombre_comercial').eq('id', ctx.sel.loc).maybeSingle()
      ]);
      nit = em.data?.nit || lo.data?.nit || '';
      cui = nitN(em.data?.cui);
      emisor = em.data?.nombre_emisor || lo.data?.razon_social || lo.data?.nombre_comercial || '';
      dispo = null;
      // Grupo 8: la consulta se abre en el último mes cargado de cada empresa.
      if (!ventas && /^8-/.test(ctx.localidad(ctx.sel.loc)?.codigo || '')) {
        await buscarDisponibles();
        const u = dispo?.meses[0]?.mes;
        if (u) { f.anio = Number(u.slice(0, 4)); f.mes = Number(u.slice(5)); }
      }
      pintarFiltros();
      await consultar(true);
    }

    // Facturas del mes ya guardadas y las compras que les corresponden (por autorización o por NIT, serie y número).
    async function consultar(conservar = false) {
      const llave = `${ctx.sel.loc}|${desde()}`;
      if (llave !== cargado || archivo) { detSel = null; detCache.clear(); }
      if (llave === cargado && !archivo) return pintar();
      if (!cargado && conservar !== true) dispo = null;
      ctx.pDet.innerHTML = '<p class="vacio">Leyendo las facturas del período…</p>';
      try {
        guardadas = await leerTodo(() => sb.from(T.tabla).select('id, carga_id, fecha_emision, numero_autorizacion, tipo_dte, serie, numero, nit_emisor, nombre_emisor, id_receptor, nombre_receptor, moneda, gran_total, iva, anulada, fecha_anulacion, estado, compra_id, caja_documento_id, generado')
          .eq('localidad_id', ctx.sel.loc).gte('fecha_emision', `${desde()}T00:00:00-06:00`).lte('fecha_emision', `${hasta()}T23:59:59-06:00`).order('fecha_emision').order('id'));
        cargado = llave;
      } catch (e) {
        ctx.pDet.innerHTML = `<p class="vacio">${/carga_sat|permission/.test(e.message || '') ? (ventas ? 'Falta ejecutar en Supabase el script 398 (permisos de las facturas de ventas de la SAT).' : 'Falta instalar la carga de facturas SAT en Supabase.') : esc(window.UI.traducirError(e))}</p>`;
        return;
      }
      if (!archivo) filas = await clasificar(guardadas, new Map(guardadas.map((x) => [x.numero_autorizacion, x])));
      pintar();
      if (!ventas || (!filas.length && !archivo)) buscarDisponibles();
    }

    // Mes vacío: dice en qué meses (o en qué empresas del grupo) sí hay facturas guardadas, script 811.
    async function buscarDisponibles() {
      const llave = `${ctx.sel.loc}`;
      if (dispo?.llave === llave) return;
      dispo = { llave, meses: [], empresas: [], lista: false };
      const d = dispo, { data, error } = await sb.rpc('sat_facturas_disponibles', { p_loc: ctx.sel.loc, p_tipo: ventas ? 'VENTAS' : 'COMPRAS' });
      if (dispo !== d) return;
      if (error) { dispo = null; return; }
      d.meses = data?.meses || []; d.empresas = (data?.empresas || []).filter((x) => ctx.localidad(x.id)); d.lista = true;
      pintarUltimo();
      if (!filas.length && !archivo && !ctx.pDet.querySelector('.vacio') && cont.isConnected) pintar();
    }
    const mesTxt = (m) => `${MES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
    function vacioHtml() {
      const d = dispo?.lista ? dispo : null;
      const ir = (m, loc, tit, sub) => `<button type="button" class="sf-tab" data-ir-mes="${m}"${loc ? ` data-ir-loc="${loc}"` : ''}>${esc(tit)} <b>${sub}</b></button>`;
      const ayuda = !d ? '' : d.meses.length
        ? `<div class="sf-donde"><b>Esta empresa sí tiene facturas guardadas en:</b><div class="sf-tabs">${d.meses.map((x) => ir(x.mes, '', mesTxt(x.mes), x.n)).join('')}</div></div>`
        : `<div class="sf-donde"><b>Esta empresa no tiene facturas de la SAT guardadas en ningún mes.</b>${d.empresas.length ? `<span>En su grupo sí tienen, hasta el mes indicado:</span><div class="sf-tabs">${d.empresas.map((x) => { const e = ctx.localidad(x.id); return ir(x.hasta, x.id, `${e.codigo} · ${e.nombre_comercial}`, mesTxt(x.hasta)); }).join('')}</div>` : ''}</div>`;
      return `<div class="tk-vacio${d ? ' sf-vacio' : ''}"><i class="ti ti-cloud-download" aria-hidden="true"></i>No hay facturas de ${esc(periodo())}. Sigue los tres pasos para obtenerlas de la SAT.${ayuda}</div>`;
    }

    // Estado de cada factura en el sistema.
    async function clasificar(ls, previas) {
      return ventas ? clasificarVentas(ls, previas) : clasificarCompras(ls, previas);
    }
    // Ventas: la factura o la nota de venta del sistema con la misma autorización (o la misma serie y número de DTE).
    async function clasificarVentas(ls, previas) {
      const auts = [...new Set(ls.map((x) => String(x.numero_autorizacion || '').toUpperCase()).filter(Boolean))];
      const porAut = new Map(), porNum = new Map();
      for (const [tabla, nombre] of [['facturas_venta', 'Factura'], ['notas_venta', 'Nota']]) {
        for (let i = 0; i < auts.length; i += 150) {
          const parte = auts.slice(i, i + 150);
          const { data } = await sb.from(tabla).select('id, numero, serie, numero_dte, autorizacion').eq('localidad_id', ctx.sel.loc).in('autorizacion', [...parte, ...parte.map((a) => a.toLowerCase())]);
          (data || []).forEach((v) => { const x = { ...v, nombre, tabla }; porAut.set(String(v.autorizacion || '').toUpperCase(), x); porNum.set(`${String(v.serie || '').toUpperCase()}|${String(v.numero_dte || '').replace(/^0+/, '')}`, x); });
        }
      }
      return ls.map((l) => {
        const pr = previas.get(l.numero_autorizacion);
        const v = porAut.get(String(l.numero_autorizacion || '').toUpperCase()) || porNum.get(`${String(l.serie || '').toUpperCase()}|${String(l.numero || '').replace(/^0+/, '')}`);
        const est = anulada(l) ? 'ANULADA' : v ? 'REGISTRADA' : pr ? 'CARGADA' : 'NUEVA';
        return { ...l, est, ref: v ? `${v.nombre} ${v.numero}` : '', ventaId: v?.id || null, ventaTabla: v?.tabla || '', fecha: diaLocal(l.fecha_emision) };
      });
    }
    async function clasificarCompras(ls, previas) {
      const nits = [...new Set(ls.map((x) => nitN(x.nit_emisor)).filter(Boolean))];
      const compras = new Map();
      for (let i = 0; i < nits.length; i += 150) {
        const { data } = await sb.from('compras_saldo').select('id, numero, serie, documento, nit').eq('localidad_id', ctx.sel.loc).in('nit', nits.slice(i, i + 150).flatMap((n) => [n, n.length > 1 ? `${n.slice(0, -1)}-${n.slice(-1)}` : n]));
        (data || []).forEach((c) => compras.set(clave(c.nit, c.serie, c.documento), c));
      }
      const idsCompra = new Map([...compras.values()].map((c) => [c.id, c]));
      return ls.map((l) => {
        const pr = previas.get(l.numero_autorizacion);
        const compra = idsCompra.get(pr?.compra_id || l.compra_id) || compras.get(clave(l.nit_emisor, l.serie, l.numero));
        const registrada = compra || pr?.compra_id || pr?.caja_documento_id || pr?.generado || l.compra_id || l.caja_documento_id || l.generado;
        const est = anulada(l) ? 'ANULADA' : registrada ? 'REGISTRADA' : pr ? 'CARGADA' : 'NUEVA';
        const ref = compra ? `Compra ${compra.numero}` : (pr?.caja_documento_id || l.caja_documento_id) ? 'Caja chica' : registrada ? 'Registrada' : '';
        return { ...l, est, ref, compraId: compra?.id || pr?.compra_id || l.compra_id || null, fecha: diaLocal(l.fecha_emision) };
      });
    }

    async function recibir(file) {
      const err = ctx.pDet.querySelector('.tk-error'); if (err) err.textContent = '';
      if (!window.CARGA_SAT) return window.FIN.aviso('No se pudo cargar el lector de archivos de la SAT');
      ocupado = true; pintar();
      try {
        const datos = await window.CARGA_SAT.leerArchivo(file);
        if (!datos.lineas.length) throw new Error('El archivo no trae facturas debajo de los encabezados.');
        const faltan = window.CARGA_SAT.faltan(datos);
        if (faltan.length) throw new Error(`Al archivo le faltan columnas de la SAT: ${faltan.join(', ')}.`);
        // Las que ya estaban guardadas (de este u otro mes) se buscan por autorización.
        const auts = datos.lineas.map((x) => x.numero_autorizacion);
        const previas = new Map();
        for (let i = 0; i < auts.length; i += 300) {
          const { data } = await sb.from(T.tabla).select('numero_autorizacion, compra_id, caja_documento_id, generado').eq('localidad_id', ctx.sel.loc).in('numero_autorizacion', auts.slice(i, i + 300));
          (data || []).forEach((x) => previas.set(x.numero_autorizacion, x));
        }
        const ls = await clasificar(datos.lineas, previas);
        const receptores = [...new Set(datos.lineas.map((x) => nitN(x[T.propio])).filter(Boolean))];
        const fuera = ls.filter((x) => x.fecha && (x.fecha < desde() || x.fecha > hasta())).length;
        archivo = { nombre: file.name, datos, previas: previas.size, receptores, fuera, conReceptor: datos.columnas.has(T.propio) };
        filas = ls; f.ver = 'TODAS';
      } catch (e) {
        archivo = null;
        ocupado = false; pintar();
        ctx.pDet.querySelector('.tk-error').textContent = e.message || window.UI.traducirError(e);
        return;
      }
      ocupado = false; pintar();
    }

    // Validaciones del archivo: el NIT receptor distinto bloquea el guardado; fechas fuera del mes solo advierten.
    // Guarda el CUI (DPI) del propietario en Datos del emisor y vuelve a validar el archivo.
    async function registrarCui(dpi, caja) {
      const err = caja?.querySelector('.modal-error');
      const { data: ya, error: e1 } = await sb.from('sat_emisores').select('id').eq('localidad_id', ctx.sel.loc).maybeSingle();
      const r = e1 ? { error: e1 } : ya
        ? await sb.from('sat_emisores').update({ cui: dpi }).eq('id', ya.id)
        : await sb.from('sat_emisores').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, nit: nitN(nit), nombre_emisor: String(emisor || '').toUpperCase(), cui: dpi });
      if (r.error) {
        if (err) err.textContent = /cui/i.test(r.error.message) ? 'Falta ejecutar en Supabase el script 401_sat_emisores_cui.sql; después vuelve a intentarlo.' : window.UI.traducirError(r.error);
        return;
      }
      cui = dpi; window.FIN.aviso(`CUI ${dpi} registrado en Datos del emisor`); pintar();
    }

    function validacion() {
      if (!archivo) return null;
      const propio = nitN(nit);
      // El receptor puede venir con el NIT o, en personas individuales, con el CUI (DPI) registrado en Datos del emisor.
      const otros = archivo.receptores.filter((r) => r !== propio && !(cui && r === cui));
      const conCui = !!cui && archivo.receptores.includes(cui);
      const v = [['ok', 'ti-file-check', `${archivo.nombre} · ${archivo.datos.lineas.length} filas`]];
      if (!propio) v.push(['ro', 'ti-id-off', 'La empresa no tiene NIT en Datos del emisor']);
      else if (!archivo.conReceptor) v.push(['am', 'ti-id', 'El archivo no trae el NIT del receptor: verifica que sea de esta empresa']);
      else if (otros.length) {
        const dpi = otros.find((r) => /^\d{13}$/.test(r));
        v.push(['ro', 'ti-id-off', dpi && !cui
          ? `El ${ventas ? 'emisor' : 'receptor'} viene con un CUI (DPI) ${dpi}, no con el NIT ${nit}. Si es el DPI del propietario, regístralo en Integraciones SAT › Datos del emisor y vuelve a cargar el archivo`
          : `El archivo es de otro ${ventas ? 'emisor' : 'receptor'} (${otros.slice(0, 2).join(', ')}): no corresponde al NIT ${nit}${cui ? ` ni al CUI ${cui}` : ''}`]);
      } else v.push(['ok', 'ti-id', `${T.propioTxt} coincide (${nit}${conCui ? ` · CUI ${cui}` : ''})`]);
      v.push(archivo.fuera ? ['am', 'ti-calendar-exclamation', `${archivo.fuera} facturas fuera de ${periodo()}: se guardan en su propio mes`] : ['ok', 'ti-calendar-check', `Fechas dentro de ${periodo()}`]);
      if (archivo.previas) v.push(['am', 'ti-copy', `${archivo.previas} ya estaban cargadas: se actualizan, no se duplican`]);
      const bloquea = !propio || (archivo.conReceptor && otros.length > 0);
      // Un solo receptor con CUI (DPI) sin registrar: se ofrece registrarlo como el del propietario.
      const soloDpi = !ventas && !cui && otros.length === 1 && /^\d{13}$/.test(otros[0]) ? otros[0] : '';
      return { v, bloquea, soloDpi };
    }

    // Moneda de la factura: quetzales (GTQ o sin moneda) o dólares (cualquier otra, normalmente USD).
    const enDolares = (x) => { const m = String(x.moneda || '').trim().toUpperCase(); return !!m && m !== 'GTQ' && m !== 'Q'; };
    const sumaM = (ls, d, c) => ls.reduce((t, x) => t + (enDolares(x) === d ? Number(x[c] || 0) : 0), 0);
    // Columnas Total Q, IVA Q, Total US$ e IVA US$: cada factura llena solo las de su moneda.
    const montosM = (x) => (enDolares(x) ? [null, null, r2(x.gran_total), r2(x.iva)] : [r2(x.gran_total), r2(x.iva), null, null]);
    const COLS_M = [{ titulo: 'Total Q', ancho: 14, tipo: 'monto' }, { titulo: 'IVA Q', ancho: 12, tipo: 'monto' }, { titulo: 'Total US$', ancho: 14, tipo: 'monto' }, { titulo: 'IVA US$', ancho: 12, tipo: 'monto' }];
    // ---------- Detalle de una factura (panel a la derecha) ----------
    let detSel = null, detTab = null, xmlOcupado = false; const detCache = new Map();
    // Adjunta XML de la FEL (uno, varios o un .zip): guarda los artículos en extras.productos de la factura con la misma autorización.
    async function adjuntarXml(files) {
      if (!files.length || xmlOcupado) return;
      if (!window.CARGA_XML_FEL) return window.FIN.aviso('No se pudo cargar el lector de XML de la FEL');
      xmlOcupado = true; const as0 = cont.querySelector('.sf-det'); if (as0) as0.innerHTML = detHtml();
      let leidos = [];
      try { leidos = await window.CARGA_XML_FEL.leerArchivos([...files]); } catch (e) { leidos = []; window.FIN.aviso(e.message || 'No se pudieron leer los XML'); }
      const porAut = new Map(filas.filter((x) => x.id).map((x) => [String(x.numero_autorizacion || '').toUpperCase(), x]));
      const docs = leidos.filter((x) => !x.error && !x.anulacion && (x.items || []).length);
      const ok = [], fuera = [];
      docs.forEach((x) => { const fl = porAut.get(String(x.numero_autorizacion || '').toUpperCase()); if (fl) ok.push([fl, x]); else fuera.push(x); });
      let hechos = 0, error = '';
      if (ok.length) {
        const ext = new Map();
        for (let i = 0; i < ok.length; i += 200) {
          const { data } = await sb.from(T.tabla).select('id, extras').in('id', ok.slice(i, i + 200).map(([fl]) => fl.id));
          (data || []).forEach((r) => { let e = r.extras; if (typeof e === 'string') { try { e = JSON.parse(e); } catch { e = {}; } } ext.set(r.id, e && typeof e === 'object' ? e : {}); });
        }
        for (const [fl, x] of ok) {
          const { error: er } = await sb.from(T.tabla).update({ extras: { ...(ext.get(fl.id) || {}), productos: x.items, archivo_xml: x.archivo } }).eq('id', fl.id);
          if (er) { error = window.UI.traducirError(er); break; }
          hechos++; detCache.delete(fl.numero_autorizacion);
        }
      }
      xmlOcupado = false;
      const malos = leidos.length - docs.length;
      window.FIN.aviso(error ? `No se pudieron guardar los artículos: ${error}` : [`${hechos} ${hechos === 1 ? 'factura con sus artículos' : 'facturas con sus artículos'}`, fuera.length ? `${fuera.length} XML de facturas que no están en ${periodo()}` : '', malos ? `${malos} archivos sin artículos o no válidos` : ''].filter(Boolean).join(' · '));
      detTab = 'items';
      const sel = filas.find((x) => x.numero_autorizacion === detSel);
      const as = cont.querySelector('.sf-det'); if (as) as.innerHTML = detHtml();
      if (sel) cargarDetalle(sel);
    }
    const ESPECIALES = [['petroleo', 'Petróleo'], ['turismo_hospedaje', 'Turismo hospedaje'], ['turismo_pasaje', 'Turismo pasaje'], ['timbre_prensa', 'Timbre de prensa'], ['bomberos', 'Bomberos'], ['tasa_municipal', 'Tasa municipal'], ['bebidas_alcohol', 'Bebidas alcohólicas'], ['bebidas_no_alcohol', 'Bebidas no alcohólicas'], ['tabaco', 'Tabaco'], ['cemento', 'Cemento'], ['tarifa_portuaria', 'Tarifa portuaria']];
    const conCuenta = (r) => ({ cod: r.cuentas?.codigo || '', nom: r.cuentas?.nombre || (r.cuenta_id ? `Cuenta ${r.cuenta_id}` : ''), debe: Number(r.debe || 0), haber: Number(r.haber || 0) });
    async function cargarDetalle(x) {
      if (!x) return;
      const k = x.numero_autorizacion; if (detCache.has(k)) return;
      detCache.set(k, null);
      const d = { f: x, items: [], reg: null, cont: [], contOrigen: '', aviso: '' };
      try {
        if (x.id) { const { data } = await sb.from(T.tabla).select('*').eq('id', x.id).maybeSingle(); if (data) d.f = { ...x, ...data }; }
        const fl = d.f;
        if (!ventas && x.compraId) {
          d.reg = { t: x.ref || 'Compra', ic: 'ti-shopping-cart', sub: 'Artículos de la compra' };
          const [it, cl] = await Promise.all([
            sb.from('compra_items').select('linea, descripcion, cantidad, costo_total').eq('compra_id', x.compraId).order('linea'),
            sb.from('compra_lineas').select('linea, cuenta_id, debe, haber, cuentas(codigo, nombre)').eq('compra_id', x.compraId).order('linea')]);
          d.items = (it.data || []).map((r) => ({ d: r.descripcion, c: r.cantidad, v: r.costo_total }));
          if ((cl.data || []).length) { d.cont = cl.data.map(conCuenta); d.contOrigen = 'Partida de la compra registrada'; }
        } else if (!ventas && fl.caja_documento_id) {
          const { data: cd } = await sb.from('caja_documentos').select('serie, documento, fecha, justificacion, total, iva').eq('id', fl.caja_documento_id).maybeSingle();
          d.reg = { t: 'Caja chica', ic: 'ti-cash-register', sub: cd ? `Documento ${[cd.serie, cd.documento].filter(Boolean).join(' ')}${cd.fecha ? ` · ${ddmm(cd.fecha)}` : ''}` : '', nota: cd?.justificacion || '' };
        } else if (ventas && x.ventaId) {
          const [tl, col] = x.ventaTabla === 'notas_venta' ? ['nota_venta_lineas', 'nota_id'] : ['factura_venta_lineas', 'factura_id'];
          d.reg = { t: x.ref, ic: 'ti-file-invoice', sub: 'Líneas del documento de venta' };
          const { data } = await sb.from(tl).select('linea, descripcion, cantidad, total').eq(col, x.ventaId).order('linea');
          d.items = (data || []).map((r) => ({ d: r.descripcion, c: r.cantidad, v: r.total }));
        } else if (x.est === 'REGISTRADA') d.reg = { t: x.ref || 'Registrada', ic: 'ti-circle-check', sub: '' };
        let ex = fl.extras; if (typeof ex === 'string') { try { ex = JSON.parse(ex); } catch { ex = null; } }
        const prod = Array.isArray(ex?.productos) ? ex.productos : [];
        if (prod.length) { d.items = prod.map((r) => ({ d: r.descripcion, c: r.cantidad, v: r.total, pu: r.precio_unitario, t: r.tipo, m: r.medida })); d.itemsOrigen = 'Del XML de la factura'; }
        else if (d.items.length) d.itemsOrigen = ventas ? 'Del documento de venta' : 'De la compra registrada';
        if (!d.cont.length && fl.id && !anulada(fl)) {
          const g = await sb.from('carga_sat_detalle').select('linea, cuenta_id, debe, haber, cuentas(codigo, nombre)').eq(ventas ? 'venta_linea_id' : 'compra_linea_id', fl.id).order('linea');
          if (g.error) d.aviso = /carga_sat_detalle/.test(g.error.message || '') ? 'Falta ejecutar en Supabase el script 459 (detalle contable de la Carga SAT).' : window.UI.traducirError(g.error);
          else if ((g.data || []).length) { d.cont = g.data.map(conCuenta); d.contOrigen = 'Editado en Carga Facturas SAT'; }
          else {
            const pr = await sb.rpc('carga_sat_detalle_propuesto', { p_tipo: ventas ? 'VENTAS' : 'COMPRAS', p_linea: fl.id });
            if (pr.error) d.aviso = window.UI.traducirError(pr.error);
            else {
              const ls = Array.isArray(pr.data) ? pr.data : [];
              const ids = [...new Set(ls.map((r) => r.cuenta_id).filter(Boolean))];
              const { data: cs } = ids.length ? await sb.from('cuentas').select('id, codigo, nombre').in('id', ids) : { data: [] };
              const mc = new Map((cs || []).map((c) => [c.id, c]));
              d.cont = ls.map((r) => conCuenta({ ...r, cuentas: mc.get(r.cuenta_id) })); d.contOrigen = 'Propuesta del sistema';
            }
          }
        }
      } catch (e) { d.aviso = window.UI.traducirError(e); }
      detCache.set(k, d);
      const as = cont.querySelector('.sf-det'); if (detSel === k && as) as.innerHTML = detHtml();
    }
    function detHtml() {
      const x = filas.find((r) => r.numero_autorizacion === detSel); if (!x) return '';
      const d = detCache.get(detSel), fl = d?.f || x, sim = enDolares(fl) ? 'US$' : 'Q';
      const fh = (v) => (v ? new Date(v).toLocaleString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'short', timeStyle: 'short' }) : '');
      const dato = (t, v, ancho) => (v == null || v === '' ? '' : `<div class="sf-d-r ${ancho ? 'sf-d-ancho' : ''}"><span>${esc(t)}</span><b title="${esc(String(v))}">${esc(String(v))}</b></div>`);
      const [c, i, t] = ESTADOS[x.est];
      const esp = ESPECIALES.filter(([k]) => Number(fl[k]));
      const base = Number(fl.gran_total || 0) - Number(fl.iva || 0) - esp.reduce((a, [k]) => a + Number(fl[k] || 0), 0);
      const reg = !d ? 'Leyendo…' : d.reg ? [d.reg.t, d.reg.ic === 'ti-cash-register' ? d.reg.sub : ''].filter(Boolean).join(' · ') : anulada(fl) ? 'Anulada' : 'Sin registrar';
      const tot = (tt, v) => `<div><span>${esc(tt)}</span><b>${sim} ${fmt.monto(v)}</b></div>`;
      // Bloque B: pestañas de detalle contable y artículos (abre en la que tenga datos).
      const nI = d ? d.items.length : 0, nC = d ? d.cont.length : 0;
      const tab = detTab || (nI ? 'items' : 'cont');
      const pest = (k, tt, n, ic) => `<button type="button" class="sf-d-tab ${tab === k ? 'on' : ''}" data-det-tab="${k}"><i class="ti ${ic}" aria-hidden="true"></i> ${tt} <small>${d ? n : '…'}</small></button>`;
      const sumD = d ? d.cont.reduce((a, r) => a + r.debe, 0) : 0, sumH = d ? d.cont.reduce((a, r) => a + r.haber, 0) : 0;
      let cuerpo;
      if (!d) cuerpo = '<p class="sf-d-nota">Leyendo el detalle…</p>';
      else if (tab === 'cont') {
        cuerpo = d.aviso ? `<p class="sf-d-nota sf-d-mal">${esc(d.aviso)}</p>`
          : !nC ? `<p class="sf-d-nota">${anulada(fl) ? 'Anulada: no lleva detalle contable.' : fl.id ? 'Sin detalle contable.' : 'Se calcula al guardar las facturas.'}</p>`
          : `<table class="sf-d-t"><thead><tr><th class="sf-d-num">#</th><th>Cuenta</th><th class="n">Débito</th><th class="n">Crédito</th></tr></thead><tbody>${d.cont.map((r, j) => `<tr><td class="sf-d-num">${j + 1}</td>${r.cod || r.nom ? `<td title="${esc(`${r.cod} ${r.nom}`)}"><b>${esc(r.cod)}</b> ${esc(r.nom)}</td>` : `<td class="sf-d-sin" title="La transacción del proveedor o de Parámetros de compras no tiene esta cuenta"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Sin cuenta: revisa la transacción</td>`}<td class="n">${r.debe ? fmt.monto(r.debe) : ''}</td><td class="n">${r.haber ? fmt.monto(r.haber) : ''}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td></td><td>Sumas${Math.abs(sumD - sumH) > 0.004 ? ' <span class="sf-d-mal">· no cuadra</span>' : ''}</td><td class="n">${fmt.monto(sumD)}</td><td class="n">${fmt.monto(sumH)}</td></tr></tfoot></table>`;
      } else {
        cuerpo = !nI ? `<div class="sf-d-vacio"><i class="ti ti-file-code" aria-hidden="true"></i><p>${d.reg?.ic === 'ti-cash-register' ? `Documento de caja chica${d.reg.nota ? `: ${esc(d.reg.nota)}` : ''}.<br>` : ''}El archivo de la SAT no trae los artículos. Adjunta el <b>XML de la factura</b> (el que envía el proveedor o se descarga del certificador) para verlos aquí.</p>${ctx.admin && fl.id ? '<label class="boton secundario-sm"><input type="file" accept=".xml,.zip" multiple hidden data-det-xml><i class="ti ti-upload" aria-hidden="true"></i> Adjuntar XML</label><small>Puedes elegir varios XML o un .zip del mes: cada uno se asigna a su factura.</small>' : ''}</div>`
          : `<table class="sf-d-t sf-d-art"><thead><tr><th class="sf-d-num">#</th><th>Descripción</th><th class="n">Cant.</th><th class="n">P. unit.</th><th class="n">Total</th></tr></thead><tbody>${d.items.map((r, j) => `<tr><td class="sf-d-num">${j + 1}</td><td title="${esc([r.t, r.d, r.m].filter(Boolean).join(' · '))}">${r.t ? `<span class="sf-d-bs">${r.t === 'Servicio' ? 'S' : 'B'}</span>` : ''}${esc(r.d || '')}</td><td class="n">${fmt.monto(r.c)}</td><td class="n">${r.pu != null ? fmt.monto(r.pu) : r.c ? fmt.monto(Number(r.v || 0) / Number(r.c)) : ''}</td><td class="n">${fmt.monto(r.v)}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td></td><td>Total${Math.abs(d.items.reduce((a, r) => a + Number(r.v || 0), 0) - Number(fl.gran_total || 0)) > 0.05 && d.itemsOrigen === 'Del XML de la factura' ? ' <span class="sf-d-mal">· no cuadra con el gran total</span>' : ''}</td><td></td><td></td><td class="n">${fmt.monto(d.items.reduce((a, r) => a + Number(r.v || 0), 0))}</td></tr></tfoot></table>`;
      }
      return `<div class="sf-d-cab"><div><h4>${esc(fl.tipo_dte || '')} ${esc([fl.serie, fl.numero].filter(Boolean).join(' · '))}</h4>
          <p title="${esc(fl[T.otroNombre] || '')}">${esc(fl[T.otroNombre] || '')}${fl[T.otro] ? ` · NIT ${esc(fl[T.otro])}` : ''}</p></div>
          <button type="button" class="sf-d-x" data-accion="det-cerrar" aria-label="Cerrar el detalle"><i class="ti ti-x" aria-hidden="true"></i></button></div>
        <section class="sf-d-blq sf-d-a"><h5><i class="ti ti-file-certificate" aria-hidden="true"></i> Registro de la factura <span class="sf-d-est">${chip(c, i, x.est === 'REGISTRADA' && x.ref ? x.ref : t)}<span class="sf-d-mon ${enDolares(fl) ? 'd' : 'q'}">${esc(fl.moneda || 'GTQ')}</span></span></h5>
          <div class="sf-d-grid">${dato('Emisión', fh(fl.fecha_emision) || ddmm(x.fecha))}${dato('Estado SAT', fl.estado)}
            ${dato('Establecimiento', [fl.codigo_establecimiento, fl.nombre_establecimiento].filter(Boolean).join(' · '))}${dato('Certificador', fl.nombre_certificador || fl.nit_certificador)}
            ${ventas ? dato('Emisor', fl.nit_emisor) : dato('Receptor', fl.id_receptor)}${dato('Registro', reg)}
            ${anulada(fl) ? dato('Anulación', fh(fl.fecha_anulacion) || 'Sí') : ''}${esp.map(([k, n]) => dato(n, `${sim} ${fmt.monto(fl[k])}`)).join('')}
            ${dato('Autorización', fl.numero_autorizacion, true)}${fl.observaciones ? dato('Observaciones', fl.observaciones, true) : ''}</div>
          <div class="sf-d-tot ${enDolares(fl) ? 'd' : 'q'}">${tot('Gran total', fl.gran_total)}${tot('IVA', fl.iva)}${tot(esp.length ? 'Base (sin IVA ni especiales)' : 'Base', base)}</div></section>
        <section class="sf-d-blq sf-d-b"><h5><i class="ti ti-list-details" aria-hidden="true"></i> Detalle de la factura ${tab === 'cont' && d?.contOrigen ? `<small>${esc(d.contOrigen)}</small>` : tab === 'items' && d?.itemsOrigen ? `<small>${esc(d.itemsOrigen)}</small>` : ''}</h5>
          <div class="sf-d-tabs">${pest('cont', 'Detalle contable', nC, 'ti-book-2')}${pest('items', ventas ? 'Líneas' : 'Artículos', nI, 'ti-package')}${ctx.admin && fl.id ? `<label class="sf-d-xml ${xmlOcupado ? 'ocupado' : ''}" title="Adjunta el XML de la factura (o varios XML o un .zip del período) para ver sus artículos"><input type="file" accept=".xml,.zip" multiple hidden data-det-xml><i class="ti ${xmlOcupado ? 'ti-loader-2' : 'ti-file-code'}" aria-hidden="true"></i> Adjuntar XML</label>` : ''}</div>
          <div class="sf-d-lista">${cuerpo}</div></section>`;
    }
    function resumen(ls) {
      const vig = ls.filter((x) => x.est !== 'ANULADA');
      const c = (e) => ls.filter((x) => x.est === e);
      const sin = ls.filter((x) => x.est === 'NUEVA' || x.est === 'CARGADA');
      return { total: ls.length, prov: new Set(ls.map((x) => nitN(x[T.otro]))).size, nuevas: c('NUEVA').length, reg: c('REGISTRADA').length, sin: sin.length, sinQ: sumaM(sin, false, 'gran_total'), sinD: sumaM(sin, true, 'gran_total'), anu: c('ANULADA').length,
        totalQ: sumaM(vig, false, 'gran_total'), iva: sumaM(vig, false, 'iva'), totalD: sumaM(vig, true, 'gran_total'), ivaD: sumaM(vig, true, 'iva'), nD: vig.filter(enDolares).length, nQ: vig.length - vig.filter(enDolares).length };
    }
    const visibles = () => filas.filter(pv.pasa).filter((x) => f.ver === 'TODAS' || (f.ver === 'SIN' ? ['NUEVA', 'CARGADA'].includes(x.est) : x.est === f.ver));
    const chip = (cls, ic, t) => `<span class="sf-chip ${cls}"><i class="ti ${ic}" aria-hidden="true"></i> ${esc(t)}</span>`;
    // Detalle de los totales: sus facturas, con los valores de cada moneda en su columna; las registradas abren su compra o venta.
    const DET_M = [['$Total Q', (x) => !enDolares(x)], ['$IVA Q', (x) => !enDolares(x)], ['$Total US$', enDolares], ['$IVA US$', enDolares]];
    const lista = (titulo, xs) => {
      const ks = [0, 1, 2, 3].filter((i) => xs.some(DET_M[i][1])), D = window.DETALLE.doc;
      return window.CONTA.detTabla(titulo, ['Fecha', 'Tipo', 'Documento', T.otroNitTxt, T.otroTxt, 'Estado', ...ks.map((i) => DET_M[i][0])], xs.map((x) => ({
        valores: [ddmm(x.fecha), x.tipo_dte || '', [x.serie, x.numero].filter(Boolean).join(' · '), x[T.otro] || '', x[T.otroNombre] || '', ESTADOS[x.est][2], ...ks.map((i) => montosM(x)[i] ?? '')],
        det: x.compraId ? D.compra(x.compraId) : x.ventaId ? (x.ventaTabla === 'notas_venta' ? D.notaVenta(x.ventaId) : D.venta(x.ventaId)) : null })), { sub: periodo() });
    };
    const kpi = (cls, ic, t, v, s, det) => `<div class="sf-kpi ${cls}"${window.DETALLE.attr(det)}><small><i class="ti ${ic}" aria-hidden="true"></i> ${esc(t)}</small><b>${esc(v)}</b><em>${esc(s)}</em></div>`;
    const pctTxt = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '0 %');

    function pintar() {
      if (detSel && !filas.some((x) => x.numero_autorizacion === detSel)) detSel = null;
      const val = validacion();
      const suyas = filas.filter(pv.pasa), R = resumen(suyas), dF = (titulo, si) => { const xs = suyas.filter(si); return xs.length ? lista(titulo, xs) : null; };
      const ls = visibles();
      const fechasTxt = `${ddmm(desde())} al ${ddmm(hasta())}`;
      const paso = (n, hecho, titulo, cuerpo) => `<div class="sf-paso ${hecho ? 'hecho' : ''}"><span class="sf-n">${hecho ? '<i class="ti ti-check" aria-hidden="true"></i>' : n}</span><b>${titulo}</b>${cuerpo}</div>`;
      // Con facturas guardadas (y sin archivo en revisión) los pasos van en una sola barra y los totales en una franja,
      // para dejar el mayor alto posible al detalle de facturas.
      const compacto = !archivo && !val && (guardadas.length > 0 || !!(dispo?.lista && (dispo.meses.length || dispo.empresas.length)));
      const barra = () => `<div class="sf-barra">
          <span class="sf-barra-t"><i class="ti ti-route" aria-hidden="true"></i> Descarga guiada</span>
          <a class="sf-pill ${pasos.abrir ? 'hecho' : ''}" href="${PORTAL_SAT}" target="_blank" rel="noopener" data-accion="abrir" title="Abre el portal de la SAT en otra pestaña: entra a la Agencia Virtual con tu usuario y clave (no se guardan aquí)."><span class="sf-n">${pasos.abrir ? '<i class="ti ti-check" aria-hidden="true"></i>' : 1}</span> Abrir Agencia Virtual <i class="ti ti-external-link" aria-hidden="true"></i></a>
          <button type="button" class="sf-pill ${pasos.fechas ? 'hecho' : ''}" data-accion="fechas" title="Consulta de DTE › ${T.consulta}: copia las fechas del período para descargar el Excel o CSV."><span class="sf-n">${pasos.fechas ? '<i class="ti ti-check" aria-hidden="true"></i>' : 2}</span> Copiar fechas <small>${fechasTxt}</small></button>
          <label class="sf-pill sf-drop sf-drop-mini ${ocupado ? 'ocupado' : ''}" title="Sube o arrastra aquí el archivo descargado (.xlsx, .xls o .csv)"><input type="file" accept=".xlsx,.xls,.csv" hidden data-archivo><span class="sf-n">3</span> ${ocupado ? 'Leyendo el archivo…' : 'Subir archivo'} <i class="ti ${ocupado ? 'ti-loader-2' : 'ti-file-upload'}" aria-hidden="true"></i></label>
          <span class="sf-barra-esp"></span>
          <button type="button" class="sf-pill" disabled title="Descarga en línea por medio del certificador COFIDI: se activa al recibir el manual del web service."><i class="ti ti-cloud-download" aria-hidden="true"></i> Descargar de la SAT <small>COFIDI · próximamente</small></button>
        </div>`;
      const tab = (k, t, n) => `<button type="button" class="sf-tab ${f.ver === k ? 'on' : ''}" data-ver="${k}">${t} <b>${n}</b></button>`;
      ctx.pDet.innerHTML = `<div class="bm-form sf-form ${revertir ? 'sf-con-revertir' : ''}">
        <p class="tk-error"></p>
        ${!nit ? `<p class="pr-guia"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Registra el NIT de la empresa en Integraciones SAT › Catálogos › <a href="#/sat/sat-emisor">Datos del emisor</a>: con él se valida que el archivo sea de esta empresa.</p>` : ''}
        ${compacto ? barra() : `<div class="sf-vias">
          <section class="sf-via">
            <h3><i class="ti ti-route" aria-hidden="true"></i> Descarga guiada desde la Agencia Virtual</h3>
            <p class="sf-sub">La aplicación ya sabe el NIT${emisor ? ` (${esc(emisor)})` : ''} y el período; tú entras con tu usuario de la SAT.</p>
            <div class="sf-pasos">
              ${paso(1, pasos.abrir || !!archivo, 'Abrir la consulta de la SAT', `<span>Se abre el portal de la SAT en otra pestaña: entra a la Agencia Virtual con tu usuario y clave (no se guardan aquí).</span><a class="boton secundario-sm" href="${PORTAL_SAT}" target="_blank" rel="noopener" data-accion="abrir"><i class="ti ti-external-link" aria-hidden="true"></i> Abrir Agencia Virtual</a>`)}
              ${paso(2, pasos.fechas || !!archivo, `Descargar DTE ${T.consulta.toLowerCase()}`, `<span>Consulta de DTE › <b>${T.consulta}</b>, del <b>${fechasTxt}</b>, y descarga el resultado en Excel o CSV.</span><button type="button" class="boton secundario-sm" data-accion="fechas"><i class="ti ti-copy" aria-hidden="true"></i> Copiar fechas</button>`)}
              ${paso(3, !!archivo, 'Subir el archivo', `<label class="sf-drop ${ocupado ? 'ocupado' : ''}"><input type="file" accept=".xlsx,.xls,.csv" hidden data-archivo><i class="ti ${ocupado ? 'ti-loader-2' : 'ti-file-upload'}" aria-hidden="true"></i>${ocupado ? 'Leyendo el archivo…' : archivo ? 'Cambiar el archivo' : 'Arrastra aquí el archivo o haz clic'}<small>.xlsx · .xls · .csv</small></label>`)}
            </div>
            ${val ? `<div class="sf-val">${val.v.map(([c, i, t]) => chip(c, i, t)).join('')}</div>` : ''}
            ${val?.soloDpi ? `<div class="sf-cui">${ctx.admin ? `<button type="button" class="boton primario-sm" data-accion="registrar-cui" data-cui="${val.soloDpi}"><i class="ti ti-id-badge-2" aria-hidden="true"></i> Es el DPI del propietario: registrar CUI ${val.soloDpi}</button>` : `<span>Pide a un administrador registrar el CUI ${val.soloDpi} en Datos del emisor.</span>`}<p class="modal-error" role="alert"></p></div>` : ''}
          </section>
          <section class="sf-via sf-linea">
            <h3><i class="ti ti-plug-connected" aria-hidden="true"></i> Descarga en línea ${chip('gr', 'ti-clock', 'Próximamente')}</h3>
            <p class="sf-sub">Directo de la SAT por medio del certificador, sin pasos manuales.</p>
            <div class="sf-caja"><b>Certificador: COFIDI</b><ul><li>Usa el NIT y el período elegidos arriba.</li><li>Las credenciales quedan como secretos del servidor, nunca en pantalla.</li><li>Se activa al recibir el manual del web service.</li></ul>
              <button type="button" class="boton primario-sm" disabled title="Pendiente del manual del web service de COFIDI"><i class="ti ti-cloud-download" aria-hidden="true"></i> Descargar de la SAT</button></div>
          </section>
        </div>`}
        <div class="sf-kpis ${compacto ? 'sf-kpis-mini' : ''}">
          ${kpi('', 'ti-files', archivo ? 'Facturas en el archivo' : 'Facturas del período', R.total, `de ${R.prov} ${T.contrapartes}`, dF('Facturas', () => true))}
          ${kpi('az', 'ti-sparkles', 'Nuevas', R.nuevas, archivo ? 'se agregan' : 'sin guardar', dF('Nuevas', (x) => x.est === 'NUEVA'))}
          ${kpi('ok', 'ti-circle-check', T.enSistema, R.reg, `${pctTxt(R.reg, R.total - R.anu)} registradas`, dF(T.enSistema, (x) => x.est === 'REGISTRADA'))}
          ${kpi('', 'ti-clock', T.sinTxt, R.sin, `Q ${fmt.monto(R.sinQ)}${R.sinD ? ` · US$ ${fmt.monto(R.sinD)}` : ''}`, dF(T.sinTxt, (x) => ['NUEVA', 'CARGADA'].includes(x.est)))}
          ${kpi('ro', 'ti-ban', 'Anuladas', R.anu, 'no generan crédito', dF('Anuladas', (x) => x.est === 'ANULADA'))}
          ${kpi('mq', 'ti-cash', `Total quetzales · ${R.nQ}`, `Q ${fmt.monto(R.totalQ)}`, `IVA Q ${fmt.monto(R.iva)}`, dF('Total quetzales', (x) => x.est !== 'ANULADA' && !enDolares(x)))}
          ${kpi('md', 'ti-currency-dollar', `Total dólares · ${R.nD}`, `US$ ${fmt.monto(R.totalD)}`, `IVA US$ ${fmt.monto(R.ivaD)}`, dF('Total dólares', (x) => x.est !== 'ANULADA' && enDolares(x)))}
        </div>
        <section class="sf-lista">
          <div class="sf-cab"><h3>${archivo ? 'Facturas obtenidas' : 'Facturas guardadas'} · ${esc(periodo())}</h3>
            <div class="sf-tabs">${tab('TODAS', 'Todas', R.total)}${tab('SIN', T.sinTxt, R.sin)}${tab('REGISTRADA', T.enSistema, R.reg)}${tab('ANULADA', 'Anuladas', R.anu)}</div>
            <div class="sf-exp"><button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button></div></div>
          <div class="sf-cuerpo ${detSel && filas.length ? 'con-det' : ''}"><div class="pc-lineas sf-tabla">${filas.length ? `<table class="tk-tabla sf-ajusta"><colgroup><col class="c-fec"><col class="c-tip"><col class="c-ser"><col class="c-aut"><col class="c-nit"><col><col class="c-mon"><col class="c-iva"><col class="c-mon"><col class="c-iva"><col class="c-est"><col class="c-ver"></colgroup><thead><tr><th>Fecha</th><th>Tipo</th><th>Serie · Número</th><th>Autorización</th><th>${T.otroNitTxt}</th><th>${T.otroTxt}</th><th class="n sf-q">Total Q</th><th class="n sf-q">IVA Q</th><th class="n sf-d">Total US$</th><th class="n sf-d">IVA US$</th><th>Estado en el sistema</th><th class="sf-c-ver">Detalle</th></tr></thead>
            <tbody>${ls.map((x) => { const [c, i, t] = ESTADOS[x.est]; return `<tr data-aut="${esc(x.numero_autorizacion || '')}" title="Clic para ver el detalle" class="sf-fila ${x.est === 'ANULADA' ? 'sf-anu' : ''} ${x.numero_autorizacion === detSel ? 'sf-sel' : ''}"><td>${ddmm(x.fecha)}</td><td>${esc(x.tipo_dte || '')}</td><td title="${esc([x.serie, x.numero].filter(Boolean).join(' · '))}">${esc([x.serie, x.numero].filter(Boolean).join(' · '))}</td><td title="${esc(x.numero_autorizacion)}">${esc(x.numero_autorizacion || '')}</td><td>${esc(x[T.otro] || '')}</td><td title="${esc(x[T.otroNombre] || '')}">${esc(x[T.otroNombre] || '')}</td>${enDolares(x) ? `<td class="n sf-q sf-vac">—</td><td class="n sf-q sf-vac">—</td><td class="n sf-d" title="${esc(x.moneda)}">${fmt.monto(x.gran_total)}</td><td class="n sf-d">${fmt.monto(x.iva)}</td>` : `<td class="n sf-q">${fmt.monto(x.gran_total)}</td><td class="n sf-q">${fmt.monto(x.iva)}</td><td class="n sf-d sf-vac">—</td><td class="n sf-d sf-vac">—</td>`}<td>${chip(c, i, x.est === 'REGISTRADA' && x.ref ? x.ref : x.est === 'ANULADA' && x.fecha_anulacion ? `Anulada ${ddmm(diaLocal(x.fecha_anulacion))}` : t)}</td><td class="sf-c-ver"><button type="button" class="sf-ver ${x.numero_autorizacion === detSel ? 'on' : ''}" title="${x.numero_autorizacion === detSel ? 'Ocultar el detalle' : 'Ver el detalle de la factura'}" aria-label="Ver el detalle de la factura ${esc([x.serie, x.numero].filter(Boolean).join(' '))}"><i class="ti ${x.numero_autorizacion === detSel ? 'ti-eye-off' : 'ti-eye'}" aria-hidden="true"></i></button></td></tr>`; }).join('') || '<tr><td colspan="12" class="vacio">Ninguna factura con ese filtro.</td></tr>'}</tbody>
            <tfoot><tr${window.DETALLE.attr(dF('Total', (x) => x.est !== 'ANULADA'))}><td colspan="6">${R.total} facturas${R.anu ? ` · ${R.anu} anuladas excluidas del total` : ''}</td><td class="n sf-q">${fmt.monto(R.totalQ)}</td><td class="n sf-q">${fmt.monto(R.iva)}</td><td class="n sf-d">${fmt.monto(R.totalD)}</td><td class="n sf-d">${fmt.monto(R.ivaD)}</td><td></td><td></td></tr></tfoot></table>`
            : vacioHtml()}</div>${detSel && filas.length ? `<aside class="sf-det" aria-label="Detalle de la factura">${detHtml()}</aside>` : ''}</div>
          <div class="sf-pie"><p><i class="ti ti-info-circle" aria-hidden="true"></i> ${archivo ? 'Se guardan con todas las columnas del archivo de la SAT (receptor, certificador, moneda e impuestos especiales).' : `Las facturas guardadas alimentan ${T.alimenta}.`}</p>
            <div class="sf-acc">${archivo ? `<button type="button" class="boton secundario-sm" data-accion="descartar"><i class="ti ti-x" aria-hidden="true"></i> Descartar</button>
              <button type="button" class="boton primario-sm" data-accion="guardar" ${val?.bloquea || ocupado ? 'disabled' : ''}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar ${filas.length} facturas</button>` : ''}
              ${!archivo && guardadas.length && ctx.admin ? `<button type="button" class="boton secundario-sm rp-peligro" data-accion="revertir" title="Quitar una carga de facturas guardada"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir carga</button>` : ''}
              <a class="boton primario-sm sf-ir" href="${T.ir[0]}"><i class="ti ti-arrow-right" aria-hidden="true"></i> ${T.ir[1]}</a></div></div>
        </section>
        ${panelRevertir()}
      </div>`;
      requestAnimationFrame(ajustarAlto);
    }

    // Revertir carga: quita una carga guardada con todas sus facturas (también las de otros meses que traiga el archivo).
    // Compras: si ya generó compras o documentos de caja se permite con aviso (esos documentos se mantienen, sin liga a la factura).
    // Ventas: con póliza vigente no se puede; primero se reversa la póliza en Facturas FEL anteriores.
    async function abrirRevertir() {
      const ids = [...new Set(guardadas.map((x) => x.carga_id).filter(Boolean))];
      if (!ids.length) return window.FIN.aviso('Las facturas de este mes no tienen carga registrada.');
      revertir = { cargando: true, lista: [] }; pintar();
      try {
        const { data: cs, error } = await sb.from('cargas_sat').select('*').in('id', ids).order('id');
        if (error) throw error;
        const lista = [];
        for (const c of cs || []) {
          const total = await sb.from(T.tabla).select('id', { count: 'exact', head: true }).eq('carga_id', c.id);
          if (total.error) throw total.error;
          let motivo = '', ayuda = '', generadas = 0;
          if (ventas) {
            if (c.partida_id) { const { data: pol } = await sb.from('partidas').select('mes, numero, anio, estado').eq('id', c.partida_id).maybeSingle(); if (pol && pol.estado !== 'ANULADA') motivo = `Con póliza PD ${pol.mes}-${pol.numero}`, ayuda = `Tiene la póliza PD ${pol.mes}-${pol.numero} de ${pol.anio}: reversa primero la póliza en Facturas FEL anteriores.`; }
          } else {
            const gen = await sb.from(T.tabla).select('id', { count: 'exact', head: true }).eq('carga_id', c.id).or('generado.eq.true,compra_id.not.is.null,caja_documento_id.not.is.null');
            if (gen.error) throw gen.error;
            generadas = gen.count || 0; // se permite revertir con aviso: las compras y documentos de caja se mantienen
          }
          lista.push({ c, total: total.count || 0, mes: guardadas.filter((x) => x.carga_id === c.id).length, motivo, ayuda, generadas });
        }
        revertir = { lista };
      } catch (e) { revertir = { error: window.UI.traducirError(e), lista: [] }; }
      pintar();
    }
    function panelRevertir() {
      if (!revertir) return '';
      const fecha = (v) => (v ? ddmm(diaLocal(v)) : '');
      const filasR = (revertir.lista || []).map(({ c, total, mes, motivo, ayuda, generadas }) => `<tr><td>${esc(String(c.numero ?? c.id))}</td><td>${esc(fecha(c.created_at || c.fecha))}</td><td title="${esc(c.archivo || '')}">${esc(String(c.archivo || '').split(/[\\/]/).pop())}</td>
        <td class="n">${mes}</td><td class="n">${total}</td><td>${motivo ? `<span title="${esc(ayuda)}">${chip('ro', 'ti-lock', motivo)}</span>` : generadas ? `<span title="Las compras y documentos de caja ya generados se mantienen; al volver a subir el archivo no se deben generar otra vez.">${chip('am', 'ti-alert-triangle', `${generadas} con compra generada · se mantiene`)}</span>` : (total > mes ? chip('am', 'ti-alert-triangle', `También quita ${total - mes} de otros meses`) : chip('ok', 'ti-check', 'Se puede revertir'))}</td>
        <td class="n"><div class="sf-acc sf-acc-carga"><button type="button" class="boton secundario-sm" data-accion="excel-carga" data-carga="${c.id}" title="Exportar a Excel todas las facturas de la carga"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button><button type="button" class="boton secundario-sm rp-peligro" data-accion="revertir-carga" data-carga="${c.id}" ${motivo || ocupado ? `disabled title="${esc(ayuda)}"` : 'title="Quitar la carga con todas sus facturas"'}><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir</button></div></td></tr>`).join('');
      return `<section class="sf-lista sf-revertir"><div class="sf-cab"><h3><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir carga · ${esc(periodo())}</h3>
          <div class="sf-exp"><button type="button" class="boton secundario-sm" data-accion="revertir-cerrar"><i class="ti ti-x" aria-hidden="true"></i> Cerrar</button></div></div>
        <p class="sf-sub">Quita la carga con todas sus facturas guardadas. Las compras, cajas y pólizas no se tocan; después puedes volver a subir el archivo.</p>
        ${revertir.cargando ? '<p class="vacio">Revisando las cargas del período…</p>' : revertir.error ? `<p class="tk-error">${esc(revertir.error)}</p>`
          : `<div class="pc-lineas sf-tabla"><table class="tk-tabla"><thead><tr><th>Carga</th><th>Fecha</th><th>Archivo</th><th class="n">Facturas del mes</th><th class="n">Facturas en total</th><th>Estado</th><th></th></tr></thead><tbody>${filasR}</tbody></table></div>`}
      </section>`;
    }
    // Excel de todas las facturas de una carga (de todos los meses), para guardar respaldo antes de revertirla.
    async function excelCarga(id) {
      const r = revertir?.lista.find((x) => String(x.c.id) === String(id));
      if (!r) return;
      if (!window.REPORTE_XLSX) return window.FIN.aviso('No se pudo generar el Excel');
      try {
        const ls = await leerTodo(() => sb.from(T.tabla).select('fecha_emision, numero_autorizacion, tipo_dte, serie, numero, nit_emisor, nombre_emisor, id_receptor, nombre_receptor, moneda, gran_total, iva, anulada, fecha_anulacion, estado, compra_id, generado').eq('carga_id', r.c.id).order('fecha_emision').order('id'));
        const est = (x) => (anulada(x) ? 'Anulada' : x.generado || x.compra_id ? T.enSistema : 'Sin registrar');
        const vig = ls.filter((x) => !anulada(x));
        const columnas = [{ titulo: 'Fecha', ancho: 11, tipo: 'texto' }, { titulo: 'Tipo', ancho: 7, tipo: 'texto' }, { titulo: 'Serie', ancho: 12, tipo: 'texto' }, { titulo: 'Número', ancho: 13, tipo: 'texto' }, { titulo: 'Autorización', ancho: 38, tipo: 'texto' },
          { titulo: T.otroNitTxt, ancho: 13, tipo: 'texto' }, { titulo: T.otroTxt, ancho: 38, tipo: 'texto' }, ...COLS_M, { titulo: 'Estado', ancho: 18, tipo: 'texto' }];
        const filasX = ls.map((x) => ({ valores: [ddmm(diaLocal(x.fecha_emision)), x.tipo_dte || '', x.serie || '', x.numero || '', x.numero_autorizacion || '', x[T.otro] || '', x[T.otroNombre] || '', ...montosM(x), est(x)] }));
        filasX.push({ tipo: 'total', valores: [`Total (${ls.length} facturas${ls.length - vig.length ? `, sin ${ls.length - vig.length} anuladas` : ''})`, '', '', '', '', '', '', r2(sumaM(vig, false, 'gran_total')), r2(sumaM(vig, false, 'iva')), r2(sumaM(vig, true, 'gran_total')), r2(sumaM(vig, true, 'iva')), ''] });
        const num = r.c.numero ?? r.c.id;
        await window.REPORTE_XLSX.generar({ titulo: `${T.rep} · carga ${num}`, parametros: [`Empresa: ${empresaTxt()}`, `${T.propioTxt}: ${nit || '—'}`, `Carga: ${num}${r.c.archivo ? ` · ${r.c.archivo}` : ''}`, 'Todas las facturas de la carga'],
          orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Facturas de la carga', archivo: `${T.archivo}_carga_${num}`, columnas, filas: filasX, autofiltro: true });
      } catch (er) { window.FIN.aviso(window.UI.traducirError(er) || 'No se pudo generar el Excel'); }
    }
    async function revertirCarga(id) {
      const r = revertir?.lista.find((x) => String(x.c.id) === String(id));
      if (!r || r.motivo || ocupado) return;
      if (r.generadas && !confirm(`ATENCIÓN: ${r.generadas} de las ${r.total} facturas de la carga ${r.c.numero ?? r.c.id} ya generaron compra o documento de caja chica.

Esas compras y documentos NO se borran: se quedan como están, pero dejan de estar ligados a su factura de la SAT.
Si después vuelves a subir el archivo, NO generes otra vez esas facturas en Carga Facturas SAT (se duplicarían).

¿Continuar?`)) return;
      if (!confirm(`¿Revertir la carga ${r.c.numero ?? r.c.id}${r.c.archivo ? ` («${String(r.c.archivo).split(/[\\/]/).pop()}»)` : ''}? Se quitan sus ${r.total} facturas guardadas${r.total > r.mes ? ` (${r.total - r.mes} de otros meses)` : ''}. No se puede deshacer; para recuperarlas hay que subir el archivo otra vez (puedes bajar antes el Excel de la carga).`)) return;
      ocupado = true; pintar();
      const { error } = await sb.from('cargas_sat').delete().eq('id', r.c.id);
      ocupado = false;
      if (error) { pintar(); ctx.pDet.querySelector('.tk-error').textContent = `No se revirtió la carga: ${window.UI.traducirError(error)}`; return; }
      window.FIN.aviso(`Carga ${r.c.numero ?? r.c.id} revertida: ${r.total} facturas quitadas`);
      revertir = null; cargado = ''; await consultar();
    }

    async function guardar() {
      const val = validacion();
      if (!archivo || val?.bloquea || ocupado) return;
      ocupado = true; pintar();
      try {
        const r = await window.CARGA_SAT.guardar(sb, { org: ctx.sel.org, loc: ctx.sel.loc, archivo: archivo.nombre, datos: archivo.datos, tipo: ventas ? 'VENTAS' : 'COMPRAS' });
        window.FIN.aviso(`${r.filas} facturas guardadas${r.previas ? ` (${r.previas} ya estaban y se actualizaron)` : ''}`);
        archivo = null; cargado = ''; ocupado = false;
        await consultar();
      } catch (e) {
        ocupado = false; pintar();
        const msg = window.UI.traducirError(e);
        ctx.pDet.querySelector('.tk-error').textContent = `No se guardaron las facturas: ${msg}`;
        window.FIN.aviso(`No se guardaron las facturas: ${msg}`);
        console.error('Obtener facturas SAT · guardar', e);
      }
    }

    const titulo = () => `${T.rep} · ${periodo()}`;
    const parametros = () => [`Empresa: ${empresaTxt()}`, `${T.propioTxt}: ${nit || '—'}`, `Período: ${periodo()}`, archivo ? `Archivo: ${archivo.nombre} (sin guardar)` : 'Facturas guardadas', ...pv.par()];
    const estadoTxt = (x) => (x.est === 'REGISTRADA' && x.ref ? x.ref : ESTADOS[x.est][2]);
    function pdf() {
      const ls = visibles(); if (!ls.length) return window.FIN.aviso('No hay facturas que imprimir');
      const R = resumen(ls);
      imprimir(titulo(), `<style>.kp{display:flex;gap:14px;flex-wrap:wrap;margin:4px 0 8px;font-size:11px}.kp b{display:block;font-size:13px}tr.t td{border-top:1px solid #333;font-weight:bold}tr.a td{color:#888;text-decoration:line-through}td.q,th.q{background:#f0f7ea}td.d,th.d{background:#eaf2fb}</style>
        <h1>${esc(titulo())}</h1><h2>${esc(parametros().join(' · '))}</h2>
        <div class="kp">${[['Facturas', R.total], [T.enSistema, R.reg], [T.sinTxt, `${R.sin} · Q ${fmt.monto(R.sinQ)}`], ['Anuladas', R.anu], ['Total quetzales', `Q ${fmt.monto(R.totalQ)} · IVA Q ${fmt.monto(R.iva)}`], ['Total dólares', `US$ ${fmt.monto(R.totalD)} · IVA US$ ${fmt.monto(R.ivaD)}`]].map(([t, v]) => `<div>${esc(t)}<b>${esc(String(v))}</b></div>`).join('')}</div>
        <table><thead><tr><th>Fecha</th><th>Tipo</th><th>Serie</th><th>Número</th><th>Autorización</th><th>${T.otroNitTxt}</th><th>${T.otroTxt}</th><th class="n q">Total Q</th><th class="n q">IVA Q</th><th class="n d">Total US$</th><th class="n d">IVA US$</th><th>Estado</th></tr></thead><tbody>
        ${ls.map((x) => `<tr class="${x.est === 'ANULADA' ? 'a' : ''}"><td>${ddmm(x.fecha)}</td><td>${esc(x.tipo_dte || '')}</td><td>${esc(x.serie || '')}</td><td>${esc(x.numero || '')}</td><td>${esc(x.numero_autorizacion || '')}</td><td>${esc(x[T.otro] || '')}</td><td>${esc(x[T.otroNombre] || '')}</td>${montosM(x).map((v, i) => `<td class="n ${i < 2 ? 'q' : 'd'}">${v === null ? '' : fmt.monto(v)}</td>`).join('')}<td>${esc(estadoTxt(x))}</td></tr>`).join('')}
        <tr class="t"><td colspan="7">Total (${R.total} facturas${R.anu ? `, sin ${R.anu} anuladas` : ''})</td><td class="n q">${fmt.monto(R.totalQ)}</td><td class="n q">${fmt.monto(R.iva)}</td><td class="n d">${fmt.monto(R.totalD)}</td><td class="n d">${fmt.monto(R.ivaD)}</td><td></td></tr></tbody></table>`, { locId: ctx.sel.loc, horizontal: true });
    }
    function excel() {
      const ls = visibles(); if (!ls.length) return window.FIN.aviso('No hay facturas que exportar');
      if (!window.REPORTE_XLSX) return window.FIN.aviso('No se pudo generar el Excel');
      const R = resumen(ls);
      const columnas = [{ titulo: 'Fecha', ancho: 11, tipo: 'texto' }, { titulo: 'Tipo', ancho: 7, tipo: 'texto' }, { titulo: 'Serie', ancho: 12, tipo: 'texto' }, { titulo: 'Número', ancho: 13, tipo: 'texto' }, { titulo: 'Autorización', ancho: 38, tipo: 'texto' },
        { titulo: T.otroNitTxt, ancho: 13, tipo: 'texto' }, { titulo: T.otroTxt, ancho: 38, tipo: 'texto' }, ...COLS_M, { titulo: 'Estado', ancho: 24, tipo: 'texto' }];
      const filasX = ls.map((x) => ({ valores: [ddmm(x.fecha), x.tipo_dte || '', x.serie || '', x.numero || '', x.numero_autorizacion || '', x[T.otro] || '', x[T.otroNombre] || '', ...montosM(x), estadoTxt(x)], resaltar: x.est === 'NUEVA' || x.est === 'CARGADA' ? 1 : 0 }));
      filasX.push({ tipo: 'total', valores: [`Total (${R.total} facturas${R.anu ? `, sin ${R.anu} anuladas` : ''})`, '', '', '', '', '', '', r2(R.totalQ), r2(R.iva), r2(R.totalD), r2(R.ivaD), ''] });
      return Promise.resolve(window.REPORTE_XLSX.generar({ titulo: titulo(), parametros: parametros(), orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Facturas SAT', archivo: `${T.archivo}_${nitN(nit) || 'empresa'}_${f.anio}${dos(f.mes)}`, columnas, filas: filasX, autofiltro: true }))
        .catch((er) => window.FIN.aviso(er.message || 'No se pudo generar el Excel'));
    }

    cont.addEventListener('change', (e) => {
      if (e.target.matches('[data-det-xml]')) { const fs = [...(e.target.files || [])]; e.target.value = ''; return adjuntarXml(fs); }
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { revertir = null; archivo = null; cargado = ''; pasos = { abrir: false, fechas: false }; return cargar(); }
      if (e.target.matches('[data-archivo]')) { const file = e.target.files[0]; if (file) recibir(file); return; }
      const n = e.target.name;
      if (n === 'anio' || n === 'mes') {
        const v = Number(e.target.value);
        if (!v || (n === 'anio' && (v < 2019 || v > hoy.getFullYear()))) return pintarFiltros();
        f[n] = v; pasos.fechas = false; revertir = null;
        if (archivo) { archivo.fuera = filas.filter((x) => x.fecha && (x.fecha < desde() || x.fecha > hasta())).length; return pintar(); }
        return consultar();
      }
    });
    cont.addEventListener('click', async (e) => {
      const fila = e.target.closest('tr[data-aut]');
      if (fila && fila.dataset.aut) { const k = fila.dataset.aut; detSel = detSel === k ? null : k; detTab = null; pintar(); if (detSel) cargarDetalle(filas.find((x) => x.numero_autorizacion === k)); return; }
      if (e.target.closest('[data-accion="det-cerrar"]')) { detSel = null; return pintar(); }
      const dt = e.target.closest('[data-det-tab]'); if (dt) { detTab = dt.dataset.detTab; const as = cont.querySelector('.sf-det'); if (as) as.innerHTML = detHtml(); return; }
      const im = e.target.closest('[data-ir-mes]');
      if (im) {
        f.anio = Number(im.dataset.irMes.slice(0, 4)); f.mes = Number(im.dataset.irMes.slice(5)); f.ver = 'TODAS'; pasos.fechas = false; revertir = null;
        const s = im.dataset.irLoc && cont.querySelector('select[name="loc"]');
        if (s) { s.value = im.dataset.irLoc; s.dispatchEvent(new Event('change', { bubbles: true })); return; }
        pintarFiltros(); return consultar();
      }
      const v = e.target.closest('[data-ver]'); if (v) { f.ver = v.dataset.ver; return pintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'abrir') { pasos.abrir = true; setTimeout(pintar, 0); return; }
      if (a === 'fechas') {
        const t = `${ddmm(desde())} - ${ddmm(hasta())}`;
        try { await navigator.clipboard.writeText(t); window.FIN.aviso(`Fechas copiadas: ${t}`); } catch { window.FIN.aviso(`Fechas: ${t}`); }
        pasos.fechas = true; return pintar();
      }
      if (a === 'descartar') { archivo = null; f.ver = 'TODAS'; cargado = ''; return consultar(); }
      if (a === 'registrar-cui') return registrarCui(e.target.closest('[data-cui]').dataset.cui, e.target.closest('.sf-cui'));
      if (a === 'guardar') return guardar();
      if (a === 'revertir') return abrirRevertir();
      if (a === 'excel-carga') return excelCarga(e.target.closest('[data-carga]').dataset.carga);
      if (a === 'revertir-cerrar') { revertir = null; return pintar(); }
      if (a === 'revertir-carga') return revertirCarga(e.target.closest('[data-carga]').dataset.carga);
      if (a === 'pdf') return pdf();
      if (a === 'excel') return excel();
    });
    cont.addEventListener('dragover', (e) => { const d = e.target.closest('.sf-drop'); if (!d) return; e.preventDefault(); d.classList.add('sobre'); });
    cont.addEventListener('dragleave', (e) => { const d = e.target.closest('.sf-drop'); if (d) d.classList.remove('sobre'); });
    cont.addEventListener('drop', (e) => { const d = e.target.closest('.sf-drop'); if (!d) return; e.preventDefault(); const file = e.dataTransfer.files[0]; if (file && !ocupado) recibir(file); });
    iniciar();
  }
  Object.values(TIPOS).forEach((T) => { window.PANTALLAS[T.id] = (cont) => pantalla(cont, T); });
})();
