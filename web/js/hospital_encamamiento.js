// Hospital · Encamamiento (script 643): habitación, cama, estado al ingreso, antecedentes, plan de cuidado y acompañante
// del paciente que se queda internado. Se llega desde «Necesita encamamiento» en Ingreso de pacientes o desde el menú.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  const { baseHospital, exportar, col, kpi, marca, nomPac, empresaDe, horaGt, botonesExp, q, NIVELES, ventana } = window.HOSPITAL;
  const { PARENTESCOS, esEmerg, sel, campo, inp } = window.HOS_DOCS;
  const errorTxt = (e) => window.UI.traducirError(e);
  const FALTA = 'Falta instalar el script 643 (Encamamiento) en Supabase.';
  const OPC = {
    servicio: ['MEDICINA INTERNA', 'CIRUGÍA', 'TRAUMATOLOGÍA', 'GINECOLOGÍA Y OBSTETRICIA', 'PEDIATRÍA', 'CARDIOLOGÍA', 'NEUROLOGÍA', 'ONCOLOGÍA', 'CUIDADOS INTENSIVOS', 'OTRO'],
    condicion: ['ESTABLE', 'DELICADO', 'GRAVE', 'CRÍTICO'], conciencia: ['ALERTA', 'CONFUSO', 'SOMNOLIENTO', 'INCONSCIENTE', 'SEDADO'], movilidad: ['CAMINA SOLO', 'CON AYUDA', 'SILLA DE RUEDAS', 'NO SE LEVANTA'],
    dieta: ['GENERAL', 'BLANDA', 'LÍQUIDA', 'DIABÉTICA', 'BAJA EN SAL', 'POR SONDA', 'NADA POR VÍA ORAL'], oxigeno: ['NO REQUIERE', 'CÁNULA NASAL', 'MASCARILLA SIMPLE', 'MASCARILLA CON RESERVORIO', 'VENTILACIÓN NO INVASIVA', 'VENTILACIÓN MECÁNICA'],
    acceso_venoso: ['NINGUNO', 'PERIFÉRICO', 'CENTRAL'], aislamiento: ['NINGUNO', 'DE CONTACTO', 'POR GOTAS', 'AÉREO', 'PROTECTOR'], riesgo: ['BAJO', 'MEDIO', 'ALTO'],
    visitas: ['HORARIO GENERAL', 'UN ACOMPAÑANTE PERMANENTE', 'HORARIO DE INTENSIVO', 'VISITAS RESTRINGIDAS', 'SIN VISITAS']
  };
  const NUM = { dias_estimados: [0, 999, 1], frecuencia_cardiaca: [0, 300, 1], frecuencia_respiratoria: [0, 100, 1], temperatura: [20, 45, 0.1], saturacion: [0, 100, 1], glucosa: [0, 2000, 1], peso_kg: [0, 500, 0.01], talla_cm: [0, 260, 0.1], dolor: [0, 10, 1] };
  const ETIQ = { servicio: 'Servicio', enfermero: 'Enfermero(a) responsable', dias_estimados: 'Días estimados', condicion: 'Condición', conciencia: 'Conciencia', movilidad: 'Movilidad', presion: 'Presión arterial', frecuencia_cardiaca: 'Frec. cardíaca', frecuencia_respiratoria: 'Frec. respiratoria', temperatura: 'Temperatura °C', saturacion: 'Saturación %', glucosa: 'Glucosa mg/dl', peso_kg: 'Peso kg', talla_cm: 'Talla cm', dolor: 'Dolor (0-10)',
    diagnostico: 'Diagnóstico', motivo: 'Motivo', antecedentes: 'Antecedentes', alergias: 'Alergias', medicamentos: 'Medicamentos que toma', dieta: 'Dieta', oxigeno: 'Oxígeno', acceso_venoso: 'Acceso venoso', aislamiento: 'Aislamiento', riesgo_caidas: 'Riesgo de caídas', riesgo_ulceras: 'Riesgo de úlceras', indicaciones: 'Indicaciones médicas', estudios: 'Estudios solicitados', acompanante: 'Acompañante', acompanante_parentesco: 'Parentesco', acompanante_telefono: 'Teléfono', visitas: 'Visitas', observaciones: 'Observaciones' };
  const local = (v) => (v ? new Date(new Date(v).getTime() - 6 * 36e5).toISOString().slice(0, 16) : '');
  const edad = (f) => { if (!f) return ''; const [a, m, d] = f.split('-').map(Number), [x, y, z] = fmt.hoy().split('-').map(Number); return `${x - a - (y < m || (y === m && z < d) ? 1 : 0)} años`; };

  window.PANTALLAS['hos-encamamiento'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Encamamiento', icono: 'ti-bed', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Hospital · Registros' });
    const { sb } = ctx;
    let B = null, ads = [], enc = [], actual = null, d = null, tri = null, sucio = false, ver = 'ABIERTAS';
    const encDe = (a) => enc.find((e) => e.admision_id === a?.id);
    const pac = (a) => B.pacientes.find((p) => p.id === a?.paciente_id) || {}, cama = (a) => B.camas.find((c) => c.id === a?.cama_id), tipoH = (id) => B.tiposHab.find((t) => String(t.id) === String(id)), med = (id) => B.medicos.find((m) => String(m.id) === String(id))?.nombre || '';
    // Una cama de emergencia (sin tipo) o de otro tipo no cuenta: el paciente sigue ahí mientras espera la suya.
    const enCama = (a, tipo) => { const c = cama(a); return !!c?.tipo_habitacion_id && String(c.tipo_habitacion_id) === String(tipo); };
    const editable = () => ctx.admin && actual?.estado === 'ABIERTA';
    const visibles = () => ads.filter((a) => (ver === 'TODAS' ? true : ver === 'PENDIENTES' ? a.estado === 'ABIERTA' && !encDe(a) : ver === 'EGRESADAS' ? a.estado !== 'ABIERTA' : a.estado === 'ABIERTA'));
    async function iniciar() { if (!(await ctx.cargarBase())) return; const id = window.HOSPITAL.encamar; window.HOSPITAL.encamar = null; await cargar(id); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-bed'); return; }
      try {
        B = await baseHospital(ctx);
        const [a, e] = await Promise.all([sb.from('hos_admisiones').select('*').eq('localidad_id', ctx.sel.loc).eq('requiere_encamamiento', true).neq('estado', 'ANULADA').order('numero', { ascending: false }).limit(500), sb.from('hos_encamamientos').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }).limit(1000)]);
        if (a.error) throw a.error; if (e.error) throw e.error; ads = a.data || []; enc = e.data || [];
      } catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${/requiere_encamamiento|hos_encamamientos/.test(e?.message || '') ? FALTA : esc(errorTxt(e))}</p>`; return; }
      ctx.filtros(campo('Mostrar', sel('ver', [['ABIERTAS', 'Internados y pendientes'], ['PENDIENTES', 'Pendientes de encamamiento'], ['EGRESADAS', 'Ya egresados'], ['TODAS', 'Todos']], ver, null)), botonesExp);
      const vs = visibles(); await elegir(ads.find((x) => x.id === id) || vs.find((x) => x.estado === 'ABIERTA' && !encDe(x)) || vs[0] || null);
    }
    // Lo que ya se sabe del ingreso y del triaje viene escrito: solo se completa lo que falta.
    async function elegir(a) {
      actual = a; tri = null; sucio = false; d = null; if (!a) return pintar();
      const e = encDe(a), p = pac(a);
      if (!e && esEmerg(a)) { const r = await sb.from('hos_triaje').select('*').eq('admision_id', a.id).limit(1); if (actual !== a) return; tri = r.data?.[0] || null; }
      const c = cama(a);
      d = e ? { ...e, fecha: local(e.fecha) } : { fecha: local(new Date()), tipo_habitacion_id: c?.tipo_habitacion_id || '', nivel_cuidado: tipoH(c?.tipo_habitacion_id)?.nivel_cuidado || '', medico_id: a.medico_id, diagnostico: a.diagnostico_ingreso, motivo: a.motivo_ingreso, acompanante: a.responsable_nombre || p.contacto_emergencia, acompanante_parentesco: a.responsable_parentesco, acompanante_telefono: a.responsable_telefono || p.telefono_emergencia,
        ...(tri ? Object.fromEntries(['presion', 'frecuencia_cardiaca', 'temperatura', 'saturacion', 'dolor'].map((k) => [k, tri[k]])) : {}) };
      d.cama_id = enCama(a, d.tipo_habitacion_id) ? a.cama_id : ''; d.alergias = p.alergias; pintar();
    }
    const opCamas = () => {
      const c = cama(actual), ls = B.camas.filter((x) => x.activo && x.estado === 'DISPONIBLE' && d.tipo_habitacion_id && String(x.tipo_habitacion_id) === String(d.tipo_habitacion_id) && x.id !== c?.id).map((x) => [x.id, `${x.codigo} · hab. ${x.habitacion || '—'} · ${q(x.tarifa_diaria)}/día`]);
      if (enCama(actual, d.tipo_habitacion_id)) ls.unshift([c.id, `${c.codigo} · cama actual`]);
      return sel('cama_id', ls, d.cama_id, !d.tipo_habitacion_id ? 'Elige antes el tipo' : `${ls.length ? 'En espera de cama' : 'Sin camas libres: en espera'}${c && !enCama(actual, d.tipo_habitacion_id) ? ` (sigue en ${c.codigo})` : ''}`);
    };
    const nota = () => { const t = tipoH(d.tipo_habitacion_id); return t ? (t.descripcion || t.incluye || '').toLowerCase().replace(/^./, (x) => x.toUpperCase()) : 'Elige el tipo de habitación para ver qué incluye y sus camas libres.'; };
    function formulario() {
      const p = pac(actual), e = encDe(actual), ed = editable();
      const t = (k, cls = '') => campo(ETIQ[k], NUM[k] ? inp(k, d[k], `type="number" min="${NUM[k][0]}" max="${NUM[k][1]}" step="${NUM[k][2]}"`) : inp(k, d[k]), cls);
      const s = (k, ops, cls = '') => campo(ETIQ[k], sel(k, d[k] && !(ops || OPC[k]).includes(d[k]) ? [d[k], ...(ops || OPC[k])] : ops || OPC[k], d[k]), cls);
      const seg = B.aseguradoras.find((x) => x.id === actual.aseguradora_id)?.nombre || 'PARTICULAR';
      return `<div class="cl-banda">${esc(nomPac(p))} · Ingreso No. ${actual.numero} ${e ? `· Encamamiento No. ${e.numero}` : '<span class="pc-marca pendiente">SIN REGISTRAR</span>'}</div>
        <p class="hi-nota he-pac">${[p.genero === 'M' ? 'Masculino' : p.genero === 'F' ? 'Femenino' : '', edad(p.fecha_nacimiento), p.tipo_sangre && `Sangre ${p.tipo_sangre}`, esEmerg(actual) ? 'Emergencia' : 'Ingreso normal', horaGt(actual.fecha_ingreso), seg, cama(actual) && `Cama actual ${cama(actual).codigo}`].filter(Boolean).map((x) => esc(String(x))).join(' · ')}</p>
        <form class="hi-form he-form" novalidate><fieldset ${ed ? '' : 'disabled'}>
        <section><h3 class="hi-h">1. Habitación y equipo</h3><div class="hi-g">${campo('Fecha y hora *', inp('fecha', d.fecha, 'type="datetime-local"'))}${campo('Tipo de habitación *', sel('tipo_habitacion_id', B.tiposHab.filter((x) => x.activo || String(x.id) === String(d.tipo_habitacion_id)).map((x) => [x.id, x.nombre]), d.tipo_habitacion_id), 'hi-2')}${campo('Nivel de cuidado *', sel('nivel_cuidado', NIVELES, d.nivel_cuidado), 'hi-2')}<label class="campo hi-2"><span>Cama</span><span data-camas>${opCamas()}</span></label>${t('dias_estimados')}
          ${s('servicio', null, 'hi-2')}${campo('Médico responsable', sel('medico_id', B.medicos.filter((m) => m.activo || m.id === d.medico_id).map((m) => [m.id, m.nombre]), d.medico_id), 'hi-2')}${t('enfermero', 'hi-2')}<p class="hi-nota he-nota" data-nota title="${esc(tipoH(d.tipo_habitacion_id)?.incluye || '')}">${esc(nota())}</p></div></section>
        <section><h3 class="hi-h">2. Estado, alergias y estudios</h3><div class="hi-g">${s('condicion')}${s('conciencia')}${s('movilidad')}${['presion', 'frecuencia_cardiaca', 'frecuencia_respiratoria', 'temperatura', 'saturacion', 'glucosa', 'peso_kg', 'talla_cm', 'dolor'].map((k) => t(k)).join('')}${t('alergias', 'hi-2')}${t('estudios', 'hi-2')}</div></section>
        <section><h3 class="hi-h">3. Diagnóstico y antecedentes</h3><div class="hi-g">${t('diagnostico', 'hi-2')}${t('motivo', 'hi-2')}${t('antecedentes', 'hi-2')}${t('medicamentos', 'hi-2')}</div></section>
        <section><h3 class="hi-h">4. Plan de cuidado</h3><div class="hi-g">${s('dieta')}${s('oxigeno')}${s('acceso_venoso')}${s('aislamiento')}${s('riesgo_caidas', OPC.riesgo)}${s('riesgo_ulceras', OPC.riesgo)}${t('indicaciones', 'hi-2')}</div></section>
        <section><h3 class="hi-h">5. Acompañante y visitas</h3><div class="hi-g">${t('acompanante', 'hi-2')}${s('acompanante_parentesco', PARENTESCOS)}${t('acompanante_telefono')}${s('visitas', null, 'hi-2')}${t('observaciones', 'hi-2')}</div></section></fieldset>
        <p class="modal-error tk-error" role="alert"></p><p class="acciones-form">${ed ? '<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar encamamiento</button> ' : ''}${e ? '<button type="button" class="boton secundario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir hoja</button>' : ''}</p></form>`;
    }
    function pintar() {
      const ab = ads.filter((a) => a.estado === 'ABIERTA'), pen = ab.filter((a) => !encDe(a)), vs = visibles(), esp = ab.filter((a) => encDe(a) && !enCama(a, encDe(a).tipo_habitacion_id));
      const detP = (t, xs) => ventana(t, [['Ingreso', 'texto', (a) => String(a.numero)], ['Paciente', 'texto', (a) => nomPac(pac(a))], ['Tipo de habitación', 'texto', (a) => tipoH(encDe(a)?.tipo_habitacion_id)?.nombre], ['Cama', 'texto', (a) => cama(a)?.codigo], ['Fecha', 'texto', (a) => horaGt(encDe(a)?.fecha || a.fecha_ingreso)]], xs);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ec-kpis hi-kpis">${kpi('Pendientes', pen.length, pen.length ? 'ec-alerta' : '', detP('Pendientes', pen))}${kpi('Internados', ab.length - pen.length, '', detP('Internados', ab.filter((a) => encDe(a))))}${kpi('En espera de cama', esp.length, '', detP('En espera de cama', esp))}${B.tiposHab.filter((t) => t.activo).slice(0, 5).map((t) => { const cs = B.camas.filter((c) => c.activo && c.tipo_habitacion_id === t.id); return kpi(`Libres · ${esc(t.nombre.replace(/^HABITACIÓN /, '').split(/[,(]/)[0].trim())}`, `${cs.filter((c) => c.estado === 'DISPONIBLE').length} de ${cs.length}`, 'ec-fin', ventana(t.nombre, [['Cama', 'texto', (c) => c.codigo], ['Habitación', 'texto', (c) => c.habitacion], ['Estado', 'texto', (c) => c.estado]], cs)); }).join('')}</div>
        <div class="hi-dsplit"><ul class="hi-lista he-lista">${vs.map((a) => { const e = encDe(a); return `<li><button type="button" data-a="${a.id}" class="${a.id === actual?.id ? 'activo' : ''}"><i class="ti ${esEmerg(a) ? 'ti-ambulance' : 'ti-bed'}" aria-hidden="true"></i><span>${esc(nomPac(pac(a)))}<small>Ingreso ${a.numero} · ${esc(cama(a)?.codigo || 'sin cama')}${e ? ` · ${esc(tipoH(e.tipo_habitacion_id)?.nombre || '')}` : ''}</small></span>${a.estado !== 'ABIERTA' ? marca(a.estado) : `<span class="pc-marca ${e ? 'aprobada' : 'pendiente'}">${e ? 'INTERNADO' : 'PENDIENTE'}</span>`}</button></li>`; }).join('') || '<li class="hi-nota">No hay pacientes. En Ingreso de pacientes elige «Sí» en «¿Necesita encamamiento?».</li>'}</ul>
        <div class="nom-ficha-c hi-ficha">${actual ? formulario() : '<p class="ck-elige"><i class="ti ti-bed" aria-hidden="true"></i> Elige un paciente de la lista.</p>'}</div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const cfg = () => ({ titulo: 'Encamamiento de pacientes', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Encamamiento', archivo: 'encamamiento', parametros: [`Empresa: ${empresaDe(ctx)}`],
      columnas: [col('Ingreso', 'entero', 8), col('Paciente', 'texto', 30), col('Tipo de habitación', 'texto', 28), col('Cama', 'texto', 9), col('Nivel de cuidado', 'texto', 22), col('Servicio', 'texto', 18), col('Médico', 'texto', 26), col('Fecha', 'texto', 15), col('Días est.', 'entero', 9), col('Condición', 'texto', 12), col('Estado', 'texto', 12)],
      filas: visibles().map((a) => { const e = encDe(a) || {}; return { valores: [a.numero, nomPac(pac(a)), tipoH(e.tipo_habitacion_id)?.nombre || '', cama(a)?.codigo || '', e.nivel_cuidado || '', e.servicio || '', med(e.medico_id || a.medico_id), e.fecha ? horaGt(e.fecha) : '', e.dias_estimados ?? '', e.condicion || '', a.estado !== 'ABIERTA' ? a.estado : e.id ? 'INTERNADO' : 'PENDIENTE'] }; }) });
    function hoja() {
      const e = encDe(actual), p = pac(actual), f = (...ks) => `<table style="width:100%;border-collapse:collapse;margin:0 0 8px">${ks.map((r) => `<tr>${r.map(([k, v]) => `<td style="border:1px solid #bbb;padding:4px 6px;font-size:12px;width:${100 / r.length}%"><small style="color:#555">${k}</small><br>${esc(String(v ?? '') || '—')}</td>`).join('')}</tr>`).join('')}</table>`;
      const x = (...ks) => ks.map((k) => [ETIQ[k], k === 'alergias' ? p.alergias : e[k]]), h = (t) => `<h3 style="margin:8px 0 4px;font-size:13px">${t}</h3>`, firma = (t) => `<td style="text-align:center;padding-top:42px;font-size:12px">__________________________<br>${t}</td>`;
      imprimir(`Hoja de encamamiento No. ${e.numero}`, `${f([['Paciente', `${p.nombres} ${p.apellidos}`], ['Expediente', p.expediente], ['DPI', p.dpi], ['Edad', edad(p.fecha_nacimiento)]], [['Ingreso', `No. ${actual.numero} · ${horaGt(actual.fecha_ingreso)}`], ['Forma', esEmerg(actual) ? 'EMERGENCIA' : 'INGRESO NORMAL'], ['Tipo de sangre', p.tipo_sangre], ['Seguro', B.aseguradoras.find((y) => y.id === actual.aseguradora_id)?.nombre || 'PARTICULAR']])}
        ${h('Habitación y equipo')}${f([['Fecha', horaGt(e.fecha)], ['Tipo de habitación', tipoH(e.tipo_habitacion_id)?.nombre], ['Cama', cama(actual)?.codigo || 'EN ESPERA'], ['Nivel de cuidado', e.nivel_cuidado]], [['Médico responsable', med(e.medico_id)], ...x('enfermero', 'servicio', 'dias_estimados')])}
        ${h('Estado al encamarse')}${f(x('condicion', 'conciencia', 'movilidad', 'presion', 'frecuencia_cardiaca', 'frecuencia_respiratoria'), x('temperatura', 'saturacion', 'glucosa', 'peso_kg', 'talla_cm', 'dolor'))}
        ${h('Diagnóstico y antecedentes')}${f(x('diagnostico', 'motivo'))}${f(x('antecedentes', 'alergias', 'medicamentos'))}
        ${h('Plan de cuidado')}${f(x('dieta', 'oxigeno', 'acceso_venoso', 'aislamiento', 'riesgo_caidas', 'riesgo_ulceras'))}${f(x('indicaciones', 'estudios'))}
        ${h('Acompañante y visitas')}${f(x('acompanante', 'acompanante_parentesco', 'acompanante_telefono', 'visitas', 'observaciones'))}
        <table style="width:100%"><tr>${firma('Médico responsable')}${firma('Enfermería')}${firma('Paciente o responsable')}</tr></table>`, { orgId: ctx.sel.org, locId: ctx.sel.loc });
    }
    const seguir = () => !sucio || confirm('Hay cambios sin guardar en este encamamiento. ¿Salir sin guardarlos?');
    cont.addEventListener('input', (e) => { if (e.target.closest('.he-form')) sucio = true; });
    cont.addEventListener('change', (e) => {
      if (e.target.name === 'ver' && e.target.closest('.bk-filtros')) { if (!seguir()) { e.target.value = ver; return; } ver = e.target.value; const vs = visibles(); return elegir(vs.includes(actual) ? actual : vs[0] || null); }
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { actual = null; sucio = false; return cargar(null); }
      if (e.target.name === 'tipo_habitacion_id' && e.target.closest('.he-form')) {
        const f = cont.querySelector('.he-form'), t = tipoH(e.target.value); d.tipo_habitacion_id = e.target.value; d.cama_id = f.elements.cama_id.value;
        f.querySelector('[data-camas]').innerHTML = opCamas(); const n = f.querySelector('[data-nota]'); n.textContent = nota(); n.title = t?.incluye || ''; if (t) f.elements.nivel_cuidado.value = t.nivel_cuidado;
      }
    });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.he-form')) return; e.preventDefault();
      const f = e.target, el = f.elements, er = (m, c) => { f.querySelector('.modal-error').textContent = m; if (c) el[c]?.focus(); };
      const v = { admision_id: actual.id }; [...el].forEach((x) => { if (x.name) v[x.name] = x.tagName === 'INPUT' && x.type === 'text' ? x.value.trim().toUpperCase() : x.value.trim(); });
      if (!v.fecha) return er('Escribe la fecha y hora.', 'fecha'); if (!v.tipo_habitacion_id) return er('Elige el tipo de habitación.', 'tipo_habitacion_id'); if (!v.nivel_cuidado) return er('Elige el nivel de cuidado.', 'nivel_cuidado');
      const mal = [...el].find((x) => x.type === 'number' && !x.checkValidity()); if (mal) return er(`Revisa «${ETIQ[mal.name]}»: el valor está fuera de rango.`, mal.name);
      v.fecha = `${v.fecha.slice(0, 16)}:00-06:00`;
      const b = f.querySelector('[type=submit]'); b.disabled = true; const { data, error } = await sb.rpc('hos_guardar_encamamiento', { p: v }); b.disabled = false;
      if (error) return er(/hos_guardar_encamamiento/.test(error.message) ? FALTA : errorTxt(error));
      sucio = false; window.FIN.aviso(`Encamamiento No. ${data.numero} guardado${v.cama_id ? '' : ': queda en espera de cama'}`); cargar(actual.id);
    });
    cont.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const a = e.target.closest('[data-a]'); if (a) { if (seguir()) elegir(ads.find((x) => String(x.id) === a.dataset.a)); return; }
      if (e.target.closest('[data-accion="imprimir"]')) { if (sucio) return window.FIN.aviso('Guarda los cambios antes de imprimir'); hoja(); }
    });
    iniciar();
  };
})();
