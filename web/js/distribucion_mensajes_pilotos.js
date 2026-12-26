// Distribución y Rutas · Registros › Datos operativos › Mensajes de Pilotos (script 648).
//   El piloto redacta y elige: todos los pilotos, la oficina o un cliente. La oficina los recibe aquí, los atiende y responde.
(function () {
  const { esc } = window.UI, D = window.DR, { horaGt, err, aviso, empresaDe, leerTodo, falta, col, salida, base } = D;
  const { hora, dia, EXPORTA, chip, rango, malRango, kpis, abrir, nomR } = D.piezas;
  const FALTA = 'Falta instalar el script 648 (Mensajes de Pilotos) en Supabase.', PARA = [['', 'Todos'], ['OFICINA', 'Oficina'], ['PILOTOS', 'Todos los pilotos'], ['CLIENTE', 'Clientes']];
  window.PANTALLAS['dr-mensajes-pilotos'] = function (cont) {
    const ctx = abrir(cont, 'Mensajes de Pilotos', 'ti-message-2-up', 'dm-p'), { sb } = ctx, f = { desde: D.hoy(), hasta: D.hoy(), destino: '' };
    let B = null, msj = [], copias = [], cels = [], reloj = null, turno = 0, redactar = null, escribe = false;
    const pedir = async (fn, d) => { const { data, error } = await sb.rpc(fn, d); if (error) throw new Error(error.code === 'PGRST202' ? FALTA : err(error)); return data; };
    const telDe = (id) => { const t = (cels.find((c) => c.rutero_id === id)?.telefono || B.ruteros.find((r) => r.id === id)?.telefono || '').replace(/\D/g, ''); return t.length === 8 ? `502${t}` : t; };
    const pend = (m) => m.destino === 'OFICINA' && !m.atendido_en, para = (m) => (m.destino === 'CLIENTE' ? m.cliente || 'Cliente' : m.destino === 'PILOTOS' ? 'Todos los pilotos' : 'Oficina');
    const estadoDe = (m) => { if (m.destino === 'OFICINA') return m.atendido_en ? [`Atendido ${hora(m.atendido_en)}`, 'ok'] : ['Sin atender', m.urgente ? 'mal' : 'amb']; if (m.destino === 'CLIENTE') return ['Por WhatsApp del piloto', 'gris']; const c = copias.filter((x) => x.origen_id === m.id); return [`Leído por ${c.filter((x) => x.leido_en).length} de ${c.length}`, 'azul']; };
    const vistos = () => msj.filter((m) => !f.destino || m.destino === f.destino);
    async function leer() {
      const loc = ctx.sel.loc;
      msj = await leerTodo(() => sb.from('dr_mensajes_piloto').select('*').eq('localidad_id', loc).gte('enviado_en', dia(f.desde)[0]).lt('enviado_en', dia(f.hasta)[1]).order('enviado_en', { ascending: false }).order('id', { ascending: false }));
      copias = msj.some((m) => m.destino === 'PILOTOS') ? await leerTodo(() => sb.from('dr_mensajes').select('id, origen_id, leido_en').eq('localidad_id', loc).not('origen_id', 'is', null).gte('enviado_en', dia(f.desde)[0]).lt('enviado_en', dia(f.hasta)[1]).order('id')) : [];
    }
    async function cargar() {
      clearInterval(reloj); redactar?.cerrar(); redactar = null; const mio = ++turno;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-message-2-up'); return; }
      try { B = await base(ctx); } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      ctx.filtros(`${rango(f)}<label class="campo"><span>Para</span><select name="destino">${PARA.map(([k, t]) => `<option value="${k}" ${f.destino === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label><div class="ec-kpis dr-bloq-k"></div>`, EXPORTA);
      try { await leer(); const c = await sb.from('dr_celulares').select('rutero_id, telefono').eq('localidad_id', ctx.sel.loc); cels = c.data || []; } catch (e) { return falta(ctx, e, FALTA); }
      if (mio !== turno) return;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c"><div class="dm-g"><div class="dm-esc dm-red"></div><section class="dm-his"></section></div></div>`;
      const loc = ctx.sel.loc, host = ctx.pDet.querySelector('.dm-red');
      redactar = window.REDACTAR_PILOTO(host, { leer: () => pedir('dr_mi_redactar_datos', { p_localidad: loc }), enviar: (d) => pedir('dr_mi_redactar', { p_localidad: loc, ...d }),
        alEnviar: async (r, d) => { if (d === 'PILOTOS') sb.functions.invoke('avisar-pilotos', { body: { accion: 'avisar', localidad: loc } }).catch(() => {}); try { await leer(); } catch (_) { /* se actualiza en segundos */ } if (mio === turno) refrescar(); } });
      escribe = await redactar.leer(); if (mio !== turno) return;
      if (!escribe) { redactar.cerrar(); host.innerHTML = '<p class="tk-tenue"><b>Aquí escriben los pilotos.</b><br>Tu usuario no está ligado a un piloto de esta empresa. Pueden hacerlo desde su enlace personal, o con su usuario si lo ligas en Catálogos › Pilotos y ayudantes, campo «Usuario del sistema».</p>'; }
      refrescar();
      reloj = setInterval(async () => { if (!cont.isConnected || mio !== turno) { if (!cont.isConnected) redactar?.cerrar(); return clearInterval(reloj); } if (document.hidden) return; try { await leer(); if (mio === turno && cont.isConnected) refrescar(); } catch (_) { /* se intenta de nuevo */ } }, 8000);
    }
    function refrescar() {
      const sin = msj.filter(pend).length, u = msj.filter((m) => pend(m) && m.urgente).length, n = (d) => msj.filter((m) => m.destino === d).length;
      kpis(ctx, [['A la oficina', n('OFICINA')], ['Sin atender', sin, sin ? 'ec-alerta' : ''], ['Urgentes', u, u ? 'ec-alerta' : ''], ['A pilotos y clientes', n('PILOTOS') + n('CLIENTE')]]);
      const h = ctx.pDet.querySelector('.dm-his'), y = h.querySelector('.dr-lista')?.scrollTop || 0, ls = vistos(), huella = JSON.stringify([ls, copias]); if (h.dataset.huella !== huella) {
        h.dataset.huella = huella;
        h.innerHTML = `<div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-lista"><table><thead><tr><th>Enviado</th><th>Piloto</th><th>Para</th><th>Mensaje</th><th>Estado</th><th></th></tr></thead><tbody>${ls.map((m) => { const [t, c] = estadoDe(m), tel = telDe(m.rutero_id), of = m.destino === 'OFICINA'; return `<tr><td>${horaGt(m.enviado_en)}${m.usuario ? `<small class="dm-s">${esc(m.usuario)}</small>` : ''}</td><td class="fuerte">${esc(nomR(B, m.rutero_id))}</td><td>${esc(para(m))}</td><td class="dm-m">${m.urgente ? '<i class="ti ti-alert-triangle dm-rojo" title="Urgente" aria-label="Urgente"></i> ' : ''}${esc(m.texto)}</td><td>${chip(t, c)}${m.atendido_por ? `<small class="dm-s">${esc(m.atendido_por)}</small>` : ''}</td><td class="dm-acc">${of && ctx.admin ? `<button type="button" class="boton secundario-sm" data-responder="${m.id}"><i class="ti ti-message-reply" aria-hidden="true"></i> Responder</button>` : ''}${pend(m) && ctx.admin ? `<button type="button" class="boton secundario-sm" data-atender="${m.id}"><i class="ti ti-check" aria-hidden="true"></i> Atendido</button>` : ''}${of && tel && ctx.admin ? `<a class="boton secundario-sm" href="tel:+${tel}" title="Llamar al +${tel}"><i class="ti ti-phone" aria-hidden="true"></i> Llamar</a>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="tk-vacio">Los pilotos no han enviado mensajes en estas fechas.</td></tr>'}</tbody></table></div>`;
        h.querySelector('.dr-lista').scrollTop = y;
      }
      const g = ctx.pDet.querySelector('.dm-g'); g.style.height = innerWidth > 1100 ? `${Math.max(440, innerHeight - g.getBoundingClientRect().top - 42)}px` : '';
    }
    async function atender(id) { try { await pedir('dr_mensaje_piloto_atender', { p_id: id }); await leer(); } catch (e) { aviso(e.message); return false; } if (cont.isConnected) refrescar(); return true; }
    const exportar = (formato) => salida(formato, { titulo: 'Mensajes de Pilotos', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Mensajes', archivo: 'mensajes_de_pilotos', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${D.piezas.fecha(f.desde)} al ${D.piezas.fecha(f.hasta)}`, `Para: ${PARA.find(([k]) => k === f.destino)[1]}`],
      columnas: [col('Enviado', 'texto', 14), col('Piloto', 'texto', 26), col('Para', 'texto', 26), col('Urgente', 'texto', 9), col('Mensaje', 'texto', 50), col('Estado', 'texto', 22), col('Atendió', 'texto', 14)], filas: vistos().map((m) => ({ valores: [horaGt(m.enviado_en), nomR(B, m.rutero_id), para(m), m.urgente ? 'Sí' : '', m.texto, estadoDe(m)[0], m.atendido_por || ''] })) });
    cont.addEventListener('change', async (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return cargar(); const t = e.target; if (!t.closest('.bk-filtros') || !(t.name in f)) return;
      f[t.name] = t.value; if (malRango(f)) return aviso('Revisa las fechas: la inicial no puede ser posterior a la final.'); try { if (t.name !== 'destino') await leer(); refrescar(); } catch (x) { aviso(err(x)); }
    });
    cont.addEventListener('click', async (e) => {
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
    d.innerHTML = `<div><b>${m.urgente ? 'Urgente · ' : ''}${esc(m.dr_ruteros?.nombre || 'Piloto')}</b><small>${esc(m.localidades?.nombre_comercial || '')} · ${hora(m.enviado_en)}</small><p>${esc(m.texto)}</p></div><footer><button type="button" class="boton primario-sm" data-ver>Ver mensajes</button><button type="button" class="boton secundario-sm" data-no>Cerrar</button></footer>`;
    d.addEventListener('click', (e) => { if (e.target.closest('[data-ver]')) { location.hash = '#/distribucion/dr-mensajes-pilotos'; caja.replaceChildren(); } else if (e.target.closest('[data-no]')) d.remove(); });
    caja.prepend(d); while (caja.children.length > 3) caja.lastChild.remove(); if (!m.urgente) setTimeout(() => d.remove(), 60000);
  }
  async function revisar() {
    const F = window.FIN, p = F.perfil?.(), id = p?.activo && F.puedeEditarCatalogos?.() ? p.id : null;
    if (id !== quien) { quien = id; espera = 0; caja?.replaceChildren(); try { visto = Number(localStorage.getItem(CLAVE)) || 0; } catch (_) { visto = 0; } }
    if (!id || document.hidden || Date.now() < espera) return; espera = Date.now() + 20000;
    const { data, error } = await F.sb.from('dr_mensajes_piloto').select('id, localidad_id, destino, texto, urgente, usuario, enviado_en, dr_ruteros(nombre), localidades(nombre_comercial)').in('destino', ['OFICINA', 'PILOTOS']).is('atendido_en', null).gt('enviado_en', new Date(Date.now() - 12 * 36e5).toISOString()).order('id', { ascending: false }).limit(30);
    if (error) { espera = Date.now() + (/dr_mensajes_piloto/.test(error.message || '') ? 36e5 : 60000); return; } if (quien !== id) return;
    const es = F.empresas?.(), mios = (data || []).filter((m) => !es || es.some((x) => String(x?.id ?? x) === String(m.localidad_id)));
    const nuevos = mios.filter((m) => m.destino === 'OFICINA' && m.id > visto).reverse(); if (nuevos.length) { visto = nuevos.at(-1).id; guardar(); nuevos.forEach(tarjeta); window.MENSAJES_PILOTO?.sonar?.(nuevos.some((m) => m.urgente)); }
    // El enlace personal no puede pedir la notificación con el celular bloqueado: la pide la oficina que esté conectada.
    const p2 = mios.filter((m) => m.destino === 'PILOTOS' && !m.usuario && m.id > puente && Date.now() - new Date(m.enviado_en) < 9e5); if (p2.length) { puente = p2[0].id; [...new Set(p2.map((m) => m.localidad_id))].forEach((l) => F.sb.functions.invoke('avisar-pilotos', { body: { accion: 'avisar', localidad: l } }).catch(() => {})); }
  }
  if (window.FIN?.perfil) setInterval(() => { revisar().catch(() => {}); }, 3000);
})();
