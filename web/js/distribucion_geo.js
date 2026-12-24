// Distribución y Rutas (script 617) · Procesos › Geolocalización.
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
    const ctx = montar(cont, { titulo: 'Geolocalización', icono: 'ti-map-pin-check', clase: 'bk-movimientos bm-solo cx-rep dr-gl', grupo: 'Distribución y Rutas · Procesos' });
    const { sb } = ctx;
    const f = { fecha: '', radio: 100 };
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
        await leerDia();
      } catch (e) { return error(e); }
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label><label class="campo dr-gl-r"><span>Radio permitido (m)</span><input type="number" name="radio" value="${f.radio}" min="20" max="2000" step="10"></label>`,
        `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="todos" title="Compara el GPS de todas las personas del día que aún no están validadas"><i class="ti ti-player-play" aria-hidden="true"></i> Procesar todos</button>' : ''}<button type="button" class="boton secundario-sm" data-accion="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-accion="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
      pintar();
    }
    function error(e) {
      ctx.filtros('');
      if (/dr_geo/.test(e?.message || '')) ctx.pDet.innerHTML = '<section class="panel"><p class="vacio">Falta instalar el script 617 (Geolocalización) en Supabase.</p></section>';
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
    async function refrescar() { try { await leerDia(); } catch (e) { return error(e); } pintar(); }
    async function rpc(fn, args, listo) {
      if (ocupado) return; ocupado = true;
      try { const { data, error: e } = await sb.rpc(fn, args); if (e) return aviso(err(e)); await refrescar(); aviso(listo(data)); } catch (e) { aviso(err(e)); } finally { ocupado = false; }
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
      if (cambio === 'org' || cambio === 'loc') { f.fecha = ''; actual = null; return cargar(); }
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); actual = null; return refrescar(); }
    });
    const elegir = (el) => { actual = viajes.find((v) => v.id === Number(el.dataset.viaje)) || actual; cont.querySelectorAll('.dr-vivo-v[data-viaje]').forEach((x) => { const on = x === el; x.classList.toggle('elegido', on); x.setAttribute('aria-pressed', on); }); detalle(); };
    cont.addEventListener('click', (e) => {
      const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v) return elegir(v);
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'todos') return procesar(null); if (a === 'uno') return procesar(actual.id); if (a === 'validar') return validar();
      if (a === 'quitar') return rpc('dr_geo_validar', { p_viaje: actual.id, p_observacion: null, p_quitar: true }, () => 'Validación quitada');
      if (a === 'PDF' || a === 'EXCEL') exportar(a);
    });
    cont.addEventListener('keydown', (e) => { const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v && ['Enter', ' '].includes(e.key)) { e.preventDefault(); elegir(v); } });
    iniciar();
  };
})();
