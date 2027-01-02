// Registrar actividades (script 784): las actividades asignadas entre dos fechas y, a la derecha, lo que se hizo en la elegida:
// los valores de la actividad completa y, de cada persona, su horario y sus propios valores. Las horas son las mismas del Kardex de actividades.
(function () {
  const { esc, traducirError } = window.UI, { pantalla, chip, tab, ok, r2, suma, cant } = window.GESTION;
  const EST = { ASIGNADA: ['Por registrar', 'gris'], 'EN PROCESO': ['En proceso', 'ambar'], TERMINADA: ['Terminada', 'verde'], 'NO REALIZADA': ['No realizada', 'rojo'] };
  const ACT = { P: ['Por registrar', 'gris'], E: ['En proceso', 'ambar'], V: ['Faltan valores', 'azul'], R: ['Registrada', 'verde'], N: ['No realizada', 'rojo'] };
  const texto = (t, a, v, h) => ({ t, tipo: 'texto', a, v, h }), num = (t, v, a = 10) => ({ t, tipo: 'num', a, v }), cap = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');
  const op = (xs, v, todos) => `${todos == null ? '' : `<option value="">${esc(todos)}</option>`}${xs.map(([k, t, n]) => `<option ${n ? 'class="notranslate"' : ''} value="${esc(String(k))}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}`;
  const min = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), horas = (d) => { if (d.no || !d.ini || !d.fin) return 0; const n = min(d.fin) - min(d.ini); return r2((n < 0 ? n + 1440 : n) / 60); };

  const crear = (grupo, modulo, negocio, asignarEn) => (cont) => pantalla(cont, { titulo: 'Registrar actividades', icono: 'ti-clipboard-check', grupo, modulo, script: '784 (registrar actividades)', clase: 'ka-pantalla ra-pantalla' }, (p) => {
    const f = Object.assign(p.f, { desde: p.hoy, hasta: p.hoy, lugar: '', lote: '', emp: '', ver: '', sel: '', tab: 'registrar' });
    let K = { asignaciones: [], empleados: [], campos: {}, val: {}, val_emp: {}, mios: [] }, porAsig = new Map(), D = new Map();
    const loc = () => p.ctx.sel.loc, gente = (a) => porAsig.get(a.id) || [], campos = (a, per) => (K.campos[a.tipo_id] || []).filter((c) => !!c.p === !!per);
    const lugarDe = (a) => a.invernadero_id || a.galpon_id || a.con_linea_id || '', sitio = (a) => String(a.lugar || '').replace(/^(Galpón|Nave|Invernadero|Línea) /, ''), mia = (e) => K.mios.includes(e.id), editable = (a) => a.fecha <= p.hoy && (a.puede || gente(a).some(mia));
    const T = (s) => window.IDIOMA?.t(s) ?? s, asignado = (e) => (e.cantidad == null && e.valor == null ? '' : `<small>Asignado: <span class="notranslate">${[e.cantidad != null && cant(e.cantidad), e.valor != null && `Q ${Number(e.valor).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`].filter(Boolean).join(' · ')}</span></small>`), lleno = (v) => Object.keys(v || {}).length > 0;
    function estado(a) {
      const es = gente(a); if (es.length && es.every((e) => e.estado === 'NO REALIZADA')) return 'N'; if (es.some((e) => e.estado === 'EN PROCESO') || (es.some((e) => e.estado === 'ASIGNADA') && es.some((e) => e.estado !== 'ASIGNADA'))) return 'E'; if (!es.length || es.some((e) => e.estado === 'ASIGNADA')) return 'P';
      return lleno(K.val[a.id]?.v) || es.some((e) => lleno(K.val_emp[e.id])) ? 'R' : 'V';
    }
    const base = () => K.asignaciones.filter((a) => a.estado === 'VIGENTE' && (!f.lugar || String(lugarDe(a)) === f.lugar) && (!f.lote || a.lote === f.lote) && (!f.emp || gente(a).some((e) => String(e.empleado_id) === f.emp)));
    const lista = () => base().filter((a) => !f.ver || (f.ver === 'P' ? !['R', 'N'].includes(estado(a)) : ['R', 'N'].includes(estado(a)))), elegida = () => { const xs = lista(); return xs.find((a) => String(a.id) === f.sel) || xs[0]; };

    // ---------- Borrador de lo que se escribe: se conserva al cambiar de actividad ----------
    const nuevo = (a) => ({ v: Object.fromEntries(Object.entries(K.val[a.id]?.v || {}).map(([k, x]) => [k, String(x)])), e: new Map(gente(a).map((e) => [e.id, { ini: e.inicio || '', fin: e.fin || '', no: e.estado === 'NO REALIZADA', obs: e.observacion || '', v: Object.fromEntries(Object.entries(K.val_emp[e.id] || {}).map(([k, x]) => [k, String(x)])) }])) });
    const borrador = (a) => D.get(a.id) || nuevo(a), foto = (d) => { const l = (v) => Object.entries(v).filter(([, x]) => x !== '').sort(); return JSON.stringify([l(d.v), [...d.e].map(([k, x]) => [k, x.ini, x.fin, x.no, x.obs.trim(), l(x.v)])]); }, cambio = (a) => D.has(a.id) && foto(D.get(a.id)) !== foto(nuevo(a));
    const editar = (a) => D.get(a.id) || D.set(a.id, nuevo(a)).get(a.id);

    const nombreC = (c) => `<span class="ra-n">${esc(c.n)}</span>${c.u ? `<small class="notranslate">${esc(T(c.u))}</small>` : ''}`;
    function control(c, v, attr, off) {
      const x = `${attr}="${c.c}" ${off ? 'disabled' : ''} aria-label="${esc(c.n)}"`;
      if (c.t === 'op') return `<select ${x}>${op(c.o.map((o) => [o, o]), v, 'Elige…')}</select>`; if (c.t === 'si') return `<select ${x}>${op([['SI', 'Sí'], ['NO', 'No']], v, 'Elige…')}</select>`;
      if (c.t === 'txt') return `<input type="text" ${x} maxlength="200" autocomplete="off" value="${esc(v || '')}">`;
      return `<input type="number" inputmode="decimal" ${x} min="0" ${c.max ? `max="${c.max}"` : ''} step="${c.t === 'ent' ? 1 : 'any'}" value="${esc(v || '')}">`;
    }
    const h24 = (n, v, off, t) => `<input type="time" data-h="${n}" value="${v}" ${off ? 'disabled' : ''} aria-label="${t}">`, eti = (t) => `<span class="ka-l">${t}</span>`;
    function derecha(a) {
      if (!a) return p.caja('Registro de la actividad', `<div class="ra-vacio"><i class="ti ti-clipboard-off" aria-hidden="true"></i><p>${base().length ? 'Ninguna actividad tiene ese estado.' : 'No hay actividades asignadas en esas fechas.'}</p>${base().length ? '' : p.boton('asignar', 'ti-user-plus', 'Asignar actividades', 'primario-sm')}</div>`);
      const cs = campos(a, false), d = borrador(a), off = !editable(a), w = K.val[a.id];
      const datos = [['ti-calendar', p.dia(a.fecha) + (a.plan ? ' · ' + a.plan : '')], ['ti-map-pin', [sitio(a), a.lote && 'Lote ' + a.lote].filter(Boolean).join(' · ')], ['ti-focus-2', cap(a.area)]].filter(([, t]) => t);
      return p.caja(a.actividad, `<div class="ra-d notranslate">${datos.map(([i, t]) => `<span><i class="ti ${i}" aria-hidden="true"></i> ${esc(t)}</span>`).join('')}</div>${a.instrucciones ? `<p class="ra-i"><b>Instrucciones:</b> <span class="notranslate">${esc(a.instrucciones)}</span></p>` : ''}
        ${cs.length ? `<section class="ra-v"><h4>Valores de la actividad</h4><div>${cs.map((c) => `<label class="campo"><span class="ra-t">${nombreC(c)}</span>${control(c, d.v[c.c], 'data-va', off)}</label>`).join('')}</div></section>` : ''}
        <div class="ra-g"><h4>Personal asignado</h4>${a.puede && !off && gente(a).length > 1 ? `<span class="ra-todos">Horario para todos <input type="time" data-todos="ini" aria-label="Hora inicio"><input type="time" data-todos="fin" aria-label="Hora final"></span>` : ''}</div>${p.hueco('personas')}
        <footer class="ka-pie"><span class="ra-av" data-av></span>${off ? '' : `<span class="ra-b">${p.boton('deshacer', 'ti-arrow-back-up', 'Descartar')}${p.boton('guardar', 'ti-device-floppy', 'Guardar registro', 'primario-sm')}</span>`}</footer>`, `<span data-chip>${chip(...ACT[estado(a)])}</span>`).replace('<h3>', '<h3 class="notranslate">').replace('</header>', w ? `<small class="ra-por">Valores por <span class="notranslate">${esc(w.por || '')}</span></small></header>` : '</header>');
    }
    // Pone al día lo que depende de lo escrito, sin volver a dibujar los campos.
    function poner() {
      const a = elegida(), $ = (s) => p.ctx.pDet.querySelector(s), b = $('[data-accion=guardar]'); if (!a || !b) { if (a && $('[data-av]')) $('[data-av]').textContent = a.fecha > p.hoy ? 'Se podrá registrar cuando llegue su fecha.' : 'Solo consulta: no tienes esta actividad asignada.'; return; }
      const c = cambio(a); b.disabled = !c; $('[data-accion=deshacer]').disabled = !c; $('[data-av]').textContent = c ? 'Tienes cambios sin guardar.' : a.puede ? '' : 'Tus horas se marcan en «Mis actividades».';
      const m = p.ctx.pDet.querySelector(`[data-t=actividades] tr[data-ir="a${a.id}"] [data-sg]`); if (m) { m.hidden = !c; m.previousElementSibling.hidden = c; }
      p.ctx.pDet.querySelectorAll('[data-t=personas] tr [data-hs]').forEach((x) => { const d = borrador(a).e.get(Number(x.dataset.hs)); if (d) x.textContent = cant(horas(d)); });
    }
    const personas = (a) => {
      const cs = campos(a, true), libre = editable(a);
      return { titulo: 'Personal', clase: 'ka-tp ra-p', filas: gente(a), vacio: 'La actividad no tiene personal asignado.', cols: [
        texto('Empleado', 26, () => '', (e) => `<span class="av-nom"><b class="notranslate">${esc(e.nombre)}</b><small class="notranslate">${esc(String(e.codigo || ''))}</small>${asignado(e)}</span>`),
        ...[['ini', 'Hora inicio'], ['fin', 'Hora final']].map(([k, t]) => texto(t, 10, () => '', (e) => { const d = borrador(a).e.get(e.id); return eti(t) + h24(k, d[k], !libre || !a.puede || d.no, t); })),
        { ...num('Horas', () => 0), h: (e) => eti('Horas') + `<b data-hs="${e.id}">${cant(horas(borrador(a).e.get(e.id)))}</b>` },
        ...cs.map((c) => ({ ...texto(c.u ? `${T(c.n)} (${T(c.u)})` : c.n, 12, () => '', (e) => { const d = borrador(a).e.get(e.id); return eti(nombreC(c)) + control(c, d.v[c.c], 'data-vp', !libre || d.no || !(a.puede || mia(e))); }) })),
        texto('No realizada', 8, () => '', (e) => { const d = borrador(a).e.get(e.id); return `<label class="ra-no"><input type="checkbox" data-no ${d.no ? 'checked' : ''} ${libre && a.puede ? '' : 'disabled'} aria-label="No realizada">${eti('No realizada')}</label>`; }),
        texto('Observación', 18, () => '', (e) => { const d = borrador(a).e.get(e.id); return eti('Observación') + `<input type="text" data-ob maxlength="500" autocomplete="off" value="${esc(d.obs)}" placeholder="${d.no ? 'Por qué no se hizo' : 'Opcional'}" ${libre && a.puede ? '' : 'disabled'} aria-label="Observación">`; })] };
    };
    async function guardar(b) {
      const a = elegida(), d = D.get(a.id); if (!d) return; const mal = p.ctx.pDet.querySelector('.ra-pantalla :invalid, [data-va]:invalid, [data-vp]:invalid'); if (mal) { mal.reportValidity(); return; }
      const sin = [...d.e.values()].find((x) => x.no && x.obs.trim().length < 3); if (sin) return window.FIN.aviso('Escribe en la observación por qué no se realizó.');
      const yo = a.puede ? gente(a) : gente(a).filter(mia); b.disabled = true;
      try {
        const r = ok(await p.sb.rpc('nom_act_registrar', { p_id: a.id, p: { valores: d.v, empleados: yo.map((e) => { const x = d.e.get(e.id); return { id: e.id, inicio: x.ini, fin: x.fin, no: x.no, observacion: x.obs, valores: x.v }; }) } }));
        D.delete(a.id); f.sel = String(a.id); await p.cargar(true); window.FIN.aviso(r?.notas?.length ? 'Registro guardado. ' + r.notas[0] : 'Registro guardado');
      } catch (x) { window.FIN.aviso(traducirError(x)); b.disabled = false; }
    }
    const fila = (t) => { const tr = t.closest('tr')?.querySelector('[data-hs]'); return tr ? Number(tr.dataset.hs) : null; };
    function escribir(e) {
      const t = e.target, k = t.dataset, a = elegida(); if (!a || !t.closest('.gn-vista')) return;
      if ('todos' in k) { if (!t.value) return; editar(a).e.forEach((d) => { if (!d.no) d[k.todos] = t.value; }); p.ctx.pDet.querySelectorAll(`[data-t=personas] [data-h=${k.todos}]:not(:disabled)`).forEach((x) => { x.value = t.value; }); return poner(); }
      if ('va' in k) { editar(a).v[k.va] = t.value; return poner(); }
      const id = fila(t); if (id == null) return; const d = editar(a).e.get(id);
      if ('h' in k) d[k.h] = t.value; else if ('vp' in k) d.v[k.vp] = t.value; else if ('ob' in k) d.obs = t.value; else if ('no' in k) { d.no = t.checked; if (t.checked) { d.ini = ''; d.fin = ''; d.v = {}; } p.ajustarTabla('personas'); p.ctx.pDet.querySelector(`[data-hs="${id}"]`)?.closest('tr').querySelector(t.checked ? '[data-ob]' : '[data-h=ini]')?.focus(); }
      poner();
    }
    // Lo registrado, un renglón por persona: para consultar, imprimir o llevar a Excel.
    const escrito = (cs, v) => cs.filter((c) => v?.[c.c] != null).map((c) => `${T(c.n)}: ${typeof v[c.c] === 'number' ? cant(v[c.c]) : v[c.c] === 'SI' ? T('Sí') : v[c.c] === 'NO' ? T('No') : c.t === 'op' ? T(v[c.c]) : v[c.c]}${c.u ? ` ${T(c.u)}` : ''}`).join(' · ');
    const registros = () => { const xs = lista().flatMap((a) => gente(a).filter((e) => !f.emp || String(e.empleado_id) === f.emp).map((e) => ({ ...e, a }))); return { titulo: 'Registro de actividades', hoja: 'Registro', filas: xs, ir: (r) => 'a' + r.a.id, vacio: 'No hay actividades asignadas en esas fechas.', nota: 'Presiona un renglón para ver su registro', cols: [
      texto('Fecha', 11, (r) => p.dia(r.a.fecha)), texto('Actividad', 24, (r) => r.a.actividad, (r) => `<span class="notranslate">${esc(r.a.actividad)}</span>`), texto('Lugar', 24, (r) => [sitio(r.a), r.a.lote, cap(r.a.area)].filter(Boolean).join(' · '), (r) => `<span class="av-nom notranslate"><b>${esc(sitio(r.a) || cap(r.a.area) || '—')}</b><small>${esc([r.a.lote, sitio(r.a) && cap(r.a.area)].filter(Boolean).join(' · '))}</small></span>`), texto('Empleado', 28, (r) => r.nombre, (r) => `<span class="notranslate">${esc(r.nombre)}</span>`),
      texto('Hora inicio', 8, (r) => r.inicio || ''), texto('Hora final', 8, (r) => r.fin || ''), num('Horas', (r) => Number(r.horas) || 0), num('Cantidad', (r) => (r.cantidad == null ? '' : Number(r.cantidad)), 9), { t: 'Valor', tipo: 'monto', a: 11, v: (r) => (r.valor == null ? '' : Number(r.valor)) }, texto('Valores de la actividad', 40, (r) => escrito(campos(r.a, false), K.val[r.a.id]?.v)), texto('Valores de la persona', 34, (r) => escrito(campos(r.a, true), K.val_emp[r.id])), texto('Observación', 24, (r) => r.observacion || ''), texto('Estado', 13, (r) => EST[r.estado][0], (r) => chip(...EST[r.estado]))], pie: ['Total', '', '', '', '', '', r2(suma(xs, 'horas')), '', r2(suma(xs, 'valor')), '', '', '', ''] }; };

    return {
      cargar: async () => { K = ok(await p.sb.rpc('nom_act_lista', { p_loc: loc(), p_desde: f.desde, p_hasta: f.hasta, p_negocio: negocio })); porAsig = new Map(); K.empleados.forEach((e) => (porAsig.get(e.asig) || porAsig.set(e.asig, []).get(e.asig)).push(e)); for (const id of [...D.keys()]) if (!K.asignaciones.some((a) => a.id === id && a.estado === 'VIGENTE' && porAsig.get(id)?.length === D.get(id).e.size)) D.delete(id); p.pintarFiltros(); },
      otraEmpresa: () => { Object.assign(f, { lugar: '', lote: '', emp: '', sel: '' }); D = new Map(); },
      filtros: () => {
        const xs = K.asignaciones.filter((a) => a.estado === 'VIGENTE'), ls = new Map(xs.filter(lugarDe).map((a) => [String(lugarDe(a)), sitio(a)])), es = new Map(xs.flatMap(gente).map((e) => [String(e.empleado_id), e.nombre])), lt = [...new Set(xs.map((a) => a.lote).filter(Boolean))].sort(), ord = (m) => [...m].sort((a, b) => a[1].localeCompare(b[1], 'es', { numeric: true })).map(([k, t]) => [k, t, 1]);
        if (f.lugar && !ls.has(f.lugar)) f.lugar = ''; if (f.lote && !lt.includes(f.lote)) f.lote = ''; if (f.emp && !es.has(f.emp)) f.emp = '';
        const s = (n, t, o, todos) => `<label class="campo"><span>${t}</span><select name="${n}">${op(o, f[n], todos)}</select></label>`;
        return p.fecha('desde', 'Fecha inicial') + p.fecha('hasta', 'Fecha final') + s('lugar', ...({ CULTIVO: ['Invernadero', ord(ls), 'Todos'], CONCENTRADOS: ['Línea', ord(ls), 'Todas'] }[negocio] || ['Galpón', ord(ls), 'Todos'])) + s('lote', 'Lote', lt.map((x) => [x, x, 1]), 'Todos') + s('emp', 'Empleado', ord(es), 'Todos') + s('ver', 'Estado', [['P', 'Por registrar'], ['R', 'Registradas']], 'Todas');
      },
      tabs: () => [tab('registrar', 'Registrar', 'ti-clipboard-check'), tab('consulta', 'Lo registrado', 'ti-list-details')],
      nota: () => (f.tab === 'registrar' ? 'Elige una actividad, escribe sus valores y presiona «Guardar registro»' : ''),
      kpis: () => { const xs = base(), es = xs.flatMap(gente), n = (...k) => xs.filter((a) => k.includes(estado(a))).length; return [['ti-list-check', 'Actividades', cant(xs.length), ''], ['ti-clock-edit', 'Por registrar', cant(n('P')), ''], ['ti-progress', 'En proceso', cant(n('E', 'V')), n('V') ? `${n('V')} sin valores` : ''], ['ti-circle-check', 'Registradas', cant(n('R', 'N')), n('N') ? `${n('N')} no realizadas` : ''], ['ti-users', 'Personas', cant(new Set(es.map((e) => e.empleado_id)).size), ''], ['ti-clock', 'Horas trabajadas', cant(suma(es, 'horas')), '']]; },
      vista: (t) => (t === 'consulta' ? p.hueco('registros') : `<div class="ra-dos">${p.caja('Actividades asignadas', p.hueco('actividades'))}${derecha(elegida())}</div>`),
      tablas: {
        actividades: () => ({ titulo: 'Actividades asignadas', filas: lista(), ir: (a) => 'a' + a.id, sel: (a) => a.id === elegida()?.id, vacio: base().length ? 'Ninguna actividad tiene ese estado.' : 'No hay actividades asignadas en esas fechas.', cols: [texto('Fecha', 11, (a) => p.dia(a.fecha), (a) => `<span class="ka-nw">${p.dia(a.fecha)}</span>`), texto('Actividad', 40, (a) => a.actividad, (a) => `<span class="av-nom"><b class="notranslate">${esc(a.actividad)}</b><small class="notranslate">${esc([sitio(a), a.lote, cap(a.area)].filter(Boolean).join(' · '))}</small></span>`), num('Personas', (a) => gente(a).length, 9), texto('Estado', 13, (a) => ACT[estado(a)][0], (a) => `<span data-st ${cambio(a) ? 'hidden' : ''}>${chip(...ACT[estado(a)])}</span><span data-sg ${cambio(a) ? '' : 'hidden'}>${chip('Sin guardar', 'ambar')}</span>`)] }),
        personas: () => personas(elegida()), registros },
      hojas: () => ({ ids: ['registros'], archivo: `registro-actividades-${f.desde}-${f.hasta}`, parametros: [p.empresa(), `Del ${p.dia(f.desde)} al ${p.dia(f.hasta)}`] }),
      despues: poner, escribir, abrir: (k) => { const id = k.slice(1); if (f.tab === 'registrar' && String(elegida()?.id) === id) return; f.sel = id; f.tab = 'registrar'; p.pintar(true); if (window.matchMedia('(max-width: 900px)').matches) p.ctx.pDet.querySelector('.ra-dos > .av-c:last-child')?.scrollIntoView({ behavior: 'smooth' }); },
      clic: (acc, b) => { const a = elegida(); if (acc === 'guardar') return guardar(b); if (acc === 'deshacer') { D.delete(a.id); return p.pintar(true); } if (acc === 'asignar') location.hash = asignarEn; }
    };
  });
  window.PANTALLAS['con-registrar-actividades'] = crear('Administración de Concentrados · Planta y producción', 'concentrados', 'CONCENTRADOS', '#/concentrados/con-asignacion-linea');
  window.PANTALLAS['cul-registrar-actividades'] = crear('Administración de Cultivos · Cosecha y envío', 'cultivo', 'CULTIVO', '#/cultivo/cul-asignacion-invernadero');
})();
