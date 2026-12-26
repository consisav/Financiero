// Distribución y Rutas · Registros › Datos operativos › Mensajes de Pilotos (scripts 648 y 649).
//   El piloto redacta y elige: todos los pilotos, la oficina o un cliente. La oficina los recibe aquí, los atiende y responde; un administrador
//   también escribe a nombre del piloto que elija. Quien lo escribió lo modifica o anula mientras siga sin atender o sin leer.
(function () {
  const { esc } = window.UI, D = window.DR, { horaGt, err, aviso, empresaDe, leerTodo, falta, col, salida, base } = D;
  const { hora, dia, EXPORTA, chip, rango, malRango, kpis, abrir, nomR } = D.piezas;
  const FALTA = 'Falta instalar los scripts 648 y 649 (Mensajes de Pilotos) en Supabase.', PARA = [['', 'Todos'], ['OFICINA', 'Oficina'], ['PILOTOS', 'Todos los pilotos'], ['CLIENTE', 'Clientes']];
  window.PANTALLAS['dr-mensajes-pilotos'] = function (cont) {
    const ctx = abrir(cont, 'Mensajes de Pilotos', 'ti-message-2-up', 'dm-p'), { sb } = ctx, f = { desde: D.hoy(), hasta: D.hoy(), destino: '' };
    let B = null, msj = [], copias = [], cels = [], reloj = null, turno = 0, redactar = null, escribe = false, son = null;
    const pedir = async (fn, d) => { const { data, error } = await sb.rpc(fn, d); if (error) throw new Error(error.code === 'PGRST202' ? FALTA : err(error)); return data; };
    const telDe = (id) => { const t = (cels.find((c) => c.rutero_id === id)?.telefono || B.ruteros.find((r) => r.id === id)?.telefono || '').replace(/\D/g, ''); return t.length === 8 ? `502${t}` : t; };
    const yo = () => window.FIN.perfil?.() || {}, mio = (m) => (m.usuario && m.usuario === String(yo().usuario || '').toUpperCase()) || (yo().id && B.ruteros.some((r) => r.id === m.rutero_id && r.perfil_id === yo().id));
    const cambiable = (m) => escribe && !m.anulado_en && mio(m) && (m.destino === 'OFICINA' ? !m.atendido_en : m.destino === 'PILOTOS' && !copias.some((c) => c.origen_id === m.id && c.leido_en));
    const callar = () => { son?.el.pause(); son = null; };
    async function oir(id) {
      if (son?.id === id) { callar(); return refrescar(); } callar(); const x = { id, el: new Audio() }; son = x; refrescar();
      try { const d = await pedir('dr_mensaje_piloto_voz', { p_id: id }); if (son !== x) return; if (!d) throw new Error('No se encontró la grabación.'); x.el.src = `data:${d.tipo};base64,${d.datos}`; x.el.onended = () => { if (son === x) { son = null; if (cont.isConnected) refrescar(); } }; await x.el.play(); }
      catch (e) { if (son !== x) return; son = null; aviso(e.name === 'NotSupportedError' ? 'Este navegador no puede reproducir esa grabación. Ábrela en Edge o Chrome.' : e.message); refrescar(); }
    }
    const pend = (m) => m.destino === 'OFICINA' && !m.atendido_en && !m.anulado_en, para = (m) => (m.destino === 'CLIENTE' ? m.cliente || 'Cliente' : m.destino === 'PILOTOS' ? 'Todos los pilotos' : 'Oficina');
    const estadoDe = (m) => { if (m.anulado_en) return ['Anulado', 'gris']; if (m.destino === 'OFICINA') return m.atendido_en ? [`Atendido ${hora(m.atendido_en)}`, 'ok'] : ['Sin atender', m.urgente ? 'mal' : 'amb']; if (m.destino === 'CLIENTE') return ['Por WhatsApp del piloto', 'gris']; const c = copias.filter((x) => x.origen_id === m.id); return [`Leído por ${c.filter((x) => x.leido_en).length} de ${c.length}`, 'azul']; };
    const vistos = () => msj.filter((m) => !f.destino || m.destino === f.destino);
    async function leer() {
      const loc = ctx.sel.loc;
      msj = await leerTodo(() => sb.from('dr_mensajes_piloto').select('*').eq('localidad_id', loc).gte('enviado_en', dia(f.desde)[0]).lt('enviado_en', dia(f.hasta)[1]).order('enviado_en', { ascending: false }).order('id', { ascending: false }));
      copias = msj.some((m) => m.destino === 'PILOTOS') ? await leerTodo(() => sb.from('dr_mensajes').select('id, origen_id, leido_en').eq('localidad_id', loc).not('origen_id', 'is', null).gte('enviado_en', dia(f.desde)[0]).lt('enviado_en', dia(f.hasta)[1]).order('id')) : [];
    }
    async function cargar() {
      clearInterval(reloj); callar(); redactar?.cerrar(); redactar = null; escribe = false; const mio = ++turno;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-message-2-up'); return; }
      try { B = await base(ctx); } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      ctx.filtros(`${rango(f)}<label class="campo"><span>Para</span><select name="destino">${PARA.map(([k, t]) => `<option value="${k}" ${f.destino === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label><div class="ec-kpis dr-bloq-k"></div>`, EXPORTA);
      try { await leer(); const c = await sb.from('dr_celulares').select('rutero_id, telefono').eq('localidad_id', ctx.sel.loc); cels = c.data || []; } catch (e) { return falta(ctx, e, FALTA); }
      if (mio !== turno) return;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c"><div class="dm-g"><div class="dm-esc dm-red"></div><section class="dm-his"></section></div></div>`;
      const loc = ctx.sel.loc, host = ctx.pDet.querySelector('.dm-red');
      redactar = window.REDACTAR_PILOTO(host, { leer: (r) => pedir('dr_mi_redactar_datos', { p_localidad: loc, ...(r ? { p_rutero: r } : {}) }), enviar: (d) => pedir('dr_mi_redactar', { p_localidad: loc, ...d }), cambiar: (d) => pedir('dr_mi_cambiar', d),
        alEnviar: async (r, d) => { if (d === 'PILOTOS') sb.functions.invoke('avisar-pilotos', { body: { accion: 'avisar', localidad: loc } }).catch(() => {}); try { await leer(); } catch (_) { /* se actualiza en segundos */ } if (mio === turno) refrescar(); } });
      escribe = await redactar.leer(); if (mio !== turno) return;
      if (!escribe) { const sinP = !!redactar.personas; redactar.cerrar(); host.innerHTML = `<p class="tk-tenue">${sinP ? '<b>Esta empresa no tiene pilotos activos.</b><br>Registra al menos uno en <a href="#/distribucion/dr-ruteros">Catálogos › Ruteros y pilotos</a> para escribir a su nombre.' : ctx.admin ? `<b>Falta un paso para escribir desde aquí.</b><br>${esc(FALTA)}` : '<b>Aquí escriben los pilotos.</b><br>Tu usuario no está ligado a un piloto de esta empresa. Pide a un administrador que lo ligue en Catálogos › Ruteros y pilotos, campo «Usuario del sistema».'}</p>`; }
      refrescar();
      reloj = setInterval(async () => { if (!cont.isConnected || mio !== turno) { if (!cont.isConnected) { redactar?.cerrar(); callar(); } return clearInterval(reloj); } if (document.hidden) return; try { await leer(); if (mio === turno && cont.isConnected) refrescar(); } catch (_) { /* se intenta de nuevo */ } }, 8000);
    }
    function refrescar() {
      const sin = msj.filter(pend).length, u = msj.filter((m) => pend(m) && m.urgente).length, n = (d) => msj.filter((m) => m.destino === d).length;
      kpis(ctx, [['A la oficina', n('OFICINA')], ['Sin atender', sin, sin ? 'ec-alerta' : ''], ['Urgentes', u, u ? 'ec-alerta' : ''], ['A pilotos y clientes', n('PILOTOS') + n('CLIENTE')]]);
      const h = ctx.pDet.querySelector('.dm-his'), y = h.querySelector('.dr-lista')?.scrollTop || 0, ls = vistos(), huella = JSON.stringify([ls, copias, son?.id, escribe]); if (h.dataset.huella !== huella) {
        h.dataset.huella = huella;
        h.innerHTML = `<div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-lista"><table><thead><tr><th>Enviado</th><th>Piloto</th><th>Para</th><th>Mensaje</th><th>Estado</th><th></th></tr></thead><tbody>${ls.map((m) => { const [t, c] = estadoDe(m), tel = telDe(m.rutero_id), of = m.destino === 'OFICINA'; return `<tr${m.anulado_en ? ' class="dm-anu"' : ''}><td>${horaGt(m.enviado_en)}${m.usuario ? `<small class="dm-s">${esc(m.usuario)}</small>` : ''}</td><td class="fuerte">${esc(nomR(B, m.rutero_id))}</td><td>${esc(para(m))}</td><td class="dm-m">${m.urgente ? '<i class="ti ti-alert-triangle dm-rojo" title="Urgente" aria-label="Urgente"></i> ' : ''}${m.voz_seg ? `<button type="button" class="boton secundario-sm dm-voz" data-oir="${m.id}"><i class="ti ti-player-${son?.id === m.id ? 'stop' : 'play'}" aria-hidden="true"></i> ${son?.id === m.id ? 'Detener' : 'Escuchar'} · ${m.voz_seg} s</button>${m.texto === 'Mensaje de voz' ? '' : ` ${esc(m.texto)}`}` : esc(m.texto)}${m.editado_en ? '<small class="dm-s">Modificado</small>' : ''}</td><td>${chip(t, c)}${m.atendido_por || m.anulado_por ? `<small class="dm-s">${esc(m.anulado_por || m.atendido_por)}</small>` : ''}</td><td class="dm-acc">${cambiable(m) ? `<button type="button" class="boton secundario-sm" data-editar="${m.id}"><i class="ti ti-pencil" aria-hidden="true"></i> Modificar</button><button type="button" class="boton secundario-sm" data-anular="${m.id}"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>` : ''}${of && !m.anulado_en && ctx.admin ? `<button type="button" class="boton secundario-sm" data-responder="${m.id}"><i class="ti ti-message-reply" aria-hidden="true"></i> Responder</button>` : ''}${pend(m) && ctx.admin ? `<button type="button" class="boton secundario-sm" data-atender="${m.id}"><i class="ti ti-check" aria-hidden="true"></i> Atendido</button>` : ''}${of && tel && !m.anulado_en && ctx.admin ? `<a class="boton secundario-sm" href="tel:+${tel}" title="Llamar al +${tel}"><i class="ti ti-phone" aria-hidden="true"></i> Llamar</a>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="tk-vacio">Los pilotos no han enviado mensajes en estas fechas.</td></tr>'}</tbody></table></div>`;
        h.querySelector('.dr-lista').scrollTop = y;
      }
      const g = ctx.pDet.querySelector('.dm-g'); g.style.height = innerWidth > 1100 ? `${Math.max(440, innerHeight - g.getBoundingClientRect().top - 42)}px` : '';
    }
    async function atender(id) { try { await pedir('dr_mensaje_piloto_atender', { p_id: id }); await leer(); } catch (e) { aviso(e.message); return false; } if (cont.isConnected) refrescar(); return true; }
    const exportar = (formato) => salida(formato, { titulo: 'Mensajes de Pilotos', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Mensajes', archivo: 'mensajes_de_pilotos', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${D.piezas.fecha(f.desde)} al ${D.piezas.fecha(f.hasta)}`, `Para: ${PARA.find(([k]) => k === f.destino)[1]}`],
      columnas: [col('Enviado', 'texto', 14), col('Piloto', 'texto', 26), col('Para', 'texto', 26), col('Urgente', 'texto', 9), col('Mensaje', 'texto', 50), col('Estado', 'texto', 22), col('Atendió', 'texto', 14)], filas: vistos().map((m) => ({ valores: [horaGt(m.enviado_en), nomR(B, m.rutero_id), para(m), m.urgente ? 'Sí' : '', m.voz_seg ? `Voz ${m.voz_seg} s${m.texto === 'Mensaje de voz' ? '' : `: ${m.texto}`}` : m.texto, estadoDe(m)[0], m.anulado_por || m.atendido_por || ''] })) });
    cont.addEventListener('change', async (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return cargar(); const t = e.target; if (!t.closest('.bk-filtros') || !(t.name in f)) return;
      f[t.name] = t.value; if (malRango(f)) return aviso('Revisa las fechas: la inicial no puede ser posterior a la final.'); try { if (t.name !== 'destino') await leer(); refrescar(); } catch (x) { aviso(err(x)); }
    });
    cont.addEventListener('click', async (e) => {
      const oi = e.target.closest('[data-oir]'); if (oi) return oir(Number(oi.dataset.oir));
      const mo = e.target.closest('[data-editar], [data-anular]'); if (mo) { const m = msj.find((x) => x.id === Number(mo.dataset.editar || mo.dataset.anular)); if (!m || !redactar) return; const d = { id: m.id, en: m.enviado_en, destino: m.destino, texto: m.texto, urgente: m.urgente, voz: m.voz_seg }; return mo.dataset.editar ? redactar.editar(d) : redactar.anular(d); }
      const at = e.target.closest('[data-atender]'); if (at) { at.disabled = true; if (!(await atender(Number(at.dataset.atender)))) at.disabled = false; return; }
      const re = e.target.closest('[data-responder]'); if (re) { const m = msj.find((x) => x.id === Number(re.dataset.responder)); if (!m) return; re.disabled = true; if (pend(m) && !(await atender(m.id))) { re.disabled = false; return; } try { sessionStorage.setItem('dm-para', JSON.stringify({ loc: m.localidad_id, id: m.rutero_id })); } catch (_) { /* sin memoria: se elige a mano */ } location.hash = '#/distribucion/dr-mensajes'; return; }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'pdf' || a === 'excel') exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
    });
    (async () => { if (await ctx.cargarBase()) await cargar(); })();
  };

  // ---------- Aviso a la oficina en cualquier pantalla del sistema ----------
  // Solo a quien puede atenderlos. Cada mensaje se muestra una vez por computadora.
  const CLAVE = 'dr-mp-visto'; let quien = null, visto = 0, espera = 0, caja = null, puente = 0;
  const guardar = () => { try { localStorage.setItem(CLAVE, String(visto)); } catch (_) { /* sin memoria */ } };
  function tarjeta(m) {
    if (!caja?.isConnected) { caja = document.createElement('div'); caja.className = 'dm-avisos'; caja.setAttribute('role', 'region'); caja.setAttribute('aria-label', 'Mensajes de pilotos'); caja.setAttribute('aria-live', 'assertive'); document.body.append(caja); }
    const d = document.createElement('div'); d.className = `dm-aviso${m.urgente ? ' urg' : ''}`;
    d.innerHTML = `<div><b>${m.urgente ? 'Urgente · ' : ''}${esc(m.dr_ruteros?.nombre || 'Piloto')}</b><small>${esc(m.localidades?.nombre_comercial || '')} · ${hora(m.enviado_en)}</small><p>${m.voz_seg ? `<i class="ti ti-microphone" aria-hidden="true"></i> ${m.voz_seg} s · ` : ''}${esc(m.texto)}</p></div><footer><button type="button" class="boton primario-sm" data-ver>Ver mensajes</button><button type="button" class="boton secundario-sm" data-no>Cerrar</button></footer>`;
    d.addEventListener('click', (e) => { if (e.target.closest('[data-ver]')) { location.hash = '#/distribucion/dr-mensajes-pilotos'; caja.replaceChildren(); } else if (e.target.closest('[data-no]')) d.remove(); });
    caja.prepend(d); while (caja.children.length > 3) caja.lastChild.remove(); if (!m.urgente) setTimeout(() => d.remove(), 60000);
  }
  async function revisar() {
    const F = window.FIN, p = F.perfil?.(), id = p?.activo && F.puedeEditarCatalogos?.() ? p.id : null;
    if (id !== quien) { quien = id; espera = 0; caja?.replaceChildren(); try { visto = Number(localStorage.getItem(CLAVE)) || 0; } catch (_) { visto = 0; } }
    if (!id || document.hidden || Date.now() < espera) return; espera = Date.now() + 20000;
    const { data, error } = await F.sb.from('dr_mensajes_piloto').select('*, dr_ruteros(nombre), localidades(nombre_comercial)').in('destino', ['OFICINA', 'PILOTOS']).is('atendido_en', null).gt('enviado_en', new Date(Date.now() - 12 * 36e5).toISOString()).order('id', { ascending: false }).limit(30);
    if (error) { espera = Date.now() + (/dr_mensajes_piloto/.test(error.message || '') ? 36e5 : 60000); return; } if (quien !== id) return;
    const es = F.empresas?.(), mios = (data || []).filter((m) => !m.anulado_en).filter((m) => !es || es.some((x) => String(x?.id ?? x) === String(m.localidad_id)));
    const nuevos = mios.filter((m) => m.destino === 'OFICINA' && m.usuario !== String(p.usuario || '').toUpperCase() && m.id > visto).reverse(); if (nuevos.length) { visto = nuevos.at(-1).id; guardar(); nuevos.forEach(tarjeta); window.MENSAJES_PILOTO?.sonar?.(nuevos.some((m) => m.urgente)); }
    // El enlace personal no puede pedir la notificación con el celular bloqueado: la pide la oficina que esté conectada.
    const p2 = mios.filter((m) => m.destino === 'PILOTOS' && !m.usuario && m.id > puente && Date.now() - new Date(m.enviado_en) < 9e5); if (p2.length) { puente = p2[0].id; [...new Set(p2.map((m) => m.localidad_id))].forEach((l) => F.sb.functions.invoke('avisar-pilotos', { body: { accion: 'avisar', localidad: l } }).catch(() => {})); }
  }
  if (window.FIN?.perfil) setInterval(() => { revisar().catch(() => {}); }, 3000);
})();
