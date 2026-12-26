// Tarjeta donde el piloto redacta un mensaje y elige a quién le llega (script 648). La usan su enlace personal y la pantalla «Mensajes de Pilotos».
//   const r = REDACTAR_PILOTO(elemento, { leer, enviar, alEnviar }); r.leer(); r.cerrar();
//   leer(): { ok, nombre, empresa, pilotos, clientes, mensajes }. enviar({ p_destino, p_texto, p_clave, p_punto, p_urgente }): { ok, pilotos, telefono, cliente }.
(function () {
  const MAX = 300, ESTILO = `
    .mr { display: flex; flex-direction: column; gap: 10px; color: #0c2340; font-size: 15px; } .mr * { box-sizing: border-box; } .mr [hidden] { display: none !important; } .mr p { margin: 0; } .mr h3 { margin: 0; font-size: 16px; }
    .mr .mr-de { font-size: 13.5px; color: #55637a; } .mr .mr-para { display: flex; flex-direction: column; gap: 6px; border: 0; margin: 0; padding: 0; min-width: 0; } .mr legend, .mr .mr-rot { padding: 0; margin: 0 0 5px; font-size: 14px; font-weight: 600; }
    .mr .mr-op { display: flex; align-items: center; gap: 11px; min-height: 52px; padding: 7px 12px; border: 1px solid #b9c4d4; border-radius: 12px; background: #fff; cursor: pointer; } .mr .mr-op:has(:checked) { border-color: #1d5fc2; box-shadow: inset 0 0 0 1px #1d5fc2; background: #eef4fd; } .mr .mr-op:has(:focus-visible) { outline: 3px solid #0c2340; outline-offset: 2px; } .mr .mr-op:has(:disabled) { opacity: .55; cursor: default; }
    .mr .mr-op input, .mr .mr-urg input { flex: none; width: 19px; height: 19px; min-height: 0; margin: 0; accent-color: #1d5fc2; } .mr .mr-op b { display: block; font-size: 15px; } .mr .mr-op small { display: block; font-size: 12.5px; color: #55637a; line-height: 1.3; }
    .mr input[type=search], .mr select, .mr textarea { display: block; width: 100%; min-height: 46px; margin: 0; padding: 9px 11px; border: 1px solid #b9c4d4; border-radius: 10px; background: #fff; color: #0c2340; font: inherit; font-size: 16px; } .mr textarea { min-height: 96px; resize: vertical; } .mr input[type=search] { margin-bottom: 6px; }
    .mr .mr-tit { display: flex; align-items: center; gap: 10px; } .mr .mr-tit label { font-size: 14px; font-weight: 600; } .mr .mr-tit small { margin-left: auto; font-size: 12.5px; color: #55637a; }
    .mr button { flex: none; width: auto; min-height: 0; margin: 0; font: inherit; font-weight: 600; cursor: pointer; } .mr .mr-voz { min-height: 38px; padding: 6px 15px; border: 1px solid #1d5fc2; border-radius: 19px; background: #fff; color: #1d5fc2; font-size: 14px; } .mr .mr-voz.on { border-color: #b3261e; background: #b3261e; color: #fff; }
    .mr .mr-urg { display: flex; align-items: center; gap: 10px; min-height: 36px; font-size: 14.5px; cursor: pointer; } .mr .mr-env { width: 100%; min-height: 52px; padding: 10px; border: 0; border-radius: 14px; background: #1d5fc2; color: #fff; font-size: 16.5px; } .mr .mr-env.urg { background: #b3261e; } .mr .mr-env:disabled { opacity: .6; cursor: wait; }
    .mr .mr-nota { font-size: 14px; color: #55637a; } .mr .mr-nota:empty { display: none; } .mr .mr-nota.mal { color: #8d1f1f; font-weight: 600; } .mr .mr-nota.ok { padding: 10px 12px; border-radius: 10px; background: #e3f5ed; color: #14573f; font-weight: 600; }
    .mr a.mr-wa { display: block; padding: 14px; border-radius: 14px; background: #147a43; color: #fff; font-size: 16.5px; font-weight: 600; text-align: center; text-decoration: none; }
    .mr .mr-ult { margin: 0; padding: 0; list-style: none; } .mr .mr-ult li { display: block; padding: 8px 0; border-top: 1px solid #d9e0ea; font-size: 14px; overflow-wrap: anywhere; } .mr .mr-ult small { display: block; font-size: 12.5px; color: #55637a; }`;
  const nodo = (t, cls, texto) => { const e = document.createElement(t); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; };
  const hora = (v) => new Date(v).toLocaleString('es-GT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Guatemala' }).replace(',', '');
  const normal = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const DESTINO = { PILOTOS: 'Todos los pilotos', OFICINA: 'Oficina administrativa', CLIENTE: 'Cliente' };
  const NOTA = { OFICINA: 'Le llega a la oficina en el sistema.', PILOTOS: 'Aparece en el celular de cada piloto y ayudante.', CLIENTE: 'Se envía por WhatsApp desde tu celular.' };
  let serie = 0;

  window.REDACTAR_PILOTO = function (host, { leer, enviar, alEnviar }) {
    if (!document.getElementById('mr-estilo')) { const s = nodo('style', '', ESTILO); s.id = 'mr-estilo'; document.head.append(s); }
    const n = ++serie, f = nodo('form', 'mr'); f.noValidate = true;
    f.innerHTML = `<p class="mr-de"></p><fieldset class="mr-para"><legend>¿A quién le escribes?</legend>
        ${['OFICINA', 'PILOTOS', 'CLIENTE'].map((k) => `<label class="mr-op"><input type="radio" name="destino" value="${k}"${k === 'OFICINA' ? ' checked' : ''}><span><b>${k === 'CLIENTE' ? 'Un cliente en específico' : DESTINO[k]}</b><small>${NOTA[k]}</small></span></label>`).join('')}</fieldset>
      <div class="mr-cli" hidden><label class="mr-rot" for="mr-c${n}" style="display:block">Cliente</label><input type="search" placeholder="Buscar cliente" aria-label="Buscar cliente" autocomplete="off"><select id="mr-c${n}"></select></div>
      <div><div class="mr-tit"><label for="mr-t${n}">Mensaje</label><small></small><button type="button" class="mr-voz" aria-pressed="false">Dictar</button></div><textarea id="mr-t${n}" rows="3" maxlength="${MAX}" placeholder="Escribe o dicta tu mensaje" style="margin-top:6px"></textarea></div>
      <label class="mr-urg"><input type="checkbox"><span>Es urgente</span></label><p class="mr-nota" role="status"></p><a class="mr-wa" target="_blank" rel="noopener noreferrer" hidden>Abrir WhatsApp y enviarlo</a><button type="submit" class="mr-env"></button>
      <section class="mr-hist" hidden><h3>Mis últimos mensajes</h3><ul class="mr-ult"></ul></section>`;
    host.replaceChildren(f);
    const $ = (s) => f.querySelector(s), caja = $('textarea'), sel = $('select'), busca = $('input[type=search]'), nota = $('.mr-nota'), env = $('.mr-env'), wa = $('.mr-wa'), urg = $('.mr-urg input');
    let datos = null, ocupado = false, clave = null, voz = null;
    const destino = () => f.elements.destino.value;
    const decir = (t, cls = '') => { nota.className = `mr-nota ${cls}`; nota.textContent = t || ''; };
    const contar = () => { $('.mr-tit small').textContent = `${caja.value.length} de ${MAX}`; };
    // Si cambia algo, es otro mensaje; si solo se reintenta, el servidor reconoce la clave y no lo duplica.
    const cambio = () => { clave = null; wa.hidden = true; contar(); };
    function clientes() {
      const antes = sel.value, q = normal(busca.value.trim()), cs = (datos?.clientes || []).filter((c) => !q || normal(c.nombre).includes(q)), op = (c) => { const o = nodo('option', '', `${c.nombre}${c.tel ? '' : ' (sin teléfono)'}`); o.value = c.id; o.disabled = !c.tel; return o; };
      const grupo = (t, l) => { if (!l.length) return []; const g = nodo('optgroup'); g.label = t; g.append(...l.map(op)); return [g]; }, v = nodo('option', '', cs.length ? 'Elige el cliente…' : q ? 'Ninguno con ese nombre' : 'No tienes clientes en tu viaje de hoy'); v.value = '';
      sel.replaceChildren(v, ...grupo('En tu viaje', cs.filter((c) => c.ruta)), ...grupo('Otros clientes', cs.filter((c) => !c.ruta)));
      const con = cs.filter((c) => c.tel); sel.value = con.some((c) => String(c.id) === antes) ? antes : q && con.length === 1 ? String(con[0].id) : ''; busca.hidden = (datos?.clientes || []).length < 9;
    }
    function pintar() {
      const d = destino(), u = urg.checked && d !== 'CLIENTE'; $('.mr-cli').hidden = d !== 'CLIENTE'; $('.mr-urg').hidden = d === 'CLIENTE'; env.classList.toggle('urg', u); env.disabled = ocupado || !datos; env.hidden = !wa.hidden;
      env.textContent = ocupado ? 'Enviando…' : d === 'CLIENTE' ? 'Preparar WhatsApp' : d === 'PILOTOS' ? `Enviar a ${datos?.pilotos === 1 ? '1 persona' : `${datos?.pilotos ?? 'los'} ${datos ? 'personas' : 'pilotos'}`}` : 'Enviar a la oficina';
    }
    const estado = (m) => (m.destino === 'OFICINA' ? (m.atendido ? `Atendido ${hora(m.atendido)}` : 'Enviado, sin atender') : m.destino === 'PILOTOS' ? `Leído por ${m.leidos} de ${m.total}` : 'Preparado para WhatsApp');
    async function recargar() {
      let d; try { d = await leer(); } catch (e) { if (!datos) decir(e.message || 'No se pudo cargar. Inténtalo de nuevo.', 'mal'); return false; }
      if (!d?.ok) { datos = null; pintar(); return false; } datos = d; $('.mr-de').textContent = `Escribes como ${d.nombre}`;
      const p = f.querySelector('[value=PILOTOS]'); p.disabled = !d.pilotos; clientes(); pintar();
      $('.mr-hist').hidden = !d.mensajes.length; $('.mr-ult').replaceChildren(...d.mensajes.map((m) => { const li = nodo('li'); li.append(nodo('span', '', m.texto), nodo('small', '', `${hora(m.en)} · ${m.destino === 'CLIENTE' ? m.cliente : DESTINO[m.destino]}${m.urgente ? ' · urgente' : ''} · ${estado(m)}`)); return li; })); return true;
    }
    function pintarVoz(on, aviso) { const b = $('.mr-voz'); b.classList.toggle('on', on); b.textContent = on ? 'Terminar' : 'Dictar'; b.setAttribute('aria-pressed', String(on)); decir(on ? 'Escuchando… se detiene solo cuando dejas de hablar.' : aviso, !on && aviso ? 'mal' : ''); }
    voz = window.VOZ?.dictado(caja, { max: MAX, alCambiar: cambio, alEstado: pintarVoz }) || null;
    $('.mr-voz').addEventListener('click', () => (voz ? voz.alternar() : decir('Este navegador no reconoce la voz. Usa el micrófono de tu teclado.', 'mal')));
    f.addEventListener('input', (e) => { if (e.target === busca) return clientes(); if (e.target === caja || e.target === sel || e.target.name === 'destino' || e.target === urg) { cambio(); decir(''); pintar(); } });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); if (ocupado || !datos) return;
      if (voz?.activo) { await voz.detener(); if (caja.value.trim()) decir('Revisa lo que dictaste y toca Enviar.'); return; }
      const d = destino(), texto = caja.value.trim(), falla = (t, el) => { decir(t, 'mal'); el.focus(); };
      if (d === 'CLIENTE' && !sel.value) return falla('Elige el cliente.', sel); if (!texto) return falla('Escribe el mensaje.', caja);
      ocupado = true; decir(''); wa.hidden = true; pintar(); clave = clave || crypto.randomUUID();
      try {
        const r = await enviar({ p_destino: d, p_texto: texto, p_clave: clave, p_punto: d === 'CLIENTE' ? Number(sel.value) : null, p_urgente: d !== 'CLIENTE' && urg.checked }); if (!r?.ok) throw new Error('Tu enlace ya no es válido. Pide uno nuevo a la oficina.');
        if (d === 'CLIENTE') { wa.href = `https://wa.me/${r.telefono}?text=${encodeURIComponent(`Hola, le escribe ${datos.nombre}, de ${String(datos.empresa || '').replace(/.$/, '')}. ${texto}`)}`; wa.hidden = false; decir(`Falta un paso: abre WhatsApp y toca enviar para que le llegue a ${r.cliente}.`, 'ok'); }
        else { caja.value = ''; urg.checked = false; clave = null; contar(); decir(d === 'OFICINA' ? 'Mensaje enviado a la oficina.' : `Mensaje enviado a ${r.pilotos} ${r.pilotos === 1 ? 'persona' : 'personas'}.`, 'ok'); }
        alEnviar?.(r, d); recargar();
      } catch (x) { decir(x.message || 'No se pudo enviar. Inténtalo de nuevo.', 'mal'); } finally { ocupado = false; pintar(); }
    });
    wa.addEventListener('click', () => setTimeout(() => { wa.hidden = true; pintar(); caja.value = ''; clave = null; contar(); decir('Si no lo enviaste en WhatsApp, escríbelo de nuevo.'); }, 1500));
    contar(); pintar();
    return { leer: recargar, cerrar: () => voz?.cancelar(), get escribiendo() { return ocupado || !!caja.value; } };
  };
})();
