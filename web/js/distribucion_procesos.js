// Distribución y Rutas · Procesos › Motor inteligente (script 634).
//   Geocodificación: limpia la dirección, busca su ubicación (OpenStreetMap o las entregas ya hechas) y revisa las que dudan.
//   Optimización: reparte los pedidos del día entre los vehículos y ordena cada recorrido (distribucion_motor.js).
//   Balanceo: horas, paradas y carga de cada vehículo y persona en un período.
//   Re-optimización: reordena un viaje en ruta, mete un pedido urgente o pasa las paradas de un vehículo con falla.
//   Torre de control: llegada estimada de cada viaje y alertas de desvío, retraso y paradas, con aviso en todo el sistema.
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS, D = window.DR, M = D.motor, R = D.reglas, Z = D.piezas;
  const { montar, num, r2, cant, kpi, horaGt, err, aviso, empresaDe, leerTodo, falta, conGps, pt, km, col, salida, base, horas } = D;
  const { hora, fecha, h5, suma, dia, opts, bot, EXPORTA, dato, sec, chip, campo, rango, malRango, enLotes, nomR, placa, marco, lista, kpis, medida, nivel, GRAV, EST_B } = Z;
  window.PANTALLAS = window.PANTALLAS || {};
  const FALTA = 'Falta instalar el script 634 (Motor inteligente) en Supabase.', GRUPO = 'Distribución y Rutas · Motor inteligente';
  const sinScript = (ctx, e) => (/geo_|dr_optimizaciones|dr_puntos_entregas|dr_torre|dr_trafico|desvio_km|eta_en|meta_llegada|tramo_id/.test(e?.message || '') || e?.code === 'PGRST202' ? (ctx.pDet.innerHTML = `<section class="panel"><p class="vacio">${FALTA}</p></section>`) : falta(ctx, e, FALTA));
  const COLORES = ['#2f6fd6', '#d9480f', '#1f9d74', '#9c36b5', '#b7791f', '#c2255c', '#0b7285', '#5c7c0f', '#6741d9', '#7a4a2b'];
  const ahoraMin = () => { const [h, m] = new Date().toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit', hour12: false }).split(':').map(Number); return (h % 24) * 60 + m; };
  const minDe = (iso) => { const d = new Date(iso); return Math.floor((d.getTime() - 6 * 3600e3) / 60000) % 1440; };
  const barra = (v, t, clase = '') => `<span class="mi-barra ${clase}" title="${esc(t)}"><i style="width:${Math.max(0, Math.min(100, Math.round(v * 100)))}%"></i></span>`;
  const usoClase = (u) => (u > 1.1 ? 'mal' : u < 0.6 ? 'gris' : 'ok');
  const mapaEn = async (el, op) => { try { const L = await D.leaflet(), m = await D.mapa(el, op); if (window.ResizeObserver) new ResizeObserver(() => { if (el.isConnected) m.invalidateSize(); }).observe(el); return [L, m]; } catch (e) { if (el?.isConnected) el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; return [null, null]; } };
  // Lo que otra pantalla pide abrir (fecha, criterio o viaje).
  let pedido = null; const ir = D.irProceso = (id, op) => { pedido = op; location.hash = `#/distribucion/${id}`; };

  // ===================== Geocodificación y validación =====================
  const PAIS = { sur: 13.6, norte: 17.9, oeste: -92.3, este: -88.1 };
  // Escribe la dirección como la entienden los mapas: abreviaturas completas, zona y número con su forma usual.
  function limpiar(dir) {
    let s = ` ${String(dir || '').toUpperCase().replace(/[“”"]/g, ' ').replace(/\s+/g, ' ')} `;
    [[/\bC\.\s?C\.(?=\s)/g, 'CENTRO COMERCIAL'], [/\bN[O°º]\.?\s*(?=\d)|#\s*(?=\d)|\bNUM(?:ERO)?\.?\s*(?=\d)/g, ''], [/(\d+)\s*(?:ERA|RA|DA|TA|MA|VA|NA|A|ª|°|º)?\.?\s*(?=(?:AV(?:E|DA|ENIDA)?|CALLE|C|CLL|CALZ(?:ADA)?|DIAG(?:ONAL)?|RUTA|V[IÍ]A)\b\.?)/g, '$1A '], [/\bAV(?:E|DA|ENIDA)?\b\.?/g, 'AVENIDA'], [/\bC\.\s*(?=\S)|\bCLL?\b\.?/g, 'CALLE '], [/(\d+A)\s+C\s/g, '$1 CALLE '],
      [/\bCALZ\b\.?/g, 'CALZADA'], [/\b(?:BLVD?|BOUL|BLVAR)\b\.?/g, 'BOULEVARD'], [/\bDIAG\b\.?/g, 'DIAGONAL'], [/\bCARR\b\.?/g, 'CARRETERA'], [/\bCOL\b\.?/g, 'COLONIA'], [/\bRES(?:ID)?\b\.?/g, 'RESIDENCIALES'], [/\bEDIF?\b\.?/g, 'EDIFICIO'], [/\bM(?:Z|ZA)\b\.?/g, 'MANZANA'], [/\bLT\b\.?/g, 'LOTE'], [/\bKM\b\.?\s*/g, 'KM '],
      [/\bZ(?:ONA|N)?\s*[-.]?\s*(\d{1,2})\b/g, 'ZONA $1'], [/(\d+[A-Z]?)\s*-\s*(\d+)/g, '$1-$2'], [/\s*,\s*/g, ', '], [/(?:, )+/g, ', '], [/\s+/g, ' ']].forEach(([a, b]) => { s = s.replace(a, b); });
    s = s.trim().replace(/^,\s*|,$/g, '');
    const zona = (s.match(/ZONA (\d{1,2})/) || [])[1] || '', numero = (s.match(/\b(\d{1,3}[A-Z]?-\d{1,3})\b/) || [])[1] || '';
    const via = ((s.match(/\b\d+A (?:AVENIDA|CALLE)(?: [A-Z](?=\s|,|$))?/) || s.match(/\b(?:CALZADA|BOULEVARD|DIAGONAL|AVENIDA|CALLE|CARRETERA|RUTA|V[IÍ]A) (?:\d+|[^,\d]+?)(?=\s*(?:,|\d|ZONA|COLONIA|$))/) || [])[0] || '').trim(), colonia = ((s.match(/\b(?:COLONIA|RESIDENCIALES|ALDEA|BARRIO|LOTIFICACIÓN|CONDOMINIO) [^,\d]+?(?=\s*(?:,|\d|ZONA|$))/) || [])[0] || '').trim();
    return { texto: s, zona, numero, via, colonia };
  }
  // De lo más exacto a lo más general; se usa la primera búsqueda con respuesta.
  function consultas(L, muni, depto, zonaFicha) {
    const z = L.zona || (String(zonaFicha || '').match(/\d+/) || [])[0] || '', lugar = [muni, depto && depto !== muni ? depto : '', 'Guatemala'].filter(Boolean), zt = z ? `Zona ${z}` : '', une = (...x) => [...x.filter(Boolean), ...lugar].join(', ');
    const q = []; if (L.via && L.numero) q.push(une(`${L.via} ${L.numero}`, zt)); if (L.via) q.push(une(L.via, zt)); if (L.colonia) q.push(une(L.colonia, zt)); if (!L.via && L.texto) q.push(une(L.texto)); if (zt) q.push(une(zt));
    return { zona: z, lista: [...new Set(q)] };
  }
  let ultima = 0;
  // Servicio público de OpenStreetMap: una consulta por segundo como máximo, y solo se envía la dirección (nunca el nombre del cliente).
  async function osm(q) {
    const w = ultima + 1100 - Date.now(); ultima = Date.now() + Math.max(0, w); if (w > 0) await new Promise((r) => setTimeout(r, w));
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=gt&accept-language=es&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error(r.status === 429 || r.status === 403 ? 'El servicio de mapas pidió esperar: intenta más tarde.' : 'El servicio de mapas no respondió.'); return r.json();
  }
  async function ubicarDireccion(L, muni, depto, zonaFicha, propuestas = []) {
    const c = consultas(L, muni, depto, zonaFicha);
    // Primero las búsquedas que propone la IA (si las hay) y después las de las reglas.
    for (const q of [...new Set([...propuestas, ...c.lista])].slice(0, 6)) {
      const rs = (await osm(q)).map((x) => {
        const t = x.addresstype || x.type, bb = (x.boundingbox || []).map(Number), prec = bb.length === 4 ? Math.round((km({ lat: bb[0], lng: bb[2] }, { lat: bb[1], lng: bb[3] }) * 1000) / 2) : 500, z = (String(x.display_name).match(/zona\s*(\d{1,2})\b/i) || [])[1];
        const nv = ['house', 'building', 'amenity', 'shop', 'office', 'tourism', 'place', 'leisure'].includes(t) ? 'EXACTA' : ['road', 'highway', 'street', 'residential_road'].includes(t) || x.category === 'highway' ? 'CALLE' : ['city', 'town', 'municipality', 'county', 'state', 'country', 'administrative'].includes(t) ? 'MUNICIPIO' : 'ZONA';
        return { lat: num(x.lat), lng: num(x.lon), nivel: nv, precision: Math.min(99999, Math.max(nv === 'EXACTA' ? 20 : 50, prec)), texto: x.display_name, otraZona: !!(c.zona && z && z !== c.zona), q };
      }).filter((x) => x.nivel !== 'MUNICIPIO').sort((a, b) => a.otraZona - b.otraZona);
      if (rs.length) return rs;
    }
    return [];
  }
  const NIVEL = { EXACTA: ['Exacta', 'ok'], CALLE: ['En la calle', 'azul'], ZONA: ['Solo la zona', 'amb'], ENTREGAS: ['Entregas reales', 'ok'] };
  const GEO = { SIN: ['Sin ubicación', 'mal'], DUDA: ['Con dudas', 'amb'], CONFIRMAR: ['Por confirmar', 'azul'], OK: ['Validada', 'ok'] };

  // Revisa cada ubicación contra el país, su municipio, los demás clientes y el lugar donde de verdad se entregó.
  function revisarGeo(puntos, entregas, muni) {
    const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }, porMuni = new Map(), iguales = new Map();
    puntos.filter(conGps).forEach((p) => { if (p.municipio_id) porMuni.set(p.municipio_id, [...(porMuni.get(p.municipio_id) || []), p]); const k = `${num(p.latitud).toFixed(5)},${num(p.longitud).toFixed(5)}`; iguales.set(k, [...(iguales.get(k) || []), p]); });
    puntos.forEach((p) => {
      const d = []; p.limpia = limpiar(p.direccion);
      if (conGps(p)) {
        const g = pt(p), e = entregas.get(p.id), mm = porMuni.get(p.municipio_id) || [];
        if (g.lat < PAIS.sur || g.lat > PAIS.norte || g.lng < PAIS.oeste || g.lng > PAIS.este) d.push('Está fuera de Guatemala');
        if (e && e.veces >= 2) { const m = km(g, pt(e)) * 1000; if (m > 300) d.push(`Se entrega a ${m >= 1000 ? `${r2(m / 1000)} km` : `${Math.round(m)} m`} de aquí (${e.veces} entregas)`); }
        if (mm.length >= 5) { const c = { lat: med(mm.map((x) => num(x.latitud))), lng: med(mm.map((x) => num(x.longitud))) }, k = km(g, c); if (k > 25) d.push(`Está a ${Math.round(k)} km de los demás clientes de ${muni(p)}`); }
        const ig = (iguales.get(`${g.lat.toFixed(5)},${g.lng.toFixed(5)}`) || []).filter((x) => x !== p && limpiar(x.direccion).texto !== p.limpia.texto); if (ig.length) d.push(`Mismo lugar que ${ig[0].nombre}, con otra dirección`);
      } else if (!p.limpia.texto) d.push('No tiene dirección escrita');
      p.dudas = d; p.estadoGeo = !conGps(p) ? 'SIN' : d.length ? 'DUDA' : p.geo_por_confirmar ? 'CONFIRMAR' : 'OK';
    });
  }

  window.PANTALLAS['dr-geocodificar'] = function (cont) {
    const ctx = Z.abrir(cont, 'Geocodificación y validación', 'ti-map-search', 'mi-geo', GRUPO), { sb } = ctx;
    const f = { estado: '', buscar: '' };
    let B = null, puntos = [], entregas = new Map(), actual = null, res = [], elegida = null, corriendo = false, turno = 0, marca = null;
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      const mio = ++turno; corriendo = false;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-map-search'); return; }
      try {
        B = await base(ctx);
        const [p, e, v] = await Promise.all([leerTodo(() => sb.from('dr_puntos').select('*').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('nombre').order('id')), sb.rpc('dr_puntos_entregas', { p_loc: ctx.sel.loc }), sb.from('dr_puntos').select('geo_por_confirmar').limit(1)]);
        if (e.error) throw e.error; if (v.error) throw v.error; if (mio !== turno) return;
        puntos = p; entregas = new Map((e.data || []).map((x) => [x.punto_id, x]));
      } catch (e) { ctx.filtros(''); return sinScript(ctx, e); }
      validar(); actual = puntos.find((x) => x.id === actual?.id) || visibles()[0] || null; pintarFiltros(); pintar();
    }
    const muni = (p) => B.munis.find((m) => m.id === p.municipio_id)?.nombre || '', depto = (p) => B.deptos.find((d) => d.id === p.departamento_id)?.nombre || '';
    const validar = () => revisarGeo(puntos, entregas, muni);
    const visibles = () => { const q = f.buscar.trim().toLowerCase(); return puntos.filter((p) => (!f.estado || p.estadoGeo === f.estado) && (!q || `${p.nombre} ${p.direccion || ''} ${muni(p)}`.toLowerCase().includes(q))); };
    const n = (e) => puntos.filter((p) => p.estadoGeo === e).length;
    function pintarFiltros() {
      ctx.filtros(`<label class="campo"><span>Estado</span><select name="estado">${opts([['', 'Todos'], ...Object.entries(GEO).map(([k, x]) => [k, x[0]])], f.estado)}</select></label><label class="campo cx-prov"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Cliente, dirección…" autocomplete="off"></label><div class="ec-kpis dr-bloq-k"></div>`,
        `${ctx.admin ? (corriendo ? bot('parar', 'ti-player-stop', 'Detener') : bot('todas', 'ti-wand', 'Ubicar las pendientes', 'primario-sm', 'title="Busca en el mapa la dirección de los puntos que no tienen ubicación"')) : ''}${EXPORTA}`);
    }
    function pintar() {
      const ls = visibles(); kpis(ctx, [['Validadas', n('OK')], ['Por confirmar', n('CONFIRMAR')], ['Con dudas', n('DUDA'), n('DUDA') ? 'ec-alerta' : ''], ['Sin ubicación', n('SIN'), n('SIN') ? 'ec-alerta' : '']]);
      const tabla = lista([['Cliente o punto'], ['Dirección registrada'], ['Dirección limpia'], ['Municipio'], ['Estado'], ['Qué revisar']], ls.slice(0, 500).map((p) => `<tr class="dr-fila${p === actual ? ' actual' : ''}" data-id="${p.id}"><td class="fuerte">${esc(p.nombre)}</td><td>${esc(p.direccion || '')}</td><td>${esc(p.limpia.texto)}</td><td>${esc(muni(p))}</td><td>${chip(...GEO[p.estadoGeo])}</td><td title="${esc(p.dudas.join('. '))}">${p.dudas.map((d) => `<span>${esc(d)}</span>`).join('. ')}</td></tr>`).join(''), puntos.length ? 'Ninguno con ese filtro.' : 'No hay puntos de entrega. Créalos en «Puntos de entrega y georreferencia».');
      marco(cont, ctx, tabla, ficha()); mapear();
    }
    function ficha() {
      const p = actual; if (!p) return '<form class="dr-ficha"><p class="ck-elige"><i class="ti ti-map-search" aria-hidden="true"></i> Elige un punto de la lista.</p></form>';
      const e = entregas.get(p.id), dis = ctx.admin ? '' : 'disabled', ops = opciones();
      return `<form class="dr-ficha" novalidate><div class="cl-banda"><i class="ti ti-map-pin" aria-hidden="true"></i><span>${esc(p.nombre)}</span>${chip(...GEO[p.estadoGeo])}<span class="dr-bloq-m">${esc([muni(p), depto(p)].filter(Boolean).join(' · '))}</span><span class="dr-esp"></span>${conGps(p) ? `${dato('Precisión', p.precision_m ? `±${Math.round(num(p.precision_m))} m` : '')}${dato('Ubicó', [p.georef_por, p.georef_en ? horaGt(p.georef_en) : ''].filter(Boolean).map(esc).join(' · '))}` : ''}
          ${ctx.admin ? `<div class="dr-ficha-acc"><button type="submit" class="boton primario-sm"><i class="ti ti-map-pin-check" aria-hidden="true"></i> Confirmar ubicación</button></div>` : ''}</div><p class="modal-error tk-error" role="alert"></p>
        <div class="dr-bloq-s">${sec('Dirección', 'ti-home', `<div class="dr-sec-g">${campo('Dirección registrada', `<input name="direccion" value="${esc(p.direccion || '')}" maxlength="250" ${dis}>`, 'dr-4')}${campo('Como se busca en el mapa', `<input name="limpia" value="${esc(p.geo_direccion && conGps(p) ? p.geo_direccion : p.limpia.texto)}" maxlength="250" ${dis}>`, 'dr-4')}
            ${campo('Departamento', `<select name="departamento_id" ${dis}>${opts(B.deptos.map((d) => [d.id, d.nombre]), p.departamento_id, '')}</select>`, 'dr-2')}${campo('Municipio', `<select name="municipio_id" ${dis}>${opts(B.munis.filter((m) => !p.departamento_id || m.departamento_id === p.departamento_id).map((m) => [m.id, m.nombre]), p.municipio_id, '')}</select>`)}${campo('Zona', `<input name="zona" value="${esc(p.zona || p.limpia.zona)}" maxlength="20" ${dis}>`)}</div>`)}
          ${sec('Ubicaciones encontradas', 'ti-list-search', `<div class="mi-op">${ops.map((o, i) => `<label class="${elegida === o ? 'elegida' : ''}"><input type="radio" name="op" value="${i}" ${elegida === o ? 'checked' : ''} ${dis}><span>${chip(...NIVEL[o.nivel])}${o.otraZona ? chip('Otra zona', 'mal') : ''}<small>${esc(o.texto)}</small></span></label>`).join('') || `<p class="tk-tenue">${p.buscada ? 'El mapa no encontró esta dirección: marca el lugar con un clic en el mapa.' : 'Presiona «Buscar en el mapa» o marca el lugar con un clic en el mapa.'}</p>`}</div>
            ${ctx.admin ? `<div class="mi-pie">${bot('buscar', 'ti-search', 'Buscar en el mapa')}<small class="tk-tenue">Datos de &copy; OpenStreetMap. Solo se envía la dirección.</small></div>` : ''}`)}
          ${sec('Lugar', 'ti-map-2', `<div class="dr-mapa dr-mapa-ficha"></div>${p.dudas.length ? `<ul class="mi-dudas">${p.dudas.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}`, 'dr-bloq-mapa')}</div></form>`;
    }
    const opciones = () => { const e = entregas.get(actual?.id); return [...(e ? [e.op ||= { lat: num(e.latitud), lng: num(e.longitud), nivel: 'ENTREGAS', precision: Math.max(20, num(e.separacion_m)), texto: `Centro de ${e.veces} entregas hechas aquí, separadas ${e.separacion_m} m entre sí` }] : []), ...res]; };
    async function mapear() {
      const el = ctx.pDet.querySelector('.dr-mapa-ficha'), p = actual; if (!el || !p) return; const c = elegida || (conGps(p) ? pt(p) : null), ops = opciones(), otra = entregas.get(p.id);
      const [L, m] = await mapaEn(el, { centro: c ? [c.lat, c.lng] : otra ? [num(otra.latitud), num(otra.longitud)] : D.GUATE, zoom: c || otra ? 16 : 11 }); if (!m || p !== actual || !el.isConnected) return;
      ops.forEach((o, i) => { if (o !== elegida) L.circleMarker([o.lat, o.lng], { radius: 8, color: o.nivel === 'ENTREGAS' ? '#1f9d74' : '#7a8699', fillOpacity: 0.35 }).bindTooltip(esc(NIVEL[o.nivel][0])).on('click', () => elegir(o)).addTo(m); });
      marca = null; const poner = (g) => { if (marca) marca.setLatLng([g.lat, g.lng]); else { marca = L.marker([g.lat, g.lng], { draggable: ctx.admin, icon: L.divIcon({ html: '<div class="dr-pin" style="--c:#c92a2a">!</div>', className: 'dr-pin-caja', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(m); marca.on('dragend', () => { const q = marca.getLatLng(); elegida = { lat: q.lat, lng: q.lng, nivel: 'MAPA', precision: null }; }); } };
      if (c) poner(c); if (ctx.admin) m.on('click', (e) => { elegida = { lat: e.latlng.lat, lng: e.latlng.lng, nivel: 'MAPA', precision: null }; ctx.pDet.querySelectorAll('[name=op]').forEach((x) => { x.checked = false; }); poner(e.latlng); });
    }
    function elegir(o) { elegida = o; const g = leer(); pintar(); if (g) escribir(g); }
    const leer = () => { const el = ctx.pDet.querySelector('.dr-ficha')?.elements; return el?.direccion ? Object.fromEntries(['direccion', 'limpia', 'departamento_id', 'municipio_id', 'zona'].map((k) => [k, el[k].value])) : null; };
    const escribir = (g) => { const el = ctx.pDet.querySelector('.dr-ficha').elements; Object.entries(g).forEach(([k, v]) => { el[k].value = v; }); };
    function abrirP(p) { actual = p; res = p?.res || []; elegida = null; pintar(); }
    async function buscar() {
      const g = leer(), p = actual, b = ctx.pDet.querySelector('[data-accion=buscar]'), er = ctx.pDet.querySelector('.modal-error'); if (!g.limpia.trim()) { er.textContent = 'Escribe la dirección que se va a buscar.'; return; }
      b.disabled = true; er.textContent = '';
      try { const rs = await ubicarDireccion(limpiar(g.limpia), B.munis.find((m) => String(m.id) === g.municipio_id)?.nombre, B.deptos.find((m) => String(m.id) === g.departamento_id)?.nombre, g.zona); p.res = rs; p.buscada = true; if (p !== actual) return; res = rs; elegida = rs[0] || elegida; pintar(); escribir(g); }
      catch (e) { b.disabled = false; er.textContent = e.message === 'Failed to fetch' ? 'No hay conexión con el servicio de mapas.' : e.message; }
    }
    const quien = () => (window.FIN.perfil()?.usuario || '').toUpperCase();
    const datosGeo = (o, limpia, confirmar) => ({ latitud: Math.round(o.lat * 1e7) / 1e7, longitud: Math.round(o.lng * 1e7) / 1e7, precision_m: o.precision, georef_en: new Date().toISOString(), georef_por: quien(), geo_origen: o.nivel === 'ENTREGAS' ? 'ENTREGAS' : o.nivel === 'MAPA' ? 'MAPA' : 'DIRECCIÓN', geo_direccion: limpia || null, geo_por_confirmar: confirmar });
    async function guardar(form) {
      const p = actual, g = leer(), er = form.querySelector('.modal-error'), o = elegida || (conGps(p) ? null : undefined); er.textContent = '';
      if (o === undefined) { er.textContent = 'Elige una ubicación encontrada o marca el lugar en el mapa.'; return; }
      const d = { direccion: g.direccion.trim().toUpperCase() || null, departamento_id: Number(g.departamento_id) || null, municipio_id: Number(g.municipio_id) || null, zona: g.zona.trim().toUpperCase() || null, geo_por_confirmar: false, ...(o ? datosGeo(o, g.limpia.trim(), false) : {}) };
      const b = form.querySelector('[type=submit]'); b.disabled = true; const { data, error } = await sb.from('dr_puntos').update(d).eq('id', p.id).select('*').single(); b.disabled = false; if (error) { er.textContent = err(error); return; }
      const ls = visibles(), i = ls.indexOf(p); Object.assign(p, data); validar(); aviso('Ubicación confirmada'); const v = visibles(); abrirP(v.includes(p) ? p : v[i] || v.at(-1) || null);
    }
    // Una por una, a un segundo cada búsqueda. Lo que sale de la dirección queda «Por confirmar».
    async function todas() {
      const ps = puntos.filter((p) => p.estadoGeo === 'SIN' && (p.limpia.texto || entregas.get(p.id)?.veces >= 2)); if (!ps.length) return aviso('No hay puntos pendientes con dirección escrita');
      const conD = ps.filter((p) => !(entregas.get(p.id)?.veces >= 2)).length;
      if (!confirm(`¿Ubicar ${ps.length} punto(s)?\n\nLa dirección se busca en OpenStreetMap (solo se envía la dirección, sin el nombre del cliente)${conD ? ` y tarda cerca de ${Math.max(1, Math.round((conD * 2.2) / 60))} min` : ''}. Quedan «Por confirmar» para que las revises.`)) return;
      const mio = turno; corriendo = true; pintarFiltros(); pintar(); let bien = 0, zona = 0, no = 0, i = 0, corte = '';
      for (const p of ps) {
        if (!corriendo || mio !== turno || !cont.isConnected) break; i++; const b = ctx.pFil.querySelector('[data-accion=parar]'); if (b) b.lastChild.textContent = ` Detener (${i} de ${ps.length})`;
        try {
          const e = entregas.get(p.id); let o = e?.veces >= 2 && e.separacion_m <= 200 ? { lat: num(e.latitud), lng: num(e.longitud), nivel: 'ENTREGAS', precision: Math.max(20, num(e.separacion_m)) } : null;
          if (!o && p.limpia.texto) { const rs = await ubicarDireccion(p.limpia, muni(p), depto(p), p.zona); p.res = rs; p.buscada = true; const r = rs[0]; if (r && !r.otraZona && r.nivel !== 'ZONA') o = r; else if (r) { zona++; continue; } }
          if (!o) { no++; continue; }
          const { data, error } = await sb.from('dr_puntos').update(datosGeo(o, p.limpia.texto, o.nivel !== 'ENTREGAS')).eq('id', p.id).select('*').single(); if (error) throw new Error(err(error)); Object.assign(p, data); bien++;
        } catch (e) { corte = e.message === 'Failed to fetch' ? 'Sin conexión con el servicio de mapas.' : e.message; break; }
      }
      if (mio !== turno) return; corriendo = false; validar(); pintarFiltros(); abrirP(actual);
      aviso(`${bien} ubicadas · ${zona} solo con la zona (elige el lugar) · ${no} sin encontrar${corte ? ` · ${corte}` : ''}`);
    }
    function exportar(formato) {
      salida(formato, { titulo: 'Validación de ubicaciones', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Ubicaciones', archivo: 'validacion_ubicaciones', parametros: [`Empresa: ${empresaDe(ctx)}`], columnas: [col('Cliente o punto', 'texto', 30), col('Dirección registrada', 'texto', 38), col('Dirección limpia', 'texto', 38), col('Municipio', 'texto', 16), col('Latitud', 'texto', 11), col('Longitud', 'texto', 11), col('Estado', 'texto', 14), col('Qué revisar', 'texto', 40)],
        filas: visibles().map((p) => ({ valores: [p.nombre, p.direccion || '', p.limpia.texto, muni(p), conGps(p) ? String(p.latitud) : '', conGps(p) ? String(p.longitud) : '', GEO[p.estadoGeo][0], p.dudas.join('. ')] })) });
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e), t = e.target; if (c === 'org' || c === 'loc') { actual = null; return cargar(); } if (t.name === 'estado') { f.estado = t.value; return abrirP(visibles().includes(actual) ? actual : visibles()[0] || null); } if (t.name === 'op') return elegir(opciones()[Number(t.value)]); if (t.name === 'direccion') t.form.elements.limpia.value = limpiar(t.value).texto; if (t.name === 'departamento_id') t.form.elements.municipio_id.innerHTML = opts(B.munis.filter((m) => String(m.departamento_id) === t.value).map((m) => [m.id, m.nombre]), '', ''); });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar') { f.buscar = e.target.value; pintar(); } });
    cont.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('.dr-ficha') && actual && ctx.admin) guardar(e.target); });
    cont.addEventListener('click', (e) => { const tr = e.target.closest('tr.dr-fila'); if (tr) return abrirP(puntos.find((p) => String(p.id) === tr.dataset.id)); const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'todas') todas(); else if (a === 'parar') corriendo = false; else if (a === 'buscar') buscar(); else if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL'); });
    iniciar();
  };

  // ===================== Datos comunes de los recorridos =====================
  // Paradas pendientes de unos viajes, agrupadas por punto, con su peso, compromiso y prioridad.
  async function leerParadas(ctx, viajes) {
    const { sb } = ctx, ids = viajes.map((v) => v.id), ps = await enLotes(ids, (l) => sb.from('dr_viaje_paradas').select('id, viaje_id, punto_id, orden, estado, llegada_en').in('viaje_id', l).order('orden').order('id')), pi = ps.map((p) => p.id);
    const [pp, pe] = await Promise.all([enLotes(pi, (l) => sb.from('dr_parada_productos').select('id, parada_id, producto_id, cantidad, entregada').in('parada_id', l).order('id')), enLotes(pi, (l) => sb.from('dr_pedidos').select('id, numero, parada_id, entrega_fecha, entrega_hasta, prioridad, dr_pedido_lineas(producto_id, cantidad, peso_kg, volumen_m3, temperatura)').in('parada_id', l).order('id'))]);
    return { ps, pp, pe };
  }
  const PRI = { ALTA: 2, MEDIA: 1, BAJA: 0 };
  function unidad(p, { prods = [], pedidos = [], fichas, f, ...x }) {
    const c = M.cargaDe(prods, pedidos.flatMap((d) => d.dr_pedido_lineas || []), fichas), hoy = pedidos.filter((d) => d.entrega_fecha === f && d.entrega_hasta).map((d) => R.aMin(d.entrega_hasta));
    return { p, kg: c.kg, m3: c.m3, temp: c.temp, sin: c.sin, limite: hoy.length ? Math.min(...hoy) : null, vencido: pedidos.some((d) => d.entrega_fecha < f), prioridad: [p.prioridad, ...pedidos.map((d) => d.prioridad)].reduce((a, b) => (PRI[b] > PRI[a] ? b : a), 'BAJA'), paradas: [], pedidos: [], ...x };
  }
  const deLineas = (pe) => pe.flatMap((d) => (d.dr_pedido_lineas || []).map((l) => ({ producto_id: l.producto_id, cantidad: l.cantidad })));
  // Mapa de varios recorridos con su color; el elegido resalta.
  function dibujarPlan(L, mapa, capa, P, sel, extra = []) {
    if (capa) mapa.removeLayer(capa); const g = L.featureGroup().addTo(mapa), ll = (x) => [x.lat, x.lng];
    P.forEach((r) => {
      if (!r.us.length) return; const yo = r.v.k === sel, op = !sel || yo ? 1 : 0.25, rec = r.E?.recoge ? r.us.find((u) => u.recoge)?.recoge : null;
      const linea = [r.v.origen, rec, ...r.us.map((u) => pt(u.p)), r.v.regresa === false ? null : r.v.destino || r.v.origen].filter(Boolean).map(ll); L.polyline(linea, { color: r.color, weight: yo ? 4 : 2.5, opacity: op * 0.85 }).addTo(g);
      r.us.forEach((u, i) => { const m = D.marcador(L, ll(pt(u.p)), i + 1, { color: r.color, titulo: `${r.nombre} · ${u.p.nombre}` }).bindPopup(`<b>${esc(u.p.nombre)}</b><br>${esc(r.nombre)} · ${esc(r.E.ls[i].llega)}`).addTo(g); m.setOpacity(op); if (yo) m.setZIndexOffset(500); });
    });
    extra.forEach((x) => D.marcador(L, ll(x.g), x.t, { color: x.color || '#d9480f', bodega: x.bodega, titulo: x.titulo }).addTo(g)); return g;
  }
  const paradasHtml = (r, mover) => `<table><thead><tr><th class="num">No.</th><th>Llegada</th><th>Cliente o punto</th><th>Dirección</th><th class="num">Km</th><th class="num">Peso kg</th><th>Compromiso</th><th>Revisar</th>${mover ? '<th>Vehículo</th>' : ''}</tr></thead><tbody>${r.us.map((u, i) => { const l = r.E.ls[i]; return `<tr><td class="num">${i + 1}</td><td class="fuerte">${l.llega}</td><td class="fuerte">${u.prioridad === 'ALTA' ? '<i class="ti ti-flag pc-rojo" role="img" aria-label="Prioridad alta" title="Prioridad alta"></i> ' : ''}${esc(u.p.nombre)}${u.nueva ? ` ${chip('Nueva', 'azul')}` : ''}</td><td>${esc(u.p.direccion || '')}</td><td class="num">${fmt.monto(l.km)}</td><td class="num">${cant(r2(u.kg))}</td><td>${u.limite != null ? R.hhmm(u.limite) : ''}</td><td>${l.avisos.map((a) => `<span class="${a.grave ? 'pc-rojo' : 'tk-tenue'}">${esc(R.frase(a))}</span>`).join('. ')}</td>${mover ? `<td><select data-mover="${u.id}" aria-label="Pasar a otro vehículo">${mover(r)}</select></td>` : ''}</tr>`; }).join('') || `<tr><td colspan="9" class="tk-vacio">Este vehículo no lleva paradas.</td></tr>`}</tbody></table>`;

  // ===================== Optimización de rutas =====================
  window.PANTALLAS['dr-optimizar'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Optimización de rutas', icono: 'ti-route-alt-left', clase: 'bk-movimientos bm-solo cx-rep dr-gl dr-tv mi-opt', grupo: GRUPO }), { sb } = ctx;
    const f = { fecha: D.hoy(), incluir: 'TODO', criterio: 'MIXTO', salida: '07:00', extra: 60, bodega: '' };
    if (pedido) { Object.assign(f, pedido); pedido = null; }
    let B = null, G = null, autos = [], us = [], sinGps = [], P = null, fuera = [], antes = null, sel = null, vista = 'paradas', turno = 0, ocupado = false, mapa = null, capa = null, L = null, medido = null;
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      const mio = ++turno; P = null; sel = null; antes = null; mapa = null; capa = null; fuera = [];
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-route-alt-left'); return; }
      const loc = ctx.sel.loc;
      try {
        B = await base(ctx);
        const prueba = await sb.from('dr_optimizaciones').select('id').limit(1); if (prueba.error) throw prueba.error;
        const [g, pu, vi, pe, fi, di] = await Promise.all([R.cargar(ctx), leerTodo(() => sb.from('dr_puntos').select('*').eq('localidad_id', loc).order('id')), sb.from('dr_viajes').select('*').eq('localidad_id', loc).eq('fecha', f.fecha).neq('estado', 'ANULADO').order('numero'),
          leerTodo(() => sb.from('dr_pedidos').select('id, numero, punto_id, entrega_fecha, entrega_hasta, prioridad, dr_pedido_lineas(producto_id, cantidad, peso_kg, volumen_m3, temperatura)').eq('localidad_id', loc).eq('estado', 'PENDIENTE').lte('entrega_fecha', f.fecha).order('id')),
          leerTodo(() => sb.from('dr_productos').select('*').eq('localidad_id', loc).order('producto_id')), sb.from('dr_disponibilidad').select('rutero_id, vehiculo_id, estado').eq('localidad_id', loc).eq('fecha', f.fecha)]);
        if (vi.error) throw vi.error; if (di.error) throw di.error; const viajes = vi.data || [], plan = viajes.filter((v) => v.estado === 'PLANIFICADO'), X = await leerParadas(ctx, plan); if (mio !== turno) return;
        G = g; medido = g.ia.trafico; armar({ puntos: new Map(pu.map((p) => [p.id, p])), viajes, plan, X, pedidos: pe, fichas: new Map(fi.map((x) => [x.producto_id, x])), dispo: di.data || [] });
      } catch (e) { if (mio === turno) { ctx.filtros(''); sinScript(ctx, e); } return; }
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label><label class="campo"><span>Qué se reparte</span><select name="incluir">${opts([['TODO', 'Pedidos y viajes planificados'], ['PEDIDOS', 'Solo pedidos pendientes']], f.incluir)}</select></label>
        <label class="campo"><span>Se busca</span><select name="criterio">${opts(Object.entries(M.CRITERIOS).map(([k, c]) => [k, c.t]), f.criterio)}</select></label><label class="campo"><span>Hora de salida</span><input type="time" name="salida" value="${f.salida}"></label><label class="campo"><span>Horas extra</span><select name="extra">${opts([[0, 'No permitir'], [60, 'Hasta 1 hora'], [120, 'Hasta 2 horas'], [240, 'Hasta 4 horas']], f.extra)}</select></label>
        <label class="campo"><span>Bodega de salida</span><select name="bodega">${opts(bodegas().map((b) => [b.id, `${b.codigo} · ${b.nombre}`]), f.bodega)}</select></label>`, '<span data-botones></span>');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-gl-p"><div class="ec-kpis"></div><p class="mi-nota" hidden></p><div class="dr-gl-g"><aside class="dr-vivo-l"></aside><section class="dr-gl-d"><div class="dr-mapa dr-gl-mapa"></div><div class="rp-pestanas" role="tablist"></div><div class="dr-gl-tabla pc-lineas cx-tabla iv-tabla pr-tabla"></div></section></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); botones(); pintar(); [L, mapa] = await mapaEn(ctx.pDet.querySelector('.dr-gl-mapa'), { zoom: 11 }); if (mio === turno) dibujar(true);
    }
    const bodegas = () => B.bodegas.filter((b) => !B.vehiculos.some((v) => v.bodega_id === b.id));
    function botones() { const el = cont.querySelector('[data-botones]'); if (el) el.innerHTML = `${ctx.admin ? `${bot('calcular', 'ti-wand', P ? 'Volver a calcular' : 'Calcular', P ? 'secundario-sm' : 'primario-sm', ocupado ? 'disabled' : '')}${P?.some((r) => r.us.length) ? bot('aplicar', 'ti-check', 'Aplicar el plan', 'primario-sm', ocupado ? 'disabled' : '') : ''}` : ''}${P ? EXPORTA : ''}`; }
    function armar({ puntos, viajes, plan, X, pedidos, fichas, dispo }) {
      if (!bodegas().some((b) => String(b.id) === String(f.bodega))) { const u = new Map(); [...viajes.map((v) => v.bodega_id)].forEach((b) => u.set(b, (u.get(b) || 0) + 1)); f.bodega = String([...u].sort((a, b) => b[1] - a[1])[0]?.[0] || bodegas().find(conGps)?.id || bodegas()[0]?.id || ''); }
      const de = (k, id) => dispo.find((x) => x[k] === id)?.estado, libreR = (r) => r.activo !== false && ['PILOTO', undefined].includes(r.rol) && ['PRESENTE', 'TARDE', undefined].includes(de('rutero_id', r.id)), usados = new Set(viajes.map((v) => v.piloto_id));
      autos = B.vehiculos.filter((v) => v.estado !== 'INACTIVO').map((veh) => {
        const mios = viajes.filter((v) => v.vehiculo_id === veh.id), viaje = mios.find((v) => v.estado === 'PLANIFICADO'), otro = mios.find((v) => ['CARGANDO', 'EN RUTA'].includes(v.estado)), e = de('vehiculo_id', veh.id);
        const no = ['EN TALLER', 'FUERA DE SERVICIO'].includes(e) || (veh.estado === 'TALLER' && !e) ? 'En taller' : otro ? (otro.estado === 'CARGANDO' ? 'Ya se está cargando' : 'En ruta') : '';
        const suyo = B.ruteros.find((r) => r.vehiculo_id === veh.id && libreR(r) && !usados.has(r.id)); if (!viaje?.piloto_id && suyo && !no) usados.add(suyo.id);
        return { k: `v${veh.id}`, veh, viaje, no, usar: !no, piloto_id: viaje?.piloto_id || (no ? null : suyo?.id) || null, ayudante_id: viaje?.ayudante_id || null };
      });
      autos.forEach((a) => { if (!a.piloto_id && !a.no) { const r = B.ruteros.find((x) => libreR(x) && !usados.has(x.id)); if (r) { a.piloto_id = r.id; usados.add(r.id); } } a.falta = de('rutero_id', a.piloto_id); });
      const por = new Map(), toma = (pid) => { if (!por.has(pid)) por.set(pid, { prods: [], pedidos: [], paradas: [], ids: [], actual: null }); return por.get(pid); };
      X.ps.filter((p) => p.estado === 'PENDIENTE' && p.punto_id).forEach((p) => { const u = toma(p.punto_id), v = plan.find((y) => y.id === p.viaje_id); u.paradas.push(p.id); u.actual ||= `v${v.vehiculo_id}`; u.orden ??= p.orden; u.prods.push(...X.pp.filter((y) => y.parada_id === p.id)); u.pedidos.push(...X.pe.filter((y) => y.parada_id === p.id)); });
      pedidos.forEach((d) => { const u = toma(d.punto_id); u.ids.push(d.id); u.pedidos.push(d); u.prods.push(...deLineas([d])); });
      us = []; sinGps = []; let id = 0;
      for (const [pid, x] of por) { const p = puntos.get(pid); if (!p) continue; const u = unidad(p, { prods: x.prods, pedidos: x.pedidos, fichas, f: f.fecha, id: ++id, paradas: x.paradas, pedidos_ids: x.ids, actual: x.actual, orden: x.orden, nueva: !x.paradas.length }); (conGps(p) ? us : sinGps).push(u); }
    }
    // Vehículo listo para el motor: salida, turno, tráfico de su bodega y personal.
    function auto(a) {
      const b = B.bodegas.find((x) => x.id === (a.viaje?.bodega_id || Number(f.bodega))), p = B.ruteros.find((r) => r.id === a.piloto_id), s = Math.max(R.aMin(f.salida) ?? 420, R.aMin(p?.turno_desde) ?? 0), h = R.aMin(p?.turno_hasta);
      return { k: a.k, veh: a.veh, bodega_id: b?.id, origen: conGps(b) ? pt(b) : null, regresa: true, salida: s, fin: h != null && h > s ? h : s + 480, minutos: R.minutosIa(G.ia, b?.id), personal: [p, B.ruteros.find((r) => r.id === a.ayudante_id)].filter(Boolean) };
    }
    const opE = () => ({ geocercas: G.geocercas, dias: [D.diaDe(f.fecha)], galon: G.galon, fecha: f.fecha });
    const vestir = (v, lista) => { const i = autos.findIndex((a) => a.k === v.k); return { v, us: lista, E: lista.length ? M.revisar(v, lista, opE()) : null, color: COLORES[i % COLORES.length], nombre: autos[i].veh.placa }; };
    const resumen = (ps) => { const c = ps.filter((r) => r.us.length), hs = c.map((r) => r.E.total); return { n: c.length, km: r2(c.reduce((t, r) => t + r.E.km, 0)), min: hs.reduce((a, b) => a + b, 0), q: r2(c.reduce((t, r) => t + r.E.costo.total, 0)), graves: c.reduce((t, r) => t + r.E.avisos.filter((a) => a.grave).length, 0), extra: c.reduce((t, r) => t + r.E.extra, 0), eq: M.equilibrio(hs) }; };
    async function calcular() {
      const usar = autos.filter((a) => a.usar && !a.no); if (!usar.length) return aviso('Marca al menos un vehículo disponible'); if (!us.length) return aviso('No hay pedidos ni paradas con ubicación para esta fecha');
      const vs = usar.map(auto); if (vs.some((v) => !v.origen)) return aviso('La bodega de salida no tiene ubicación: ponla en «Diseño de rutas»');
      const mio = turno, b = cont.querySelector('[data-accion=calcular]'); ocupado = true; b.disabled = true; b.innerHTML = '<i class="ti ti-loader-2" aria-hidden="true"></i> Calculando…'; await new Promise((r) => setTimeout(r, 30));
      // En «Solo pedidos» lo ya planificado no cambia de vehículo; si su vehículo no está marcado, no se toca.
      const mover = us.filter((u) => !u.actual || usar.some((a) => a.k === u.actual) || f.incluir === 'TODO').map((u) => ({ ...u, solo: f.incluir === 'PEDIDOS' ? u.actual : null }));
      try {
        const r = await M.planificar({ vehiculos: vs, unidades: mover, criterio: f.criterio, extraMax: Number(f.extra), ms: 3500, ...opE() }); if (mio !== turno) return;
        P = r.rutas.map((x) => vestir(x.v, x.us)); fuera = r.fuera; sel = null;
        // La comparación usa las mismas paradas: las que quedan sin asignar no cuentan como ahorro.
        const no = new Set(fuera.map((x) => x.u.id)), eran = us.filter((u) => u.actual && !no.has(u.id)); antes = resumen(autos.map((a) => vestir(auto(a), eran.filter((u) => u.actual === a.k).sort((x, y) => x.orden - y.orden)))); vista = fuera.length || sinGps.length ? 'fuera' : 'balance';
      } catch (e) { aviso(e.message); }
      ocupado = false; botones(); pintar(); dibujar(true);
    }
    // Cambio manual: entra en el mejor lugar del otro vehículo.
    function mover(id, k) {
      const de = P.find((r) => r.us.some((u) => u.id === id)), a = P.find((r) => r.v.k === k), u = de?.us.find((x) => x.id === id) || fuera.find((x) => x.u.id === id)?.u; if (!a || !u || de === a) return;
      if (de) Object.assign(de, vestir(de.v, de.us.filter((x) => x !== u))); fuera = fuera.filter((x) => x.u !== u);
      let m = null; for (let i = 0; i <= a.us.length; i++) { const l = a.us.slice(); l.splice(i, 0, u); const x = vestir(a.v, l), q = x.E.total + 30 * x.E.avisos.filter((y) => y.grave).length; if (!m || q < m.q) m = { q, x }; }
      Object.assign(a, m.x); pintar(); dibujar();
    }
    function pintar() {
      const k = ctx.pDet.querySelector('.ec-kpis'), l = ctx.pDet.querySelector('.dr-vivo-l'); if (!k) return; const r = P ? resumen(P) : null, A = antes?.n ? antes : null;
      const vs = (t, v, a, mejor, det) => `<div class="ec-kpi${mejor === false ? ' ec-alerta' : ''}"${window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b>${a ? `<small class="mi-antes"><span>Antes</span> ${a}</small>` : ''}</div>`;
      const detU = (t, xs) => D.det.ventana(t, [['Cliente', 'texto', (u) => u.p.nombre], ['Pedidos sin programar', 'suma', (u) => u.pedidos_ids.length], ['Paradas', 'suma', (u) => u.paradas.length], ['Peso kg', 'suma', (u) => u.kg], ['Volumen m³', 'suma', (u) => u.m3]], xs);
      const detR = (t) => D.det.ventana(t, [['Vehículo', 'texto', (x) => x.nombre], ['Paradas', 'suma', (x) => x.us.length], ['Km', 'suma', (x) => x.E.km], ['Horas', 'suma', (x) => x.E.total / 60], ['Horas extra', 'suma', (x) => x.E.extra / 60], ['Peso kg', 'suma', (x) => x.E.kg], ['Costo Q', 'monto', (x) => x.E.costo.total]], P.filter((x) => x.us.length), { abre: (x) => detU(x.nombre, x.us) });
      k.innerHTML = r ? `${vs('Vehículos', r.n, A && A.n, null, detR('Vehículos'))}${vs('Distancia', `${fmt.monto(r.km)} km`, A && `${fmt.monto(A.km)} km`, null, detR('Distancia'))}${vs('Horas de trabajo', horas(Math.round(r.min)), A && horas(Math.round(A.min)), null, detR('Horas de trabajo'))}${vs('Costo estimado', `Q ${fmt.monto(r.q)}`, A && `Q ${fmt.monto(A.q)}`, null, detR('Costo estimado'))}${vs('Diferencia entre vehículos', horas(Math.round(r.eq.rango)), A && horas(Math.round(A.eq.rango)))}${vs('Horas extra', horas(Math.round(r.extra)), A && horas(Math.round(A.extra)), r.extra > 0 ? false : null)}${vs('Sin asignar', fuera.length + sinGps.length, '', fuera.length + sinGps.length ? false : null)}`
        : `${kpi('Pedidos pendientes', us.concat(sinGps).reduce((t, u) => t + u.pedidos_ids.length, 0), '', detU('Pedidos pendientes', us.concat(sinGps).filter((u) => u.pedidos_ids.length)))}${kpi('Paradas ya planificadas', us.concat(sinGps).filter((u) => u.paradas.length).length, '', detU('Paradas ya planificadas', us.concat(sinGps).filter((u) => u.paradas.length)))}${kpi('Vehículos disponibles', autos.filter((a) => !a.no).length)}${kpi('Sin ubicación', sinGps.length, sinGps.length ? 'ec-alerta' : '', detU('Sin ubicación', sinGps))}${kpi('Tramos medidos', medido?.medido || 0)}`;
      const nota = ctx.pDet.querySelector('.mi-nota'), sinP = us.filter((u) => u.sin).length; nota.hidden = !!P; nota.innerHTML = P ? '' : `<i class="ti ti-info-circle" aria-hidden="true"></i> <span>Marca los vehículos que salen y presiona «Calcular». Nada se guarda hasta «Aplicar el plan».</span> ${medido?.propias ? `<span>Usa la velocidad medida en tus viajes para ${medido.propias} horas del día.</span>` : '<span>Todavía no hay suficientes viajes medidos: se calcula a 25 km/h.</span>'} ${sinP ? `<b>${sinP} parada(s) llevan productos sin peso registrado.</b>` : ''}`;
      l.innerHTML = autos.map((a, i) => { const x = P?.find((q) => q.v.k === a.k), E = x?.E, ps = B.ruteros.filter((q) => q.activo !== false && (q.rol === 'PILOTO' || q.id === a.piloto_id)); return `<div class="dr-vivo-v${sel === a.k ? ' elegido' : ''}${a.no ? ' mi-no' : ''}" data-k="${a.k}"><b><input type="checkbox" data-usar ${a.usar && !a.no ? 'checked' : ''} ${a.no || !ctx.admin ? 'disabled' : ''} aria-label="Usar ${esc(a.veh.placa)}"><span class="dr-color" style="--c:${COLORES[i % COLORES.length]}"></span><button type="button" class="mi-placa notranslate" translate="no" data-elegir ${E ? '' : 'disabled'}>${esc(a.veh.placa)}</button>${a.no ? chip(a.no, 'amb') : a.viaje ? `<span class="pc-marca">No. ${a.viaje.numero}</span>` : ''}</b>
          ${a.no ? '' : `<select data-piloto aria-label="Piloto" ${ctx.admin ? '' : 'disabled'}>${opts(ps.map((q) => [q.id, q.nombre]), a.piloto_id, 'Sin piloto')}</select>${doble(a) ? `<small class="pc-rojo"><span>Este piloto también va en</span> ${esc(doble(a).veh.placa)}</small>` : ''}`}
          ${E ? `<div class="mi-uso"><small>Horas</small>${barra(E.uso, `${Math.round(E.uso * 100)} % de su jornada`, usoClase(E.uso))}<small>${horas(Math.round(E.total))}</small>${E.conCapacidad ? `<small>Carga</small>${barra(E.carga, `${Math.round(E.carga * 100)} % de su capacidad`, E.carga > 1 ? 'mal' : 'azul')}<small>${Math.round(E.carga * 100)} %</small>` : ''}</div><small>${x.us.length} <span>paradas</span> · ${fmt.monto(E.km)} km · <span>regresa</span> ${E.fin}</small>` : P && !a.no && a.usar ? '<small>No hace falta que salga</small>' : ''}</div>`; }).join('') || '<p class="tk-vacio">No hay vehículos. Créalos en «Vehículos».</p>';
      pintarTabla();
    }
    function pintarTabla() {
      const pe = ctx.pDet.querySelector('.rp-pestanas'), c = ctx.pDet.querySelector('.dr-gl-tabla'); if (!P) { pe.innerHTML = ''; c.innerHTML = tablaUs(); return; }
      const nf = fuera.length + sinGps.length, av = P.filter((r) => r.us.length).flatMap((r) => r.E.avisos.map((a) => ({ ...a, r })));
      pe.innerHTML = [['balance', 'Balance', P.filter((r) => r.us.length).length], ['paradas', 'Paradas', P.reduce((t, r) => t + r.us.length, 0)], ['fuera', 'Sin asignar', nf], ['avisos', 'Avisos', av.length]].map(([v, t, n]) => `<button type="button" role="tab" aria-selected="${v === vista}" class="${v === vista ? 'activa' : ''}" data-vista="${v}"><span>${t}</span> <b>${n}</b></button>`).join('');
      const ops = (yo) => opts(P.map((r) => [r.v.k, r.nombre]), yo);
      if (vista === 'balance') { const ls = P.filter((r) => r.us.length); c.innerHTML = `<table><thead><tr><th>Vehículo</th><th>Piloto</th><th class="num">Paradas</th><th>Uso de la jornada</th><th class="num">Horas</th><th class="num">Extra</th><th>Uso de la capacidad</th><th class="num">Peso kg</th><th class="num">Km</th><th class="num">Costo Q</th></tr></thead><tbody>${ls.map((r) => `<tr class="dr-fila" data-k="${r.v.k}"><td class="fuerte"><span class="dr-color" style="--c:${r.color}"></span> ${esc(r.nombre)}</td><td>${esc(r.v.personal[0]?.nombre || 'Sin piloto')}</td><td class="num">${r.us.length}</td><td>${barra(r.E.uso, `${Math.round(r.E.uso * 100)} %`, usoClase(r.E.uso))} ${Math.round(r.E.uso * 100)} %</td><td class="num">${horas(Math.round(r.E.total))}</td><td class="num${r.E.extra ? ' pc-rojo' : ''}">${r.E.extra ? horas(Math.round(r.E.extra)) : ''}</td><td>${r.E.conCapacidad ? `${barra(r.E.carga, '', 'azul')} ${Math.round(r.E.carga * 100)} %` : 'Sin capacidad registrada'}</td><td class="num">${cant(r.E.kg)}</td><td class="num">${fmt.monto(r.E.km)}</td><td class="num">${fmt.monto(r.E.costo.total)}</td></tr>`).join('') || '<tr><td colspan="10" class="tk-vacio">Ningún vehículo quedó con paradas.</td></tr>'}</tbody></table>`; }
      else if (vista === 'paradas') { const ls = P.filter((r) => r.us.length && (!sel || r.v.k === sel)); c.innerHTML = ls.map((r) => `<h4 class="mi-h"><span class="dr-color" style="--c:${r.color}"></span> <span class="notranslate" translate="no">${esc(r.nombre)}</span> <small>${esc(r.v.personal[0]?.nombre || '')} · <span>sale</span> ${R.hhmm(r.v.salida)} · <span>regresa</span> ${r.E.fin}</small></h4>${paradasHtml(r, ctx.admin ? (x) => ops(x.v.k) : null)}`).join('') || '<p class="tk-vacio">Sin paradas.</p>'; }
      else if (vista === 'fuera') c.innerHTML = `<table><thead><tr><th>Cliente o punto</th><th>Dirección</th><th class="num">Peso kg</th><th>Motivo</th><th></th></tr></thead><tbody>${[...fuera.map(({ u, motivo }) => `<tr><td class="fuerte">${esc(u.p.nombre)}</td><td>${esc(u.p.direccion || '')}</td><td class="num">${cant(r2(u.kg))}</td><td>${esc(motivo)}</td><td>${ctx.admin ? `<select data-mover="${u.id}" aria-label="Asignar a un vehículo">${opts(P.map((r) => [r.v.k, r.nombre]), '', 'Asignar a…')}</select>` : ''}</td></tr>`), ...sinGps.map((u) => `<tr><td class="fuerte">${esc(u.p.nombre)}</td><td>${esc(u.p.direccion || '')}</td><td class="num">${cant(r2(u.kg))}</td><td>Sin ubicación en el mapa</td><td>${bot('geo', 'ti-map-search', 'Ubicar')}</td></tr>`)].join('') || '<tr><td colspan="5" class="tk-vacio">Todo quedó asignado.</td></tr>'}</tbody></table>`;
      else c.innerHTML = `<table><thead><tr><th>Vehículo</th><th class="num">Parada</th><th>Aviso</th></tr></thead><tbody>${av.sort((a, b) => b.grave - a.grave).map((a) => `<tr><td class="fuerte">${esc(a.r.nombre)}</td><td class="num">${a.i == null ? '' : a.i < 0 ? 'Regreso' : a.i + 1}</td><td class="${a.grave ? 'pc-rojo' : ''}">${esc(R.frase(a))}</td></tr>`).join('') || '<tr><td colspan="3" class="tk-vacio">Sin avisos: el plan cumple horarios y restricciones.</td></tr>'}</tbody></table>`;
    }
    const tablaUs = () => `<table><thead><tr><th>Cliente o punto</th><th>Dirección</th><th class="num">Pedidos</th><th class="num">Peso kg</th><th class="num">Volumen m³</th><th>Temperatura</th><th>Compromiso</th><th>Prioridad</th><th>Hoy va en</th></tr></thead><tbody>${[...sinGps, ...us].map((u) => `<tr><td class="fuerte">${esc(u.p.nombre)}</td><td>${conGps(u.p) ? esc(u.p.direccion || '') : `<span class="pc-rojo">Sin ubicación en el mapa</span>`}</td><td class="num">${u.pedidos_ids.length || ''}</td><td class="num">${cant(r2(u.kg))}</td><td class="num">${cant(Math.round(u.m3 * 1000) / 1000)}</td><td>${esc(u.temp)}</td><td>${u.vencido ? '<span class="pc-rojo">Atrasado</span>' : u.limite != null ? R.hhmm(u.limite) : ''}</td><td>${nivel(u.prioridad)}</td><td>${esc(autos.find((a) => a.k === u.actual)?.veh.placa || '')}</td></tr>`).join('') || '<tr><td colspan="9" class="tk-vacio">No hay pedidos pendientes ni viajes planificados para esta fecha.</td></tr>'}</tbody></table>`;
    function dibujar(encuadra) {
      if (!mapa) return; const b = B.bodegas.filter((x) => conGps(x) && (String(x.id) === String(f.bodega) || autos.some((a) => a.viaje?.bodega_id === x.id))).map((x) => ({ g: pt(x), t: 'B', bodega: true, titulo: x.nombre }));
      capa = dibujarPlan(L, mapa, capa, P || [], sel, [...b, ...(P ? fuera.map(({ u }) => ({ g: pt(u.p), t: '?', color: '#6b7280', titulo: u.p.nombre })) : us.map((u) => ({ g: pt(u.p), t: '•', color: u.nueva ? '#2f6fd6' : '#6b7280', titulo: u.p.nombre })))]);
      mapa.invalidateSize(); if (!encuadra || !capa.getLayers().length) return; const zona = P?.some((r) => r.us.length) ? L.latLngBounds(P.filter((r) => r.us.length).flatMap((r) => [r.v.origen, ...r.us.map((u) => pt(u.p))]).map((x) => [x.lat, x.lng])) : capa.getBounds(); mapa.fitBounds(zona.pad(0.08), { maxZoom: 14 });
    }
    // El mismo piloto en dos vehículos que salen.
    const doble = (a) => a.piloto_id && autos.find((x) => x !== a && !x.no && x.piloto_id === a.piloto_id && (P ? P.some((r) => r.v.k === x.k && r.us.length) && P.some((r) => r.v.k === a.k && r.us.length) : x.usar && a.usar));
    async function aplicar() {
      const vs = P.filter((r) => r.us.length).map((r) => { const a = autos.find((x) => x.k === r.v.k); return { viaje_id: a.viaje?.id || null, vehiculo_id: a.veh.id, piloto_id: a.piloto_id, ayudante_id: a.ayudante_id, bodega_id: r.v.bodega_id, paradas: r.us.map((u) => ({ punto_id: u.p.id, paradas: u.paradas, pedidos: u.pedidos_ids })) }; }), r = resumen(P), nf = fuera.length + sinGps.length;
      const quedan = fuera.filter((x) => x.u.paradas.length).length, sinPil = vs.filter((v) => !v.piloto_id).length;
      if (!confirm(`¿Aplicar el plan del ${fecha(f.fecha)}?\n\n${vs.length} vehículo(s), ${P.reduce((t, x) => t + x.us.length, 0)} paradas, ${fmt.monto(r.km)} km.${vs.some((v) => !v.viaje_id) ? `\nSe crean ${vs.filter((v) => !v.viaje_id).length} viaje(s) nuevos.` : ''}\nLos viajes planificados que queden sin paradas se anulan.${nf ? `\n${nf} parada(s) quedan sin asignar${quedan ? ` (${quedan} siguen en su viaje actual)` : ''}.` : ''}${sinPil ? `\n${sinPil} viaje(s) van sin piloto.` : ''}${autos.some(doble) ? '\nHay un piloto asignado a dos vehículos.' : ''}`)) return;
      ocupado = true; botones(); const { data, error } = await sb.rpc('dr_optimizacion_aplicar', { p_loc: ctx.sel.loc, p_fecha: f.fecha, p_viajes: vs, p_detalle: { criterio: f.criterio, km: r.km, minutos: Math.round(r.min), costo: r.q, km_antes: antes?.km || null } }); ocupado = false;
      if (error) { botones(); return aviso(err(error)); }
      aviso(`Plan aplicado: ${data.pedidos} pedido(s) programados, ${data.movidas} parada(s) cambiaron de vehículo${data.anulados ? `, ${data.anulados} viaje(s) anulados` : ''}. Sigue en «Carga y despacho».`); await cargar();
    }
    function exportar(formato) {
      const filas = P.filter((r) => r.us.length).flatMap((r) => [{ tipo: 'grupo', valores: [`${r.nombre} · ${r.v.personal[0]?.nombre || 'Sin piloto'} · ${r.us.length} paradas · ${fmt.monto(r.E.km)} km · ${horas(Math.round(r.E.total))}`] }, ...r.us.map((u, i) => ({ valores: [i + 1, r.E.ls[i].llega, u.p.nombre, u.p.direccion || '', r2(r.E.ls[i].km), r2(u.kg), u.limite != null ? R.hhmm(u.limite) : '', r.E.ls[i].avisos.map(R.frase).join('. ')] }))]);
      salida(formato, { titulo: 'Plan de rutas optimizado', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Plan', archivo: `plan_rutas_${f.fecha}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fecha(f.fecha)}`, `Se busca: ${M.CRITERIOS[f.criterio].t}`], columnas: [col('No.', 'numero', 7), col('Llegada', 'texto', 9), col('Cliente o punto', 'texto', 32), col('Dirección', 'texto', 36), col('Km', 'numero', 9), col('Peso kg', 'numero', 10), col('Compromiso', 'texto', 11), col('Revisar', 'texto', 34)], filas });
    }
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e), t = e.target; if (c === 'org' || c === 'loc') return cargar(); if (t.dataset.mover) return t.value && mover(Number(t.dataset.mover), t.value);
      const a = autos.find((x) => x.k === t.closest('[data-k]')?.dataset.k); if (t.matches('[data-usar]')) { a.usar = t.checked; return; } if (t.matches('[data-piloto]')) { a.piloto_id = Number(t.value) || null; const r = P?.find((x) => x.v.k === a.k); if (r) { r.v = auto(a); Object.assign(r, vestir(r.v, r.us)); } return pintar(); }
      if (t.closest('.bk-filtros') && t.name in f) { f[t.name] = t.value; if (t.name === 'fecha') { f.fecha ||= D.hoy(); return cargar(); } if (P) aviso('Presiona «Volver a calcular» para usar el cambio'); }
    });
    cont.addEventListener('click', (e) => {
      const v = e.target.closest('[data-vista]'); if (v) { vista = v.dataset.vista; pintarTabla(); return mapa?.invalidateSize(); } const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'calcular') return calcular(); if (a === 'aplicar') return aplicar(); if (a === 'geo') return ir('dr-geocodificar'); if (a === 'pdf' || a === 'excel') return exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
      const x = e.target.closest('[data-elegir], tr.dr-fila'); if (x && P) { const k = x.closest('[data-k]').dataset.k; sel = sel === k ? null : k; vista = 'paradas'; pintar(); dibujar(); }
    });
    iniciar();
  };

  // ===================== Balanceo de carga =====================
  window.PANTALLAS['dr-balanceo'] = function (cont) {
    const ctx = Z.abrir(cont, 'Balanceo de carga', 'ti-scale', 'mi-bal', GRUPO), { sb } = ctx;
    const f = { desde: D.hoy(), hasta: D.hoy(), por: 'vehiculo' };
    let B = null, G = null, viajes = [], filas = [], actual = null, turno = 0, puntos = new Map();
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-scale'); return; }
      ctx.filtros(`${rango(f)}<label class="campo"><span>Ver por</span><select name="por">${opts([['vehiculo', 'Vehículo'], ['persona', 'Persona']], f.por)}</select></label><div class="ec-kpis dr-bloq-k"></div>`, EXPORTA);
      if (malRango(f)) return aviso('Revisa las fechas: la inicial no puede ser posterior a la final.'); const mio = ++turno, loc = ctx.sel.loc;
      try {
        B = await base(ctx); const p = await sb.from('dr_optimizaciones').select('id').limit(1); if (p.error) throw p.error;
        const [g, v, fi] = await Promise.all([R.cargar(ctx), leerTodo(() => sb.from('dr_viajes').select('*').eq('localidad_id', loc).gte('fecha', f.desde).lte('fecha', f.hasta).neq('estado', 'ANULADO').order('id')), leerTodo(() => sb.from('dr_productos').select('*').eq('localidad_id', loc).order('producto_id'))]);
        const X = await leerParadas(ctx, v), ids = [...new Set(X.ps.map((q) => q.punto_id).filter(Boolean))], pu = await enLotes(ids, (l) => sb.from('dr_puntos').select('*').in('id', l).order('id')); if (mio !== turno) return;
        G = g; viajes = v; puntos = new Map(pu.map((q) => [q.id, q])); medir(X, new Map(fi.map((q) => [q.producto_id, q])));
      } catch (e) { if (mio === turno) sinScript(ctx, e); return; }
      agrupar(); actual = filas.find((x) => x.id === actual?.id) || filas[0] || null; pintar();
    }
    // Horas de cada viaje: las reales cuando ya salió y regresó; si no, las estimadas del recorrido.
    function medir(X, fichas) {
      viajes.forEach((v) => {
        const ps = X.ps.filter((p) => p.viaje_id === v.id), b = B.bodegas.find((x) => x.id === v.bodega_id), veh = B.vehiculos.find((x) => x.id === v.vehiculo_id), us = ps.filter((p) => puntos.get(p.punto_id)).map((p, i) => unidad(puntos.get(p.punto_id), { id: i + 1, prods: X.pp.filter((q) => q.parada_id === p.id), pedidos: X.pe.filter((q) => q.parada_id === p.id), fichas, f: v.fecha }));
        const E = us.length ? M.revisar({ k: 'x', veh, origen: conGps(b) ? pt(b) : null, regresa: true, salida: 420, fin: null, minutos: R.minutosIa(G.ia, b?.id) }, us, { galon: G.galon, geocercas: [], dias: [], fecha: v.fecha }) : null;
        const real = v.salida_en && v.regreso_en ? (new Date(v.regreso_en) - new Date(v.salida_en)) / 60000 : 0; v.real = real > 5 && real < 1440; v.min = v.real ? real : E?.total || 0; v.paradas = ps.length; v.kg = E?.kg || 0; v.uso = E?.conCapacidad ? E.carga : null;
        v.km = num(v.km_final) > num(v.km_inicial) && v.km_inicial != null ? num(v.km_final) - num(v.km_inicial) : E?.km || 0;
      });
    }
    const jornadaDe = (r) => { const a = R.aMin(r?.turno_desde), b = R.aMin(r?.turno_hasta); return a != null && b > a ? b - a : 480; };
    function agrupar() {
      const quien = f.por === 'vehiculo' ? B.vehiculos.filter((v) => v.estado !== 'INACTIVO').map((v) => ({ id: v.id, nombre: v.placa, sub: v.tipo, de: (x) => x.vehiculo_id === v.id })) : B.ruteros.filter((r) => r.activo !== false && ['PILOTO', 'AYUDANTE', undefined].includes(r.rol)).map((r) => ({ id: r.id, nombre: r.nombre, sub: r.rol || '', r, de: (x) => x.piloto_id === r.id || x.ayudante_id === r.id }));
      filas = quien.map((q) => {
        const vs = viajes.filter(q.de).sort((x, y) => String(x.fecha).localeCompare(y.fecha) || x.numero - y.numero), dias = new Map(); vs.forEach((v) => dias.set(v.fecha, (dias.get(v.fecha) || 0) + v.min)); const jor = (v) => jornadaDe(q.r || B.ruteros.find((r) => r.id === v?.piloto_id)), j = vs.length ? jor(vs[0]) : jor(), min = vs.reduce((t, v) => t + v.min, 0), extra = [...dias.values()].reduce((t, m) => t + Math.max(0, m - j), 0), cs = vs.filter((v) => v.uso != null);
        const uso = dias.size ? min / (dias.size * j) : 0, carga = cs.length ? cs.reduce((t, v) => t + v.uso, 0) / cs.length : null;
        return { ...q, vs, dias: dias.size, min, j, extra, uso, carga, paradas: vs.reduce((t, v) => t + v.paradas, 0), km: r2(vs.reduce((t, v) => t + v.km, 0)), kg: r2(vs.reduce((t, v) => t + v.kg, 0)), estado: !vs.length ? 'SIN' : extra > 0.1 * j * dias.size || uso > 1.1 ? 'SOBRE' : uso < 0.6 ? 'SUB' : 'OK' };
      }).sort((a, b) => b.min - a.min || String(a.nombre).localeCompare(b.nombre));
    }
    const EST = { SIN: ['Sin viajes', 'gris'], SOBRE: ['Sobrecargado', 'mal'], SUB: ['Subutilizado', 'amb'], OK: ['Equilibrado', 'ok'] };
    function pintar() {
      const u = filas.filter((x) => x.vs.length), eq = M.equilibrio(u.map((x) => x.min / x.dias)), c = (e) => filas.filter((x) => x.estado === e).length;
      // Los vehículos o personas de cada total y, de cada uno, sus viajes.
      const detV = (x) => D.det.viajes(x.nombre, x.vs, { B }, [['Paradas', 'suma', (v) => v.paradas], ['Horas', 'suma', (v) => v.min / 60], ['Medida', 'texto', (v) => (v.real ? 'Real' : 'Estimada')], ['Peso kg', 'suma', (v) => v.kg], ['Km', 'suma', (v) => v.km]]);
      const detK = (t, xs, nota) => D.det.ventana(t, [[f.por === 'vehiculo' ? 'Vehículo' : 'Persona', 'texto', (x) => x.nombre], ['Días', 'suma', (x) => x.dias], ['Viajes', 'suma', (x) => x.vs.length], ['Horas en total', 'suma', (x) => x.min / 60], ['Horas por día', 'numero', (x) => (x.dias ? x.min / 60 / x.dias : 0)], ['Horas extra', 'suma', (x) => x.extra / 60], ['Uso de la jornada', 'porcentaje', (x) => x.uso]], xs, { nota, abre: detV }), deE = (e) => filas.filter((x) => x.estado === e);
      kpis(ctx, [['Promedio por día', horas(Math.round(eq.media)), '', detK('Promedio por día', u, 'Promedio de las horas por día de cada uno.')], ['Diferencia mayor', horas(Math.round(eq.rango)), eq.cv > 0.25 ? 'ec-alerta' : '', detK('Diferencia mayor', u, 'Diferencia entre el que más horas por día tiene y el que menos.')], ['Sobrecargados', c('SOBRE'), c('SOBRE') ? 'ec-alerta' : '', detK('Sobrecargados', deE('SOBRE'))], ['Subutilizados', c('SUB'), '', detK('Subutilizados', deE('SUB'))], ['Sin viajes', c('SIN'), '', detK('Sin viajes', deE('SIN'))]]);
      const max = Math.max(1, ...filas.map((x) => x.min / Math.max(1, x.dias))), tabla = lista([[f.por === 'vehiculo' ? 'Vehículo' : 'Persona'], ['Días', 'num'], ['Viajes', 'num'], ['Paradas', 'num'], ['Horas por día'], ['Horas en total', 'num'], ['Horas extra', 'num'], ['Uso de la jornada', 'num'], ['Uso de la capacidad', 'num'], ['Km', 'num'], ['Estado']], filas.map((x) => { const d = x.min / Math.max(1, x.dias); return `<tr class="dr-fila${x === actual ? ' actual' : ''}" data-id="${x.id}"><td class="fuerte">${esc(x.nombre)} <small class="tk-tenue">${esc(x.sub || '')}</small></td><td class="num">${x.dias || ''}</td><td class="num">${x.vs.length || ''}</td><td class="num">${x.paradas || ''}</td><td>${x.vs.length ? `${barra(d / max, horas(Math.round(d)), usoClase(x.uso))} ${horas(Math.round(d))}` : ''}</td><td class="num">${x.min ? horas(Math.round(x.min)) : ''}</td><td class="num${x.extra ? ' pc-rojo' : ''}">${x.extra ? horas(Math.round(x.extra)) : ''}</td><td class="num">${x.vs.length ? `${Math.round(x.uso * 100)} %` : ''}</td><td class="num">${x.carga != null ? `${Math.round(x.carga * 100)} %` : ''}</td><td class="num">${x.km ? fmt.monto(x.km) : ''}</td><td>${chip(...EST[x.estado])}</td></tr>`; }).join(''), 'No hay vehículos ni personas.');
      marco(cont, ctx, tabla, ficha());
    }
    function ficha() {
      const x = actual; if (!x) return '<form class="dr-ficha"><p class="ck-elige"><i class="ti ti-scale" aria-hidden="true"></i> No hay información.</p></form>';
      const so = filas.filter((y) => y.estado === 'SOBRE'), su = filas.filter((y) => ['SUB', 'SIN'].includes(y.estado)), un = f.desde === f.hasta, puede = un && f.desde >= D.hoy() && viajes.some((v) => v.estado === 'PLANIFICADO');
      return `<form class="dr-ficha"><div class="cl-banda"><i class="ti ${f.por === 'vehiculo' ? 'ti-truck' : 'ti-user'}" aria-hidden="true"></i><span>${esc(x.nombre)}</span>${chip(...EST[x.estado])}<span class="dr-esp"></span>${dato('Jornada', horas(x.j))}${dato('Peso llevado', `${cant(x.kg)} kg`)}</div>
        <div class="dr-bloq-s">${sec('Sus viajes', 'ti-route', `<div class="dr-ped-l"><table><thead><tr><th>Fecha</th><th>Viaje</th><th>${f.por === 'vehiculo' ? 'Piloto' : 'Vehículo'}</th><th class="num">Paradas</th><th class="num">Horas</th><th>Medida</th><th class="num">Peso kg</th><th class="num">Km</th><th>Estado</th></tr></thead><tbody>${x.vs.map((v) => `<tr><td>${fecha(v.fecha)}</td><td>No. ${v.numero}</td><td>${esc(f.por === 'vehiculo' ? nomR(B, v.piloto_id) : placa(B, v.vehiculo_id))}</td><td class="num">${v.paradas}</td><td class="num">${horas(Math.round(v.min))}</td><td>${v.real ? 'Real' : 'Estimada'}</td><td class="num">${cant(v.kg)}</td><td class="num">${fmt.monto(v.km)}</td><td>${D.marcaViaje(v.estado)}</td></tr>`).join('') || '<tr><td colspan="9" class="tk-vacio">Sin viajes en estas fechas.</td></tr>'}</tbody></table></div>`, 'dr-sec-a2')}
          ${sec('Qué hacer', 'ti-bulb', `<ul class="mi-dudas mi-que">${so.length ? `<li><span>Con demasiado trabajo:</span> <b>${esc(so.slice(0, 5).map((y) => y.nombre).join(', '))}</b></li>` : ''}${su.length ? `<li><span>Con tiempo disponible:</span> <b>${esc(su.slice(0, 5).map((y) => y.nombre).join(', '))}</b></li>` : ''}${!so.length ? '<li>Nadie supera su jornada en estas fechas.</li>' : ''}</ul>${ctx.admin ? `<div class="mi-pie">${bot('equilibrar', 'ti-scale', 'Equilibrar un día', puede && so.length ? 'primario-sm' : 'secundario-sm')}</div>` : ''}<small class="tk-tenue">${puede ? 'Reparte otra vez los viajes planificados de ese día buscando horas parecidas.' : 'Solo se reparten los viajes planificados: elige hoy o una fecha próxima.'}</small>`)}</div></form>`;
    }
    function exportar(formato) {
      salida(formato, { titulo: 'Balanceo de carga', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Balanceo', archivo: 'balanceo_carga', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fecha(f.desde)} al ${fecha(f.hasta)}`], columnas: [col(f.por === 'vehiculo' ? 'Vehículo' : 'Persona', 'texto', 28), col('Días', 'numero', 7), col('Viajes', 'numero', 8), col('Paradas', 'numero', 9), col('Horas por día', 'numero', 12), col('Horas en total', 'numero', 12), col('Horas extra', 'numero', 11), col('Uso de la jornada %', 'numero', 14), col('Uso de la capacidad %', 'numero', 15), col('Km', 'numero', 11), col('Estado', 'texto', 14)],
        filas: filas.map((x) => ({ valores: [x.nombre, x.dias, x.vs.length, x.paradas, r2(x.min / 60 / Math.max(1, x.dias)), r2(x.min / 60), r2(x.extra / 60), Math.round(x.uso * 100), x.carga == null ? '' : Math.round(x.carga * 100), x.km, EST[x.estado][0]] })) });
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e), t = e.target; if (c === 'org' || c === 'loc') { actual = null; return cargar(); } if (!t.closest('.bk-filtros') || !(t.name in f)) return; f[t.name] = t.value; if (t.name === 'por') { agrupar(); actual = filas[0] || null; return pintar(); } cargar(); });
    cont.addEventListener('submit', (e) => e.preventDefault());
    cont.addEventListener('click', (e) => { const tr = e.target.closest('tr.dr-fila'); if (tr) { actual = filas.find((x) => String(x.id) === tr.dataset.id); return pintar(); } const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'equilibrar') ir('dr-optimizar', { fecha: f.desde === f.hasta && f.desde >= D.hoy() ? f.desde : D.hoy(), criterio: 'EQUILIBRIO', incluir: 'TODO' }); else if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL'); });
    iniciar();
  };

  // ===================== Re-optimización en ruta =====================
  window.PANTALLAS['dr-reoptimizar'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Re-optimización en ruta', icono: 'ti-refresh-dot', clase: 'bk-movimientos bm-solo cx-rep dr-gl dr-tv mi-opt mi-reo', grupo: GRUPO }), { sb } = ctx;
    const MODO = { ORDEN: 'Reordenar lo que falta', URGENTE: 'Pedido urgente', FALLA: 'Falla o accidente: pasar las paradas' };
    let modo = 'ORDEN', sel = pedido?.viaje || null, B = null, G = null, viajes = [], libres = [], urg = [], hist = [], pedidoId = null, P = null, fuera = [], finales = new Set(), motivo = '', taller = true, turno = 0, ocupado = false, mapa = null, capa = null, L = null; if (pedido?.modo) modo = pedido.modo; pedido = null;
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      const mio = ++turno; P = null; fuera = []; finales = new Set(); mapa = null; capa = null; ocupado = false;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-refresh-dot'); return; }
      const loc = ctx.sel.loc;
      try {
        B = await base(ctx); const h = await sb.from('dr_optimizaciones').select('*').eq('localidad_id', loc).neq('tipo', 'PLAN').order('id', { ascending: false }).limit(30); if (h.error) throw h.error; hist = h.data || [];
        const [g, vi, hoyV, pe, fi, di] = await Promise.all([R.cargar(ctx), sb.from('dr_viajes').select('*').eq('localidad_id', loc).eq('estado', 'EN RUTA').gte('fecha', suma(D.hoy(), -2)).order('numero'), sb.from('dr_viajes').select('vehiculo_id, piloto_id').eq('localidad_id', loc).eq('fecha', D.hoy()).in('estado', ['PLANIFICADO', 'CARGANDO']),
          leerTodo(() => sb.from('dr_pedidos').select('id, numero, punto_id, entrega_fecha, entrega_hasta, prioridad, dr_puntos(*), dr_pedido_lineas(producto_id, cantidad, peso_kg, volumen_m3, temperatura)').eq('localidad_id', loc).eq('estado', 'PENDIENTE').lte('entrega_fecha', suma(D.hoy(), 1)).order('entrega_fecha').order('id')), leerTodo(() => sb.from('dr_productos').select('*').eq('localidad_id', loc).order('producto_id')), sb.from('dr_disponibilidad').select('rutero_id, vehiculo_id, estado').eq('localidad_id', loc).eq('fecha', D.hoy())]);
        if (vi.error) throw vi.error; const vs = vi.data || [], ids = vs.map((v) => v.id), X = await leerParadas(ctx, vs), pids = [...new Set(X.ps.map((p) => p.punto_id).filter(Boolean))];
        const [pu, ca, ...pos] = await Promise.all([enLotes(pids, (l) => sb.from('dr_puntos').select('*').in('id', l).order('id')), enLotes(ids, (l) => sb.from('dr_viaje_productos').select('viaje_id, producto_id, cargado').in('viaje_id', l).order('id')), ...ids.map((id) => sb.from('dr_posiciones').select('viaje_id, latitud, longitud, registrado_en').eq('viaje_id', id).order('registrado_en', { ascending: false }).limit(1))]); if (mio !== turno) return;
        G = g; urg = pe.filter((d) => conGps(d.dr_puntos)); armar({ vs, X, puntos: new Map(pu.map((p) => [p.id, p])), carga: ca, pos: pos.map((x) => x.data?.[0]).filter(Boolean), fichas: new Map(fi.map((x) => [x.producto_id, x])), dispo: di.data || [], ocup: hoyV.data || [] });
      } catch (e) { if (mio === turno) { ctx.filtros(''); sinScript(ctx, e); } return; }
      if (!viajes.some((v) => v.id === sel)) sel = viajes[0]?.id || null; if (!urg.some((d) => d.id === pedidoId)) pedidoId = urg[0]?.id || null;
      ctx.filtros(`<label class="campo mi-modo"><span>Qué pasó</span><select name="modo">${opts(Object.entries(MODO), modo)}</select></label><label class="campo cx-prov"><span>Motivo</span><input name="motivo" value="${esc(motivo)}" maxlength="200" placeholder="Bloqueo, llanta, pedido nuevo…" autocomplete="off"></label><span class="mi-extra"></span>`, '<span data-botones></span>');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-gl-p"><div class="ec-kpis"></div><p class="mi-nota"></p><div class="dr-gl-g"><aside class="dr-vivo-l"></aside><section class="dr-gl-d"><div class="dr-mapa dr-gl-mapa"></div><div class="dr-gl-tabla pc-lineas cx-tabla iv-tabla pr-tabla"></div></section></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); pintar(); [L, mapa] = await mapaEn(ctx.pDet.querySelector('.dr-gl-mapa'), { zoom: 11 }); if (mio === turno) dibujar(true);
    }
    function armar({ vs, X, puntos, carga, pos, fichas, dispo, ocup }) {
      const ahora = ahoraMin(); let id = 0;
      viajes = vs.map((v, i) => {
        const veh = B.vehiculos.find((x) => x.id === v.vehiculo_id), b = B.bodegas.find((x) => x.id === v.bodega_id), ps = X.ps.filter((p) => p.viaje_id === v.id), pen = ps.filter((p) => p.estado === 'PENDIENTE' && conGps(puntos.get(p.punto_id))), hechas = ps.filter((p) => p.estado !== 'PENDIENTE').length, u = pos.find((x) => x.viaje_id === v.id), viva = u && Date.now() - new Date(u.registrado_en) < 30 * 60000;
        // El cliente donde está ahora no se mueve: la ruta sigue desde ahí.
        const curso = pen.find((p) => p.llegada_en), por = new Map(); pen.forEach((p) => { if (p.punto_id !== curso?.punto_id) por.set(p.punto_id, [...(por.get(p.punto_id) || []), p]); });
        const aqui = curso ? puntos.get(curso.punto_id) : null, ult = ps.filter((p) => p.estado !== 'PENDIENTE' && conGps(puntos.get(p.punto_id))).at(-1), org = aqui ? pt(aqui) : viva ? pt(u) : ult ? pt(puntos.get(ult.punto_id)) : conGps(b) ? pt(b) : null;
        const k = `v${v.id}`, us = [...por].map(([pid, l]) => unidad(puntos.get(pid), { id: ++id, f: D.hoy(), fichas, prods: X.pp.filter((y) => l.some((p) => p.id === y.parada_id)), pedidos: X.pe.filter((y) => l.some((p) => p.id === y.parada_id)), paradas: l.map((p) => p.id), actual: k }));
        const usado = new Map(); X.pp.forEach((y) => { const p = ps.find((q) => q.id === y.parada_id); if (p) usado.set(y.producto_id, (usado.get(y.producto_id) || 0) + num(p.estado === 'PENDIENTE' ? y.cantidad : y.entregada)); }); const libre = new Map(); carga.filter((y) => y.viaje_id === v.id).forEach((y) => libre.set(y.producto_id, (libre.get(y.producto_id) || 0) + num(y.cargado))); usado.forEach((q, p) => libre.set(p, (libre.get(p) || 0) - q));
        const p = B.ruteros.find((r) => r.id === v.piloto_id);
        const sinGps = [...new Set(ps.filter((p) => p.estado === 'PENDIENTE' && p.punto_id && !conGps(puntos.get(p.punto_id))).map((p) => p.punto_id))];
        return { id: v.id, k, v, us, sinGps, hechas, total: ps.length, libre, senal: u, viva, aqui, nombre: veh?.placa || `No. ${v.numero}`, color: COLORES[i % COLORES.length], m: { k, veh, bodega_id: v.bodega_id, origen: org, origenId: aqui ? aqui.id : !viva && !ult ? 0 : !viva && ult ? ult.punto_id : -1, destino: conGps(b) ? pt(b) : null, regresa: conGps(b), salida: ahora + (aqui ? Math.max(0, num(aqui.servicio_min) - (Date.now() - new Date(curso.llegada_en)) / 60000) : 0), fin: R.aMin(p?.turno_hasta), libre: true, fijo: false, minutos: R.minutosIa(G.ia, v.bodega_id), personal: [p].filter(Boolean) } };
      });
      const no = new Set([...vs, ...ocup].map((v) => v.vehiculo_id)), noR = new Set([...vs, ...ocup].map((v) => v.piloto_id)), de = (c, i) => dispo.find((x) => x[c] === i)?.estado, b0 = viajes[0]?.v.bodega_id || B.bodegas.find((b) => conGps(b) && !B.vehiculos.some((v) => v.bodega_id === b.id))?.id, b = B.bodegas.find((x) => x.id === b0);
      const gente = B.ruteros.filter((r) => r.activo !== false && ['PILOTO', undefined].includes(r.rol) && !noR.has(r.id) && ['PRESENTE', 'TARDE', undefined].includes(de('rutero_id', r.id)));
      libres = !conGps(b) ? [] : B.vehiculos.filter((v) => v.estado === 'ACTIVO' && !no.has(v.id) && !['EN TALLER', 'FUERA DE SERVICIO'].includes(de('vehiculo_id', v.id))).map((veh, i) => { const p = gente.find((r) => r.vehiculo_id === veh.id) || gente[i]; return { id: null, nuevo: true, k: `n${veh.id}`, veh, piloto_id: p?.id || null, us: [], nombre: veh.placa, color: COLORES[(vs.length + i) % COLORES.length], m: { k: `n${veh.id}`, veh, bodega_id: b0, origen: pt(b), origenId: 0, destino: pt(b), regresa: true, salida: ahora + 20, fin: R.aMin(p?.turno_hasta), libre: true, minutos: R.minutosIa(G.ia, b0), personal: [p].filter(Boolean) } }; }).filter((x) => x.piloto_id);
      libres.gente = gente;
    }
    const opE = () => ({ geocercas: G.geocercas, dias: [D.diaDe(D.hoy())], galon: G.galon, fecha: D.hoy() }), elegido = () => viajes.find((v) => v.id === sel);
    const vestir = (x, us) => ({ v: x.m, x, us, E: us.length ? M.revisar(x.m, us, opE()) : null, antes: x.us.length ? M.revisar(x.m, x.us, opE()) : null, color: x.color, nombre: x.nombre });
    async function calcular() {
      const x = elegido(); let vs, us; fuera = []; if (modo !== 'URGENTE' && !x) return aviso('Elige el viaje');
      if (modo !== 'URGENTE' && !x.us.length) return aviso('A este viaje ya no le quedan paradas por mover');
      if (modo === 'ORDEN') { vs = [x]; us = x.us.map((u) => ({ ...u, solo: x.k, final: finales.has(u.p.id) })); if (!x.m.origen) return aviso('No se sabe dónde está el vehículo ni la bodega'); }
      else if (modo === 'FALLA') {
        vs = [...viajes.filter((v) => v !== x && v.v.bodega_id === x.v.bodega_id && v.m.origen), ...libres.filter((v) => v.m.bodega_id === x.v.bodega_id)]; if (!vs.length) return aviso('No hay otro vehículo en ruta ni libre que salga de la misma bodega');
        us = [...vs.flatMap((v) => v.us.map((u) => ({ ...u, solo: v.k }))), ...x.us.map((u) => ({ ...u, recoge: x.m.origen, nueva: true }))];
      } else {
        const d = urg.find((y) => y.id === pedidoId); if (!d) return aviso('Elige el pedido urgente'); const pide = new Map(); d.dr_pedido_lineas.forEach((l) => pide.set(l.producto_id, (pide.get(l.producto_id) || 0) + num(l.cantidad)));
        const lleva = viajes.filter((v) => v.m.origen && [...pide].every(([p, q]) => (v.libre.get(p) || 0) >= q)); vs = [...lleva, ...libres]; if (!vs.length) return aviso('Ningún vehículo en ruta lleva libre ese producto y no hay otro disponible');
        // La mercadería del vehículo libre se carga en la bodega: sale un poco después.
        us = [...lleva.flatMap((v) => v.us.map((u) => ({ ...u, solo: v.k }))), unidad(d.dr_puntos, { id: 99999, f: D.hoy(), fichas: new Map(), prods: deLineas([d]), pedidos: [d], prioridad: 'ALTA', nueva: true, urgente: true, puede: new Set(vs.map((v) => v.k)) })]; us.at(-1).prioridad = 'ALTA';
      }
      const mio = turno, b = cont.querySelector('[data-accion=calcular]'); ocupado = true; b.disabled = true; b.innerHTML = '<i class="ti ti-loader-2" aria-hidden="true"></i> Calculando…'; await new Promise((r) => setTimeout(r, 30));
      const r = await M.planificar({ vehiculos: vs.map((v) => v.m), unidades: us, criterio: 'MIXTO', ms: 2000, ...opE() }); if (mio !== turno) return; ocupado = false;
      P = r.rutas.map((y, i) => vestir(vs[i], y.us)).filter((y) => y.us.length && (modo === 'ORDEN' || y.us.some((u) => u.nueva))); fuera = r.fuera; pintar(); dibujar(true);
      if (modo === 'ORDEN' && P[0] && P[0].us.map((u) => u.p.id).join() === x.us.map((u) => u.p.id).join()) aviso('El orden que lleva ya es el mejor');
    }
    function pintar() {
      const el = ctx.pDet.querySelector('.dr-vivo-l'); if (!el) return; const x = elegido(), ex = cont.querySelector('.mi-extra'), hay = P?.length && (!fuera.length || modo === 'FALLA');
      ex.innerHTML = modo === 'URGENTE' ? `<label class="campo"><span>Pedido</span><select name="pedido">${opts(urg.map((d) => [d.id, `No. ${d.numero} · ${d.dr_puntos.nombre}`]), pedidoId)}</select></label>` : modo === 'FALLA' ? `<label class="mi-check"><input type="checkbox" name="taller" ${taller ? 'checked' : ''}> <span>Marcar el vehículo «En taller»</span></label>` : '';
      cont.querySelector('[data-botones]').innerHTML = `${ctx.admin ? `${bot('calcular', 'ti-wand', P ? 'Volver a calcular' : 'Calcular', P ? 'secundario-sm' : 'primario-sm', ocupado ? 'disabled' : '')}${hay ? bot('aplicar', 'ti-check', 'Aplicar el cambio', 'primario-sm', ocupado ? 'disabled' : '') : ''}` : ''}${bot('historial', 'ti-history', 'Cambios hechos')}`;
      ctx.pDet.querySelector('.mi-nota').innerHTML = `<i class="ti ti-info-circle" aria-hidden="true"></i> <span>${modo === 'ORDEN' ? 'Elige el viaje y presiona «Calcular». Si hay un bloqueo, marca «Al final» en las paradas afectadas.' : modo === 'URGENTE' ? 'Se ofrece a los vehículos en ruta que llevan el producto sin comprometer y a los que están libres en la bodega.' : 'Elige el vehículo con el problema. Sus paradas y su mercadería pasan a los demás, y queda el traslado en Inventarios.'}</span>`;
      const detV = (t) => D.det.ventana(t, [['Viaje', 'texto', (v) => `No. ${v.v.numero}`], ['Vehículo', 'texto', (v) => v.nombre], ['Piloto', 'texto', (v) => nomR(B, v.v.piloto_id) || 'Sin piloto'], ['Paradas pendientes', 'suma', (v) => v.us.length]], viajes, { abre: (v) => D.det.viaje(v.id) });
      const T = P ? P.reduce((t, r) => ({ km: t.km + r.E.km - (r.antes?.km || 0), min: t.min + r.E.total - (r.antes?.total || 0), g: t.g + r.E.avisos.filter((a) => a.grave).length }), { km: 0, min: 0, g: 0 }) : null, mas = (n, t) => `${n > 0 ? '+' : ''}${t}`;
      ctx.pDet.querySelector('.ec-kpis').innerHTML = T ? `${kpi('Vehículos que cambian', P.length)}${kpi('Diferencia en km', mas(T.km, `${fmt.monto(r2(T.km))} km`))}${kpi('Diferencia en tiempo', mas(Math.round(T.min), `${Math.round(T.min)} min`))}${kpi('Avisos', T.g, T.g ? 'ec-alerta' : '')}${kpi('Sin asignar', fuera.length, fuera.length ? 'ec-alerta' : '')}` : `${kpi('Viajes en ruta', viajes.length, '', detV('Viajes en ruta'))}${kpi('Paradas pendientes', viajes.reduce((t, v) => t + v.us.length, 0), '', detV('Paradas pendientes'))}${kpi('Vehículos libres', libres.length)}${kpi('Pedidos pendientes', urg.length, '', D.det.ventana('Pedidos pendientes', [['Pedido', 'texto', (d) => `No. ${d.numero}`], ['Punto de entrega', 'texto', (d) => d.dr_puntos?.nombre]], urg))}`;
      el.innerHTML = viajes.map((v) => `<div class="dr-vivo-v${v.id === sel && modo !== 'URGENTE' ? ' elegido' : ''}" role="button" tabindex="0" data-viaje="${v.id}"><b><span class="dr-color" style="--c:${v.color}"></span><span translate="no" class="notranslate">${esc(v.nombre)}</span><span class="pc-marca">No. ${v.v.numero}</span></b><small>${esc(nomR(B, v.v.piloto_id) || 'Sin piloto')}</small><div class="dr-m-prog"><div style="width:${v.total ? Math.round((v.hechas / v.total) * 100) : 0}%"></div></div><small>${v.hechas} de ${v.total} paradas · ${v.aqui ? `<span>está en</span> ${esc(v.aqui.nombre)}` : v.viva ? `<span>señal</span> ${hora(v.senal.registrado_en)}` : '<span>sin señal reciente</span>'}${v.sinGps.length ? ` · <span class="pc-rojo">${v.sinGps.length} sin ubicación</span>` : ''}</small></div>`).join('') || '<p class="tk-vacio">No hay viajes en ruta. Aquí aparecen después de despacharlos en «Carga y despacho».</p>';
      const c = ctx.pDet.querySelector('.dr-gl-tabla');
      c.innerHTML = P ? `${fuera.length ? `<p class="mi-mal">${fuera.map((y) => `${esc(y.u.p.nombre)}: ${esc(y.motivo)}`).join('. ')}</p>` : ''}${P.map((r) => `<h4 class="mi-h"><span class="dr-color" style="--c:${r.color}"></span> <span class="notranslate" translate="no">${esc(r.nombre)}</span> ${r.x.nuevo ? `${chip('Vehículo libre', 'azul')}<select data-piloto="${r.x.k}" aria-label="Piloto">${opts(libres.gente.map((q) => [q.id, q.nombre]), r.x.piloto_id)}</select>` : ''}<small>${r.E.recoge ? `<span>recoge la carga a las</span> ${r.E.recoge.llega} · ` : ''}<span>regresa</span> ${r.E.fin}${r.antes ? ` (<span>antes</span> ${r.antes.fin})` : ''}</small></h4>${cambioHtml(r)}`).join('')}`
        : modo === 'URGENTE' ? pedidoHtml() : x ? `<table><thead><tr><th class="num">No.</th><th>Llegada estimada</th><th>Cliente o punto</th><th>Dirección</th><th>Compromiso</th>${modo === 'ORDEN' ? '<th>Al final</th>' : ''}</tr></thead><tbody>${(() => { const E = x.us.length && x.m.origen ? M.revisar(x.m, x.us, opE()) : null; return x.us.map((u, i) => `<tr><td class="num">${i + 1}</td><td class="fuerte">${E?.ls[i].llega || ''}</td><td class="fuerte">${esc(u.p.nombre)}</td><td>${esc(u.p.direccion || '')}</td><td>${u.limite != null ? R.hhmm(u.limite) : ''}</td>${modo === 'ORDEN' ? `<td><input type="checkbox" data-final="${u.p.id}" ${finales.has(u.p.id) ? 'checked' : ''} aria-label="Dejar al final"></td>` : ''}</tr>`).join(''); })() || '<tr><td colspan="6" class="tk-vacio">No le quedan paradas por mover.</td></tr>'}</tbody></table>` : '';
    }
    const pedidoHtml = () => { const d = urg.find((y) => y.id === pedidoId); return d ? `<table><tbody><tr><td>Cliente o punto</td><td class="fuerte">${esc(d.dr_puntos.nombre)}</td></tr><tr><td>Dirección</td><td>${esc(d.dr_puntos.direccion || '')}</td></tr><tr><td>Compromiso</td><td>${fecha(d.entrega_fecha)} ${h5(d.entrega_hasta)}</td></tr><tr><td>Prioridad</td><td>${nivel(d.prioridad)}</td></tr></tbody></table>` : '<p class="tk-vacio">No hay pedidos pendientes con ubicación. Regístralo en «Pedidos y órdenes de entrega».</p>'; };
    const cambioHtml = (r) => `<table><thead><tr><th class="num">No.</th><th>Antes</th><th>Llegada nueva</th><th>Cliente o punto</th><th>Dirección</th><th>Compromiso</th><th>Revisar</th></tr></thead><tbody>${r.us.map((u, i) => { const j = r.x.us.findIndex((y) => y.p.id === u.p.id && y.id === u.id); return `<tr${u.nueva ? ' class="mi-nueva"' : ''}><td class="num">${i + 1}</td><td>${j >= 0 && r.antes ? `${j + 1} · ${r.antes.ls[j].llega}` : ''}</td><td class="fuerte">${r.E.ls[i].llega}</td><td class="fuerte">${esc(u.p.nombre)}${u.nueva ? ` ${chip('Nueva', 'azul')}` : ''}</td><td>${esc(u.p.direccion || '')}</td><td>${u.limite != null ? R.hhmm(u.limite) : ''}</td><td>${r.E.ls[i].avisos.map((a) => `<span class="${a.grave ? 'pc-rojo' : 'tk-tenue'}">${esc(R.frase(a))}</span>`).join('. ')}</td></tr>`; }).join('')}</tbody></table>`;
    function dibujar(encuadra) {
      if (!mapa) return; const x = elegido(), base = P || (modo !== 'URGENTE' && x ? [vestir(x, x.us)].filter((r) => r.E) : []), d = modo === 'URGENTE' && !P ? urg.find((y) => y.id === pedidoId) : null;
      const autos = viajes.filter((v) => v.m.origen).map((v) => ({ g: v.m.origen, t: '▲', color: modo === 'FALLA' && v.id === sel ? '#c92a2a' : v.color, titulo: v.nombre })), bs = [...new Set(viajes.map((v) => v.v.bodega_id))].map((i) => B.bodegas.find((b) => b.id === i)).filter(conGps).map((b) => ({ g: pt(b), t: 'B', bodega: true, titulo: b.nombre }));
      capa = dibujarPlan(L, mapa, capa, base, null, [...bs, ...autos, ...(d ? [{ g: pt(d.dr_puntos), t: '!', color: '#c92a2a', titulo: d.dr_puntos.nombre }] : [])]); mapa.invalidateSize(); if (encuadra && capa.getLayers().length) mapa.fitBounds(capa.getBounds().pad(0.08), { maxZoom: 14 });
    }
    async function aplicar() {
      const x = elegido(), m = motivo.trim() || MODO[modo], pts = (r) => [...(r.x.aqui ? [r.x.aqui.id] : []), ...r.us.map((u) => u.p.id), ...(r.x.sinGps || [])]; let er = null, dicho = '';
      if (!confirm(modo === 'ORDEN' ? `¿Cambiar el orden de ${P[0].us.length} parada(s) del vehículo ${x.nombre}?` : modo === 'URGENTE' ? `¿Asignar el pedido al vehículo ${P[0].nombre}?` : `¿Pasar ${x.us.length - fuera.length} parada(s) del vehículo ${x.nombre} a ${P.map((r) => r.nombre).join(', ')}?${fuera.length ? `\n${fuera.length} parada(s) se quedan en ${x.nombre} porque nadie las puede llevar.` : ''}${x.sinGps.length ? `\n${x.sinGps.length} parada(s) sin ubicación se quedan en ${x.nombre}: ubícalas en el mapa y repite el cambio.` : ''}\n\nLa mercadería se traslada en Inventarios a esos vehículos: entrégala físicamente.${taller ? `\n${x.nombre} queda «En taller» hoy.` : ''}`)) return;
      ocupado = true; pintar();
      if (modo === 'ORDEN') { er = (await sb.rpc('dr_reoptimizar', { p_viaje: x.id, p_puntos: pts(P[0]), p_motivo: m })).error; dicho = 'Ruta actualizada: el piloto la ve en «Entregas» en un minuto'; }
      else if (modo === 'URGENTE') {
        const r = P[0], u = r.us.find((y) => y.urgente); if (r.x.nuevo) { er = (await sb.rpc('dr_optimizacion_aplicar', { p_loc: ctx.sel.loc, p_fecha: D.hoy(), p_viajes: [{ vehiculo_id: r.x.veh.id, piloto_id: r.x.piloto_id, bodega_id: r.x.m.bodega_id, paradas: [{ punto_id: u.p.id, pedidos: [pedidoId] }] }], p_detalle: { motivo: m, urgente: true } })).error; dicho = 'Viaje creado con el pedido urgente. Sigue en «Carga y despacho».'; }
        else { er = (await sb.rpc('dr_reoptimizar', { p_viaje: r.x.id, p_puntos: pts(r), p_motivo: m, p_pedidos: [pedidoId] })).error; dicho = `Pedido agregado a la ruta de ${r.nombre}`; }
      } else {
        const hechos = [], falta = new Set();
        for (const [i, r] of P.entries()) {
          const { data, error } = await sb.rpc('dr_traspasar', { p_origen: x.id, p_paradas: r.us.filter((u) => u.nueva).flatMap((u) => u.paradas), p_destino: r.x.id, p_vehiculo: r.x.nuevo ? r.x.veh.id : null, p_piloto: r.x.nuevo ? r.x.piloto_id : null, p_puntos: pts(r), p_motivo: m, p_taller: taller && i === P.length - 1 });
          if (error) { er = error; break; } hechos.push(`${data.paradas} a ${r.nombre}${data.traslado ? ` (traslado ${data.traslado})` : ''}`); (data.faltantes || []).forEach((y) => falta.add(y));
        }
        dicho = `Paradas pasadas: ${hechos.join(', ')}${falta.size ? `. No había suficiente a bordo de: ${[...falta].join(', ')}` : ''}`; if (er && hechos.length) dicho = `${dicho}. El resto no se pasó: ${err(er)}`; if (hechos.length) er = null;
      }
      ocupado = false; if (er) { pintar(); return aviso(err(er)); } aviso(dicho); motivo = ''; await cargar();
    }
    function historial() {
      const c = ctx.pDet.querySelector('.dr-gl-tabla'), T = { REORDEN: 'Nuevo orden', 'PEDIDO URGENTE': 'Pedido urgente', TRASPASO: 'Paradas a otro vehículo' }; P = null; pintar(); dibujar();
      c.innerHTML = `<table><thead><tr><th>Fecha y hora</th><th>Cambio</th><th>Motivo</th><th>Detalle</th><th>Usuario</th></tr></thead><tbody>${hist.map((h) => `<tr><td>${horaGt(h.creado_en)}</td><td class="fuerte">${T[h.tipo] || esc(h.tipo)}</td><td>${esc(h.motivo || '')}</td><td>${h.tipo === 'TRASPASO' ? `${num(h.detalle.paradas)} <span>paradas</span>${h.detalle.traslado ? ` · <span>traslado</span> ${h.detalle.traslado}` : ''}` : h.detalle.puntos ? `${h.detalle.puntos.length} <span>paradas pendientes</span>` : ''}</td><td>${esc(h.usuario || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="tk-vacio">Todavía no hay cambios.</td></tr>'}</tbody></table>`;
    }
    const limpio = () => { P = null; fuera = []; pintar(); dibujar(true); };
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e), t = e.target; if (c === 'org' || c === 'loc') { sel = null; return cargar(); } if (t.name === 'modo') { modo = t.value; return limpio(); } if (t.name === 'pedido') { pedidoId = Number(t.value); return limpio(); } if (t.name === 'taller') taller = t.checked; if (t.dataset.final) { finales[t.checked ? 'add' : 'delete'](Number(t.dataset.final)); } if (t.dataset.piloto) { const l = libres.find((x) => x.k === t.dataset.piloto); l.piloto_id = Number(t.value); } });
    cont.addEventListener('input', (e) => { if (e.target.name === 'motivo') motivo = e.target.value; });
    const elige = (t) => { const v = t.closest('[data-viaje]'); if (v && !ocupado) { sel = Number(v.dataset.viaje); finales = new Set(); if (modo === 'URGENTE') modo = cont.querySelector('[name=modo]').value = 'ORDEN'; limpio(); } };
    cont.addEventListener('click', (e) => { const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'calcular') return calcular(); if (a === 'aplicar') return aplicar(); if (a === 'historial') return historial(); elige(e.target); });
    cont.addEventListener('keydown', (e) => { if (['Enter', ' '].includes(e.key) && e.target.matches('[data-viaje]')) { e.preventDefault(); elige(e.target); } });
    iniciar();
  };

  // ===================== Torre de control y alertas =====================
  // Aviso en todo el sistema: con la opción activa en esta computadora, se revisa cada 45 segundos aunque se esté en otra pantalla.
  const CLAVE = 'dr-avisos-torre', guardado = () => { try { return JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (_) { return null; } };
  let ultimoId = 0, abiertaTorre = false;
  function sonar() { try { const A = new (window.AudioContext || window.webkitAudioContext)(), o = A.createOscillator(), g = A.createGain(); o.connect(g); g.connect(A.destination); o.frequency.value = 880; g.gain.setValueAtTime(0.08, A.currentTime); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + 0.5); o.start(); o.stop(A.currentTime + 0.5); setTimeout(() => A.close(), 800); } catch (_) { /* sin sonido */ } }
  function notificar(xs, placaDe) {
    if (!xs.length) return; const x = xs[0], t = `${x.tipo} · ${placaDe(x)}`, d = [x.descripcion, medida(x)].filter(Boolean).join(' · ');
    aviso(`${t}${d ? `: ${d}` : ''}${xs.length > 1 ? ` (y ${xs.length - 1} más)` : ''}`); sonar();
    if (window.Notification?.permission === 'granted') try { const N = new Notification(t, { body: d, tag: `dr-${x.id}` }); N.onclick = () => { window.focus(); location.hash = '#/distribucion/dr-torre'; N.close(); }; } catch (_) { /* el celular no la permite desde la página */ }
  }
  setInterval(async () => {
    const g = guardado(); if (!g?.loc || abiertaTorre || !window.FIN?.perfil?.()) return;
    try {
      const { data, error } = await window.FIN.sb.from('dr_bitacora').select('id, tipo, descripcion, valor, gravedad, dr_vehiculos(placa)').eq('localidad_id', g.loc).neq('origen', 'OFICINA').neq('gravedad', 'BAJA').eq('estado', 'ABIERTA').gt('id', ultimoId || 0).order('id', { ascending: false }).limit(20); if (error || !data) return;
      const nuevas = ultimoId ? data : []; ultimoId = Math.max(ultimoId, data[0]?.id || 0, 1); notificar(nuevas, (x) => x.dr_vehiculos?.placa || '');
    } catch (_) { /* se intenta en la siguiente vuelta */ }
  }, 45000);

  window.PANTALLAS['dr-torre'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Torre de control y alertas', icono: 'ti-broadcast', clase: 'bk-movimientos bm-solo cx-rep dr-gl dr-tv dr-tm mi-opt mi-tor', grupo: GRUPO }), { sb } = ctx;
    const LIM = { desvio_km: 2, retraso_min: 15, atencion_extra_min: 15, parada_min: 10, velocidad_max: 90, radio_m: 150, sin_senal_min: 15 }, CIERRA = ['RETRASO', 'DESVÍO DE RUTA', 'PARADA PROLONGADA'];
    let B = null, viajes = [], tramos = [], paradas = [], puntos = new Map(), pos = new Map(), alertas = [], conf = LIM, sel = null, abierta = null, panel = false, turno = 0, reloj = null, revisada = 0, vistas = null, mapa = null, L = null, capa = null, encuadra = true;
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      clearInterval(reloj); const mio = ++turno; mapa = null; capa = null; vistas = null; encuadra = true; revisada = 0;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-broadcast'); return; }
      try { B = await base(ctx); const c = await sb.from('dr_telemetria_config').select('*').eq('localidad_id', ctx.sel.loc); if (c.error) throw c.error; const p = await sb.from('dr_telemetria_config').select('desvio_km').limit(1); if (p.error) throw p.error; conf = { ...LIM, ...((c.data || [])[0] || {}) }; await leer(mio); } catch (e) { if (mio === turno) { ctx.filtros(''); sinScript(ctx, e); } return; }
      if (mio !== turno) return; ctx.filtros('', '<span data-botones></span>');
      ctx.pDet.innerHTML = '<div class="bm-form cx-form cl-clasico dr-gl-p"><div class="ec-kpis"></div><div class="dr-tm-pn"></div><div class="dr-gl-g"><aside class="dr-vivo-l" aria-live="polite"></aside><section class="dr-gl-d"><div class="dr-mapa dr-gl-mapa"></div><div class="dr-gl-tabla pc-lineas cx-tabla iv-tabla pr-tabla"></div></section></div></div>';
      window.CUENTAS_XLSX.ajustarAlto(cont); botones(); panelar(); pintar(); abiertaTorre = true;
      reloj = setInterval(async () => { if (!cont.isConnected || mio !== turno) { clearInterval(reloj); if (!cont.isConnected) abiertaTorre = false; return; } try { await leer(mio); if (mio === turno) pintar(); } catch (_) { pintar(false); } }, 15000);
      [L, mapa] = await mapaEn(ctx.pDet.querySelector('.dr-gl-mapa'), { zoom: 11 }); if (mio === turno) dibujar();
    }
    const quiere = () => String(guardado()?.loc) === String(ctx.sel.loc);
    function botones(bien = true) { const el = cont.querySelector('[data-botones]'); if (el) el.innerHTML = `<span class="dr-tv-vivo${bien ? '' : ' mal'}">${bien ? '<i aria-hidden="true"></i> <span>En vivo</span>' : '<i aria-hidden="true"></i> <span>Sin conexión, reintentando…</span>'}</span>${bot('avisar', quiere() ? 'ti-bell-ringing' : 'ti-bell', quiere() ? 'Avisos activados' : 'Avisarme en todo el sistema', 'secundario-sm', `aria-pressed="${quiere()}"`)}${ctx.admin ? bot('limites', 'ti-adjustments', 'Límites de aviso') : ''}${bot('bitacora', 'ti-notebook', 'Bitácora')}`; }
    async function leer(mio) {
      const loc = ctx.sel.loc; if (Date.now() - revisada > 55000) { revisada = Date.now(); const r = await sb.rpc('dr_torre_revisar', { p_loc: loc }); if (r.error) throw r.error; }
      const v = await sb.from('dr_viajes').select('*').eq('localidad_id', loc).eq('estado', 'EN RUTA').gte('fecha', suma(D.hoy(), -2)).order('numero'); if (v.error) throw v.error; const vs = v.data || [], ids = vs.map((x) => x.id), en = ids.length ? ids : [0];
      const [t, p, a, ...us] = await Promise.all([sb.from('dr_tramos').select('id, viaje_id, orden, hasta_punto_id, regreso, plan_llegada_en, meta_llegada_en, est_llegada_en, eta_en, real_llegada_en, salio_en').in('viaje_id', en).order('orden'), leerTodo(() => sb.from('dr_viaje_paradas').select('id, viaje_id, punto_id, estado, orden').in('viaje_id', en).order('id')),
        leerTodo(() => sb.from('dr_bitacora').select('*').eq('localidad_id', loc).neq('origen', 'OFICINA').neq('estado', 'CERRADA').gte('inicio_en', dia(suma(D.hoy(), -1))[0]).order('inicio_en', { ascending: false }).order('id')), ...ids.map((id) => sb.from('dr_posiciones').select('viaje_id, latitud, longitud, velocidad_kmh, registrado_en').eq('viaje_id', id).order('registrado_en', { ascending: false }).limit(1))]);
      if (t.error) throw t.error; const faltan = [...new Set(p.map((x) => x.punto_id).filter((x) => x && !puntos.has(x)))], pu = await enLotes(faltan, (l) => sb.from('dr_puntos').select('id, nombre, latitud, longitud').in('id', l).order('id')); if (mio !== turno) return;
      pu.forEach((x) => puntos.set(x.id, x)); viajes = vs; tramos = t.data || []; paradas = p; pos = new Map(us.map((x) => x.data?.[0]).filter(Boolean).map((x) => [x.viaje_id, x]));
      const peso = { ALTA: 0, MEDIA: 1, BAJA: 2 }; alertas = a.sort((x, y) => peso[x.gravedad] - peso[y.gravedad] || new Date(y.inicio_en) - new Date(x.inicio_en));
      if (vistas) notificar(a.filter((x) => !vistas.has(x.id) && x.gravedad !== 'BAJA' && x.estado === 'ABIERTA'), (x) => placa(B, x.vehiculo_id)); vistas = new Set([...(vistas || []), ...a.map((x) => x.id)]); ultimoId = Math.max(ultimoId, 1, ...a.map((x) => x.id));
    }
    // Siguiente punto de cada viaje: hora prevista, llegada estimada con la señal y su diferencia.
    function linea(v) {
      const ps = paradas.filter((p) => p.viaje_id === v.id), pen = new Set(ps.filter((p) => p.estado === 'PENDIENTE').map((p) => p.punto_id)), ts = tramos.filter((t) => t.viaje_id === v.id), t = ts.some((x) => x.regreso && x.real_llegada_en) ? null : ts.find((x) => !x.real_llegada_en && !x.salio_en && (x.regreso || pen.has(x.hasta_punto_id))), u = pos.get(v.id), min = u ? (Date.now() - new Date(u.registrado_en)) / 60000 : null;
      const meta = t && (t.meta_llegada_en || t.plan_llegada_en), eta = t && (t.eta_en || t.est_llegada_en), difM = meta && eta ? Math.round((new Date(eta) - new Date(meta)) / 60000) : null, as = alertas.filter((a) => a.viaje_id === v.id);
      return { v, ps, hechas: ps.length - ps.filter((p) => p.estado === 'PENDIENTE').length, t, u, min, meta, eta, difM, as, estado: as.some((a) => a.gravedad === 'ALTA') ? 'mal' : as.length || difM >= conf.retraso_min || min == null || min > conf.sin_senal_min ? 'amb' : 'ok' };
    }
    function pintar(bien = true) {
      const k = ctx.pDet.querySelector('.ec-kpis'), l = ctx.pDet.querySelector('.dr-vivo-l'); if (!k) return; const vis = cont.querySelector('.dr-tv-vivo.mal'); if (!bien || vis) botones(bien);
      const ls = viajes.map(linea);
      const dv = (t, xs) => D.det.viajes(t, xs, { B, de: (x) => x.v }, [['Paradas hechas', 'suma', (x) => x.hechas], ['Paradas', 'suma', (x) => x.ps.length], ['Diferencia min', 'numero', (x) => x.difM ?? '']]);
      const n = (t, ...tipos) => { const as = tipos.length ? alertas.filter((a) => tipos.includes(a.tipo)) : alertas; return kpi(t, as.length, tipos.length && as.length ? 'ec-alerta' : '', D.det.ventana(t, [['Desde', 'texto', (a) => horaGt(a.inicio_en)], ['Tipo', 'texto', (a) => a.tipo], ['Vehículo', 'texto', (a) => placa(B, a.vehiculo_id)], ['Valor medido', 'texto', medida], ['Gravedad', 'texto', (a) => nivel(a.gravedad)], ['Descripción', 'texto', (a) => a.descripcion], ['Estado', 'texto', (a) => D.det.legible(a.estado)]], as, { abre: (a) => D.det.viaje(a.viaje_id) })); };
      k.innerHTML = `${kpi('Viajes en ruta', viajes.length, '', dv('Viajes en ruta', ls))}${kpi('A tiempo', ls.filter((x) => x.difM != null && x.difM < conf.retraso_min).length, '', dv('A tiempo', ls.filter((x) => x.difM != null && x.difM < conf.retraso_min)))}${n('Con retraso', 'RETRASO')}${n('Desvíos', 'DESVÍO DE RUTA')}${n('Paradas prolongadas', 'PARADA PROLONGADA', 'PARADA NO AUTORIZADA')}${n('Alertas sin cerrar')}`;
      if (!l.contains(document.activeElement) || !['INPUT'].includes(document.activeElement.tagName)) {
        const s = l.scrollTop; l.innerHTML = `<h3 class="mi-tit">Alertas</h3>${alertas.filter((a) => !sel || a.viaje_id === sel).map((a) => `<div class="dr-vivo-v mi-al ${GRAV[a.gravedad]}" data-alerta="${a.id}"><b><span>${esc(a.tipo)}</span>${a.estado === 'EN ATENCIÓN' ? chip('En atención', 'amb') : ''}<time>${hora(a.inicio_en)}</time></b><small><span translate="no" class="notranslate">${esc(placa(B, a.vehiculo_id))}</span> · ${esc(nomR(B, a.rutero_id))}</small><small>${esc([medida(a), a.descripcion].filter(Boolean).join(' · '))}</small>
          ${abierta === a.id ? `<form data-cerrar><input name="que" maxlength="300" placeholder="Qué se hizo" aria-label="Qué se hizo" autocomplete="off"><button type="submit" class="boton primario-sm">Cerrar</button></form>` : `<div class="mi-acc">${ctx.admin ? `${a.estado === 'ABIERTA' ? '<button type="button" data-a="atender">Atender</button>' : ''}<button type="button" data-a="cerrar">Cerrar</button>${a.viaje_id && viajes.some((v) => v.id === a.viaje_id) ? '<button type="button" data-a="reoptimizar">Re-optimizar</button>' : ''}` : ''}</div>`}</div>`).join('') || '<p class="tk-vacio">Sin alertas: todo va según lo previsto.</p>'}`; l.scrollTop = s;
      }
      ctx.pDet.querySelector('.dr-gl-tabla').innerHTML = `<table><thead><tr><th></th><th>Vehículo</th><th>Piloto</th><th class="num">Avance</th><th>Siguiente punto</th><th>Prevista</th><th>Llegada estimada</th><th>Diferencia</th><th>Última señal</th><th class="num">Velocidad km/h</th></tr></thead><tbody>${ls.map((x) => `<tr class="dr-fila${x.v.id === sel ? ' actual' : ''}" data-viaje="${x.v.id}"><td><span class="mi-sem ${x.estado}" role="img" aria-label="${{ ok: 'A tiempo', amb: 'Revisar', mal: 'Con alerta grave' }[x.estado]}" title="${{ ok: 'A tiempo', amb: 'Revisar', mal: 'Con alerta grave' }[x.estado]}"></span></td><td class="fuerte">${esc(placa(B, x.v.vehiculo_id))}</td><td>${esc(nomR(B, x.v.piloto_id))}</td><td class="num">${x.hechas} de ${x.ps.length}</td><td>${x.t ? (x.t.regreso ? 'Regreso a la bodega' : esc(puntos.get(x.t.hasta_punto_id)?.nombre || '')) : '—'}</td><td>${hora(x.meta)}</td><td class="fuerte">${hora(x.eta)}</td><td class="${x.difM >= conf.retraso_min ? 'pc-rojo' : ''}">${x.difM == null ? '' : x.difM > 0 ? `+${x.difM < 60 ? `${x.difM} min` : horas(x.difM)}` : x.difM < 0 ? `−${-x.difM < 60 ? `${-x.difM} min` : horas(-x.difM)}` : 'A tiempo'}</td><td class="${x.min == null || x.min > conf.sin_senal_min ? 'pc-rojo' : ''}">${x.u ? hora(x.u.registrado_en) : 'Sin GPS todavía'}</td><td class="num">${x.u?.velocidad_kmh != null ? Math.round(num(x.u.velocidad_kmh)) : ''}</td></tr>`).join('') || '<tr><td colspan="10" class="tk-vacio">No hay viajes en ruta.</td></tr>'}</tbody></table>`; dibujar(ls);
    }
    function dibujar(ls = viajes.map(linea)) {
      if (!mapa) return; if (capa) mapa.removeLayer(capa); capa = L.featureGroup().addTo(mapa); const col3 = { ok: '#1f9d74', amb: '#b7791f', mal: '#c92a2a' };
      ls.filter((x) => !sel || x.v.id === sel).forEach((x) => {
        const g = x.t && !x.t.regreso ? puntos.get(x.t.hasta_punto_id) : null; if (x.u && conGps(g)) L.polyline([[num(x.u.latitud), num(x.u.longitud)], [num(g.latitud), num(g.longitud)]], { color: col3[x.estado], weight: 2, dashArray: '6 6' }).addTo(capa);
        x.ps.forEach((p, i) => { const q = puntos.get(p.punto_id); if (conGps(q) && (sel || q === g)) D.marcador(L, [num(q.latitud), num(q.longitud)], i + 1, { color: p.estado === 'PENDIENTE' ? '#6b7280' : '#1f9d74', titulo: q.nombre }).addTo(capa); });
        if (x.u) L.marker([num(x.u.latitud), num(x.u.longitud)], { zIndexOffset: 800, icon: L.divIcon({ html: `<div class="dr-camion" style="--c:${col3[x.estado]}"><i class="ti ti-truck" aria-hidden="true"></i><span>${esc(placa(B, x.v.vehiculo_id))}</span></div>`, className: 'dr-pin-caja', iconSize: [90, 28], iconAnchor: [14, 14] }) }).on('click', () => { sel = sel === x.v.id ? null : x.v.id; encuadra = true; pintar(); }).addTo(capa);
      });
      alertas.filter((a) => conGps(a) && (!sel || a.viaje_id === sel)).forEach((a) => L.circleMarker([num(a.latitud), num(a.longitud)], { radius: 7, color: '#fff', weight: 2, fillColor: a.gravedad === 'ALTA' ? '#c92a2a' : '#b7791f', fillOpacity: 1 }).bindTooltip(esc(`${a.tipo} · ${hora(a.inicio_en)}`)).addTo(capa));
      mapa.invalidateSize(); if (encuadra && capa.getLayers().length) { mapa.fitBounds(capa.getBounds().pad(0.12), { maxZoom: 14 }); encuadra = false; }
    }
    function panelar() {
      const el = ctx.pDet.querySelector('.dr-tm-pn'), n = (k, t, a, b, s = 1) => campo(t, `<input type="number" name="${k}" min="${a}" max="${b}" step="${s}" value="${num(conf[k])}" required>`);
      el.innerHTML = panel ? `<form class="dr-tm-f" data-f="limites">${n('desvio_km', 'Desvío de ruta desde (km)', 0.5, 100, 0.5)}${n('retraso_min', 'Retraso desde (min)', 1, 600)}${n('atencion_extra_min', 'Con el cliente de más (min)', 1, 600)}${n('parada_min', 'Parada no autorizada desde (min)', 2, 240)}${n('velocidad_max', 'Velocidad máxima (km/h)', 20, 200)}${n('radio_m', 'Radio del cliente o bodega (m)', 30, 2000)}${n('sin_senal_min', 'Sin señal desde (min)', 3, 240)}<button type="submit" class="boton primario-sm">Guardar</button><button type="button" class="boton secundario-sm" data-accion="limites">Cerrar</button><small class="tk-tenue">El desvío se mide contra la línea entre el último punto y los que faltan: no sigue las calles, por eso conviene no bajarlo de 2 km.</small></form>` : '';
    }
    async function guardarLimites(form) {
      if (!form.reportValidity()) return; const d = Object.fromEntries(Object.keys(LIM).map((k) => [k, k === 'desvio_km' ? num(form.elements[k].value) : Math.round(num(form.elements[k].value))]));
      const { error } = await sb.from('dr_telemetria_config').upsert({ localidad_id: ctx.sel.loc, ...d, modificado_en: new Date().toISOString() }, { onConflict: 'localidad_id' }); if (error) return aviso(err(error)); conf = { ...conf, ...d }; panel = false; panelar(); pintar(); aviso('Límites guardados');
    }
    async function cambiar(id, d) { const { error } = await sb.from('dr_bitacora').update({ ...d, atendido_por: (window.FIN.perfil()?.usuario || '').toUpperCase(), atendido_en: new Date().toISOString() }).eq('id', id); if (error) return aviso(err(error)); abierta = null; document.activeElement?.blur?.(); await leer(turno); pintar(); }
    async function avisar() {
      try { if (quiere()) { localStorage.removeItem(CLAVE); botones(); return aviso('Avisos desactivados en esta computadora'); } localStorage.setItem(CLAVE, JSON.stringify({ loc: ctx.sel.loc })); } catch (_) { return aviso('Este navegador no permite guardar la opción'); }
      sonar(); botones(); const p = window.Notification ? (Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission) : 'denied'; aviso(p === 'granted' ? 'Listo: las alertas te llegan en cualquier pantalla mientras el sistema esté abierto' : 'Listo: verás las alertas dentro del sistema. Para recibirlas en Windows, permite las notificaciones en el navegador');
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { sel = null; puntos = new Map(); cargar(); } });
    cont.addEventListener('submit', (e) => {
      e.preventDefault(); if (e.target.dataset.f === 'limites') return guardarLimites(e.target); if (!e.target.matches('[data-cerrar]')) return; const q = e.target.que.value.trim().toUpperCase(); if (!q) { e.target.que.focus(); return aviso('Escribe qué se hizo'); }
      const a = alertas.find((x) => x.id === abierta); cambiar(abierta, { estado: 'CERRADA', resolucion: q, ...(a?.fin_en ? {} : { fin_en: new Date().toISOString() }) });
    });
    cont.addEventListener('click', (e) => {
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'avisar') return avisar(); if (a === 'limites') { panel = !panel; return panelar(); } if (a === 'bitacora') return ir('dr-bitacora');
      const b = e.target.closest('[data-a]'), al = e.target.closest('[data-alerta]'), id = Number(al?.dataset.alerta), x = alertas.find((y) => y.id === id);
      if (b?.dataset.a === 'atender') return cambiar(id, { estado: 'EN ATENCIÓN' }); if (b?.dataset.a === 'cerrar') { abierta = id; pintar(); return ctx.pDet.querySelector('[data-cerrar] input')?.focus(); } if (b?.dataset.a === 'reoptimizar') return ir('dr-reoptimizar', { viaje: x.viaje_id, modo: ['FALLA MECÁNICA', 'ACCIDENTE', 'ROBO O ASALTO'].includes(x.tipo) ? 'FALLA' : 'ORDEN' });
      if (al && !e.target.closest('form')) { if (mapa && conGps(x)) mapa.setView([num(x.latitud), num(x.longitud)], 15); return; }
      const tr = e.target.closest('tr[data-viaje]'); if (tr) { const v = Number(tr.dataset.viaje); sel = sel === v ? null : v; encuadra = true; pintar(); }
    });
    iniciar();
  };
  // Lo usan «Geolocalización de clientes» y las pruebas de las direcciones.
  D.geocodificar = { limpiar, consultas, osm, ubicarDireccion, revisarGeo, mapaEn, barra, NIVEL, GEO, sinScript };
})();
