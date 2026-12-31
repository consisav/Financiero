// Marcaje de ingresos y salidas desde el celular del empleado (script 673). Quien trabaja
// fuera (ruteros, técnicos; las actividades del día, script 771, van debajo de los botones) marca también la llegada y la salida de cada lugar que visita (script 674). La clave del enlace va después de «#»: no viaja en la
// dirección que ven los servidores. La hora que vale es la del servidor; el reloj de la página se ajusta a ella.
(function () {
  const $ = (id) => document.getElementById(id), C = window.FIN_CONFIG, clave = location.hash.slice(1), ZONA = 'America/Guatemala';
  const TIPOS = [['ENTRADA EMPRESA', 'Entrada empresa'], ['SALIDA ALMUERZO', 'Salida almuerzo'], ['ENTRADA ALMUERZO', 'Entrada almuerzo'], ['SALIDA EMPRESA', 'Salida empresa']];
  const hora = (v) => new Date(v).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: ZONA });
  const nodo = (t, texto) => { const e = document.createElement(t); e.textContent = texto; return e; };
  // Una salida pide su entrada (script 675): qué marcaje falta para poder tocar cada botón, o -1 si ya se puede.
  const FALTA = (d, i) => { const m = (k) => d.marcajes.some((x) => x.tipo === TIPOS[k][0]); return i !== 0 && i !== 2 && !m(0) ? 0 : i === 2 && !m(1) ? 1 : i === 3 && m(1) && !m(2) ? 2 : -1; };
  let datos = null, ajuste = 0, ocupado = false, lug = null, eligiendo = false;
  // Identificador de este teléfono: el enlace queda ligado al primero que marca.
  function dispositivo() {
    try { let d = localStorage.getItem('marcaje-dispositivo'); if (!d) { d = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('marcaje-dispositivo', d); } return d; } catch (_) { return ''; }
  }
  async function llamar(fn, d) {
    let r; try { r = await fetch(`${C.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: C.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: clave, p_dispositivo: dispositivo(), ...d }) }); } catch (_) { throw new Error('No hay conexión a internet. Inténtalo de nuevo.'); }
    const x = await r.json().catch(() => null);
    if (!r.ok) throw new Error(x?.code === 'P0001' ? x.message : 'No se pudo completar. Avisa a tu administrador.');
    return x;
  }
  function mostrar(clase, titulo, ...lineas) { const e = $('res'); e.className = `r ${clase}`; e.replaceChildren(nodo('b', titulo), ...lineas.filter(Boolean).map((x) => nodo('div', x))); e.hidden = false; }
  function pintar(d) {
    datos = d; const si = !!d?.ok; $('botones').hidden = $('reloj').hidden = $('nota').hidden = !si; if (!si || !d.fuera) $('lugares').hidden = true;
    if (!si) { $('sub').textContent = d?.otro_celular ? 'Este enlace ya está ligado a otro celular. Marca con tu propio teléfono o pide a tu administrador que lo libere.' : 'Este enlace no es válido o fue anulado. Pide uno nuevo a tu administrador.'; return; }
    ajuste = new Date(d.ahora) - Date.now();
    $('nombre').textContent = d.nombre; $('sub').textContent = [d.empresa, d.turno && `Turno ${d.turno.inicio} a ${d.turno.fin}`, d.turno?.almuerzo && `Almuerzo ${d.turno.almuerzo}`].filter(Boolean).join(' · ');
    const sig = TIPOS.findIndex(([k], i) => i >= d.ultimo && !d.marcajes.some((x) => x.tipo === k) && FALTA(d, i) < 0);
    $('botones').replaceChildren(...TIPOS.map(([k, t], i) => { const m = d.marcajes.find((x) => x.tipo === k), b = nodo('button', t); b.type = 'button'; b.dataset.i = i; b.disabled = !!m || i < d.ultimo || FALTA(d, i) >= 0; b.className = m ? 'hecho' : i === sig ? 'sig' : ''; if (m) b.append(nodo('small', `${hora(m.en)}${m.manual ? ' · corregido' : ''}`)); return b; }));
    leerActs();
    $('nota').textContent = `${d.fuera ? 'Trabajas fuera de la empresa: marca la llegada y la salida de cada lugar. Tu ubicación se toma solo al tocar un botón; si el teléfono no la da, igual puedes marcar.' : 'Tu ubicación se toma solo al tocar un botón, para comprobar que estás en la empresa.'} Este enlace es personal y queda ligado a este teléfono: no lo compartas.`;
    tic();
  }
  function tic() { if (!datos?.ok) return; const a = Date.now() + ajuste; $('hora').textContent = hora(a); $('fecha').textContent = new Date(a).toLocaleDateString('es-GT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONA }); }
  const leer = async () => { const d = await llamar('nom_marcaje_datos', {}); pintar(d); if (d?.ok && d.fuera) { lug = await llamar('nom_marcaje_puntos', {}); lugares(); } };

  // ---------- Mis actividades (mis_tareas.js) ----------
  // Se leen aparte: si fallan o la empresa no las usa, el marcaje sigue igual. No se redibujan mientras el empleado escribe en ellas.
  let acts = null, leyendo = false;
  async function leerActs() {
    if (leyendo || !window.MIS_TAREAS || $('actividades').contains(document.activeElement)) return; leyendo = true;
    try { acts = await llamar('nom_tareas_mias', {}); } catch (_) { /* se queda lo que había */ }
    try { const a = await llamar('nom_asig_mias', {}); if (a?.ok) { acts = acts?.ok ? acts : { ok: true, dia: a.dia, tareas: [], proximas: [], motivos: [] }; acts.asignaciones = a.asignaciones; } } catch (_) { /* se queda lo que había */ } leyendo = false;
    const hay = !!acts?.ok && (acts.tareas.length || acts.proximas.length || acts.asignaciones?.length); $('actividades').hidden = !hay; if (!hay || $('actividades').contains(document.activeElement)) return;
    window.MIS_TAREAS.pintarAsig($('asigs'), acts, { marcar: (id, accion, obs) => llamar('nom_asig_marcar', { p_id: id, p_accion: accion, p_observacion: obs }) });
    window.MIS_TAREAS.pintar($('acts'), acts, { marcar: (id, estado, motivo, obs) => llamar('nom_tarea_marcar', { p_id: id, p_estado: estado, p_motivo: motivo, p_observacion: obs }) });
  }

  // ---------- Lugares de trabajo ----------
  function boton(clase, texto, detalle, datosBoton) { const b = nodo('button', texto); b.type = 'button'; b.className = clase; Object.assign(b.dataset, datosBoton); if (detalle) b.append(nodo('small', detalle)); return b; }
  function lugares() {
    const si = !!lug?.ok; $('lugares').hidden = !si; if (!si) return;
    const abierta = lug.visitas.find((v) => !v.salida), cerrado = datos.ultimo >= 4, p = $('punto'), escrito = $('otro')?.value || '';
    if (abierta) { eligiendo = false; const a = nodo('p', 'Estás en'); a.className = 'aqui'; a.append(nodo('b', abierta.lugar), `Llegaste a las ${hora(abierta.entrada)}`); p.replaceChildren(a, boton('sig', 'Marcar salida de este lugar', '', { accion: 'SALIDA' })); }
    else if (cerrado) p.replaceChildren(nodo('div', lug.visitas.length ? 'Ya marcaste la salida de la empresa.' : 'No marcaste lugares hoy.'));
    else if (!eligiendo) p.replaceChildren(boton('sig', 'Marcar llegada a un lugar', '', { accion: 'elegir' }));
    else {
      const hecho = (x) => lug.visitas.some((v) => v.tipo === x.tipo && v.ref === x.ref), xs = [...lug.puntos].sort((a, b) => hecho(a) - hecho(b)), et = nodo('label', xs.length ? 'O escribe otro lugar' : 'Escribe el lugar donde estás'), en = document.createElement('input');
      et.htmlFor = en.id = 'otro'; en.maxLength = 120; en.placeholder = 'Cliente, obra o dirección'; en.value = escrito;
      p.replaceChildren(...(xs.length ? [nodo('p', '¿A qué lugar llegaste?')] : []), ...xs.map((x) => boton('', x.lugar, [hecho(x) && 'Ya visitado', x.documento, x.direccion].filter(Boolean).join(' · '), { accion: 'LLEGADA', tipo: x.tipo, ref: x.ref })), et, en, boton('sig', 'Marcar llegada', '', { accion: 'LLEGADA', tipo: 'OTRO' }), boton('', 'Cancelar', '', { accion: 'cancelar' }));
    }
    $('visitas').replaceChildren(...lug.visitas.map((v, i) => { const li = nodo('li', ''); li.append(nodo('b', `${i + 1}. ${v.lugar}`), `Llegada ${hora(v.entrada)} · ${v.salida ? `Salida ${hora(v.salida)}` : 'todavía aquí'}`); return li; }));
  }
  const COMP = { 'EN EL LUGAR': () => 'Tu ubicación coincide con el lugar.', 'FUERA DEL LUGAR': (d) => `Quedó marcado, pero tu ubicación está a ${d.distancia >= 1000 ? `${(d.distancia / 1000).toFixed(1)} km` : `${d.distancia} m`} del punto registrado.`, 'GPS IMPRECISO': () => 'Quedó marcado con una señal de GPS imprecisa.', 'SIN GPS': () => 'Quedó marcado sin ubicación: activa el GPS y da permiso al navegador.', 'SIN REFERENCIA': () => 'Marcaje guardado con tu ubicación.' };
  $('lugares').addEventListener('click', async (e) => {
    const b = e.target.closest('button'), a = b?.dataset.accion; if (!a || ocupado) return;
    if (a === 'elegir' || a === 'cancelar') { eligiendo = a === 'elegir'; return lugares(); }
    const tipo = b.dataset.tipo, nombre = $('otro')?.value.trim() || ''; if (tipo === 'OTRO' && nombre.length < 3) { $('otro').focus(); return mostrar('mal', 'Falta el lugar', 'Escribe el nombre del lugar donde estás.'); }
    ocupado = true; document.querySelectorAll('#lugares button, #botones button').forEach((x) => { x.disabled = true; }); b.className = 'espera sig'; b.textContent = 'Buscando tu ubicación…'; $('res').hidden = true;
    try {
      let u = null; try { u = await window.UBICAR(); } catch (_) { /* se marca sin ubicación */ }
      b.textContent = 'Guardando…';
      const d = await llamar('nom_marcaje_visita', { p_accion: a, p_tipo: tipo || null, p_ref: b.dataset.ref ? Number(b.dataset.ref) : null, p_lugar: tipo === 'OTRO' ? nombre : null, p_latitud: u?.latitude ?? null, p_longitud: u?.longitude ?? null, p_precision: u ? Math.round(u.accuracy * 10) / 10 : null });
      eligiendo = false; if ($('otro')) $('otro').value = '';
      mostrar(d.comprobacion === 'FUERA DEL LUGAR' ? 'av' : 'ok', `${a === 'LLEGADA' ? 'Llegada' : 'Salida'}: ${hora(d.en)}`, d.lugar, COMP[d.comprobacion]?.(d)); if (navigator.vibrate) navigator.vibrate(120);
    } catch (x) { mostrar('mal', 'No se marcó', x.message); }
    ocupado = false; try { await leer(); } catch (_) { pintar(datos); lugares(); }
    $('res').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('botones').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled || ocupado) return; const i = Number(b.dataset.i), [tipo, texto] = TIPOS[i];
    const abierta = datos.fuera && lug?.visitas?.find((v) => !v.salida); if (i === 3 && abierta) return mostrar('mal', 'No se marcó', `Marca primero la salida de «${abierta.lugar}».`);
    // La última salida cierra el día: se confirma si faltan marcajes antes.
    if (i === 3 && datos.ultimo === 1 && datos.turno?.almuerzo && !confirm(`Todavía no marcas «${TIPOS[datos.ultimo][1]}». Si marcas «${texto}» ya no podrás hacerlo. ¿Continuar?`)) return;
    ocupado = true; document.querySelectorAll('#lugares button, #botones button').forEach((x) => { x.disabled = true; }); b.className = 'espera'; b.textContent = 'Buscando tu ubicación…'; $('res').hidden = true;
    try {
      let u = null; try { u = await window.UBICAR(); } catch (x) { if (!datos.fuera) throw x; }
      b.textContent = 'Guardando…';
      const d = await llamar('nom_marcaje_registrar', { p_tipo: tipo, p_latitud: u?.latitude ?? null, p_longitud: u?.longitude ?? null, p_precision: u ? Math.round(u.accuracy * 10) / 10 : null });
      if (d.ok) { mostrar('ok', `${texto}: ${hora(d.en)}`, d.lugar ? `Marcaste en ${d.lugar}.` : 'Marcaje guardado.'); if (navigator.vibrate) navigator.vibrate(120); } else mostrar('mal', 'No se marcó', d.error);
    } catch (x) { mostrar('mal', 'No se marcó', x.message); }
    ocupado = false; try { await leer(); } catch (_) { pintar(datos); if (datos.fuera) lugares(); }
    $('res').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  setInterval(tic, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ocupado && !eligiendo) leer().catch(() => {}); });
  addEventListener('hashchange', () => location.reload());
  leer().catch((e) => { $('sub').textContent = e.message; });
})();
