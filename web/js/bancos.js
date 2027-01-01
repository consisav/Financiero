// Registros · Bancos: base común de las pantallas bancarias (parámetros organización y
// localidad, maestro arriba y detalle abajo) y la pantalla Cuentas bancarias:
//   Maestro: bancos de la localidad (cada organización y localidad tiene su catálogo y sus códigos).
//   Detalle: cuentas bancarias del banco elegido en la localidad y, a la derecha, la cuenta
//   elegida: moneda, saldos, chequera (inicial, final, utilizados, mínimo, disponibles), formato
//   de cheque y cuenta contable.
(function () {
  const { esc } = window.UI;

  const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' });
  const fmt = {
    hoy,
    fechaDia: (d) => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '',
    fechaHora: (f) => f ? new Date(f).toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(',', '') : '',
    monto: (n) => Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    redondear: (n) => Math.round(Number(n || 0) * 100) / 100
  };
  // La organización y localidad elegidas se conservan entre las pantallas bancarias.
  const seleccion = { org: null, loc: null };

  // Arma la pantalla y devuelve sus piezas y datos comunes.
  // Catálogo de bancos de todas las empresas (miles de registros): se lee una vez y sirve para todas las pantallas durante diez minutos.
  const catalogo = { de: null, t: 0, p: null };
  function leerBancos(sb, yo, nuevo) {
    if (!nuevo && catalogo.p && catalogo.de === yo.id && Date.now() - catalogo.t < 6e5) return catalogo.p;
    const pagina = (i) => sb.from('bancos').select('*').order('codigo').order('id').range(i, i + 999);
    const p = (async () => {
      const out = [];
      for (let i = 0; ; i += 5000) {
        const rs = await Promise.all([0, 1, 2, 3, 4].map((k) => pagina(i + k * 1000))), mal = rs.find((r) => r.error);
        if (mal) { if (catalogo.p === p) catalogo.p = null; return { data: null, error: mal.error }; }
        rs.forEach((r) => out.push(...(r.data || []))); if ((rs[4].data || []).length < 1000) return { data: out, error: null };
      }
    })();
    Object.assign(catalogo, { de: yo.id, t: Date.now(), p }); p.catch(() => { if (catalogo.p === p) catalogo.p = null; });
    return p;
  }

  function montar(cont, { titulo, icono, clase = '', grupo = 'Bancos' }) {
    const sb = window.FIN.sb;
    const yo = window.FIN.perfil();
    const ctx = { sb, yo, admin: window.FIN.puedeEditarCatalogos(), superAdmin: window.FIN.esSuperAdmin(), organizaciones: [], localidades: [], monedas: [], bancos: [], sel: seleccion };
    if (!seleccion.org) { seleccion.org = yo.organizacion_id || null; seleccion.loc = yo.localidad_id || null; }
    cont.innerHTML = `
      <div class="ta-espacio ta-apilado bk-espacio ${clase}">
        <section class="ta-filtros bk-filtros"></section>
        <div class="ta-cuerpo">
          <section class="tk-bandeja ta-maestro bk-maestro"></section>
          <section class="tk-detalle ta-detalle bk-detalle"></section>
        </div>
      </div>`;
    ctx.espacio = cont.querySelector('.ta-espacio');
    ctx.pFil = cont.querySelector('.bk-filtros');
    ctx.pMae = cont.querySelector('.bk-maestro');
    ctx.pDet = cont.querySelector('.bk-detalle');
    ctx.titulo = titulo;
    ctx.icono = icono;
    ctx.grupo = grupo;

    ctx.ajustarAlto = function () {
      if (!ctx.espacio.isConnected) return window.removeEventListener('resize', ctx.ajustarAlto);
      const arriba = ctx.espacio.getBoundingClientRect().top + window.scrollY;
      const alto = Math.max(540, window.innerHeight - arriba - 16);
      ctx.espacio.style.setProperty('--tk-alto', `${alto}px`);
      const sobra = document.documentElement.scrollHeight - window.innerHeight;
      if (sobra > 0 && alto - sobra >= 540) ctx.espacio.style.setProperty('--tk-alto', `${alto - sobra}px`);
    };
    window.addEventListener('resize', ctx.ajustarAlto);

    // Organizaciones, localidades, monedas (con su tipo de cambio de venta) y bancos.
    ctx.cargarBase = async function () {
      ctx.ajustarAlto();
      const [o, l, m, tc, b, prueba] = await Promise.all([
        sb.from('organizaciones').select('id, codigo, nombre').eq('activo', true).order('codigo'),
        sb.from('localidades').select('id, codigo, correlativo, nombre_comercial, organizacion_id').eq('activo', true).order('organizacion_id').order('correlativo'),
        sb.from('monedas').select('id, codigo, nombre, simbolo, iso').eq('activo', true).order('codigo'),
        sb.from('tipos_cambio').select('moneda_id, valor_venta, fecha').order('fecha', { ascending: false }).limit(200),
        // Cada empresa tiene su catálogo de bancos: juntos pasan de las 1,000 filas que da una consulta, por eso se leen por partes.
        // Las pantallas que no los necesitan para mostrarse (bancosDespues) no los esperan.
        ctx.bancosDespues ? { data: [], error: null } : leerBancos(sb, yo),
        sb.from('cuentas_bancarias').select('id').limit(1)
      ]);
      if (b.error || prueba.error) {
        const err = b.error || prueba.error;
        ctx.espacio.innerHTML = `<section class="panel"><p class="vacio">${/bancos|cuentas_bancarias/.test(err.message) ? 'Falta instalar el script 42 (bancos) en Supabase.' : esc(err.message)}</p></section>`;
        return false;
      }
      ctx.organizaciones = o.data || [];
      ctx.localidades = l.data || [];
      // Solo las empresas a las que entra el usuario (rol por empresa, script 96).
      const permitidas = window.FIN.empresas && window.FIN.empresas();
      if (permitidas) {
        const ids = new Set(permitidas.map((x) => x.id));
        ctx.localidades = ctx.localidades.filter((x) => ids.has(x.id));
        ctx.organizaciones = ctx.organizaciones.filter((x) => ctx.localidades.some((y) => y.organizacion_id === x.id));
      }
      // Las pantallas de Cultivos, Avícola y Concentrados solo ofrecen las empresas que tienen habilitado ese módulo (Acceso Sistemas).
      const granja = /^#\/(cultivo|avicola|concentrados)(\/|$)/.exec(location.hash)?.[1];
      if (granja && window.FIN.conModulo) {
        ctx.localidades = ctx.localidades.filter((x) => window.FIN.conModulo(x, granja));
        ctx.organizaciones = ctx.organizaciones.filter((x) => ctx.localidades.some((y) => y.organizacion_id === x.id));
        if (!ctx.localidades.some((x) => x.id === seleccion.loc)) { const l = ctx.localidades.find((x) => x.organizacion_id === seleccion.org) || ctx.localidades[0]; seleccion.loc = l?.id || null; seleccion.org = l?.organizacion_id || null; }
      }
      ctx.monedas = (m.data || []).map((x) => ({ ...x, cambio: x.iso === 'GTQ' ? 1 : Number((tc.data || []).find((c) => c.moneda_id === x.id)?.valor_venta || 1) }));
      ctx.bancos = b.data || [];
      ctx.bancosListos = ctx.bancosDespues ? leerBancos(sb, yo).then((r) => { ctx.bancos = r.data || []; }, () => {}) : Promise.resolve();
      if (!seleccion.org) seleccion.org = ctx.organizaciones[0]?.id || null;
      if (ctx.localidad(seleccion.loc)) seleccion.org = ctx.localidad(seleccion.loc).organizacion_id;
      if (!ctx.localidades.some((x) => x.id === seleccion.loc && x.organizacion_id === seleccion.org)) {
        seleccion.loc = ctx.localidades.find((x) => x.organizacion_id === seleccion.org)?.id || null;
      }
      return true;
    };

    ctx.moneda = (id) => ctx.monedas.find((x) => x.id === id);
    ctx.monedaBase = () => ctx.monedas.find((x) => x.iso === 'GTQ') || ctx.monedas[0];
    ctx.banco = (id) => ctx.bancos.find((x) => x.id === id);
    // Bancos de la localidad elegida (o de la indicada): el catálogo es propio de cada localidad.
    ctx.bancosLoc = (loc = seleccion.loc) => ctx.bancos.filter((x) => x.localidad_id === loc);
    ctx.localidad = (id) => ctx.localidades.find((x) => x.id === id);

    // Selector de empresa (localidad), agrupado por organización: la organización ya no se elige
    // aparte, sale de la localidad (con más parámetros si la pantalla los necesita).
    ctx.filtros = function (extra = '', acciones = '') {
      const grupos = ctx.organizaciones.map((o) => ({ o, locs: ctx.localidades.filter((x) => x.organizacion_id === o.id) })).filter((g) => g.locs.length);
      ctx.pFil.innerHTML = `
        <div class="ta-titulo"><span class="tk-icono"><i class="ti ${ctx.icono}" aria-hidden="true"></i></span><div><small>${esc(ctx.grupo)}</small><h2>${esc(ctx.titulo)}</h2></div></div>
        <label class="campo bk-empresa"><span>Empresa</span><select name="loc">${grupos.map((g) => `<optgroup label="${g.o.codigo} · ${esc(g.o.nombre)}">${g.locs.map((x) => `<option value="${x.id}" ${seleccion.loc === x.id ? 'selected' : ''}>${esc(x.codigo)} · ${esc(x.nombre_comercial)}</option>`).join('')}</optgroup>`).join('') || '<option value="">Sin localidades</option>'}</select></label>
        ${extra}
        <div class="oc-extra">${acciones}</div>`;
    };
    ctx.cambioOrgLoc = function (e) {
      if (!e.target.closest('.bk-filtros')) return false;
      if (e.target.name === 'org') {
        seleccion.org = Number(e.target.value);
        seleccion.loc = ctx.localidades.find((x) => x.organizacion_id === seleccion.org)?.id || null;
        return 'org';
      }
      if (e.target.name === 'loc') {
        seleccion.loc = e.target.value ? Number(e.target.value) : null;
        const org = ctx.localidad(seleccion.loc)?.organizacion_id ?? seleccion.org;
        if (org !== seleccion.org) { seleccion.org = org; return 'org'; }
        return 'loc';
      }
      return 'otro';
    };

    // Cuentas bancarias y cuentas contables de movimiento de la localidad.
    ctx.cuentasBancarias = async function (loc = seleccion.loc) {
      if (!loc) return [];
      const [{ data }, ch] = await Promise.all([
        sb.from('cuentas_bancarias').select('*').eq('localidad_id', loc).order('banco_id').order('numero'),
        sb.rpc('chequeras_localidad', { p_localidad: loc })
      ]);
      // Chequera según los cheques emitidos (script 599); sin el script queda el contador guardado.
      const uso = new Map((Array.isArray(ch?.data) ? ch.data : []).map((x) => [x.cuenta_id, x]));
      return (data || []).map((c) => uso.has(c.id) ? { ...c, cheques_utilizados: uso.get(c.id).utilizados, cheque_siguiente: uso.get(c.id).siguiente } : c);
    };
    // Lo que se pagó o cobró con un documento bancario y está guardado en su propio módulo: compras, cajas chicas y recibos.
    ctx.ligados = async (id) => {
      const [c, k, r] = await Promise.all([
        sb.from('compra_documentos_banco').select('valor, liquidacion, compras(id, numero, serie, documento, fecha_documento, proveedor_nombre, valor_total, moneda_id)').eq('movimiento_id', id).order('id'),
        sb.from('caja_liquidacion_documentos').select('monto, tipo_aplicacion, caja_anterior, subcaja_anterior, anio_caja, mes_caja, cajas_chicas(codigo, nombre)').eq('movimiento_id', id).order('id'),
        sb.from('recibo_venta_documentos').select('valor, fecha, recibos_venta(id, numero, serie, recibo_fisico, fecha, nombre, valor, estado)').eq('movimiento_id', id).order('id')
      ]);
      return {
        compras: (c.data || []).filter((x) => x.compras),
        cajas: (k.data || []).map((x) => ({ tipo: 'CAJA', doc: `Caja ${x.cajas_chicas?.codigo ?? x.caja_anterior} · subcaja ${x.subcaja_anterior}`, nombre: x.cajas_chicas?.nombre || '', fecha: '', valor: Number(x.monto) })),
        recibos: (r.data || []).filter((x) => x.recibos_venta && x.recibos_venta.estado !== 'ANULADO').map((x) => ({ tipo: 'RECIBO', numeros: [x.recibos_venta.numero, x.recibos_venta.recibo_fisico].map(String), doc: [x.recibos_venta.serie, x.recibos_venta.recibo_fisico || x.recibos_venta.numero].filter(Boolean).join('-'), nombre: x.recibos_venta.nombre || '', fecha: x.recibos_venta.fecha || x.fecha, valor: Number(x.valor) }))
      };
    };
    // Siguiente cheque de la cuenta y cuántos quedan de ahí al final de la chequera.
    ctx.chequera = (cb) => {
      if (!cb || cb.cheque_inicial == null || cb.cheque_final == null) return null;
      const siguiente = Number(cb.cheque_siguiente ?? Number(cb.cheque_inicial) + Number(cb.cheques_utilizados || 0));
      return { siguiente, disponibles: Math.max(0, Number(cb.cheque_final) - siguiente + 1), minimo: Number(cb.minimo_cheques || 0) };
    };
    ctx.cuentasContables = async function (loc = seleccion.loc) {
      if (!loc) return [];
      const { data: k } = await sb.from('catalogos_cuentas').select('id').eq('localidad_id', loc).eq('activo', true).order('version', { ascending: false }).limit(1);
      if (!k?.[0]) return [];
      const { data } = await window.UI.todo(sb.from('cuentas').select('id, codigo, nombre, cuenta_mayor_id, vigente').eq('catalogo_id', k[0].id).order('codigo').order('id'));
      const padres = new Set((data || []).map((c) => c.cuenta_mayor_id).filter(Boolean));
      return (data || []).map((c) => ({ ...c, movimiento: !padres.has(c.id) && c.vigente }));
    };
    ctx.nombreCuentaBancaria = (cb) => cb ? `${ctx.banco(cb.banco_id)?.siglas || ctx.banco(cb.banco_id)?.nombre || ''} ${cb.numero} · ${cb.nombre}` : '';
    ctx.vacio = (txt, icono = 'ti-building-bank') => `<div class="tk-vacio ta-elige"><i class="ti ${icono}" aria-hidden="true"></i>${txt}</div>`;
    return ctx;
  }

  // Ventana de impresión (PDF) de todos los reportes, con el mismo encabezado de los reportes en Excel:
  // a la izquierda el logo (de la localidad o, si no tiene, de la organización) y el nombre de la empresa; al
  // centro el título y los parámetros; a la derecha la fecha y hora de generación y el usuario; una línea de
  // separación y después el contenido. El título y los parámetros salen del primer <h1> y <h2> del cuerpo
  // (los parámetros separados por « · »). opciones: { locId, orgId, horizontal }.
  // Los reportes se imprimen en un marco oculto de la misma página, no en otra pestaña: el diálogo de impresión
  // (Imprimir o Guardar como PDF) aparece sobre el sistema y, al cerrarlo, se sigue trabajando. Una pestaña abierta
  // desde aquí comparte el proceso con el sistema: mientras su diálogo seguía abierto (o si se cerraba la pestaña con
  // el diálogo abierto) el sitio quedaba bloqueado hasta recargar la página.
  // Al imprimir o descargar un reporte, Edge muestra su vista de impresión (o abre el PDF guardado) y la persona
  // usa «Atrás» para volver: eso retrocedía a la pantalla anterior del historial, ajena al reporte. Se deja una
  // entrada con la misma dirección, así «Atrás» se queda en la pantalla desde la que se generó el reporte.
  function guardarRegreso() { try { if (!history.state?.finReporte) history.pushState({ finReporte: true }, '', location.href); } catch { /* sin historial */ } }
  window.FIN_REGRESO = guardarRegreso;
  function marcoImpresion() {
    guardarRegreso();
    document.querySelectorAll('iframe.fin-impresion').forEach((x) => x.remove());
    const fr = document.createElement('iframe');
    fr.className = 'fin-impresion'; fr.title = 'Impresión'; fr.tabIndex = -1; fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(fr);
    const v = fr.contentWindow;
    const quitar = () => setTimeout(() => fr.remove(), 300);
    // El aviso de fin de impresión se registra justo antes de imprimir (document.write borra los anteriores).
    return { v, fr, imprimirYa: () => { if (!fr.isConnected) return; try { v.addEventListener('afterprint', quitar, { once: true }); v.focus(); v.print(); } catch { quitar(); } } };
  }
  window.FIN_IMPRESION = marcoImpresion;

  function imprimir(titulo, cuerpo, opciones = {}) {
    const { v, fr, imprimirYa } = marcoImpresion();
    let html = String(cuerpo || ''); html = window.GRAFICAS?.elegida(html) ?? html;
    // Formatos que se imprimen sobre papel preimpreso (el cheque): sin encabezado.
    if (opciones.sinEncabezado) {
      v.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>body{font:12px/1.4 Arial,sans-serif;color:#111;margin:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}.n{text-align:right}@media print{body{margin:8mm}}</style></head><body>${html}</body></html>`);
      v.document.close();
      setTimeout(imprimirYa, 300);
      return;
    }
    const plano = (x) => String(x || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    let tituloRep = titulo;
    let params = [];
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1) { tituloRep = plano(h1[1]); html = html.replace(h1[0], ''); }
    // Los parámetros: el <h2> que sigue al título (si está al inicio, no uno de sección más abajo).
    const h2 = h1 ? html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) : null;
    if (h2 && plano(html.slice(0, h2.index).replace(/<style[\s\S]*?<\/style>/gi, '')).length < 3) {
      // Un trozo sin «:» que sigue a «Etiqueta: valor» es parte de ese valor (p. ej. «Empresa: 3-01 · FUTURA FARMA»).
      // «generado el…» o «impreso el…» se omiten: la fecha, la hora y el usuario ya están en el encabezado.
      plano(h2[1]).split(/\s+·\s+/).filter(Boolean).forEach((x) => {
        if (/^(generad[oa]|impres[oa]) el\b/i.test(x)) return;
        const ult = params[params.length - 1] || '';
        // Solo si el valor anterior es un código suelto (p. ej. «3-01»): así «Del … al …» sigue siendo otro parámetro.
        if (!x.includes(':') && /:\s*[\w.-]+$/.test(ult)) params[params.length - 1] += ` · ${x}`;
        else params.push(x);
      });
      html = html.replace(h2[0], '');
    }
    const lineas = []; const n = Math.ceil(params.length / 3) || 1;
    for (let i = 0; i < params.length; i += n) lineas.push(params.slice(i, i + n).join('   ·   '));
    const yo = window.FIN.perfil ? window.FIN.perfil() : {};
    const ahora = new Date().toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(',', '');
    v.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(tituloRep || titulo)}</title><style>
      body{font:12px/1.4 Arial,sans-serif;color:#111;margin:24px}h1{font-size:16px;margin:0}h2{font-size:13px;margin:2px 0 12px;font-weight:normal;color:#444}h3{font-size:13px;margin:16px 0 6px;color:#1f3a5f}
      .rp-cab{display:grid;grid-template-columns:1fr 1.6fr 1fr;align-items:center;gap:14px;padding-bottom:8px;border-bottom:2.5px solid #1f3a5f;margin-bottom:14px}
      .rp-emp{display:flex;align-items:center;gap:10px;min-width:0}.rp-emp{align-self:stretch}.rp-emp img{height:78px;max-width:210px;object-fit:contain}.rp-emp img[hidden]{display:none}
      .rp-emp b{display:block;font-size:14px;color:#1f3a5f}.rp-emp small{display:block;font-size:11px;color:#555}
      .rp-tit{text-align:center}.rp-tit b{display:block;font-size:16px;color:#1f3a5f}.rp-tit small{display:block;font-size:10.5px;color:#444;margin-top:1px}
      .rp-gen{text-align:right;font-size:10.5px;color:#444}.rp-gen div{white-space:nowrap}
      .cab{display:grid;grid-template-columns:repeat(4,1fr);gap:4px 16px;border:1px solid #bbb;padding:8px 10px;margin-bottom:12px}.cab b{display:block;font-size:10px;color:#666;text-transform:uppercase}
      table{width:100%;border-collapse:collapse;margin-bottom:10px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}th{background:#1f3a5f;color:#fff;font-size:11px}.n{text-align:right;white-space:nowrap}
      tfoot td,tr.s td{font-weight:bold;background:#eaf0f7}.firmas{display:grid;grid-template-columns:repeat(3,1fr);gap:40px;margin-top:60px;text-align:center}.firmas div{border-top:1px solid #333;padding-top:4px}
      *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      @page{size:${opciones.horizontal ? 'landscape' : 'auto'}}@media print{body{margin:8mm}}</style></head><body>
      <header class="rp-cab">
        <div class="rp-emp"><img id="rp-logo" alt="" hidden><div><b id="rp-org"></b><small id="rp-loc"></small></div></div>
        <div class="rp-tit"><b>${esc(tituloRep || titulo)}</b>${lineas.map((l) => `<small>${esc(l)}</small>`).join('')}</div>
        <div class="rp-gen"><div>Fecha: ${esc(ahora)}</div><div>Usuario: ${esc((yo.usuario || '').toUpperCase())}${yo.nombre ? ` · ${esc(yo.nombre)}` : ''}</div></div>
      </header>
      ${html}</body></html>`);
    v.document.close();
    // En inglés o alemán el reporte sale en ese idioma; los documentos con valor legal (opciones.original) quedan en español.
    if (!opciones.original) window.IDIOMA?.documento?.(v.document);
    // Logo y nombre de la empresa (la elegida en pantalla o la del usuario); luego se imprime.
    (async () => {
      const sb = window.FIN.sb;
      const locId = opciones.grupo ? null : opciones.locId || seleccion.loc || yo.localidad_id;
      let loc = null; let org = null;
      try {
        if (locId) {
          const r = await sb.from('localidades').select('codigo, nombre_comercial, organizacion_id, logo_ruta').eq('id', locId).maybeSingle();
          loc = r.error ? (await sb.from('localidades').select('codigo, nombre_comercial, organizacion_id').eq('id', locId).maybeSingle()).data : r.data;
        }
        const orgId = opciones.grupo ? opciones.grupo.orgId : opciones.orgId || loc?.organizacion_id || seleccion.org || yo.organizacion_id;
        if (orgId) org = (await sb.from('organizaciones').select('nombre, logo_ruta').eq('id', orgId).maybeSingle()).data;
      } catch (err) { /* sin datos de la empresa: el reporte sale sin logo */ }
      if (!fr.isConnected) return;
      const d = v.document;
      if (opciones.grupo) { d.getElementById('rp-org').textContent = opciones.grupo.nombre; d.getElementById('rp-loc').textContent = opciones.grupo.detalle || ''; }
      else if (org?.nombre) d.getElementById('rp-org').textContent = org.nombre;
      if (loc) d.getElementById('rp-loc').textContent = `${loc.codigo} · ${loc.nombre_comercial}`;
      const ruta = loc?.logo_ruta || org?.logo_ruta;
      const img = d.getElementById('rp-logo');
      await new Promise((ok) => {
        if (!ruta) return ok();
        const t = setTimeout(ok, 3000);
        img.onload = () => { clearTimeout(t); img.hidden = false; ok(); };
        img.onerror = () => { clearTimeout(t); ok(); };
        img.src = sb.storage.from('organizaciones').getPublicUrl(ruta).data.publicUrl;
      });
      imprimirYa();
    })();
  }

  // Imagen adjunta de un documento bancario (boleta del depósito, estado de cuenta…) en el bucket
  // privado «bancos». «o» describe el adjunto: { nuevo: File elegido, ruta, nombre, tipo (guardados),
  // quitar, ed (se puede cambiar), que (de qué es la imagen), ayuda, puede (se puede modificar) }.
  const BUCKET = 'bancos';
  const adjunto = {
    validar(archivo) {
      if (!/^image\//.test(archivo.type) && archivo.type !== 'application/pdf') return 'Adjunta una imagen o un PDF';
      if (archivo.size > 10 * 1024 * 1024) return 'La imagen pasa de 10 MB';
      return null;
    },
    html(o) {
      const con = o.nuevo || (o.ruta && !o.quitar);
      const nombre = o.nuevo ? o.nuevo.name : o.nombre || '';
      const pdf = (o.nuevo ? o.nuevo.type : o.tipo) === 'application/pdf';
      const input = '<input type="file" accept="image/*,application/pdf" data-comprobante hidden>';
      return `<div class="bm-comprobante ${con ? 'con' : ''}">${con ? `
        <button type="button" class="bm-miniatura" data-accion="ver-comprobante" title="Ver ${esc(nombre)}">${pdf ? '<i class="ti ti-file-type-pdf" aria-hidden="true"></i>' : '<img data-comprobante-img alt="">'}</button>
        <div class="bm-comprobante-txt"><small>Imagen ${esc(o.que)}</small><b title="${esc(nombre)}">${esc(nombre)}</b>${o.nuevo ? '<span class="tk-tenue">Se sube al guardar</span>' : ''}</div>
        ${o.ed ? `<label class="rp-enlace bm-cambiar">Cambiar${input}</label><button type="button" class="icono-boton" data-accion="quitar-comprobante" aria-label="Quitar la imagen"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}`
        : o.ed ? `<label class="bm-adjuntar"><i class="ti ti-photo-plus" aria-hidden="true"></i><span><b>Adjuntar imagen ${esc(o.que)}</b><small>${esc(o.ayuda || 'Imagen o PDF, hasta 10 MB')}</small></span>${input}</label>`
        : `<span class="bm-sin-imagen"><i class="ti ti-photo-off" aria-hidden="true"></i> Sin imagen adjunta${o.puede ? ' · usa «Modificar» para adjuntarla' : ''}</span>`}</div>`;
    },
    async miniatura(raiz, o) {
      const img = raiz.querySelector('[data-comprobante-img]');
      if (!img) return;
      if (o.nuevo) { img.src = URL.createObjectURL(o.nuevo); return; }
      const { data } = await window.FIN.sb.storage.from(BUCKET).createSignedUrl(o.ruta, 600);
      if (data?.signedUrl && img.isConnected) img.src = data.signedUrl;
    },
    async ver(o) {
      if (o.nuevo) return window.open(URL.createObjectURL(o.nuevo), '_blank');
      const { data, error } = await window.FIN.sb.storage.from(BUCKET).createSignedUrl(o.ruta, 600);
      if (error || !data?.signedUrl) return window.FIN.aviso('No se pudo abrir la imagen');
      window.open(data.signedUrl, '_blank');
    },
    // Después de guardar el registro: sube la imagen elegida (y quita la anterior) o quita la guardada.
    // o: { tabla, id, carpeta, nuevo, quitar, anterior }. Devuelve false si algo falló.
    async guardar(o) {
      const sb = window.FIN.sb;
      if (o.nuevo) {
        const limpio = o.nuevo.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);
        const ruta = `${o.carpeta}/${Date.now()}-${limpio}`;
        const up = await sb.storage.from(BUCKET).upload(ruta, o.nuevo, { contentType: o.nuevo.type || 'application/octet-stream' });
        if (up.error) return false;
        const r = await sb.from(o.tabla).update({ comprobante_ruta: ruta, comprobante_nombre: o.nuevo.name, comprobante_tipo: o.nuevo.type || null }).eq('id', o.id);
        if (r.error) { await sb.storage.from(BUCKET).remove([ruta]); return false; }
        if (o.anterior) await sb.storage.from(BUCKET).remove([o.anterior]);
      } else if (o.quitar && o.anterior) {
        const r = await sb.from(o.tabla).update({ comprobante_ruta: null, comprobante_nombre: null, comprobante_tipo: null }).eq('id', o.id);
        if (r.error) return false;
        await sb.storage.from(BUCKET).remove([o.anterior]);
      }
      return true;
    }
  };

  // Barra de pestañas: [{ id, texto, icono, n }]; los paneles llevan data-panel con el mismo id.
  const pestanas = (lista, activa) => `<div class="rp-pestanas" role="tablist">${lista.map((p) => `<button type="button" role="tab" data-pestana="${p.id}" class="${activa === p.id ? 'activa' : ''}" aria-selected="${activa === p.id}"><i class="ti ${p.icono}" aria-hidden="true"></i> ${esc(p.texto)}${p.n ? ` <b>${p.n}</b>` : ''}</button>`).join('')}</div>`;
  const activarPestana = (raiz, id) => {
    raiz.querySelectorAll('[data-pestana]').forEach((x) => { x.classList.toggle('activa', x.dataset.pestana === id); x.setAttribute('aria-selected', x.dataset.pestana === id); });
    raiz.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== id; });
  };

  window.BANCOS = { montar, fmt, imprimir, adjunto, pestanas, activarPestana, seleccion };

  // ===================== Cuentas bancarias =====================
  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS['cuentas-bancarias'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Cuentas bancarias', icono: 'ti-building-bank', clase: 'bk-cuentas' });
    const { sb } = ctx;
    let bancoActual = null;
    let cuentas = [];       // cuentas bancarias de la localidad
    let saldos = {};        // saldo actual por cuenta
    let contables = [];
    let asignadas = [];     // cuentas contables asignadas que no son de la versión vigente del catálogo
    let cuentaActual = null; // cuenta bancaria abierta (null = nueva)

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      ctx.filtros('', ctx.admin ? '<button type="button" class="boton secundario-sm" data-accion="nuevo-banco"><i class="ti ti-plus" aria-hidden="true"></i> Banco</button>' : '');
      await consultar();
    }

    async function consultar() {
      [cuentas, contables] = await Promise.all([ctx.cuentasBancarias(), ctx.cuentasContables()]);
      // La cuenta contable asignada puede ser de una versión anterior del catálogo: se lee aparte para mostrarla y no perderla al guardar.
      asignadas = [];
      const otras = [...new Set(cuentas.map((c) => c.cuenta_id).filter((id) => id && !contables.some((x) => x.id === id)))];
      if (otras.length) asignadas = (await sb.from('cuentas').select('id, codigo, nombre').in('id', otras)).data || [];
      saldos = {};
      await Promise.all(cuentas.map(async (c) => {
        const { data } = await sb.rpc('saldo_cuenta_bancaria', { p_cuenta: c.id, p_hasta: ctx.fmt?.hoy?.() || hoy() });
        saldos[c.id] = Number(data || 0);
      }));
      const bancos = ctx.bancosLoc();
      if (!bancoActual || !bancos.some((b) => b.id === bancoActual.id)) {
        bancoActual = bancos.find((b) => cuentas.some((c) => c.banco_id === b.id)) || bancos[0] || null;
      }
      pintarMaestro();
      abrirBanco(bancoActual, cuentaActual?.id);
    }

    // Lista compacta de bancos: siglas, nombre, cuentas en la localidad y costo de transferencia.
    function pintarMaestro() {
      const { monto } = window.BANCOS.fmt;
      const bancos = ctx.bancosLoc();
      ctx.pMae.innerHTML = `
        <header class="tk-bandeja-cab tg-cab"><h2>Bancos de la empresa <small>${bancos.length}</small></h2>
          <span class="rp-nota" title="Cada organización y localidad tiene su propio catálogo de bancos y sus códigos"><i class="ti ti-info-circle" aria-hidden="true"></i> ${esc(ctx.localidad(seleccion.loc)?.codigo || '')}</span></header>
        <label class="bk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar-banco placeholder="Buscar banco o cuenta…" aria-label="Buscar banco o cuenta"></label>
        <ul class="bk-bancos">
          ${(() => {
            // Primero los bancos donde la empresa tiene cuentas; luego los demás bancos del sistema.
            const nCta = (b) => cuentas.filter((c) => c.banco_id === b.id).length;
            const con = bancos.filter((b) => nCta(b));
            const sin = bancos.filter((b) => !nCta(b));
            const sep = (t, n) => `<li class="bk-sep" aria-hidden="true"><span>${t}</span><small>${n}</small></li>`;
            return (con.length ? sep('Con cuentas de la empresa', con.length) : '') + con.map(fila).join('')
              + (sin.length ? sep('Otros bancos del sistema', sin.length) : '') + sin.map(fila).join('');
          })()}
        </ul>${bancos.length ? '' : ctx.vacio('La localidad no tiene bancos: créalos con «+ Banco».')}`;

      function fila(b) {
            // Las cuentas de cada banco se ven (y se abren) desde la lista, y se buscan por número con o sin guiones.
            const ctas = cuentas.filter((c) => c.banco_id === b.id);
            const n = ctas.length;
            const deCuentas = ctas.map((c) => `${c.numero} ${c.numero.replace(/[^0-9a-z]/gi, '')} ${c.nombre}`).join(' ');
            return `
            <li class="${bancoActual && bancoActual.id === b.id ? 'actual' : ''} ${b.activo ? '' : 'inactivo'}" data-banco="${b.id}" tabindex="0" data-texto="${esc(`${b.codigo} ${b.nombre} ${b.siglas || ''} ${deCuentas}`.toLowerCase())}">
              <span class="bk-cod">${b.codigo}</span>
              <span class="bk-banco-txt"><b>${esc(b.siglas || b.nombre)}</b><small>${esc(b.nombre)}${b.costo_transferencia != null ? ` · Transf. ${monto(b.costo_transferencia)}` : ''}${b.activo ? '' : ' · Inactivo'}</small>${n ? `<span class="bk-ctas">${ctas.map((c) => `<button type="button" data-abrir-cuenta="${c.id}" class="${c.activo === false ? 'inactiva' : ''}" title="${esc(c.nombre)}">${esc(c.numero)} <i>${esc(ctx.moneda(c.moneda_id)?.simbolo || '')}</i></button>`).join('')}</span>` : ''}</span>
              <span class="bk-n ${n ? 'con' : ''}" title="Cuentas en esta localidad">${n}</span>
              ${ctx.admin ? `<button type="button" class="bk-editar" data-editar-banco="${b.id}" title="Modificar banco" aria-label="Modificar ${esc(b.nombre)}"><i class="ti ti-pencil" aria-hidden="true"></i></button>` : ''}
            </li>`;
      }
    }

    function abrirBanco(b, cuentaId) {
      bancoActual = b;
      const lista = cuentas.filter((c) => b && c.banco_id === b.id);
      cuentaActual = lista.find((c) => c.id === cuentaId) || lista[0] || null;
      ctx.pMae.querySelectorAll('[data-banco]').forEach((li) => li.classList.toggle('actual', !!b && li.dataset.banco === String(b.id)));
      marcarCuenta();
      pintarDetalle();
    }

    const marcarCuenta = () => ctx.pMae.querySelectorAll('[data-abrir-cuenta]').forEach((x) => x.classList.toggle('actual', !!cuentaActual && x.dataset.abrirCuenta === String(cuentaActual.id)));

    function pintarDetalle(valores) {
      const b = bancoActual;
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la organización y la localidad.'); return; }
      if (!b) { ctx.pDet.innerHTML = ctx.vacio('Elige un banco.'); return; }
      const lista = cuentas.filter((c) => c.banco_id === b.id);
      const c = cuentaActual;
      const base = ctx.monedaBase();
      const v = valores || (c ? { ...c } : { numero: '', nombre: '', moneda_id: base?.id, saldo_minimo: 0, saldo_inicial: 0, fecha_saldo_inicial: window.BANCOS.fmt.hoy(), cheque_inicial: '', cheque_final: '', cheques_utilizados: 0, minimo_cheques: 0, reporte: '', cuenta_id: null, activo: true });
      const dis = ctx.admin ? '' : 'disabled';
      const cc = [...contables, ...asignadas].find((x) => x.id === v.cuenta_id);
      const nCheques = v.cheque_inicial && v.cheque_final ? Number(v.cheque_final) - Number(v.cheque_inicial) + 1 : 0;
      const disponibles = Math.max(0, nCheques - Number(v.cheques_utilizados || 0));
      const { monto } = window.BANCOS.fmt;
      const totalQ = lista.reduce((s, x) => s + (saldos[x.id] || 0) * (ctx.moneda(x.moneda_id)?.cambio || 1), 0);
      const bajos = lista.filter((x) => saldos[x.id] < Number(x.saldo_minimo)).length;
      ctx.pDet.innerHTML = `
        <div class="tk-form ta-form bk-form-cuentas">
          <header class="tk-titulo">
            <span class="tk-icono"><i class="ti ti-building-bank" aria-hidden="true"></i></span>
            <div class="tk-titulo-texto"><small>Cuentas bancarias de ${esc(ctx.localidad(ctx.sel.loc)?.codigo || '')} · ${esc(ctx.localidad(ctx.sel.loc)?.nombre_comercial || '')}</small><h2>${b.codigo} · ${esc(b.nombre)}</h2></div>
            <div class="tk-titulo-acciones">${ctx.admin ? '<button type="button" class="boton secundario-sm" data-accion="nueva-cuenta"><i class="ti ti-plus" aria-hidden="true"></i> Nueva cuenta</button>' : ''}</div>
          </header>
          <div class="ta-det-grid bk-grid">
            <div class="ta-col bk-col-cuentas">
              <div class="bk-kpis">
                <div><span>Cuentas</span><b>${lista.length}</b><small>${lista.filter((x) => x.activo).length} activas</small></div>
                <div><span>Saldo total</span><b>Q ${monto(totalQ)}</b><small>Al cambio del día</small></div>
                <div class="${bajos ? 'bk-alerta' : ''}"><span>Bajo su mínimo</span><b>${bajos}</b><small>${bajos ? 'Revisar disponibilidad' : 'Todas en su mínimo'}</small></div>
              </div>
              <h3 class="ta-col-titulo"><i class="ti ti-list" aria-hidden="true"></i> Cuentas bancarias</h3>
              <div class="pc-lineas">
                <table>
                  <thead><tr><th>Cuenta bancaria</th><th>Nombre</th><th class="num">Saldo mínimo</th><th class="num">Saldo actual</th><th>Moneda local</th></tr></thead>
                  <tbody>
                    ${lista.map((x) => `<tr class="bk-fila ${c && c.id === x.id ? 'actual' : ''}" data-cuenta="${x.id}" tabindex="0">
                      <td class="fuerte">${esc(x.numero)}</td><td>${esc(x.nombre)}</td>
                      <td class="num">${monto(x.saldo_minimo)}</td>
                      <td class="num ${saldos[x.id] < Number(x.saldo_minimo) ? 'pc-rojo' : ''}">${esc(ctx.moneda(x.moneda_id)?.simbolo || '')} ${monto(saldos[x.id])}</td>
                      <td>${ctx.moneda(x.moneda_id)?.iso === 'GTQ' ? '<i class="ti ti-square-check marca-si" aria-label="Sí"></i>' : '<i class="ti ti-square marca-no" aria-label="No"></i>'}</td></tr>`).join('')
                      || '<tr><td colspan="5" class="tk-vacio"><i class="ti ti-building-bank" aria-hidden="true"></i>Este banco no tiene cuentas en la localidad.</td></tr>'}
                  </tbody>
                </table>
              </div>
            </div>
            <form class="ta-col bk-ficha" novalidate>
              <h3 class="ta-col-titulo"><i class="ti ${c ? 'ti-pencil' : 'ti-plus'}" aria-hidden="true"></i> ${c ? `Cuenta ${esc(c.numero)}` : 'Nueva cuenta bancaria'}</h3>
              <div class="bk-ficha-campos">
                <label class="campo bk-c2"><span>Cuenta bancaria *</span><input name="numero" value="${esc(v.numero || '')}" maxlength="30" ${dis}></label>
                <label class="campo bk-c2"><span>Moneda</span><select name="moneda_id" ${dis}>${ctx.monedas.map((m) => `<option value="${m.id}" ${v.moneda_id === m.id ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
                <label class="campo bk-c2"><span>Saldo mínimo</span><input type="number" step="0.01" name="saldo_minimo" value="${v.saldo_minimo ?? 0}" ${dis}></label>
                <label class="campo bk-c6"><span>Nombre *</span><input name="nombre" value="${esc(v.nombre || '')}" maxlength="120" placeholder="Ej. MAVISA PHARMACEUTICALS Q" ${dis}></label>
                <label class="campo bk-c2"><span>Saldo inicial</span><input type="number" step="0.01" name="saldo_inicial" value="${v.saldo_inicial ?? 0}" ${dis}></label>
                <label class="campo bk-c2"><span>Saldo inicial al</span><input type="date" name="fecha_saldo_inicial" value="${esc(v.fecha_saldo_inicial || '')}" ${dis}></label>
                <label class="pc-check bk-c2 bk-activa"><input type="checkbox" name="activo" ${v.activo !== false ? 'checked' : ''} ${dis}> Cuenta activa</label>
                <label class="campo bk-c3"><span>Cuenta contable</span><input list="bk-contables" name="cuenta" value="${esc(cc ? cc.codigo : '')}" placeholder="Código de la cuenta de movimiento" ${dis}>
                  <small class="bk-nombre-cuenta" data-nombre-cuenta>${esc(cc ? cc.nombre : '')}</small></label>
                <label class="campo bk-c3"><span>Formato de cheque (reporte)</span><input name="reporte" value="${esc(v.reporte || '')}" maxlength="60" ${dis}></label>
              </div>
              <fieldset class="bk-chequera">
                <legend><i class="ti ti-writing" aria-hidden="true"></i> Chequera</legend>
                <label class="campo"><span>Cheque inicial</span><input type="number" min="1" name="cheque_inicial" value="${v.cheque_inicial ?? ''}" ${dis}></label>
                <label class="campo"><span>Cheque final</span><input type="number" min="1" name="cheque_final" value="${v.cheque_final ?? ''}" ${dis}></label>
                <div class="ta-auto" title="Cheques emitidos de esta chequera, activos y anulados"><span>Utilizados</span><b>${Number(v.cheques_utilizados || 0)}</b></div>
                <label class="campo"><span>Mínimo</span><input type="number" min="0" name="minimo_cheques" value="${v.minimo_cheques ?? 0}" ${dis}></label>
                <div class="ta-auto"><span>No. cheques</span><b data-ncheques>${nCheques}</b></div>
                <div class="ta-auto ${disponibles <= Number(v.minimo_cheques || 0) && nCheques ? 'ts-alerta' : ''}"><span>Disponibles</span><b data-disponibles>${disponibles}</b></div>
              </fieldset>
              <div class="bk-pie">
                <p class="modal-error tk-error" role="alert"></p>
                ${ctx.admin ? `<div class="ta-boton">${c ? '<button type="button" class="boton secundario-sm rp-peligro" data-accion="eliminar-cuenta"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar</button>' : ''}<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${c ? 'Guardar cambios' : 'Crear cuenta'}</button></div>` : ''}
              </div>
              <datalist id="bk-contables">${contables.filter((x) => x.movimiento).map((x) => `<option value="${esc(x.codigo)}">${esc(x.nombre)}</option>`).join('')}</datalist>
            </form>
          </div>
        </div>`;
    }

    function leer(form) {
      const el = form.elements;
      const num = (n) => el[n].value === '' ? null : Number(el[n].value);
      const codigo = el.cuenta.value.trim();
      const anterior = cuentaActual?.cuenta_id ? [...contables, ...asignadas].find((x) => x.id === cuentaActual.cuenta_id) : null;
      // Si no se cambió el código, se conserva la cuenta contable que ya tenía.
      const cc = anterior && anterior.codigo === codigo ? anterior : contables.find((x) => x.codigo === codigo && x.movimiento);
      const perdida = !!cuentaActual?.cuenta_id && !anterior && !codigo;
      return {
        numero: el.numero.value.trim(), nombre: el.nombre.value.trim(), moneda_id: Number(el.moneda_id.value),
        saldo_minimo: num('saldo_minimo') || 0, saldo_inicial: num('saldo_inicial') || 0, fecha_saldo_inicial: el.fecha_saldo_inicial.value || window.BANCOS.fmt.hoy(),
        cheque_inicial: num('cheque_inicial'), cheque_final: num('cheque_final'), minimo_cheques: num('minimo_cheques') || 0,
        reporte: el.reporte.value.trim() || null, cuenta_id: cc ? cc.id : perdida ? cuentaActual.cuenta_id : null, activo: el.activo.checked, _codigo: el.cuenta.value.trim()
      };
    }

    async function guardar(form) {
      const error = form.querySelector('.modal-error');
      const d = leer(form);
      if (!d.numero || !d.nombre) { error.textContent = 'Escribe el número y el nombre de la cuenta bancaria.'; return; }
      if (d._codigo && !d.cuenta_id) { error.textContent = 'La cuenta contable no es una cuenta de movimiento del catálogo de la localidad.'; return; }
      delete d._codigo;
      const r = cuentaActual
        ? await sb.from('cuentas_bancarias').update(d).eq('id', cuentaActual.id).select('id').single()
        : await sb.from('cuentas_bancarias').insert({ ...d, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, banco_id: bancoActual.id }).select('id').single();
      if (r.error) { error.textContent = /cuentas_bancarias_localidad_id_banco_id_numero_key|duplicate/.test(r.error.message) ? 'Esa cuenta bancaria ya existe en este banco.' : window.UI.traducirError(r.error); return; }
      window.FIN.aviso(cuentaActual ? 'Cuenta bancaria guardada' : 'Cuenta bancaria creada');
      cuentaActual = { id: r.data.id };
      await consultar();
    }

    function formBanco(b) {
      window.UI.formulario({
        titulo: b ? `Modificar banco · ${b.nombre}` : 'Nuevo banco',
        valores: b || { codigo: Math.max(0, ...ctx.bancosLoc().map((x) => x.codigo)) + 1, activo: true },
        campos: [
          { nombre: 'codigo', etiqueta: 'Código', tipo: 'numero', requerido: true },
          { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
          { nombre: 'siglas', etiqueta: 'Siglas' },
          { nombre: 'costo_transferencia', etiqueta: 'Costo de transferencias', tipo: 'numero', paso: 'any' },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'casilla' }
        ],
        alGuardar: async (d) => {
          d.nombre = d.nombre.toUpperCase();
          if (d.siglas) d.siglas = d.siglas.toUpperCase();
          const r = b ? await sb.from('bancos').update(d).eq('id', b.id) : await sb.from('bancos').insert({ ...d, localidad_id: seleccion.loc });
          if (r.error) throw /bancos_localidad_codigo_uk/.test(r.error.message) ? new Error('Ya existe un banco con ese código en la localidad.') : /bancos_localidad_nombre_uk/.test(r.error.message) ? new Error('Ya existe un banco con ese nombre en la localidad.') : r.error;
          const { data } = await leerBancos(sb, yo, true);
          ctx.bancos = data || [];
          window.FIN.aviso('Banco guardado');
          pintarMaestro();
          abrirBanco(ctx.bancos.find((x) => x.id === (b?.id || bancoActual?.id)) || bancoActual, cuentaActual?.id);
        }
      });
    }

    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { if (cambio === 'org') ctx.filtros('', ctx.admin ? '<button type="button" class="boton secundario-sm" data-accion="nuevo-banco"><i class="ti ti-plus" aria-hidden="true"></i> Banco</button>' : ''); cuentaActual = null; return consultar(); }
    });
    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar-banco]')) {
        const q = e.target.value.trim().toLowerCase();
        ctx.pMae.querySelectorAll('li[data-banco]').forEach((li) => { li.hidden = !!q && !li.dataset.texto.includes(q); });
        // Un separador se oculta si su grupo quedó sin bancos visibles.
        ctx.pMae.querySelectorAll('li.bk-sep').forEach((s) => {
          let li = s.nextElementSibling, alguno = false;
          while (li && !li.classList.contains('bk-sep')) { if (!li.hidden) alguno = true; li = li.nextElementSibling; }
          s.hidden = !alguno;
        });
        return;
      }
      const form = e.target.closest('.bk-ficha');
      if (!form) return;
      if (e.target.name === 'cuenta') {
        const cc = contables.find((x) => x.codigo === e.target.value.trim());
        form.querySelector('[data-nombre-cuenta]').innerHTML = cc ? (cc.movimiento ? esc(cc.nombre) : '<span class="pc-error">Agrupa a otras cuentas: usa una de movimiento</span>') : e.target.value.trim() ? '<span class="pc-error">No existe en el catálogo</span>' : '';
      }
      if (['cheque_inicial', 'cheque_final', 'minimo_cheques'].includes(e.target.name)) {
        const d = leer(form);
        const n = d.cheque_inicial && d.cheque_final ? d.cheque_final - d.cheque_inicial + 1 : 0;
        form.querySelector('[data-ncheques]').textContent = Math.max(0, n);
        form.querySelector('[data-disponibles]').textContent = Math.max(0, n - Number(cuentaActual?.cheques_utilizados || 0));
      }
    });
    cont.addEventListener('click', async (e) => {
      const eb = e.target.closest('[data-editar-banco]');
      if (eb) return formBanco(ctx.bancos.find((b) => String(b.id) === eb.dataset.editarBanco));
      const ab = e.target.closest('[data-abrir-cuenta]');
      if (ab) { const c = cuentas.find((x) => String(x.id) === ab.dataset.abrirCuenta); return abrirBanco(ctx.bancos.find((b) => b.id === c.banco_id), c.id); }
      const fb = e.target.closest('li[data-banco]');
      if (fb) return abrirBanco(ctx.bancos.find((b) => String(b.id) === fb.dataset.banco));
      const fc = e.target.closest('tr[data-cuenta]');
      if (fc) { cuentaActual = cuentas.find((x) => String(x.id) === fc.dataset.cuenta); marcarCuenta(); return pintarDetalle(); }
      const ac = e.target.closest('[data-accion]');
      if (!ac) return;
      if (ac.dataset.accion === 'nuevo-banco') return formBanco(null);
      if (ac.dataset.accion === 'nueva-cuenta') { cuentaActual = null; marcarCuenta(); pintarDetalle(); return ctx.pDet.querySelector('[name=numero]')?.focus(); }
      if (ac.dataset.accion === 'eliminar-cuenta') {
        if (!confirm(`¿Eliminar la cuenta bancaria ${cuentaActual.numero}? Solo se puede si no tiene documentos.`)) return;
        const { error } = await sb.from('cuentas_bancarias').delete().eq('id', cuentaActual.id);
        if (error) return window.FIN.aviso(/foreign key|violates/.test(error.message) ? 'La cuenta tiene documentos bancarios: desactívala en lugar de eliminarla.' : window.UI.traducirError(error));
        window.FIN.aviso('Cuenta bancaria eliminada');
        cuentaActual = null;
        return consultar();
      }
    });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.bk-ficha')) { e.preventDefault(); guardar(e.target); } });

    iniciar();
  };
})();
