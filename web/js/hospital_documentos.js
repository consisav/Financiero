// Hospital · Documentos del ingreso (script 641): qué documentos hay, sus datos, su formulario y el texto que se imprime.
// Los textos son formatos de uso común que el hospital debe revisar con su abogado. Referencias comprobadas: Código de
// Salud (Decreto 90-97, art. 6), Ley de Protección al Consumidor (Decreto 006-2003, arts. 47 a 52: sin espacios en blanco,
// copia íntegra, retracto y registro en DIACO) y Código de Comercio (Decreto 2-70, arts. 386, 399 a 401 y del pagaré).
(function () {
  const { esc } = window.UI;
  const { fmt, imprimir } = window.BANCOS;
  const { horaGt } = window.HOSPITAL;
  const hoy = () => fmt.hoy();
  const edad = (fn, al = hoy()) => { if (!fn) return null; const [a, m, d] = fn.split('-').map(Number), [a2, m2, d2] = al.split('-').map(Number); return a2 - a - (m2 < m || (m2 === m && d2 < d) ? 1 : 0); };
  const esEmerg = (a) => a.tipo === 'EMERGENCIA';
  const PRIO = { 1: 'ROJO · RESUCITACIÓN', 2: 'NARANJA · EMERGENCIA', 3: 'AMARILLO · URGENCIA', 4: 'VERDE · MENOS URGENTE', 5: 'AZUL · NO URGENTE' };
  const PARENTESCOS = ['EL MISMO PACIENTE', 'PADRE', 'MADRE', 'CÓNYUGE', 'HIJO(A)', 'HERMANO(A)', 'TUTOR LEGAL', 'REPRESENTANTE LEGAL', 'OTRO'];
  const sel = (nombre, ops, v = '', vacio = '—') => `<select name="${nombre}">${vacio != null ? `<option value="">${vacio}</option>` : ''}${ops.map((x) => { const [a, b] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(String(a))}" ${String(v ?? '') === String(a) ? 'selected' : ''}>${esc(b)}</option>`; }).join('')}</select>`;
  const campo = (t, html, cls = '') => `<label class="campo ${cls}"><span>${t}</span>${html}</label>`;
  const inp = (n, v = '', extra = '') => `<input name="${n}" value="${esc(String(v ?? ''))}" ${extra}>`;

  const DOCS = {
    HOJA_INGRESO: { t: 'Hoja de ingreso', i: 'ti-clipboard-text', g: 'Médico-legales' },
    CONSENTIMIENTO_GENERAL: { t: 'Consentimiento informado general de ingreso', i: 'ti-signature', g: 'Médico-legales' },
    CONSENTIMIENTO_ESPECIFICO: { t: 'Consentimiento informado específico', i: 'ti-medical-cross', g: 'Médico-legales', varios: 1, opcional: 1, nota: 'Uno por cada procedimiento de riesgo' },
    DECLINACION: { t: 'Voluntad anticipada o declinación', i: 'ti-hand-stop', g: 'Médico-legales', varios: 1, opcional: 1, nota: 'Solo si el paciente rechaza un tratamiento' },
    DATOS_CONFIDENCIALIDAD: { t: 'Autorización de datos y confidencialidad', i: 'ti-lock', g: 'Médico-legales' },
    CONTRATO_SERVICIOS: { t: 'Contrato de prestación de servicios hospitalarios', i: 'ti-file-certificate', g: 'Administrativos y financieros' },
    PAGARE: { t: 'Pagaré', i: 'ti-file-dollar', g: 'Administrativos y financieros', opcional: 1, nota: 'Requiere monto y vencimiento' },
    GARANTIA_PAGO: { t: 'Carta de garantía de pago', i: 'ti-shield-check', g: 'Administrativos y financieros' },
    SEGURO_MEDICO: { t: 'Solicitud a la aseguradora', i: 'ti-shield-heart', g: 'Administrativos y financieros', nota: 'Preautorización o reclamo' },
    INVENTARIO: { t: 'Inventario de pertenencias', i: 'ti-briefcase', g: 'Administrativos y financieros', varios: 1 }
  };
  const aplica = (tipo, a) => tipo !== 'SEGURO_MEDICO' || !!a.aseguradora_id;
  const RIESGOS = {
    'CIRUGÍA': ['Sangrado, infección, lesión de órganos vecinos, trombosis, reacción a medicamentos, necesidad de otra intervención y, en casos excepcionales, la muerte.', 'Resolver o aliviar la enfermedad que motiva la cirugía.', 'Tratamiento sin cirugía u observación, según el caso.'],
    'ANESTESIA': ['Náusea, dolor de garganta o de cabeza, reacción alérgica, dificultad respiratoria, cambios de presión o del ritmo cardíaco y, en casos excepcionales, daño neurológico o la muerte.', 'Permitir el procedimiento sin dolor y con vigilancia de los signos vitales.', 'Otro tipo de anestesia, si el caso lo permite.'],
    'TRANSFUSIÓN DE SANGRE': ['Fiebre, reacción alérgica, reacción por incompatibilidad, sobrecarga de líquidos y riesgo remanente de transmisión de infecciones aunque la sangre haya sido analizada.', 'Reponer la sangre o sus componentes cuando su falta pone en riesgo la vida o la recuperación.', 'Medicamentos, líquidos u otras medidas, cuando el caso lo permite.'],
    'ESTUDIO INVASIVO': ['Dolor, sangrado, infección, perforación o lesión del área, reacción al medio de contraste o a la sedación.', 'Obtener un diagnóstico más preciso para decidir el tratamiento.', 'Otros estudios menos invasivos, con menor precisión.'],
    'OTRO PROCEDIMIENTO': ['', '', '']
  };

  // Datos del ingreso que se copian al documento: así lo firmado no cambia si después se corrige la ficha.
  function baseDoc(a, B, emp, tri) {
    const p = B.pacientes.find((x) => x.id === a.paciente_id) || {}, m = B.medicos.find((x) => x.id === a.medico_id) || {}, c = B.camas.find((x) => x.id === a.cama_id) || {}, as = B.aseguradoras.find((x) => x.id === a.aseguradora_id);
    const noId = p.nombres === 'NO IDENTIFICADO';
    return { hospital: emp.razon_social || emp.nombre_comercial || '', hnit: emp.nit || '', hdir: emp.direccion || '', hrep: emp.representante || '', lugar: emp.municipio || 'Guatemala',
      paciente: noId ? 'PACIENTE NO IDENTIFICADO' : `${p.nombres || ''} ${p.apellidos || ''}`.trim(), noId, exp: p.expediente, dpi: p.dpi || '', nit: p.nit || '', nac: p.fecha_nacimiento || '', edad: edad(p.fecha_nacimiento), genero: p.genero === 'M' ? 'MASCULINO' : p.genero === 'F' ? 'FEMENINO' : '', tel: p.telefono || '', dir: p.direccion || '', sangre: p.tipo_sangre || '', alergias: p.alergias || '', emerg: p.contacto_emergencia || '', emergtel: p.telefono_emergencia || '',
      adm: a.numero, ingreso: horaGt(a.fecha_ingreso), tipo: a.tipo, forma: esEmerg(a) ? 'EMERGENCIA' : 'INGRESO NORMAL', procedencia: a.procedencia || '', motivo: a.motivo_ingreso || '', medio: a.medio_llegada || '', traslado: a.trasladado_por || '', causa: a.causa_externa || '', legal: !!a.caso_medico_legal, diag: a.diagnostico_ingreso || '',
      medico: m.nombre || '', colegiado: m.colegiado || '', cama: c.codigo ? `${c.codigo}${c.habitacion ? ` · HAB. ${c.habitacion}` : ''}` : '', tarifa: c.tarifa_diaria || 0, aseg: as?.nombre || '', poliza: a.poliza_seguro || '',
      rnombre: a.responsable_nombre || '', rdpi: a.responsable_dpi || '', rnit: a.responsable_nit || '', rpar: a.responsable_parentesco || '', rtel: a.responsable_telefono || '', rdir: a.responsable_direccion || '',
      triaje: tri ? { prioridad: tri.prioridad, presion: tri.presion, fc: tri.frecuencia_cardiaca, temp: tri.temperatura, sat: tri.saturacion, glasgow: tri.glasgow, dolor: tri.dolor, destino: tri.destino } : null };
  }
  const incapaz = (b) => b.noId || (b.edad != null && b.edad < 18);
  // Quién firma: el paciente adulto; si es menor o no está identificado, su responsable.
  const firmaInicial = (b) => (incapaz(b) ? { firma: 'REPRESENTANTE', fnombre: b.rnombre, fdpi: b.rdpi, fpar: b.rpar === 'EL MISMO PACIENTE' ? '' : b.rpar } : { firma: 'PACIENTE', fnombre: b.paciente, fdpi: b.dpi, fpar: 'EL MISMO PACIENTE' });
  // Quien paga: el responsable del ingreso o, si no hay, el paciente adulto.
  const deudorInicial = (b) => (b.rnombre ? { dnombre: b.rnombre, ddpi: b.rdpi, dnit: b.rnit, ddir: b.rdir, dtel: b.rtel } : incapaz(b) ? { dnombre: '', ddpi: '', dnit: '', ddir: '', dtel: '' } : { dnombre: b.paciente, ddpi: b.dpi, dnit: b.nit, ddir: b.dir, dtel: b.tel });
  function inicial(tipo, b) {
    const d = { ...firmaInicial(b), testigo1: '', testigo1dpi: '', testigo2: '', testigo2dpi: '', obs: '' };
    if (tipo === 'CONSENTIMIENTO_ESPECIFICO') { const [riesgos, beneficios, alternativas] = RIESGOS['CIRUGÍA']; Object.assign(d, { clase: 'CIRUGÍA', proc: '', dmed: b.medico, dcol: b.colegiado, riesgos, beneficios, alternativas, omision: '' }); }
    if (tipo === 'DECLINACION') Object.assign(d, { clase: 'DECLINACIÓN DE TRATAMIENTO', rechaza: '', motivo: '', riesgos: '', dmed: b.medico, dcol: b.colegiado });
    if (tipo === 'DATOS_CONFIDENCIALIDAD') Object.assign(d, { resguardo: 'ELECTRÓNICO Y FÍSICO', autorizados: b.rnombre && b.rnombre !== b.paciente ? b.rnombre : '', aseguradora: b.aseg ? 'SÍ' : 'NO', docencia: 'NO' });
    if (tipo === 'CONTRATO_SERVICIOS') Object.assign(d, deudorInicial(b), { visitas: '', anticipo: '', formapago: 'EFECTIVO, TARJETA O TRANSFERENCIA', diaco: '' });
    if (tipo === 'PAGARE') Object.assign(d, deudorInicial(b), { monto: '', vence: '', interes: '', lugarpago: b.hdir, aval: '', avaldpi: '', avaldir: '' });
    if (tipo === 'GARANTIA_PAGO') Object.assign(d, deudorInicial(b), { estimado: '', dias: '' });
    if (tipo === 'SEGURO_MEDICO') Object.assign(d, { tramite: 'PREAUTORIZACIÓN', plan: '', titular: b.paciente, relacion: 'TITULAR', cie: '', sintomas: '', proc: '', estimado: '' });
    if (tipo === 'INVENTARIO') Object.assign(d, { acto: 'RECEPCIÓN EN CUSTODIA', items: [{}, {}, {}, {}, {}], recibe: '' });
    return d;
  }

  // Lo que quedó en blanco en un documento sin firmar se completa con los datos actuales del ingreso.
  const completar = (tipo, datos, b) => ({ ...inicial(tipo, b), ...Object.fromEntries(Object.entries(datos || {}).filter(([, v]) => v !== '' && v != null)), _b: b });

  // ---------- Formulario ----------
  function formDoc(tipo, d) {
    const t = (k, l, cls = '', extra = '') => campo(l, inp(k, d[k], extra), cls), ar = (k, l, f = 2) => campo(l, `<textarea name="${k}" rows="${f}">${esc(d[k] || '')}</textarea>`, 'hi-2'), s = (k, l, ops, cls = '') => campo(l, sel(k, ops, d[k], null), cls);
    const dinero = 'type="number" min="0" step="0.01"';
    const deudor = `${t('dnombre', 'Quien se obliga a pagar *', 'hi-2')}${t('ddpi', 'DPI (CUI)')}${t('dnit', 'NIT')}${t('dtel', 'Teléfono')}${t('ddir', 'Dirección', 'hi-3')}`;
    const firmante = `${s('firma', 'Quién firma', [['PACIENTE', 'El paciente'], ['REPRESENTANTE', 'Su representante'], ...(tipo === 'DECLINACION' ? [] : [['NO PUEDE', 'Nadie puede firmar (urgencia)']])])}${t('fnombre', 'Nombre de quien firma', 'hi-2')}${t('fdpi', 'DPI (CUI)')}${campo('Parentesco', sel('fpar', PARENTESCOS, d.fpar))}`;
    const testigos = `${t('testigo1', 'Testigo 1', 'hi-2')}${t('testigo1dpi', 'DPI testigo 1')}${t('testigo2', 'Testigo 2', 'hi-2')}${t('testigo2dpi', 'DPI testigo 2')}`;
    const obs = ar('obs', tipo === 'CONTRATO_SERVICIOS' ? 'Condiciones adicionales' : 'Observaciones');
    const x = {
      HOJA_INGRESO: () => `${firmante}${obs}`,
      CONSENTIMIENTO_GENERAL: () => `${firmante}${testigos}${obs}`,
      CONSENTIMIENTO_ESPECIFICO: () => `${s('clase', 'Tipo', Object.keys(RIESGOS))}${t('proc', 'Procedimiento *', 'hi-2')}${t('dmed', 'Médico que informa')}${t('dcol', 'Colegiado')}${ar('riesgos', 'Riesgos explicados *', 4)}${ar('beneficios', 'Beneficios', 4)}${ar('alternativas', 'Alternativas', 4)}${ar('omision', 'Consecuencias de no realizarlo')}${firmante}${testigos}`,
      DECLINACION: () => `${s('clase', 'Tipo', ['DECLINACIÓN DE TRATAMIENTO', 'VOLUNTAD ANTICIPADA'])}${t('rechaza', 'Qué rechaza *', 'hi-2')}${t('dmed', 'Médico que informa')}${t('dcol', 'Colegiado')}${ar('riesgos', 'Riesgos de rechazarlo, ya explicados *', 4)}${ar('motivo', 'Motivo o instrucciones del paciente', 4)}${firmante}${testigos}`,
      DATOS_CONFIDENCIALIDAD: () => `${s('resguardo', 'Expediente', ['ELECTRÓNICO Y FÍSICO', 'ELECTRÓNICO', 'FÍSICO'])}${t('autorizados', 'Personas a quienes se puede informar', 'hi-2')}${s('aseguradora', 'Compartir con aseguradora', ['SÍ', 'NO'])}${s('docencia', 'Uso anónimo en docencia', ['SÍ', 'NO'])}${firmante}${obs}`,
      CONTRATO_SERVICIOS: () => `${deudor}${t('visitas', 'Horario de visitas')}${t('anticipo', 'Anticipo Q', '', dinero)}${t('formapago', 'Formas de pago', 'hi-2')}${t('diaco', 'Resolución DIACO')}${obs}`,
      PAGARE: () => `${deudor}${t('monto', 'Monto Q *', '', dinero)}${t('vence', 'Vencimiento *', '', 'type="date"')}${t('interes', 'Interés anual %', '', dinero)}${t('lugarpago', 'Lugar de pago *', 'hi-2')}${t('aval', 'Avalista (si hay)', 'hi-2')}${t('avaldpi', 'DPI del avalista')}${t('avaldir', 'Dirección del avalista', 'hi-2')}`,
      GARANTIA_PAGO: () => `${deudor}${t('estimado', 'Cuenta estimada Q', '', dinero)}${t('dias', 'Días para pagar', '', 'type="number" min="0" step="1"')}${obs}`,
      SEGURO_MEDICO: () => `${s('tramite', 'Trámite', ['PREAUTORIZACIÓN', 'RECLAMO DE GASTOS'])}${t('plan', 'Plan')}${t('titular', 'Titular de la póliza', 'hi-2')}${s('relacion', 'El paciente es', ['TITULAR', 'CÓNYUGE', 'HIJO(A)', 'OTRO DEPENDIENTE'])}${t('cie', 'Código CIE-10')}${t('sintomas', 'Inicio de síntomas', '', 'type="date"')}${t('estimado', 'Monto estimado Q', '', dinero)}${t('proc', 'Procedimiento o tratamiento', 'hi-2')}${firmante}${obs}`,
      INVENTARIO: () => `${s('acto', 'Acta de', ['RECEPCIÓN EN CUSTODIA', 'ENTREGA A FAMILIARES', 'DEVOLUCIÓN AL PACIENTE'])}${t('recibe', 'Empleado que recibe o entrega', 'hi-2')}
        <div class="hi-todo"><div class="pc-lineas cx-tabla iv-tabla pr-tabla pf-cat"><table><thead><tr><th style="width:80px">Cantidad</th><th>Objeto y descripción</th><th style="width:24%">Estado o valor declarado</th><th style="width:24%">Queda en poder de</th></tr></thead><tbody>${(d.items || []).map((it, i) => `<tr>${['c', 'd', 'e', 'p'].map((k) => `<td><input name="it_${k}_${i}" value="${esc(it[k] || '')}"></td>`).join('')}</tr>`).join('')}</tbody></table></div><button type="button" class="boton secundario-sm" data-accion="renglon"><i class="ti ti-plus" aria-hidden="true"></i> Agregar renglón</button></div>${firmante}${testigos}${obs}`
    };
    return x[tipo]();
  }
  const OBLIGA = { CONSENTIMIENTO_ESPECIFICO: { proc: 'Procedimiento', riesgos: 'Riesgos explicados' }, DECLINACION: { rechaza: 'Qué rechaza', riesgos: 'Riesgos de rechazarlo' }, PAGARE: { dnombre: 'Quien se obliga a pagar', monto: 'Monto', vence: 'Vencimiento', lugarpago: 'Lugar de pago' } };
  const PAGO = ['CONTRATO_SERVICIOS', 'PAGARE', 'GARANTIA_PAGO'];
  function pendientes(tipo, d, b) {
    const f = [], v = (x, n) => { if (x == null || x === '') f.push(n); };
    if (PAGO.includes(tipo)) { v(b.hnit, 'NIT del hospital'); v(b.hdir, 'dirección del hospital'); v(d.dnombre, 'quien se obliga a pagar'); v(d.ddpi, 'su DPI'); v(d.ddir, 'su dirección'); }
    if (tipo === 'CONTRATO_SERVICIOS') { v(b.hrep, 'representante legal del hospital'); v(d.dnit, 'NIT de quien paga'); v(d.dtel, 'teléfono de quien paga'); v(d.visitas, 'horario de visitas'); v(d.diaco, 'resolución de registro en DIACO'); }
    if (tipo === 'PAGARE') { v(d.monto, 'monto'); v(d.vence, 'vencimiento'); v(d.lugarpago, 'lugar de pago'); }
    if (d.firma !== 'NO PUEDE' && !PAGO.includes(tipo)) { v(d.fnombre, 'nombre de quien firma'); v(d.fdpi, 'DPI de quien firma'); }
    return f;
  }

  // ---------- Texto impreso ----------
  const L = (v, w = 180) => (v == null || v === '' ? `<span class="ln" style="width:${w}px"></span>` : `<b>${esc(String(v))}</b>`);
  const P = (v) => esc(v || '').replace(/\n/g, '<br>');
  const PL = (v) => (v ? P(v) : L('', 420));
  const Q = (n) => (Number(n) > 0 ? `<b>Q ${fmt.monto(Number(n))}</b> (${esc(String(window.BANCOS.enLetras(Number(n), 'QUETZALES')).toLowerCase())})` : `Q ${L('', 120)}`);
  const larga = (f) => (f ? new Date(`${f}T12:00:00`).toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const caja = (nombre, pie, dpi) => `<div><div class="fx"></div><b>${esc(nombre || '')}&nbsp;</b><br>${esc(pie)}${dpi === undefined ? '' : `<br>DPI: ${dpi ? esc(dpi) : '__________________'}`}</div>`;
  const cajaMedico = (nombre, col) => caja(nombre, `Médico${col ? ` · Colegiado ${col}` : ''}`);
  function firmas(d, b, otra) {
    const urg = d.firma === 'NO PUEDE', c = [];
    if (!urg) c.push(caja(d.fnombre, d.firma === 'PACIENTE' ? 'Paciente' : `Representante${d.fpar ? ` (${d.fpar.toLowerCase()})` : ''}`, d.fdpi || ''));
    if (otra) c.push(otra);
    if (d.testigo1 || d.testigo2 || urg) c.push(caja(d.testigo1, 'Testigo 1', d.testigo1dpi || ''), caja(d.testigo2, 'Testigo 2', d.testigo2dpi || ''));
    return `<div class="fs">${c.join('')}</div>`;
  }
  const urgencia = (b) => `<p>Se hace constar que ${L(b.paciente)} no puede firmar por su estado de urgencia y que en este momento no se cuenta con un representante que lo haga. El médico y los testigos dejan constancia de que la atención se brinda por necesidad inmediata. Este documento se completará con el paciente o su representante en cuanto sea posible.</p>`;
  const quien = (d, b) => (d.firma === 'PACIENTE' ? `Yo, ${L(d.fnombre, 260)}, con DPI (CUI) ${L(d.fdpi, 150)}, actuando en nombre propio como paciente,`
    : `Yo, ${L(d.fnombre, 260)}, con DPI (CUI) ${L(d.fdpi, 150)}, en representación del paciente ${L(b.paciente, 240)}, en calidad de ${L((d.fpar && d.fpar !== 'EL MISMO PACIENTE' ? d.fpar : '').toLowerCase(), 120)},`);
  const fichaP = (b) => `<table class="dt"><tr><td><small>Paciente</small>${esc(b.paciente)}</td><td><small>Expediente</small>${esc(String(b.exp ?? ''))}</td><td><small>DPI (CUI)</small>${esc(b.dpi)}&nbsp;</td><td><small>Edad</small>${b.edad == null ? '&nbsp;' : `${b.edad} años`}</td></tr><tr><td><small>Médico tratante</small>${esc(b.medico)}&nbsp;</td><td><small>Ingreso No.</small>${b.adm}</td><td><small>Fecha de ingreso</small>${esc(b.ingreso)}</td><td><small>Forma de ingreso</small>${esc(b.forma)}</td></tr></table>`;
  const obsTxt = (d) => (d.obs ? `<p><b>Observaciones:</b> ${P(d.obs)}</p>` : '');
  const celdas = (xs) => `<tr>${xs.map(([k, v]) => `<td><small>${k}</small>${v === '' || v == null ? '&nbsp;' : v}</td>`).join('')}</tr>`;
  const TEXTO = {
    HOJA_INGRESO(d, b) {
      const t = b.triaje, em = b.forma === 'EMERGENCIA';
      return `<h4>Paciente</h4><table class="dt">${celdas([['Nombre', esc(b.paciente)], ['Expediente', b.exp], ['DPI (CUI)', esc(b.dpi)], ['Nacimiento y edad', `${b.nac ? fmt.fechaDia(b.nac) : ''}${b.edad == null ? '' : ` · ${b.edad} años`}`]])}${celdas([['Dirección', esc(b.dir)], ['Teléfono', esc(b.tel)], ['Género', b.genero], ['Tipo de sangre', esc(b.sangre)]])}<tr><td colspan="4"><small>Alergias</small>${esc(b.alergias)}&nbsp;</td></tr></table>
        <h4>Ingreso ${em ? 'por emergencia' : 'normal'}</h4><table class="dt">${celdas([['Ingreso No.', b.adm], ['Fecha y hora', esc(b.ingreso)], ['Tipo', esc(b.tipo)], ['Cama', esc(b.cama)]])}${celdas([['Médico tratante', esc(b.medico)], ['Colegiado', esc(b.colegiado)], ['Procedencia', esc(b.procedencia)], ['Seguro y póliza', esc([b.aseg || 'PARTICULAR', b.poliza].filter(Boolean).join(' · '))]])}
        ${em ? celdas([['Medio de llegada', esc(b.medio)], ['Trasladado por', esc(b.traslado)], ['Causa', esc(b.causa)], ['Caso médico-legal', b.legal ? 'SÍ' : 'NO']]) : ''}<tr><td colspan="4"><small>Motivo</small>${esc(b.motivo)}&nbsp;</td></tr><tr><td colspan="4"><small>Diagnóstico de ingreso</small>${esc(b.diag)}&nbsp;</td></tr></table>
        ${t ? `<h4>Triaje</h4><table class="dt">${celdas([['Prioridad', `${t.prioridad} · ${PRIO[t.prioridad] || ''}`], ['Presión arterial', esc(t.presion || '')], ['Frecuencia cardíaca', t.fc], ['Temperatura', t.temp == null ? '' : `${t.temp} °C`]])}${celdas([['Saturación', t.sat == null ? '' : `${t.sat} %`], ['Glasgow', t.glasgow], ['Dolor (0-10)', t.dolor], ['Destino', esc(t.destino || '')]])}</table>` : ''}
        <h4>Responsable del paciente</h4><table class="dt">${celdas([['Nombre', esc(b.rnombre)], ['Parentesco', esc(b.rpar)], ['DPI (CUI)', esc(b.rdpi)], ['Teléfono', esc(b.rtel)]])}<tr><td colspan="2"><small>Dirección</small>${esc(b.rdir)}&nbsp;</td><td colspan="2"><small>Contacto de emergencia</small>${esc([b.emerg, b.emergtel].filter(Boolean).join(' · '))}&nbsp;</td></tr></table>${obsTxt(d)}
        ${d.firma === 'NO PUEDE' ? urgencia(b) : '<p>Quien firma declara que los datos anteriores son correctos según su conocimiento.</p>'}${firmas(d, b, caja('', 'Personal de admisión'))}`;
    },
    CONSENTIMIENTO_GENERAL(d, b) {
      const u = d.firma === 'NO PUEDE';
      return `${fichaP(b)}${u ? `${urgencia(b)}<p>La atención comprende la evaluación física, los exámenes de laboratorio, la toma de signos vitales, la administración de medicamentos y los cuidados necesarios para preservar la vida y la salud del paciente.</p>` : `<p>${quien(d, b)} autorizo el ingreso a <b>${esc(b.hospital)}</b> y declaro que:</p>
      <ol><li>Autorizo al personal médico y de enfermería a realizar la evaluación física, los exámenes de laboratorio, la toma de signos vitales, la administración de medicamentos y los cuidados básicos necesarios durante la estancia.</li>
      <li>Se me informó en términos comprensibles sobre el estado de salud, el motivo del ingreso y los servicios disponibles, y pude hacer preguntas (Código de Salud, Decreto 90-97, artículo 6).</li>
      <li>Entiendo que no se me ha garantizado un resultado.</li>
      <li>Este consentimiento <b>no incluye</b> cirugías, anestesia, transfusiones ni estudios invasivos: cada uno requiere un consentimiento específico, salvo una urgencia que ponga en riesgo la vida.</li>
      <li>Informé las alergias, enfermedades y medicamentos que conozco. Alergias: ${L(b.alergias, 200)}</li><li>Puedo retirar este consentimiento en cualquier momento, por escrito, y se me explicarán las consecuencias.</li></ol>`}${obsTxt(d)}`;
    },
    CONSENTIMIENTO_ESPECIFICO(d, b) {
      const u = d.firma === 'NO PUEDE', med = `${L(d.dmed)}${d.dcol ? `, colegiado ${esc(d.dcol)},` : ''}`;
      return `${fichaP(b)}${u ? `${urgencia(b)}<p>El médico ${med} indica que el siguiente procedimiento es necesario en forma inmediata:</p>` : `<p>${quien(d, b)} declaro que el médico ${med} me explicó de forma clara el siguiente procedimiento:</p>`}
      <table class="dt"><tr><td style="width:28%"><small>Tipo</small>${esc(d.clase)}</td><td><small>Procedimiento</small><b>${esc(d.proc)}</b>&nbsp;</td></tr><tr><td colspan="2"><small>Diagnóstico</small>${esc(b.diag)}&nbsp;</td></tr></table>
      <p><b>Beneficios esperados:</b> ${PL(d.beneficios)}</p><p><b>Riesgos:</b> ${PL(d.riesgos)}</p><p><b>Alternativas:</b> ${PL(d.alternativas)}</p><p><b>Consecuencias de no realizarlo:</b> ${PL(d.omision)}</p>
      ${u ? '' : '<p>Tuve oportunidad de preguntar y mis dudas fueron resueltas. En forma libre y voluntaria <b>AUTORIZO</b> que se realice este procedimiento. Puedo retirar esta autorización antes de que inicie. Si durante el procedimiento surge una situación imprevista que ponga en riesgo la vida, el equipo médico hará lo necesario para atenderla.</p>'}`;
    },
    DECLINACION: (d, b) => `${fichaP(b)}<p>${quien(d, b)} en pleno uso de mis facultades y sin presión de ninguna persona, ${d.clase === 'VOLUNTAD ANTICIPADA' ? 'manifiesto que es mi voluntad que, aun cuando después no pueda expresarla, <b>no se aplique</b>' : 'manifiesto que <b>NO ACEPTO</b>'} lo siguiente:</p>
      <p class="cj">${d.rechaza ? P(d.rechaza) : '&nbsp;<br>&nbsp;'}</p><p><b>${d.clase === 'VOLUNTAD ANTICIPADA' ? 'Instrucciones' : 'Motivo'}:</b> ${PL(d.motivo)}</p>
      <p>El médico ${L(d.dmed)}${d.dcol ? `, colegiado ${esc(d.dcol)},` : ''} me explicó en términos comprensibles los riesgos de esta decisión: ${PL(d.riesgos)}</p>
      <p>Asumo las consecuencias de esta decisión y libero al hospital y a su personal de la responsabilidad que resulte directamente de no aplicar lo rechazado. Esta liberación no cubre los demás cuidados, que deben continuar. Puedo cambiar de opinión en cualquier momento, avisando al personal médico.</p>`,
    DATOS_CONFIDENCIALIDAD: (d, b) => `${fichaP(b)}${d.firma === 'NO PUEDE' ? `${urgencia(b)}<p>Mientras tanto, sus datos se tratan así:</p>` : `<p>${quien(d, b)} autorizo a <b>${esc(b.hospital)}</b> a recopilar y resguardar los datos personales y de salud del paciente en las condiciones siguientes:</p>`}
      <ol><li><b>Expediente clínico:</b> se conservará en formato ${esc(d.resguardo.toLowerCase())}, con acceso limitado al personal que interviene en la atención y en su administración.</li>
      <li><b>Finalidad:</b> la atención médica, la facturación, las obligaciones legales del hospital y los fines que aquí se autorizan. No se usarán ni entregarán para otros fines sin autorización, salvo obligación legal u orden de autoridad competente.</li>
      <li><b>Confidencialidad:</b> el personal guardará el secreto profesional y respetará la intimidad del paciente (Código de Salud, Decreto 90-97, artículo 6).</li>
      <li><b>Personas a quienes se puede informar sobre su estado:</b> ${L(d.autorizados, 300)}</li>
      <li><b>Compartir con la aseguradora</b> la información necesaria para tramitar la cobertura: <b>${esc(d.aseguradora)}</b>.</li><li><b>Uso en docencia o investigación</b>, sin revelar la identidad: <b>${esc(d.docencia)}</b>.</li>
      <li>Se puede solicitar información del expediente, pedir que se corrijan los datos y retirar esta autorización por escrito, sin afectar lo ya realizado ni los registros que la ley obligue a conservar.</li></ol>${obsTxt(d)}`,
    CONTRATO_SERVICIOS: (d, b) => `${fichaP(b)}<p>En ${esc(b.lugar)}, el ${esc(larga(d._fecha))}, <b>${esc(b.hospital)}</b>, NIT ${L(b.hnit, 100)}, con dirección en ${L(b.hdir, 240)}, representado por ${L(b.hrep, 220)}, en adelante «el Hospital»; y ${L(d.dnombre, 240)}, con DPI (CUI) ${L(d.ddpi, 140)}, NIT ${L(d.dnit, 90)}, con dirección en ${L(d.ddir, 240)}, teléfono ${L(d.dtel, 90)}, en adelante «el Responsable», celebran este contrato:</p>
      <ol><li><b>Objeto.</b> El Hospital prestará al paciente los servicios de hospitalización, enfermería, medicamentos, apoyo diagnóstico y demás que indique el médico tratante, con la calidad y diligencia debidas.</li>
      <li><b>Precio.</b> Se cobrarán únicamente los servicios prestados, según las tarifas del Hospital, que están a la vista del Responsable. ${b.tarifa ? `Tarifa diaria de la habitación asignada: <b>Q ${fmt.monto(b.tarifa)}</b>. ` : ''}Los honorarios médicos se detallarán por separado. El Responsable puede pedir el estado de cuenta en cualquier momento.</li>
      <li><b>Pago.</b> Formas de pago: ${d.formapago ? esc(d.formapago.toLowerCase()) : L('')}. ${Number(d.anticipo) > 0 ? `Anticipo: ${Q(d.anticipo)}, que se abonará a la cuenta. ` : ''}El saldo se paga al egreso, contra la factura correspondiente.</li>
      <li><b>Seguro médico.</b> ${b.aseg ? `El paciente está asegurado con ${esc(b.aseg)}${b.poliza ? `, póliza ${esc(b.poliza)}` : ''}. ` : ''}El Responsable pagará el deducible, el coaseguro y los gastos que la aseguradora no cubra.</li>
      <li><b>Normas internas.</b> Horario de visitas: ${L(d.visitas, 160)}. Se debe respetar el descanso de los pacientes, las medidas de higiene y seguridad y las indicaciones del personal. No se permite fumar ni ingresar bebidas alcohólicas, armas o medicamentos ajenos al tratamiento.</li>
      <li><b>Objetos de valor.</b> Se recomienda no traerlos. El Hospital responde por los que reciba en custodia mediante el inventario de pertenencias.</li>
      <li><b>Consentimientos.</b> Este contrato no sustituye los consentimientos informados que correspondan.</li>
      <li><b>Egreso.</b> El paciente egresa por orden médica o por decisión propia, en cuyo caso firmará el alta voluntaria.</li>
      <li><b>Derechos del Responsable.</b> Nada de lo pactado implica renuncia a los derechos que reconoce la Ley de Protección al Consumidor y Usuario (Decreto 006-2003), incluido el de retractarse dentro de los cinco días hábiles siguientes a la firma si no ha hecho uso del servicio. Puede presentar sus quejas en el libro de quejas del Hospital o en la DIACO.</li>
      <li><b>Copia.</b> El Responsable recibe copia íntegra de este contrato al firmarlo.</li></ol>${d.obs ? `<p><b>Condiciones adicionales:</b> ${P(d.obs)}</p>` : ''}<p>Registro en DIACO, resolución No. ${L(d.diaco, 180)}</p>
      <div class="fs">${caja(b.hrep, 'Por el Hospital')}${caja(d.dnombre, 'El Responsable', d.ddpi || '')}</div>`,
    PAGARE: (d, b) => `<p class="mt">POR: ${Number(d.monto) > 0 ? `Q ${fmt.monto(Number(d.monto))}` : 'Q ____________'}</p><p>Lugar y fecha de creación: <b>${esc(b.lugar)}, ${esc(larga(d._fecha))}</b>.</p>
      <p>Por este <b>PAGARÉ</b>, yo, ${L(d.dnombre, 260)}, con DPI (CUI) ${L(d.ddpi, 140)}, NIT ${L(d.dnit, 90)}, con dirección en ${L(d.ddir, 260)}, <b>prometo pagar incondicionalmente</b> a la orden de <b>${esc(b.hospital)}</b>${b.hnit ? `, NIT ${esc(b.hnit)},` : ''} la suma de ${Q(d.monto)}.</p>
      <p>El pago se hará el día ${L(larga(d.vence), 180)}, en ${L(d.lugarpago, 280)}, en moneda de curso legal.</p>
      <p>${Number(d.interes) > 0 ? `La suma devengará un interés convencional del <b>${esc(String(d.interes))} % anual</b>.` : 'Este pagaré no devenga intereses convencionales.'}</p><p>Este pagaré se emite <b>SIN PROTESTO</b> y se rige por el Código de Comercio de Guatemala (Decreto 2-70).</p>
      <div class="fs">${caja(d.dnombre, 'Quien promete pagar', d.ddpi || '')}</div>${d.aval ? `<p style="margin-top:26px"><b>POR AVAL.</b> ${esc(d.aval)}, con dirección en ${L(d.avaldir, 240)}, garantiza el pago total de este pagaré.</p><div class="fs">${caja(d.aval, 'Por aval', d.avaldpi || '')}</div>` : ''}`,
    GARANTIA_PAGO: (d, b) => `${fichaP(b)}<p>Señores <b>${esc(b.hospital)}</b>:</p><p>Yo, ${L(d.dnombre, 260)}, con DPI (CUI) ${L(d.ddpi, 140)}, NIT ${L(d.dnit, 90)}, con dirección en ${L(d.ddir, 260)}, teléfono ${L(d.dtel, 90)}, <b>me comprometo a pagar</b> la cuenta hospitalaria y los honorarios médicos del paciente indicado, correspondientes al ingreso No. ${b.adm}.</p>
      <ol><li>${b.aseg ? `El paciente tiene cobertura de ${esc(b.aseg)}${b.poliza ? ` (póliza ${esc(b.poliza)})` : ''}. Mi compromiso cubre el deducible, el coaseguro y todo saldo que la aseguradora no pague.` : 'El paciente ingresa como particular: mi compromiso cubre el saldo total de la cuenta.'}</li>
      <li>La cuenta estimada es de ${Q(d.estimado)}. Es una referencia: el monto final depende de los servicios efectivamente prestados.</li><li>Pagaré el saldo ${Number(d.dias) > 0 ? `en un plazo de <b>${esc(String(d.dias))} días</b> después del egreso` : 'al egreso del paciente'}, contra la factura y el detalle de la cuenta.</li><li>Puedo solicitar el estado de cuenta en cualquier momento y objetar los cargos que no correspondan.</li></ol>${obsTxt(d)}<p class="lf">${esc(b.lugar)}, ${esc(larga(d._fecha))}.</p>
      <div class="fs">${caja(d.dnombre, 'Responsable del pago', d.ddpi || '')}${caja('', 'Por el Hospital')}</div>`,
    SEGURO_MEDICO: (d, b) => `<p>Señores <b>${esc(b.aseg)}</b>: solicitamos ${d.tramite === 'PREAUTORIZACIÓN' ? 'la <b>preautorización</b> de los servicios que se detallan' : 'el <b>reconocimiento de los gastos médicos</b> que se detallan'}, para que se cubran directamente con el hospital.</p>
      <h4>Asegurado</h4><table class="dt">${celdas([['Titular de la póliza', esc(d.titular)], ['Póliza o carné', esc(b.poliza)], ['Plan', esc(d.plan)]])}${celdas([['Paciente', esc(b.paciente)], ['DPI (CUI)', esc(b.dpi)], ['El paciente es', esc(d.relacion)]])}${celdas([['Nacimiento', b.nac ? fmt.fechaDia(b.nac) : ''], ['Género', b.genero], ['Teléfono', esc(b.tel)]])}</table>
      <h4>Información médica</h4><table class="dt">${celdas([['Ingreso No. y fecha', `${b.adm} · ${esc(b.ingreso)}`], ['Forma de ingreso', esc(b.forma)], ['Inicio de síntomas', d.sintomas ? fmt.fechaDia(d.sintomas) : '']])}<tr><td colspan="2"><small>Diagnóstico</small>${esc(b.diag)}&nbsp;</td><td><small>CIE-10</small>${esc(d.cie)}&nbsp;</td></tr><tr><td colspan="2"><small>Procedimiento o tratamiento</small>${esc(d.proc)}&nbsp;</td><td><small>Monto estimado</small>${Number(d.estimado) > 0 ? `Q ${fmt.monto(Number(d.estimado))}` : '&nbsp;'}</td></tr>${celdas([['Médico tratante', esc(b.medico)], ['Colegiado', esc(b.colegiado)], ['Hospital', esc(b.hospital)]])}</table>${obsTxt(d)}
      ${d.firma === 'NO PUEDE' ? urgencia(b) : '<p>Quien firma declara que la información es verdadera y autoriza al hospital y al médico a entregar a la aseguradora la información necesaria para este trámite.</p>'}<h4>Uso de la aseguradora</h4><table class="dt">${celdas([['No. de autorización', ''], ['Monto autorizado', ''], ['Fecha y firma', '']])}</table>${firmas(d, b, cajaMedico(b.medico, b.colegiado))}`,
    INVENTARIO(d, b) {
      const it = (d.items || []).filter((x) => x.c || x.d || x.e || x.p); while (it.length < 8) it.push({});
      return `${fichaP(b)}<p>Acta de <b>${esc(d.acto.toLowerCase())}</b>. Se registran los objetos personales y valores del paciente:</p>
      <table class="dt"><tr><th style="width:70px">Cantidad</th><th>Objeto y descripción</th><th style="width:22%">Estado o valor declarado</th><th style="width:22%">Queda en poder de</th></tr>${it.map((x) => `<tr>${['c', 'd', 'e', 'p'].map((k) => `<td>${esc(x[k] || '')}&nbsp;</td>`).join('')}</tr>`).join('')}</table>${obsTxt(d)}${d.firma === 'NO PUEDE' ? urgencia(b) : ''}<p>Quienes firman revisaron los objetos y están conformes con el detalle. Se entrega copia al paciente o a su familiar.</p><p class="lf">${esc(b.lugar)}, ${esc(larga(d._fecha))}.</p>${firmas(d, b, caja(d.recibe, d.acto === 'RECEPCIÓN EN CUSTODIA' ? 'Empleado que recibe' : 'Empleado que entrega'))}`;
    }
  };
  const CON_MEDICO = ['CONSENTIMIENTO_GENERAL', 'CONSENTIMIENTO_ESPECIFICO', 'DECLINACION', 'DATOS_CONFIDENCIALIDAD'];
  const ESTILO = `<style>.doc{font:12px/1.45 Arial,sans-serif;text-align:justify}.doc+.doc{break-before:page}.doc .em{margin:0 0 4px;font-size:11px;color:#444;text-align:left}.doc:first-of-type .em{display:none}.doc p{margin:7px 0}.doc ol{margin:6px 0;padding-left:20px}.doc li{margin:4px 0}.doc h4{margin:10px 0 3px;font-size:12px;color:#1f3a5f}.doc .dh{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #1f3a5f;margin-bottom:8px;padding-bottom:3px;text-align:left}.doc .dh b{font-size:14px;color:#1f3a5f}
    .doc table.dt{margin:4px 0 8px}.doc .dt td{vertical-align:top;font-size:11.5px;text-align:left}.doc .dt small{display:block;font-size:9px;color:#555;text-transform:uppercase}.doc .ln{display:inline-block;max-width:100%;border-bottom:1px solid #333;height:12px}.doc .cj{border:1px solid #333;padding:8px;font-weight:bold}.doc .mt{font-size:17px;font-weight:bold;text-align:right}.doc .lf{margin-top:12px}
    .doc .fs{display:grid;grid-template-columns:repeat(2,1fr);gap:12px 50px;margin-top:12px;text-align:center;font-size:11px;break-inside:avoid}.doc .fx{height:40px;border-bottom:1px solid #333;margin-bottom:3px}.doc .an{color:#b42318;font-weight:bold}</style>`;
  function htmlDoc(r) {
    const b = r.datos._b, d = { ...inicial(r.tipo, b), ...r.datos, _fecha: r.fecha };
    return `<section class="doc"><p class="em">${esc([b.hospital, b.hnit && `NIT ${b.hnit}`, b.hdir].filter(Boolean).join(' · '))}</p><div class="dh"><b>${esc(DOCS[r.tipo].t.toUpperCase())}${r.tipo === 'CONSENTIMIENTO_ESPECIFICO' ? ` · ${esc(d.clase)}` : ''}</b><span>${r.numero ? `No. ${r.numero}` : ''}${r.estado === 'ANULADO' ? ' <span class="an">ANULADO</span>' : ''}</span></div>${TEXTO[r.tipo](d, b)}${CON_MEDICO.includes(r.tipo) ? `<p class="lf">${esc(b.lugar)}, ${esc(larga(r.fecha))}.</p>${firmas(d, b, cajaMedico(d.dmed ?? b.medico, d.dcol ?? b.colegiado))}` : ''}</section>`;
  }
  const imprimirDocs = (lista, titulo, ctx) => imprimir(titulo, `${ESTILO}${lista.map(htmlDoc).join('')}`, { original: true, orgId: ctx.sel.org, locId: ctx.sel.loc });

  async function datosEmpresa(ctx) {
    const e = (await ctx.sb.from('localidades').select('*').eq('id', ctx.sel.loc).maybeSingle()).data || {};
    const [o, m] = await Promise.all([ctx.sb.from('organizaciones').select('*').eq('id', e.organizacion_id || ctx.sel.org).maybeSingle(), e.municipio_id ? ctx.sb.from('municipios').select('nombre').eq('id', e.municipio_id).maybeSingle() : { data: null }]);
    return { ...e, representante: o.data?.representante_legal || '', municipio: m.data?.nombre || '' };
  }
  const orden1 = (v) => (Array.isArray(v) ? v.map(orden1) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, orden1(v[k])])) : v);
  // Registra los documentos que falten del ingreso y los imprime juntos. El pagaré solo sale si ya se llenó su monto.
  async function imprimirTodos(ctx, a, B, emp, tri, docs) {
    const b = baseDoc(a, B, emp, tri), vig = docs.filter((x) => x.estado !== 'ANULADO');
    const nuevos = Object.keys(DOCS).filter((t) => !DOCS[t].opcional && aplica(t, a) && !vig.some((x) => x.tipo === t)).map((tipo) => ({ organizacion_id: a.organizacion_id, localidad_id: a.localidad_id, admision_id: a.id, paciente_id: a.paciente_id, numero: 0, tipo, fecha: hoy(), datos: { ...inicial(tipo, b), _b: b }, estado: 'EMITIDO' }));
    vig.filter((x) => x.estado === 'EMITIDO').forEach((x) => { x.nuevo = completar(x.tipo, x.datos, b); });
    let todos = [...vig.map((x) => (x.nuevo ? { ...x, datos: x.nuevo } : x)), ...nuevos];
    if (ctx.admin && a.estado !== 'ANULADA') {
      for (const x of vig.filter((y) => y.nuevo && JSON.stringify(orden1(y.nuevo)) !== JSON.stringify(orden1(y.datos)))) { const { error } = await ctx.sb.from('hos_documentos').update({ datos: x.nuevo }).eq('id', x.id); if (error) return window.FIN.aviso(window.UI.traducirError(error)); }
      for (const n of nuevos) { const { error } = await ctx.sb.from('hos_documentos').insert(n); if (error) return window.FIN.aviso(window.UI.traducirError(error)); }
      todos = ((await ctx.sb.from('hos_documentos').select('*').eq('admision_id', a.id).order('numero')).data || []).filter((x) => x.estado !== 'ANULADO');
    }
    const orden = Object.keys(DOCS); todos.sort((x, y) => orden.indexOf(x.tipo) - orden.indexOf(y.tipo) || x.numero - y.numero);
    imprimirDocs(todos, `Documentos de ingreso No. ${a.numero}`, ctx);
    const inc = todos.filter((x) => x.estado === 'EMITIDO' && PAGO.includes(x.tipo) && pendientes(x.tipo, x.datos, x.datos._b).length).map((x) => DOCS[x.tipo].t);
    window.FIN.aviso(`${todos.length} documentos listos para imprimir${todos.some((x) => x.tipo === 'PAGARE') ? '' : '. El pagaré no se incluye: llena primero su monto y vencimiento'}${inc.length ? `. Tienen datos en blanco, complétalos antes de firmar: ${inc.join(', ')}` : ''}`);
  }

  window.HOS_DOCS = { completar, DOCS, RIESGOS, OBLIGA, PRIO, PARENTESCOS, esEmerg, aplica, baseDoc, inicial, formDoc, pendientes, htmlDoc, imprimirDocs, imprimirTodos, datosEmpresa, sel, campo, inp };
})();
