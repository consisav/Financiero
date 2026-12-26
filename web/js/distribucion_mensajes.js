// Distribución y Rutas · Registros › Datos operativos › Mensajes a pilotos (script 645).
//   La oficina escribe a uno o varios pilotos; el mensaje aparece en su celular y aquí se ve si llegó, si lo leyó y qué contestó.
(function () {
  const { esc } = window.UI, D = window.DR, { horaGt, err, aviso, empresaDe, leerTodo, falta, col, salida, base } = D;
  const { hora, suma, dia, bot, EXPORTA, chip, rango, malRango, kpis, abrir, placa, nomR } = D.piezas;
  const FALTA = 'Falta instalar el script 645 (Mensajes a pilotos) en Supabase.', MAX = 300;
  const FRASES = [['Detente', 'Detén el vehículo en un lugar seguro.'], ['Espera', 'No sigas la ruta. Espera instrucciones.'], ['Regresa', 'Regresa a la bodega de inmediato.'], ['Vía cerrada', 'Vía cerrada adelante: toma otra ruta.'], ['Zona insegura', 'Hay un asalto reportado en tu zona. Aléjate.'], ['Llámanos', 'Llama a la oficina cuando puedas detenerte.']];
  const estadoDe = (m) => (m.anulado_en ? ['Anulado', 'gris'] : m.leido_en ? (m.respuesta === 'LLÁMENME' ? ['Pide que lo llamen', 'mal'] : ['Leído', 'ok']) : m.entregado_en ? ['En su celular, sin leer', 'amb'] : m.avisado_en ? ['Aviso enviado al celular', 'amb'] : ['Enviado, no ha llegado', 'azul']);
  window.PANTALLAS['dr-mensajes'] = function (cont) {
    const ctx = abrir(cont, 'Mensajes a pilotos', 'ti-message-exclamation', 'dm-p'), { sb } = ctx;
    const f = { desde: D.hoy(), hasta: D.hoy() };
    let B = null, viajes = [], cels = [], vistos = [], msj = [], push = { listo: false, personas: [] }, elegidos = new Set(), prioridad = 'EMERGENCIA', reloj = null, turno = 0, enviando = false, conocidos = null, revisado = 0, voz = null;
    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      clearInterval(reloj); voz?.cancelar(); voz = null; const mio = ++turno; elegidos = new Set(); conocidos = null;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-message-exclamation'); return; }
      try { B = await base(ctx); } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      ctx.filtros(`${rango(f)}<div class="ec-kpis dr-bloq-k"></div>`, EXPORTA);
      try { await leer(); } catch (e) { return falta(ctx, e, FALTA); }
      if (mio !== turno) return; await preparar(); if (mio !== turno) return;
      // Al responder desde «Mensajes de Pilotos» la persona ya viene elegida.
      try { const p = JSON.parse(sessionStorage.getItem('dm-para') || 'null'); sessionStorage.removeItem('dm-para'); if (p?.loc === ctx.sel.loc && personas().some((r) => r.id === p.id)) { elegidos.add(p.id); prioridad = 'NORMAL'; } } catch (_) { /* se elige a mano */ }
      pintar(); if (elegidos.size) { const t = ctx.pDet.querySelector('[name=texto]'); t.focus(); ctx.pDet.querySelector('.dm-per label.si')?.scrollIntoView({ block: 'nearest' }); }
      reloj = setInterval(async () => { if (!cont.isConnected || mio !== turno) { if (!cont.isConnected) voz?.cancelar(); return clearInterval(reloj); } if (document.hidden) return; try { await leer(); if (mio === turno && cont.isConnected) refrescar(); } catch (_) { /* se intenta de nuevo */ } }, 5000);
    }
    async function leer() {
      const loc = ctx.sel.loc, si = (r) => { if (r.error) throw r.error; return r.data || []; };
      const [m, v, c, u] = await Promise.all([
        leerTodo(() => sb.from('dr_mensajes').select('*').eq('localidad_id', loc).gte('enviado_en', dia(f.desde)[0]).lt('enviado_en', dia(f.hasta)[1]).order('enviado_en', { ascending: false }).order('id', { ascending: false })),
        sb.from('dr_viajes').select('id, numero, vehiculo_id, piloto_id, ayudante_id').eq('localidad_id', loc).eq('estado', 'EN RUTA').gte('fecha', suma(D.hoy(), -1)).then(si),
        sb.from('dr_celulares').select('rutero_id, telefono, enlace_en').eq('localidad_id', loc).then(si), sb.from('dr_ruteros_visto').select('rutero_id, visto_en').eq('localidad_id', loc).then(si)]);
      msj = m; viajes = v; cels = c; vistos = u;
      if (push.listo && Date.now() - revisado > 30000) { revisado = Date.now(); const r = await sb.rpc('dr_push_estado', { p_localidad: loc }); if (r.data?.personas) push = r.data; }
      // Avisa en pantalla cuando alguien contesta.
      const leidos = new Set(m.filter((x) => x.leido_en).map((x) => x.id)); if (conocidos) m.filter((x) => x.leido_en && !conocidos.has(x.id)).forEach((x) => aviso(`${nomR(B, x.rutero_id)}: ${x.respuesta === 'LLÁMENME' ? 'leyó el mensaje y pide que lo llamen' : 'leyó el mensaje'}`)); conocidos = leidos;
    }
    // Avisos con el celular bloqueado (script 646 y función «avisar-pilotos»). La primera vez la función crea sus claves.
    async function preparar() { const r = await sb.rpc('dr_push_estado', { p_localidad: ctx.sel.loc }); push = r.error || !r.data?.personas ? { listo: false, personas: [], script: true } : r.data; if (!r.error && !push.listo && ctx.admin) push.listo = !!(await avisar({ accion: 'preparar' })); }
    async function avisar(body) { try { const { data, error } = await sb.functions.invoke('avisar-pilotos', { body }); return error ? null : data; } catch (_) { return null; } }
    const conAviso = (id) => push.listo && push.personas.includes(id);
    const viajeDe = (id) => viajes.find((v) => v.piloto_id === id || v.ayudante_id === id);
    const telDe = (id) => { const t = (cels.find((c) => c.rutero_id === id)?.telefono || B.ruteros.find((r) => r.id === id)?.telefono || '').replace(/\D/g, ''); return t.length === 8 ? `502${t}` : t; };
    function conexion(id) {
      const v = vistos.find((x) => x.rutero_id === id)?.visto_en, seg = v ? (Date.now() - new Date(v)) / 1000 : null;
      if (seg != null && seg < 60) return ['ok', 'Conectado: lo verá en segundos'];
      if (conAviso(id)) return ['ok', 'Le llega aunque tenga el celular bloqueado'];
      if (v) return ['amb', `Sin conexión desde ${seg < 72000 ? `las ${hora(v)}` : horaGt(v)}`];
      return cels.find((c) => c.rutero_id === id)?.enlace_en || B.ruteros.find((r) => r.id === id)?.perfil_id ? ['amb', 'No ha abierto la página en su celular'] : ['mal', 'Sin enlace ni usuario: no le llegará'];
    }
    const personas = () => B.ruteros.filter((r) => r.activo !== false).map((r) => ({ ...r, v: viajeDe(r.id) })).sort((a, b) => !a.v - !b.v || a.nombre.localeCompare(b.nombre, 'es'));
    const filaPersona = (r) => { const [c, t] = conexion(r.id); return `<li><label class="${elegidos.has(r.id) ? 'si' : ''}"><input type="checkbox" value="${r.id}" ${elegidos.has(r.id) ? 'checked' : ''}><span><b>${esc(r.nombre)}${r.v ? ` <em>${esc(placa(B, r.v.vehiculo_id))} · viaje ${r.v.numero}</em>` : ''}</b><small class="dm-c dm-${c}">${t}</small></span></label></li>`; };
    const enRuta = () => personas().filter((r) => r.v);
    function pintarPersonas() {
      const ul = ctx.pDet.querySelector('.dm-per'), y = ul.scrollTop, foco = ul.contains(document.activeElement) ? document.activeElement.value : null;
      ul.innerHTML = personas().map(filaPersona).join('') || '<li class="tk-tenue">No hay pilotos activos en esta empresa.</li>'; ul.scrollTop = y; if (foco) ul.querySelector(`input[value="${foco}"]`)?.focus({ preventScroll: true });
      const r = enRuta(), t = ctx.pDet.querySelector('[data-accion=ruta]'); t.hidden = !r.length; t.textContent = r.length && r.every((x) => elegidos.has(x.id)) ? 'Quitar los que van en ruta' : `Elegir los ${r.length} en ruta`; boton();
    }
    function boton() { const b = ctx.pDet.querySelector('.dm-env'), n = elegidos.size; if (!b) return; b.disabled = enviando || !ctx.admin; b.innerHTML = `<i class="ti ti-send" aria-hidden="true"></i> ${enviando ? 'Enviando…' : n > 1 ? `Enviar a ${n} personas` : n === 1 ? `Enviar a ${esc(nomR(B, [...elegidos][0]))}` : 'Enviar mensaje'}`; b.classList.toggle('eme', prioridad === 'EMERGENCIA'); }
    function pintar() {
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c"><div class="dm-g"><form class="dm-esc" novalidate>
          <div class="dm-pri" role="radiogroup" aria-label="Prioridad">${[['EMERGENCIA', 'ti-alert-triangle', 'Emergencia', 'Pantalla roja, suena hasta que lo lea'], ['NORMAL', 'ti-message', 'Aviso', 'Suena una vez']].map(([k, i, t, d]) => `<button type="button" role="radio" aria-checked="${prioridad === k}" data-pri="${k}" class="${prioridad === k ? 'si' : ''}"><i class="ti ${i}" aria-hidden="true"></i><span><b>${t}</b><small>${d}</small></span></button>`).join('')}</div>
          <div class="dm-tit"><h3>Para</h3><button type="button" class="dm-enl" data-accion="ruta" hidden></button></div><ul class="dm-per"></ul>
          <div class="dm-tit"><h3><label for="dm-texto">Mensaje</label></h3><small class="dm-cuenta">0 de ${MAX}</small><button type="button" class="dm-voz" data-accion="dictar" aria-pressed="false"></button></div>
          <div class="dm-fra">${FRASES.map(([k, x]) => `<button type="button" data-frase="${esc(x)}" title="${esc(x)}">${esc(k)}</button>`).join('')}</div>
          <textarea id="dm-texto" name="texto" rows="3" maxlength="${MAX}" placeholder="Escribe corto y claro: el piloto puede ir manejando"></textarea>
          <p class="dm-dic" role="status"></p><p class="modal-error tk-error" role="alert"></p><button type="submit" class="boton primario-sm dm-env"></button>${ctx.admin ? (push.listo ? '' : `<p class="tk-tenue dm-n">Los avisos con el celular bloqueado aún no funcionan: ${push.script ? 'falta ejecutar el script 646' : 'falta publicar la función «avisar-pilotos» en Edge Functions'} de Supabase. Con la página abierta sí llegan.</p>`) : '<p class="tk-tenue">Solo un administrador puede enviar mensajes.</p>'}</form>
        <section class="dm-his"></section></div></div>`;
      voz = window.VOZ?.dictado(ctx.pDet.querySelector('[name=texto]'), { max: MAX, alCambiar: contar, alEstado: (on, nota) => { pintarVoz(on, nota); if (!on && cont.isConnected && !nota) ctx.pDet.querySelector('.dm-env')?.focus(); } }) || null;
      pintarVoz(false, ''); refrescar();
    }
    function pintarVoz(on, nota) {
      const b = ctx.pDet.querySelector('.dm-voz'), p = ctx.pDet.querySelector('.dm-dic'); if (!b) return;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.innerHTML = `<i class="ti ${on ? 'ti-player-stop' : 'ti-microphone'}" aria-hidden="true"></i> ${on ? 'Terminar' : 'Dictar'}`;
      p.textContent = on ? 'Escuchando… habla con claridad. Se detiene solo cuando dejas de hablar.' : nota || ''; p.classList.toggle('on', on);
    }
    function refrescar() {
      pintarPersonas(); const n = (fn) => msj.filter(fn).length, vig = (m) => !m.anulado_en, sin = n((m) => vig(m) && !m.leido_en), ll = n((m) => vig(m) && m.respuesta === 'LLÁMENME');
      kpis(ctx, [['Enviados', n(vig)], ['Sin leer', sin, sin ? 'ec-alerta' : ''], ['Leídos', n((m) => vig(m) && m.leido_en)], ['Piden llamada', ll, ll ? 'ec-alerta' : '']]);
      const h = ctx.pDet.querySelector('.dm-his'), l = h.querySelector('.dr-lista'), y = l?.scrollTop || 0; if (h.contains(document.activeElement) && document.activeElement.matches('a, button') && l) { const antes = h.dataset.huella; if (antes === JSON.stringify(msj)) return; }
      h.dataset.huella = JSON.stringify(msj);
      h.innerHTML = `<div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-lista"><table><thead><tr><th>Enviado</th><th>Para</th><th>Mensaje</th><th>Llegó</th><th>Leyó</th><th>Estado</th><th></th></tr></thead><tbody>${msj.map((m) => { const [t, c] = estadoDe(m), tel = telDe(m.rutero_id), pend = !m.anulado_en && !m.leido_en, llamar = !m.anulado_en && (pend || m.respuesta === 'LLÁMENME') && tel; return `<tr><td>${horaGt(m.enviado_en)}<small class="dm-s">${esc(m.enviado_por)}</small></td><td class="fuerte">${esc(nomR(B, m.rutero_id))}</td><td class="dm-m">${m.prioridad === 'EMERGENCIA' ? '<i class="ti ti-alert-triangle dm-rojo" title="Emergencia" aria-label="Emergencia"></i> ' : ''}${esc(m.texto)}</td><td>${hora(m.entregado_en) || '—'}</td><td>${hora(m.leido_en) || '—'}</td><td>${chip(t, c)}</td><td class="dm-acc">${llamar ? `<a class="boton secundario-sm" href="tel:+${tel}" title="Llamar al +${tel}"><i class="ti ti-phone" aria-hidden="true"></i> Llamar</a>` : ''}${pend && tel ? `<a class="boton secundario-sm" target="_blank" rel="noopener noreferrer" href="https://wa.me/${tel}?text=${encodeURIComponent(`${m.prioridad === 'EMERGENCIA' ? 'EMERGENCIA: ' : ''}${m.texto}`)}" title="Abre WhatsApp con el mensaje escrito"><i class="ti ti-brand-whatsapp" aria-hidden="true"></i> WhatsApp</a>` : ''}${pend && ctx.admin && conAviso(m.rutero_id) ? `<button type="button" class="boton secundario-sm" data-avisar="${m.id}" title="Repite la notificación en su celular"><i class="ti ti-bell-ringing" aria-hidden="true"></i> Avisar de nuevo</button>` : ''}${pend && ctx.admin ? `<button type="button" class="boton secundario-sm" data-anular="${m.id}" title="Lo quita del celular"><i class="ti ti-x" aria-hidden="true"></i> Anular</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="7" class="tk-vacio">No se han enviado mensajes en estas fechas.</td></tr>'}</tbody></table></div>`;
      const l2 = h.querySelector('.dr-lista'); l2.scrollTop = y; const g = ctx.pDet.querySelector('.dm-g'); g.style.height = innerWidth > 1100 ? `${Math.max(440, innerHeight - g.getBoundingClientRect().top - 42)}px` : '';
    }
    async function enviar(form) {
      const er = form.querySelector('.modal-error'), tx = form.elements.texto; er.textContent = ''; if (enviando) return;
      // Lo dictado se revisa antes de enviarlo: el primer clic solo termina de escuchar.
      if (voz?.activo) { await voz.detener(); if (cont.isConnected && tx.value.trim()) pintarVoz(false, 'Revisa lo que dictaste y presiona Enviar.'); return; }
      const texto = tx.value.trim();
      if (!elegidos.size) { er.textContent = 'Elige a quién le envías el mensaje.'; form.querySelector('.dm-per input')?.focus(); return; }
      if (!texto) { er.textContent = 'Escribe el mensaje o elige una frase.'; tx.focus(); return; }
      enviando = true; boton(); const ids = [...elegidos];
      try {
        const { error } = await sb.rpc('dr_mensaje_enviar', { p_localidad: ctx.sel.loc, p_ruteros: ids, p_texto: texto, p_prioridad: prioridad }); if (error) { er.textContent = /PGRST202/.test(error.code) ? FALTA : err(error); return; }
        const bloq = ids.some(conAviso) ? await avisar({ accion: 'avisar', localidad: ctx.sel.loc }) : { ok: true };
        const fuera = ids.filter((id) => conexion(id)[0] !== 'ok').length; aviso(!bloq || bloq.sin_avisar?.length ? 'Mensaje enviado, pero falló la notificación: si no lo lee, llámalo o usa «Avisar de nuevo»' : fuera ? `Mensaje enviado. ${fuera === 1 ? 'Una persona no está conectada' : `${fuera} personas no están conectadas`}: llámala${fuera === 1 ? '' : 's'} o usa WhatsApp` : 'Mensaje enviado');
        tx.value = ''; contar(); pintarVoz(false, ''); elegidos = new Set(); if (f.hasta < D.hoy()) { f.hasta = D.hoy(); const h = ctx.pFil.querySelector('[name=hasta]'); if (h) h.value = f.hasta; }
        try { await leer(); } catch (_) { /* se actualiza en segundos */ }
      } catch (e) { er.textContent = err(e); } finally { enviando = false; if (cont.isConnected) refrescar(); }
    }
    const contar = () => { ctx.pDet.querySelector('.dm-cuenta').textContent = `${ctx.pDet.querySelector('[name=texto]').value.length} de ${MAX}`; };
    const exportar = (formato) => salida(formato, { titulo: 'Mensajes a pilotos', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Mensajes', archivo: 'mensajes_pilotos', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${D.piezas.fecha(f.desde)} al ${D.piezas.fecha(f.hasta)}`],
      columnas: [col('Enviado', 'texto', 14), col('Envió', 'texto', 14), col('Para', 'texto', 24), col('Prioridad', 'texto', 12), col('Mensaje', 'texto', 44), col('Llegó', 'texto', 8), col('Leyó', 'texto', 8), col('Estado', 'texto', 20)], filas: msj.map((m) => ({ valores: [horaGt(m.enviado_en), m.enviado_por, nomR(B, m.rutero_id), m.prioridad, m.texto, hora(m.entregado_en), hora(m.leido_en), estadoDe(m)[0]] })) });
    cont.addEventListener('change', async (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return cargar(); const t = e.target;
      if (t.closest('.dm-per')) { const id = Number(t.value); if (t.checked) elegidos.add(id); else elegidos.delete(id); t.closest('label').classList.toggle('si', t.checked); return pintarPersonas(); }
      if (t.closest('.bk-filtros') && t.name in f) { f[t.name] = t.value; if (malRango(f)) return aviso('Revisa las fechas: la inicial no puede ser posterior a la final.'); conocidos = null; try { await leer(); refrescar(); } catch (x) { aviso(err(x)); } }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'texto') contar(); });
    cont.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('.dm-esc') && ctx.admin) enviar(e.target); });
    cont.addEventListener('click', async (e) => {
      const p = e.target.closest('[data-pri]'); if (p) { prioridad = p.dataset.pri; ctx.pDet.querySelectorAll('[data-pri]').forEach((b) => { b.classList.toggle('si', b === p); b.setAttribute('aria-checked', String(b === p)); }); return boton(); }
      const fr = e.target.closest('[data-frase]'); if (fr) { voz?.cancelar(); pintarVoz(false, ''); const tx = ctx.pDet.querySelector('[name=texto]'); tx.value = fr.dataset.frase; contar(); tx.focus(); return; }
      const rp = e.target.closest('[data-avisar]'); if (rp) { rp.disabled = true; const id = Number(rp.dataset.avisar), d = await avisar({ accion: 'avisar', localidad: ctx.sel.loc, mensaje: id }); aviso(d?.avisados?.includes(id) ? 'Aviso repetido en su celular' : d && !d.sin_avisar?.length ? 'Espera unos segundos antes de repetirlo' : 'No se pudo avisar: llámalo o usa WhatsApp'); rp.disabled = false; return; }
      const an = e.target.closest('[data-anular]'); if (an) { an.disabled = true; const { error } = await sb.rpc('dr_mensaje_anular', { p_id: Number(an.dataset.anular) }); aviso(error ? err(error) : 'Mensaje anulado: ya no aparece en el celular'); try { await leer(); } catch (_) { /* se actualiza en segundos */ } return refrescar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'dictar') { ctx.pDet.querySelector('.dm-esc .tk-error').textContent = ''; if (voz) return voz.alternar(); return pintarVoz(false, 'Este navegador no reconoce la voz. Usa Edge o Chrome.'); }
      if (a === 'ruta') { const r = enRuta(), todos = r.every((x) => elegidos.has(x.id)); r.forEach((x) => (todos ? elegidos.delete(x.id) : elegidos.add(x.id))); return pintarPersonas(); }
      if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
    });
    iniciar();
  };
})();
