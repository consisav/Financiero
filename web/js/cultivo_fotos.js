// Administración de Cultivos › Fotografías por fase y lote (script 737) y la galería que usan las demás pantallas del cultivo.
//   U.FOTOS.ventana: una galería con cámara, principal, datos y quitar. Sirve para un lote y fase, una muestra, un registro de enfermedad, una enfermedad o un invernadero.
//   U.tablaS: tabla con encabezado fijo y todos los registros a la vista con desplazamiento.
(function () {
  const C = window.CRE, U = window.CUL, I = U.INV, { esc, num, icono } = C, { cap, dia, lugar, chip } = U, BUCKET = 'cultivo-fotos';
  const CLASES = ['PLANTAS', 'TERRENO', 'LABORES', 'RIEGO Y FERTILIZACIÓN', 'CLIMA Y ESTRUCTURAS', 'PLAGAS Y ENFERMEDADES', 'MUESTRAS', 'CALIDAD Y SANITIZACIÓN', 'COSECHA', 'EMPAQUE Y EMBARQUE', 'OTRO'].map((x) => [x, cap(x)]);
  const DIB = [null, 'bandeja', 'acolchado', 'esqueje', 'tutor', 'flor', 'SALADETTE', 'caja', 'tarima'];
  const falta = (n) => (e) => { throw ['PGRST205', 'PGRST202', '42P01'].includes(e?.code) || /Falta instalar/.test(e?.message || '') ? new Error(`Falta instalar el script ${n} (Administración de Cultivos) en Supabase.`) : e; };
  const nF = (n) => `${n} ${n === 1 ? 'fotografía' : 'fotografías'}`;

  U.tablaS = (cols, filas, { vacio = 'Sin registros para estos filtros.', cls = '', fila } = {}) => `<div class="cre-tabla cre-suelta ivc-t ${cls}"><table><thead><tr>${cols.map(([t, k]) => `<th class="${k === 'texto' ? '' : 'num'}">${t}</th>`).join('')}</tr></thead><tbody>${filas.map((x) => `<tr${fila ? ` class="${fila(x)}"` : ''}>${cols.map(([, k, v, h]) => { const n = v(x); return `<td class="${k === 'texto' ? '' : 'num'}">${h ? h(x) : typeof n === 'number' ? U.dec(n) : esc(n ?? '')}</td>`; }).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;

  // Sube las imágenes ya reducidas y las registra; si algo falla, no deja archivos sueltos.
  async function subir(ctx, files, destino) {
    const st = ctx.sb.storage.from(BUCKET); let n = 0;
    for (const x of files) {
      const b = x.type.startsWith('image/') ? await C.reducir(x) : null; if (!b) { C.aviso(`«${x.name}» no es una imagen que se pueda leer`); continue; }
      const ruta = `${ctx.sel.org}/${ctx.sel.loc}/${crypto.randomUUID()}.jpg`, s = await st.upload(ruta, b, { contentType: 'image/jpeg' }); if (s.error) { C.aviso(`No se pudo guardar: ${C.texto(s.error)}`); break; }
      try { await U.rpc(ctx, 'cul_foto_guardar', { p_loc: ctx.sel.loc, p: { ...destino, ruta } }); n++; } catch (y) { await st.remove([ruta]); C.aviso(C.texto(y)); break; }
    }
    if (n) C.aviso(n > 1 ? `${n} fotografías guardadas` : 'Fotografía guardada'); return n;
  }
  const deLote = (x) => x.lote_id != null;
  // o: { titulo, sub, dibujo, destino, fotos (función), cuerpo, accion, al (al cambiar algo), solo }
  function ventana(ctx, o) {
    let xs = o.fotos(), sel = o.foto || null, quitar = null, ocupada = false, datos = false, clase = o.clase || 'PLANTAS';
    const act = () => xs.find((x) => x.id === sel) || xs[0];
    const dib = () => { const a = act(), l = a && deLote(a);
      return `<div class="cca-f">${I.figura(a, o.dibujo, o.titulo, 'gr')}${a && !l ? I.credito(a) : ''}${a ? (l ? `<p class="cfo-d">${chip(cap(a.clase || 'Otro'), 'v')} <span class="cul-s">${dia(a.fecha)}${a.creado_por_nombre ? ` · ${esc(cap(a.creado_por_nombre))}` : ''}</span>${a.nota ? `<br>${esc(a.nota)}` : ''}</p>` : '') : '<p class="cul-s">Todavía no hay fotografías.</p>'}
        ${xs.length > 1 ? `<div class="cca-min">${xs.map((x) => `<button type="button" data-v="sel" data-i="${x.id}" class="${x === a ? 'on' : ''}" aria-label="Ver fotografía del ${dia(x.fecha)}${x.principal ? ', principal' : ''}">${I.figura(x, '', o.titulo)}</button>`).join('')}</div>` : ''}
        ${datos && l ? `<div class="cfo-e"><label class="campo"><span>Muestra</span><select data-c="clase">${CLASES.map(([k, t]) => `<option value="${k}" ${k === a.clase ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="campo"><span>Fecha</span><input type="date" data-c="fecha" value="${a.fecha}" max="${C.hoy()}"></label><label class="campo cfo-n"><span>Nota</span><input data-c="nota" maxlength="300" value="${esc(a.nota || '')}"></label><button type="button" class="boton primario-sm" data-v="guardar" data-i="${a.id}">${icono('ti-check')} Guardar</button></div>` : ''}
        ${ctx.ed && !o.solo ? `<div class="cul-acc">${o.destino.lote_id ? `<label class="campo cfo-c"><span>Lo que muestran las nuevas</span><select data-c="nueva">${CLASES.map(([k, t]) => `<option value="${k}" ${k === clase ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}<label class="boton secundario-sm cca-sube">${icono('ti-camera-plus')} Agregar fotografías<input type="file" accept="image/*" multiple></label>${a && l ? `<button type="button" class="boton secundario-sm" data-v="datos">${icono('ti-pencil')} Datos</button>` : ''}${a && !a.principal ? `<button type="button" class="boton secundario-sm" data-v="principal" data-i="${a.id}">${icono('ti-star')} Usar como principal</button>` : ''}${a ? `<button type="button" class="boton secundario-sm" data-v="quitar" data-i="${a.id}">${icono('ti-trash')} ${quitar === a.id ? 'Confirmar: quitarla' : 'Quitar'}</button>` : ''}</div>` : ''}</div>${o.cuerpo?.() || ''}`; };
    const w = C.ventana({ titulo: o.titulo, sub: o.sub, ancho: 'cre-ancho cca-v', html: () => `<div class="cca-ficha ${o.cuerpo ? '' : 'solo'}">${dib()}</div>` }), caja = document.querySelector('.cre-velo .cca-ficha');
    const pinta = () => { caja.innerHTML = dib(); I.fotos(ctx, caja).catch(() => {}); }, relee = async () => { await o.al?.(); xs = o.fotos(); pinta(); }; I.fotos(ctx, caja).catch(() => {});
    caja.addEventListener('change', async (e) => {
      if (e.target.dataset.c === 'nueva') { clase = e.target.value; return; }
      if (e.target.type !== 'file' || ocupada || !e.target.files.length) return; ocupada = true; e.target.closest('label').classList.add('cargando');
      const n = await subir(ctx, [...e.target.files], { ...o.destino, ...(o.destino.lote_id ? { clase, fecha: C.hoy() } : {}) }); ocupada = false; if (n) await relee(); else pinta();
    });
    caja.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-v]'); if (!b || ocupada) return; const i = Number(b.dataset.i), v = b.dataset.v;
      try {
        if (v === 'sel') { sel = i; quitar = null; return pinta(); }
        if (v === 'datos') { datos = !datos; return pinta(); }
        if (v === 'guardar') { const d = Object.fromEntries([...caja.querySelectorAll('.cfo-e [data-c]')].map((x) => [x.dataset.c, x.value])); await U.rpc(ctx, 'cul_foto_editar', { p_id: i, p: d }); datos = false; C.aviso('Datos guardados'); return await relee(); }
        if (v === 'principal') { await U.rpc(ctx, 'cul_foto_principal', { p_id: i }); return await relee(); }
        if (v === 'quitar') { if (quitar !== i) { quitar = i; return pinta(); } const ruta = await U.rpc(ctx, 'cul_foto_quitar', { p_id: i }); await ctx.sb.storage.from(BUCKET).remove([ruta]); sel = quitar = null; C.aviso('Fotografía quitada'); return await relee(); }
        w.cerrar(); return o.accion?.(v, i);
      } catch (y) { C.aviso(C.texto(y)); }
      return null;
    });
  }
  const orden = (a, b) => Number(b.principal) - Number(a.principal) || String(b.fecha).localeCompare(String(a.fecha)) || b.id - a.id;
  const leer = (ctx, f) => U.leer(ctx, 'cul_fotos', 'id', f).then((xs) => xs.sort(orden)).catch(falta('737'));
  // Fotografías de un lote en una fase: las propias y las de sus muestras y registros.
  const delLote = (ctx, B, l, n, xs, al, foto) => { let F = xs; ventana(ctx, { titulo: `Lote ${l.codigo}`, sub: `${n}. ${cap(U.datoEt(B, n).nombre)} · ${cap(l.variedad)}`, dibujo: DIB[n], destino: { lote_id: l.id, etapa: n }, foto, solo: l.estado !== 'ACTIVO', fotos: () => F.filter((x) => x.lote_id === l.id && x.etapa === n), al: async () => { F = await al(); } }); };
  const tarjeta = (B, x, t) => `<button type="button" class="cca-tj" data-a="foto" data-i="${x.id}">${I.figura(x, '', t)}<span class="cca-tx"><small>${dia(x.fecha)}</small><b>${esc(t)}</b><span class="cca-d">${esc(cap(x.clase || ''))}</span>${x.nota ? `<span class="cca-d cfo-r">${esc(x.nota)}</span>` : ''}</span></button>`;
  // Pestaña «Fotografías» de la ficha del lote.
  async function panel(caja, ctx, B, l, n) {
    caja.classList.remove('cul-dos'); caja.innerHTML = '<p class="tk-vacio">Cargando…</p>'; let F;
    const lee = async () => { F = await leer(ctx, (q) => q.eq('lote_id', l.id)); return F; }, pinta = () => { const xs = F.filter((x) => x.etapa === n); caja.innerHTML = `<section class="cul-caja cul-llena"><div class="cul-acc"><b>${nF(xs.length)} de esta fase</b><span class="cul-der"></span>${ctx.ed && l.estado === 'ACTIVO' ? C.boton('fotos_abrir', 'Agregar o administrar', 'ti-camera-plus', { p: 1 }) : ''}</div><div class="cca-gal">${xs.map((x) => tarjeta(B, x, cap(U.datoEt(B, n).corto))).join('') || '<p class="tk-vacio">Sin fotografías en esta fase.</p>'}</div></section>`; I.fotos(ctx, caja).catch(() => {}); };
    try { await lee(); } catch (e) { caja.innerHTML = `<p class="tk-vacio">${esc(C.texto(e))}</p>`; return; } if (!caja.isConnected) return; pinta();
    caja.addEventListener('click', (e) => { const b = e.target.closest('[data-a="foto"], [data-a="fotos_abrir"]'); if (!b) return; e.stopPropagation(); delLote(ctx, B, l, n, F, async () => { await lee(); if (caja.isConnected) pinta(); return F; }, Number(b.dataset.i) || null); });
  }
  U.FOTOS = { CLASES, DIB, subir, ventana, leer, delLote, panel, falta, orden, nF };

  window.PANTALLAS['cul-fotografias'] = (cont) => {
    let B, F = [];
    const lotes = (f) => C.buscar(B.lotes.filter((l) => !f.sit || (f.sit === 'c' ? l.estado === 'CERRADO' : l.estado === 'ACTIVO')), f.pal === 'mat' ? f.q : '', 'codigo', 'variedad', 'finca'), lote = (x) => B.lotes.find((l) => l.id === x.lote_id);
    const filas = (f) => C.buscar(F.filter((x) => lote(x) && (!f.lote || String(x.lote_id) === f.lote) && (!f.fase || String(x.etapa) === f.fase) && (!f.clase || x.clase === f.clase)).map((x) => ({ ...x, cod: lote(x).codigo, fn: cap(U.datoEt(B, x.etapa).corto) })), f.q, 'cod', 'nota', 'clase', 'fn').sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    const COLS = [['Fecha', 'texto', (x) => dia(x.fecha)], ['Lote', 'texto', (x) => x.cod], ['Fase', 'texto', (x) => x.fn], ['Muestra', 'texto', (x) => cap(x.clase || '')], ['Nota', 'texto', (x) => x.nota || ''], ['Principal', 'texto', (x) => (x.principal ? 'Sí' : '')], ['Tomada por', 'texto', (x) => cap(x.creado_por_nombre || '')]];
    const lee = async (ctx) => { F = await leer(ctx, (q) => q.not('lote_id', 'is', null)); return F; };
    const matriz = (ctx, f) => `<div class="cre-tabla cre-suelta ivc-t cfo-m"><table><thead><tr><th>Lote</th>${B.etapas.map((e) => `<th>${e.numero}. ${esc(cap(e.corto))}</th>`).join('')}</tr></thead><tbody>${lotes(f).map((l) => { const n = U.etapa(B, l); return `<tr><td><a class="ivc-l" href="#/cultivo/cul-lotes/${l.id}">${esc(l.codigo)}</a><small>${esc(cap(l.variedad))}<br>${esc(lugar(l.finca))}${l.estado === 'CERRADO' ? '<br>Cerrado' : ''}</small></td>${B.etapas.map((e) => { const xs = F.filter((x) => x.lote_id === l.id && x.etapa === e.numero), ya = e.numero <= n, ed = ctx.ed && l.estado === 'ACTIVO' && ya; return `<td class="${e.numero === n ? 'act' : ''}">${xs.length || ed ? `<button type="button" class="cfo-b" data-a="celda" data-i="${l.id}" data-k="${e.numero}" aria-label="${esc(l.codigo)}, ${esc(cap(e.corto))}: ${nF(xs.length)}">${xs.length ? `${I.figura(xs[0], '', l.codigo)}<span>${xs.length}</span>` : `<i>${icono('ti-camera-plus')}</i>`}</button>` : `<span class="cul-s">${ya ? 'Sin fotografías' : '—'}</span>`}</td>`; }).join('')}</tr>`; }).join('') || '<tr><td colspan="9" class="tk-vacio">No hay lotes para estos filtros.</td></tr>'}</tbody></table></div>`;
    U.pantalla(cont, { titulo: 'Fotografías por fase y lote', icono: 'ti-camera', f: { pal: 'mat', lote: '', fase: '', clase: '', sit: '', q: '' }, empresa: (ctx, f) => Object.assign(f, { lote: '', q: '' }),
      cargar: async (ctx) => { [B] = await Promise.all([U.base(ctx, { cerrados: true }), lee(ctx)]); },
      filtros: (ctx, f) => [f.pal === 'mat' ? `${C.fSel('sit', 'Lotes', [['a', 'En producción'], ['c', 'Cerrados']], { todos: 'Todos' })}${C.fBuscar('Lote, variedad o finca')}` : `${C.fSel('lote', 'Lote', B.lotes.map((l) => [l.id, l.codigo]), { todos: 'Todos' })}${C.fSel('fase', 'Fase', B.etapas.map((e) => [e.numero, cap(e.corto)]), { todos: 'Todas' })}${C.fSel('clase', 'Muestra', CLASES, { todos: 'Todo' })}${C.fBuscar('Nota, lote o proceso')}`, `${C.boton('leer', 'Actualizar', 'ti-refresh')}${C.EXP}`],
      pintar: (ctx, f) => {
        if (U.bienvenida(ctx, B)) return; const act = B.lotes.filter((l) => l.estado === 'ACTIVO'), sin = act.filter((l) => !F.some((x) => x.lote_id === l.id && x.etapa === Math.min(8, U.etapa(B, l)))).length, xs = filas(f);
        ctx.pDet.innerHTML = `<div class="cul ivc">${U.kpis([[String(F.length), 'Fotografías'], [`${new Set(F.map((x) => x.lote_id)).size} de ${B.lotes.length}`, 'Lotes con fotografías'], [String(sin), 'Lotes sin fotografía de su fase actual'], [F.length ? dia(F.map((x) => x.fecha).sort().at(-1)) : '—', 'Última fotografía']])}<div class="cul-acc">${U.segs('pal', [['mat', 'Por lote y fase'], ['gal', 'Galería']], f.pal)}<span class="cul-s cul-der">${f.pal === 'mat' ? 'Toca una casilla para ver, agregar o cambiar las fotografías de esa fase.' : nF(xs.length)}</span></div>${f.pal === 'mat' ? matriz(ctx, f) : `<div class="cca-gal">${xs.map((x) => tarjeta(B, x, `${x.cod} · ${x.fn}`)).join('') || '<p class="tk-vacio">No hay fotografías para estos filtros.</p>'}</div>`}</div>`;
        I.fotos(ctx, ctx.pDet).catch(() => {});
      },
      accion: async (a, el, ctx, f) => {
        const al = async () => { await lee(ctx); ctx.pintar(); return F; };
        if (a === 'pal') { Object.assign(f, { pal: el.dataset.k, q: '' }); ctx.filtrosPintar(); return ctx.pintar(); }
        if (a === 'leer') return ctx.recargar();
        if (a === 'celda') return delLote(ctx, B, B.lotes.find((l) => l.id === Number(el.dataset.i)), Number(el.dataset.k), F, al);
        if (a === 'foto') { const x = F.find((y) => y.id === Number(el.dataset.i)); return delLote(ctx, B, lote(x), x.etapa, F, al, x.id); }
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Fotografías por fase y lote', cols: COLS, filas: filas(f.pal === 'mat' ? {} : f), total: false });
        return U.comunes(a, ctx, B);
      } });
  };
})();
