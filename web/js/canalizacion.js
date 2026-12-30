// Canalización Clientes (script 717): sesión, datos de la empresa, tablero de prospectos y negociaciones, ficha,
// contactos, compañías y agenda. Cotizaciones, facturas y cobros: canalizacion_ventas.js. Secuencias, reglas,
// contact center, marketing e inteligencia: canalizacion_procesos.js. Compañías con su historia en el Financiero, catálogo
// e informes: canalizacion_financiero.js. Equipo, archivos y documentos con firma: canalizacion_equipo.js. Tienda, páginas,
// API y asistente de llamadas: canalizacion_canales.js. Central y teléfono: canalizacion_central.js y canalizacion_telefono.js.
(function () {
  const $ = (i) => document.getElementById(i);
  const cfg = window.FIN_CONFIG;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { global: { fetch: window.LECTURA_COMPLETA } });
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const Q = (v) => `Q ${num(v).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const TZ = 'America/Guatemala';
  const dia = (v) => new Date(v).toLocaleDateString('en-CA', { timeZone: TZ });
  const hoy = () => dia(new Date());
  const fecha = (v) => (!v ? '' : /^\d{4}-\d\d-\d\d$/.test(v) ? v.split('-').reverse().join('/') : new Date(v).toLocaleDateString('es-GT', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }));
  const fechaHora = (v) => (v ? `${fecha(dia(v))} ${new Date(v).toLocaleTimeString('es-GT', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })}` : '');
  const paraCampo = (v) => { if (!v) return ''; const d = new Date(v); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const dias = (v) => Math.max(0, Math.floor((Date.now() - new Date(v)) / 864e5));
  const suma = (xs, f) => xs.reduce((a, x) => a + num(f(x)), 0);
  const icono = (n) => `<i class="ti ti-${n}" aria-hidden="true"></i>`;
  const boton = (a, ic, t, datos = {}, cl = '') => `<button type="button" class="b ${cl}" data-a="${a}" ${Object.entries(datos).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${icono(ic)} ${esc(t)}</button>`;
  const ok = (r) => { if (r.error) throw r.error; return r.data; };
  const vacio = (ic, t, b = '') => `<div class="vacio">${icono(ic)}<p>${esc(t)}</p>${b}</div>`;

  const S = { perfil: null, empresas: [], loc: null, editar: false, etapas: [], tratos: [], contactos: [], companias: [], actividades: [], responsables: [], plantillas: [], secuencias: [], proyectos: [], equipo: [] };
  const TIPO = { PROSPECTO: { uno: 'prospecto', varios: 'Prospectos', ruta: 'prospectos' }, NEGOCIO: { uno: 'negociación', varios: 'Negociaciones', ruta: 'negociaciones' } };
  const ACT = { LLAMADA: ['phone', 'Llamada'], 'REUNIÓN': ['users', 'Reunión'], TAREA: ['checkbox', 'Tarea'], CORREO: ['mail', 'Correo'], WHATSAPP: ['brand-whatsapp', 'WhatsApp'] };
  const ORIGENES = ['REFERIDO', 'SITIO WEB', 'FORMULARIO', 'FACEBOOK', 'INSTAGRAM', 'WHATSAPP', 'LLAMADA', 'EVENTO', 'CLIENTE ACTUAL', 'TIENDA', 'CHAT WEB', 'API', 'OTRO'];
  const COLORES = ['cian', 'azul', 'violeta', 'ambar', 'verde', 'rosa', 'pizarra'];

  // ---------- Avisos, errores y diálogos ----------
  let tAviso; const aviso = (t) => { const a = $('aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), 3800); };
  const texto = (e) => {
    const m = e?.message || String(e);
    if (/can_\w+/.test(m) && /does not exist|schema cache/.test(m)) return 'Falta instalar los scripts 717 a 726 en Supabase.';
    if (/row-level security|permission denied/.test(m)) return 'Tu rol no permite hacer este cambio.';
    if (/Failed to fetch|NetworkError/.test(m)) return 'No hay conexión. Intenta de nuevo.';
    if (/enlace_check/.test(m)) return 'El enlace debe empezar con https://';
    if (/violates foreign key/.test(m)) return 'No se puede quitar: ya se está usando.';
    return m;
  };
  const intentar = async (fn) => { try { return await fn(); } catch (e) { console.error(e); aviso(texto(e)); return undefined; } };

  // campos: { n, t, tipo: texto|numero|fecha|hora|lista|area|casilla|sugerido, ops, v, req, todo, nota }
  function control(c) {
    const at = `name="${c.n}" ${c.req ? 'required' : ''} ${c.max ? `maxlength="${c.max}"` : ''}`, v = c.v ?? '';
    if (c.tipo === 'nota') return `<p class="suave todo">${esc(c.t)}</p>`;
    if (c.tipo === 'casilla') return `<label class="casilla ${c.todo ? 'todo' : ''}"><input type="checkbox" name="${c.n}" ${c.v ? 'checked' : ''}> ${esc(c.t)}</label>`;
    let h;
    if (c.tipo === 'lista') h = `<select ${at}>${c.req ? '' : '<option value="">—</option>'}${c.ops.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    else if (c.tipo === 'area') h = `<textarea ${at} rows="${c.filas || 3}">${esc(v)}</textarea>`;
    else if (c.tipo === 'sugerido') h = `<input ${at} list="l-${c.n}" value="${esc(v)}" autocomplete="off"><datalist id="l-${c.n}">${c.ops.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>`;
    else h = `<input ${at} type="${{ numero: 'number', fecha: 'date', hora: 'datetime-local', correo: 'email', tel: 'tel', url: 'url' }[c.tipo] || 'text'}" ${c.tipo === 'numero' ? `step="${c.paso || '0.01'}" min="0"` : ''} value="${esc(v)}" autocomplete="off">`;
    return `<label class="campo ${c.todo || c.tipo === 'area' ? 'todo' : ''}"><span>${esc(c.t)}${c.req ? ' *' : ''}</span>${h}</label>`;
  }
  function formulario({ titulo, campos, guardar, boton: tx = 'Guardar', extra = '', ancho = false, alAbrir }) {
    const d = $('dialogo'); d.className = `dialogo ${ancho ? 'ancho' : ''}`;
    d.innerHTML = `<form><h1>${esc(titulo)}</h1><div class="dos">${campos.map(control).join('')}</div>${extra}<p class="error" role="alert"></p><footer><button type="button" class="b" data-cerrar>Cancelar</button><button type="submit" class="b primario">${esc(tx)}</button></footer></form>`;
    const f = d.querySelector('form');
    d.querySelector('[data-cerrar]').onclick = () => d.close();
    f.onsubmit = async (e) => {
      e.preventDefault(); const b = f.querySelector('[type=submit]'); if (b.disabled) return; b.disabled = true; f.querySelector('.error').textContent = '';
      const v = {};
      campos.filter((c) => c.n).forEach((c) => { const el = f.elements[c.n]; v[c.n] = c.tipo === 'casilla' ? el.checked : c.tipo === 'numero' ? (el.value === '' ? null : num(el.value)) : c.tipo === 'hora' ? (el.value ? new Date(el.value).toISOString() : null) : (el.value.trim() || null); });
      try { await guardar(v, f); d.close(); } catch (err) { console.error(err); f.querySelector('.error').textContent = texto(err); } finally { b.disabled = false; }
    };
    d.showModal(); if (alAbrir) alAbrir(f);
  }
  const confirmar = (titulo, t, tx, fn) => formulario({ titulo, campos: [{ tipo: 'nota', t }], boton: tx, guardar: fn });

  // ---------- Datos ----------
  const LEER = {
    etapas: () => sb.from('can_etapas').select('*').eq('localidad_id', S.loc).order('orden').order('id'),
    tratos: () => sb.from('can_tratos').select('*').eq('localidad_id', S.loc).order('id', { ascending: false }),
    contactos: () => sb.from('can_contactos').select('*').eq('localidad_id', S.loc).order('nombre').order('id'),
    companias: () => sb.from('can_companias').select('*').eq('localidad_id', S.loc).order('nombre').order('id'),
    actividades: () => sb.from('can_actividades').select('*').eq('localidad_id', S.loc).is('hecha_en', null).order('vence').order('id'),
    plantillas: () => sb.from('can_plantillas').select('*').eq('localidad_id', S.loc).order('nombre').order('id'),
    secuencias: () => sb.from('can_secuencias').select('*').eq('localidad_id', S.loc).order('nombre').order('id'),
    proyectos: () => sb.from('proyectos').select('id, codigo, nombre, estado').eq('localidad_id', S.loc).order('id', { ascending: false }), equipo: () => sb.from('can_equipo').select('*').eq('localidad_id', S.loc).order('id'),
    pendientes: () => sb.from('can_conversaciones').select('id, contacto_id').eq('localidad_id', S.loc).eq('atendida', false).order('id')
  };
  async function cargar(...ts) { const loc = S.loc; const rs = await Promise.all((ts.length ? ts : Object.keys(LEER)).map(async (t) => [t, ok(await LEER[t]())])); if (loc === S.loc) rs.forEach(([t, d]) => { S[t] = d || []; }); }
  const guardarEn = async (tabla, v, id) => ok(id ? await sb.from(tabla).update(v).eq('id', id).select().single() : await sb.from(tabla).insert({ ...v, localidad_id: S.loc }).select().single());
  const de = (t, id) => S[t].find((x) => String(x.id) === String(id));
  const nombreTrato = (t) => [de('companias', t.compania_id)?.nombre, de('contactos', t.contacto_id)?.nombre].filter(Boolean).join(' · ');
  const nombreResp = (id) => S.responsables.find((r) => r.id === id)?.nombre || '';
  const proxima = (t) => S.actividades.filter((a) => a.trato_id === t.id && a.vence).sort((a, b) => a.vence.localeCompare(b.vence))[0];
  const empresa = () => S.empresas.find((e) => e.id === S.loc) || {};
  const ops = {
    companias: () => S.companias.filter((c) => c.activo).map((c) => [c.id, c.nombre]), contactos: () => S.contactos.filter((c) => c.activo).map((c) => [c.id, c.nombre + (c.compania_id ? ` · ${de('companias', c.compania_id)?.nombre || ''}` : '')]),
    responsables: () => S.responsables.map((r) => [r.id, r.nombre]), etapas: (tipo) => S.etapas.filter((e) => e.activo && (!tipo || e.tipo === tipo)).map((e) => [e.id, tipo ? e.nombre : `${TIPO[e.tipo].varios} · ${e.nombre}`]), origenes: () => ORIGENES
  };

  // ---------- Comunicación: abre WhatsApp, correo o teléfono y deja registro ----------
  const telefono = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 8 ? `502${d}` : d; };
  const rellenar = (t, c) => String(t || '').replace(/\{nombre\}/g, c?.nombre || '').replace(/\{empresa\}/g, empresa().nombre_comercial || '').replace(/\{usuario\}/g, S.perfil?.nombre || '').replace(/\{compania\}/g, de('companias', c?.compania_id)?.nombre || '');
  const enlaceDe = (canal, c, txt, asunto) => (canal === 'WHATSAPP' ? `https://wa.me/${telefono(c.telefono)}?text=${encodeURIComponent(txt || '')}` : canal === 'CORREO' ? `mailto:${encodeURIComponent(c.correo || '').replace('%40', '@')}?subject=${encodeURIComponent(asunto || '')}&body=${encodeURIComponent(txt || '')}` : canal === 'SMS' ? `sms:+${telefono(c.telefono)}?body=${encodeURIComponent(txt || '')}` : `tel:+${telefono(c.telefono)}`);
  const abrirCanal = (canal, c, txt, asunto) => { const u = enlaceDe(canal, c, txt, asunto); if (canal === 'WHATSAPP') window.open(u, '_blank', 'noopener'); else location.href = u; };
  const puedeCanal = (canal, c) => !!c && (canal === 'CORREO' ? /@/.test(c.correo || '') : telefono(c.telefono).length >= 8);
  function comunicar(canal, contacto, trato, inicial = '') {
    if (!puedeCanal(canal, contacto)) return aviso(canal === 'CORREO' ? 'El contacto no tiene correo' : 'El contacto no tiene teléfono');
    if (!S.editar) return abrirCanal(canal, contacto, inicial); // Quien solo consulta puede comunicarse, pero no registrar.
    const ps = S.plantillas.filter((p) => p.canal === canal && p.activo), llamada = canal === 'LLAMADA';
    formulario({
      titulo: llamada ? `Llamar a ${contacto.nombre}` : `${canal === 'CORREO' ? 'Correo' : 'WhatsApp'} a ${contacto.nombre}`, boton: llamada ? 'Guardar resultado' : 'Abrir y registrar',
      campos: [...(ps.length ? [{ n: 'plantilla', t: llamada ? 'Guion de llamada' : 'Plantilla', tipo: 'lista', ops: ps.map((p) => [p.id, p.nombre]), todo: true }] : []), ...(canal === 'CORREO' ? [{ n: 'asunto', t: 'Asunto', todo: true }] : []), { n: 'texto', t: llamada ? 'Resultado de la llamada' : 'Mensaje', v: inicial, tipo: 'area', filas: 6, req: true }],
      extra: llamada ? `<p><a class="b" href="${esc(enlaceDe('LLAMADA', contacto))}">${icono('phone')} <span>Marcar</span> <span data-no-traducir>${esc(contacto.telefono)}</span></a></p><p class="panel" id="com-guion" style="white-space:pre-wrap" data-no-traducir hidden></p>` : '',
      alAbrir: (f) => f.elements.plantilla?.addEventListener('change', () => { const p = de('plantillas', f.elements.plantilla.value); if (llamada) { const g = $('com-guion'); g.textContent = p ? rellenar(p.texto, contacto) : ''; g.hidden = !p; return; } if (p) { f.elements.texto.value = rellenar(p.texto, contacto); if (f.elements.asunto) f.elements.asunto.value = rellenar(p.asunto, contacto); } }),
      guardar: async (v) => {
        if (!llamada) abrirCanal(canal, contacto, v.texto, v.asunto);
        await guardarEn('can_conversaciones', { contacto_id: contacto.id, trato_id: trato?.id || null, canal, direccion: 'SALIENTE', texto: (v.asunto ? `${v.asunto}\n` : '') + v.texto });
        aviso('Comunicación registrada'); if (trato) abrirFicha(trato.id); else rutear();
      }
    });
  }

  // ---------- Prospectos y negociaciones ----------
  const V = { modo: 'tablero', resp: '', buscar: '' };
  const etiquetaAct = (t) => { if (t.estado !== 'ABIERTO') return ''; const a = proxima(t); if (!a) return `<span class="et c-pizarra">${icono('calendar-off')} Sin actividad</span>`; const d = dia(a.vence), h = hoy(); return `<span class="et ${d < h || new Date(a.vence) < new Date() ? 'c-rojo' : d === h ? 'c-ambar' : 'c-verde'}">${icono(ACT[a.tipo][0])} ${d === h ? 'Hoy' : fecha(d).slice(0, 5)}</span>`; };
  const PRI = { ALTA: 'c-rojo', MEDIA: 'c-ambar', BAJA: 'c-pizarra' };
  function tarjeta(t) {
    const r = nombreResp(t.responsable_id);
    return `<div class="trato" role="button" tabindex="0" ${S.editar ? 'draggable="true"' : ''} data-a="ficha" data-id="${t.id}"><b>${esc(t.titulo)}</b><small>${esc(nombreTrato(t) || 'Sin contacto')}</small><div class="pie"><span class="valor">${Q(t.valor)}</span>${t.prioridad === 'ALTA' ? '<span class="et c-rojo">Alta</span>' : ''}${etiquetaAct(t)}${r ? `<span class="inicial" title="${esc(r)}">${esc(r.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase())}</span>` : ''}</div></div>`;
  }
  const filtrados = (tipo) => { const b = V.buscar.toLowerCase(); return S.tratos.filter((t) => t.tipo === tipo && (!V.resp || t.responsable_id === V.resp) && (!b || `${t.titulo} ${nombreTrato(t)} ${t.numero} ${t.origen || ''}`.toLowerCase().includes(b))); };
  function pintarEmbudo(tipo) {
    const T = TIPO[tipo], es = S.etapas.filter((e) => e.tipo === tipo && e.activo), xs = filtrados(tipo), ab = xs.filter((t) => t.estado === 'ABIERTO'), lim = Date.now() - 30 * 864e5;
    const cuerpo = V.modo === 'tablero'
      ? `<div class="tablero">${es.map((e) => { const fin = e.cierre !== 'ABIERTA', ts = xs.filter((t) => t.etapa_id === e.id && (!fin || new Date(t.cerrado_en) > lim)); return `<section class="col c-${esc(e.color)} ${fin ? 'fin' : ''}" data-etapa="${e.id}" aria-label="${esc(e.nombre)}"><header><div><span>${esc(e.nombre)}</span><span>${ts.length}</span></div><small>${Q(suma(ts, (t) => t.valor))}${fin ? ' · 30 días' : ''}</small></header><div class="lista">${ts.map(tarjeta).join('')}</div>${S.editar && !fin ? boton('nuevo-trato', 'plus', 'Agregar', { tipo, etapa: e.id }, 'chico mas') : ''}</section>`; }).join('')}</div>`
      : `<div class="tabla tarj"><table><thead><tr><th>No.</th><th>Título</th><th>Etapa</th><th class="n">Valor</th><th>Responsable</th><th>Origen</th><th>Próxima actividad</th><th>Creado</th></tr></thead><tbody>${xs.map((t) => { const e = de('etapas', t.etapa_id); return `<tr data-a="ficha" data-id="${t.id}"><td>${t.numero}</td><td><b>${esc(t.titulo)}</b><small>${esc(nombreTrato(t))}</small></td><td><span class="et c-${esc(e?.color)}">${esc(e?.nombre)}</span></td><td class="n" data-t="Valor">${Q(t.valor)}</td><td data-t="Responsable">${esc(nombreResp(t.responsable_id))}</td><td data-t="Origen">${esc(t.origen || '')}</td><td>${etiquetaAct(t)}</td><td data-t="Creado">${fecha(t.creado_en)}</td></tr>`; }).join('') || `<tr><td colspan="8">Sin registros con ese filtro.</td></tr>`}</tbody></table></div>`;
    $('vista').innerHTML = `<div class="titulo"><h1>${T.varios}</h1><span class="suave">${ab.length} abiert${tipo === 'PROSPECTO' ? 'os' : 'as'} · ${Q(suma(ab, (t) => t.valor))}</span><span class="sep"></span>
      <input type="search" data-f="buscar" value="${esc(V.buscar)}" placeholder="Filtrar" aria-label="Filtrar"><select data-f="resp" aria-label="Responsable"><option value="">Todos los responsables</option>${S.responsables.map((r) => `<option value="${r.id}" ${V.resp === r.id ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select>
      <div class="seg"><button type="button" data-a="modo" data-m="tablero" aria-pressed="${V.modo === 'tablero'}">Tablero</button><button type="button" data-a="modo" data-m="lista" aria-pressed="${V.modo === 'lista'}">Lista</button></div>
      ${boton('csv', 'download', 'Exportar', { tipo })}${S.editar ? boton('nuevo-trato', 'plus', tipo === 'PROSPECTO' ? 'Nuevo prospecto' : 'Nueva negociación', { tipo }, 'primario') : ''}</div>${cuerpo}`;
  }
  function editarTrato(t, tipo, etapa) {
    const nuevo = !t; tipo = t?.tipo || tipo;
    formulario({
      titulo: nuevo ? (tipo === 'PROSPECTO' ? 'Nuevo prospecto' : 'Nueva negociación') : `Editar ${TIPO[tipo].uno} ${t.numero}`, boton: nuevo ? 'Crear' : 'Guardar',
      campos: [{ n: 'titulo', t: 'Título', v: t?.titulo, req: true, todo: true, max: 160 },
        { n: 'contacto', t: 'Contacto (elige o escribe uno nuevo)', tipo: 'sugerido', ops: S.contactos.filter((c) => c.activo).map((c) => c.nombre), v: de('contactos', t?.contacto_id)?.nombre }, { n: 'compania', t: 'Compañía (elige o escribe una nueva)', tipo: 'sugerido', ops: S.companias.filter((c) => c.activo).map((c) => c.nombre), v: de('companias', t?.compania_id)?.nombre },
        ...(nuevo ? [{ n: 'telefono', t: 'Teléfono del contacto', tipo: 'tel' }, { n: 'correo', t: 'Correo del contacto', tipo: 'correo' }] : []),
        { n: 'valor', t: 'Valor estimado (Q)', tipo: 'numero', v: t?.valor ?? '' }, ...(nuevo ? [{ n: 'etapa_id', t: 'Etapa', tipo: 'lista', req: true, ops: S.etapas.filter((e) => e.tipo === tipo && e.activo && e.cierre === 'ABIERTA').map((e) => [e.id, e.nombre]), v: etapa }] : []),
        { n: 'responsable_id', t: 'Responsable', tipo: 'lista', ops: ops.responsables(), v: t ? t.responsable_id : S.responsables.some((r) => r.id === S.perfil.id) ? S.perfil.id : '' }, { n: 'origen', t: 'Origen', tipo: 'lista', ops: ORIGENES.map((o) => [o, o]), v: t?.origen },
        { n: 'prioridad', t: 'Prioridad', tipo: 'lista', req: true, ops: [['ALTA', 'Alta'], ['MEDIA', 'Media'], ['BAJA', 'Baja']], v: t?.prioridad || 'MEDIA' }, { n: 'cierre_previsto', t: 'Cierre previsto', tipo: 'fecha', v: t?.cierre_previsto }, ...(S.proyectos.length ? [{ n: 'proyecto_id', t: 'Proyecto del Financiero', tipo: 'lista', ops: S.proyectos.map((p) => [p.id, `${p.codigo} · ${p.nombre}`]), v: t?.proyecto_id }] : []), { n: 'notas', t: 'Notas', tipo: 'area', v: t?.notas }],
      guardar: async (v) => {
        const { contacto, compania, telefono: tel, correo, ...d } = v, igual = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
        d.valor = d.valor || 0; d.compania_id = null; d.contacto_id = null;
        if (compania) d.compania_id = (de('companias', t?.compania_id)?.nombre === compania ? t.compania_id : S.companias.find((x) => x.activo && igual(x.nombre, compania))?.id) || (await guardarEn('can_companias', { nombre: compania })).id;
        if (contacto) d.contacto_id = (de('contactos', t?.contacto_id)?.nombre === contacto ? t.contacto_id : S.contactos.find((x) => x.activo && igual(x.nombre, contacto) && (!d.compania_id || !x.compania_id || x.compania_id === d.compania_id))?.id) || (await guardarEn('can_contactos', { nombre: contacto, compania_id: d.compania_id, telefono: tel || null, correo: correo || null, origen: d.origen })).id;
        const r = await guardarEn('can_tratos', nuevo ? { ...d, tipo } : d, t?.id);
        await cargar('tratos', 'contactos', 'companias', 'actividades'); aviso(nuevo ? 'Registro creado' : 'Cambios guardados'); rutear(); abrirFicha(r.id);
      }
    });
  }
  async function mover(id, etapaId) {
    const t = de('tratos', id), e = de('etapas', etapaId); if (!t || !e || t.etapa_id === e.id) return;
    const poner = async (extra = {}) => { await guardarEn('can_tratos', { etapa_id: e.id, ...extra }, t.id); await cargar('tratos', 'actividades'); aviso(`${t.titulo}: ${e.nombre}`); rutear(); if (!$('ficha').hidden) abrirFicha(t.id); };
    if (e.cierre === 'PERDIDA') return formulario({ titulo: `Pasar a ${e.nombre}`, boton: e.nombre, campos: [{ n: 'motivo_perdida', t: '¿Por qué no se cerró?', tipo: 'sugerido', ops: ['Precio', 'Eligió a la competencia', 'Sin presupuesto', 'No responde', 'No es el momento', 'No cumple el perfil'], req: true, todo: true, max: 160 }], guardar: (v) => poner(v) });
    if (t.tipo === 'PROSPECTO' && e.cierre === 'GANADA') return convertir(t);
    await intentar(() => poner());
  }
  const convertir = (t) => confirmar('Convertir en negociación', `«${t.titulo}» pasará a Negociaciones con su contacto, compañía y actividades pendientes.`, 'Convertir', async () => { const id = ok(await sb.rpc('can_convertir', { p_id: t.id })); await cargar('tratos', 'actividades'); aviso('Prospecto convertido'); location.hash = '#/negociaciones'; rutear(); abrirFicha(id); });

  // ---------- Ficha ----------
  let fichaId = null;
  const cerrarFicha = () => { fichaId = null; $('ficha').hidden = true; $('velo').hidden = true; };
  async function abrirFicha(id) {
    const t = de('tratos', id); if (!t) return; fichaId = t.id;
    const z = $('ficha'), c = de('contactos', t.contacto_id), m = de('companias', t.compania_id), es = S.etapas.filter((e) => e.tipo === t.tipo && e.activo), io = es.findIndex((e) => e.id === t.etapa_id);
    z.hidden = false; $('velo').hidden = false;
    const cab = `<div class="cab"><div><span class="suave">${t.tipo === 'PROSPECTO' ? 'Prospecto' : 'Negociación'} ${t.numero} · ${esc(t.creado_por_nombre || '')} ${fecha(t.creado_en)}</span><h1>${esc(t.titulo)}</h1></div>${S.editar ? boton('editar-trato', 'pencil', 'Editar', { id: t.id }) : ''}<button type="button" class="b icono" data-a="cerrar-ficha" aria-label="Cerrar">${icono('x')}</button></div>
      <div class="etapas">${es.map((e, i) => `<button type="button" class="c-${esc(e.color)} ${t.estado !== 'PERDIDO' && i < io && e.cierre === 'ABIERTA' ? 'ya' : ''}" ${e.id === t.etapa_id ? 'aria-current="step"' : ''} ${S.editar ? `data-a="mover" data-id="${t.id}" data-etapa="${e.id}"` : 'disabled'}>${esc(e.nombre)}</button>`).join('')}</div>
      <div class="botones">${c ? boton('comunicar', 'phone', 'Llamar', { canal: 'LLAMADA', id: c.id, trato: t.id }) + boton('comunicar', 'brand-whatsapp', 'WhatsApp', { canal: 'WHATSAPP', id: c.id, trato: t.id }) + boton('comunicar', 'mail', 'Correo', { canal: 'CORREO', id: c.id, trato: t.id }) + (S.editar ? boton('llamar-wa', 'brand-whatsapp', 'Llamar por WhatsApp', { id: c.id, trato: t.id }) + boton('invitar-llamar', 'phone-incoming', 'Invitar a llamar', { id: c.id, trato: t.id }) : '') : ''}${S.editar ? boton('nueva-act', 'calendar-plus', 'Programar actividad', { trato: t.id }) + (S.secuencias.some((s) => s.activo) ? boton('aplicar-sec', 'list-check', 'Aplicar secuencia', { trato: t.id }) : '') + (c ? boton('asistente', 'microphone', 'Asistente de llamada', { id: c.id, trato: t.id }) : '') + (t.tipo === 'PROSPECTO' ? (t.estado === 'ABIERTO' ? boton('convertir', 'arrow-right', 'Convertir en negociación', { id: t.id }, 'primario') : '') : boton('cotizar', 'file-invoice', 'Cotizar', { trato: t.id }, 'primario') + boton('nuevo-cobro', 'credit-card', 'Cobro', { trato: t.id })) : ''}</div>
      <div class="panel datos">${[['Valor', Q(t.valor)], ['Contacto', c?.nombre], ['Teléfono', c?.telefono], ['Correo', c?.correo], ['Compañía', m?.nombre, m && `#/companias/${m.id}`], ['Proyecto', (() => { const p = de('proyectos', t.proyecto_id); return p && `${p.codigo} · ${p.nombre}`; })()], ['Responsable', nombreResp(t.responsable_id) || 'Sin asignar'], ['Origen', t.origen], ['Prioridad', { ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' }[t.prioridad]], ['Cierre previsto', fecha(t.cierre_previsto)], ['En esta etapa', t.estado === 'ABIERTO' ? `${dias(t.etapa_desde)} días` : ''], ['Motivo de pérdida', t.motivo_perdida], ['Notas', t.notas]].filter((x) => x[1]).map(([a, b, u]) => `<div><span>${a}</span><b>${u ? `<a href="${u}">${esc(b)}</a>` : esc(b)}</b></div>`).join('')}</div>`;
    const acts = S.actividades.filter((a) => a.trato_id === t.id);
    z.innerHTML = `${cab}<section class="panel"><h2>Actividades pendientes</h2><div class="lista-act">${acts.map((a) => filaAct(a, false)).join('') || '<p class="suave">Sin actividades programadas.</p>'}</div></section><div id="ficha-doc"></div><div id="ficha-mas"></div><section class="panel"><h2>Historial</h2><div id="ficha-hist" class="linea"><p class="suave">Leyendo…</p></div></section>`;
    if (t.tipo === 'NEGOCIO' && window.CAN.documentosFicha) window.CAN.documentosFicha(t, $('ficha-doc'));
    window.CAN.masFicha?.(t, $('ficha-mas'));
    await intentar(async () => {
      const [h, a, v] = (await Promise.all([sb.from('can_historial').select('*').eq('trato_id', t.id).order('id', { ascending: false }).limit(200), sb.from('can_actividades').select('*').eq('trato_id', t.id).not('hecha_en', 'is', null).order('hecha_en', { ascending: false }).limit(200), sb.from('can_conversaciones').select('*').eq('trato_id', t.id).order('id', { ascending: false }).limit(200)])).map(ok);
      if (fichaId !== t.id) return;
      const E = { 'CREACIÓN': ['sparkles', 'Creado'], ETAPA: ['arrows-right', 'Cambio de etapa'], VALOR: ['coin', 'Cambio de valor'], RESPONSABLE: ['user', 'Responsable'], SECUENCIA: ['list-check', 'Secuencia aplicada'], FIRMA: ['signature', 'Documento'] };
      const todo = [...h.map((x) => ({ f: x.fecha, i: E[x.evento]?.[0] || 'point', t: E[x.evento]?.[1] || x.evento, d: x.detalle, u: x.usuario })), ...a.map((x) => ({ f: x.hecha_en, i: ACT[x.tipo][0], t: `${ACT[x.tipo][1]} realizada: ${x.asunto}`, d: x.resultado, u: x.modificado_por_nombre })), ...v.map((x) => ({ f: x.creado_en, i: x.canal === 'WHATSAPP' ? 'brand-whatsapp' : x.canal === 'LLAMADA' ? 'phone' : x.canal === 'CORREO' ? 'mail' : 'message', t: x.direccion === 'ENTRANTE' ? 'Mensaje recibido' : 'Mensaje enviado', d: x.texto, u: x.creado_por_nombre }))].sort((x, y) => new Date(y.f) - new Date(x.f));
      $('ficha-hist').innerHTML = todo.map((x) => `<div>${icono(x.i)}<div><b>${esc(x.t)}</b><p>${esc(x.d || '')}</p><small>${fechaHora(x.f)} · ${esc(x.u || '')}</small></div></div>`).join('') || '<p class="suave">Sin historial.</p>';
    });
  }

  // ---------- Actividades ----------
  function filaAct(a, conTrato = true) {
    const t = conTrato && de('tratos', a.trato_id), tarde = a.vence && new Date(a.vence) < new Date();
    return `<div class="act ${tarde ? 'tarde' : ''}">${S.editar ? `<button type="button" class="hacer" data-a="hacer" data-id="${a.id}" aria-label="Marcar como realizada: ${esc(a.asunto)}">${icono('check')}</button>` : ''}<div><b>${esc(a.asunto)}</b>${a.detalle ? `<p>${esc(a.detalle)}</p>` : ''}<small>${icono(ACT[a.tipo][0])} ${ACT[a.tipo][1]} · <span class="${tarde ? 'error' : ''}">${a.vence ? fechaHora(a.vence) : 'Sin fecha'}</span>${a.responsable_id ? ` · ${esc(nombreResp(a.responsable_id))}` : ''}${a.automatica ? ' · Automática' : ''}</small>${a.enlace ? `<small><a href="${esc(a.enlace)}" target="_blank" rel="noopener">${icono('video')} Entrar a la reunión</a></small>` : ''}${t ? `<small>${esc(t.titulo)}</small>` : ''}</div>${t ? boton('ficha', 'external-link', 'Abrir', { id: t.id }, 'chico') : ''}${S.editar ? boton('editar-act', 'pencil', 'Editar', { id: a.id }, 'chico') : ''}</div>`;
  }
  function editarAct(a, trato) {
    formulario({
      titulo: a ? 'Editar actividad' : 'Programar actividad',
      campos: [{ n: 'asunto', t: 'Asunto', v: a?.asunto, req: true, todo: true, max: 200 }, { n: 'tipo', t: 'Tipo', tipo: 'lista', req: true, ops: Object.entries(ACT).map(([k, x]) => [k, x[1]]), v: a?.tipo || 'LLAMADA' }, { n: 'vence', t: 'Fecha y hora', tipo: 'hora', v: a ? paraCampo(a.vence) : paraCampo(Date.now() + 864e5), req: true }, { n: 'responsable_id', t: 'Responsable', tipo: 'lista', ops: ops.responsables(), v: a ? a.responsable_id : trato?.responsable_id || S.perfil.id }, { n: 'enlace', t: 'Enlace de la videollamada (https://…)', tipo: 'url', v: a?.enlace, todo: true }, { n: 'detalle', t: 'Detalle', tipo: 'area', v: a?.detalle }],
      extra: `<div><button type="button" class="b chico" data-sala>${icono('video')} Crear sala de videollamada</button> <small class="suave">Crea una sala con nombre secreto en meet.jit.si; también puedes pegar un enlace de Meet, Zoom o Teams.</small></div>`,
      alAbrir: (f) => { f.querySelector('[data-sala]').onclick = () => { f.elements.enlace.value = window.CAN.salaNueva(); if (f.elements.tipo.value !== 'REUNIÓN') f.elements.tipo.value = 'REUNIÓN'; }; },
      guardar: async (v) => { await guardarEn('can_actividades', a ? v : { ...v, trato_id: trato?.id || null, contacto_id: trato?.contacto_id || null }, a?.id); await cargar('actividades'); aviso('Actividad guardada'); rutear(); if (fichaId) abrirFicha(fichaId); }
    });
  }
  function pintarInicio() {
    const ab = S.tratos.filter((t) => t.estado === 'ABIERTO'), neg = ab.filter((t) => t.tipo === 'NEGOCIO'), mes = hoy().slice(0, 7), gan = S.tratos.filter((t) => t.tipo === 'NEGOCIO' && t.estado === 'GANADO' && dia(t.cerrado_en).startsWith(mes)), h = hoy();
    const mias = S.actividades.filter((a) => !V.resp || a.responsable_id === V.resp), g = [['Vencidas', mias.filter((a) => a.vence && dia(a.vence) < h)], ['Hoy', mias.filter((a) => a.vence && dia(a.vence) === h)], ['Próximas', mias.filter((a) => !a.vence || dia(a.vence) > h).slice(0, 30)]], sin = ab.filter((t) => !proxima(t));
    $('vista').innerHTML = `<div class="titulo"><h1>Inicio</h1><span class="suave">${esc(empresa().nombre_comercial || '')}</span><span class="sep"></span><select data-f="resp" aria-label="Responsable"><option value="">Todos los responsables</option>${S.responsables.map((r) => `<option value="${r.id}" ${V.resp === r.id ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select>${S.editar ? boton('nueva-act', 'calendar-plus', 'Actividad') : ''}</div>
      <div class="kpis"><div class="kpi"><span>Prospectos abiertos</span><b>${ab.length - neg.length}</b></div><div class="kpi"><span>Negociaciones abiertas</span><b>${neg.length}</b><small>${Q(suma(neg, (t) => t.valor))}</small></div><div class="kpi"><span>Pronóstico ponderado</span><b>${Q(suma(neg, (t) => t.valor * num(de('etapas', t.etapa_id)?.probabilidad) / 100))}</b></div><div class="kpi"><span>Ganado este mes</span><b>${Q(suma(gan, (t) => t.valor))}</b><small>${gan.length} negociaciones</small></div><div class="kpi"><span>Mensajes por atender</span><b>${S.pendientes?.length || 0}</b></div></div>
      <div class="rejilla llena">${g.map(([n, xs]) => `<section class="panel"><h2>${n} <span class="suave">${xs.length}</span></h2><div class="lista-act">${xs.map((a) => filaAct(a)).join('') || '<p class="suave">Nada pendiente.</p>'}</div></section>`).join('')}<section class="panel"><h2>Sin próxima actividad <span class="suave">${sin.length}</span></h2><div class="lista-act">${sin.slice(0, 30).map((t) => `<div class="act"><div><b>${esc(t.titulo)}</b><small>${esc(nombreTrato(t))}</small><small>${esc(de('etapas', t.etapa_id)?.nombre)} · ${dias(t.etapa_desde)} días en la etapa</small></div>${boton('ficha', 'external-link', 'Abrir', { id: t.id }, 'chico')}</div>`).join('') || '<p class="suave">Todos tienen seguimiento.</p>'}</div></section></div>`;
  }

  // ---------- Contactos y compañías ----------
  const B = { contactos: '', companias: '' };
  function pintarContactos() {
    const b = B.contactos.toLowerCase(), nom = new Map(S.companias.map((c) => [c.id, c.nombre])), xs = S.contactos.filter((c) => c.activo && (!b || `${c.nombre} ${c.telefono} ${c.correo} ${nom.get(c.compania_id)}`.toLowerCase().includes(b)));
    $('vista').innerHTML = `<div class="titulo"><h1>Contactos</h1><span class="suave">${xs.length}${xs.length > 300 ? ' · se muestran 300: usa el buscador para ver los demás' : ''}</span><span class="sep"></span><input type="search" data-f="contactos" value="${esc(B.contactos)}" placeholder="Nombre, teléfono o correo" aria-label="Buscar contacto">${S.editar ? boton('editar-con', 'user-plus', 'Nuevo contacto', {}, 'primario') : ''}</div>
      ${xs.length ? `<div class="tabla tarj"><table><thead><tr><th>Nombre</th><th>Compañía</th><th>Teléfono</th><th>Correo</th><th>Origen</th><th>Publicidad</th><th></th></tr></thead><tbody>${xs.slice(0, 300).map((c) => `<tr><td><b>${esc(c.nombre)}</b><small>${esc(c.puesto || '')}</small></td><td data-t="Compañía">${nom.has(c.compania_id) ? `<a href="#/companias/${c.compania_id}">${esc(nom.get(c.compania_id))}</a>` : ''}</td><td>${esc(c.telefono || '')}</td><td>${esc(c.correo || '')}</td><td data-t="Origen">${esc(c.origen || '')}</td><td data-t="Publicidad">${c.acepta_marketing ? 'Acepta' : 'No'}</td><td><div class="acc">${puedeCanal('WHATSAPP', c) ? boton('comunicar', 'brand-whatsapp', 'WhatsApp', { canal: 'WHATSAPP', id: c.id }, 'chico') : ''}${puedeCanal('CORREO', c) ? boton('comunicar', 'mail', 'Correo', { canal: 'CORREO', id: c.id }, 'chico') : ''}${S.editar ? boton('editar-con', 'pencil', 'Editar', { id: c.id }, 'chico') : ''}</div></td></tr>`).join('')}</tbody></table></div>` : vacio('address-book', b ? 'Ningún contacto coincide.' : 'Aquí estarán las personas con las que hablas.')}`;
  }
  const editarContacto = (c) => formulario({ titulo: c ? 'Editar contacto' : 'Nuevo contacto', campos: [{ n: 'nombre', t: 'Nombre', v: c?.nombre, req: true, max: 120 }, { n: 'puesto', t: 'Puesto', v: c?.puesto }, { n: 'telefono', t: 'Teléfono', tipo: 'tel', v: c?.telefono }, { n: 'correo', t: 'Correo', tipo: 'correo', v: c?.correo }, { n: 'compania_id', t: 'Compañía', tipo: 'lista', ops: ops.companias(), v: c?.compania_id }, { n: 'origen', t: 'Origen', tipo: 'lista', ops: ORIGENES.map((o) => [o, o]), v: c?.origen }, { n: 'notas', t: 'Notas', tipo: 'area', v: c?.notas }, { n: 'acepta_marketing', t: 'Aceptó recibir publicidad', tipo: 'casilla', v: c?.acepta_marketing }, ...(c ? [{ n: 'activo', t: 'Activo', tipo: 'casilla', v: c.activo }] : [])], guardar: async (v) => { await guardarEn('can_contactos', v, c?.id); await cargar('contactos'); aviso('Contacto guardado'); rutear(); } });
  const editarCompania = (c) => formulario({ titulo: c ? 'Editar compañía' : 'Nueva compañía', campos: [...(c?.cliente_id ? [{ tipo: 'nota', t: `Es el cliente ${c.nombre} del Financiero: nombre, teléfono, correo y dirección se cambian en los dos sistemas. El NIT se cambia en el catálogo de clientes.` }] : []), { n: 'nombre', t: 'Nombre', v: c?.nombre, req: true, max: 160 }, ...(c?.cliente_id ? [] : [{ n: 'nit', t: 'NIT', v: c?.nit }]), { n: 'giro', t: 'Giro', v: c?.giro }, { n: 'telefono', t: 'Teléfono', tipo: 'tel', v: c?.telefono }, { n: 'correo', t: 'Correo', tipo: 'correo', v: c?.correo }, { n: 'sitio', t: 'Sitio web', v: c?.sitio }, { n: 'direccion', t: 'Dirección', v: c?.direccion, todo: true }, { n: 'notas', t: 'Notas', tipo: 'area', v: c?.notas }, ...(c && !c.cliente_id ? [{ n: 'activo', t: 'Activa', tipo: 'casilla', v: c.activo }] : [])], guardar: async (v) => {
    if (c?.cliente_id && ['nombre', 'telefono', 'correo', 'direccion'].some((k) => (v[k] || '') !== (c[k] || ''))) { const { nombre, telefono: tel, correo, direccion } = v, r = ok(await sb.from('clientes').update({ nombre, telefono: tel, correo, direccion }).eq('id', c.cliente_id).select('id')); if (!r.length) throw new Error('Tu rol no permite cambiar el catálogo de clientes. Deja igual el nombre, teléfono, correo y dirección.'); }
    await guardarEn('can_companias', v, c?.id); await cargar('companias'); aviso('Compañía guardada'); rutear(); } });

  // ---------- Menú y rutas ----------
  const MENU = [['', [['inicio', 'home', 'Inicio']]], ['Clientes', [['prospectos', 'user-search', 'Prospectos'], ['negociaciones', 'filter-dollar', 'Negociaciones'], ['contactos', 'address-book', 'Contactos'], ['companias', 'building', 'Compañías']]], ['Ventas', [['cotizaciones', 'file-invoice', 'Cotizaciones'], ['facturas', 'receipt', 'Facturas'], ['cobros', 'credit-card', 'Pagos en línea'], ['catalogo', 'packages', 'Catálogo e inventario'], ['tienda', 'building-store', 'Tienda y pedidos']]], ['Equipo', [['calendario', 'calendar', 'Calendario'], ['chat', 'message-circle', 'Chat del equipo'], ['archivos', 'folder', 'Archivos'], ['documentos', 'signature', 'Documentos y firma']]],
    ['Automatización', [['secuencias', 'list-check', 'Automatización de ventas'], ['reglas', 'bolt', 'Reglas y disparadores']]], ['Comunicación', [['centro', 'messages', 'Contact center'], ['central', 'phone-call', 'Central telefónica'], ['marketing', 'speakerphone', 'Marketing']]], ['Análisis', [['inteligencia', 'chart-histogram', 'Inteligencia de ventas'], ['informes', 'report-analytics', 'Informes del Financiero']]], ['Ajustes', [['etapas', 'settings', 'Etapas, permisos y API']]]];
  const ALIAS = { paginas: 'marketing', equipo: 'etapas', api: 'etapas' };
  const PANT = { inicio: pintarInicio, prospectos: () => pintarEmbudo('PROSPECTO'), negociaciones: () => pintarEmbudo('NEGOCIO'), contactos: pintarContactos };
  const ruta = () => location.hash.replace(/^#\//, '').split('/')[0] || 'inicio', rutaId = () => location.hash.replace(/^#\//, '').split('/')[1] || '';
  function rutear() {
    if (!S.loc) return; const r = PANT[ruta()] ? ruta() : 'inicio';
    $('nav').innerHTML = MENU.map(([g, xs]) => (g ? `<b>${g}</b>` : '') + xs.map(([id, ic, t]) => `<a href="#/${id}" ${id === (ALIAS[r] || r) ? 'class="activo" aria-current="page"' : ''}>${icono(ic)} ${t}${id === 'centro' && S.pendientes?.length ? `<em>${S.pendientes.length}</em>` : ''}</a>`).join('')).join('');
    if (!S.etapas.length) { $('vista').innerHTML = `<div class="panel">${vacio('columns-3', 'Esta empresa todavía no usa Canalización Clientes. Al prepararla se crean las etapas de prospectos y negociaciones, una secuencia y dos plantillas; todo se puede cambiar después.', S.editar ? boton('iniciar', 'player-play', 'Preparar la empresa', {}, 'primario') : '')}</div>`; return; }
    intentar(async () => PANT[r]());
  }
  // Mensajes nuevos del chat web, la tienda y los formularios: se revisan cada 30 segundos.
  setInterval(() => { if (!S.loc || $('app').hidden || document.hidden || !S.etapas.length) return; const antes = S.pendientes?.length; cargar('pendientes').then(() => { if (S.pendientes.length === antes) return; if (S.pendientes.length > antes) aviso('Hay mensajes nuevos por atender'); if (ruta() === 'centro' && !$('dialogo').open && !document.querySelector('.redactar textarea')?.value) return rutear(); const a = document.querySelector('.lateral nav a[href="#/centro"]'); a?.querySelector('em')?.remove(); if (S.pendientes.length) a?.insertAdjacentHTML('beforeend', `<em>${S.pendientes.length}</em>`); }).catch(() => {}); }, 30000);
  async function elegirEmpresa(id) {
    S.loc = Number(id); try { localStorage.setItem('can.empresa', S.loc); } catch (_) { /* sin almacenamiento */ }
    cerrarFicha(); $('vista').innerHTML = '<p class="suave">Cargando…</p>'; const org = empresa().organizacion_id;
    await intentar(async () => { const loc = S.loc; S.editar = S.orgsEditar.includes(org); const [r] = await Promise.all([sb.rpc('can_responsables', { p_loc: loc }), cargar()]); if (loc !== S.loc) return; S.responsables = ok(r) || []; document.querySelector('.superior [data-a="nuevo-trato"]').hidden = !S.editar || !S.etapas.length; window.CAN.limpiar?.(); rutear(); });
  }

  const csv = (nombre, cab, filas) => { const c = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`; return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + [cab, ...filas].map((f) => f.map(c).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = `${nombre}_${hoy()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

  // ---------- Acciones ----------
  const ACC = {
    menu: () => { const l = $('lateral').classList.toggle('abierto'); $('velo').hidden = !l; }, salir: () => sb.auth.signOut(),
    iniciar: () => intentar(async () => { ok(await sb.rpc('can_iniciar', { p_loc: S.loc })); await elegirEmpresa(S.loc); aviso('Empresa preparada'); }),
    'nuevo-trato': (d) => editarTrato(null, d.tipo, d.etapa), 'editar-trato': (d) => editarTrato(de('tratos', d.id)), ficha: (d) => { $('hallazgos').hidden = true; abrirFicha(d.id); }, 'cerrar-ficha': cerrarFicha,
    mover: (d) => mover(d.id, Number(d.etapa)), convertir: (d) => convertir(de('tratos', d.id)), modo: (d) => { V.modo = d.m; rutear(); },
    comunicar: (d) => comunicar(d.canal, de('contactos', d.id), d.trato && de('tratos', d.trato)),
    'nueva-act': (d) => editarAct(null, d.trato && de('tratos', d.trato)), 'editar-act': (d) => editarAct(de('actividades', d.id)),
    hacer: (d) => { const a = de('actividades', d.id); formulario({ titulo: 'Actividad realizada', boton: 'Marcar realizada', campos: [{ tipo: 'nota', t: a.asunto }, { n: 'resultado', t: '¿Qué resultó? (opcional)', tipo: 'area' }], guardar: async (v) => { await guardarEn('can_actividades', { ...v, hecha_en: new Date().toISOString() }, a.id); await cargar('actividades'); aviso('Actividad realizada'); rutear(); if (fichaId) abrirFicha(fichaId); } }); },
    'aplicar-sec': (d) => formulario({ titulo: 'Aplicar secuencia', boton: 'Aplicar', campos: [{ n: 's', t: 'Secuencia', tipo: 'lista', req: true, todo: true, ops: S.secuencias.filter((s) => s.activo).map((s) => [s.id, `${s.nombre} (${s.pasos.length} pasos)`]) }], guardar: async (v) => { const n = ok(await sb.rpc('can_secuencia_aplicar', { p_trato: Number(d.trato), p_secuencia: Number(v.s) })); await cargar('actividades'); aviso(`Se programaron ${n} actividades`); rutear(); abrirFicha(d.trato); } }),
    'editar-con': (d) => editarContacto(d.id && de('contactos', d.id)), 'editar-com': (d) => editarCompania(d.id && de('companias', d.id)),
    csv: (d) => csv(TIPO[d.tipo].ruta, ['No.', 'Título', 'Etapa', 'Estado', 'Valor', 'Compañía', 'Contacto', 'Responsable', 'Origen', 'Prioridad', 'Cierre previsto', 'Creado', 'Motivo de pérdida'], filtrados(d.tipo).map((t) => [t.numero, t.titulo, de('etapas', t.etapa_id)?.nombre, t.estado, t.valor, de('companias', t.compania_id)?.nombre, de('contactos', t.contacto_id)?.nombre, nombreResp(t.responsable_id), t.origen, t.prioridad, t.cierre_previsto, dia(t.creado_en), t.motivo_perdida]))
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && ACC[b.dataset.a]) { ACC[b.dataset.a]({ ...b.dataset }, b); return; } if (e.target.id === 'velo') { cerrarFicha(); $('lateral').classList.remove('abierto'); } if (e.target.closest('.lateral nav a')) { $('lateral').classList.remove('abierto'); $('velo').hidden = true; } if (!e.target.closest('.buscar')) $('hallazgos').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('dialogo').open && fichaId) cerrarFicha(); if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.trato')) { e.preventDefault(); e.target.click(); } });
  let tF; const FILTRO = { resp: (v) => { V.resp = v; }, buscar: (v) => { V.buscar = v; }, contactos: (v) => { B.contactos = v; }, companias: (v) => { B.companias = v; } };
  document.addEventListener('input', (e) => {
    const k = e.target.dataset?.f; if (k && FILTRO[k]) { FILTRO[k](e.target.value); clearTimeout(tF); tF = setTimeout(() => { rutear(); const x = document.querySelector(`[data-f="${k}"]`); if (x && x.type === 'search') { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, k === 'resp' ? 0 : 250); }
    if (e.target.id === 'buscar') {
      const b = e.target.value.trim().toLowerCase(), z = $('hallazgos'); z.hidden = b.length < 2; if (z.hidden) return;
      const xs = S.tratos.filter((t) => `${t.titulo} ${nombreTrato(t)} ${de('contactos', t.contacto_id)?.telefono || ''} ${de('contactos', t.contacto_id)?.correo || ''}`.toLowerCase().includes(b)).slice(0, 12);
      const cs = S.companias.filter((c) => c.activo && `${c.nombre} ${c.nit || ''}`.toLowerCase().includes(b)).slice(0, 8);
      z.innerHTML = cs.map((c) => `<button type="button" data-a="ver-com" data-id="${c.id}"><b>${esc(c.nombre)}</b><small>Compañía${c.nit ? ` · NIT ${esc(c.nit)}` : ''}</small></button>`).join('') + xs.map((t) => `<button type="button" data-a="ficha" data-id="${t.id}"><b>${esc(t.titulo)}</b><small>${t.tipo === 'PROSPECTO' ? 'Prospecto' : 'Negociación'} · ${esc(nombreTrato(t))}</small></button>`).join('') || (cs.length ? '' : '<p class="suave">Sin resultados.</p>');
    }
  });
  // Arrastrar entre etapas
  let llevo = null;
  document.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.trato'); if (!c) return; llevo = c.dataset.id; c.classList.add('arrastra'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', llevo); });
  document.addEventListener('dragend', (e) => { llevo = null; e.target.classList?.remove('arrastra'); document.querySelectorAll('.col.sobre').forEach((c) => c.classList.remove('sobre')); });
  document.addEventListener('dragover', (e) => { const c = e.target.closest?.('.col'); if (!llevo || !c) return; e.preventDefault(); document.querySelectorAll('.col.sobre').forEach((x) => x !== c && x.classList.remove('sobre')); c.classList.add('sobre'); });
  document.addEventListener('drop', (e) => { const c = e.target.closest?.('.col'); if (!llevo || !c) return; e.preventDefault(); mover(llevo, Number(c.dataset.etapa)); });
  window.addEventListener('hashchange', () => { cerrarFicha(); rutear(); });
  $('empresa').addEventListener('change', (e) => elegirEmpresa(e.target.value));

  // ---------- Sesión: la misma del Financiero ----------
  const mostrarAcceso = (m = '') => { $('app').hidden = true; cerrarFicha(); $('acceso').hidden = false; $('acceso-msj').textContent = m; };
  $('f-entrar').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, b = f.querySelector('button'); b.disabled = true; $('acceso-msj').textContent = '';
    try {
      let correo = f.elements.correo.value.trim();
      if (!correo.includes('@')) correo = ok(await sb.rpc('correo_para_ingresar', { p_usuario: correo })) || 'x@x.invalid';
      ok(await sb.auth.signInWithPassword({ email: correo, password: f.elements.clave.value })); f.reset();
    } catch (err) { $('acceso-msj').textContent = /Invalid login/.test(err.message) ? 'El usuario o la contraseña no son correctos.' : texto(err); } finally { b.disabled = false; }
  });
  async function entrar(uid) {
    if (S.perfil?.id === uid && !$('app').hidden) return;
    try {
      const p = ok(await sb.from('perfiles').select('*').eq('id', uid).maybeSingle());
      if (!p?.activo) return mostrarAcceso('Tu cuenta todavía no está activa. Pide a un administrador que la active.');
      if (p.fecha_vence_clave && p.fecha_vence_clave <= hoy()) return mostrarAcceso('Tu contraseña venció. Entra al Financiero para crear una nueva.');
      const [v, ed] = (await Promise.all([sb.rpc('can_empresas'), sb.rpc('can_orgs', { p_editar: true })])).map(ok);
      let ls = v.length ? ok(await sb.from('localidades').select('id, codigo, nombre_comercial, organizacion_id, nit, direccion, telefonos, correos').in('id', v).order('id')) : [];
      if (p.rol_id !== 'superadministrador') { const pe = ok(await sb.from('perfil_empresas').select('localidad_id').eq('perfil_id', uid).eq('activo', true)) || []; if (pe.length) ls = ls.filter((l) => pe.some((x) => x.localidad_id === l.id)); }
      if (!ls.length) return mostrarAcceso('Tu rol no tiene acceso a Canalización Clientes.');
      Object.assign(S, { perfil: p, orgsEditar: ed, empresas: ls.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true })) });
      $('empresa').innerHTML = S.empresas.map((l) => `<option value="${l.id}">${esc(l.codigo)} · ${esc(l.nombre_comercial)}</option>`).join('');
      let g = null; try { g = Number(localStorage.getItem('can.empresa')); } catch (_) { /* sin almacenamiento */ }
      const pedida = Number(new URLSearchParams(location.search).get('empresa')); if (pedida) history.replaceState(null, '', location.pathname + location.hash);
      const id = [pedida, g, p.localidad_id, ls[0].id].find((x) => ls.some((l) => l.id === x)); $('empresa').value = id; $('quien').textContent = p.nombre || p.usuario;
      $('acceso').hidden = true; $('app').hidden = false; await elegirEmpresa(id);
    } catch (e) { console.error(e); mostrarAcceso(texto(e)); }
  }
  window.CAN = { S, sb, $, esc, num, Q, hoy, dia, fecha, fechaHora, dias, suma, icono, boton, ok, vacio, aviso, texto, intentar, formulario, confirmar, control, cargar, guardarEn, de, nombreTrato, nombreResp, proxima, empresa, ops, comunicar, abrirCanal, puedeCanal, enlaceDe, rutaId, TZ, paraCampo, filaAct, LEER, rellenar, abrirFicha, mover, rutear, ACC, PANT, FILTRO, ACT, TIPO, ORIGENES, COLORES, PRI, ruta, csv };
  sb.auth.onAuthStateChange((ev, s) => { if (!s) { S.perfil = null; mostrarAcceso(); } else if (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION') setTimeout(() => entrar(s.user.id), 0); });
})();
