// Distribución y Rutas · Catálogos › Geolocalización de clientes (script 636).
//   Clientes activos con «Aplica Ruta»: dirección, ubicación y mapa. La IA (Edge Function «geolocalizar-clientes») interpreta
//   la dirección y dice cuál de los lugares del mapa corresponde; las coordenadas salen de OpenStreetMap o de las entregas hechas.
//   Al entrar se busca sola la ubicación de cada cliente que no la tiene (primero el que está abierto) y se guarda «Por confirmar»;
//   si el lugar no es seguro (otra zona, solo la zona, poca confianza) queda como propuesta sin guardar.
//   La ubicación se guarda en el punto de entrega del cliente (dr_puntos), que es lo que usan las rutas.
(function () {
  const { esc } = window.UI, D = window.DR, Z = D.piezas, G = D.geocodificar;
  const { num, r2, horaGt, err, aviso, empresaDe, leerTodo, conGps, pt, kmCalle, col, salida, base } = D;
  const { opts, bot, EXPORTA, dato, sec, chip, campo, marco, lista, kpis } = Z, { NIVEL, GEO } = G;
  window.PANTALLAS = window.PANTALLAS || {};
  const COLOR = { SIN: '#7a8699', DUDA: '#d9941a', CONFIRMAR: '#2f6fd6', OK: '#1f9d74' }, MINIMA = 60, LOTE = 10;
  const llano = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

  // Lo ya encontrado en esta sesión, para no repetir la consulta al volver a un cliente o a la pantalla.
  const HALLADO = new Map(), CENTROS = new Map(), GUARDA = ['nuevo', 'interpretada', 'falta', 'res', 'buscada', 'sinIA', 'noEs'];
  const clave = (p) => [p.cliente_id, p.id || '', p.direccion, p.municipio_id || ''].join('|');
  // Direcciones que solo dicen «CIUDAD» o el municipio: buscarlas daría un lugar cualquiera.
  const vaga = (t, ...lugares) => { let s = ` ${llano(t).replace(/[^A-Z0-9Ñ]+/g, ' ')} `; if (!s.trim()) return true; lugares.map(llano).filter(Boolean).forEach((x) => { s = s.replaceAll(` ${x} `, ' '); }); return !s.replace(/\b(CIUDAD|CAPITAL|GUATEMALA|GUATE|DEPARTAMENTO|MUNICIPIO|DIRECCION|SIN|DE|LA|DEL|EL|CA|C|S|N|D|A|GT)\b/g, ' ').trim(); };
  // Centro del municipio: orienta el mapa cuando la dirección no alcanza; nunca se propone como ubicación.
  const centroMuni = (m, d) => { const q = [m, d, 'Guatemala'].filter(Boolean).join(', '); if (!CENTROS.has(q)) CENTROS.set(q, G.osm(q).then((r) => (r[0] ? [num(r[0].lat), num(r[0].lon)] : null)).catch(() => { CENTROS.delete(q); return null; })); return CENTROS.get(q); };

  // Lo que ya se intentó sin éxito no se repite solo en una semana (se guarda una marca, no la dirección).
  const INTENTOS = 'fin-geo-intentos', marcaDe = (p) => { let h = 5381; for (const c of clave(p)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return `${p.cliente_id}:${h.toString(36)}`; };
  const intentos = () => { try { const x = JSON.parse(localStorage.getItem(INTENTOS)) || {}, lim = Date.now() - 7 * 864e5; return Object.fromEntries(Object.entries(x).filter(([, t]) => t > lim)); } catch (_) { return {}; } };
  const anotar = (p) => { try { localStorage.setItem(INTENTOS, JSON.stringify({ ...intentos(), [marcaDe(p)]: Date.now() })); } catch (_) { /* sin almacenamiento */ } };

  async function pedirIA(sb, body) {
    const { data, error } = await sb.functions.invoke('geolocalizar-clientes', { body });
    if (!error) return new Map((data?.casos || []).map((x) => [x.n - 1, x]));
    let t = ''; try { t = (await error.context?.json())?.error || ''; } catch (_) { /* sin cuerpo */ }
    throw new Error(t || 'La función «geolocalizar-clientes» no está instalada en Supabase (Edge Functions).');
  }

  window.PANTALLAS['dr-geo-clientes'] = function (cont) {
    const ctx = Z.abrir(cont, 'Geolocalización de clientes', 'ti-map-pin-search', 'mi-geo gc-cl', 'Distribución y Rutas · Distribución'), { sb } = ctx;
    const f = { estado: '', muni: '', buscar: '' };
    let B = null, filas = [], entregas = new Map(), actual = null, elegida = null, corriendo = false, buscando = null, enCurso = null, espera = 0, turno = 0, general = false, pausa = false, sinFuncion = '', probados = {};

    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      const mio = ++turno; corriendo = false; pausa = false; probados = intentos();
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-map-pin-search'); return; }
      try {
        const b = await base(ctx);
        const [cs, ps, e, v] = await Promise.all([
          leerTodo(() => sb.from('clientes').select('id, codigo, nombre, direccion, departamento_id, municipio_id, contacto, telefono, estado, aplica_ruta').eq('localidad_id', ctx.sel.loc).eq('aplica_ruta', true).order('nombre').order('id')),
          leerTodo(() => sb.from('dr_puntos').select('*').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('nombre').order('id')),
          sb.rpc('dr_puntos_entregas', { p_loc: ctx.sel.loc }), sb.from('dr_puntos').select('geo_confianza').limit(1)]);
        if (e.error) throw e.error; if (v.error) throw v.error; if (mio !== turno) return;
        B = b; entregas = new Map((e.data || []).map((x) => [x.punto_id, x]));
        const de = new Map(); ps.forEach((p) => { if (p.cliente_id) de.set(p.cliente_id, [...(de.get(p.cliente_id) || []), p]); });
        filas = cs.filter((c) => c.estado !== 'INACTIVO').flatMap((c) => (de.get(c.id) || [nuevoPunto(c)]).map((p) => recordar(preparar(p, c))));
      } catch (e) {
        ctx.filtros('');
        if (/geo_confianza/.test(e?.message || '')) { ctx.pDet.innerHTML = '<section class="panel"><p class="vacio">Falta instalar el script 636 (Geolocalización de clientes) en Supabase.</p></section>'; return; }
        return G.sinScript(ctx, e);
      }
      revisar(); const k = actual?.k; actual = filas.find((x) => x.k === k) || visibles()[0] || null; elegida = propuesta(actual); pintarFiltros(); pintar();
    }
    // Un cliente sin punto de entrega sale igual en la lista; el punto se crea al guardar su ubicación.
    const nuevoPunto = (c) => ({ id: null, cliente_id: c.id, nombre: c.nombre, departamento_id: c.departamento_id, municipio_id: c.municipio_id, contacto: c.contacto, telefono: c.telefono });
    const preparar = (p, c) => Object.assign(p, { c, k: p.id ? `p${p.id}` : `c${c.id}`, direccion: p.direccion || c.direccion || '' });
    const recordar = (p) => (conGps(p) ? p : Object.assign(p, HALLADO.get(clave(p))));
    const esVaga = (p) => !!p.limpia?.texto && vaga(p.direccion, muni(p), depto(p));
    const muni = (p) => B.munis.find((m) => m.id === p.municipio_id)?.nombre || '', depto = (p) => B.deptos.find((d) => d.id === p.departamento_id)?.nombre || '';
    const revisar = () => { G.revisarGeo(filas, entregas, muni); filas.forEach((p) => { if (p.estadoGeo === 'SIN' && p.falta) p.dudas.push(p.falta); if (p.estadoGeo === 'SIN' && !p.res?.length && esVaga(p)) p.dudas.push(`Dirección incompleta: solo dice «${p.direccion}»`); else if (p.estadoGeo === 'SIN' && p.res?.length) p.dudas.push(`Elige entre ${p.res.length} lugar(es) encontrados`); else if (p.estadoGeo === 'SIN' && p.buscada && p.limpia.texto) p.dudas.push('El mapa no encontró la dirección'); }); };
    const visibles = () => { const q = llano(f.buscar); return filas.filter((p) => (!f.estado || p.estadoGeo === f.estado) && (!f.muni || String(p.municipio_id || '') === f.muni) && (!q || llano(`${p.c.codigo} ${p.c.nombre} ${p.nombre} ${p.direccion} ${muni(p)}`).includes(q))); };
    const n = (e) => filas.filter((p) => p.estadoGeo === e).length;
    const bodega = () => B.bodegas.find((b) => conGps(b)) || null;
    const lejos = (g) => { const b = bodega(); return b && g ? `${r2(kmCalle(pt(b), g))} km` : ''; };
    // Zona de distribución que cubre ese municipio y número de zona.
    const sector = (mun, zona) => {
      const z = (String(zona || '').match(/\d+/) || [])[0], ls = B.zonas.filter((x) => x.activo !== false && x.municipio_id && String(x.municipio_id) === String(mun)), nums = (x) => String(x.zonas || '').match(/\d+/g) || [];
      return (z && ls.find((x) => nums(x).includes(z))) || ls.find((x) => !nums(x).length) || null;
    };
    const nomSector = (p) => B.zonas.find((x) => x.id === p.zona_id)?.nombre || '';

    function pintarFiltros() {
      const ms = [...new Set(filas.map((p) => p.municipio_id).filter(Boolean))].map((id) => [id, muni({ municipio_id: id })]).sort((a, b) => a[1].localeCompare(b[1]));
      ctx.filtros(`<label class="campo"><span>Estado</span><select name="estado">${opts([['', 'Todos'], ...Object.entries(GEO).map(([k, x]) => [k, x[0]])], f.estado)}</select></label><label class="campo"><span>Municipio</span><select name="muni">${opts(ms, f.muni, 'Todos')}</select></label><label class="campo cx-prov"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Código, cliente, dirección…" autocomplete="off"></label><div class="ec-kpis dr-bloq-k"></div>`,
        `${ctx.admin ? (corriendo ? bot('parar', 'ti-player-stop', 'Detener') : bot('todas', 'ti-sparkles', 'Geolocalizar con IA', 'primario-sm', 'title="Ubica por su dirección a los clientes que aún no tienen ubicación"')) : ''}${bot('general', general ? 'ti-list-details' : 'ti-map-2', general ? 'Ver la lista' : 'Mapa general')}${EXPORTA}`);
    }
    const fila = (p) => `<tr class="dr-fila${p === actual ? ' actual' : ''}" data-k="${p.k}"><td class="num">${esc(String(p.c.codigo ?? ''))}</td><td class="fuerte" title="${esc(p.nombre)}">${esc(p.c.nombre)}${p.id && p.nombre !== p.c.nombre ? ` · ${esc(p.nombre)}` : ''}</td><td title="${esc(p.direccion)}">${esc(p.direccion)}</td><td>${esc(muni(p))}</td><td>${esc(nomSector(p))}</td><td>${conGps(p) ? `${num(p.latitud).toFixed(5)}, ${num(p.longitud).toFixed(5)}` : '—'}</td><td>${confia(p.geo_confianza)}</td><td>${chip(...GEO[p.estadoGeo])}</td><td title="${esc(p.dudas.join('. '))}">${p.dudas.map((d) => `<span>${esc(d)}</span>`).join('. ')}</td></tr>`;
    const totales = () => {
      const ub = filas.filter(conGps).length;
      kpis(ctx, [['Con ubicación', `${ub} de ${filas.length}`, filas.length && ub === filas.length ? 'ec-fin' : ''], ['Por confirmar', n('CONFIRMAR')], ['Con dudas', n('DUDA'), n('DUDA') ? 'ec-alerta' : ''], ['Sin ubicación', n('SIN'), n('SIN') ? 'ec-alerta' : '']]);
    };
    // Refresca un cliente de la lista sin tocar la ficha que se está usando.
    function pintarFila(p) { totales(); const tr = ctx.pDet.querySelector(`tr.dr-fila[data-k="${p.k}"]`) || ctx.pDet.querySelector(`tr.dr-fila[data-k="${p.k0}"]`); if (tr) tr.outerHTML = fila(p); }
    function pintar() {
      totales();
      if (general) return pintarGeneral();
      const ls = visibles();
      const t = lista([['Código', 'num'], ['Cliente'], ['Dirección'], ['Municipio'], ['Sector'], ['Ubicación'], ['Confianza'], ['Estado'], ['Qué revisar']], ls.slice(0, 500).map(fila).join(''),
        filas.length ? 'Ninguno con ese filtro.' : 'No hay clientes activos con «Aplica Ruta» en esta empresa. Márcalos en «Clientes».');
      marco(cont, ctx, t, ficha()); mapear(); alAbrir();
    }
    const confia = (c) => (c == null ? '—' : `${G.barra(num(c) / 100, `${c} %`, num(c) >= MINIMA ? 'ok' : 'mal')} ${c} %`);

    // ---------------- Ficha: dirección, ubicación y mapa ----------------
    const lugar = () => elegida || (conGps(actual) ? { ...pt(actual), nivel: null } : null);
    const opciones = () => { const e = entregas.get(actual?.id); return [...(e ? [e.op ||= { lat: num(e.latitud), lng: num(e.longitud), nivel: 'ENTREGAS', precision: Math.max(20, num(e.separacion_m)), texto: `Centro de ${e.veces} entregas hechas aquí, separadas ${e.separacion_m} m entre sí` }] : []), ...(actual?.res || [])]; };
    function enlaces(g) {
      if (!g) return ''; const c = `${num(g.lat).toFixed(6)},${num(g.lng).toFixed(6)}`;
      return `<a class="boton secundario-sm" href="https://www.google.com/maps/search/?api=1&query=${c}" target="_blank" rel="noopener"><i class="ti ti-map" aria-hidden="true"></i> Google Maps</a><a class="boton secundario-sm" href="https://waze.com/ul?ll=${c}&navigate=yes" target="_blank" rel="noopener"><i class="ti ti-navigation" aria-hidden="true"></i> Waze</a>`;
    }
    function ficha() {
      const p = actual; if (!p) return '<form class="dr-ficha"><p class="ck-elige"><i class="ti ti-map-pin-search" aria-hidden="true"></i> Elige un cliente de la lista.</p></form>';
      const dis = ctx.admin ? '' : 'disabled', ops = opciones(), g = lugar(), ia = elegida?.ia || (!elegida && p.geo_confianza != null ? { confianza: p.geo_confianza, motivo: p.geo_nota } : null), q = !conGps(p) && p.nuevo ? p.nuevo : p, z = q.zona || p.zona || p.limpia.zona, sg = p.zona_id || sector(q.municipio_id, z)?.id; // q: lo que leyó la búsqueda
      return `<form class="dr-ficha" novalidate><div class="cl-banda"><i class="ti ti-map-pin" aria-hidden="true"></i><span>${esc(p.c.codigo ?? '')} · ${esc(p.c.nombre)}</span>${chip(...GEO[p.estadoGeo])}<span class="dr-bloq-m">${esc([p.c.contacto, p.c.telefono].filter(Boolean).join(' · '))}</span><span class="dr-esp"></span>${conGps(p) ? `${dato('Precisión', p.precision_m ? `±${Math.round(num(p.precision_m))} m` : '')}${dato('Ubicó', [p.georef_por, p.georef_en ? horaGt(p.georef_en) : ''].filter(Boolean).map(esc).join(' · '))}` : ''}${bodega() ? dato('Desde la bodega', lejos(g)) : ''}
          ${ctx.admin ? '<div class="dr-ficha-acc"><button type="submit" class="boton primario-sm"><i class="ti ti-map-pin-check" aria-hidden="true"></i> Confirmar ubicación</button></div>' : ''}</div><p class="modal-error tk-error" role="alert"></p>
        <div class="dr-bloq-s">${sec('Dirección', 'ti-home', `<div class="dr-sec-g">${campo('En la ficha del cliente', `<input value="${esc(p.c.direccion || '')}" disabled title="${esc(p.c.direccion || '')}">`, 'dr-4')}${campo('Dirección de entrega', `<input name="direccion" value="${esc(p.direccion)}" maxlength="250" ${dis}>`, 'dr-4')}${campo('Dirección interpretada', `<input name="limpia" value="${esc(p.interpretada || (conGps(p) && p.geo_direccion) || p.limpia.texto)}" maxlength="250" ${dis}>`, 'dr-4')}
            ${campo('Departamento', `<select name="departamento_id" ${dis}>${opts(B.deptos.map((d) => [d.id, d.nombre]), q.departamento_id, '')}</select>`, 'dr-2')}${campo('Municipio', `<select name="municipio_id" ${dis}>${opts(B.munis.filter((m) => !q.departamento_id || m.departamento_id === q.departamento_id).map((m) => [m.id, m.nombre]), q.municipio_id, '')}</select>`, 'dr-2')}
            ${campo('Zona', `<input name="zona" value="${esc(z || '')}" maxlength="30" ${dis}>`)}${campo('Sector de distribución', `<select name="zona_id" ${dis}>${opts(B.zonas.filter((x) => x.activo !== false || x.id === p.zona_id).map((x) => [x.id, `${x.codigo} · ${x.nombre}`]), sg, '')}</select>`, 'dr-3')}${campo('Referencia', `<input name="referencia" value="${esc(p.referencia || '')}" maxlength="200" placeholder="Frente al parque, portón verde" ${dis}>`, 'dr-4')}</div>`)}
          ${sec('Ubicación', 'ti-gps', `<div class="dr-sec-g">${campo('Latitud', `<input name="lat" inputmode="decimal" value="${g ? num(g.lat).toFixed(6) : ''}" ${dis}>`, 'dr-2')}${campo('Longitud', `<input name="lng" inputmode="decimal" value="${g ? num(g.lng).toFixed(6) : ''}" ${dis}>`, 'dr-2')}</div>
            ${ia ? `<p class="mi-nota gc-ia"><i class="ti ti-sparkles" aria-hidden="true"></i> <b>${confia(ia.confianza)}</b> <span>${esc(ia.motivo || '')}</span></p>` : ''}
            <div class="mi-op">${ops.map((o, i) => `<label class="${elegida === o ? 'elegida' : ''}"><input type="radio" name="op" value="${i}" ${elegida === o ? 'checked' : ''} ${dis}><span>${chip(...NIVEL[o.nivel])}${o.ia ? chip('Elegida por la IA', 'azul') : ''}${o.otraZona ? chip('Otra zona', 'mal') : ''}<small>${esc(o.texto)}</small></span></label>`).join('') || `<p class="tk-tenue">${buscando === p || (!elegida && !conGps(p) && !p.buscada && !p.fallo && !corriendo && p.limpia.texto && !esVaga(p)) ? 'Buscando la ubicación por su dirección…' : elegida ? 'Puedes buscarla de nuevo, mover el marcador o hacer clic en otro lugar del mapa.' : esVaga(p) || !p.limpia.texto ? 'La dirección no alcanza para ubicarlo: complétala y presiona «Buscar con IA», o marca el lugar con un clic en el mapa.' : p.buscada ? 'El mapa no encontró esta dirección: marca el lugar con un clic en el mapa.' : conGps(p) ? 'Puedes buscarla de nuevo, mover el marcador o hacer clic en otro lugar del mapa.' : 'Presiona «Buscar con IA» o marca el lugar con un clic en el mapa.'}</p>`}</div>
            <div class="mi-pie">${ctx.admin ? `${bot('buscar', 'ti-sparkles', buscando === p ? 'Buscando…' : 'Buscar con IA', undefined, buscando === p ? 'disabled' : '')}${bot('aqui', 'ti-current-location', 'Estoy aquí', 'secundario-sm', 'title="Toma la ubicación de este dispositivo"')}` : ''}${enlaces(g)}</div>${p.sinIA ? `<small class="dr-ambar">Se buscó sin IA. ${esc(p.sinIA)}</small>` : ''}`)}
          ${sec('Mapa de geolocalización', 'ti-map-2', `<div class="dr-mapa dr-mapa-ficha"></div>${p.dudas.length ? `<ul class="mi-dudas">${p.dudas.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}`, 'dr-bloq-mapa')}</div></form>`;
    }
    const PIN = (L, c, t) => L.divIcon({ html: `<div class="dr-pin" style="--c:${c}">${t}</div>`, className: 'dr-pin-caja', iconSize: [26, 26], iconAnchor: [13, 13] });
    async function mapear() {
      const el = ctx.pDet.querySelector('.dr-mapa-ficha'), p = actual; if (!el || !p) return; const c = lugar(), o0 = opciones()[0], v = c || o0;
      const [L, m] = await G.mapaEn(el, { centro: v ? [v.lat, v.lng] : D.GUATE, zoom: v ? 16 : 11 }); if (!m || p !== actual || !el.isConnected) return;
      opciones().forEach((o) => { if (o !== elegida) L.circleMarker([o.lat, o.lng], { radius: 8, color: o.nivel === 'ENTREGAS' ? '#1f9d74' : '#7a8699', fillOpacity: 0.35 }).bindTooltip(esc(NIVEL[o.nivel][0])).on('click', () => elegir(o)).addTo(m); });
      if (!v && buscando !== p && muni(p)) centroMuni(muni(p), depto(p)).then((q) => { if (q && el.isConnected) m.setView(q, 13); });
      const b = bodega(); if (b) D.marcador(L, [num(b.latitud), num(b.longitud)], 'B', { bodega: true, titulo: b.nombre }).addTo(m);
      if (c) { const mk = L.marker([c.lat, c.lng], { draggable: ctx.admin, icon: PIN(L, '#c92a2a', '!') }).addTo(m); mk.on('dragend', () => { const q = mk.getLatLng(); aMano(q.lat, q.lng); }); const r = num(elegida ? elegida.precision : p.precision_m); if (r > 0 && r < 2000) L.circle([c.lat, c.lng], { radius: r, color: '#c92a2a', weight: 1, fillOpacity: 0.06, interactive: false }).addTo(m); }
      if (ctx.admin) m.on('click', (e) => aMano(e.latlng.lat, e.latlng.lng));
    }
    const aMano = (lat, lng, precision = null) => elegir({ lat, lng, nivel: 'MAPA', precision });
    function elegir(o) { const g = leer(); elegida = o; pintar(); if (g) escribir(g); }
    const CAMPOS = ['direccion', 'limpia', 'departamento_id', 'municipio_id', 'zona', 'zona_id', 'referencia'];
    const leer = () => { const el = ctx.pDet.querySelector('.dr-ficha')?.elements; return el?.direccion ? Object.fromEntries(CAMPOS.map((k) => [k, el[k].value])) : null; };
    const munis = (d) => opts(B.munis.filter((m) => !d || String(m.departamento_id) === String(d)).map((m) => [m.id, m.nombre]), '', '');
    const escribir = (g) => { const el = ctx.pDet.querySelector('.dr-ficha')?.elements; if (!el?.direccion) return; el.municipio_id.innerHTML = munis(g.departamento_id); CAMPOS.forEach((k) => { el[k].value = g[k] ?? ''; }); };
    function abrirP(p) { actual = p; elegida = propuesta(p); pintar(); }
    // Lo que se muestra al abrir: si aún no tiene ubicación, la mejor encontrada; si ya tiene, la guardada.
    const propuesta = (p) => (!p || p.noEs ? null : conGps(p) ? p.res?.find((o) => o.ia) || (p.geo_por_confirmar && p.res?.find((o) => Math.abs(o.lat - num(p.latitud)) + Math.abs(o.lng - num(p.longitud)) < 1e-5)) || null : p.res?.[0] || null);

    // ---------------- IA y búsqueda ----------------
    // Municipio y departamento de la ficha; si faltan, los que leyó la IA.
    function territorio(x, g) {
      if (g.municipio_id || !x) return {};
      const d = B.deptos.find((y) => llano(y.nombre) === llano(x.departamento)), ls = B.munis.filter((y) => llano(y.nombre) === llano(x.municipio) && (!d || y.departamento_id === d.id));
      return ls.length === 1 ? { municipio_id: ls[0].id, departamento_id: ls[0].departamento_id } : d && !g.departamento_id ? { departamento_id: d.id } : {};
    }
    // Interpreta, busca y elige para unas filas. Sin IA sigue con las reglas de escritura y lo deja anotado.
    async function localizar(ps, textos, avance, seguir) {
      let ia = new Map(), fallo = ''; const util = ps.map((_, i) => i).filter((i) => !vaga(textos[i]?.limpia || ps[i].direccion, muni(ps[i]), depto(ps[i])));
      const env = (p, i) => ({ cliente_id: p.cliente_id, punto_id: p.id, ...(textos[i]?.limpia ? { direccion: [textos[i].limpia, muni({ municipio_id: Number(textos[i].municipio_id) })].filter(Boolean).join(', ') } : {}) });
      if (util.length && sinFuncion) fallo = sinFuncion; else if (util.length) try { const r = await pedirIA(sb, { accion: 'interpretar', filas: util.map((i) => env(ps[i], i)) }); ia = new Map([...r].map(([j, x]) => [util[j], x])); } catch (e) { fallo = e.message; if (/no está instalada|ANTHROPIC_API_KEY/.test(fallo)) sinFuncion = fallo; }
      for (let i = 0; i < ps.length; i++) {
        if (!seguir()) return fallo; const p = ps[i], x = ia.get(i), t = textos[i] || p; avance(i);
        const te = territorio(x, t), mun = Number(te.municipio_id || t.municipio_id) || null, dep = Number(te.departamento_id || t.departamento_id) || null, L = G.limpiar(x?.direccion || textos[i]?.limpia || p.direccion); // p.limpia es un objeto, no el texto
        const rs = !util.includes(i) ? [] : await G.ubicarDireccion(L, muni({ municipio_id: mun }), depto({ departamento_id: dep }), x?.zona || t.zona, x?.busquedas);
        p.nuevo = { municipio_id: mun, departamento_id: dep, zona: x?.zona || t.zona || L.zona || '' }; p.interpretada = x?.direccion || L.texto; p.falta = x?.falta ? `Falta: ${x.falta}` : ''; p.res = rs; p.buscada = true; p.sinIA = fallo; p.noEs = false;
      }
      const con = ps.map((p, i) => [p, i]).filter(([p]) => p.res.length);
      if (!fallo && con.length && seguir()) {
        try {
          const r = await pedirIA(sb, { accion: 'elegir', filas: con.map(([p, i]) => ({ ...env(p, i), direccion: p.interpretada, lugares: p.res.map((o) => ({ texto: o.texto, nivel: o.nivel })) })) });
          con.forEach(([p], j) => { const x = r.get(j); if (!x) return; const o = p.res[x.elegido]; if (o) { o.ia = { confianza: x.confianza, motivo: x.motivo }; p.res = [o, ...p.res.filter((y) => y !== o)]; } else { p.noEs = true; if (x.motivo) p.falta = x.motivo; } });
        } catch (e) { fallo = e.message; con.forEach(([p]) => { p.sinIA = fallo; }); }
      }
      ps.forEach((p, i) => { if (!textos[i] && p.buscada) memorizar(p); });
      return fallo;
    }
    const memorizar = (p) => HALLADO.set(clave(p), Object.fromEntries(GUARDA.map((k) => [k, p[k]])));
    // Se busca sola: primero el cliente abierto (con una pausa corta, para no consultar los que solo se pasan de largo) y después los demás.
    const falta = (p) => !conGps(p) && !p.buscada && !p.fallo && !!p.limpia.texto && !esVaga(p);
    const siguiente = () => (actual && !elegida && falta(actual) ? actual : ctx.admin && !pausa ? filas.find((p) => p !== actual && falta(p) && !probados[marcaDe(p)]) : null);
    function alAbrir() {
      clearTimeout(espera); if (corriendo || enCurso || !siguiente()) return;
      espera = setTimeout(() => { const p = siguiente(); if (p && !corriendo && !enCurso && !general && cont.isConnected) lanzar(true, p); }, 350);
    }
    async function buscar() {
      const p = actual, g = leer(); if (corriendo) { ctx.pDet.querySelector('.modal-error').textContent = 'Espera a que termine la búsqueda en curso.'; return; }
      if (!g.limpia.trim()) { ctx.pDet.querySelector('.modal-error').textContent = 'Escribe la dirección que se va a buscar.'; return; }
      clearTimeout(espera); sinFuncion = ''; while (enCurso) await enCurso; if (p === actual && cont.isConnected && !general) lanzar(false);
    }
    const lanzar = (solo, p = actual) => { enCurso = (p === actual ? ubicar(solo) : deFondo(p)).finally(() => { enCurso = null; if (cont.isConnected && !general) alAbrir(); }); };
    // ¿El lugar encontrado es seguro para guardarlo sin que alguien lo elija?
    const seguro = (p, o = p.res?.[0]) => !!o && !p.noEs && !o.otraZona && o.nivel !== 'ZONA' && !(o.ia && o.ia.confianza < MINIMA);
    // Guarda lo encontrado en el punto de entrega del cliente, «Por confirmar» si salió de la dirección.
    async function aplicar(p, o, real) {
      const t = real ? p : { ...p, ...p.nuevo };
      await grabar(p, { direccion: p.direccion.toUpperCase() || null, municipio_id: t.municipio_id || null, departamento_id: t.departamento_id || null, zona: t.zona || p.limpia.zona || null, zona_id: p.zona_id || sector(t.municipio_id, t.zona || p.limpia.zona)?.id || null, ...datosGeo(o, real ? p.limpia.texto : p.interpretada, !real) });
    }
    async function aplicarSola(p) {
      if (!ctx.admin || conGps(p) || p.fijando) return; if (!seguro(p)) return anotar(p);
      p.auto = aplicar(p, p.res[0]).catch((e) => { pausa = true; p.noGuardo = e.message; }); await p.auto; p.auto = null;
    }
    // Los demás clientes de la lista, de uno en uno y sin mover la ficha abierta.
    async function deFondo(p) {
      const mio = turno;
      try { await localizar([p], [], () => {}, () => cont.isConnected && mio === turno); } catch (e) { pausa = true; return; }
      if (mio !== turno || !cont.isConnected || !p.buscada) return; if (p !== actual || !elegida) await aplicarSola(p);
      if (mio !== turno || !cont.isConnected) return; revisar(); if (general) return;
      if (p === actual) { if (!elegida) { elegida = propuesta(p); repintar(null); } else pintarFila(p); } else pintarFila(p);
    }
    // Vuelve a pintar sin perder lo que el usuario escribió ni dónde estaba en la lista.
    function repintar(g) {
      const foco = ctx.pDet.contains(document.activeElement) ? document.activeElement : null, k = foco?.name, sel = k && foco.type !== 'radio' ? [foco.selectionStart, foco.selectionEnd] : null, y = ctx.pDet.querySelector('.dr-lista')?.scrollTop;
      pintar(); if (g) escribir(g); const l = ctx.pDet.querySelector('.dr-lista'); if (l && y != null) l.scrollTop = y;
      const n = k && ctx.pDet.querySelector('.dr-ficha')?.elements[k]; if (n?.focus) { n.focus({ preventScroll: true }); try { if (sel?.[0] != null) n.setSelectionRange(...sel); } catch (_) { /* lista desplegable */ } }
    }
    async function ubicar(solo) {
      const p = actual, g = leer(); let fallo = ''; buscando = p; p.fallo = false; repintar(g);
      try { await localizar([p], solo ? [] : [g], () => {}, () => cont.isConnected); } catch (e) { fallo = e.message === 'Failed to fetch' ? 'No hay conexión con el servicio de mapas.' : e.message; p.fallo = true; }
      buscando = null; if (solo && conGps(p)) p.res = null; // se confirmó mientras se buscaba
      const v = leer(), intacta = p !== actual || (!elegida && JSON.stringify(v) === JSON.stringify(g));
      if (solo && !fallo && p.buscada && intacta && cont.isConnected) await aplicarSola(p); // si alguien ya está escribiendo o eligiendo, decide esa persona
      revisar(); if (!cont.isConnected || general || p !== actual) return;
      const h = leer(); if (!h) return pintar();
      if (!fallo && !(solo && (elegida || (conGps(p) && !p.geo_por_confirmar)))) {
        elegida = propuesta(p) || (p.noEs ? null : p.res?.[0] || null);
        const x = { limpia: p.interpretada, municipio_id: p.nuevo?.municipio_id || '', departamento_id: p.nuevo?.departamento_id || '', zona: p.nuevo?.zona || '', zona_id: g.zona_id || sector(p.nuevo?.municipio_id, p.nuevo?.zona)?.id || '' };
        Object.keys(x).forEach((k) => { if (h[k] === g[k]) h[k] = x[k]; }); // lo que se cambió mientras buscaba se respeta
      }
      if (p.noGuardo) { fallo = `Se encontró, pero no se pudo guardar: ${p.noGuardo}`; p.noGuardo = null; }
      repintar(h); if (fallo) ctx.pDet.querySelector('.modal-error').textContent = fallo;
    }

    // ---------------- Guardar ----------------
    const quien = () => (window.FIN.perfil()?.usuario || '').toUpperCase();
    const datosGeo = (o, limpia, confirmar) => ({ latitud: Math.round(o.lat * 1e7) / 1e7, longitud: Math.round(o.lng * 1e7) / 1e7, precision_m: o.precision ? Math.round(o.precision * 10) / 10 : null, georef_en: new Date().toISOString(), georef_por: quien(), geo_origen: o.ia ? 'IA' : o.nivel === 'ENTREGAS' ? 'ENTREGAS' : o.nivel === 'MAPA' ? 'MAPA' : 'DIRECCIÓN', geo_direccion: limpia || null, geo_por_confirmar: confirmar, geo_confianza: o.ia?.confianza ?? null, geo_nota: o.ia?.motivo || null });
    async function grabar(p, d) {
      let id = p.id;
      // Si otra persona ya creó el punto de este cliente, se actualiza ese.
      if (!id) { const y = await sb.from('dr_puntos').select('id').eq('cliente_id', p.cliente_id).eq('localidad_id', ctx.sel.loc).eq('activo', true).order('id').limit(1); if (y.error) throw new Error(err(y.error)); id = y.data?.[0]?.id; }
      const r = id ? await sb.from('dr_puntos').update(d).eq('id', id).select('*').single() : await sb.from('dr_puntos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, cliente_id: p.cliente_id, nombre: p.c.nombre, contacto: p.c.contacto || null, telefono: p.c.telefono || null, ...d }).select('*').single();
      if (r.error) throw new Error(err(r.error)); p.k0 = p.k; preparar(Object.assign(p, r.data), p.c);
    }
    async function guardar(form) {
      const p = actual, g = leer(), er = form.querySelector('.modal-error'), el = form.elements, la = num(el.lat.value), lo = num(el.lng.value); er.textContent = '';
      if (!el.lat.value.trim() || !el.lng.value.trim()) { er.textContent = 'Elige una ubicación encontrada o marca el lugar en el mapa.'; return; }
      if (!(la >= 13.6 && la <= 17.9 && lo >= -92.3 && lo <= -88.1)) { er.textContent = 'Las coordenadas están fuera de Guatemala: revisa la latitud y la longitud.'; return; }
      const mayus = (v) => v.trim().toUpperCase() || null, d = { direccion: mayus(g.direccion), referencia: mayus(g.referencia), departamento_id: Number(g.departamento_id) || null, municipio_id: Number(g.municipio_id) || null, zona: mayus(g.zona), zona_id: Number(g.zona_id) || null, geo_por_confirmar: false, ...(elegida ? datosGeo(elegida, g.limpia.trim(), false) : {}) };
      const b = form.querySelector('[type=submit]'), antes = visibles(), i = antes.indexOf(p); b.disabled = true; p.fijando = true;
      try { if (p.auto) await p.auto; await grabar(p, d); } catch (e) { b.disabled = false; er.textContent = e.message; return; } finally { p.fijando = false; }
      p.res = null; p.falta = ''; p.interpretada = ''; revisar(); aviso('Ubicación confirmada'); const v = visibles(); if (p === actual) abrirP(v.includes(p) ? p : v[i] || v.at(-1) || null); else pintar();
    }
    // Todos los que faltan, por grupos. Lo que sale de la dirección queda «Por confirmar».
    async function todas() {
      clearTimeout(espera); while (enCurso) await enCurso; if (corriendo || !cont.isConnected) return; clearTimeout(espera); const vs = visibles(), pend = vs.filter((p) => p.estadoGeo === 'SIN'), ps = pend.filter((p) => p.limpia.texto || entregas.get(p.id)?.veces >= 2);
      if (!ps.length) return aviso(pend.length ? 'Los clientes pendientes no tienen dirección escrita' : 'No hay clientes pendientes de ubicar');
      if (!confirm(`¿Geolocalizar ${ps.length} cliente(s) de la lista?\n\nLa IA lee la dirección y se busca en OpenStreetMap. Solo se envía la dirección, sin el nombre del cliente. Tarda cerca de ${Math.max(1, Math.round((ps.length * 3.5) / 60))} min; deja esta pantalla abierta.\n\nQuedan «Por confirmar» para que las revises.`)) return;
      const mio = turno, seguir = () => corriendo && mio === turno && cont.isConnected; corriendo = true; general = false; pintarFiltros(); pintar(); let bien = 0, duda = 0, no = 0, corte = '', fallo = '';
      for (let i = 0; i < ps.length && seguir() && !corte; i += LOTE) {
        const l = ps.slice(i, i + LOTE), real = (p) => { const e = entregas.get(p.id); return e?.veces >= 2 && e.separacion_m <= 200 ? { lat: num(e.latitud), lng: num(e.longitud), nivel: 'ENTREGAS', precision: Math.max(20, num(e.separacion_m)) } : null; };
        const avance = (j) => { const b = ctx.pFil.querySelector('[data-accion=parar]'); if (b) b.lastChild.textContent = ` Detener (${Math.min(ps.length, i + j + 1)} de ${ps.length})`; }; avance(0);
        const dir = l.filter((p) => !real(p) && p.limpia.texto); if (dir.length) { try { fallo = await localizar(dir, [], avance, seguir) || fallo; } catch (e) { corte = e.message === 'Failed to fetch' ? 'Sin conexión con el servicio de mapas.' : e.message; } }
        if (mio !== turno) return;
        for (const p of l) {
          const r = real(p), o = r || (p.buscada ? p.res?.[0] : null); if (!r && !p.buscada) continue; // no alcanzó a buscarse
          if (!o) { no++; continue; }
          if (!r && !seguro(p, o)) { duda++; continue; }
          try { await aplicar(p, o, !!r); p.res = null; p.falta = ''; p.interpretada = ''; bien++; } catch (e) { corte = e.message; break; }
        }
        if (mio !== turno) return; revisar(); if (cont.isConnected && !ctx.pDet.contains(document.activeElement)) pintar();
      }
      if (mio !== turno) return; corriendo = false; revisar(); if (!cont.isConnected) return; pintarFiltros(); abrirP(actual);
      aviso(`${bien} ubicados · ${duda} con dudas (elige el lugar) · ${no} sin encontrar${corte ? ` · ${corte}` : ''}${fallo ? ` · Sin IA: ${fallo}` : ''}`);
    }

    // ---------------- Mapa general ----------------
    async function pintarGeneral() {
      const ls = visibles(), con = ls.filter(conGps);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c"><div class="dr-cat-g gc-general"><p class="mi-nota">${Object.entries(GEO).filter(([k]) => k !== 'SIN').map(([k, x]) => `<span><i class="gc-punto" style="--c:${COLOR[k]}"></i> ${esc(x[0])}: <b>${con.filter((p) => p.estadoGeo === k).length}</b></span>`).join('')}<span>Haz clic en un punto para abrir su ficha.</span></p><div class="dr-mapa gc-mapa"></div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); const el = ctx.pDet.querySelector('.gc-mapa'), [L, m] = await G.mapaEn(el, {}); if (!m || !el.isConnected) return;
      const b = bodega(), pts = con.map((p) => [num(p.latitud), num(p.longitud)]); if (b) D.marcador(L, [num(b.latitud), num(b.longitud)], 'B', { bodega: true, titulo: b.nombre }).addTo(m);
      con.forEach((p) => L.circleMarker([num(p.latitud), num(p.longitud)], { radius: 8, color: '#fff', weight: 2, fillColor: COLOR[p.estadoGeo], fillOpacity: 0.95 }).bindTooltip(`<b>${esc(p.c.nombre)}</b><br>${esc(p.direccion)}`).on('click', () => { general = false; pintarFiltros(); abrirP(p); }).addTo(m));
      if (pts.length) m.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
    }
    function exportar(formato) {
      salida(formato, { titulo: 'Geolocalización de clientes', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Clientes', archivo: 'geolocalizacion_clientes', parametros: [`Empresa: ${empresaDe(ctx)}`], columnas: [col('Código', 'texto', 8), col('Cliente', 'texto', 30), col('Dirección', 'texto', 38), col('Municipio', 'texto', 16), col('Zona', 'texto', 7), col('Sector', 'texto', 18), col('Latitud', 'texto', 11), col('Longitud', 'texto', 11), col('Confianza', 'texto', 10), col('Estado', 'texto', 13), col('Qué revisar', 'texto', 34)],
        filas: visibles().map((p) => ({ valores: [String(p.c.codigo ?? ''), p.c.nombre, p.direccion, muni(p), p.zona || '', nomSector(p), conGps(p) ? String(p.latitud) : '', conGps(p) ? String(p.longitud) : '', p.geo_confianza != null ? `${p.geo_confianza} %` : '', GEO[p.estadoGeo][0], p.dudas.join('. ')] })) });
    }

    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e), t = e.target; if (c === 'org' || c === 'loc') { actual = null; f.muni = ''; return cargar(); }
      if (t.name === 'estado' || t.name === 'muni') { f[t.name] = t.value; return abrirP(visibles().includes(actual) ? actual : visibles()[0] || null); }
      if (t.name === 'op') return elegir(opciones()[Number(t.value)]);
      if (t.name === 'lat' || t.name === 'lng') { const el = t.form.elements, la = num(el.lat.value), lo = num(el.lng.value); if (el.lat.value.trim() && el.lng.value.trim() && Math.abs(la) <= 90 && Math.abs(lo) <= 180) aMano(la, lo); return; }
      if (t.name === 'direccion') t.form.elements.limpia.value = G.limpiar(t.value).texto; if (t.name === 'departamento_id') t.form.elements.municipio_id.innerHTML = munis(t.value);
      if (t.name === 'municipio_id' || t.name === 'zona') { const el = t.form.elements, s = sector(el.municipio_id.value, el.zona.value); if (s) el.zona_id.value = s.id; }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar') { f.buscar = e.target.value; pintar(); } });
    cont.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('.dr-ficha') && actual && ctx.admin) guardar(e.target); });
    cont.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr.dr-fila'); if (tr) return abrirP(filas.find((p) => p.k === tr.dataset.k)); const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'todas') todas(); else if (a === 'parar') corriendo = false; else if (a === 'buscar') buscar(); else if (a === 'general') { general = !general; pintarFiltros(); pintar(); } else if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
      else if (a === 'aqui') { const p = actual, er = ctx.pDet.querySelector('.modal-error'); er.textContent = 'Tomando la ubicación…'; try { const u = await D.ubicacion(); if (p === actual) aMano(u.lat, u.lng, u.precision); } catch (x) { if (p === actual) er.textContent = x.message; } }
    });
    iniciar();
  };
})();
