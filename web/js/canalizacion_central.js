// Canalización Clientes: pantalla «Central telefónica» (script 720). Tablero de hasta 30 canales como un enlace E1,
// extensiones, historial de llamadas y configuración de la página «Llámanos».
(function () {
  const C = window.CAN, VOZ = window.VOZ, T = C.tel, { S, sb, $, esc, icono, boton, ok, vacio, aviso, intentar, formulario, fechaHora, de } = C, { rpc, EST } = T;
  const aqui = (loc) => loc === S.loc && C.ruta() === 'central', admin = () => S.editar && ['superadministrador', 'administrador'].includes(S.perfil?.rol_id), mia = () => T.on && T.loc === S.loc;
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'], H = { dias: 7, res: '' };
  const RES = { CONTESTADA: ['c-verde', 'Contestada'], PERDIDA: ['c-rojo', 'Sin contestar'], RECHAZADA: ['c-ambar', 'Rechazada'], ABANDONADA: ['c-ambar', 'Colgó antes'], OCUPADA: ['c-ambar', 'Ocupada'], SIN_CANAL: ['c-rojo', 'Sin líneas'] };
  const MODO = { NO: ['c-pizarra', 'Apagada', 'No grabar'], MANUAL: ['c-azul', 'Con botón', 'Con un botón, durante la llamada'], AUTO: ['c-verde', 'Automática', 'Siempre, al contestar'] };
  let tab = 'tablero', tabl = null, cen = null, cwa = null, cgr = 'NO', cmsj = false, grabs = [], pidiendo = false, n3 = 0, firma = '';
  const cab = () => `<div class="titulo"><h1>Central telefónica</h1><div class="seg">${[['tablero', 'Tablero'], ['llamadas', 'Llamadas'], ...(admin() ? [['ajustes', 'Configuración']] : [])].map(([k, t]) => `<button type="button" data-a="cen-tab" data-t="${k}" aria-pressed="${tab === k}">${t}</button>`).join('')}</div><span class="sep"></span>${S.editar ? boton('llamar-wa', 'brand-whatsapp', 'Llamar por WhatsApp', {}) + boton('invitar-llamar', 'phone-incoming', 'Invitar a llamar', {}) : ''}${mia() ? `<span class="et c-verde">${icono('phone')} Tu extensión: ${T.ext.numero}</span>` : boton('tel-conectar', 'phone-plus', T.on ? 'Usar mi teléfono en esta empresa' : 'Conectar mi teléfono', {}, 'primario')}</div>`;

  function ranura(n, l) {
    const v = { TIMBRANDO: ['c-ambar', 'Timbrando'], COLA: ['c-ambar', 'En cola'], EN_CURSO: ['c-rojo', l?.tipo === 'SIMULADA' ? 'Prueba' : 'Hablando'] }[l?.estado] || ['c-verde', 'Libre'];
    return `<div class="ranura ${v[0]} ${l ? 'usa' : ''}"><small>Canal ${n}</small><b>${v[1]}</b>${l ? `<time data-desde="${esc(l.desde)}">${VOZ.reloj(l.desde)}</time>${l.tipo === 'SIMULADA' ? '' : `<span>${esc([l.de, l.tipo === 'WHATSAPP' ? l.opcion : l.a].filter(Boolean).join(' y '))}</span>`}` : ''}</div>`;
  }
  function htmlTablero() {
    const d = tabl, n = d.total, oc = d.canales.filter((c) => c.estado === 'EN_CURSO').length, lib = Math.max(0, n - d.canales.length), h = d.hoy;
    return `<div class="kpis">${[['Canales libres', `${lib} de ${n}`], ['Hablando', oc], ['Timbrando o en cola', d.canales.length - oc], ['Contestadas hoy', h.contestadas, h.contestadas ? `Promedio ${Math.floor(h.segundos / 60)} min ${h.segundos % 60} s` : ''], ['Sin contestar hoy', h.perdidas], ['Sin líneas hoy', h.sin_canal]].map(([t, v, s]) => `<div class="kpi"><span>${t}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</div>
      ${lib ? '' : `<p class="panel lleno" role="status">${icono('alert-triangle')} Todas las líneas están ocupadas. Quien llame ahora oirá el tono de ocupado y podrá pedir que le devuelvan la llamada.</p>`}
      <div class="tel-dos"><section class="panel"><h2>Enlace de ${n} canales ${admin() ? (d.canales.some((c) => c.tipo === 'SIMULADA') ? boton('cen-sim', 'player-stop', 'Quitar la prueba', { n: 0 }, 'chico') : boton('cen-sim', 'flask', 'Prueba de carga', { n: 30 }, 'chico')) : ''}</h2><div class="ranuras">${Array.from({ length: n }, (_, i) => ranura(i + 1, d.canales.find((c) => c.canal === i + 1))).join('')}</div></section>
      <section class="panel"><h2>Extensiones ${S.editar ? boton('invitar-llamar', 'brand-whatsapp', 'Invitar', { para: 'U' }, 'chico') : ''}${admin() ? boton('cen-asignar', 'users', 'Asignar', {}, 'chico') : ''}</h2><div class="tel-ext">${d.personas.map((p) => `<div><b>${p.numero}</b><span>${esc(p.nombre)}${p.cola ? '<small>Atiende la web</small>' : ''}</span><em class="et ${EST[p.estado][0]}">${EST[p.estado][1]}</em>${mia() && p.id !== T.yo && p.estado === 'LIBRE' && !T.act ? `<button type="button" class="b chico icono" data-a="tel-llamar" data-n="${p.numero}" aria-label="Llamar a ${esc(p.nombre)}">${icono('phone')}</button>` : ''}${admin() ? `<button type="button" class="b chico icono" data-a="cen-num" data-id="${p.id}" aria-label="Cambiar la extensión de ${esc(p.nombre)}">${icono('pencil')}</button>` : ''}</div>`).join('') || '<p class="suave">Todavía no hay extensiones. Un administrador las asigna, o cada persona recibe la suya al conectar su teléfono.</p>'}</div></section></div>`;
  }
  const poner = () => { const z = $('central'), h = htmlTablero(), f = JSON.stringify(tabl) + mia() + !!T.act; if (z && f !== firma) { firma = f; z.innerHTML = h; } };
  async function refrescar() { if (pidiendo || tab !== 'tablero' || !$('central')) return; pidiendo = true; const loc = S.loc; try { const d = await rpc('can_tel_tablero', { p_loc: loc }); if (aqui(loc) && tab === 'tablero') { tabl = d; poner(); } } catch (e) { console.error(e); } finally { pidiendo = false; } }
  setInterval(() => { if (document.hidden || C.ruta() !== 'central') return; document.querySelectorAll('#central [data-desde]').forEach((x) => { x.textContent = VOZ.reloj(x.dataset.desde); }); n3 += 1; if (n3 % 3 === 0) refrescar(); }, 1000);

  async function pantLlamadas(loc) {
    let q = sb.from('can_llamadas').select('id, canal, tipo, estado, resultado, opcion, origen_id, destino_id, contacto_id, trato_id, transferencias, creado_en, contestada_en, fin').eq('localidad_id', loc).eq('estado', 'TERMINADA').neq('tipo', 'SIMULADA').gte('creado_en', new Date(Date.now() - H.dias * 864e5).toISOString()); if (H.res) q = q.eq('resultado', H.res);
    const [xs, d, gs] = await Promise.all([q.order('id', { ascending: false }).then(ok), tabl || rpc('can_tel_tablero', { p_loc: loc }), sb.from('can_grabaciones').select('id, llamada_id, perfil_id, ruta, segundos, creado_en').eq('localidad_id', loc).eq('estado', 'LISTA').gte('creado_en', new Date(Date.now() - H.dias * 864e5).toISOString()).order('id').then(ok)]); if (!aqui(loc) || tab !== 'llamadas') return; tabl = d; grabs = gs;
    const quien = (id) => (id ? C.nombreResp(id) || d.personas.find((p) => p.id === id)?.nombre || '' : ''), lista = (f, t, v, os) => `<select data-f="${f}" aria-label="${t}">${os.map(([k, x]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
    $('vista').innerHTML = `${cab()}<div class="titulo">${lista('cen-dias', 'Período', H.dias, [[1, 'Último día'], [7, 'Últimos 7 días'], [30, 'Últimos 30 días'], [365, 'Último año']])}${lista('cen-res', 'Resultado', H.res, [['', 'Todos los resultados'], ...Object.entries(RES).map(([k, v]) => [k, v[1]])])}<span class="suave">${xs.length} ${xs.length === 1 ? 'llamada' : 'llamadas'}</span></div>
      ${xs.length ? `<div class="tabla tarj"><table><thead><tr><th>Fecha</th><th>De</th><th>Con</th><th>Opción</th><th>Resultado</th><th class="n">Canal</th><th class="n">Duración</th><th></th></tr></thead><tbody>${xs.map((l) => { const c = de('contactos', l.contacto_id), w = l.tipo === 'WHATSAPP'; return `<tr><td>${fechaHora(l.creado_en)}</td><td><b>${esc((!w && c?.nombre) || quien(l.origen_id) || 'Visitante')}</b><small>${w ? 'Por WhatsApp' : l.tipo === 'WEB' ? 'Desde la web' : 'Interna'}${l.transferencias ? ' · transferida' : ''}</small></td><td>${esc(w ? c?.nombre || l.opcion || '' : quien(l.destino_id))}</td><td>${esc((!w && l.opcion) || '')}</td><td><span class="et ${RES[l.resultado]?.[0]}">${RES[l.resultado]?.[1] || ''}</span></td><td class="n" data-t="Canal">${l.canal || '—'}</td><td class="n" data-t="Duración">${l.contestada_en && l.fin ? VOZ.reloj(l.contestada_en, l.fin) : '—'}</td><td><div class="acc">${gs.some((g) => g.llamada_id === l.id) ? boton('grab-oir', 'player-play', 'Escuchar', { id: l.id }, 'chico') : ''}${c && S.editar && C.puedeCanal('LLAMADA', c) ? boton('comunicar', 'phone', w ? 'Llamar' : 'Devolver', { canal: 'LLAMADA', id: c.id, ...(l.trato_id ? { trato: l.trato_id } : {}) }, 'chico') : ''}${de('tratos', l.trato_id) ? boton('ficha', 'external-link', 'Ficha', { id: l.trato_id }, 'chico') : ''}</div></td></tr>`; }).join('')}</tbody></table></div>` : vacio('phone', 'No hay llamadas en este período.')}`;
  }
  // Los audios grabados en el navegador no traen su duración: se busca el final una vez para poder adelantar.
  const conDuracion = (x) => x.addEventListener('loadedmetadata', () => { if (x.duration !== Infinity) return; x.addEventListener('timeupdate', () => { x.currentTime = 0; }, { once: true }); x.currentTime = 1e7; }, { once: true });
  async function escuchar(id) {
    const xs = grabs.filter((g) => g.llamada_id === Number(id)), us = await Promise.all(xs.map((g) => sb.storage.from('canalizacion-llamadas').createSignedUrl(g.ruta, 3600).then(ok)));
    const bajar = await Promise.all(xs.map((g) => sb.storage.from('canalizacion-llamadas').createSignedUrl(g.ruta, 3600, { download: `llamada_${g.llamada_id}_${g.id}.${g.ruta.split('.').pop()}` }).then(ok)));
    formulario({ titulo: 'Grabación de la llamada', boton: 'Cerrar', campos: [], extra: xs.map((g, i) => `<div class="grab"><small class="suave">${fechaHora(g.creado_en)} · ${VOZ.reloj(0, (g.segundos || 0) * 1000)}${C.nombreResp(g.perfil_id) ? ` · Grabó ${esc(C.nombreResp(g.perfil_id))}` : ''}</small><audio controls preload="metadata" src="${esc(us[i].signedUrl)}"></audio><div class="botones"><a class="b chico" href="${esc(bajar[i].signedUrl)}">${icono('download')} Descargar</a>${admin() ? boton('grab-quitar', 'trash', 'Eliminar', { id: g.id }, 'chico peligro') : ''}</div></div>`).join(''), alAbrir: (f) => { f.querySelectorAll('audio').forEach(conDuracion); f.querySelector('[data-cerrar]').hidden = true; }, guardar: async () => {} });
  }
  const quitarGrab = (id) => { const g = grabs.find((x) => x.id === Number(id)); $('dialogo').close(); setTimeout(() => C.confirmar('Eliminar grabación', 'El audio se elimina de forma permanente. La llamada sigue en el historial.', 'Eliminar', async () => { ok(await sb.storage.from('canalizacion-llamadas').remove([g.ruta])); await rpc('can_grab_quitar', { p_id: g.id }); aviso('Grabación eliminada'); C.rutear(); }), 0); };
  const ajustesGrab = () => formulario({ titulo: 'Grabación de llamadas', campos: [{ n: 'modo', t: 'Cuándo grabar', tipo: 'lista', req: true, todo: true, v: cgr, ops: Object.entries(MODO).map(([k, x]) => [k, x[2]]) }], extra: '<p class="suave">Avisa a tu equipo y a tus clientes que las llamadas pueden grabarse, y pide su autorización.</p>', guardar: async (v) => { await rpc('can_grab_configurar', { p_loc: S.loc, p_modo: v.modo }); aviso('Grabación configurada'); C.rutear(); } });
  const enlaceWeb = (c) => `${new URL('canalizacion_publico.html', location.href).href}?v=${c.token}`;
  // Prepara un WhatsApp para llamar a la central: a un contacto (enlace «Llámanos») o a alguien del equipo, para hacer pruebas.
  const horario = (c) => { const seguidos = c.dias.length > 2 && c.dias.every((x, i) => !i || x === c.dias[i - 1] + 1), dias = (seguidos ? [c.dias[0], c.dias[c.dias.length - 1]] : c.dias).map((x) => DIAS[x - 1].toLowerCase()).join(seguidos ? ' a ' : ', '); return `Atendemos ${seguidos ? 'de ' : ''}${dias}, de ${c.desde.slice(0, 5)} a ${c.hasta.slice(0, 5)}.`; };
  const apagada = () => (admin() ? 'Primero activa «Recibir llamadas desde la web» en Central telefónica, Configuración.' : 'Un administrador debe activar primero las llamadas desde la web.');
  const invitacion = (nombre, c) => `Hola, ${nombre}. Puedes llamarnos por internet, sin marcar un número. Abre este enlace, escribe tu nombre y este mismo teléfono, y pulsa «Llamar ahora»:\n${enlaceWeb(c)}\n${horario(c)}\n${C.empresa().nombre_comercial || ''}`.trim();
  // Contactos y equipo con su teléfono, para elegir a quién invitar o llamar.
  async function personas(loc) {
    const ext = (await rpc('can_tel_tablero', { p_loc: loc })).personas, equipo = S.responsables.filter((r) => r.id !== S.perfil.id), tel = {}, numero = (id) => ext.find((p) => p.id === id)?.numero;
    // El teléfono solo aparece si el rol permite ver el perfil; si no, se escribe a mano.
    if (equipo.length) try { ok(await sb.from('perfiles').select('id, telefono').in('id', equipo.map((r) => r.id))).forEach((p) => { tel[p.id] = p.telefono || ''; }); } catch (e) { console.error(e); }
    const lista = { U: equipo.map((r) => [r.id, `${r.nombre}${numero(r.id) ? ` · Ext. ${numero(r.id)}` : ''}`]), C: S.contactos.filter((k) => k.activo && C.puedeCanal('WHATSAPP', k)).map((k) => [k.id, `${k.nombre} · ${k.telefono}`]) };
    const alAbrir = (f) => {
      const E = f.elements; E.tel.inputMode = 'tel';
      const persona = () => { E.tel.value = E.para.value === 'U' ? tel[E.c.value] || '' : ''; }, llenar = () => { const b = E.busca.value.trim().toLowerCase(); E.c.innerHTML = lista[E.para.value].filter(([, t]) => t.toLowerCase().includes(b)).map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join(''); persona(); };
      const cambia = () => { const u = E.para.value === 'U'; [E.como, E.tel].forEach((x) => { if (x) x.closest('.campo').hidden = !u; }); E.busca.value = ''; llenar(); }; E.para.onchange = cambia; E.busca.oninput = llenar; E.c.onchange = persona; cambia();
    };
    const del = (v) => { const r = equipo.find((x) => x.id === v.c), k = { nombre: r.nombre, telefono: v.tel }; if (!C.puedeCanal('WHATSAPP', k)) throw new Error('Escribe su número de WhatsApp, de 8 dígitos.'); return k; };
    return { numero, alAbrir, del, trato: (k) => S.tratos.find((t) => t.contacto_id === k.id && t.estado === 'ABIERTO') };
  }
  // WhatsApp no deja marcar solo desde un enlace: se abre el chat de la persona y ahí se pulsa el teléfono.
  const PASO = '<p class="suave">Se abre el chat de WhatsApp de la persona: pulsa ahí el icono del teléfono para llamar.</p>', DOS = '<p class="suave"><b>Llamar ahora</b>: hablas desde esta página, con el número de la empresa. <b>Abrir WhatsApp</b>: abre el chat para llamar desde tu propio WhatsApp.</p>';
  // Agrega «Llamar ahora». Meta exige que la persona haya dado permiso; si falta, se le puede pedir aquí mismo.
  function directa(f, loc, elegido) {
    const pie = f.querySelector('footer'), er = f.querySelector('.error'), b = document.createElement('button'), q = document.createElement('button');
    b.type = q.type = 'button'; b.className = 'b primario'; b.innerHTML = `${icono('phone')} Llamar ahora`; q.className = 'b'; q.textContent = 'Pedir permiso'; q.hidden = true; pie.querySelector('[type=submit]').classList.remove('primario'); pie.append(q, b);
    const hacer = (fn) => async () => { if (b.disabled) return; b.disabled = q.disabled = true; er.textContent = ''; try { await fn(elegido(f)); } catch (e) { console.error(e); er.textContent = C.texto(e); } finally { b.disabled = q.disabled = false; } };
    b.onclick = hacer(async (d) => {
      q.hidden = true; if (T.act) throw new Error('Termina la llamada que tienes en curso.'); VOZ.audio(); er.textContent = 'Consultando con WhatsApp…';
      const r = await T.wa('permiso', { localidad: loc, destino: d.destino }); if (!f.isConnected || !f.closest('dialog').open) return;
      if (!r.puede) { q.hidden = !r.pedir; throw new Error(r.estado !== 'no_permission' ? 'WhatsApp no permite llamar a esta persona en este momento.' : `${d.nombre} todavía no ha dado permiso para recibir llamadas de la empresa.${r.pedir ? '' : ' Ya se le pidió hace poco; espera su respuesta.'}`); }
      if (!mia()) await T.conectar(loc); if (!mia()) return; er.textContent = ''; f.closest('dialog').close(); T.llamarWa(d.destino, d.nombre);
    });
    q.onclick = hacer(async (d) => { await T.wa('pedir', { localidad: loc, destino: d.destino }); q.hidden = true; er.textContent = ''; aviso('Permiso solicitado. Cuando lo acepte en su WhatsApp, vuelve a llamar.'); });
    f.addEventListener('input', () => { q.hidden = true; er.textContent = ''; });
  }
  async function llamarWa(d) {
    const loc = S.loc, llamar = (k, t) => {
      C.abrirCanal('WHATSAPP', k);
      setTimeout(() => formulario({ titulo: `Llamada por WhatsApp a ${k.nombre}`, boton: 'Guardar resultado', extra: PASO, campos: [{ n: 'texto', t: 'Resultado de la llamada', tipo: 'area', filas: 5, req: true }],
        guardar: async (v) => { if (loc !== S.loc) throw new Error('Cambiaste de empresa. Regresa a la anterior para guardar.'); await C.guardarEn('can_conversaciones', { contacto_id: k.id, trato_id: t?.id || null, canal: 'LLAMADA', direccion: 'SALIENTE', texto: `Por WhatsApp: ${v.texto}` }); aviso('Comunicación registrada'); C.rutear(); } }), 0);
    };
    if (d.id) { const k = de('contactos', d.id); if (!C.puedeCanal('WHATSAPP', k)) aviso('El contacto no tiene teléfono'); else { const t = d.trato && de('tratos', d.trato); formulario({ titulo: `Llamar a ${k.nombre}`, boton: 'Abrir WhatsApp', campos: [], extra: DOS, alAbrir: (f) => directa(f, loc, () => ({ destino: { contacto: k.id, trato: t?.id || null }, nombre: k.nombre })), guardar: async () => llamar(k, t) }); } return; }
    const P = await personas(loc); if (loc !== S.loc) return;
    formulario({
      titulo: 'Llamar por WhatsApp', boton: 'Abrir WhatsApp', extra: DOS,
      alAbrir: (f) => {
        P.alAbrir(f); if (d.usuario) { const E = f.elements; E.para.value = 'U'; E.para.onchange(); E.c.value = d.usuario; E.c.onchange(); }
        directa(f, loc, () => {
          const v = { c: f.elements.c.value, tel: f.elements.tel.value.trim() }; if (!v.c) throw new Error('Elige a quién llamar.');
          if (f.elements.para.value === 'U') { const k = P.del(v); return { destino: { perfil: v.c, telefono: k.telefono }, nombre: k.nombre }; } const k = de('contactos', v.c); return { destino: { contacto: k.id, trato: P.trato(k)?.id || null }, nombre: k.nombre };
        });
      },
      campos: [{ n: 'para', t: 'Llamar a', tipo: 'lista', req: true, todo: true, v: 'C', ops: [['C', 'Cliente o contacto'], ['U', 'Usuario del equipo']] }, { n: 'busca', t: 'Buscar', todo: true }, { n: 'c', t: 'Persona', tipo: 'lista', req: true, todo: true, ops: [] }, { n: 'tel', t: 'Su número de WhatsApp *', todo: true, max: 20 }],
      guardar: async (v) => { if (!v.c) throw new Error('Elige a quién llamar.'); if (v.para === 'U') { C.abrirCanal('WHATSAPP', P.del(v)); return; } const k = de('contactos', v.c); llamar(k, P.trato(k)); }
    });
  }
  async function invitar(d) {
    const loc = S.loc, c = await rpc('can_tel_central_ver', { p_loc: loc }), abrir = (k, t) => C.comunicar('WHATSAPP', k, t, invitacion(k.nombre, c));
    if (d.id) { if (!c?.activo) aviso(apagada()); else abrir(de('contactos', d.id), d.trato && de('tratos', d.trato)); return; }
    const P = await personas(loc), numero = P.numero; if (loc !== S.loc) return;
    formulario({
      titulo: 'Invitar a llamar por WhatsApp', boton: 'Continuar',
      campos: [{ n: 'para', t: 'Invitar a', tipo: 'lista', req: true, todo: true, v: d.para || 'C', ops: [['C', 'Cliente o contacto'], ['U', 'Usuario del equipo, para pruebas']] }, { n: 'busca', t: 'Buscar', todo: true }, { n: 'c', t: 'Persona', tipo: 'lista', req: true, todo: true, ops: [] },
        { n: 'como', t: 'Tipo de prueba', tipo: 'lista', req: true, todo: true, ops: [['ext', 'Con su extensión: entra con su usuario'], ['web', 'Como cliente: desde la web, sin usuario']] }, { n: 'tel', t: 'Su número de WhatsApp *', todo: true, max: 20 }],
      alAbrir: P.alAbrir,
      guardar: async (v) => {
        if (!v.c) throw new Error('Elige a quién invitar.'); if ((v.para === 'C' || v.como === 'web') && !c?.activo) throw new Error(apagada());
        if (v.para === 'C') { const k = de('contactos', v.c); setTimeout(() => abrir(k, P.trato(k)), 0); return; }
        const r = { id: v.c, ...P.del(v) }, k = r;
        const e = S.empresas.find((x) => x.id === loc), su = numero(r.id), mio = numero(S.perfil.id), m = v.como === 'web' ? `PRUEBA. ${invitacion(r.nombre, c)}`
          : `Hola, ${r.nombre}. Vamos a probar la central telefónica:\n1. Abre ${new URL('canalizacion.html#/central', location.href).href}\n2. Entra con tu usuario y elige la empresa ${[e?.codigo, e?.nombre_comercial].filter(Boolean).join(' · ')}.\n3. Pulsa «Conectar mi teléfono» y permite el micrófono.\n4. Deja la página abierta.\n${[su && `Tu extensión es ${su}.`, mio && `La mía es ${mio}: márcala para llamarme.`].filter(Boolean).join(' ')}`.trim();
        setTimeout(() => formulario({ titulo: `WhatsApp a ${r.nombre}`, boton: 'Abrir WhatsApp', campos: [{ n: 'texto', t: 'Mensaje', tipo: 'area', filas: 8, req: true, v: m }], guardar: async (x) => { C.abrirCanal('WHATSAPP', k, x.texto); aviso('Mensaje listo: pulsa Enviar en WhatsApp'); } }), 0);
      }
    });
  }
  const WEBHOOK = `${sb.supabaseUrl}/functions/v1/canalizacion-whatsapp`;
  const ajustesWa = () => formulario({
    titulo: 'WhatsApp de la empresa', campos: [{ n: 'mensajes', t: 'Recibir y contestar mensajes en el Contact center', tipo: 'casilla', v: cmsj, todo: true }, { n: 'activo', t: 'Permitir «Llamar ahora» en esta empresa', tipo: 'casilla', v: cwa?.activo, todo: true }, { n: 'numero_id', t: 'Identificador del número en Meta (Phone number ID)', v: cwa?.numero_id, max: 25, req: true, todo: true }, { n: 'numero', t: 'Número de WhatsApp, con código de país', v: cwa?.numero, max: 20, todo: true }],
    extra: '<p class="suave">Los secretos WHATSAPP_TOKEN, WHATSAPP_APP_SECRET y WHATSAPP_VERIFY_TOKEN se escriben en Supabase: Edge Functions, Secrets.</p>',
    guardar: async (v) => { await rpc('can_wa_guardar', { p_loc: S.loc, p: v }); await rpc('can_wa_msj_activar', { p_loc: S.loc, p_si: v.mensajes }); aviso('WhatsApp guardado'); C.rutear(); }
  });
  async function revisarWa() {
    const z = $('wa-estado'); z.textContent = 'Revisando…';
    try { const r = await T.wa('revisar', { localidad: S.loc }); z.textContent = r.faltan.length ? `Faltan en los secretos de Supabase: ${r.faltan.join(', ')}.` : `Conectado con ${[r.numero, r.nombre].filter(Boolean).join(' · ')}. ${r.aviso || (r.llamadas === 'ENABLED' ? 'Las llamadas están activadas en Meta.' : 'Falta pulsar «Activar llamadas en Meta».')}`; } catch (e) { z.textContent = C.texto(e); }
  }
  async function pantAjustes(loc) {
    const [c, w, g, ms] = await Promise.all([rpc('can_tel_central_ver', { p_loc: loc }), rpc('can_wa_ver', { p_loc: loc }), rpc('can_grab_modo', { p_loc: loc }), rpc('can_wa_msj_ver', { p_loc: loc })]); if (!aqui(loc) || tab !== 'ajustes') return; cmsj = ms; cen = c; cwa = w; cgr = g;
    $('vista').innerHTML = `${cab()}<div class="rejilla"><section class="panel"><h2>Llamadas desde la web <span class="et ${c?.activo ? 'c-verde' : 'c-pizarra'}">${c?.activo ? (c.abierta ? 'Abierta ahora' : 'Fuera de horario') : 'Apagada'}</span></h2><p class="suave">Quien abre el enlace llama desde su navegador, sin marcar un número, y timbra en las extensiones conectadas.</p>${c?.activo ? `<p style="overflow-wrap:anywhere;margin-top:8px">${esc(enlaceWeb(c))}</p><div class="botones" style="margin-top:8px">${boton('cen-enlace', 'copy', 'Copiar enlace', {}, 'chico')}${boton('cen-codigo', 'code', 'Código para el sitio', {}, 'chico')}<a class="b chico" href="${esc(enlaceWeb(c))}" target="_blank" rel="noopener">${icono('external-link')} Ver</a></div>` : ''}<div style="margin-top:10px">${boton('cen-ajustes', 'settings', 'Configurar', {}, 'primario')}</div></section>
      <section class="panel"><h2>Menú y horario</h2>${c ? `<div class="datos"><div><span>Horario</span><b>${c.dias.map((d) => DIAS[d - 1]).join(', ')}<br>${c.desde.slice(0, 5)} a ${c.hasta.slice(0, 5)}</b></div><div><span>Canales</span><b>${c.canales}</b></div><div><span>Espera máxima</span><b>${c.espera_max} s</b></div></div>${c.opciones.length ? `<ol>${c.opciones.map((o) => `<li><b>${esc(o.nombre)}</b>: ${esc(o.personas.map(C.nombreResp).filter(Boolean).join(', ') || 'todo el equipo')}</li>`).join('')}</ol>` : '<p class="suave" style="margin-top:8px">Sin menú: timbra a todo el equipo.</p>'}` : '<p class="suave">Todavía sin configurar. Las llamadas entre extensiones ya funcionan.</p>'}</section>
      <section class="panel"><h2>Redes con bloqueo <span class="et c-verde">${c?.turn_url ? 'TURN configurado' : 'Cubiertas'}</span></h2><p class="suave">La voz va directa entre los equipos. Si una red de celular o de oficina lo impide, a los pocos segundos pasa cifrada por el servidor, con un poco más de retraso. Un servicio TURN es opcional y mejora esas llamadas; sus datos se escriben en «Configurar».</p>${c?.turn_url ? `<div style="margin-top:10px">${boton('cen-turn', 'plug-connected', 'Probar TURN', {}, 'chico')}</div><p id="tel-turn" role="status" style="margin-top:8px"></p>` : ''}</section>
      <section class="panel"><h2>WhatsApp de la empresa <span><span class="et ${ms ? 'c-verde' : 'c-pizarra'}">Mensajes ${ms ? 'activos' : 'apagados'}</span> <span class="et ${w?.activo ? 'c-verde' : 'c-pizarra'}">Llamadas ${w?.activo ? 'activas' : 'apagadas'}</span></span></h2><p class="suave">Usa el número de la empresa conectado a Meta. Los mensajes entran solos al Contact center, y «Llamar ahora» marca desde la central. Las claves se guardan en los secretos de Supabase, nunca aquí. Meta cobra las llamadas por duración.</p><p style="overflow-wrap:anywhere;margin-top:8px"><small>Dirección para los avisos de Meta</small><br>${esc(WEBHOOK)}</p><div class="botones" style="margin-top:8px">${boton('wa-ajustes', 'settings', 'Configurar', {}, 'primario')}${boton('wa-copiar', 'copy', 'Copiar dirección', {}, 'chico')}${w ? boton('wa-revisar', 'plug-connected', 'Revisar conexión', {}, 'chico') + boton('wa-activar', 'phone', 'Activar llamadas en Meta', {}, 'chico') : ''}</div><p id="wa-estado" role="status" style="margin-top:8px"></p></section>
      <section class="panel"><h2>Grabación de llamadas <span class="et ${MODO[g][0]}">${MODO[g][1]}</span></h2><p class="suave">Graba las dos voces y guarda el audio en Llamadas. La otra persona oye un tono y ve el aviso en su pantalla; por WhatsApp hay que decírselo. Escuchan quienes participaron y los administradores.</p><div style="margin-top:10px">${boton('grab-ajustes', 'settings', 'Configurar', {}, 'primario')}</div></section></div>`;
  }
  async function pantCentral() {
    const loc = S.loc; if (tab === 'ajustes' && !admin()) tab = 'tablero'; if (tab === 'llamadas') return pantLlamadas(loc); if (tab === 'ajustes') return pantAjustes(loc);
    const d = await rpc('can_tel_tablero', { p_loc: loc }); if (!aqui(loc) || tab !== 'tablero') return; tabl = d; firma = ''; $('vista').innerHTML = `${cab()}<div id="central" class="central"></div>`; poner();
  }
  function ajustes() {
    const c = cen || { canales: 30, dias: [1, 2, 3, 4, 5], desde: '08:00', hasta: '17:00', espera_max: 120, opciones: [], activo: false };
    formulario({
      titulo: 'Configurar la central', ancho: true,
      campos: [{ n: 'activo', t: 'Recibir llamadas desde la web', tipo: 'casilla', v: c.activo, todo: true }, { n: 'titulo', t: 'Título de la página', v: c.titulo || 'Llámanos', max: 120 }, { n: 'canales', t: 'Canales (1 a 30)', tipo: 'numero', paso: 1, v: c.canales }, { n: 'saludo', t: 'Saludo de bienvenida', tipo: 'area', filas: 2, max: 600, v: c.saludo }, { n: 'desde', t: 'Abre', v: c.desde.slice(0, 5), req: true }, { n: 'hasta', t: 'Cierra', v: c.hasta.slice(0, 5), req: true },
        { n: 'espera_max', t: 'Espera máxima en cola (segundos)', tipo: 'numero', paso: 1, v: c.espera_max }, { n: 'turn_url', t: 'Servidor TURN (varios, separados por comas)', v: c.turn_url, max: 600 }, { n: 'turn_usuario', t: 'Usuario TURN', v: c.turn_usuario, max: 200 }, { n: 'turn_clave', t: c.turn_lista ? 'Clave TURN (vacía: no cambia)' : 'Clave TURN', max: 300 }],
      extra: `<fieldset class="tel-dias"><legend>Días de atención</legend>${DIAS.map((d, i) => `<label class="casilla"><input type="checkbox" data-dia="${i + 1}" ${c.dias.includes(i + 1) ? 'checked' : ''}> ${d}</label>`).join('')}</fieldset><fieldset><legend>Menú de opciones. Sin personas marcadas, timbra a todo el equipo</legend><div id="tel-ops"></div><button type="button" class="b chico" id="tel-mas">${icono('plus')} Agregar opción</button></fieldset><p class="suave">Los datos TURN llegan al navegador de quien llama: usa unos exclusivos para esto y con límite de consumo.</p>`,
      alAbrir: (f) => {
        const E = f.elements, z = f.querySelector('#tel-ops'); E.turn_clave.type = 'password'; E.turn_clave.autocomplete = 'new-password'; E.desde.type = 'time'; E.hasta.type = 'time';
        const mas = (o = { nombre: '', personas: [] }) => { if (z.children.length >= 9) { aviso('Son nueve opciones como máximo'); return; } z.insertAdjacentHTML('beforeend', `<div class="tel-op"><input data-op maxlength="60" placeholder="Nombre, por ejemplo Ventas" aria-label="Nombre de la opción" value="${esc(o.nombre)}"><div>${S.responsables.map((r) => `<label class="casilla"><input type="checkbox" value="${r.id}" ${o.personas.includes(r.id) ? 'checked' : ''}> ${esc(r.nombre)}</label>`).join('')}</div><button type="button" class="b icono chico" data-quita aria-label="Quitar opción">${icono('trash')}</button></div>`); };
        c.opciones.forEach((o) => mas(o)); f.querySelector('#tel-mas').onclick = () => { mas(); z.lastElementChild.querySelector('[data-op]').focus(); }; z.onclick = (e) => e.target.closest('[data-quita]')?.closest('.tel-op').remove();
      },
      guardar: async (v, f) => {
        const opciones = [...f.querySelectorAll('.tel-op')].map((o) => ({ nombre: o.querySelector('[data-op]').value.trim(), personas: [...o.querySelectorAll('input:checked')].map((x) => x.value) }));
        await rpc('can_tel_central_guardar', { p_loc: S.loc, p: { ...v, turn_url: v.turn_url?.replace(/\s+/g, '') || null, opciones, dias: [...f.querySelectorAll('[data-dia]:checked')].map((x) => Number(x.dataset.dia)) } }); aviso('Central guardada'); if (mia() && !T.act) T.ext = await rpc('can_tel_conectar', { p_loc: T.loc }); C.rutear();
      }
    });
  }
  // Reparte los números entre las personas de la empresa. Vacío: sin extensión.
  function asignar() {
    const gente = [...S.responsables.map((r) => ({ id: r.id, nombre: r.nombre })), ...tabl.personas.filter((p) => !S.responsables.some((r) => r.id === p.id))], num = (id) => tabl.personas.find((p) => p.id === id)?.numero || '';
    formulario({
      titulo: 'Asignar extensiones', campos: [],
      extra: `<p class="suave">Escribe un número de 100 a 9999 junto a cada persona. Vacío: sin extensión.</p><div class="tel-asig">${gente.map((g) => `<label><span>${esc(g.nombre)}${g.id === S.perfil.id ? ' <small>Tú</small>' : ''}</span><input data-ext="${g.id}" data-antes="${num(g.id)}" inputmode="numeric" maxlength="4" placeholder="Sin extensión" value="${num(g.id)}"></label>`).join('')}</div><button type="button" class="b chico" id="tel-num">${icono('list-numbers')} Numerar a quienes faltan</button><p class="suave">Para llamarse, cada persona entra con su propio usuario, elige esta misma empresa y pulsa «Conectar mi teléfono».</p>`,
      alAbrir: (f) => {
        const xs = [...f.querySelectorAll('[data-ext]')]; f.querySelector('.tel-asig').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, ''); };
        f.querySelector('#tel-num').onclick = () => { const usa = new Set(xs.map((x) => Number(x.value))); let n = 101; xs.filter((x) => !x.value).forEach((x) => { while (usa.has(n)) n += 1; usa.add(n); x.value = n; }); };
      },
      guardar: async (v, f) => {
        const xs = [...f.querySelectorAll('[data-ext]')].filter((x) => x.value !== x.dataset.antes); if (T.on && T.loc === S.loc && xs.some((x) => x.dataset.ext === T.yo && !x.value)) throw new Error('Desconecta tu teléfono antes de quitarte la extensión.');
        if (xs.length) await rpc('can_tel_asignar', { p_loc: S.loc, p: xs.map((x) => ({ perfil: x.dataset.ext, numero: x.value ? Number(x.value) : null })) });
        const yo = xs.find((x) => x.dataset.ext === T.yo); if (yo?.value && mia()) T.ext.numero = Number(yo.value); aviso(xs.length ? 'Extensiones asignadas' : 'No hubo cambios'); T.pintar(); C.rutear();
      }
    });
  }
  C.PANT.central = pantCentral; const limpiar = C.limpiar; C.limpiar = () => { limpiar?.(); tabl = null; cen = null; };
  Object.assign(C.FILTRO, { 'cen-dias': (v) => { H.dias = Number(v); }, 'cen-res': (v) => { H.res = v; } });
  Object.assign(C.ACC, {
    'grab-oir': (d) => intentar(() => escuchar(d.id)), 'grab-quitar': (d) => quitarGrab(d.id), 'grab-ajustes': ajustesGrab,
    'cen-tab': (d) => { tab = d.t; C.rutear(); }, 'cen-ajustes': ajustes, 'invitar-llamar': (d) => intentar(() => invitar(d)), 'llamar-wa': (d) => intentar(() => llamarWa(d)), 'cen-turn': () => intentar(async () => {
      const z = $('tel-turn'); if (!mia()) { z.textContent = 'Primero conecta tu teléfono en esta empresa.'; return; } z.textContent = 'Probando…'; T.ext = await rpc('can_tel_conectar', { p_loc: S.loc });
      z.textContent = (await VOZ.probarTurn(T.ext.ice)) ? 'Funciona: las llamadas ya pueden pasar entre datos móviles y Wi‑Fi.' : 'No respondió o rechazó los datos. Revisa la dirección, el usuario y la clave.';
    }), 'cen-asignar': asignar, 'wa-ajustes': ajustesWa, 'wa-revisar': revisarWa, 'wa-copiar': () => intentar(() => C.copiar(WEBHOOK)),
    'wa-activar': () => C.confirmar('Activar llamadas en Meta', 'Se activan las llamadas de voz en el número de WhatsApp de la empresa. Quien te llame a ese número también te da permiso temporal para devolverle la llamada.', 'Activar', async () => { await T.wa('activar', { localidad: S.loc }); aviso('Llamadas activadas en Meta'); setTimeout(revisarWa, 0); }), 'cen-enlace': () => intentar(() => C.copiar(enlaceWeb(cen))), 'cen-codigo': () => intentar(() => C.copiar(`<script src="${new URL('js/canalizacion_chat.js', location.href).href}" data-llamar="${cen.token}" async></${'script'}>`, 'Código copiado: pégalo antes de </body> en tu sitio')),
    'cen-sim': (d) => intentar(async () => { const n = await rpc('can_tel_simular', { p_loc: S.loc, p_cantidad: Number(d.n) }); aviso(Number(d.n) ? `Se ocuparon ${n} canales durante un minuto` : 'Prueba terminada'); refrescar(); }),
    'cen-num': (d) => { const p = tabl.personas.find((x) => x.id === d.id); if (p) formulario({ titulo: `Extensión de ${p.nombre}`, campos: [{ n: 'n', t: 'Número (100 a 9999)', tipo: 'numero', paso: 1, v: p.numero, req: true }], guardar: async (v) => { await rpc('can_tel_numero', { p_loc: S.loc, p_perfil: p.id, p_numero: Math.round(v.n) }); if (p.id === T.yo && mia()) T.ext.numero = Math.round(v.n); aviso('Extensión cambiada'); T.pintar(); C.rutear(); } }); }
  });
})();
