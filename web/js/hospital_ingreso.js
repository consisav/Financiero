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
  const ASOCIADOS = [['hos_triaje', 'Triaje', 'hos-triaje', 'ti-ambulance'], ['hos_encamamientos', 'Encamamiento', 'hos-encamamiento', 'ti-bed'], ['hos_ordenes', 'Órdenes y farmacia', 'hos-ordenes', 'ti-pill'], ['hos_notas', 'Notas de evolución', 'hos-notas', 'ti-notes'], ['hos_kardex', 'Kardex', 'hos-kardex', 'ti-vaccine'], ['lab_resultados', 'Laboratorio', 'med-resultados-lab', 'ti-test-pipe'], ['img_informes', 'Imagen', 'med-informes-imagen', 'ti-radioactive'],
    ['hos_cirugias', 'Cirugías', 'hos-hoja-quirurgica', 'ti-medical-cross'], ['med_consentimientos', 'Consentimientos', 'med-consentimientos', 'ti-signature'], ['med_garantias', 'Garantías de seguro', 'med-garantias', 'ti-shield-check'], ['hos_cargos', 'Cargos de la cuenta', 'hos-cuenta', 'ti-file-invoice'], ['hos_epicrisis', 'Epicrisis', 'hos-epicrisis', 'ti-file-text']];
  const SIGNOS = ['presion', 'frecuencia_cardiaca', 'temperatura', 'saturacion', 'glasgow', 'dolor'];
  window.PANTALLAS['hos-admision'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Ingreso de pacientes', icono: 'ti-door-enter', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Hospital · Registros' });
    const { sb } = ctx;
    let B = null, ads = [], ver = 'ABIERTA', forma = '', modo = null, actual = null, conteo = {}, docs = [], tri = null, pendTriaje = [], emp = {}, clase = 'REGISTRADO';
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-door-enter'); return; }
      try {
        B = await baseHospital(ctx); emp = await datosEmpresa(ctx);
        let qy = sb.from('hos_admisiones').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }).limit(500);
        if (ver !== 'TODAS') qy = qy.eq('estado', ver);
        if (forma === 'EMERGENCIA') qy = qy.eq('tipo', 'EMERGENCIA'); if (forma === 'NORMAL') qy = qy.neq('tipo', 'EMERGENCIA');
        const [r, t] = await Promise.all([qy, sb.from('hos_triaje').select('*').eq('localidad_id', ctx.sel.loc).is('admision_id', null).order('llegada', { ascending: false }).limit(60)]);
        if (r.error) throw r.error;
        ads = r.data || []; pendTriaje = (t.data || []).filter((x) => !x.salida && !['ALTA', 'FALLECIDO', 'FUGA', 'REFERENCIA'].includes(x.destino));
      } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros(`${campo('Estado', sel('ver', ['ABIERTA', 'EGRESADA', 'FACTURADA', 'ANULADA', 'TODAS'], ver, null))}${campo('Forma de ingreso', sel('forma', [['EMERGENCIA', 'Emergencia'], ['NORMAL', 'Ingreso normal']], forma, 'Todas'))}`, botonesExp);
      actual = ads.find((x) => x.id === id) || ads[0] || null; await leerActual(); pintar();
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
    const opCama = (vacio) => opt(libres(), '', 'id', (c) => `${c.codigo} · ${c.tipo} · ${q(c.tarifa_diaria)}/día`, vacio);
    const pacDe = (a) => B.pacientes.find((p) => p.id === a.paciente_id), camaDe = (a) => B.camas.find((c) => c.id === a.cama_id)?.codigo || '', asegDe = (a) => B.aseguradoras.find((x) => x.id === a.aseguradora_id)?.nombre || 'PARTICULAR';
    const cfg = () => ({ titulo: `Ingresos ${ver === 'TODAS' ? '' : `${ver.toLowerCase()}s`}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Ingresos', archivo: 'ingresos', parametros: [`Empresa: ${empresaDe(ctx)}`, `Forma de ingreso: ${forma === 'EMERGENCIA' ? 'Emergencia' : forma === 'NORMAL' ? 'Ingreso normal' : 'Todas'}`],
      columnas: [col('No.', 'entero', 6), col('Ingreso', 'texto', 15), col('Paciente', 'texto', 30), col('Forma', 'texto', 12), col('Tipo', 'texto', 16), col('Cama', 'texto', 8), col('Médico', 'texto', 24), col('Aseguradora', 'texto', 20), col('Diagnóstico', 'texto', 28), col('Cargos Q', 'monto', 13), col('Estado', 'texto', 11)],
      filas: ads.map((a) => ({ valores: [a.numero, horaGt(a.fecha_ingreso), nomPac(pacDe(a)), esEmerg(a) ? 'EMERGENCIA' : 'NORMAL', a.tipo, camaDe(a), B.medicos.find((m) => m.id === a.medico_id)?.nombre || '', asegDe(a), a.diagnostico_ingreso || '', r2(a.total_cargos), `¤${a.estado}`] })) });
    const boton = (f, cls, icono, t, s) => `<button type="button" class="hi-forma ${cls} ${modo === f ? 'activa' : ''}" data-forma="${f}"><i class="ti ${icono}" aria-hidden="true"></i><span><b>${t}</b><small>${s}</small></span></button>`;
    const botonesForma = () => (ctx.admin ? `<div class="hi-formas">${boton('EMERGENCIA', 'hi-emer', 'ti-ambulance', 'Ingreso por emergencia', 'Llegada, triaje, signos vitales y atención inmediata')}${boton('NORMAL', '', 'ti-building-hospital', 'Ingreso normal', 'Hospitalización, cirugía ambulatoria o consulta externa')}</div>` : '');
    function ficha() {
      const a = actual; if (!a) return '<p class="ck-elige"><i class="ti ti-door-enter" aria-hidden="true"></i> Elige un ingreso o registra uno nuevo.</p>';
      const dato = (t, v, cls = '') => `<div class="${cls}"><small>${t}</small>${esc(String(v || '—'))}</div>`;
      const asoc = ASOCIADOS.filter(([t]) => t !== 'hos_triaje' || esEmerg(a) || conteo[t]);
      return `<div class="cl-banda">Ingreso No. ${a.numero} · ${esc(nomPac(pacDe(a)))}</div>
        <div class="hi-datos">${dato('Forma', esEmerg(a) ? 'Emergencia' : 'Ingreso normal')}${dato('Fecha', horaGt(a.fecha_ingreso))}${dato('Procedencia', a.procedencia)}${dato('Seguro', asegDe(a))}
        ${esEmerg(a) ? `${dato('Prioridad', tri ? `${tri.prioridad} · ${PRIO[tri.prioridad]}` : '')}${dato('Medio de llegada', a.medio_llegada)}${dato('Causa', a.causa_externa)}${dato('Médico-legal', a.caso_medico_legal ? 'SÍ' : 'NO')}` : ''}
        ${dato('Responsable', [a.responsable_nombre, a.responsable_parentesco, a.responsable_telefono].filter(Boolean).join(' · '), 'hi-2')}${dato('Motivo', a.motivo_ingreso || a.diagnostico_ingreso, 'hi-2')}
        ${dato('Cama', camaDe(a) || 'Sin cama')}${a.estado === 'ABIERTA' && ctx.admin && 'requiere_encamamiento' in a && !conteo.hos_encamamientos ? `<label class="campo"><span>¿Necesita encamamiento?</span><select data-requiere>${opt([{ v: 'true', t: 'Sí' }, { v: 'false', t: 'No' }], a.requiere_encamamiento, 'v', (x) => x.t, 'Sin indicar')}</select></label>` : dato('Encamamiento', conteo.hos_encamamientos ? 'Registrado' : a.requiere_encamamiento ? 'Sí' : 'No')}
        ${a.requiere_encamamiento && (conteo.hos_encamamientos || a.estado === 'ABIERTA') ? `<div class="hi-2 he-ir"><button type="button" class="boton primario-sm" data-accion="encamamiento"><i class="ti ti-bed" aria-hidden="true"></i> ${conteo.hos_encamamientos ? 'Ver encamamiento' : 'Registrar encamamiento'}</button></div>` : ''}
        ${a.estado === 'ABIERTA' && !a.cama_id && !a.requiere_encamamiento && ctx.admin ? `<label class="campo hi-2"><span>Asignar cama</span><select data-cama>${opCama('Sin cama')}</select></label>` : ''}</div>
        <h3 class="hi-h">Registros asociados</h3><div class="hi-asoc">${asoc.map(([t, n, pant, ic]) => `<a href="#/hospital/${pant}"><i class="ti ${ic}" aria-hidden="true"></i> ${n} <b>${conteo[t] || 0}</b></a>`).join('')}</div>
        <h3 class="hi-h">Documentos del ingreso</h3>${docs.falta ? `<p class="vacio">${FALTA}</p>` : `<ul class="hi-docs">${Object.entries(DOCS).filter(([t]) => aplica(t, a)).map(([t, x]) => { const v = docs.filter((r) => r.tipo === t && r.estado !== 'ANULADO'); return `<li><i class="ti ${x.i}" aria-hidden="true"></i><span>${x.t}</span>${v.length ? estadoDocs(v) : `<small>${x.opcional ? 'Si aplica' : 'Pendiente'}</small>`}</li>`; }).join('')}</ul>
        ${a.estado === 'ANULADA' ? '' : '<p class="acciones-form"><button type="button" class="boton primario-sm" data-accion="documentos"><i class="ti ti-file-pencil" aria-hidden="true"></i> Llenar documentos</button> <button type="button" class="boton secundario-sm" data-accion="imprimir-todos"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir todos</button></p>'}`}`;
    }
    function formulario() {
      const em = modo === 'EMERGENCIA', t = (k, l, cls = '', extra = '') => campo(l, inp(k, '', extra), cls), genero = campo('Género', sel('genero', [['M', 'Masculino'], ['F', 'Femenino']])), nro = (min, max, paso = 1) => `type="number" min="${min}" max="${max}" step="${paso}"`;
      const triaje = em && pendTriaje.length ? campo('Tomar de un triaje en espera', sel('triaje_id', pendTriaje.map((x) => [x.id, `No. ${x.numero} · ${nomPac(B.pacientes.find((p) => p.id === x.paciente_id)) || x.nombre_provisional || ''}`]), '', 'Ninguno'), 'hi-2') : '';
      const paciente = {
        REGISTRADO: () => `${t('paciente', 'Paciente *', 'hi-3', 'list="hi-pacs" placeholder="Expediente o nombre" autocomplete="off"')}`,
        NUEVO: () => `${t('nombres', 'Nombres *')}${t('apellidos', 'Apellidos *')}${t('dpi', 'DPI (CUI)')}${t('fecha_nacimiento', 'Nacimiento', '', 'type="date"')}${genero}${t('telefono', 'Teléfono')}${t('direccion', 'Dirección', 'hi-3')}`,
        'NO ID': () => `${genero}<p class="hi-nota hi-3">Se abre un expediente provisional. Al identificar al paciente, corrige sus datos en Catálogos › Pacientes.</p>`
      };
      return `<form class="hi-form" novalidate><section><h3 class="hi-h">1. Paciente</h3><div class="hi-g">${campo('El paciente', sel('clase', [['REGISTRADO', 'Ya está registrado'], ['NUEVO', 'Es nuevo'], ...(em ? [['NO ID', 'No está identificado']] : [])], clase, null))}${paciente[clase]()}${triaje}</div></section>
        <section><h3 class="hi-h">2. ${em ? 'Llegada y triaje' : 'Datos del ingreso'}</h3><div class="hi-g">${campo('Fecha y hora *', inp('fecha_ingreso', ahoraLocal(), 'type="datetime-local"'))}
        ${em ? `${campo('Prioridad', sel('prioridad', Object.entries(PRIO).map(([k, v]) => [k, `${k} · ${v}`]), 3, null))}${campo('Medio de llegada', sel('medio_llegada', ['PROPIOS MEDIOS', 'BOMBEROS VOLUNTARIOS', 'BOMBEROS MUNICIPALES', 'CRUZ ROJA', 'AMBULANCIA PRIVADA', 'TRASLADO DE OTRO HOSPITAL', 'PNC', 'OTRO']))}${t('trasladado_por', 'Trasladado por / unidad')}${campo('Causa', sel('causa_externa', ['ENFERMEDAD', 'ACCIDENTE DE TRÁNSITO', 'ACCIDENTE LABORAL', 'ACCIDENTE EN CASA', 'AGRESIÓN', 'INTOXICACIÓN', 'EMBARAZO O PARTO', 'OTRA']))}${campo('Destino', sel('destino', ['OBSERVACIÓN', 'HOSPITALIZACIÓN', 'CIRUGÍA'], '', null))}
          ${SIGNOS.map((k, i) => t(k, ['Presión arterial', 'Frec. cardíaca', 'Temperatura °C', 'Saturación %', 'Glasgow (3-15)', 'Dolor (0-10)'][i], '', ['placeholder="120/80"', nro(0, 300), nro(20, 45, 0.1), nro(0, 100), nro(3, 15), nro(0, 10)][i])).join('')}`
          : `${campo('Tipo', sel('tipo', ['HOSPITALIZACIÓN', 'CIRUGÍA AMBULATORIA', 'CONSULTA EXTERNA'], '', null))}${campo('Procedencia', sel('procedencia', ['CONSULTA MÉDICA', 'REFERIDO POR MÉDICO', 'TRASLADO DE OTRO HOSPITAL', 'CIRUGÍA PROGRAMADA', 'PARTO PROGRAMADO', 'OTRA']))}`}
        ${t('motivo', em ? 'Motivo de consulta *' : 'Motivo del ingreso', 'hi-3')}</div></section>
        <section><h3 class="hi-h">3. Atención y seguro</h3><div class="hi-g">${campo('Médico tratante', `<select name="medico_id">${opt(B.medicos.filter((m) => m.activo), '', 'id', (m) => m.nombre)}</select>`, 'hi-2')}${t('diagnostico', em ? 'Diagnóstico inicial' : 'Diagnóstico de ingreso', 'hi-2')}${campo('¿Necesita encamamiento? *', sel('requiere_encamamiento', [['true', 'Sí, se queda internado'], ['false', 'No']], em ? '' : 'true', 'Elige…'))}${campo('Cama', `<select name="cama_id" ${em ? '' : 'disabled'}>${opCama(em ? 'Sin cama' : 'Se elige en Encamamiento')}</select>`)}
        ${campo('Aseguradora', sel('aseguradora_id', [['PARTICULAR', 'Particular'], ...B.aseguradoras.filter((x) => x.activo !== false).map((x) => [x.id, x.nombre])], '', 'Según el paciente'), 'hi-2')}${t('poliza', 'Póliza / carné')}${em ? '<label class="pc-check hi-3"><input type="checkbox" name="caso_medico_legal"> Caso médico-legal (agresión, accidente u otro)</label>' : ''}</div></section>
        <section><h3 class="hi-h">4. Responsable del paciente</h3><div class="hi-g">${t('responsable_nombre', 'Nombre completo', 'hi-2')}${campo('Parentesco', sel('responsable_parentesco', PARENTESCOS))}${t('responsable_dpi', 'DPI (CUI)')}${t('responsable_nit', 'NIT')}${t('responsable_telefono', 'Teléfono')}${t('responsable_direccion', 'Dirección', 'hi-3')}</div></section>
        <p class="modal-error tk-error" role="alert"></p><p class="acciones-form"><button type="submit" class="boton primario-sm"><i class="ti ti-door-enter" aria-hidden="true"></i> Registrar ingreso</button> <button type="button" class="boton secundario-sm" data-accion="cancelar"><i class="ti ti-x" aria-hidden="true"></i> Cancelar</button></p></form>
        <datalist id="hi-pacs">${B.pacientes.filter((p) => p.estado === 'ACTIVO').map((p) => `<option value="${esc(nomPac(p))}">${esc(p.dpi || '')}</option>`).join('')}</datalist>`;
    }
    function pintar() {
      const lista = () => `<div class="ec-kpis hi-kpis">${kpi('Por emergencia', ads.filter(esEmerg).length)}${kpi('Ingreso normal', ads.filter((a) => !esEmerg(a)).length)}${kpi('Internados con cama', ads.filter((a) => a.estado === 'ABIERTA' && a.cama_id).length)}${kpi('Camas disponibles', libres().length, 'ec-fin')}${kpi('Triajes sin ingreso', pendTriaje.length, pendTriaje.length ? 'ec-alerta' : '')}</div>
        <div class="nom-split hi-split"><div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th class="num">No.</th><th>Ingreso</th><th>Paciente</th><th>Forma</th><th>Cama</th><th>Diagnóstico</th><th>Estado</th></tr></thead><tbody>${ads.map((a) => `<tr data-a="${a.id}" class="${actual?.id === a.id ? 'actual' : ''}" style="cursor:pointer"><td class="num">${a.numero}</td><td>${horaGt(a.fecha_ingreso)}</td><td>${esc(nomPac(pacDe(a)))}</td><td><span class="hi-tag ${esEmerg(a) ? 'hi-emer' : ''}">${esEmerg(a) ? 'EMERGENCIA' : 'NORMAL'}</span></td><td>${esc(camaDe(a))}</td><td>${esc(a.diagnostico_ingreso || '')}</td><td>${marca(a.estado)}</td></tr>`).join('') || '<tr><td colspan="7" class="tk-vacio">Sin ingresos con ese filtro.</td></tr>'}</tbody></table></div><div class="nom-ficha-c hi-ficha">${ficha()}</div></div>`;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">${botonesForma()}${modo ? formulario() : lista()}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    // Al cambiar entre registrado, nuevo o no identificado se conserva lo que ya se escribió.
    function cambiarClase(v) {
      const f0 = cont.querySelector('.hi-form'), vals = [...f0.elements].filter((x) => x.name && x.name !== 'clase').map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.value]);
      clase = v; pintar(); const f = cont.querySelector('.hi-form');
      vals.forEach(([k, x]) => { const c = f.elements[k]; if (!c) return; if (c.type === 'checkbox') c.checked = x; else c.value = x; });
      ponerEncam(f.elements, f.elements.requiere_encamamiento.value); if (f.elements.triaje_id?.value) bloquearSignos(f.elements, true);
      f.elements.clase.focus();
    }
    // El triaje dice quién es: con paciente registrado se toma ese; sin paciente se registra como nuevo o no identificado.
    function tomarTriaje(id) {
      const x = pendTriaje.find((y) => String(y.id) === id), p = x && B.pacientes.find((y) => y.id === x.paciente_id);
      if (x && p && clase !== 'REGISTRADO') cambiarClase('REGISTRADO'); if (x && !p && clase === 'REGISTRADO') cambiarClase('NO ID');
      const el = cont.querySelector('.hi-form').elements; bloquearSignos(el, x); if (!x) return;
      if (p) el.paciente.value = nomPac(p);
      SIGNOS.forEach((k) => { el[k].value = x[k] ?? ''; });
      el.motivo.value = x.motivo || ''; el.prioridad.value = x.prioridad; el.diagnostico.value = x.diagnostico || ''; if (x.medico_id) el.medico_id.value = x.medico_id; if (x.destino) { el.destino.value = x.destino; ponerEncam(el, porDestino(el.destino.value)); }
      if (!p) window.FIN.aviso('Ese triaje no tiene paciente: queda como no identificado. Si ya sabes quién es, cambia «El paciente»');
    }
    // Con encamamiento, la cama se elige en su propia pantalla según el tipo de habitación.
    const ponerEncam = (el, v) => { el.requiere_encamamiento.value = v; const c = el.cama_id; c.disabled = v === 'true'; if (c.disabled) c.value = ''; c.options[0].textContent = c.disabled ? 'Se elige en Encamamiento' : 'Sin cama'; };
    const porDestino = (v) => (v === 'OBSERVACIÓN' ? 'false' : 'true');
    // Los signos y el motivo ya están guardados en el triaje: aquí solo se muestran.
    const bloquearSignos = (el, si) => [...SIGNOS, 'motivo'].forEach((k) => { el[k].disabled = !!si; });
    cont.addEventListener('change', async (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { modo = null; return cargar(null); }
      if (e.target.closest('.bk-filtros')) { if (e.target.name === 'ver') { ver = e.target.value; return cargar(); } if (e.target.name === 'forma') { forma = e.target.value; return cargar(); } }
      if (e.target.matches('[data-cama]') && e.target.value) { const { error } = await sb.from('hos_admisiones').update({ cama_id: Number(e.target.value) }).eq('id', actual.id); window.FIN.aviso(error ? errorTxt(error) : 'Cama asignada'); return cargar(); }
      if (e.target.matches('[data-requiere]')) { const v = e.target.value; const { error } = await sb.from('hos_admisiones').update({ requiere_encamamiento: v === '' ? null : v === 'true' }).eq('id', actual.id); window.FIN.aviso(error ? errorTxt(error) : v === 'true' ? 'Pendiente de encamamiento: ya puedes registrarlo' : 'Guardado'); return cargar(); }
      const fr = e.target.closest('.hi-form'); if (!fr) return; const el = fr.elements, v = e.target.value;
      if (e.target.name === 'clase') return cambiarClase(v);
      if (e.target.name === 'requiere_encamamiento') return ponerEncam(el, v);
      if (e.target.name === 'destino') ponerEncam(el, porDestino(v)); if (e.target.name === 'tipo') ponerEncam(el, v === 'HOSPITALIZACIÓN' ? 'true' : 'false');
      if (e.target.name === 'triaje_id') return tomarTriaje(v);
      if (e.target.name === 'paciente') { const p = B.pacientes.find((x) => nomPac(x) === v.trim()); if (p && !el.responsable_nombre.value) { el.responsable_nombre.value = p.contacto_emergencia || ''; el.responsable_telefono.value = p.telefono_emergencia || ''; } if (p && !el.poliza.value) el.poliza.value = p.poliza_seguro || ''; }
      if (e.target.name === 'causa_externa' && ['AGRESIÓN', 'ACCIDENTE DE TRÁNSITO', 'INTOXICACIÓN'].includes(v)) el.caso_medico_legal.checked = true;
    });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.hi-form')) return; e.preventDefault();
      const f = e.target, el = f.elements, g = (k) => el[k]?.value?.trim() ?? '', em = modo === 'EMERGENCIA', er = (m) => { f.querySelector('.modal-error').textContent = m; };
      if (!g('fecha_ingreso')) return er('Escribe la fecha y hora del ingreso.');
      const v = { localidad_id: ctx.sel.loc, forma: modo, fecha_ingreso: `${g('fecha_ingreso').slice(0, 16)}:00-06:00` };
      if (clase === 'REGISTRADO') { const p = B.pacientes.find((x) => nomPac(x) === g('paciente') || String(x.expediente) === g('paciente')); if (!p) return er('Elige un paciente de la lista o cambia a «Es nuevo».'); v.paciente_id = p.id; }
      else { v.no_identificado = clase === 'NO ID'; v.nuevo = Object.fromEntries(['nombres', 'apellidos', 'dpi', 'fecha_nacimiento', 'genero', 'telefono', 'direccion'].map((k) => [k, g(k)])); if (clase === 'NUEVO' && (!v.nuevo.nombres || !v.nuevo.apellidos)) return er('Escribe los nombres y apellidos del paciente.'); }
      if (em) v.triaje_id = g('triaje_id');
      if (em && !g('motivo')) return er('Escribe el motivo de consulta.');
      if (!g('requiere_encamamiento')) { el.requiere_encamamiento.focus(); return er('Indica si el paciente necesita encamamiento.'); }
      const mal = [...el].find((x) => x.type === 'number' && !x.disabled && !x.checkValidity()); if (mal) { mal.focus(); return er(`Revisa «${mal.closest('.campo').querySelector('span').textContent}»: el valor está fuera de rango.`); }
      ['tipo', 'procedencia', 'medio_llegada', 'trasladado_por', 'causa_externa', 'motivo', 'medico_id', 'diagnostico', 'requiere_encamamiento', 'cama_id', 'aseguradora_id', 'poliza', 'responsable_nombre', 'responsable_parentesco', 'responsable_dpi', 'responsable_nit', 'responsable_telefono', 'responsable_direccion'].forEach((k) => { v[k] = g(k); });
      if (em) { v.procedencia = 'EMERGENCIA'; v.caso_medico_legal = el.caso_medico_legal.checked; v.triaje = Object.fromEntries(['prioridad', 'destino', ...SIGNOS].map((k) => [k, g(k)])); }
      const b = f.querySelector('[type=submit]'); b.disabled = true; const { data, error } = await sb.rpc('hos_registrar_ingreso', { p: v }); b.disabled = false;
      if (error) return er(/hos_registrar_ingreso/.test(error.message) ? FALTA : errorTxt(error));
      if (v.requiere_encamamiento === 'true' && data.requiere_encamamiento) { window.FIN.aviso(`Ingreso No. ${data.numero} registrado: completa ahora su encamamiento`); window.HOSPITAL.encamar = data.admision_id; location.hash = '#/hospital/hos-encamamiento'; return; }
      if (v.requiere_encamamiento === 'true') window.FIN.aviso('Falta instalar el script 643 (Encamamiento) en Supabase: el ingreso quedó sin esa indicación');
      modo = null; clase = 'REGISTRADO'; ver = 'ABIERTA'; forma = ''; window.FIN.aviso(`Ingreso No. ${data.numero} registrado: ya puedes imprimir sus documentos`); cargar(data.admision_id);
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const fo = e.target.closest('[data-forma]'); if (fo) { modo = modo === fo.dataset.forma ? null : fo.dataset.forma; clase = 'REGISTRADO'; return pintar(); }
      const tr = e.target.closest('tr[data-a]'); if (tr) { actual = ads.find((x) => String(x.id) === tr.dataset.a); await leerActual(); return pintar(); }
      const ac = e.target.closest('[data-accion]'), a = ac?.dataset.accion;
      if (a === 'cancelar') { modo = null; pintar(); }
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
    let B = null, emp = {}, ads = [], actual = null, docs = [], tri = null, tipo = 'HOJA_INGRESO', reg = null, d = null, sucio = false;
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
    const leerDocs = async () => { const r = await sb.from('hos_documentos').select('*').eq('admision_id', actual.id).order('numero'); if (!r.error) docs = r.data || []; return r.error; };
    async function leer() {
      docs = []; tri = null;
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
      const lista = Object.entries(DOCS).filter(([t]) => aplica(t, actual)).map(([t, y]) => { const v = docs.filter((r) => r.tipo === t && r.estado !== 'ANULADO'), cab = y.g !== g ? `<li class="hi-grupo">${y.g}</li>` : ''; g = y.g; return `${cab}<li><button type="button" data-tipo="${t}" class="${t === tipo ? 'activo' : ''}"><i class="ti ${y.i}" aria-hidden="true"></i><span>${y.t}${y.nota ? `<small>${y.nota}</small>` : ''}</span>${v.length ? estadoDocs(v) : `<em>${y.opcional ? 'Si aplica' : 'Pendiente'}</em>`}</button></li>`; }).join('');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="hi-dsplit"><ul class="hi-lista">${lista}</ul><div class="nom-ficha-c hi-ficha"><div class="cl-banda">${x.t}${reg ? ` No. ${reg.numero}` : ''} ${reg ? marcaDoc(reg.estado) : ''}</div>
        ${otros.length > 1 || (x.varios && otros.length) ? `<p class="hi-varios">${otros.map((r) => `<button type="button" class="boton secundario-sm ${r.id === reg?.id ? 'activo' : ''}" data-doc="${r.id}">No. ${r.numero}${r.estado === 'ANULADO' ? ' (anulado)' : ''}</button>`).join('')}${x.varios && ctx.admin ? '<button type="button" class="boton secundario-sm" data-doc="0"><i class="ti ti-plus" aria-hidden="true"></i> Otro</button>' : ''}</p>` : ''}
        <form class="hi-doc" novalidate><fieldset ${ed ? '' : 'disabled'}><div class="hi-g">${campo('Fecha del documento', inp('_fecha', d._f || reg?.fecha || hoy(), 'type="date"'))}${formDoc(tipo, d)}</div></fieldset></form>
        ${falt.length && ed ? `<p class="hi-falta"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Sin llenar: ${esc(falt.join(', '))}. ${tipo === 'CONTRATO_SERVICIOS' ? 'El contrato no debe firmarse con espacios en blanco.' : tipo === 'PAGARE' ? 'Complétalo antes de imprimir.' : 'Saldrá una línea para escribirlo antes de firmar.'}</p>` : ''}
        <p class="acciones-form">${ed ? bt('guardar', 'primario-sm', 'ti-device-floppy', 'Guardar') : ''}${bt('imprimir', 'secundario-sm', 'ti-printer', ed ? 'Guardar e imprimir' : 'Imprimir')}${ctx.admin && reg?.estado === 'EMITIDO' ? bt('firmado', 'secundario-sm', 'ti-check', 'Marcar como firmado') : ''}${ctx.admin && reg && reg.estado !== 'ANULADO' ? bt('anular', 'secundario-sm', 'ti-ban', 'Anular') : ''}</p></div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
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
    const seguir = () => !sucio || confirm('Hay cambios sin guardar en este documento. ¿Salir sin guardarlos?');
    async function cambiarEstado(estado, aviso) { const { error } = await sb.from('hos_documentos').update({ estado }).eq('id', reg.id); if (error) return window.FIN.aviso(errorTxt(error)); window.FIN.aviso(aviso); if (estado === 'ANULADO') reg = null; return leer(); }
    cont.addEventListener('input', (e) => { if (e.target.closest('.hi-doc')) sucio = true; });
    cont.addEventListener('change', (e) => {
      if (e.target.name === 'adm' && e.target.closest('.bk-filtros')) { if (!seguir()) { e.target.value = actual.id; return; } actual = ads.find((a) => String(a.id) === e.target.value); reg = null; return leer(); }
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { admisionElegida = null; reg = null; return cargar(); }
      if (!e.target.closest('.hi-doc')) return;
      if (tipo === 'CONSENTIMIENTO_ESPECIFICO' && e.target.name === 'clase') { const antes = RIESGOS[d.clase] || []; leerForm(); ['riesgos', 'beneficios', 'alternativas'].forEach((k, i) => { if (!d[k] || d[k] === antes[i]) d[k] = RIESGOS[d.clase][i]; }); return pintar(); }
      if (e.target.name === 'firma') { const b = base(); leerForm(); Object.assign(d, d.firma === 'PACIENTE' ? { fnombre: b.paciente, fdpi: b.dpi, fpar: 'EL MISMO PACIENTE' } : d.firma === 'REPRESENTANTE' ? { fnombre: b.rnombre, fdpi: b.rdpi, fpar: b.rpar === 'EL MISMO PACIENTE' ? '' : b.rpar } : { fnombre: '', fdpi: '', fpar: '' }); pintar(); }
    });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.hi-doc')) e.preventDefault(); });
    cont.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-tipo]'); if (t) { if (seguir()) elegir(t.dataset.tipo); return; }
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
