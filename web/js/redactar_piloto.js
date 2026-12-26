// Tarjeta donde el piloto redacta un mensaje y elige a quién le llega (scripts 648 y 649). La usan su enlace personal y la pantalla «Mensajes de Pilotos».
//   const r = REDACTAR_PILOTO(elemento, { leer, enviar, cambiar, alEnviar }); r.leer(); r.editar(mensaje); r.anular(mensaje); r.cerrar();
//   leer(rutero): { ok, voz, rutero, nombre, empresa, pilotos, clientes, mensajes, personas }. personas: solo a la oficina, para elegir a nombre de quién escribe.
//   enviar({ p_destino, p_texto, p_clave, p_punto, p_urgente, p_rutero?, p_voz?… }): { ok, pilotos, telefono, cliente }. cambiar({ p_id, p_texto, p_urgente, p_anular }): { ok }.
(function () {
  const MAX = 300, ESTILO = `
    .mr { display: flex; flex-direction: column; gap: 10px; color: #0c2340; font-size: 15px; } .mr * { box-sizing: border-box; } .mr [hidden] { display: none !important; } .mr p { margin: 0; } .mr h3 { margin: 0; font-size: 16px; }
    .mr .mr-de { font-size: 13.5px; color: #55637a; } .mr .mr-para { display: flex; flex-direction: column; gap: 6px; border: 0; margin: 0; padding: 0; min-width: 0; } .mr legend, .mr .mr-rot { padding: 0; margin: 0 0 5px; font-size: 14px; font-weight: 600; }
    .mr .mr-op { display: flex; align-items: center; gap: 11px; min-height: 52px; padding: 7px 12px; border: 1px solid #b9c4d4; border-radius: 12px; background: #fff; cursor: pointer; } .mr .mr-op:has(:checked) { border-color: #1d5fc2; box-shadow: inset 0 0 0 1px #1d5fc2; background: #eef4fd; } .mr .mr-op:has(:focus-visible) { outline: 3px solid #0c2340; outline-offset: 2px; } .mr .mr-op:has(:disabled) { opacity: .55; cursor: default; }
    .mr .mr-op input, .mr .mr-urg input { flex: none; width: 19px; height: 19px; min-height: 0; margin: 0; accent-color: #1d5fc2; } .mr .mr-op b { display: block; font-size: 15px; } .mr .mr-op small { display: block; font-size: 12.5px; color: #55637a; line-height: 1.3; }
    .mr input[type=search], .mr select, .mr textarea { display: block; width: 100%; min-height: 46px; margin: 0; padding: 9px 11px; border: 1px solid #b9c4d4; border-radius: 10px; background: #fff; color: #0c2340; font: inherit; font-size: 16px; } .mr textarea { min-height: 96px; resize: vertical; } .mr input[type=search] { margin-bottom: 6px; }
    .mr .mr-tit { display: flex; align-items: center; gap: 8px; } .mr .mr-tit label { font-size: 14px; font-weight: 600; } .mr .mr-tit small { margin-left: auto; font-size: 12.5px; color: #55637a; }
    .mr button { flex: none; width: auto; min-height: 0; margin: 0; font: inherit; font-weight: 600; cursor: pointer; } .mr .mr-voz { min-height: 38px; padding: 6px 15px; border: 1px solid #1d5fc2; border-radius: 19px; background: #fff; color: #1d5fc2; font-size: 14px; } .mr .mr-voz.on { border-color: #b3261e; background: #b3261e; color: #fff; }
    .mr .mr-aud { display: flex; align-items: center; gap: 8px; } .mr .mr-aud audio { flex: 1; min-width: 0; height: 40px; } .mr .mr-lig { padding: 5px 11px; border: 1px solid #b9c4d4; border-radius: 9px; background: #fff; color: #0c2340; font-size: 13px; } .mr .mr-lig.mal { color: #8d1f1f; } .mr .mr-ult div { display: flex; gap: 7px; margin-top: 6px; } .mr .mr-ed { padding: 9px 12px; border-radius: 10px; background: #fff4dc; color: #6b4700; font-size: 14px; font-weight: 600; }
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

  window.REDACTAR_PILOTO = function (host, { leer, enviar, cambiar, alEnviar }) {
    if (!document.getElementById('mr-estilo')) { const s = nodo('style', '', ESTILO); s.id = 'mr-estilo'; document.head.append(s); }
    const n = ++serie, f = nodo('form', 'mr'); f.noValidate = true;
    f.innerHTML = `<div class="mr-como" hidden><label class="mr-rot" for="mr-p${n}" style="display:block">Piloto que envía</label><select id="mr-p${n}" name="como"></select></div><p class="mr-de"></p><p class="mr-ed" hidden></p><fieldset class="mr-para"><legend>¿A quién le escribes?</legend>
        ${['OFICINA', 'PILOTOS', 'CLIENTE'].map((k) => `<label class="mr-op"><input type="radio" name="destino" value="${k}"${k === 'OFICINA' ? ' checked' : ''}><span><b>${k === 'CLIENTE' ? 'Un cliente en específico' : DESTINO[k]}</b><small>${NOTA[k]}</small></span></label>`).join('')}</fieldset>
      <div class="mr-cli" hidden><label class="mr-rot" for="mr-c${n}" style="display:block">Cliente</label><input type="search" placeholder="Buscar cliente" aria-label="Buscar cliente" autocomplete="off"><select id="mr-c${n}"></select></div>
      <div><div class="mr-tit"><label for="mr-t${n}">Mensaje</label><small></small><button type="button" class="mr-voz" data-dictar aria-pressed="false">Dictar</button><button type="button" class="mr-voz" data-grabar aria-pressed="false" hidden>Grabar voz</button></div><textarea id="mr-t${n}" rows="3" maxlength="${MAX}" placeholder="Escribe o dicta tu mensaje" style="margin-top:6px"></textarea></div><div class="mr-aud" hidden><audio controls></audio><button type="button" class="mr-lig mal" data-quitar>Quitar</button></div>
      <label class="mr-urg"><input type="checkbox"><span>Es urgente</span></label><p class="mr-nota" role="status"></p><a class="mr-wa" target="_blank" rel="noopener noreferrer" hidden>Abrir WhatsApp y enviarlo</a><button type="submit" class="mr-env"></button><button type="button" class="mr-lig" data-cancelar hidden>Cancelar los cambios</button>
      <section class="mr-hist" hidden><h3>Mis últimos mensajes</h3><ul class="mr-ult"></ul></section>`;
    host.replaceChildren(f);
    const $ = (s) => f.querySelector(s), caja = $('textarea'), sel = $('.mr-cli select'), como = $('.mr-como select'), busca = $('input[type=search]'), nota = $('.mr-nota'), env = $('.mr-env'), wa = $('.mr-wa'), urg = $('.mr-urg input');
    let datos = null, ocupado = false, clave = null, voz = null, graba = null, audio = null, ed = null, personas = null, turno = 0;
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
      const d = destino(), u = urg.checked && d !== 'CLIENTE'; $('.mr-cli').hidden = d !== 'CLIENTE'; $('.mr-urg').hidden = d === 'CLIENTE'; env.classList.toggle('urg', u); env.disabled = ocupado || (!datos && !personas?.length); env.hidden = !wa.hidden;
      $('.mr-para').hidden = !!ed; $('[data-grabar]').hidden = !graba || !datos?.voz || d !== 'OFICINA' || !!ed; $('.mr-aud').hidden = !audio || d !== 'OFICINA' || !!ed; $('.mr-ed').hidden = $('[data-cancelar]').hidden = !ed; como.disabled = !!ed;
      if (ed) { $('.mr-ed').textContent = `Modificas el mensaje de las ${hora(ed.en).slice(-5)} · ${DESTINO[ed.destino]}`; env.textContent = ocupado ? 'Guardando…' : 'Guardar cambios'; return; }
      env.textContent = ocupado ? 'Enviando…' : d === 'CLIENTE' ? 'Preparar WhatsApp' : d === 'PILOTOS' ? `Enviar a ${datos?.pilotos === 1 ? '1 persona' : `${datos?.pilotos ?? 'los'} ${datos ? 'personas' : 'pilotos'}`}` : 'Enviar a la oficina';
    }
    const estado = (m) => (m.destino === 'OFICINA' ? (m.atendido ? `Atendido ${hora(m.atendido)}` : 'Enviado, sin atender') : m.destino === 'PILOTOS' ? `Leído por ${m.leidos} de ${m.total}` : 'Preparado para WhatsApp');
    async function recargar() {
      const mio = ++turno; let d; try { d = await leer(como.value ? Number(como.value) : null); } catch (e) { if (!datos) decir(e.message || 'No se pudo cargar. Inténtalo de nuevo.', 'mal'); return false; }
      if (mio !== turno) return !!datos;
      if (d?.personas) { personas = d.personas; const v = nodo('option', '', 'Elige el piloto…'); v.value = ''; como.replaceChildren(v, ...personas.map((p) => { const o = nodo('option', '', p.nombre); o.value = p.id; return o; })); como.value = d.ok ? d.rutero : ''; $('.mr-como').hidden = !personas.length; }
      if (!d?.ok) { datos = null; clientes(); $('.mr-hist').hidden = true; pintar(); return !!personas?.length; } datos = d; $('.mr-de').textContent = `Escribes como ${d.nombre}`; $('.mr-de').hidden = !!personas?.length;
      const p = f.querySelector('[value=PILOTOS]'); p.disabled = !d.pilotos; clientes(); pintar();
      $('.mr-hist').hidden = !d.mensajes.length; $('.mr-ult').replaceChildren(...d.mensajes.map((m) => { const li = nodo('li'); li.append(nodo('span', '', m.texto), nodo('small', '', `${hora(m.en)} · ${m.destino === 'CLIENTE' ? m.cliente : DESTINO[m.destino]}${m.urgente ? ' · urgente' : ''}${m.voz ? ` · voz ${m.voz} s` : ''}${m.editado ? ' · modificado' : ''} · ${estado(m)}`)); if (m.cambiar && cambiar) { const c = nodo('div'), b = (t, k, f2) => { const x = nodo('button', `mr-lig ${k}`, t); x.type = 'button'; x.addEventListener('click', f2); return x; }; c.append(b('Modificar', '', () => editar(m)), b('Anular', 'mal', () => anular(m))); li.append(c); } return li; })); return true;
    }
    const seg = (n2) => `${Math.floor(n2 / 60)}:${String(n2 % 60).padStart(2, '0')}`;
    function ponerAudio(a) { const el = $('audio'); if (el.src) { el.pause(); URL.revokeObjectURL(el.src); el.removeAttribute('src'); } audio = a; clave = null; if (a) el.src = URL.createObjectURL(a.blob); pintar(); }
    function pintarGraba({ grabando, seg: s, espera, aviso, audio: a }) { const b = $('[data-grabar]'); b.classList.toggle('on', grabando); b.setAttribute('aria-pressed', String(grabando)); b.textContent = grabando ? 'Terminar' : 'Grabar voz'; $('[data-dictar]').disabled = grabando; if (a) ponerAudio(a); decir(espera ? 'Permite el micrófono…' : grabando ? `Grabando ${seg(s)} de 1:00` : a ? 'Escucha tu grabación y toca Enviar.' : aviso, !grabando && aviso ? 'mal' : ''); }
    function editar(m) { voz?.cancelar(); graba?.cancelar(); ponerAudio(null); ed = m; f.elements.destino.value = m.destino; caja.value = m.texto; urg.checked = !!m.urgente; cambio(); decir(''); pintar(); f.scrollIntoView({ block: 'nearest' }); caja.focus(); }
    function soltarEd() { ed = null; caja.value = ''; urg.checked = false; cambio(); pintar(); }
    async function anular(m) {
      if (ocupado || !confirm(`¿Anular este mensaje?\n\n${m.texto}`)) return; ocupado = true; pintar();
      try { const r = await cambiar({ p_id: m.id, p_anular: true }); if (!r?.ok) throw new Error('Tu enlace ya no es válido. Pide uno nuevo a la oficina.'); if (ed?.id === m.id) soltarEd(); decir('Mensaje anulado.', 'ok'); alEnviar?.(r, 'ANULADO'); } catch (x) { decir(x.message || 'No se pudo anular. Inténtalo de nuevo.', 'mal'); } finally { ocupado = false; pintar(); recargar(); }
    }
    function pintarVoz(on, aviso) { const b = $('[data-dictar]'); $('[data-grabar]').disabled = on; b.classList.toggle('on', on); b.textContent = on ? 'Terminar' : 'Dictar'; b.setAttribute('aria-pressed', String(on)); decir(on ? 'Escuchando… se detiene solo cuando dejas de hablar.' : aviso, !on && aviso ? 'mal' : ''); }
    voz = window.VOZ?.dictado(caja, { max: MAX, alCambiar: cambio, alEstado: pintarVoz }) || null;
    graba = window.VOZ?.grabadora?.({ max: 60, alEstado: pintarGraba }) || null;
    $('[data-grabar]').addEventListener('click', () => { if (ocupado) return; if (!graba.activo && audio) ponerAudio(null); graba.alternar(); });
    $('[data-quitar]').addEventListener('click', () => { ponerAudio(null); decir(''); });
    $('[data-cancelar]').addEventListener('click', () => { voz?.cancelar(); soltarEd(); decir(''); });
    como.addEventListener('change', () => { datos = null; cambio(); decir(''); pintar(); recargar(); });
    $('[data-dictar]').addEventListener('click', () => (voz ? voz.alternar() : decir('Este navegador no reconoce la voz. Usa el micrófono de tu teclado.', 'mal')));
    f.addEventListener('input', (e) => { if (e.target === busca) return clientes(); if (e.target === caja || e.target === sel || e.target.name === 'destino' || e.target === urg) { if (graba?.activo && e.target.name === 'destino') graba.cancelar(), pintarGraba({ grabando: false, seg: 0 }); cambio(); decir(''); pintar(); } });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); if (ocupado) return; if (!datos) { if (personas?.length) { decir('Elige el piloto que envía.', 'mal'); como.focus(); } return; }
      if (graba?.activo) { await graba.detener(); return; }
      if (voz?.activo) { await voz.detener(); if (caja.value.trim()) decir('Revisa lo que dictaste y toca Enviar.'); return; }
      const d = destino(), texto = caja.value.trim(), falla = (t, el) => { decir(t, 'mal'); el.focus(); };
      if (d === 'CLIENTE' && !sel.value) return falla('Elige el cliente.', sel); const conVoz = !ed && d === 'OFICINA' && audio; if (!texto && !conVoz && !ed?.voz) return falla(d === 'OFICINA' && graba && datos.voz ? 'Escribe el mensaje o graba tu voz.' : 'Escribe el mensaje.', caja);
      ocupado = true; decir(''); wa.hidden = true; pintar(); clave = clave || crypto.randomUUID();
      try {
        if (ed) { const r = await cambiar({ p_id: ed.id, p_texto: texto, p_urgente: urg.checked }); if (!r?.ok) throw new Error('Tu enlace ya no es válido. Pide uno nuevo a la oficina.'); soltarEd(); decir('Cambios guardados.', 'ok'); alEnviar?.(r, d); recargar(); return; }
        const r = await enviar({ p_destino: d, p_texto: texto, p_clave: clave, p_punto: d === 'CLIENTE' ? Number(sel.value) : null, p_urgente: d !== 'CLIENTE' && urg.checked, ...(personas && como.value ? { p_rutero: Number(como.value) } : {}), ...(conVoz ? { p_voz: audio.base64, p_voz_tipo: audio.tipo, p_voz_seg: audio.seg } : {}) }); if (!r?.ok) throw new Error('Tu enlace ya no es válido. Pide uno nuevo a la oficina.');
        if (d === 'CLIENTE') { wa.href = `https://wa.me/${r.telefono}?text=${encodeURIComponent(`Hola, le escribe ${datos.nombre}, de ${String(datos.empresa || '').replace(/.$/, '')}. ${texto}`)}`; wa.hidden = false; decir(`Falta un paso: abre WhatsApp y toca enviar para que le llegue a ${r.cliente}.`, 'ok'); }
        else { caja.value = ''; urg.checked = false; ponerAudio(null); contar(); decir(d === 'OFICINA' ? (conVoz ? 'Mensaje de voz enviado a la oficina.' : 'Mensaje enviado a la oficina.') : `Mensaje enviado a ${r.pilotos} ${r.pilotos === 1 ? 'persona' : 'personas'}.`, 'ok'); }
        alEnviar?.(r, d); recargar();
      } catch (x) { decir(x.message || 'No se pudo enviar. Inténtalo de nuevo.', 'mal'); } finally { ocupado = false; pintar(); }
    });
    wa.addEventListener('click', () => setTimeout(() => { wa.hidden = true; pintar(); caja.value = ''; clave = null; contar(); decir('Si no lo enviaste en WhatsApp, escríbelo de nuevo.'); }, 1500));
    contar(); pintar();
    return { leer: recargar, editar, anular, get personas() { return personas; }, cerrar: () => { voz?.cancelar(); graba?.cancelar(); $('audio').pause(); }, get escribiendo() { return ocupado || !!caja.value; } };
  };
})();
