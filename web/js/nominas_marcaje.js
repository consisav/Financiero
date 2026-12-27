// Nóminas › Registros › Asistencia › Marcaje Ingresos y Salidas, y Reportes › Asistencia › Reporte de marcaje (script 673).
// El empleado marca con su propio celular desde su enlace personal (marcaje_empleado.html); aquí se ve el día, se corrige con motivo,
// se define el celular y si trabaja dentro o fuera, y la ubicación de la empresa y sus sucursales con el radio en que se acepta marcar.
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM;
  const { num, r2, sum, col, kpi, G, botonesExp, exportar, empresaDe, nombre, baseNomina, deptoTxt, leerTodo } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const TIPOS = [['ENTRADA EMPRESA', 'Entrada empresa', 'entrada', 'id_entrada', 'prog_entrada'], ['SALIDA ALMUERZO', 'Salida almuerzo', 'sal_almuerzo', 'id_sal_almuerzo', 'prog_sal_almuerzo'], ['ENTRADA ALMUERZO', 'Entrada almuerzo', 'ent_almuerzo', 'id_ent_almuerzo', 'prog_ent_almuerzo'], ['SALIDA EMPRESA', 'Salida empresa', 'salida', 'id_salida', 'prog_salida']];
  const ZONA = { timeZone: 'America/Guatemala', hour12: false };
  const hora = (v) => (v ? new Date(v).toLocaleTimeString('es-GT', { ...ZONA, hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
  const hm = (v) => (v ? new Date(v).toLocaleTimeString('es-GT', { ...ZONA, hour: '2-digit', minute: '2-digit' }) : '');
  const cuando = (v) => (v ? `${new Date(v).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric' })} ${hora(v)}` : '');
  const horas = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : '');
  const CLS = { CUMPLE: 'aprobada', 'EN CURSO': 'editando', TARDE: 'pendiente', 'SALIÓ ANTES': 'pendiente', INCOMPLETO: 'pendiente', AUSENTE: 'anulada', 'SIN MARCAR': '' };
  const marca = (s) => `<span class="pc-marca ${CLS[s] ?? 'consulta'}">${esc(s)}</span>`;
  const ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const boton = (a, t, i, cls = 'secundario-sm', mas = '') => `<button type="button" class="boton ${cls}" data-accion="${a}" ${mas}>${ico(i)} ${t}</button>`;
  const falta = (e) => (/nom_marcaje|nom_lugar_guardar|celular_marcaje|lugar_trabajo|radio_marcaje/.test(e?.message || '') && /find|exist|schema/.test(e?.message || '') ? 'Falta instalar el script 673 (Marcaje Ingresos y Salidas) en Supabase.' : window.UI.traducirError(e));
  const aviso = (t) => window.FIN.aviso(t);
  const leerReporte = (ctx, desde, hasta, emp) => leerTodo(() => ctx.sb.rpc('nom_marcaje_reporte', { p_localidad: ctx.sel.loc, p_desde: desde, p_hasta: hasta, p_empleado: emp || null }).order('fecha').order('empleado_id'));
  const telWa = (t) => (String(t).length === 8 ? `502${t}` : t);

  window.PANTALLAS['nom-marcaje'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Marcaje Ingresos y Salidas', icono: 'ti-fingerprint', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje', grupo: 'Nóminas · Registros' }), { sb } = ctx;
    const f = { fecha: fmt.hoy(), q: '' }; let tab = 'dia', B = null, turnos = [], filas = [], rechazos = [], cels = [], lugares = [], enlace = null, lugar = null, punto = null, mapa = null, reloj = null, turno = 0;
    const emp = (id) => B.empleados.find((e) => e.id === id), puesto = (e) => B.puestos.find((p) => p.id === e.puesto_id)?.nombre || '';
    const activos = () => { const t = f.q.trim().toUpperCase(); return B.empleados.filter((e) => e.estado !== 'BAJA' && (!t || `${e.codigo} ${nombre(e)}`.toUpperCase().includes(t))); };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); vigilar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-fingerprint'); return; }
      const mio = ++turno; ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>'; filtros();
      try { B = await baseNomina(ctx); await leer(); } catch (e) { if (mio === turno) ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; return; }
      if (mio === turno) pintar();
    }
    async function leer() {
      const loc = ctx.sel.loc, dato = async (q) => { const { data, error } = await q; if (error) throw error; return data || []; };
      [filas, rechazos, cels, lugares, turnos] = await Promise.all([leerReporte(ctx, f.fecha, f.fecha), dato(sb.from('nom_marcajes').select('*').eq('localidad_id', loc).eq('jornada', f.fecha).eq('estado', 'RECHAZADO').order('marcado_en', { ascending: false }).limit(300)),
        leerTodo(() => sb.from('nom_marcaje_celulares').select('empleado_id, telefono, enlace_en, enlace_por, dispositivo_en, ultimo_en').eq('localidad_id', loc).order('empleado_id')), dato(sb.from('nom_marcaje_lugares').select('*').eq('localidad_id', loc).order('codigo')), dato(sb.from('nom_turnos').select('*').eq('localidad_id', loc))]);
    }
    function filtros() {
      ctx.filtros(`${['dia', 'rechazos'].includes(tab) ? `<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}" max="${fmt.hoy()}"></label>` : ''}${tab === 'lugares' ? '' : `<label class="campo"><span>Buscar</span><input type="search" name="q" value="${esc(f.q)}" placeholder="Código o empleado"></label>`}`,
        `${tab === 'dia' && ctx.admin ? boton('corregir', 'Agregar corrección', 'ti-pencil-plus') : ''}<a class="boton secundario-sm" href="#/nominas/nom-rep-marcaje">${ico('ti-report-analytics')} Reporte de marcaje</a>${tab === 'dia' ? botonesExp : ''}`);
    }
    const conUbic = () => lugares.filter((l) => l.latitud != null).length;
    function pintar() {
      const TABS = [['dia', 'Marcajes del día'], ['empleados', 'Empleados y celulares'], ['lugares', `Ubicaciones (${conUbic()} de ${lugares.length})`], ['rechazos', `Intentos rechazados (${rechazos.length})`]];
      const dentro = B.empleados.some((e) => e.estado !== 'BAJA' && e.lugar_trabajo === 'DENTRO');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><nav class="cre-tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? 'activa' : ''}" aria-selected="${k === tab}">${t}</button>`).join('')}</nav>
        ${!conUbic() && dentro && tab !== 'lugares' ? `<p class="pr-guia nr-aviso">${ico('ti-alert-triangle')} Falta definir la ubicación de la empresa: hasta entonces, quien trabaja dentro no puede marcar. ${ctx.admin ? '<button type="button" class="boton secundario-sm" data-tab="lugares">Definir ubicación</button>' : ''}</p>` : ''}<div class="nm-tab"></div></div>`;
      ({ dia: pintarDia, empleados: pintarEmpleados, lugares: pintarLugares, rechazos: pintarRechazos })[tab](ctx.pDet.querySelector('.nm-tab'));
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const tabla = (cab, cuerpo, n, vacio) => `<div class="pc-lineas cx-tabla iv-tabla pr-tabla nm-tabla"><table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${cuerpo || `<tr><td colspan="${n}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;

    // ---------- Marcajes del día ----------
    const delDia = () => activos().map((e) => ({ e, r: filas.find((x) => x.empleado_id === e.id), t: turnos.find((t) => t.id === e.turno_id), c: cels.find((c) => c.empleado_id === e.id) }));
    const situacion = (x) => x.r?.situacion || (x.c ? (x.t ? 'SIN MARCAR' : 'SIN TURNO') : 'SIN ENLACE');
    function pintarDia(el) {
      const xs = delDia(), n = (k) => xs.filter((x) => x.r?.[k]).length;
      el.innerHTML = `<div class="ec-kpis">${kpi('Empleados activos', xs.length)}${TIPOS.map(([, t, k]) => kpi(t, n(k))).join('')}${kpi('Entraron tarde', xs.filter((x) => x.r?.tarde_min > 0).length, xs.some((x) => x.r?.tarde_min > 0) ? 'ec-alerta' : '')}${kpi('Sin enlace', xs.filter((x) => !x.c?.enlace_en).length)}</div>
        ${tabla(['Código', 'Empleado', 'Trabaja', 'Turno', ...TIPOS.map(([, t]) => t), 'Lugar', 'Situación', 'Observación'], xs.map((x) => `<tr><td>${esc(String(x.e.codigo))}</td><td>${esc(nombre(x.e))}</td><td>${x.e.lugar_trabajo === 'FUERA' ? 'Fuera' : 'Dentro'}</td><td>${x.t ? esc(`${x.t.nombre} ${String(x.t.hora_inicio).slice(0, 5)}–${String(x.t.hora_fin).slice(0, 5)}`) : '—'}</td>
          ${TIPOS.map(([k, t, c, id]) => `<td class="nm-hora">${x.r?.[c] ? `<b>${hora(x.r[c])}</b>${ctx.admin ? `<button type="button" class="icono-boton" data-accion="anular" data-id="${x.r[id]}" title="Anular ${t.toLowerCase()}" aria-label="Anular ${t.toLowerCase()}">${ico('ti-x')}</button>` : ''}` : ctx.admin ? `<button type="button" class="icono-boton" data-accion="corregir" data-emp="${x.e.id}" data-tipo="${k}" title="Agregar ${t.toLowerCase()}" aria-label="Agregar ${t.toLowerCase()}">${ico('ti-plus')}</button>` : '—'}</td>`).join('')}
          <td>${esc(x.r?.lugar || '')}</td><td>${marca(situacion(x))}</td><td>${esc(x.r?.observacion || '')}</td></tr>`).join(''), 11, 'No hay empleados con ese filtro.')}`;
    }
    function corregir(id, tipo) {
      window.UI.formulario({ titulo: 'Agregar corrección de marcaje', subtitulo: 'Queda señalada como corrección, con tu usuario y el motivo.', columnas: 6, valores: { empleado: String(id || ''), tipo: tipo || 'ENTRADA EMPRESA', dia: f.fecha },
        campos: [{ nombre: 'empleado', etiqueta: 'Empleado', tipo: 'select', requerido: true, vacio: 'Elige el empleado', opciones: B.empleados.filter((e) => e.estado !== 'BAJA').map((e) => ({ valor: String(e.id), texto: `${e.codigo} · ${nombre(e)}` })), ancho: 6 }, { nombre: 'tipo', etiqueta: 'Marcaje', tipo: 'select', requerido: true, opciones: TIPOS.map(([k, t]) => ({ valor: k, texto: t })), ancho: 2 }, { nombre: 'dia', etiqueta: 'Día de trabajo', tipo: 'fecha', requerido: true, ancho: 2 }, { nombre: 'hora', etiqueta: 'Hora (24 h)', placeholder: '08:00', requerido: true, ancho: 2 }, { nombre: 'motivo', etiqueta: 'Motivo', requerido: true, max: 200, ancho: 6 }],
        alGuardar: async (d) => { if (!/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(String(d.hora || '').trim())) throw new Error('Escribe la hora como 08:00 o 17:30.'); const { error } = await sb.rpc('nom_marcaje_manual', { p_empleado: Number(d.empleado), p_jornada: d.dia, p_tipo: d.tipo, p_hora: d.hora.trim(), p_motivo: d.motivo }); if (error) throw new Error(falta(error)); aviso('Corrección guardada'); f.fecha = d.dia; await cargar(); } });
    }
    function anular(id) {
      window.UI.formulario({ titulo: 'Anular marcaje', subtitulo: 'El marcaje deja de contar y queda en la historia.', columnas: 6, campos: [{ nombre: 'motivo', etiqueta: 'Motivo', requerido: true, max: 200, ancho: 6 }],
        alGuardar: async (d) => { const { error } = await sb.rpc('nom_marcaje_anular', { p_id: id, p_motivo: d.motivo }); if (error) throw new Error(falta(error)); aviso('Marcaje anulado'); await cargar(); } });
    }

    // ---------- Empleados y celulares ----------
    function pintarEmpleados(el) {
      const xs = activos(), e0 = enlace && emp(enlace.id);
      el.innerHTML = `<p class="pr-guia">${ico('ti-info-circle')} El celular de marcaje se copia del teléfono del empleado y se puede cambiar. Cada empleado marca desde su enlace personal, que queda ligado al primer teléfono que lo usa.</p>
        ${e0 ? `<div class="dr-gl-enl"><p>Enlace de ${esc(nombre(e0))}. Solo se muestra ahora; si se pierde, crea otro.</p><input readonly aria-label="Enlace personal" value="${esc(enlace.url)}">${boton('copiar', 'Copiar', 'ti-copy')}<a class="boton primario-sm" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(telWa(e0.celular_marcaje))}?text=${encodeURIComponent(`Hola. Este es tu enlace personal para marcar tus ingresos y salidas. Ábrelo en tu celular y no lo compartas: ${enlace.url}`)}">${ico('ti-brand-whatsapp')} Enviar por WhatsApp</a></div>` : ''}
        ${tabla(['Código', 'Empleado', 'Puesto', 'Turno', 'Teléfono', 'Celular de marcaje', 'Dónde trabaja', 'Enlace', 'Teléfono ligado desde', 'Último uso', ''], xs.map((x) => { const c = cels.find((y) => y.empleado_id === x.id), t = turnos.find((y) => y.id === x.turno_id); return `<tr data-emp="${x.id}"><td>${esc(String(x.codigo))}</td><td>${esc(nombre(x))}</td><td>${esc(puesto(x))}</td><td>${esc(t?.nombre || '—')}</td><td>${esc(x.telefono || '')}</td>
          <td>${ctx.admin ? `<input data-campo="celular_marcaje" inputmode="numeric" maxlength="15" value="${esc(x.celular_marcaje || '')}" aria-label="Celular de marcaje">` : esc(x.celular_marcaje || '')}</td><td>${ctx.admin ? `<select data-campo="lugar_trabajo" aria-label="Dónde trabaja"><option value="DENTRO" ${x.lugar_trabajo !== 'FUERA' ? 'selected' : ''}>Dentro de la empresa</option><option value="FUERA" ${x.lugar_trabajo === 'FUERA' ? 'selected' : ''}>Fuera de la empresa</option></select>` : x.lugar_trabajo === 'FUERA' ? 'Fuera' : 'Dentro'}</td>
          <td>${c?.enlace_en ? '<span class="pc-marca aprobada">Activo</span>' : '<span class="pc-marca pendiente">Sin enlace</span>'}</td><td>${esc(cuando(c?.dispositivo_en))}</td><td>${esc(cuando(c?.ultimo_en))}</td><td class="nm-acc">${ctx.admin ? `${boton('enlace', c?.enlace_en ? 'Cambiar enlace' : 'Crear enlace', 'ti-link', c?.enlace_en ? 'secundario-sm' : 'primario-sm', x.celular_marcaje ? '' : 'disabled title="Escribe primero el celular de marcaje"')}${c?.enlace_en ? `<button type="button" class="icono-boton rp-peligro" data-accion="sin-enlace" title="Anular enlace" aria-label="Anular enlace">${ico('ti-link-off')}</button>` : ''}` : ''}</td></tr>`; }).join(''), 11, 'No hay empleados con ese filtro.')}`;
    }
    async function cambiarEmpleado(input) {
      const id = Number(input.closest('tr').dataset.emp), k = input.dataset.campo, e = emp(id), v = k === 'celular_marcaje' ? input.value.replace(/\D/g, '') : input.value;
      if (k === 'celular_marcaje' && v && v.length < 8) { aviso('El celular debe tener 8 dígitos'); input.value = e.celular_marcaje || ''; return; }
      const c = cels.find((x) => x.empleado_id === id); if (k === 'celular_marcaje' && c?.enlace_en && v !== e.celular_marcaje && !confirm('Al cambiar el celular, el enlace actual deja de servir. ¿Continuar?')) { input.value = e.celular_marcaje || ''; return; }
      const { error } = await sb.from('nom_empleados').update({ [k]: v || null }).eq('id', id); if (error) { aviso(falta(error)); return pintar(); }
      if (enlace?.id === id && k === 'celular_marcaje') enlace = null; aviso('Guardado'); await cargar();
    }
    async function crearEnlace(id, quitar) {
      const c = cels.find((x) => x.empleado_id === id); if (c?.enlace_en && !confirm(quitar ? '¿Anular el enlace? El empleado ya no podrá marcar con él.' : 'El enlace anterior deja de servir y se libera el teléfono ligado. ¿Crear uno nuevo?')) return;
      const { data, error } = await sb.rpc('nom_marcaje_enlace', { p_empleado: id, p_anular: !!quitar }); if (error) return aviso(falta(error));
      enlace = quitar ? null : { id, url: `${location.origin}${location.pathname.replace(/[^/]*$/, '')}marcaje_empleado.html#${data}` }; aviso(quitar ? 'Enlace anulado' : 'Enlace creado'); await cargar();
    }

    // ---------- Ubicaciones ----------
    const clave = (l) => String(l.sucursal_id || 0);
    function pintarLugares(el) {
      const l = lugares.find((x) => clave(x) === lugar) || lugares[0]; lugar = l ? clave(l) : null; punto = l?.latitud != null ? { lat: num(l.latitud), lng: num(l.longitud) } : null;
      el.innerHTML = `<div class="nm-lug"><div class="nm-lista">${lugares.map((x) => `<button type="button" class="nm-l${clave(x) === lugar ? ' elegido' : ''}" data-lugar="${clave(x)}" aria-pressed="${clave(x) === lugar}"><b>${esc(x.codigo || '')} · ${esc(x.nombre)}</b><small>${esc(x.direccion || 'Sin dirección')}</small>${x.latitud != null ? `<span class="pc-marca aprobada">Radio ${x.radio_m} m</span>` : '<span class="pc-marca pendiente">Sin ubicación</span>'}</button>`).join('')}</div>
        ${l ? `<div class="nm-det"><div class="nm-busca"><label class="campo"><span>Dirección</span><input name="dir" value="${esc(l.direccion || '')}" maxlength="250"></label>${boton('buscar-dir', 'Buscar en el mapa', 'ti-map-search')}${boton('mi-ubic', 'Usar mi ubicación actual', 'ti-current-location')}</div><div class="nm-res" hidden></div>
          <div class="nm-mapa" role="region" aria-label="Mapa de la ubicación"></div>
          <div class="nm-busca"><label class="campo"><span>Latitud</span><input name="lat" type="number" step="any" value="${l.latitud ?? ''}" ${ctx.admin ? '' : 'disabled'}></label><label class="campo"><span>Longitud</span><input name="lng" type="number" step="any" value="${l.longitud ?? ''}" ${ctx.admin ? '' : 'disabled'}></label><label class="campo"><span>Radio permitido (m)</span><input name="radio" type="number" min="20" max="5000" step="10" value="${l.radio_m}" ${ctx.admin ? '' : 'disabled'}></label>${ctx.admin ? boton('guardar-lugar', 'Guardar ubicación', 'ti-device-floppy', 'primario-sm') : ''}</div>
          <p class="pr-guia">${ico('ti-info-circle')} Toca el mapa para poner el punto exacto de la puerta o del centro de las instalaciones. Al buscar, la dirección se consulta en OpenStreetMap.</p></div>` : ''}</div>`;
      if (l) dibujar();
    }
    const caja = (n) => ctx.pDet.querySelector(`.nm-det [name="${n}"]`);
    async function dibujar(centrar = true) {
      const el = ctx.pDet.querySelector('.nm-mapa'); if (!el) return;
      try {
        const L = await window.DR.leaflet(); if (!el.isConnected) return;
        if (!el._mapa) { mapa = await window.DR.mapa(el, punto ? { centro: [punto.lat, punto.lng], zoom: 17 } : {}); if (ctx.admin) mapa.on('click', (e) => { punto = { lat: e.latlng.lat, lng: e.latlng.lng }; poner(false); }); if (window.ResizeObserver) new ResizeObserver(() => { if (el.isConnected) el._mapa?.invalidateSize(); }).observe(el); }
        mapa._capa?.remove(); if (!punto) return; const ll = [punto.lat, punto.lng];
        mapa._capa = L.layerGroup([L.circle(ll, { radius: Math.max(20, num(caja('radio')?.value)), color: '#2f6fd6', fillOpacity: .15 }), L.circleMarker(ll, { radius: 7, color: '#fff', weight: 3, fillColor: '#c92a2a', fillOpacity: 1 })]).addTo(mapa); if (centrar) mapa.setView(ll, 17);
      } catch (e) { el.innerHTML = `<p class="tk-tenue">${esc(e.message)}</p>`; }
    }
    function poner(centrar = true) { caja('lat').value = punto.lat.toFixed(6); caja('lng').value = punto.lng.toFixed(6); dibujar(centrar); }
    async function buscarDir() {
      const q = caja('dir').value.trim(), el = ctx.pDet.querySelector('.nm-res'); if (q.length < 5) return aviso('Escribe la dirección');
      el.hidden = false; el.textContent = 'Buscando…';
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=gt&accept-language=es&q=${encodeURIComponent(q)}`); if (!r.ok) throw new Error('El servicio de mapas no respondió.');
        const xs = await r.json(); el.innerHTML = xs.length ? xs.map((x) => `<button type="button" data-ll="${Number(x.lat)},${Number(x.lon)}">${ico('ti-map-pin')} ${esc(x.display_name)}</button>`).join('') : 'No se encontró esa dirección. Prueba con la calle y la zona, o toca el punto en el mapa.';
      } catch (e) { el.textContent = e.message; }
    }
    async function guardarLugar() {
      const l = lugares.find((x) => clave(x) === lugar), n = (k) => (caja(k).value === '' ? null : Number(caja(k).value));
      const { error } = await sb.rpc('nom_lugar_guardar', { p_localidad: ctx.sel.loc, p_sucursal: l.sucursal_id, p_latitud: n('lat'), p_longitud: n('lng'), p_radio: Math.round(num(caja('radio').value)) }); if (error) return aviso(falta(error));
      aviso('Ubicación guardada'); await cargar();
    }

    // ---------- Intentos rechazados ----------
    function pintarRechazos(el) {
      const ids = new Set(activos().map((e) => e.id)), xs = rechazos.filter((r) => ids.has(r.empleado_id) || !f.q.trim());
      el.innerHTML = tabla(['Hora', 'Empleado', 'Marcaje', 'Motivo del rechazo', 'Distancia', 'Precisión del GPS', 'Dónde estaba'], xs.map((r) => `<tr><td>${hora(r.marcado_en)}</td><td>${esc(nombre(emp(r.empleado_id)))}</td><td>${esc(r.tipo)}</td><td>${esc(r.motivo || '')}</td><td class="num">${r.distancia_m != null ? `${Math.round(r.distancia_m).toLocaleString('es-GT')} m` : ''}</td><td class="num">${r.precision_m != null ? `±${Math.round(r.precision_m)} m` : ''}</td><td>${r.latitud != null ? `<a class="rp-enlace" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q=${r.latitud},${r.longitud}">Ver mapa</a>` : ''}</td></tr>`).join(''), 7, 'No hay intentos rechazados en esta fecha.');
    }

    // El día en curso se actualiza solo cada 30 segundos, sin interrumpir una ventana abierta.
    function vigilar() { clearInterval(reloj); reloj = setInterval(async () => { if (!cont.isConnected) return clearInterval(reloj); if (document.hidden || tab !== 'dia' || !B || f.fecha !== fmt.hoy() || document.querySelector('.modal-velo')) return; const mio = turno, a = ctx.pDet.querySelector('.nm-tabla')?.scrollTop || 0; try { await leer(); } catch (_) { return; } if (mio === turno && tab === 'dia') { pintar(); const t = ctx.pDet.querySelector('.nm-tabla'); if (t) t.scrollTop = a; } }, 30000); }
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { enlace = null; lugar = null; return cargar(); }
      if (e.target.dataset.campo) return cambiarEmpleado(e.target);
      if (e.target.name === 'fecha' && e.target.value) { f.fecha = e.target.value; return cargar(); }
      if (['lat', 'lng', 'radio'].includes(e.target.name)) { const a = caja('lat').value, b = caja('lng').value; punto = a !== '' && b !== '' ? { lat: Number(a), lng: Number(b) } : null; dibujar(e.target.name !== 'radio'); }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'q') { f.q = e.target.value; if (B) pintar(); } });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfgDia(), ex.dataset.exp, false);
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; enlace = null; filtros(); return pintar(); }
      const lu = e.target.closest('[data-lugar]'); if (lu) { lugar = lu.dataset.lugar; return pintar(); }
      const ll = e.target.closest('[data-ll]'); if (ll) { const [lat, lng] = ll.dataset.ll.split(',').map(Number); punto = { lat, lng }; ctx.pDet.querySelector('.nm-res').hidden = true; return poner(); }
      const b = e.target.closest('[data-accion]'), a = b?.dataset.accion; if (!a || b.disabled) return; const id = Number(b.closest('tr')?.dataset.emp);
      if (a === 'corregir') return corregir(b.dataset.emp, b.dataset.tipo); if (a === 'anular') return anular(Number(b.dataset.id));
      if (a === 'enlace') return crearEnlace(id); if (a === 'sin-enlace') return crearEnlace(id, true);
      if (a === 'copiar') return navigator.clipboard.writeText(enlace.url).then(() => aviso('Enlace copiado'), () => { cont.querySelector('.dr-gl-enl input').select(); aviso('Copia el enlace seleccionado'); });
      if (a === 'buscar-dir') return buscarDir(); if (a === 'guardar-lugar') return guardarLugar();
      if (a === 'mi-ubic') { b.disabled = true; try { const u = await window.UBICAR(); punto = { lat: u.latitude, lng: u.longitude }; poner(); aviso(`Ubicación tomada (±${Math.round(u.accuracy)} m)`); } catch (x) { aviso(x.message); } b.disabled = false; }
    });
    const cfgDia = () => ({ titulo: 'Marcaje Ingresos y Salidas', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Marcajes', archivo: `marcajes_${f.fecha}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fmt.fechaDia(f.fecha)}`],
      columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Trabaja', 'texto', 9), ...TIPOS.map(([, t]) => col(t, 'texto', 12)), col('Lugar', 'texto', 24), col('Situación', 'texto', 14), col('Observación', 'texto', 40)],
      filas: delDia().map((x) => ({ valores: [String(x.e.codigo), nombre(x.e), x.e.lugar_trabajo === 'FUERA' ? 'Fuera' : 'Dentro', ...TIPOS.map(([, , k]) => hora(x.r?.[k])), x.r?.lugar || '', situacion(x), x.r?.observacion || ''] })) });
    iniciar();
  };

  // ===================== Reporte de marcaje =====================
  const LAB = (r) => !['DESCANSO', 'ASUETO', 'VACACIONES', 'SUSPENSIÓN', 'DÍA NO LABORAL', 'SIN MARCAR', 'EN CURSO'].includes(r.situacion);
  const campo = (t, h) => `<label class="campo"><span>${t}</span>${h}</label>`, op = (xs, v) => xs.map(([k, t]) => `<option value="${esc(String(k))}" ${String(v) === String(k) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  window.PANTALLAS['nom-rep-marcaje'] = (cont) => N.reporte(cont, {
    titulo: 'Reporte de marcaje', icono: 'ti-clock-check', f: { desde: `${fmt.hoy().slice(0, 7)}-01`, hasta: fmt.hoy(), empleado: '', ver: 'DETALLE', descansos: false, agrupar: 'NINGUNO', graficas: true }, recargar: ['desde', 'hasta', 'empleado'], params: ['unidad', 'agrupar', 'graficas'],
    async cargar(ctx, f, S) {
      if (f.desde > f.hasta) f.hasta = f.desde; if ((new Date(f.hasta) - new Date(f.desde)) / 864e5 > 366) throw new Error('Elige un período de un año o menos.');
      try { S.R = await leerReporte(ctx, f.desde, f.hasta, Number(f.empleado) || null); } catch (e) { throw new Error(falta(e)); }
      const { data } = await ctx.sb.from('nom_marcaje_celulares').select('empleado_id').eq('localidad_id', ctx.sel.loc); S.con = new Set((data || []).map((x) => x.empleado_id));
    },
    filtros: (f, S) => `${campo('Desde', `<input type="date" name="desde" value="${f.desde}" min="2020-01-01" max="${fmt.hoy()}" required>`)}${campo('Hasta', `<input type="date" name="hasta" value="${f.hasta}" min="2020-01-01" max="${fmt.hoy()}" required>`)}${campo('Empleado', `<select name="empleado"><option value="">Todos</option>${op(S.B.empleados.map((e) => [e.id, `${e.codigo} · ${nombre(e)}`]), f.empleado)}</select>`)}${campo('Ver', `<select name="ver">${op([['DETALLE', 'Detalle por día'], ['RESUMEN', 'Resumen por empleado']], f.ver)}</select>`)}<label class="pc-check"><input type="checkbox" name="descansos" ${f.descansos ? 'checked' : ''}> Descansos y asuetos</label>`,
    botones: () => `<a class="boton secundario-sm" href="#/nominas/nom-marcaje">${ico('ti-fingerprint')} Marcajes</a>`,
    filas: (f, S) => S.R.map((r) => ({ ...r, e: S.B.empleados.find((e) => e.id === r.empleado_id) })).filter((r) => r.e && S.enUnidad(r.e)),
    kpis(f, S) {
      const R = this.filas(f, S), L = R.filter(LAB), n = (s) => R.filter((r) => r.situacion === s).length, tar = R.filter((r) => r.tarde_min > 0), asis = L.filter((r) => r.situacion !== 'AUSENTE').length;
      return [['Días por trabajar', L.length], ['Asistencia', L.length ? `${(asis / L.length * 100).toFixed(1)} %` : '—', 'ec-fin'], ['Cumplen su horario', n('CUMPLE')], ['Entradas tarde', tar.length, tar.length ? 'ec-alerta' : ''], ['Minutos tarde', sum(tar.map((r) => r.tarde_min))], ['Salidas antes de hora', R.filter((r) => r.antes_min > 0).length], ['Incompletos', n('INCOMPLETO')], ['Ausencias', n('AUSENTE'), n('AUSENTE') ? 'ec-alerta' : '']];
    },
    aviso(f, S) { const n = S.B.empleados.filter((e) => e.estado !== 'BAJA' && S.enUnidad(e) && !S.con.has(e.id) && (!f.empleado || e.id === Number(f.empleado))).length; return n ? `${n} empleado(s) todavía no tienen enlace de marcaje: su asistencia se controla desde el día en que se crea.` : ''; },
    cfg(ctx, f, S) {
      const B = S.B, todos = this.filas(f, S), agr = (xs, o) => N.agrupado(f, B, xs, { unidad: (x) => x.e.departamento_id, ...o });
      const uno = f.empleado ? nombre(B.empleados.find((e) => e.id === Number(f.empleado))) : 'Todos', base = { parametros: S.params([`Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, `Empleado: ${uno}`]), base: 'Código de Trabajo, arts. 116 a 124 (jornadas de trabajo)', vacio: 'No hay marcajes en el período.', firmas: ['Elaboró', 'Revisó'],
        notas: todos.length ? ['El horario es el del turno del empleado al momento de marcar; la tolerancia de cada turno decide si una entrada cuenta como tarde.', 'El tiempo trabajado descuenta el almuerzo marcado. Las correcciones del administrador se señalan en la observación.'] : [] };
      const m = new Map(); todos.forEach((r) => { if (!m.has(r.empleado_id)) m.set(r.empleado_id, { e: r.e, R: [] }); m.get(r.empleado_id).R.push(r); });
      const res = [...m.values()].map((x) => { const n = (s) => x.R.filter((r) => r.situacion === s).length, s = (k) => sum(x.R.map((r) => num(r[k]))), L = x.R.filter(LAB); return { ...x, v: [L.length, L.length - n('AUSENTE'), n('CUMPLE'), x.R.filter((r) => r.tarde_min > 0).length, s('tarde_min'), s('almuerzo_tarde_min'), s('antes_min'), n('INCOMPLETO'), n('AUSENTE'), r2(s('trabajado_min') / 60), r2(sum(L.map((r) => num(r.programado_min))) / 60)] }; }).sort((a, b) => num(a.e.codigo) - num(b.e.codigo));
      const graficas = res.length ? [G().barras('Minutos de entrada tarde por empleado', res.map((x) => ({ etiqueta: nombre(x.e), valor: x.v[4], texto: `${x.v[4]} min en ${x.v[3]} día(s)` })).sort((a, b) => b.valor - a.valor).slice(0, 15)), G().barras('Ausencias por empleado', res.map((x) => ({ etiqueta: nombre(x.e), valor: x.v[8] })).sort((a, b) => b.valor - a.valor).slice(0, 15), '#e07b39')] : [];
      if (f.ver === 'RESUMEN') return { ...base, titulo: 'Resumen de marcaje por empleado', hoja: 'Resumen', archivo: 'marcaje_resumen', graficas,
        columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), ...['Días por trabajar', 'Días asistidos', 'Cumple', 'Entradas tarde', 'Min. tarde', 'Min. tarde almuerzo', 'Min. salió antes', 'Incompletos', 'Ausencias', 'Horas trabajadas', 'Horas programadas'].map((t) => col(t, 'numero', 11))],
        filas: agr(res, { fila: (x) => ({ valores: [String(x.e.codigo), nombre(x.e), ...x.v] }), totales: (xs, t) => [t, '', ...xs[0].v.map((_, i) => r2(sum(xs.map((x) => x.v[i]))))] }) };
      const xs = todos.filter((r) => f.descansos || r.entrada || r.salida || !['DESCANSO', 'ASUETO'].includes(r.situacion)).sort((a, b) => a.fecha.localeCompare(b.fecha) || num(a.e.codigo) - num(b.e.codigo));
      return { ...base, titulo: 'Reporte de marcaje', hoja: 'Marcaje', archivo: 'marcaje_detalle', graficas,
        columnas: [col('Fecha', 'texto', 11), col('Código', 'texto', 7), col('Empleado', 'texto', 28), col('Turno', 'texto', 15), ...TIPOS.flatMap(([, t]) => [col(`${t}: turno`, 'texto', 9), col('Marcó', 'texto', 10)]), col('Min. tarde', 'numero', 8), col('Min. salió antes', 'numero', 8), col('Trabajado', 'texto', 12), col('Situación', 'texto', 14), col('Observación', 'texto', 44)],
        filas: agr(xs, { fila: (r) => ({ valores: [fmt.fechaDia(r.fecha), String(r.e.codigo), nombre(r.e), r.turno || '', ...TIPOS.flatMap(([, , k, , p]) => [hm(r[p]), hora(r[k])]), r.tarde_min || '', r.antes_min || '', horas(r.trabajado_min), r.situacion, r.observacion || ''], resaltar: r.situacion === 'AUSENTE' }), totales: (ys, t) => [t, ...Array(11).fill(''), sum(ys.map((r) => r.tarde_min)), sum(ys.map((r) => r.antes_min)), horas(sum(ys.map((r) => num(r.trabajado_min)))), '', ''] }) };
    }
  });
})();
