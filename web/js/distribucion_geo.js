// Distribución y Rutas (script 617) · Registros › Geolocalización.
//   Compara las señales GPS de cada persona con la ubicación de los clientes de su ruta (radio en metros) y con el orden planificado.
//   A la izquierda las personas del día con su resultado; a la derecha el mapa y las paradas de la elegida. «Validar» guarda la revisión.
(function () {
  const { esc } = window.UI;
  const D = window.DR;
  const { fmt } = window.BANCOS, { montar, num, kpi, horaGt, err, aviso, empresaDe, leerTodo, falta, conGps, col, salida, base } = D;
  const VERDE = '#1f9d74', ROJO = '#c92a2a', AMBAR = '#b7791f', GRIS = '#6b7280';
  const PARADA = { 'EN EL LUGAR': ['En el lugar', 'aprobada', VERDE], 'FUERA DEL LUGAR': ['Fuera del lugar', 'anulada', ROJO], 'NO VISITADA': ['No visitada', 'anulada', ROJO], 'SIN SEÑAL': ['Sin señal', 'pendiente', AMBAR], 'SIN UBICACIÓN': ['Cliente sin ubicación', 'pendiente', AMBAR], PENDIENTE: ['Pendiente', '', GRIS] };
  const VIAJE = { CUMPLE: ['Cumple la ruta', 'aprobada'], 'FUERA DEL LUGAR': ['Fuera del lugar', 'anulada'], 'NO VISITÓ': ['No visitó a un cliente', 'anulada'], 'SIN SEÑAL': ['Sin señal', 'pendiente'], 'OTRO ORDEN': ['Otro orden', 'pendiente'], 'SIN UBICACIÓN': ['Cliente sin ubicación', 'pendiente'], 'EN CURSO': ['En curso', ''] };
  const marca = (m, k) => `<span class="pc-marca ${m[k]?.[1] || ''}">${esc(m[k]?.[0] || k || '')}</span>`;
  const hora = (v) => (v ? horaGt(v).slice(-5) : '—');
  const metros = (n) => (n == null ? '—' : num(n) >= 1000 ? `${(num(n) / 1000).toFixed(2)} km` : `${Math.round(num(n))} m`);

  window.PANTALLAS['dr-geo'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Geolocalización', icono: 'ti-map-pin-check', clase: 'bk-movimientos bm-solo cx-rep dr-gl', grupo: 'Distribución y Rutas · Registros' });
    const { sb } = ctx;
    const f = { fecha: '', radio: 100 };
    let vista = 'viajes', cels = [], marcajes = [], ptsM = new Map(), celSel = null, enlace = null, reloj = null, propio = null, miPos = null, nota = '';
    const enCelular = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 && innerWidth < 900;
    let B = null, rutas = [], viajes = [], geos = [], detalles = [], paradas = [], puntos = [], actual = null, turno = 0, ocupado = false;
    const geoDe = (v) => geos.find((g) => g.viaje_id === v?.id);
    const persona = (v) => B.ruteros.find((x) => x.id === v.piloto_id)?.nombre || 'Sin piloto';
    const ruta = (v) => rutas.find((r) => r.id === v.ruta_id);
    const placa = (v) => B.vehiculos.find((x) => x.id === v.vehiculo_id)?.placa || '';
    const pideProceso = (v) => { const g = geoDe(v); return !g || (g.estado !== 'VALIDADO' && v.cerrado_en && new Date(v.cerrado_en) > new Date(g.procesado_en)); };
    const leer = async (q) => { const { data, error } = await q; if (error) throw error; return data || []; };

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    // Al abrir: el último día con viajes por validar; si no hay, hoy o el último día con viajes despachados.
    async function fechaInicial() {
      const pend = await leer(sb.from('dr_geolocalizaciones').select('viaje_id').eq('localidad_id', ctx.sel.loc).eq('estado', 'PROCESADO').order('id', { ascending: false }).limit(200));
      if (pend.length) { const v = await leer(sb.from('dr_viajes').select('fecha').in('id', pend.map((x) => x.viaje_id)).order('fecha', { ascending: false }).limit(1)); if (v.length) return String(v[0].fecha).slice(0, 10); }
      const u = await leer(sb.from('dr_viajes').select('fecha').eq('localidad_id', ctx.sel.loc).in('estado', ['EN RUTA', 'CERRADO']).lte('fecha', D.hoy()).order('fecha', { ascending: false }).limit(1));
      return u.length ? String(u[0].fecha).slice(0, 10) : D.hoy();
    }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-map-pin-check'); return; }
      try {
        B = await base(ctx); rutas = await leer(sb.from('dr_rutas').select('id, codigo, nombre, color').eq('localidad_id', ctx.sel.loc));
        if (!f.fecha) f.fecha = await fechaInicial();
        if (vista === 'marcajes') await leerMarcajes(); else await leerDia();
      } catch (e) { return error(e); }
      if (vista === 'marcajes') { filtrosMarcajes(); return pintarMarcajes(); }
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label><label class="campo dr-gl-r"><span>Radio permitido (m)</span><input type="number" name="radio" value="${f.radio}" min="20" max="2000" step="10"></label>`,
        `<button type="button" class="boton secundario-sm" data-accion="marcajes"><i class="ti ti-device-mobile" aria-hidden="true"></i> Marcajes del celular</button>${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="todos" title="Compara el GPS de todas las personas del día que aún no están validadas"><i class="ti ti-player-play" aria-hidden="true"></i> Procesar todos</button>' : ''}<button type="button" class="boton secundario-sm" data-accion="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-accion="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
      pintar();
    }
    function error(e) {
      ctx.filtros('');
      if (/dr_celular|dr_marcaje/.test(e?.message || '')) { filtrosMarcajes(); ctx.pDet.innerHTML = '<section class="panel"><p class="vacio">Falta instalar el script 619 (Marcaje desde el celular) en Supabase.</p></section>'; }
      else if (/dr_geo/.test(e?.message || '')) ctx.pDet.innerHTML = '<section class="panel"><p class="vacio">Falta instalar el script 617 (Geolocalización) en Supabase.</p></section>';
      else falta(ctx, e);
    }
    async function leerDia() {
      viajes = await leer(sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', f.fecha).in('estado', ['EN RUTA', 'CERRADO']).order('numero'));
      const ids = viajes.map((v) => v.id); geos = []; detalles = []; paradas = []; puntos = [];
      if (ids.length) {
        [geos, paradas] = await Promise.all([leer(sb.from('dr_geolocalizaciones').select('*').in('viaje_id', ids)), leerTodo(() => sb.from('dr_viaje_paradas').select('*').in('viaje_id', ids).order('id'))]);
        if (geos.length) detalles = await leerTodo(() => sb.from('dr_geolocalizacion_paradas').select('*').in('geolocalizacion_id', geos.map((g) => g.id)).order('id'));
        const pIds = [...new Set(paradas.map((p) => p.punto_id).filter(Boolean))];
        for (let i = 0; i < pIds.length; i += 200) puntos.push(...await leer(sb.from('dr_puntos').select('id, nombre, latitud, longitud').in('id', pIds.slice(i, i + 200))));
      }
      actual = viajes.find((v) => v.id === actual?.id) || viajes.find((v) => geoDe(v)?.estado === 'PROCESADO' && geoDe(v).resultado !== 'CUMPLE') || viajes[0] || null;
    }
    // Paradas del viaje en el orden planificado, con su resultado si ya se procesó.
    function filasDe(v) {
      const g = geoDe(v);
      return paradas.filter((p) => p.viaje_id === v.id).sort((a, b) => a.orden - b.orden || a.id - b.id).map((p, i) => ({ p, n: i + 1, pu: puntos.find((x) => x.id === p.punto_id), d: g ? detalles.find((x) => x.geolocalizacion_id === g.id && x.parada_id === p.id) : null }));
    }
    function pintar() {
      if (!viajes.length) { ctx.pDet.innerHTML = '<div class="bm-form cx-form cl-clasico"><p class="ck-elige"><i class="ti ti-map-pin-check" aria-hidden="true"></i> No hay viajes despachados en esta fecha.</p></div>'; window.CUENTAS_XLSX.ajustarAlto(cont); return; }
      const hechos = geos.filter((g) => viajes.some((v) => v.id === g.viaje_id)), suma = (k) => hechos.reduce((t, g) => t + num(g[k]), 0), cumplen = hechos.filter((g) => g.resultado === 'CUMPLE').length, porVal = viajes.length - hechos.filter((g) => g.estado === 'VALIDADO').length;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-gl-p">
        <div class="ec-kpis">${kpi('Personas', viajes.length)}${kpi('Paradas en el lugar', hechos.length ? `${suma('en_lugar')} de ${suma('paradas')}` : '—')}${kpi('Cumplen la ruta', `${cumplen} de ${viajes.length}`, cumplen === viajes.length ? 'ec-fin' : '')}${kpi('Fuera del lugar o no visitadas', suma('fuera') + suma('no_visitadas'), suma('fuera') + suma('no_visitadas') ? 'ec-alerta' : '')}${kpi('Sin señal', suma('sin_senal'))}${kpi('Por validar', porVal, porVal ? '' : 'ec-fin')}</div>
        <div class="dr-gl-g"><aside class="dr-vivo-l">${viajes.map(tarjeta).join('')}</aside><section class="dr-gl-d"></section></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      detalle();
    }
    function tarjeta(v) {
      const g = geoDe(v), on = v.id === actual?.id;
      return `<div class="dr-vivo-v${on ? ' elegido' : ''}" role="button" tabindex="0" aria-pressed="${on}" data-viaje="${v.id}"><b><span class="dr-color" style="--c:${esc(ruta(v)?.color || '#2f6fd6')}"></span>${esc(persona(v))}</b>
        <small>${esc(ruta(v)?.nombre || 'Sin ruta')} · ${esc(placa(v))}</small>
        <span class="dr-gl-m">${g ? marca(VIAJE, g.resultado) : '<span class="pc-marca">Sin procesar</span>'}${g?.estado === 'VALIDADO' ? '<span class="dr-gl-ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Validado</span>' : ''}</span>
        <small>${g ? `${g.en_lugar} de ${g.paradas} en el lugar · ${g.orden_ok ? 'orden correcto' : 'orden alterado'}` : `Viaje No. ${v.numero} · Despacho ${esc(hora(v.salida_en))}`}</small></div>`;
    }
    function detalle() {
      const el = ctx.pDet.querySelector('.dr-gl-d'), v = actual; if (!el || !v) return;
      const g = geoDe(v), fs = filasDe(v), viejo = g && pideProceso(v), val = g?.estado === 'VALIDADO';
      const acciones = !ctx.admin ? '' : val ? '<button type="button" class="boton secundario-sm" data-accion="quitar"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Quitar validación</button>'
        : `<button type="button" class="boton secundario-sm" data-accion="uno"><i class="ti ti-player-play" aria-hidden="true"></i> Procesar viaje</button>${g ? '<button type="button" class="boton primario-sm" data-accion="validar"><i class="ti ti-check" aria-hidden="true"></i> Validar viaje</button>' : ''}`;
      const guia = !g ? 'Presiona «Procesar viaje» para comparar el GPS con la ruta.' : viejo ? 'El viaje se cerró después de procesarlo: procésalo de nuevo.' : v.estado !== 'CERRADO' ? 'El viaje sigue en ruta: se valida después del cierre diario.' : '';
      el.innerHTML = `<div class="dr-gl-t"><h3>${esc(persona(v))} <small>Viaje No. ${v.numero} · ${esc(ruta(v)?.nombre || 'Sin ruta')} · ${esc(placa(v))}</small></h3>${g ? marca(VIAJE, g.resultado) : ''}</div>
        <div class="dr-mapa dr-gl-mapa"></div>
        <div class="dr-gl-ley"><span><i style="--c:${GRIS}" class="raya"></i> Ruta planificada</span><span><i style="--c:#2f6fd6"></i> Recorrido real</span><span><i style="--c:${VERDE}" class="aro"></i> Radio de ${g?.radio_m || f.radio} m</span><span><i style="--c:${ROJO}" class="pto"></i> Donde marcó la entrega fuera del lugar</span></div>
        <div class="pc-lineas cx-tabla iv-tabla dr-gl-tabla"><table><thead><tr><th class="num">#</th><th>Cliente</th><th>Entrega marcada</th><th>Llegó</th><th class="num">Estuvo</th><th class="num">Distancia</th><th class="num">Orden real</th><th>Resultado</th></tr></thead><tbody>
          ${fs.map(({ p, n, pu, d }) => { const lejos = d?.resultado === 'EN EL LUGAR' && d.marco_m != null && num(d.marco_m) > num(g.radio_m); return `<tr><td class="num">${n}</td><td>${esc(pu?.nombre || 'Sin punto')}</td><td>${esc(p.estado)}${p.llegada_en ? ` · ${esc(hora(p.llegada_en))}` : ''}${lejos ? ` <span class="dr-ambar" title="Estuvo donde el cliente, pero marcó la entrega desde otro lugar">a ${metros(d.marco_m)}</span>` : ''}</td><td>${d ? esc(d.resultado === 'EN EL LUGAR' ? hora(d.llego_en) : '—') : ''}</td><td class="num">${d?.minutos != null ? `${d.minutos} min` : d ? '—' : ''}</td><td class="num">${d ? metros(d.distancia_m) : ''}</td><td class="num${d?.orden_real && ordenes(fs).get(p.id) !== d.orden_real ? ' pc-rojo' : ''}">${d ? d.orden_real ?? '—' : ''}</td><td>${d ? marca(PARADA, d.resultado) : '<span class="tk-tenue">Sin procesar</span>'}</td></tr>`; }).join('') || '<tr><td colspan="8" class="tk-vacio">El viaje no tiene paradas.</td></tr>'}</tbody></table></div>
        <div class="dr-gl-pie">${val ? `<p><i class="ti ti-circle-check" aria-hidden="true"></i> Validado por ${esc(g.validado_por || '')} · ${esc(horaGt(g.validado_en))}${g.observacion ? ` · ${esc(g.observacion)}` : ''}</p>`
          : g && !viejo && v.estado === 'CERRADO' && ctx.admin ? `<label class="campo"><span>Observación${g.resultado === 'CUMPLE' ? '' : ' *'}</span><input name="observacion" maxlength="300" value="${esc(g.observacion || '')}" placeholder="${g.resultado === 'CUMPLE' ? '' : 'Explica por qué no cumplió la ruta'}" autocomplete="off"></label>` : `<p class="${viejo ? 'dr-ambar' : 'tk-tenue'}">${guia}</p>`}<span class="dr-esp"></span>${acciones}</div>`;
      dibujar(v, g, fs);
    }
    // Lugar que le toca a cada parada comprobada según la ruta planificada (para resaltar las que cambiaron de orden).
    const ordenes = (fs) => new Map(fs.filter((x) => x.d?.orden_real).map((x, i) => [x.p.id, i + 1]));
    async function dibujar(v, g, fs) {
      const el = ctx.pDet.querySelector('.dr-gl-mapa'), mio = ++turno; if (!el) return;
      try {
        const pos = await leerTodo(() => sb.from('dr_posiciones').select('latitud, longitud, velocidad_kmh, registrado_en').eq('viaje_id', v.id).order('registrado_en'));
        const L = await D.leaflet(); if (mio !== turno || !el.isConnected) return;
        const m = await D.mapa(el, { zoom: 12 }); if (mio !== turno) return;
        const ll = (x) => [num(x.latitud), num(x.longitud)], bod = B.bodegas.find((x) => x.id === v.bodega_id), todo = [];
        const plan = [...(conGps(bod) ? [ll(bod)] : []), ...fs.filter((x) => conGps(x.pu)).map((x) => ll(x.pu))];
        if (plan.length > 1) todo.push(L.polyline(plan, { color: GRIS, weight: 2, dashArray: '6 6' }).addTo(m));
        if (pos.length > 1) todo.push(L.polyline(pos.map(ll), { color: '#2f6fd6', weight: 4, opacity: 0.8 }).addTo(m));
        pos.forEach((x) => L.circleMarker(ll(x), { radius: 3, color: '#fff', weight: 1, fillColor: '#2f6fd6', fillOpacity: 1 }).bindTooltip(`${esc(hora(x.registrado_en))}${x.velocidad_kmh != null ? ` · ${Math.round(num(x.velocidad_kmh))} km/h` : ''}`).addTo(m));
        if (conGps(bod)) todo.push(D.marcador(L, ll(bod), 'B', { bodega: true, color: '#1f2937', titulo: bod.nombre }).bindPopup(`<b>${esc(bod.nombre)}</b><br>Despacho ${esc(hora(v.salida_en))}`).addTo(m));
        fs.forEach(({ p, n, pu, d }) => {
          if (!conGps(pu)) return;
          const c = PARADA[d?.resultado]?.[2] || GRIS;
          L.circle(ll(pu), { radius: num(g?.radio_m || f.radio), color: c, weight: 1.5, fillColor: c, fillOpacity: 0.12 }).addTo(m);
          if (d?.resultado === 'FUERA DEL LUGAR' && conGps(p)) {
            L.polyline([ll(pu), ll(p)], { color: ROJO, weight: 2, dashArray: '3 5' }).addTo(m);
            todo.push(L.circleMarker(ll(p), { radius: 7, color: '#fff', weight: 2, fillColor: ROJO, fillOpacity: 1 }).bindTooltip(`Marcó la entrega ${n} aquí · ${esc(hora(p.llegada_en))} · a ${metros(d.distancia_m)}`).addTo(m));
          }
          todo.push(D.marcador(L, ll(pu), n, { color: c, titulo: pu.nombre }).bindPopup(`<b>${n}. ${esc(pu.nombre)}</b><br>${esc(PARADA[d?.resultado]?.[0] || 'Sin procesar')}${d?.distancia_m != null ? ` · ${metros(d.distancia_m)}` : ''}`).addTo(m));
        });
        if (todo.length) m.fitBounds(L.featureGroup(todo).getBounds().pad(0.08));
      } catch (e) { if (el.isConnected) el.innerHTML = `<p class="tk-tenue">${esc(err(e))}</p>`; }
    }
    async function refrescar() { try { await (vista === 'marcajes' ? leerMarcajes() : leerDia()); } catch (e) { return error(e); } if (vista === 'marcajes') pintarMarcajes(); else pintar(); }

    // ---------- Marcajes del celular (script 619) ----------
    const COL_CEL = 'id, rutero_id, telefono, enlace_en, enlace_por, ultimo_en', codigo = (id) => String(B.ruteros.find((x) => x.id === id)?.codigo || '');
    // La marca de la demo es del script 623: sin él, los celulares se leen igual.
    const leerCels = async () => { const q = (c) => leer(sb.from('dr_celulares').select(c).eq('localidad_id', ctx.sel.loc).order('id')); try { return await q(`${COL_CEL}, demo`); } catch (e) { if (/demo/.test(e?.message || '')) return q(COL_CEL); throw e; } };
    // A nombre de quién marca el usuario conectado: su persona ligada; si no tiene, la de la demo; si no hay demo, él mismo.
    function porDefecto() {
      const yo = window.FIN.perfil() || {}, r = B.ruteros.find((x) => x.perfil_id && x.perfil_id === yo.id && x.activo !== false), d = r ? null : cels.find((x) => x.demo && B.ruteros.some((y) => y.id === x.rutero_id && y.activo !== false)), id = r?.id || d?.rutero_id || null;
      return { id, nombre: id ? quien(id) : String(yo.usuario || yo.nombre || 'tu usuario').toUpperCase(), tel: cels.find((x) => x.rutero_id === id)?.telefono || '' };
    }
    const MARCA = { ...PARADA, 'SIN RUTA': ['Sin ruta', 'pendiente', AMBAR], 'GPS IMPRECISO': ['GPS impreciso', 'pendiente', AMBAR] };
    const quien = (id) => B.ruteros.find((x) => x.id === id)?.nombre || 'Persona';
    const tel = (t) => (/^502\d{8}$/.test(t || '') ? `+502 ${t.slice(3, 7)} ${t.slice(7)}` : `+${t || ''}`);
    const delCel = () => marcajes.filter((m) => !celSel || m.rutero_id === celSel);
    const L3 = window.IDIOMA?.elegir || ((x) => x), TIPO = { ENTRADA: [L3('Entrada', 'Entry', 'Kommen'), 'aprobada notranslate'], SALIDA: [L3('Salida', 'Exit', 'Gehen'), 'dr-gl-sal notranslate'] }, tipoDe = (m) => (TIPO[m.tipo] ? `${TIPO[m.tipo][0]} · ` : '');
    const BOTONES = '<button type="button" class="boton primario-sm" data-accion="marcar" data-tipo="ENTRADA"><i class="ti ti-login-2" aria-hidden="true"></i> Marcar entrada</button><button type="button" class="boton secundario-sm" data-accion="marcar" data-tipo="SALIDA"><i class="ti ti-logout-2" aria-hidden="true"></i> Marcar salida</button>';
    function filtrosMarcajes() {
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label>`, `<button type="button" class="boton secundario-sm" data-accion="viajes"><i class="ti ti-arrow-left" aria-hidden="true"></i> Volver a los viajes</button>${enCelular ? BOTONES : '<button type="button" class="boton secundario-sm" data-accion="actualizar"><i class="ti ti-refresh" aria-hidden="true"></i> Actualizar</button>'}`);
    }
    async function leerMarcajes() {
      const ini = new Date(`${f.fecha}T00:00:00-06:00`), fin = new Date(ini.getTime() + 86400000);
      [cels, marcajes] = await Promise.all([leerCels(), leerTodo(() => sb.from('dr_marcajes').select('*').eq('localidad_id', ctx.sel.loc).gte('marcado_en', ini.toISOString()).lt('marcado_en', fin.toISOString()).order('marcado_en', { ascending: false }))]);
      const ids = [...new Set(marcajes.map((m) => m.punto_id).filter(Boolean))]; ptsM = new Map();
      if (ids.length) (await leer(sb.from('dr_puntos').select('id, nombre, latitud, longitud').in('id', ids.slice(0, 200)))).forEach((p) => ptsM.set(p.id, p));
      if (celSel && !cels.some((c) => c.rutero_id === celSel)) celSel = null;
    }
    const autor = (m) => (m.rutero_id ? quien(m.rutero_id) : m.usuario || 'Usuario');
    const telDe = (m) => { const t = cels.find((x) => x.rutero_id === m.rutero_id)?.telefono; return t ? tel(t) : '—'; };
    // En el celular, «Marcar entrada» y «Marcar salida» guardan dónde está quien tiene la sesión, con la hora actual, y lo muestra en el mapa.
    async function marcarYo(boton) {
      if (ocupado) return; ocupado = true;
      const texto = boton.innerHTML, tipo = boton.dataset.tipo; let msj; propio = null; miPos = null; nota = ''; boton.disabled = true; boton.textContent = 'Buscando tu ubicación…';
      try {
        const u = await window.UBICAR(); miPos = { lat: u.latitude, lng: u.longitude, hora: hora(new Date().toISOString()) }; boton.textContent = 'Guardando…';
        const { data, error: e } = await sb.rpc('dr_marcaje_usuario', { p_localidad: ctx.sel.loc, p_latitud: u.latitude, p_longitud: u.longitude, p_precision: Math.round(u.accuracy * 10) / 10, p_tipo: tipo });
        if (e) msj = nota = /dr_marcaje_usuario/.test(e.message || '') ? 'Falta instalar el script 624 en Supabase para marcar entrada o salida.' : err(e);
        else { miPos = null; propio = data.id; celSel = null; enlace = null; f.fecha = D.hoy(); const i = cont.querySelector('[name=fecha]'); if (i) i.value = f.fecha; msj = `${TIPO[tipo][0]} marcada a las ${hora(data.en)}${data.siguiente?.llegada ? ` · Siguiente: ${data.siguiente.cliente}, llegada estimada ${hora(data.siguiente.llegada)}` : ''}`; }
      } catch (e) { msj = nota = err(e); }
      boton.disabled = false; boton.innerHTML = texto; ocupado = false;
      await refrescar(); aviso(msj);
      if (propio || miPos) ctx.pDet.querySelector('.dr-gl-mapa')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    // Mientras se ven los marcajes se consultan los nuevos cada 15 segundos, sin interrumpir a quien está escribiendo.
    function vigilar() {
      clearInterval(reloj); if (vista !== 'marcajes') return;
      reloj = setInterval(async () => {
        if (!cont.isConnected || vista !== 'marcajes') return clearInterval(reloj);
        if (ocupado || document.hidden || ctx.pDet.querySelector('.dr-gl-reg')?.contains(document.activeElement)) return;
        const antes = marcajes[0]?.id; try { await leerMarcajes(); } catch (_) { return; }
        if (vista === 'marcajes' && marcajes[0]?.id !== antes) { pintarMarcajes(); if (marcajes[0]) aviso(`Nuevo marcaje: ${autor(marcajes[0])}`); }
      }, 15000);
    }
    function pintarMarcajes() {
      const ms = delCel(), c = cels.find((x) => x.rutero_id === celSel), reg = ctx.pDet.querySelector('.dr-gl-reg'), antes = reg ? [reg.querySelector('select')?.value, reg.querySelector('input')?.value] : null, yo = porDefecto();
      const libres = B.ruteros.filter((r) => r.activo !== false);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-gl-p"><div class="dr-gl-g"><aside class="dr-vivo-l">
          <div class="dr-vivo-v${celSel ? '' : ' elegido'}" role="button" tabindex="0" aria-pressed="${!celSel}" data-cel="0"><b>Todos los celulares</b><small>${marcajes.length} marcajes en la fecha</small></div>
          ${cels.map((x) => { const n = marcajes.filter((m) => m.rutero_id === x.rutero_id).length, on = x.rutero_id === celSel; return `<div class="dr-vivo-v${on ? ' elegido' : ''}" role="button" tabindex="0" aria-pressed="${on}" data-cel="${x.rutero_id}"><b>${esc(quien(x.rutero_id))}</b><small>${esc(tel(x.telefono))} · ${n} marcajes</small><span class="dr-gl-m">${x.enlace_en ? '<span class="pc-marca aprobada">Enlace activo</span>' : '<span class="pc-marca pendiente">Sin enlace</span>'}${x.demo ? '<span class="pc-marca">Persona de la demo</span>' : ''}</span></div>`; }).join('')}
          ${ctx.admin ? `<div class="dr-gl-reg"><b>Registrar celular</b><label class="campo"><span>Persona</span><select name="cel_persona"><option value="">Elige…</option>${libres.map((r) => `<option value="${r.id}">${esc(r.nombre)}</option>`).join('')}</select></label><label class="campo"><span>Número de celular</span><input name="cel_tel" type="tel" maxlength="20" placeholder="+502 5555 0000" autocomplete="off"></label><button type="button" class="boton primario-sm" data-accion="cel-guardar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar celular</button></div>` : ''}</aside>
        <section class="dr-gl-d"><div class="dr-gl-t"><h3>${c ? `${esc(quien(c.rutero_id))} <small>${esc(tel(c.telefono))}</small>` : 'Marcajes del celular'}</h3><span class="dr-esp"></span>${c && ctx.admin ? `<button type="button" class="boton primario-sm" data-accion="cel-enlace" title="${c.enlace_en ? 'El enlace anterior deja de funcionar' : 'Crea el enlace personal para marcar'}"><i class="ti ti-link" aria-hidden="true"></i> ${c.enlace_en ? 'Cambiar enlace' : 'Crear enlace'}</button>${c.enlace_en ? '<button type="button" class="boton secundario-sm" data-accion="cel-anular"><i class="ti ti-link-off" aria-hidden="true"></i> Anular enlace</button>' : ''}${/^DEMO-/.test(codigo(c.rutero_id)) && 'demo' in c ? `<button type="button" class="boton secundario-sm" data-accion="cel-demo" title="${c.demo ? 'Cada usuario marcará con su propio nombre' : 'Los usuarios sin persona ligada marcarán con este nombre'}"><i class="ti ti-user-check" aria-hidden="true"></i> ${c.demo ? 'Quitar de la demo' : 'Usar en la demo'}</button>` : ''}` : ''}</div>
          ${c && enlace?.id === c.id ? `<div class="dr-gl-enl"><p>Envía este enlace a la persona. Solo se muestra ahora; si lo pierdes, crea otro.</p><input readonly aria-label="Enlace personal" value="${esc(enlace.url)}"><button type="button" class="boton secundario-sm" data-accion="cel-copiar"><i class="ti ti-copy" aria-hidden="true"></i> Copiar</button><a class="boton primario-sm" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(c.telefono)}?text=${encodeURIComponent(`Hola. Este es tu enlace personal para marcar tu ubicación: ${enlace.url}`)}"><i class="ti ti-brand-whatsapp" aria-hidden="true"></i> Enviar por WhatsApp</a></div>` : ''}
          ${enCelular || nota || !ms.length ? `<div class="dr-gl-nota${nota ? ' mal' : ''}" role="status"><span>${esc(nota || (enCelular ? `Marcarás como ${yo.nombre}${yo.tel ? ` · ${tel(yo.tel)}` : ' · sin celular asignado'}` : c ? 'Esta persona no tiene marcajes en la fecha: marca al tocar el botón dentro de su enlace.' : 'No hay marcajes en esta fecha.'))}</span>${enCelular ? BOTONES : ''}</div>` : ''}
          <div class="dr-mapa dr-gl-mapa"></div>
          <div class="pc-lineas cx-tabla iv-tabla dr-gl-tabla"><table><thead><tr><th>Hora</th><th>Tipo</th><th>Persona</th><th>Celular</th><th>Cliente más cercano</th><th class="num">Distancia</th><th class="num">Precisión</th><th>Resultado</th>${ctx.admin ? '<th></th>' : ''}</tr></thead><tbody>${ms.map((m) => `<tr><td>${esc(hora(m.marcado_en))}</td><td>${TIPO[m.tipo] ? marca(TIPO, m.tipo) : '—'}</td><td>${esc(autor(m))}${m.rutero_id && m.usuario ? ` <small class="tk-tenue" title="Usuario que marcó">(${esc(m.usuario)})</small>` : ''}</td><td>${esc(telDe(m))}</td><td>${esc(ptsM.get(m.punto_id)?.nombre || '—')}</td><td class="num">${metros(m.distancia_m)}</td><td class="num">${m.precision_m != null ? `±${Math.round(num(m.precision_m))} m` : '—'}</td><td>${marca(MARCA, m.resultado)}</td>${ctx.admin ? `<td>${m.resultado === 'FUERA DEL LUGAR' && /\(DEMO\)/.test(autor(m)) ? `<button type="button" class="boton secundario-sm" data-accion="cel-prueba" data-id="${m.id}" title="Pone un cliente de prueba donde se hizo este marcaje"><i class="ti ti-map-pin-plus" aria-hidden="true"></i> Punto de prueba aquí</button>` : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${ctx.admin ? 9 : 8}" class="tk-vacio">No hay marcajes en esta fecha.</td></tr>`}</tbody></table></div></section></div></div>`;
      if (ctx.admin) { const p = antes?.[0] ? antes : [yo.id || '', yo.tel ? tel(yo.tel) : '']; ctx.pDet.querySelector('[name=cel_persona]').value = p[0]; ctx.pDet.querySelector('[name=cel_tel]').value = p[1] || ''; }
      window.CUENTAS_XLSX.ajustarAlto(cont); mapaMarcajes(ms);
    }
    async function mapaMarcajes(ms) {
      const el = ctx.pDet.querySelector('.dr-gl-mapa'), mio = ++turno; if (!el) return;
      try {
        // Sin marcajes en la fecha: el mapa se ve igual, con el último lugar conocido.
        let ultimo = null;
        if (!ms.length) { let q = sb.from('dr_marcajes').select('*').eq('localidad_id', ctx.sel.loc); if (celSel) q = q.eq('rutero_id', celSel); try { ultimo = (await leer(q.order('marcado_en', { ascending: false }).limit(1)))[0] || null; } catch (_) { /* solo es una referencia */ } }
        const L = await D.leaflet(); if (mio !== turno || !el.isConnected) return;
        const bod = B.bodegas.find((x) => conGps(x)), m = await D.mapa(el, { zoom: 14, ...(bod ? { centro: [num(bod.latitud), num(bod.longitud)] } : {}) }); if (mio !== turno) return;
        let yo = null; const todo = [], ll = (x) => [num(x.latitud), num(x.longitud)];
        new Set(ms.map((x) => x.punto_id)).forEach((id) => { const p = ptsM.get(id); if (conGps(p)) { const r = ms.find((x) => x.punto_id === id).radio_m; todo.push(L.circle(ll(p), { radius: num(r), color: GRIS, weight: 1.5, fillOpacity: 0.1 }).bindTooltip(esc(p.nombre)).addTo(m)); } });
        ms.forEach((x) => { const c = MARCA[x.resultado]?.[2] || GRIS, p = ptsM.get(x.punto_id);
          if (x.resultado === 'FUERA DEL LUGAR' && conGps(p)) L.polyline([ll(p), ll(x)], { color: ROJO, weight: 2, dashArray: '3 5' }).addTo(m);
          const pto = L.circleMarker(ll(x), { radius: x.id === propio ? 11 : 8, color: '#fff', weight: 2, fillColor: c, fillOpacity: 1 }).bindTooltip(`${esc(hora(x.marcado_en))} · ${tipoDe(x)}${esc(autor(x))} · ${esc(MARCA[x.resultado]?.[0] || '')}`).addTo(m); todo.push(pto);
          if (x.id === propio) yo = [pto, x]; });
        if (!yo && miPos) { const p = [miPos.lat, miPos.lng]; m.setView(p, 17); L.circleMarker(p, { radius: 11, color: '#fff', weight: 3, fillColor: '#2f6fd6', fillOpacity: 1 }).bindPopup(`<b>Estás aquí</b> · ${esc(miPos.hora)} · sin guardar`).addTo(m).openPopup(); return; }
        if (!ms.length) {
          if (ultimo) { m.setView(ll(ultimo), 16); L.circleMarker(ll(ultimo), { radius: 9, color: '#fff', weight: 3, fillColor: GRIS, fillOpacity: 1 }).bindPopup(`<b>Último marcaje</b> · ${esc(horaGt(ultimo.marcado_en))} · ${tipoDe(ultimo)}${esc(autor(ultimo))}`).addTo(m).openPopup(); }
          return;
        }
        if (yo) { m.setView(ll(yo[1]), 17); yo[0].bindPopup(`<b>${esc(hora(yo[1].marcado_en))}</b> · ${tipoDe(yo[1])}${esc(autor(yo[1]))}`).openPopup(); return; }
        m.fitBounds(L.featureGroup(todo).getBounds().pad(0.15), { maxZoom: 17 });
      } catch (e) { if (el.isConnected) el.innerHTML = `<p class="tk-tenue">${esc(err(e))}</p>`; }
    }
    function cambiarVista(v) { vista = v; propio = null; miPos = null; nota = ''; enlace = null; celSel = null; f.fecha = v === 'marcajes' ? D.hoy() : ''; cargar(); vigilar(); }
    function accionMarcaje(a, el) {
      const c = cels.find((x) => x.rutero_id === celSel);
      if (a === 'cel-guardar') {
        const p = Number(cont.querySelector('[name=cel_persona]').value), t = cont.querySelector('[name=cel_tel]').value.trim();
        if (!p || !t) return aviso('Elige la persona y escribe el número de celular.');
        return rpc('dr_celular_guardar', { p_rutero: p, p_telefono: t }, () => 'Celular guardado: ahora crea su enlace', () => { celSel = p; enlace = null; cont.querySelector('[name=cel_persona]').value = ''; cont.querySelector('[name=cel_tel]').value = ''; });
      }
      if (a === 'cel-enlace') return rpc('dr_celular_enlace', { p_celular: c.id, p_anular: false }, () => 'Enlace creado', (d) => { enlace = { id: c.id, url: `${location.origin}${location.pathname.replace(/[^/]*$/, '')}marcaje.html?v=2#${d}` }; });
      if (a === 'cel-anular') return rpc('dr_celular_enlace', { p_celular: c.id, p_anular: true }, () => 'Enlace anulado', () => { enlace = null; });
      if (a === 'cel-demo') return rpc('dr_celular_demo', { p_celular: c.id, p_activo: !c.demo }, (d) => (d ? 'Persona de la demo cambiada' : 'Modo demo quitado: cada usuario marca con su nombre'), () => ctx.pDet.querySelector('.dr-gl-reg')?.remove());
      if (a === 'cel-prueba') return rpc('dr_marcaje_punto_prueba', { p_marcaje: Number(el.dataset.id) }, () => 'Punto de prueba creado: marca de nuevo desde el celular');
      if (a === 'cel-copiar') navigator.clipboard.writeText(enlace.url).then(() => aviso('Enlace copiado'), () => { cont.querySelector('.dr-gl-enl input').select(); aviso('Copia el enlace seleccionado'); });
    }
    async function rpc(fn, args, listo, antes) {
      if (ocupado) return; ocupado = true;
      try { const { data, error: e } = await sb.rpc(fn, args); if (e) return aviso(err(e)); antes?.(data); await refrescar(); aviso(listo(data)); } catch (e) { aviso(err(e)); } finally { ocupado = false; }
    }
    function procesar(viaje) {
      const r = Math.round(num(cont.querySelector('[name=radio]')?.value));
      if (r < 20 || r > 2000) return aviso('El radio debe estar entre 20 y 2,000 metros.');
      f.radio = r;
      return rpc('dr_geo_procesar', { p_localidad: ctx.sel.loc, p_fecha: f.fecha, p_radio: r, p_viaje: viaje }, (d) => (d?.procesados ? `Viajes procesados: ${d.procesados}` : 'No hay viajes por procesar: los de esta fecha ya están validados.'));
    }
    function validar() {
      const g = geoDe(actual), o = cont.querySelector('[name=observacion]');
      if (!o) return aviso(actual.estado !== 'CERRADO' ? 'El viaje sigue en ruta: se valida después del cierre diario.' : 'El viaje se cerró después de procesarlo: procésalo de nuevo.');
      if (g.resultado !== 'CUMPLE' && !o.value.trim()) { o.focus(); return aviso('Escribe la observación: el viaje no cumplió la ruta.'); }
      return rpc('dr_geo_validar', { p_viaje: actual.id, p_observacion: o.value.trim() || null, p_quitar: false }, () => 'Viaje validado');
    }
    function exportar(formato) {
      const hechos = viajes.filter((v) => geoDe(v)); if (!hechos.length) return aviso('Procesa los viajes antes de imprimir.');
      const filas = [];
      hechos.forEach((v) => { const g = geoDe(v);
        filas.push({ valores: [`${persona(v)} · Viaje No. ${v.numero} · ${ruta(v)?.nombre || 'Sin ruta'} · ${VIAJE[g.resultado]?.[0] || g.resultado} · ${g.en_lugar} de ${g.paradas} en el lugar · Radio ${g.radio_m} m · ${g.estado === 'VALIDADO' ? `Validado por ${g.validado_por}` : 'Por validar'}${g.observacion ? ` · ${g.observacion}` : ''}`], tipo: 'grupo' });
        filasDe(v).forEach(({ p, n, pu, d }) => filas.push({ valores: [n, pu?.nombre || '', p.estado, p.llegada_en ? hora(p.llegada_en) : '', d?.resultado === 'EN EL LUGAR' ? hora(d.llego_en) : '', d?.minutos ?? '', d?.distancia_m != null ? Math.round(num(d.distancia_m)) : '', d?.orden_real ?? '', PARADA[d?.resultado]?.[0] || 'Sin procesar'] })); });
      salida(formato, { titulo: 'Geolocalización de rutas', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Geolocalización', archivo: 'geolocalizacion', filas, parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fmt.fechaDia(f.fecha)}`],
        columnas: [col('#', 'entero', 5), col('Cliente', 'texto', 32), col('Entrega', 'texto', 13), col('Marcó', 'texto', 8), col('Llegó', 'texto', 8), col('Minutos', 'entero', 9), col('Distancia m', 'entero', 11), col('Orden real', 'entero', 10), col('Resultado', 'texto', 20)] });
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { f.fecha = vista === 'marcajes' ? D.hoy() : ''; actual = null; celSel = null; enlace = null; return cargar(); }
      if (e.target.name === 'cel_persona') { const t = cels.find((x) => x.rutero_id === Number(e.target.value))?.telefono; cont.querySelector('[name=cel_tel]').value = t ? tel(t) : ''; return; }
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); actual = null; return refrescar(); }
    });
    const elegir = (el) => { actual = viajes.find((v) => v.id === Number(el.dataset.viaje)) || actual; cont.querySelectorAll('.dr-vivo-v[data-viaje]').forEach((x) => { const on = x === el; x.classList.toggle('elegido', on); x.setAttribute('aria-pressed', on); }); detalle(); };
    const elegirCel = (el) => { celSel = Number(el.dataset.cel) || null; propio = null; miPos = null; nota = ''; pintarMarcajes(); };
    cont.addEventListener('click', (e) => {
      const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v) return elegir(v);
      const cel = e.target.closest('.dr-vivo-v[data-cel]'); if (cel) return elegirCel(cel);
      const b = e.target.closest('[data-accion]'), a = b?.dataset.accion;
      if (a === 'marcajes' || a === 'viajes') return cambiarVista(a);
      if (a === 'marcar') return marcarYo(b);
      if (a === 'actualizar') { propio = null; return refrescar(); }
      if (a?.startsWith('cel-')) return accionMarcaje(a, b);
      if (a === 'todos') return procesar(null); if (a === 'uno') return procesar(actual.id); if (a === 'validar') return validar();
      if (a === 'quitar') return rpc('dr_geo_validar', { p_viaje: actual.id, p_observacion: null, p_quitar: true }, () => 'Validación quitada');
      if (a === 'PDF' || a === 'EXCEL') exportar(a);
    });
    cont.addEventListener('keydown', (e) => { const v = e.target.closest('.dr-vivo-v[data-viaje], .dr-vivo-v[data-cel]'); if (v && ['Enter', ' '].includes(e.key)) { e.preventDefault(); if (v.dataset.cel) elegirCel(v); else elegir(v); } });
    iniciar();
  };
})();
