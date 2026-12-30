// Hospital · Ingreso de pacientes (script 641): por emergencia (con triaje) o normal, con los registros asociados al ingreso,
// y la pantalla para llenar, imprimir y controlar la firma de sus documentos (hospital_documentos.js).
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const { baseHospital, exportar, col, kpi, marca, nomPac, opt, empresaDe, horaGt, botonesExp, r2, q } = window.HOSPITAL;
  const { completar, DOCS, RIESGOS, OBLIGA, PRIO, PARENTESCOS, esEmerg, aplica, baseDoc, inicial, formDoc, pendientes, imprimirDocs, imprimirTodos, datosEmpresa, sel, campo, inp } = window.HOS_DOCS;
  const hoy = () => fmt.hoy();
  const errorTxt = (e) => window.UI.traducirError(e);
  const FALTA = 'Falta instalar el script 641 (Ingreso y documentos) en Supabase.';
  const faltaScript = (ctx, e) => { ctx.pDet.innerHTML = `<p class="vacio">${/hos_documentos|hos_registrar_ingreso/.test(e?.message || '') ? FALTA : esc(errorTxt(e))}</p>`; };
  const ahoraLocal = () => { const g = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Guatemala' })); const p = (n) => String(n).padStart(2, '0'); return `${g.getFullYear()}-${p(g.getMonth() + 1)}-${p(g.getDate())}T${p(g.getHours())}:${p(g.getMinutes())}`; };
  const marcaDoc = (e, n = 1) => `<span class="pc-marca ${{ EMITIDO: 'pendiente', FIRMADO: 'aprobada', ANULADO: 'anulada' }[e]}">${e}${n > 1 ? ` · ${n}` : ''}</span>`;
  const estadoDocs = (v) => marcaDoc(v.every((r) => r.estado === 'FIRMADO') ? 'FIRMADO' : 'EMITIDO', v.length);
  let admisionElegida = null; // La que se abre al pasar de Ingreso a Documentos.

  // ===================== Ingreso de pacientes =====================
  // Lista a la izquierda y ficha a la derecha: el mismo formulario registra un ingreso nuevo y modifica uno abierto.
  const ASOCIADOS = [['hos_triaje', 'Triaje', 'hos-triaje', 'ti-ambulance'], ['hos_encamamientos', 'Encamamiento', 'hos-encamamiento', 'ti-bed'], ['hos_ordenes', 'Órdenes y farmacia', 'hos-ordenes', 'ti-pill'], ['hos_notas', 'Notas de evolución', 'hos-notas', 'ti-notes'], ['hos_kardex', 'Kardex', 'hos-kardex', 'ti-vaccine'], ['lab_resultados', 'Laboratorio', 'med-resultados-lab', 'ti-test-pipe'], ['img_informes', 'Imagen', 'med-informes-imagen', 'ti-radioactive'],
    ['hos_cirugias', 'Cirugías', 'hos-hoja-quirurgica', 'ti-medical-cross'], ['med_consentimientos', 'Consentimientos', 'med-consentimientos', 'ti-signature'], ['med_garantias', 'Garantías de seguro', 'med-garantias', 'ti-shield-check'], ['hos_cargos', 'Cargos de la cuenta', 'hos-cuenta', 'ti-file-invoice'], ['hos_epicrisis', 'Epicrisis', 'hos-epicrisis', 'ti-file-text']];
  const SIGNOS = { presion: ['Presión', 'Presión arterial', 'placeholder="120/80"'], frecuencia_cardiaca: ['Pulso', 'Frecuencia cardíaca', 0, 300, 1], temperatura: ['Temp. °C', 'Temperatura', 20, 45, 0.1], saturacion: ['SpO₂ %', 'Saturación de oxígeno', 0, 100, 1], glasgow: ['Glasgow', 'Escala de Glasgow (3 a 15)', 3, 15, 1], dolor: ['Dolor', 'Dolor (0 a 10)', 0, 10, 1] };
  const PAC = ['nombres', 'apellidos', 'dpi', 'fecha_nacimiento', 'genero', 'telefono', 'direccion', 'nit', 'tipo_sangre', 'alergias'];
  const MEDIOS = ['PROPIOS MEDIOS', 'BOMBEROS VOLUNTARIOS', 'BOMBEROS MUNICIPALES', 'CRUZ ROJA', 'AMBULANCIA PRIVADA', 'TRASLADO DE OTRO HOSPITAL', 'PNC', 'OTRO'], CAUSAS = ['ENFERMEDAD', 'ACCIDENTE DE TRÁNSITO', 'ACCIDENTE LABORAL', 'ACCIDENTE EN CASA', 'AGRESIÓN', 'INTOXICACIÓN', 'EMBARAZO O PARTO', 'OTRA'];
  const PROCED = ['CONSULTA MÉDICA', 'REFERIDO POR MÉDICO', 'TRASLADO DE OTRO HOSPITAL', 'CIRUGÍA PROGRAMADA', 'PARTO PROGRAMADO', 'OTRA'], TIPOS = ['HOSPITALIZACIÓN', 'CIRUGÍA AMBULATORIA', 'CONSULTA EXTERNA'], DESTINOS = ['OBSERVACIÓN', 'HOSPITALIZACIÓN', 'CIRUGÍA'];
  const plano = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const aLocal = (v) => (v ? new Date(new Date(v).getTime() - 6 * 36e5).toISOString().slice(0, 16) : '');
  // Si el valor guardado no está entre las opciones, se agrega: así al guardar no se pierde.
  const con = (ops, v) => (v && !ops.includes(v) ? [v, ...ops] : ops);
  window.PANTALLAS['hos-admision'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Ingreso de pacientes', icono: 'ti-door-enter', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Hospital · Registros' });
    const { sb } = ctx;
    let B = null, ads = [], abiertos = [], ver = 'ABIERTA', forma = '', buscar = '', modo = null, tab = 'DATOS', actual = null, conteo = {}, docs = [], tri = null, pendTriaje = [], emp = {}, pacSel = null, orig = {}, sucio = false, guardando = false;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-door-enter'); return; }
      try {
        B = await baseHospital(ctx); emp = await datosEmpresa(ctx);
        let qy = sb.from('hos_admisiones').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }).limit(500);
        if (ver !== 'TODAS') qy = qy.eq('estado', ver);
        if (forma === 'EMERGENCIA') qy = qy.eq('tipo', 'EMERGENCIA'); if (forma === 'NORMAL') qy = qy.neq('tipo', 'EMERGENCIA');
        const [r, t, ab] = await Promise.all([qy, sb.from('hos_triaje').select('*').eq('localidad_id', ctx.sel.loc).is('admision_id', null).order('llegada', { ascending: false }).limit(60), sb.from('hos_admisiones').select('id, numero, paciente_id').eq('localidad_id', ctx.sel.loc).eq('estado', 'ABIERTA').limit(1000)]);
        if (r.error) throw r.error;
        ads = r.data || []; abiertos = ab.data || []; pendTriaje = (t.data || []).filter((x) => !x.salida && !['ALTA', 'FALLECIDO', 'FUGA', 'REFERENCIA'].includes(x.destino));
      } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros(`${campo('Estado', sel('ver', ['ABIERTA', 'EGRESADA', 'FACTURADA', 'ANULADA', 'TODAS'], ver, null))}${campo('Forma de ingreso', sel('forma', [['EMERGENCIA', 'Emergencia'], ['NORMAL', 'Ingreso normal']], forma, 'Todas'))}`, botonesExp);
      actual = ads.find((x) => x.id === id) || ads[0] || null; sucio = false; await leerActual(); pintar();
    }
    async function leerActual() {
      conteo = {}; docs = []; tri = null; if (!actual) return;
      const id = actual.id, n = ASOCIADOS.length;
      const r = await Promise.all([...ASOCIADOS.map(([t]) => sb.from(t).select('id').eq('admision_id', id).limit(1000)), sb.from('hos_documentos').select('*').eq('admision_id', id).order('numero'), sb.from('hos_triaje').select('*').eq('admision_id', id).limit(1)]);
      if (actual?.id !== id) return;
      ASOCIADOS.forEach(([t], i) => { conteo[t] = (r[i].data || []).length; });
      docs = r[n].data || []; docs.falta = !!r[n].error; tri = r[n + 1].data?.[0] || null;
    }
    const libres = () => B.camas.filter((c) => c.estado === 'DISPONIBLE' && c.activo);
    const txtCama = (c) => `${c.codigo} · ${c.tipo} · ${q(c.tarifa_diaria)}/día`;
    const pacDe = (a) => B.pacientes.find((p) => p.id === a?.paciente_id), camaDe = (a) => B.camas.find((c) => c.id === a.cama_id)?.codigo || '', asegDe = (a) => B.aseguradoras.find((x) => x.id === a.aseguradora_id)?.nombre || 'PARTICULAR';
    const cfg = () => ({ titulo: `Ingresos ${ver === 'TODAS' ? '' : `${ver.toLowerCase()}s`}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Ingresos', archivo: 'ingresos', parametros: [`Empresa: ${empresaDe(ctx)}`, `Forma de ingreso: ${forma === 'EMERGENCIA' ? 'Emergencia' : forma === 'NORMAL' ? 'Ingreso normal' : 'Todas'}`],
      columnas: [col('No.', 'entero', 6), col('Ingreso', 'texto', 15), col('Paciente', 'texto', 30), col('Forma', 'texto', 12), col('Tipo', 'texto', 16), col('Cama', 'texto', 8), col('Médico', 'texto', 24), col('Aseguradora', 'texto', 20), col('Diagnóstico', 'texto', 28), col('Cargos Q', 'monto', 13), col('Estado', 'texto', 11)],
      filas: ads.map((a) => ({ valores: [a.numero, horaGt(a.fecha_ingreso), nomPac(pacDe(a)), esEmerg(a) ? 'EMERGENCIA' : 'NORMAL', a.tipo, camaDe(a), B.medicos.find((m) => m.id === a.medico_id)?.nombre || '', asegDe(a), a.diagnostico_ingreso || '', r2(a.total_cargos), `¤${a.estado}`] })) });
    const editable = () => ctx.admin && (!!modo || actual?.estado === 'ABIERTA');

    // ---------- Lista ----------
    const filasLista = () => { const w = plano(buscar).split(/\s+/).filter(Boolean); return ads.filter((a) => { const t = plano(`${a.numero} ${nomPac(pacDe(a))} ${pacDe(a)?.dpi || ''} ${camaDe(a)} ${a.diagnostico_ingreso || ''}`); return w.every((x) => t.includes(x)); }); };
    const items = () => filasLista().map((a) => { const p = pacDe(a), em = esEmerg(a); return `<li><button type="button" data-a="${a.id}" class="${!modo && actual?.id === a.id ? 'activo' : ''}"><i class="ti ${em ? 'ti-ambulance ig-rojo' : 'ti-building-hospital ig-azul'}" title="${em ? 'Emergencia' : 'Ingreso normal'}" aria-label="${em ? 'Emergencia' : 'Ingreso normal'}"></i><span><b>${esc(p ? `${p.nombres} ${p.apellidos}` : '')}</b><small>No. ${a.numero} · ${horaGt(a.fecha_ingreso).replace(/\/\d{4}/, '')} · ${esc(camaDe(a) || 'sin cama')} · ${esc(a.diagnostico_ingreso || 'sin diagnóstico')}</small></span>${a.estado !== 'ABIERTA' ? marca(a.estado) : ''}</button></li>`; }).join('') || `<li class="hi-nota">${ads.length ? 'Ningún ingreso coincide con la búsqueda.' : 'Sin ingresos con ese filtro.'}</li>`;
    const lista = () => `<aside class="ig-lado">${ctx.admin ? `<div class="ig-nuevos"><button type="button" class="ig-nuevo ig-emer ${modo === 'EMERGENCIA' ? 'activo' : ''}" data-forma="EMERGENCIA"><i class="ti ti-ambulance" aria-hidden="true"></i> Nueva emergencia</button><button type="button" class="ig-nuevo ${modo === 'NORMAL' ? 'activo' : ''}" data-forma="NORMAL"><i class="ti ti-building-hospital" aria-hidden="true"></i> Nuevo ingreso normal</button></div>` : ''}
      <label class="tk-buscar ig-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar value="${esc(buscar)}" placeholder="Buscar por nombre, DPI, cama o diagnóstico" aria-label="Buscar ingreso"></label>
      <p class="ig-resumen"><span><b>${ads.length}</b> ingresos</span><span><b>${ads.filter(esEmerg).length}</b> emergencia</span><span><b>${libres().length}</b> camas libres</span><span class="${pendTriaje.length ? 'ig-ojo' : ''}"><b>${pendTriaje.length}</b> en triaje</span></p>
      <ul class="ig-lista">${items()}</ul></aside>`;

    // ---------- Formulario ----------
    function valores() {
      if (modo) return { fecha_ingreso: ahoraLocal(), prioridad: 3, destino: 'OBSERVACIÓN', tipo: 'HOSPITALIZACIÓN', requiere_encamamiento: modo === 'EMERGENCIA' ? '' : 'true', aseguradora_id: '' };
      const a = actual, p = pacDe(a) || {}, t = tri || {};
      return { ...Object.fromEntries(PAC.map((k) => [k, p[k]])), ...a, fecha_ingreso: aLocal(a.fecha_ingreso), motivo: a.motivo_ingreso || t.motivo, diagnostico: a.diagnostico_ingreso, poliza: a.poliza_seguro, prioridad: t.prioridad, destino: t.destino, ...Object.fromEntries(Object.keys(SIGNOS).map((k) => [k, t[k]])) };
    }
    const c12 = (t, html, n, extra = '') => `<label class="campo ig-${n}" ${extra}><span>${t}</span>${html}</label>`;
    const seccion = (icono, t, html, der = '') => `<section class="ig-sec"><h3><i class="ti ${icono}" aria-hidden="true"></i> ${t}${der}</h3><div class="ig-g">${html}</div></section>`;
    function formulario() {
      const v = valores(), em = modo ? modo === 'EMERGENCIA' : esEmerg(actual), i = (k, t, n, ex = '') => c12(t, inp(k, v[k], ex), n), s = (k, t, ops, n, vacio = '—') => c12(t, sel(k, ops, v[k], vacio), n);
      const encamado = !modo && conteo.hos_encamamientos > 0, tieneCampo = modo || 'requiere_encamamiento' in actual;
      const camas = B.camas.filter((c) => c.id === v.cama_id || (c.estado === 'DISPONIBLE' && c.activo)).map((c) => [c.id, c.id === v.cama_id ? `${c.codigo} · actual` : txtCama(c)]);
      const busca = modo ? `<div class="ig-pbus"><div class="ig-combo ig-6"><i class="ti ti-user-search" aria-hidden="true"></i><input name="buscar_pac" placeholder="Busca por expediente, nombre o DPI; si no existe, llena los datos aquí abajo" autocomplete="off" role="combobox" aria-expanded="false" aria-label="Buscar paciente registrado"><div class="ig-res" role="listbox" hidden></div></div>
          ${em && pendTriaje.length ? c12('', sel('triaje_id', pendTriaje.map((x) => [x.id, `Triaje ${x.numero} · ${nomPac(B.pacientes.find((p) => p.id === x.paciente_id)) || x.nombre_provisional || ''}`]), '', 'Tomar de un triaje en espera…'), 4) : ''}${em ? '<label class="pc-check ig-2"><input type="checkbox" name="no_id"> No identificado</label>' : ''}</div>` : '';
      return `<form class="ig-form" novalidate><fieldset class="ig-cuerpo" ${editable() ? '' : 'disabled'}>
        ${seccion('ti-user', 'Paciente', `${busca}${i('nombres', 'Nombres *', 3)}${i('apellidos', 'Apellidos *', 3)}${i('dpi', 'DPI (CUI)', 2)}${i('fecha_nacimiento', 'Nacimiento', 2, 'type="date"')}${s('genero', 'Género', [['M', 'Masculino'], ['F', 'Femenino']], 2)}
          ${i('telefono', 'Teléfono', 2)}${i('direccion', 'Dirección', 4)}${i('nit', 'NIT', 2)}${i('tipo_sangre', 'Sangre', 1)}${i('alergias', 'Alergias', 3)}`, `<em data-quien>${modo ? 'Paciente nuevo' : `Expediente ${pacDe(actual)?.expediente ?? ''}`}</em>`)}
        ${em ? seccion('ti-ambulance', 'Llegada y triaje', `${i('fecha_ingreso', 'Fecha y hora *', 2, 'type="datetime-local"')}${s('prioridad', 'Prioridad', Object.entries(PRIO).map(([k, t]) => [k, `${k} · ${t}`]), 2, v.prioridad ? null : '—')}${s('medio_llegada', 'Medio de llegada', con(MEDIOS, v.medio_llegada), 2)}${i('trasladado_por', 'Trasladado por / unidad', 2)}${s('causa_externa', 'Causa', con(CAUSAS, v.causa_externa), 2)}${s('destino', 'Destino', con(DESTINOS, v.destino), 2, v.destino ? null : '—')}
          ${Object.entries(SIGNOS).map(([k, x]) => c12(x[0], inp(k, v[k], x.length > 3 ? `type="number" min="${x[2]}" max="${x[3]}" step="${x[4]}"` : x[2]), 1, `title="${x[1]}"`)).join('')}${i('motivo', 'Motivo de consulta *', 6)}`)
          : seccion('ti-building-hospital', 'Datos del ingreso', `${i('fecha_ingreso', 'Fecha y hora *', 2, 'type="datetime-local"')}${s('tipo', 'Tipo de ingreso', con(TIPOS, v.tipo), 2, null)}${s('procedencia', 'Procedencia', con(PROCED, v.procedencia), 3)}${i('motivo', 'Motivo del ingreso', 5)}`)}
        ${seccion('ti-stethoscope', 'Atención y seguro', `${s('medico_id', 'Médico tratante', B.medicos.filter((m) => m.activo || m.id === v.medico_id).map((m) => [m.id, m.nombre]), 3)}${i('diagnostico', em ? 'Diagnóstico inicial' : 'Diagnóstico de ingreso', 4)}${c12('¿Necesita encamamiento? *', `<select name="requiere_encamamiento" ${encamado || !tieneCampo ? 'disabled' : ''}>${[['', 'Elige…'], ['true', 'Sí, se queda internado'], ['false', 'No']].map(([a, b]) => `<option value="${a}" ${String(v.requiere_encamamiento ?? '') === a ? 'selected' : ''}>${b}</option>`).join('')}</select>`, 2)}${c12('Cama', sel('cama_id', camas, v.cama_id, 'Sin cama'), 3)}
          ${s('aseguradora_id', 'Aseguradora', B.aseguradoras.filter((x) => x.activo !== false || x.id === v.aseguradora_id).map((x) => [x.id, x.nombre]), 3, 'Particular')}${i('poliza', 'Póliza / carné', 2)}${em ? `<label class="pc-check ig-7"><input type="checkbox" name="caso_medico_legal" ${v.caso_medico_legal ? 'checked' : ''}> Caso médico-legal (agresión, accidente u otro)</label>` : ''}`)}
        ${seccion('ti-users', 'Responsable del paciente', `${s('responsable_parentesco', 'Parentesco', con(PARENTESCOS, v.responsable_parentesco), 2)}${i('responsable_nombre', 'Nombre completo', 3)}${i('responsable_dpi', 'DPI (CUI)', 2)}${i('responsable_nit', 'NIT', 1)}${i('responsable_telefono', 'Teléfono', 1)}${i('responsable_direccion', 'Dirección', 3)}`)}
        </fieldset>${barra()}</form>`;
    }
    function barra() {
      const bt = (a, ic, t, cls = 'secundario-sm') => `<button type="button" class="boton ${cls}" data-accion="${a}"><i class="ti ${ic}" aria-hidden="true"></i> ${t}</button>`;
      if (modo) return `<div class="ig-barra"><button type="submit" class="boton primario-sm"><i class="ti ti-door-enter" aria-hidden="true"></i> Registrar ingreso</button>${bt('cancelar', 'ti-x', 'Cancelar')}<p class="tk-error" role="alert"></p></div>`;
      return `<div class="ig-barra">${editable() && tab === 'DATOS' ? `<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar cambios</button>${bt('deshacer', 'ti-arrow-back-up', 'Deshacer')}` : ''}<p class="tk-error" role="alert">${actual.estado !== 'ABIERTA' ? `Atención ${actual.estado.toLowerCase()}: ya no se modifica.` : ''}</p>${actual.requiere_encamamiento ? bt('encamamiento', 'ti-bed', conteo.hos_encamamientos ? 'Ver encamamiento' : 'Registrar encamamiento') : ''}${actual.estado === 'ANULADA' ? '' : `${bt('documentos', 'ti-file-pencil', 'Documentos')}${bt('imprimir-todos', 'ti-printer', 'Imprimir todos')}`}</div>`;
    }
    function registros() {
      const a = actual, asoc = ASOCIADOS.filter(([t]) => t !== 'hos_triaje' || esEmerg(a) || conteo[t]);
      return `<div class="ig-form"><div class="ig-cuerpo ig-dos"><section class="ig-sec"><h3><i class="ti ti-link" aria-hidden="true"></i> Registros del ingreso</h3><ul class="hi-docs">${asoc.map(([t, n, pant, ic]) => `<li><i class="ti ${ic}" aria-hidden="true"></i><span><a href="#/hospital/${pant}">${n}</a></span><b>${conteo[t] || 0}</b></li>`).join('')}</ul></section>
        <section class="ig-sec"><h3><i class="ti ti-files" aria-hidden="true"></i> Documentos para firma</h3>${docs.falta ? `<p class="vacio">${FALTA}</p>` : `<ul class="hi-docs">${Object.entries(DOCS).filter(([t]) => aplica(t, a)).map(([t, x]) => { const v = docs.filter((r) => r.tipo === t && r.estado !== 'ANULADO'); return `<li><i class="ti ${x.i}" aria-hidden="true"></i><span>${x.t}</span>${v.length ? estadoDocs(v) : `<small>${x.opcional ? 'Si aplica' : 'Pendiente'}</small>`}</li>`; }).join('')}</ul>`}</section></div>${barra()}</div>`;
    }
    function ficha() {
      if (!modo && !actual) return '<p class="ck-elige"><i class="ti ti-door-enter" aria-hidden="true"></i> Elige un ingreso de la lista o registra uno nuevo.</p>';
      const em = modo ? modo === 'EMERGENCIA' : esEmerg(actual), p = pacDe(actual);
      return `<header class="ig-cab ${em ? 'ig-emer' : ''}"><i class="ti ${em ? 'ti-ambulance' : 'ti-building-hospital'}" aria-hidden="true"></i><div><b>${modo ? (em ? 'Nuevo ingreso por emergencia' : 'Nuevo ingreso normal') : esc(p ? `${p.nombres} ${p.apellidos}` : '')}</b><small>${modo ? 'Los campos con * son obligatorios' : `Ingreso No. ${actual.numero} · ${em ? 'Emergencia' : esc(actual.tipo.charAt(0) + actual.tipo.slice(1).toLowerCase())} · ${horaGt(actual.fecha_ingreso)} · ${esc(camaDe(actual) ? `Cama ${camaDe(actual)}` : 'Sin cama')}`}</small></div>
        ${modo ? '' : `${marca(actual.estado)}<nav class="ig-tabs"><button type="button" data-tab="DATOS" class="${tab === 'DATOS' ? 'activo' : ''}">Datos del ingreso</button><button type="button" data-tab="REG" class="${tab === 'REG' ? 'activo' : ''}">Registros y documentos</button></nav>`}</header>${!modo && tab === 'REG' ? registros() : formulario()}`;
    }
    function pintar() {
      const y = cont.querySelector('.ig-lista')?.scrollTop || 0;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ig">${lista()}<div class="ig-ficha">${ficha()}</div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); alto(); const l = cont.querySelector('.ig-lista'); if (l) l.scrollTop = y;
      const f = form(); if (f) { reglas(f.elements, true); orig = leer(f); }
    }
    // La lista y la ficha ocupan justo el alto libre: los botones quedan siempre a la vista.
    function alto() { const g = cont.querySelector('.ig'); if (!g) return; g.style.height = window.innerWidth > 1100 ? `${Math.max(420, Math.floor(ctx.pDet.getBoundingClientRect().bottom - g.getBoundingClientRect().top - 8))}px` : ''; }
    const alCambiar = () => { if (!cont.isConnected) return window.removeEventListener('resize', alCambiar); requestAnimationFrame(alto); };
    window.addEventListener('resize', alCambiar);
    const form = () => cont.querySelector('form.ig-form');
    const leer = (f) => Object.fromEntries([...f.elements].filter((x) => x.name).map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.tagName === 'INPUT' && !['date', 'datetime-local', 'number'].includes(x.type) ? x.value.trim().toUpperCase() : x.value]));
    const error = (m, k) => { const f = form(); if (!f) return; f.querySelector('.tk-error').textContent = m; f.querySelectorAll('.ig-mal').forEach((x) => x.classList.remove('ig-mal')); const x = k && f.elements[k]; if (x) { x.classList.add('ig-mal'); x.focus(); } };
    // Con encamamiento la cama se elige en su pantalla, según el tipo de habitación.
    function reglas(el, inicio) {
      const encamado = !modo && conteo.hos_encamamientos > 0, si = el.requiere_encamamiento.value === 'true', c = el.cama_id, bloq = encamado || (si && (!!modo || !c.value));
      c.disabled = bloq; if (bloq && modo) c.value = ''; if (!c.value) c.options[0].textContent = bloq ? 'Se elige en Encamamiento' : 'Sin cama';
      if (!inicio) sucio = true;
    }
    const seguir = () => !sucio || confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?');

    // ---------- Buscar paciente ----------
    function resultados(txt) {
      const w = plano(txt).split(/\s+/).filter(Boolean); if (!w.length) return [];
      return B.pacientes.filter((p) => p.estado === 'ACTIVO').filter((p) => { const t = plano(`${p.expediente} ${p.nombres} ${p.apellidos} ${p.dpi || ''}`); return w.every((x) => t.includes(x)); }).slice(0, 8);
    }
    function mostrarRes(txt) {
      const r = form().querySelector('.ig-res'), ls = resultados(txt); r.hidden = !txt.trim(); form().elements.buscar_pac.setAttribute('aria-expanded', String(!r.hidden));
      r.innerHTML = `${ls.map((p) => { const ab = abiertos.find((a) => a.paciente_id === p.id); return `<button type="button" role="option" data-pac="${p.id}"><b>${esc(nomPac(p))}</b><small>${esc(p.dpi || 'Sin DPI')}${ab ? ` · ya tiene abierto el ingreso No. ${ab.numero}` : ''}</small></button>`; }).join('')}<button type="button" data-pac="0"><b>${ls.length ? 'No es ninguno: registrar paciente nuevo' : 'No está registrado: llenar sus datos'}</b></button>`;
    }
    function elegirPac(id, texto = '') {
      const f = form(), el = f.elements, p = B.pacientes.find((x) => x.id === Number(id)), ab = p && abiertos.find((a) => a.paciente_id === p.id); f.querySelector('.ig-res').hidden = true; el.buscar_pac.setAttribute('aria-expanded', 'false');
      if (ab) return error(`${p.nombres} ${p.apellidos} ya tiene abierto el ingreso No. ${ab.numero}: búscalo en la lista para modificarlo.`, 'buscar_pac');
      const antes = pacSel; pacSel = p || null; error('');
      if (p || antes) PAC.forEach((k) => { el[k].value = p?.[k] ?? ''; });
      if (p) { el.aseguradora_id.value = p.aseguradora_id ?? ''; el.poliza.value = p.poliza_seguro || ''; if (!el.responsable_nombre.value) { el.responsable_nombre.value = p.contacto_emergencia || ''; el.responsable_telefono.value = p.telefono_emergencia || ''; } if (el.no_id) { el.no_id.checked = false; noId(false); } }
      else if (texto && !el.nombres.value) { const w = texto.trim().toUpperCase().split(/\s+/); if (/^\d+$/.test(w.join(''))) el.dpi.value = w.join(' '); else { const m = Math.ceil(w.length / 2); el.nombres.value = w.slice(0, m).join(' '); el.apellidos.value = w.slice(m).join(' '); } }
      el.buscar_pac.value = p ? nomPac(p) : ''; f.querySelector('[data-quien]').textContent = p ? `Expediente ${p.expediente}` : 'Paciente nuevo'; (p ? el.motivo : el.nombres).focus(); sucio = true;
    }
    function noId(si) { const f = form(), el = f.elements; PAC.forEach((k) => { if (k !== 'genero') { el[k].disabled = si; if (si) el[k].value = ''; } }); if (si) { pacSel = null; el.buscar_pac.value = ''; } f.querySelector('[data-quien]').textContent = si ? 'No identificado: se abre un expediente provisional' : pacSel ? `Expediente ${pacSel.expediente}` : 'Paciente nuevo'; }
    function tomarTriaje(id) {
      const x = pendTriaje.find((y) => String(y.id) === id); if (!x) return; const el = form().elements;
      if (x.paciente_id) { elegirPac(x.paciente_id); if (pacSel?.id !== x.paciente_id) { el.triaje_id.value = ''; return; } } else if (!pacSel) { el.no_id.checked = true; noId(true); }
      Object.keys(SIGNOS).forEach((k) => { el[k].value = x[k] ?? ''; });
      el.fecha_ingreso.value = aLocal(x.llegada); el.motivo.value = x.motivo || ''; el.prioridad.value = x.prioridad; el.diagnostico.value = x.diagnostico || ''; if (x.medico_id) el.medico_id.value = x.medico_id; if (DESTINOS.includes(x.destino)) { el.destino.value = x.destino; porDestino(el); } reglas(el);
    }
    const porDestino = (el) => { if (!el.requiere_encamamiento.disabled) el.requiere_encamamiento.value = el.destino.value === 'OBSERVACIÓN' ? 'false' : 'true'; };

    // ---------- Guardar ----------
    const txt = (v) => (v === '' || v == null ? null : v), n = (v) => (v === '' || v == null ? null : Number(v)), hora = (v) => `${v.slice(0, 16)}:00-06:00`;
    function validar(f, v, em) {
      if (!v.no_id && (!v.nombres || !v.apellidos)) { error(modo ? 'Busca al paciente registrado o escribe sus nombres y apellidos.' : 'Escribe los nombres y apellidos del paciente.', v.nombres ? 'apellidos' : modo && !v.apellidos ? 'buscar_pac' : 'nombres'); return false; }
      const dpi = (v.dpi || '').replace(/\s/g, ''), yo = modo ? pacSel?.id : actual.paciente_id, otro = dpi && B.pacientes.find((p) => p.id !== yo && plano(p.dpi).replace(/\s/g, '') === dpi); if (otro) { error(`Ese DPI es del expediente ${otro.expediente}, ${otro.nombres} ${otro.apellidos}.`, 'dpi'); return false; }
      if (!v.fecha_ingreso) { error('Escribe la fecha y hora del ingreso.', 'fecha_ingreso'); return false; }
      if (v.fecha_ingreso > ahoraLocal() && v.fecha_ingreso !== orig.fecha_ingreso) { error('La fecha de ingreso no puede ser futura.', 'fecha_ingreso'); return false; }
      if (v.fecha_nacimiento && v.fecha_nacimiento > hoy()) { error('La fecha de nacimiento no puede ser futura.', 'fecha_nacimiento'); return false; }
      if (em && !v.motivo) { error('Escribe el motivo de consulta.', 'motivo'); return false; }
      if (modo && !v.requiere_encamamiento) { error('Indica si el paciente necesita encamamiento.', 'requiere_encamamiento'); return false; }
      const mal = [...f.elements].find((x) => x.type === 'number' && !x.disabled && !x.checkValidity()); if (mal) { error(`Revisa «${SIGNOS[mal.name][1]}»: el valor está fuera de rango.`, mal.name); return false; }
      return true;
    }
    const signosDe = (v) => ({ presion: txt(v.presion), ...Object.fromEntries(Object.keys(SIGNOS).slice(1).map((k) => [k, n(v[k])])) });
    async function registrar(f, v) {
      const em = modo === 'EMERGENCIA', aseg = v.aseguradora_id || 'PARTICULAR';
      const p = { localidad_id: ctx.sel.loc, forma: modo, fecha_ingreso: hora(v.fecha_ingreso), no_identificado: !!v.no_id, aseguradora_id: aseg, cama_id: v.cama_id || '', ...Object.fromEntries(['medio_llegada', 'trasladado_por', 'causa_externa', 'motivo', 'medico_id', 'diagnostico', 'requiere_encamamiento', 'poliza', 'responsable_nombre', 'responsable_parentesco', 'responsable_dpi', 'responsable_nit', 'responsable_telefono', 'responsable_direccion'].map((k) => [k, v[k] ?? ''])) };
      if (pacSel) p.paciente_id = pacSel.id; else p.nuevo = Object.fromEntries(['nombres', 'apellidos', 'dpi', 'fecha_nacimiento', 'genero', 'telefono', 'direccion'].map((k) => [k, v[k] || '']));
      if (em) { p.procedencia = 'EMERGENCIA'; p.triaje_id = v.triaje_id || ''; p.caso_medico_legal = !!v.caso_medico_legal; p.triaje = Object.fromEntries(['prioridad', 'destino', ...Object.keys(SIGNOS)].map((k) => [k, v[k] ?? ''])); } else { p.tipo = v.tipo; p.procedencia = v.procedencia; }
      const { data, error: e } = await sb.rpc('hos_registrar_ingreso', { p }); if (e) return error(/hos_registrar_ingreso/.test(e.message) ? FALTA : errorTxt(e));
      sucio = false; const avisos = [];
      // Lo que se corrigió en la ficha del paciente y en el triaje tomado se guarda también.
      if (!v.no_id) { const base = pacSel || {}, cam = Object.fromEntries(PAC.filter((k) => (pacSel ? String(base[k] ?? '').toUpperCase() !== String(v[k] ?? '').toUpperCase() : ['nit', 'tipo_sangre', 'alergias'].includes(k) && v[k])).map((k) => [k, txt(v[k])])); if (Object.keys(cam).length) { const r = await sb.from('hos_pacientes').update(cam).eq('id', data.paciente_id); if (r.error) avisos.push(`los datos del paciente no se actualizaron (${errorTxt(r.error)})`); } }
      if (v.triaje_id && data.triaje_id) { const r = await sb.from('hos_triaje').update({ ...signosDe(v), motivo: v.motivo }).eq('id', data.triaje_id); if (r.error) avisos.push(`los signos vitales no se actualizaron (${errorTxt(r.error)})`); }
      const encamar = v.requiere_encamamiento === 'true'; if (encamar && !data.requiere_encamamiento) avisos.push('el encamamiento todavía no está disponible: avisa al administrador');
      window.FIN.aviso(`Ingreso No. ${data.numero} registrado${avisos.length ? `, pero ${avisos.join(' y ')}` : encamar ? ': completa ahora su encamamiento' : ''}`);
      if (encamar && data.requiere_encamamiento) { window.HOSPITAL.encamar = data.admision_id; location.hash = '#/hospital/hos-encamamiento'; return; }
      modo = null; pacSel = null; ver = 'ABIERTA'; forma = ''; buscar = ''; tab = 'DATOS'; return cargar(data.admision_id);
    }
    async function modificar(f, v) {
      const em = esEmerg(actual), cambio = (k) => k in v && String(v[k]) !== String(orig[k] ?? ''), A = {}, P = {}, T = {};
      const poner = (o, k, campoBd = k, conv = txt) => { if (cambio(k)) o[campoBd] = conv(v[k]); };
      if (cambio('fecha_ingreso')) A.fecha_ingreso = hora(v.fecha_ingreso);
      ['procedencia', 'medio_llegada', 'trasladado_por', 'causa_externa', 'responsable_nombre', 'responsable_parentesco', 'responsable_dpi', 'responsable_nit', 'responsable_telefono', 'responsable_direccion'].forEach((k) => poner(A, k)); if (!em) poner(A, 'tipo');
      poner(A, 'motivo', 'motivo_ingreso'); poner(A, 'diagnostico', 'diagnostico_ingreso'); poner(A, 'poliza', 'poliza_seguro'); ['medico_id', 'cama_id', 'aseguradora_id'].forEach((k) => poner(A, k, k, n));
      poner(A, 'caso_medico_legal', 'caso_medico_legal', Boolean); poner(A, 'requiere_encamamiento', 'requiere_encamamiento', (x) => (x === '' ? null : x === 'true'));
      PAC.forEach((k) => poner(P, k));
      if (em) { poner(T, 'prioridad', 'prioridad', n); poner(T, 'destino'); poner(T, 'presion'); Object.keys(SIGNOS).slice(1).forEach((k) => poner(T, k, k, n)); if (cambio('motivo')) T.motivo = v.motivo; if (A.fecha_ingreso && tri && aLocal(tri.llegada) === orig.fecha_ingreso) T.llegada = A.fecha_ingreso; }
      const hay = (o) => Object.keys(o).length > 0; if (!hay(A) && !hay(P) && !hay(T)) return window.FIN.aviso('No hay cambios que guardar');
      const hechos = [], paso = async (nombre, r) => { if (r.error) { error(`${hechos.length ? `Se guardó ${hechos.join(' y ')}, pero no ${nombre}: ` : ''}${errorTxt(r.error)}`); return false; } hechos.push(nombre); return true; };
      if (hay(A) && !(await paso('el ingreso', await sb.from('hos_admisiones').update(A).eq('id', actual.id)))) return;
      if (hay(P) && !(await paso('los datos del paciente', await sb.from('hos_pacientes').update(P).eq('id', actual.paciente_id)))) return;
      if (hay(T) && !(await paso('el triaje', tri ? await sb.from('hos_triaje').update(T).eq('id', tri.id) : await sb.from('hos_triaje').insert({ organizacion_id: actual.organizacion_id, localidad_id: actual.localidad_id, numero: 0, paciente_id: actual.paciente_id, admision_id: actual.id, llegada: A.fecha_ingreso || actual.fecha_ingreso, motivo: v.motivo, prioridad: 3, ...T })))) return;
      sucio = false; window.FIN.aviso(`Cambios guardados en el ingreso No. ${actual.numero}`); return cargar(actual.id);
    }

    // ---------- Eventos ----------
    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar]')) { buscar = e.target.value; cont.querySelector('.ig-lista').innerHTML = items(); return; }
      if (e.target.name === 'buscar_pac') return mostrarRes(e.target.value);
      if (e.target.closest('form.ig-form')) { sucio = true; e.target.classList.remove('ig-mal'); }
    });
    cont.addEventListener('keydown', (e) => {
      if (e.target.name !== 'buscar_pac') return; const r = form().querySelector('.ig-res');
      if (e.key === 'Enter') { e.preventDefault(); const ls = resultados(e.target.value); if (e.target.value.trim()) elegirPac(ls[0]?.id || 0, e.target.value); }
      if (e.key === 'Escape') r.hidden = true; if (e.key === 'ArrowDown' && !r.hidden) { e.preventDefault(); r.querySelector('button')?.focus(); }
    });
    cont.addEventListener('focusout', (e) => { const cb = e.target.closest('.ig-combo'); if (cb && !cb.contains(e.relatedTarget)) setTimeout(() => { const r = cb.querySelector('.ig-res'); if (r && !cb.contains(document.activeElement)) r.hidden = true; }, 180); });
    cont.addEventListener('change', async (e) => {
      const nm = e.target.name, enFil = e.target.closest('.bk-filtros');
      if (enFil && (nm === 'ver' || nm === 'forma')) { if (!seguir()) { e.target.value = nm === 'ver' ? ver : forma; return; } if (nm === 'ver') ver = e.target.value; else forma = e.target.value; modo = null; pacSel = null; return cargar(); }
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { modo = null; pacSel = null; sucio = false; return cargar(null); }
      const f = e.target.closest('form.ig-form'); if (!f || nm === 'buscar_pac') return; const el = f.elements; sucio = true;
      if (nm === 'no_id') return noId(e.target.checked); if (nm === 'triaje_id') return tomarTriaje(e.target.value);
      if (nm === 'destino') { porDestino(el); reglas(el); } if (nm === 'requiere_encamamiento') reglas(el);
      if (nm === 'tipo' && modo) { el.requiere_encamamiento.value = e.target.value === 'HOSPITALIZACIÓN' ? 'true' : 'false'; reglas(el); }
      if (nm === 'causa_externa' && ['AGRESIÓN', 'ACCIDENTE DE TRÁNSITO', 'INTOXICACIÓN'].includes(e.target.value)) el.caso_medico_legal.checked = true;
      if (nm === 'responsable_parentesco' && e.target.value === 'EL MISMO PACIENTE') { el.responsable_nombre.value = `${el.nombres.value} ${el.apellidos.value}`.trim(); ['dpi', 'nit', 'telefono', 'direccion'].forEach((k) => { el[`responsable_${k}`].value = el[k].value; }); }
    });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('form.ig-form')) return; e.preventDefault(); if (guardando) return;
      const f = e.target, v = leer(f), b = f.querySelector('[type=submit]'); error(''); if (!validar(f, v, modo ? modo === 'EMERGENCIA' : esEmerg(actual))) return;
      // Pase lo que pase con la conexión, el botón se vuelve a habilitar.
      guardando = true; b.disabled = true; try { await (modo ? registrar(f, v) : modificar(f, v)); } catch (x) { error(errorTxt(x)); } finally { guardando = false; b.disabled = false; }
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const pc = e.target.closest('[data-pac]'); if (pc) return elegirPac(pc.dataset.pac, form().elements.buscar_pac.value);
      const fo = e.target.closest('[data-forma]'); if (fo) { if (!seguir()) return; modo = fo.dataset.forma; pacSel = null; sucio = false; pintar(); form().elements.buscar_pac.focus(); return; }
      const tb = e.target.closest('[data-tab]'); if (tb) { if (tb.dataset.tab === tab || !seguir()) return; sucio = false; tab = tb.dataset.tab; return pintar(); }
      const li = e.target.closest('[data-a]'); if (li) { if (!seguir()) return; modo = null; pacSel = null; sucio = false; actual = ads.find((x) => String(x.id) === li.dataset.a); await leerActual(); return pintar(); }
      const ac = e.target.closest('[data-accion]'), a = ac?.dataset.accion; if (!a) return;
      if (a === 'cancelar' || a === 'deshacer') { if (!seguir()) return; modo = null; pacSel = null; sucio = false; return pintar(); }
      if (!seguir()) return; sucio = false;
      if (a === 'encamamiento') { window.HOSPITAL.encamar = actual.id; location.hash = '#/hospital/hos-encamamiento'; }
      if (a === 'documentos') { admisionElegida = actual.id; location.hash = '#/hospital/hos-documentos'; }
      if (a === 'imprimir-todos') { ac.disabled = true; await imprimirTodos(ctx, actual, B, emp, tri, docs); await leerActual(); pintar(); }
    });
    iniciar();
  };

  // ===================== Documentos de ingreso =====================
  window.PANTALLAS['hos-documentos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Documentos de ingreso', icono: 'ti-files', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Hospital · Registros' });
    const { sb } = ctx;
    const BUCKET = 'hospital-documentos', EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }, MAX = 10;
    let B = null, emp = {}, ads = [], actual = null, docs = [], archs = [], conArchs = true, tri = null, tipo = 'HOJA_INGRESO', reg = null, d = null, sucio = false, subiendo = false;
    const editable = () => ctx.admin && (!reg || reg.estado === 'EMITIDO');
    // Mientras no esté firmado se usan los datos vigentes del paciente y del ingreso; ya firmado, los que se firmaron.
    const base = () => (reg && !editable() ? reg.datos._b : baseDoc(actual, B, emp, tri));
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-files'); return; }
      try {
        B = await baseHospital(ctx); emp = await datosEmpresa(ctx);
        const r = await sb.from('hos_admisiones').select('*').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').order('numero', { ascending: false }).limit(300); if (r.error) throw r.error; ads = r.data || [];
      } catch (e) { return faltaScript(ctx, e); }
      actual = ads.find((a) => a.id === admisionElegida) || ads[0] || null; await leer();
    }
    const leerDocs = async () => { const r = await sb.from('hos_documentos').select('*').eq('admision_id', actual.id).order('numero'); if (!r.error) docs = r.data || []; else return r.error;
      // Copias firmadas (script 693): si no está instalado, la pantalla sigue como antes.
      const a = docs.length ? await sb.from('hos_documento_archivos').select('*').in('documento_id', docs.map((x) => x.id)).order('id') : { data: [] }; conArchs = !a.error; archs = a.data || []; return null; };
    const vigentes = (id) => archs.filter((x) => x.documento_id === id && x.estado === 'VIGENTE');
    async function leer() {
      docs = []; archs = []; tri = null;
      ctx.filtros(campo('Ingreso', sel('adm', ads.map((a) => [a.id, `No. ${a.numero} · ${nomPac(B.pacientes.find((p) => p.id === a.paciente_id))} · ${esEmerg(a) ? 'Emergencia' : 'Normal'} · ${a.estado.toLowerCase()}`]), actual?.id, ads.length ? null : 'Sin ingresos'), 'sat-ancho'), actual ? '<button type="button" class="boton primario-sm" data-accion="todos"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir todos</button>' : '');
      if (actual) {
        admisionElegida = actual.id; const er = await leerDocs(); if (er) return faltaScript(ctx, er);
        tri = (await sb.from('hos_triaje').select('*').eq('admision_id', actual.id).limit(1)).data?.[0] || null; if (!aplica(tipo, actual)) tipo = 'HOJA_INGRESO';
      }
      elegir(tipo, reg?.id);
    }
    // id 0: uno nuevo; sin id: el último vigente de ese tipo.
    function elegir(t, id) { tipo = t; const vig = docs.filter((x) => x.tipo === t && x.estado !== 'ANULADO'); reg = id === 0 ? null : docs.find((x) => x.id === id && x.tipo === t) || vig[vig.length - 1] || null; d = actual ? (reg && !editable() ? { ...inicial(t, base()), ...reg.datos } : completar(t, reg?.datos, base())) : null; sucio = false; pintar(); }
    function pintar() {
      if (!actual) { ctx.pDet.innerHTML = ctx.vacio('Registra primero un ingreso en Registros › Atención › Ingreso de pacientes.', 'ti-files'); return; }
      const ed = editable(), falt = pendientes(tipo, d, base()), x = DOCS[tipo], otros = docs.filter((r) => r.tipo === tipo), bt = (a, cls, ic, t) => `<button type="button" class="boton ${cls}" data-accion="${a}"><i class="ti ${ic}" aria-hidden="true"></i> ${t}</button> `;
      let g = '';
      const lista = Object.entries(DOCS).filter(([t]) => aplica(t, actual)).map(([t, y]) => { const v = docs.filter((r) => r.tipo === t && r.estado !== 'ANULADO'), cab = y.g !== g ? `<li class="hi-grupo">${y.g}</li>` : ''; g = y.g; return `${cab}<li><button type="button" data-tipo="${t}" class="${t === tipo ? 'activo' : ''}"><i class="ti ${y.i}" aria-hidden="true"></i><span>${y.t}${y.nota ? `<small>${y.nota}</small>` : ''}</span>${v.some((r) => vigentes(r.id).length) ? '<i class="ti ti-paperclip hi-clip" role="img" aria-label="Con copia firmada adjunta" title="Con copia firmada adjunta"></i>' : ''}${v.length ? estadoDocs(v) : `<em>${y.opcional ? 'Si aplica' : 'Pendiente'}</em>`}</button></li>`; }).join('');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="hi-dsplit"><ul class="hi-lista">${lista}</ul><div class="nom-ficha-c hi-ficha"><div class="cl-banda">${x.t}${reg ? ` No. ${reg.numero}` : ''} ${reg ? marcaDoc(reg.estado) : ''}</div>
        ${otros.length > 1 || (x.varios && otros.length) ? `<p class="hi-varios">${otros.map((r) => `<button type="button" class="boton secundario-sm ${r.id === reg?.id ? 'activo' : ''}" data-doc="${r.id}">No. ${r.numero}${r.estado === 'ANULADO' ? ' (anulado)' : ''}</button>`).join('')}${x.varios && ctx.admin ? '<button type="button" class="boton secundario-sm" data-doc="0"><i class="ti ti-plus" aria-hidden="true"></i> Otro</button>' : ''}</p>` : ''}
        <form class="hi-doc" novalidate><fieldset ${ed ? '' : 'disabled'}><div class="hi-g">${campo('Fecha del documento', inp('_fecha', d._f || reg?.fecha || hoy(), 'type="date"'))}${formDoc(tipo, d)}</div></fieldset></form>
        ${falt.length && ed ? `<p class="hi-falta"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Sin llenar: ${esc(falt.join(', '))}. ${tipo === 'CONTRATO_SERVICIOS' ? 'El contrato no debe firmarse con espacios en blanco.' : tipo === 'PAGARE' ? 'Complétalo antes de imprimir.' : 'Saldrá una línea para escribirlo antes de firmar.'}</p>` : ''}
        <p class="acciones-form">${ed ? bt('guardar', 'primario-sm', 'ti-device-floppy', 'Guardar') : ''}${bt('imprimir', 'secundario-sm', 'ti-printer', ed ? 'Guardar e imprimir' : 'Imprimir')}${ctx.admin && reg?.estado === 'EMITIDO' ? bt('firmado', 'secundario-sm', 'ti-check', 'Marcar como firmado') : ''}${ctx.admin && reg && reg.estado !== 'ANULADO' ? bt('anular', 'secundario-sm', 'ti-ban', 'Anular') : ''}</p>${htmlArchivos()}</div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    // ---------- Copia firmada: el documento ya firmado por el paciente o su responsable, escaneado o fotografiado ----------
    const kb = (n) => (!n ? '' : n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
    function htmlArchivos() {
      if (!conArchs) return '';
      const xs = reg ? archs.filter((x) => x.documento_id === reg.id) : [], puede = ctx.admin && reg?.estado !== 'ANULADO';
      const ic = (a, x, i, t) => `<button type="button" class="icono-boton" data-${a}="${x.id}" aria-label="${t}" title="${t}"><i class="ti ${i}" aria-hidden="true"></i></button>`;
      return `<section class="hi-firmados"><h3 class="hi-h"><i class="ti ti-paperclip" aria-hidden="true"></i> Documento firmado</h3>
        ${xs.length ? `<ul>${xs.map((x) => `<li class="${x.estado === 'RETIRADO' ? 'retirado' : ''}"><i class="ti ${x.tipo === 'application/pdf' ? 'ti-file-type-pdf' : 'ti-photo'}" aria-hidden="true"></i><span><b class="notranslate">${esc(x.nombre)}</b><small>${[horaGt(x.creado_en), x.usuario, kb(x.tamano)].filter(Boolean).map((v) => esc(v)).join(' · ')}</small>${x.estado === 'RETIRADO' ? `<small>Retirado: ${esc(x.motivo_retiro)}</small>` : ''}</span>${ic('ver', x, 'ti-eye', 'Ver')}${ic('bajar', x, 'ti-download', 'Descargar')}${puede && x.estado === 'VIGENTE' ? ic('retirar', x, 'ti-trash', 'Retirar') : ''}</li>`).join('')}</ul>` : '<p class="hi-nota">Aún no se adjunta la copia firmada por el paciente o su responsable.</p>'}
        ${puede ? `<label class="boton secundario-sm hi-adj ${subiendo ? 'ocupado' : ''}"><i class="ti ti-upload" aria-hidden="true"></i> ${subiendo ? 'Adjuntando…' : 'Adjuntar documento firmado'}<input type="file" name="firmado_archivo" accept="application/pdf,image/jpeg,image/png,image/webp" multiple ${subiendo ? 'disabled' : ''}></label> <small class="hi-nota">PDF o fotografía, hasta 10 MB cada uno.</small>` : ''}</section>`;
    }
    async function adjuntar(files) {
      if (subiendo || !files.length) return;
      const mal = files.find((x) => !EXT[x.type] || x.size > MAX * 1048576 || !x.size); if (mal) return window.FIN.aviso(!EXT[mal.type] ? `«${mal.name}» no es un PDF ni una imagen JPG, PNG o WebP` : !mal.size ? `«${mal.name}» está vacío` : `«${mal.name}» pesa más de ${MAX} MB`);
      if (editable()) {
        if (sucio || !reg) { if (!(await guardar())) return pintarSiCambio(); }
        const f = pendientes(tipo, d, base());
        if (!confirm(`${f.length ? `En el sistema quedó sin llenar: ${f.join(', ')}.\n\n` : ''}Al adjuntar la copia firmada, el documento No. ${reg.numero} queda como FIRMADO y sus datos ya no se podrán modificar, solo anular. ¿Continuar?`)) return elegir(tipo, reg.id);
      }
      const doc = reg; subiendo = true; pintar(); let n = 0, falla = null;
      for (const x of files) {
        const ruta = `${doc.organizacion_id}/${doc.localidad_id}/${doc.id}/${crypto.randomUUID()}.${EXT[x.type]}`;
        const s = await sb.storage.from(BUCKET).upload(ruta, x, { contentType: x.type, upsert: false }); if (s.error) { falla = s.error; break; }
        const r = await sb.from('hos_documento_archivos').insert({ organizacion_id: doc.organizacion_id, localidad_id: doc.localidad_id, documento_id: doc.id, ruta, nombre: x.name.slice(-200), tipo: x.type, tamano: x.size }).select('id').single();
        if (r.error) { await sb.storage.from(BUCKET).remove([ruta]); falla = r.error; break; } n++;
      }
      if (n && doc.estado === 'EMITIDO') { const { error } = await sb.from('hos_documentos').update({ estado: 'FIRMADO' }).eq('id', doc.id); falla = falla || error; }
      subiendo = false; await leerDocs(); if (reg?.id === doc.id) elegir(tipo, doc.id); else pintar();
      window.FIN.aviso(falla ? `${n ? `Se adjuntaron ${n} de ${files.length}. ` : 'No se pudo adjuntar. '}${errorTxt(falla)}` : n > 1 ? `${n} archivos adjuntos` : 'Documento firmado adjunto');
    }
    const pintarSiCambio = () => { const i = cont.querySelector('[name=firmado_archivo]'); if (i) i.value = ''; };
    async function retirar(id) {
      const x = archs.find((y) => y.id === id), m = (prompt(`¿Por qué se retira «${x.nombre}»? Quedará en el historial con el motivo.`) || '').trim(); if (!m) return;
      const r = await sb.from('hos_documento_archivos').update({ estado: 'RETIRADO', motivo_retiro: m.toUpperCase().slice(0, 300) }).eq('id', id).select('id');
      window.FIN.aviso(r.error ? errorTxt(r.error) : r.data.length ? 'Archivo retirado' : 'No tienes permiso para retirar este archivo'); await leerDocs(); pintar();
    }
    // Se ven todas las copias del ingreso, agrupadas por documento.
    const paraVisor = () => docs.flatMap((r) => archs.filter((x) => x.documento_id === r.id && (x.estado === 'VIGENTE' || r.id === reg?.id)).map((x) => ({ ...x, bucket: BUCKET, grupo: `${DOCS[r.tipo].t} No. ${r.numero}`, papeleria: kb(x.tamano) })));
    function leerForm() {
      const f = cont.querySelector('.hi-doc'); if (!f || !editable()) return; const items = (d.items || []).map((x) => ({ ...x }));
      [...f.elements].forEach((x) => { if (!x.name || x.name === '_fecha') return; const m = x.name.match(/^it_(\w)_(\d+)$/), v = x.tagName === 'INPUT' && x.type === 'text' ? x.value.trim().toUpperCase() : x.value.trim(); if (m) items[Number(m[2])][m[1]] = v; else d[x.name] = v; });
      if (d.items) d.items = items; d._f = f.elements._fecha.value || hoy();
    }
    async function guardar() {
      leerForm(); const no = (m) => { window.FIN.aviso(m); return false; };
      const ob = Object.entries(OBLIGA[tipo] || {}).filter(([k]) => !d[k] || (k === 'monto' && !(Number(d[k]) > 0))).map(([, n]) => n); if (ob.length) return no(`Completa: ${ob.join(', ')}`);
      if (tipo === 'PAGARE' && d.vence < d._f) return no('El vencimiento del pagaré no puede ser anterior a su fecha');
      const { _f, _b, ...lim } = d, datos = { ...lim, _b: base() };
      const r = reg ? await sb.from('hos_documentos').update({ datos, fecha: _f }).eq('id', reg.id).select().single() : await sb.from('hos_documentos').insert({ organizacion_id: actual.organizacion_id, localidad_id: actual.localidad_id, admision_id: actual.id, paciente_id: actual.paciente_id, numero: 0, tipo, fecha: _f, datos }).select().single();
      if (r.error) return no(errorTxt(r.error));
      reg = r.data; sucio = false; await leerDocs(); return true;
    }
    const seguir = () => !subiendo && (!sucio || confirm('Hay cambios sin guardar en este documento. ¿Salir sin guardarlos?'));
    async function cambiarEstado(estado, aviso) { const { error } = await sb.from('hos_documentos').update({ estado }).eq('id', reg.id); if (error) return window.FIN.aviso(errorTxt(error)); window.FIN.aviso(aviso); if (estado === 'ANULADO') reg = null; return leer(); }
    cont.addEventListener('input', (e) => { if (e.target.closest('.hi-doc')) sucio = true; });
    cont.addEventListener('change', (e) => {
      if (e.target.name === 'firmado_archivo') return adjuntar([...e.target.files]);
      if (e.target.name === 'adm' && e.target.closest('.bk-filtros')) { if (!seguir()) { e.target.value = actual.id; return; } actual = ads.find((a) => String(a.id) === e.target.value); reg = null; return leer(); }
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { admisionElegida = null; reg = null; return cargar(); }
      if (!e.target.closest('.hi-doc')) return;
      if (tipo === 'CONSENTIMIENTO_ESPECIFICO' && e.target.name === 'clase') { const antes = RIESGOS[d.clase] || []; leerForm(); ['riesgos', 'beneficios', 'alternativas'].forEach((k, i) => { if (!d[k] || d[k] === antes[i]) d[k] = RIESGOS[d.clase][i]; }); return pintar(); }
      if (e.target.name === 'firma') { const b = base(); leerForm(); Object.assign(d, d.firma === 'PACIENTE' ? { fnombre: b.paciente, fdpi: b.dpi, fpar: 'EL MISMO PACIENTE' } : d.firma === 'REPRESENTANTE' ? { fnombre: b.rnombre, fdpi: b.rdpi, fpar: b.rpar === 'EL MISMO PACIENTE' ? '' : b.rpar } : { fnombre: '', fdpi: '', fpar: '' }); pintar(); }
    });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.hi-doc')) e.preventDefault(); });
    cont.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-tipo]'); if (t) { if (seguir()) elegir(t.dataset.tipo); return; }
      const ar = e.target.closest('.hi-firmados [data-ver], .hi-firmados [data-bajar], .hi-firmados [data-retirar]');
      if (ar) {
        if (ar.dataset.ver) return window.CRE.verDocumentos(sb, paraVisor(), Number(ar.dataset.ver));
        if (ar.dataset.retirar) return retirar(Number(ar.dataset.retirar));
        const x = archs.find((y) => y.id === Number(ar.dataset.bajar)), r = await sb.storage.from(BUCKET).createSignedUrl(x.ruta, 600, { download: x.nombre }); if (r.error) return window.FIN.aviso(errorTxt(r.error)); return window.location.assign(r.data.signedUrl);
      }
      const dc = e.target.closest('[data-doc]'); if (dc) { if (seguir()) elegir(tipo, Number(dc.dataset.doc)); return; }
      const ac = e.target.closest('[data-accion]'), a = ac?.dataset.accion; if (!a) return;
      if (a === 'renglon') { leerForm(); d.items.push({}); sucio = true; return pintar(); }
      if (a === 'todos') { if (sucio && !(await guardar())) return; ac.disabled = true; await imprimirTodos(ctx, actual, B, emp, tri, docs); return leer(); }
      if (a === 'guardar') { if (await guardar()) { window.FIN.aviso(`Documento No. ${reg.numero} guardado`); elegir(tipo, reg.id); } return; }
      if (a === 'imprimir') { if (editable() && !(await guardar())) return; const r = reg || { tipo, fecha: hoy(), datos: { ...d, _b: base() }, estado: 'EMITIDO' }; imprimirDocs([r], `${DOCS[tipo].t}${r.numero ? ` No. ${r.numero}` : ''}`, ctx); return elegir(tipo, reg?.id); }
      if (a === 'firmado') { if (sucio && !(await guardar())) return; const f = pendientes(tipo, d, base()); if (confirm(`${f.length ? `En el sistema quedó sin llenar: ${f.join(', ')}.\n\n` : ''}¿Marcar como firmado? Después ya no se podrá modificar, solo anular.`)) return cambiarEstado('FIRMADO', 'Documento marcado como firmado'); return; }
      if (a === 'anular' && confirm(`¿Anular el documento No. ${reg.numero}? Queda en el historial y podrás emitir otro.`)) return cambiarEstado('ANULADO', 'Documento anulado');
    });
    iniciar();
  };
})();
