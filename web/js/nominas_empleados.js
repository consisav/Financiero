// Nóminas, Planillas y RRHH › Catálogos › Empleados (script 402): ficha del empleado con el diseño del sistema anterior.
//   Arriba la definición de la persona: el empleado se liga a la ficha general de Datos Personas (persona_id).
//   «Nueva Persona» abre Datos Personas dentro de esta pantalla y al guardar regresa con la persona elegida;
//   «Ver Datos Exist.» abre la ficha de la persona ligada. Nombres, DPI, NIT, nacimiento, sexo, correo, teléfono,
//   dirección, estado civil, escolaridad y profesión se copian de la persona al guardar el empleado (la planilla,
//   las boletas y los informes los leen del empleado).
//   Banda azul: departamento, cargo (puesto), jornada, turno y estado. Luego reloj, locker, fechas del puesto,
//   vacaciones, forma de pago, IGSS, IRTRA y tipo de sangre.
//   Pestañas: Descuentos y Bonificaciones fijas (se aplican en cada planilla ordinaria), Responsabilidades, Suspensiones,
//   Inasistencias, Vacaciones, Records, Historia (acciones de personal y planillas) y Cuentas/Confidencial (salario).
// Usa las utilidades de nominas.js (window.NOM) y la pantalla de datos_personas.js.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { num, r2, q, sum, col, kpi, empresaDe, faltaScript, nombre, marca, botonesExp, exportar, baseNomina, deptoTxt, MES, dias } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  // Nóminas, Planillas y RRHH › Catálogos › Personal: el catálogo y la consulta de personas (las mismas pantallas de Administración).
  window.PANTALLAS['nom-personas'] = (c, m) => window.PANTALLAS['datos-personas'](c, m);
  window.PANTALLAS['nom-consulta-personas'] = (c, m) => window.PANTALLAS['consulta-personas'](c, m);
  const AVISO402 = 'Falta ejecutar en Supabase el script 402_nominas_empleado_ficha.sql (ficha del empleado).';
  const err = (e) => (/nom_(tipos_empleado|turnos|empleado_conceptos|empleado_registros)|persona_id|tipo_empleado_id|turno_id/.test(e?.message || '') ? AVISO402 : window.UI.traducirError(e));
  const sigCod = (f) => Math.max(0, ...f.map((x) => Number(x.codigo) || 0)) + 1;
  const SANGRE = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
  const PESTANAS = [['descuentos', 'Descuentos'], ['bonificaciones', 'Bonificaciones'], ['responsabilidades', 'Responsabilidades'], ['suspensiones', 'Suspensiones'], ['inasistencias', 'Inasistencias'], ['vacaciones', 'Vacaciones'], ['records', 'Records'], ['historia', 'Historia'], ['confidencial', 'Cuentas/Confidencial'], ['tareas', 'Plan de tareas']];
  // Plan de tareas y actividades (script 771): si lo ejecuta, con qué frecuencias, su sucursal y su usuario del sistema.
  const FREC = [['POR HORAS', 'Por horas'], ['DIARIA', 'Diaria'], ['SEMANAL', 'Semanal'], ['MENSUAL', 'Mensual'], ['POR RANGO', 'Por rango de fechas'], ['UNA VEZ', 'Una sola vez']];
  const EN_FORM = ['confidencial', 'tareas'];
  const CLASES = {
    RESPONSABILIDAD: ['EQUIPO', 'HERRAMIENTA', 'VEHÍCULO', 'FONDO O CAJA', 'LLAVES', 'UNIFORME', 'OTRO'],
    RECORD: ['RECONOCIMIENTO', 'LLAMADA DE ATENCIÓN', 'AMONESTACIÓN', 'CAPACITACIÓN', 'EVALUACIÓN', 'OTRO']
  };
  const iniciales = (t) => (String(t || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('') || '?').toUpperCase();
  const etqPersona = (p) => `${p.codigo} · ${[p.nombres, p.apellidos].filter(Boolean).join(' ')}${p.dpi ? ` · DPI ${p.dpi}` : p.nit ? ` · NIT ${p.nit}` : ''}`;
  const fechaHora = (t) => (t ? new Date(t).toLocaleString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

  // Datos de la persona que se copian al empleado.
  function dePersona(p, cat, con400) {
    const c = (id) => cat.find((x) => x.id === id)?.nombre || null;
    const v = { persona_id: p.id, nombres: String(p.nombres || '').toUpperCase(), apellidos: String(p.apellidos || '').toUpperCase(), dpi: p.dpi || null, nit: p.nit || null, fecha_nacimiento: p.fecha_nacimiento || null,
      genero: p.sexo === 'MASCULINO' ? 'M' : p.sexo === 'FEMENINO' ? 'F' : null, correo: p.correo || null, telefono: (p.telefonos || []).find((t) => t.numero)?.numero || null };
    if (con400) Object.assign(v, { direccion: (p.direccion || p.direccion_facturacion || '').toUpperCase() || null, nacionalidad: p.nacionalidad || null, estado_civil: p.estado_civil ? (/\(A\)$/.test(p.estado_civil) ? p.estado_civil : `${p.estado_civil}(A)`) : null, escolaridad: c(p.escolaridad_id), profesion: c(p.profesion_id) });
    return v;
  }

  window.PANTALLAS['nom-empleados'] = function (raiz, m, ruta) {
    // Estado que sobrevive al ir y volver de Datos Personas. «#/nominas/nom-empleados/ID» abre ese empleado
    // (lo usa la Consulta de Empleados).
    const st = { perTipo: null, buscar: '', ver: 'ACTIVO', actualId: null, nuevo: false, borrador: null, tab: 'descuentos', fotoNueva: null };
    if (/^\d+$/.test(String(ruta || ''))) { st.actualId = Number(ruta); st.ver = 'TODOS'; }
    const vista = () => { const c = document.createElement('div'); c.className = 'ne-vista'; raiz.replaceChildren(c); empleados(c); };
    const verPersona = (id) => {
      const c = document.createElement('div'); c.className = 'ne-vista'; raiz.replaceChildren(c);
      window.PANTALLAS['datos-personas'](c, null, { id, tipo: 'EMPLEADO', grupo: 'Nóminas, Planillas y RRHH · Empleados', textoVolver: 'Volver a Empleados',
        volver: (p) => { if (p && st.borrador) st.borrador.persona_id = p.id; vista(); } });
    };
    vista();

    function empleados(cont) {
      const ctx = montar(cont, { titulo: 'Empleados', icono: 'ti-users', clase: 'bk-movimientos bm-solo cx-rep nom-emp ne', grupo: 'Nóminas, Planillas y RRHH · Catálogos' });
      const { sb } = ctx;
      let B = null;
      const X = { tipos: [], turnos: [], bancos: [], personas: [], cat: [], ok402: true, ok400: false };
      const actual = () => (B ? B.empleados.find((x) => x.id === st.actualId) || null : null);

      async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
      async function cargar() {
        if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-users'); return; }
        try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
        await extras();
        if (st.clase && !B.clases.some((c) => String(c.id) === st.clase)) st.clase = '';
        if (st.actualId && !actual()) st.actualId = null;
        elegirInicial();
        const act = B.empleados.filter((e) => e.estado === 'ACTIVO');
        ctx.filtros(`<label class="campo"><span>Mostrar</span><select name="ver">${['ACTIVO', 'SUSPENDIDO', 'BAJA', 'TODOS'].map((x) => `<option ${st.ver === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${N.selClase(B, st.clase)}
          <label class="campo ne-selemp"><span>Empleado <b data-emp-n></b></span><span class="ne-nav"><button type="button" class="icono-boton" data-nav="-1" title="Anterior" aria-label="Empleado anterior"><i class="ti ti-chevron-left" aria-hidden="true"></i></button><input data-emp list="ne-emps" placeholder="Código, nombre o DPI…" autocomplete="off"><button type="button" class="icono-boton" data-nav="1" title="Siguiente" aria-label="Empleado siguiente"><i class="ti ti-chevron-right" aria-hidden="true"></i></button></span><datalist id="ne-emps"></datalist></label>
          <div class="ne-resumen" title="Planilla mensual ${q(sum(act.map((x) => num(x.salario_base) + num(x.bonificacion))))} · Salario promedio ${q(act.length ? sum(act.map((x) => num(x.salario_base))) / act.length : 0)}"><span><b>${act.length}</b> activos</span></div>`,
          `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-user-plus" aria-hidden="true"></i> Nuevo empleado</button>' : ''}${botonesExp}`);
        pintar();
      }
      async function extras() {
        const loc = ctx.sel.loc, org = ctx.sel.org;
        const leer = () => Promise.all([sb.from('nom_tipos_empleado').select('*').eq('localidad_id', loc).order('codigo'), sb.from('nom_turnos').select('*').eq('localidad_id', loc).order('codigo')]);
        let [t, u] = await leer();
        X.ok402 = !t.error;
        if (X.ok402 && !(t.data || []).length && ctx.admin) { await sb.rpc('nom_asegurar_catalogos_3', { p_localidad: loc }); [t, u] = await leer(); }
        X.tipos = t.data || []; X.turnos = u.error ? [] : u.data || [];
        const [bp, pe, ca] = await Promise.all([sb.from('nom_bancos_pago').select('codigo, banco').eq('localidad_id', loc).eq('activo', true).order('codigo'),
          window.UI.todo(sb.from('personas').select('id, codigo, nombres, apellidos, dpi, nit, tipo_id, activo').eq('organizacion_id', org).order('codigo')),
          sb.from('personas_catalogos').select('id, tipo, codigo, nombre').eq('organizacion_id', org)]);
        X.bancos = bp.error ? [] : bp.data || []; X.personas = pe.error ? [] : pe.data || []; X.cat = ca.error ? [] : ca.data || [];
        X.ok400 = B.jornadas.length > 0;
        const [su, us] = await Promise.all([sb.from('sucursales').select('id, codigo, nombre').eq('localidad_id', loc).eq('activo', true).order('codigo'), ctx.admin ? sb.rpc('nom_tareas_usuarios', { p_localidad: loc }) : { data: [] }]);
        X.sucursales = su.error ? [] : su.data || []; X.usuarios = us.error ? [] : us.data || [];
      }

      function elegirInicial() {
        if (st.nuevo || actual()) return;
        const l = lista0();
        if (l.length) st.actualId = l[0].id; else if (ctx.admin) st.nuevo = true;
      }
      // Valor sugerido del tipo de descuento o bonificación (script 404): porcentaje del salario o monto.
      const sugerido = (c) => (!c || !num(c.valor) ? {} : c.calculo === 'PORCENTAJE' ? { porcentaje: num(c.valor) } : { valor: num(c.valor) });
      const etqEmp = (e) => `${e.codigo} · ${nombre(e)}`;
      // Selector de empleado de la barra superior (con anterior y siguiente).
      function selector() {
        const l = lista0(), i = ctx.pFil.querySelector('[data-emp]'), d = ctx.pFil.querySelector('#ne-emps'), n = ctx.pFil.querySelector('[data-emp-n]');
        if (d) d.innerHTML = l.map((e) => `<option value="${esc(etqEmp(e))}">${esc(e.dpi || '')}</option>`).join('');
        if (i) i.value = st.nuevo ? '' : actual() ? etqEmp(actual()) : '';
        if (i) i.placeholder = st.nuevo ? 'Nuevo empleado' : 'Código, nombre o DPI…';
        if (n) n.textContent = `(${l.length})`;
      }
      const abrirEmp = (id) => { st.nuevo = false; st.borrador = null; st.fotoNueva = null; st.actualId = id; pintar(); };
      const lista0 = () => B.empleados.filter((e) => (st.ver === 'TODOS' || e.estado === st.ver) && (!st.clase || String(e.clasificacion_id) === st.clase) && (!st.buscar || `${e.codigo} ${nombre(e)} ${e.dpi || ''}`.toLowerCase().includes(st.buscar.toLowerCase())));

      function pintar() {
        const e = st.nuevo ? null : actual();
        ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico ne-cuerpo">
          ${X.ok402 ? '' : `<p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${AVISO402}</p>`}
          ${st.nuevo || e ? `<div class="ne-ficha-c">${ficha(e)}</div>` : ctx.vacio('Sin empleados en la empresa.', 'ti-users')}</div>`;
        selector();
        window.CUENTAS_XLSX.ajustarAlto(cont);
        cargarTab();
        cargarFoto(e);
      }

      // Unidad organizacional por omisión del empleado nuevo: ADMINISTRACIÓN (si existe y está activa); se cambia con su lista.
      const unidadAdmin = () => (B.deptos || []).find((d) => d.activo !== false && /^\s*ADMINISTRACI[OÓ]N\s*$/i.test(d.nombre))?.id || null;

      const conPlan = () => !B.empleados.length || B.empleados.some((x) => 'ejecuta_tareas' in x);
      function planTareas(v, check, campo, sel, dis) {
        if (!conPlan()) return '<p class="ne-nota">Falta instalar el script 771 (Tareas y Actividades) en Supabase.</p>';
        // Sin tocar la ficha, las frecuencias salen del empleado (nulo = todas); con cambios sin guardar, de la ficha.
        const w = { ...v }; if (w.ejecuta_tareas === undefined) w.ejecuta_tareas = true; FREC.forEach(([k]) => { w[`tf_${k}`] ??= !v.tareas_frecuencias || v.tareas_frecuencias.includes(k); });
        const ck = (k, l, clase = '') => `<label class="ne-chk ${clase}"><input type="checkbox" name="${k}" ${w[k] ? 'checked' : ''} ${dis}><span>${l}</span></label>`;
        return `<div class="ne-plan-g"><section class="ne-sec-c"><h4><i class="ti ti-checklist" aria-hidden="true"></i> Tareas y actividades</h4>${ck('ejecuta_tareas', '<b>Ejecuta plan de tareas y actividades</b>')}<fieldset class="ne-plan-f" ${w.ejecuta_tareas ? '' : 'disabled'}><legend>Frecuencias que le corresponden</legend>${FREC.map(([k, t]) => ck(`tf_${k}`, t)).join('')}</fieldset><p class="ne-nota">Las actividades se definen en Catálogos › Tareas y Actividades.</p></section>
          <section class="ne-sec-c"><h4><i class="ti ti-user-check" aria-hidden="true"></i> Sucursal y usuario</h4><div class="ne-g2">${campo('Sucursal', sel('sucursal_id', X.sucursales.map((s) => [s.id, `${s.codigo} · ${s.nombre}`]), X.sucursales.length ? 'Sin sucursal' : 'La empresa no tiene sucursales'))}${campo('Usuario del sistema', sel('perfil_id', X.usuarios.map((u) => [u.id, `${u.nombre}${u.usuario ? ` (${u.usuario})` : ''}`]), 'Sin usuario'))}</div><p class="ne-nota">Con su usuario enlazado, al ingresar al sistema se abre sola su planificación del día para que la registre.</p></section></div>`;
      }

      function ficha(e) {
        const base = e || { codigo: sigCod(B.empleados), fecha_ingreso: fmt.hoy(), inicio_puesto: fmt.hoy(), tipo_contrato: 'INDEFINIDO', jornada: 'DIURNA', salario_base: B.par.salario_minimo || 0, bonificacion: B.par.bonificacion_incentivo || 250, forma_pago: 'TRANSFERENCIA', estado: 'ACTIVO', dias_vacaciones: 15, tipo_cuenta: 'MONETARIA', tipo_empleado_id: X.tipos[0]?.id || null, departamento_id: unidadAdmin() };
        const bo = st.borrador && st.borrador.de === (e ? e.id : 'nuevo') ? st.borrador : null;
        const v = { ...base, ...(bo || {}) };
        const dis = ctx.admin ? '' : 'disabled';
        const val = (k) => esc(String(v[k] ?? ''));
        const inp = (k, extra = '') => `<input name="${k}" value="${val(k)}" ${dis} ${extra}>`;
        const fecha = (k) => `<input type="date" name="${k}" value="${esc(String(v[k] || ''))}" ${dis}>`;
        const chk = (k) => `<input type="checkbox" name="${k}" ${v[k] === true || v[k] === 'true' || v[k] === 'on' ? 'checked' : ''} ${dis}>`;
        const sel = (k, ops, vacio = '—', extra = '') => `<select name="${k}" ${dis} ${extra}>${vacio !== null ? `<option value="">${vacio}</option>` : ''}${ops.map(([a, b, c]) => `<option value="${esc(String(a))}" ${c != null ? `data-cod="${esc(String(c))}"` : ''} ${String(v[k] ?? '') === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
        const per = X.personas.find((p) => String(p.id) === String(v.persona_id || ''));
        const persTxt = per ? etqPersona(per) : '';
        const jornadas = B.jornadas.length ? B.jornadas.filter((j) => j.activo || j.codigo === v.jornada).map((j) => [j.codigo, `${j.nombre} (${num(j.horas_dia)} h)`, j.codigo]) : [['DIURNA', 'Diurna (8 h)', 'D'], ['MIXTA', 'Mixta (7 h)', 'M'], ['NOCTURNA', 'Nocturna (6 h)', 'N']];
        const hora = (t) => String(t || '').slice(0, 5);
        const bancos = [...X.bancos.map((b) => [b.banco, `${b.codigo} · ${b.banco}`]), ...(v.banco && !X.bancos.some((b) => b.banco === v.banco) ? [[v.banco, v.banco]] : [])];
        const motivos = B.motivos.filter((m) => m.tipo === 'BAJA').map((m) => [m.nombre, m.nombre]);
        if (v.motivo_baja && !motivos.some((m) => m[0] === v.motivo_baja)) motivos.push([v.motivo_baja, v.motivo_baja]);
        const actualiza = e && (e.modificado_en || e.creado_en) ? `${e.modificado_por_nombre || e.creado_por_nombre || ''} ${fechaHora(e.modificado_en || e.creado_en)}`.trim() : '';
        const sinPersona = e && !v.persona_id;
        const campo = (l, control, clase = '') => `<label class="ne-f ${clase}"><span>${l}</span>${control}</label>`;
        const opCod = (lista) => lista.map((x) => [x.id, `${x.codigo} · ${x.nombre}`]);
        const turnos = X.turnos.filter((t) => t.activo || String(t.id) === String(v.turno_id)).map((t) => [t.id, `${t.codigo} · ${t.nombre}${t.hora_inicio ? ` (${hora(t.hora_inicio)}–${hora(t.hora_fin)})` : ''}`]);
        const check = (k, l) => `<label class="ne-chk">${chk(k)}<span>${l}</span></label>`;
        return `<form class="ne-form" novalidate autocomplete="off">
          <header class="ne-cab">
            <div class="ne-foto${(e && e.foto_ruta) || (!e && st.fotoNueva) ? ' con' : ''}">
              <label class="ne-foto-l" title="${ctx.admin ? 'Cargar fotografía del empleado' : 'Fotografía'}"><img data-foto-img alt="" hidden><span class="ne-ini">${esc(iniciales(per ? `${per.nombres} ${per.apellidos || ''}` : nombre(v)))}</span>${ctx.admin ? '<span class="ne-foto-cam" aria-hidden="true"><i class="ti ti-camera"></i></span><input type="file" accept="image/jpeg,image/png,image/webp" data-foto hidden>' : ''}</label>
              ${ctx.admin && ((e && e.foto_ruta) || (!e && st.fotoNueva)) ? '<button type="button" class="ne-foto-x" data-accion="quitar-foto" title="Quitar fotografía" aria-label="Quitar fotografía"><i class="ti ti-x" aria-hidden="true"></i></button>' : ''}
            </div>
            <div class="ne-cab-id">
              <label class="ne-emp-c"><span>EMP.</span><input name="codigo" type="number" value="${val('codigo')}" ${dis}></label>
              ${e ? marca(e.estado) : '<span class="pc-marca pendiente">NUEVO</span>'}
            </div>
            <div class="ne-cab-per">
              <div class="ne-per-fila">
                <div class="ne-f ne-persona"><span>Persona <small data-per-cod ${per ? '' : 'hidden'}>Persona ${per ? esc(String(per.codigo)) : ''}</small></span>
                  <div class="ne-combo">${tiposPersona().length ? `<select name="per_tipo" class="ne-per-tipo" title="Tipo de persona que se lista" aria-label="Tipo de persona" ${dis}><option value="">Todos los tipos</option>${tiposPersona().map((c) => `<option value="${c.id}" ${String(perTipo()) === String(c.id) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>` : ''}
                    <input name="persona" value="${esc(persTxt || (sinPersona ? nombre(v) : ''))}" placeholder="Elige o busca la persona por nombre, código, DPI o NIT" role="combobox" aria-expanded="false" aria-controls="ne-per-lista" autocomplete="off" ${dis}>
                    <button type="button" class="ne-per-abrir" data-accion="per-lista" title="Ver la lista de personas" aria-label="Ver la lista de personas" ${dis}><i class="ti ti-chevron-down" aria-hidden="true"></i></button>
                    <div class="ne-per-lista" id="ne-per-lista" role="listbox" hidden></div></div></div>
                <div class="ne-per-acc">${ctx.admin ? '<button type="button" class="boton secundario-sm" data-accion="nueva-persona"><i class="ti ti-user-plus" aria-hidden="true"></i> Nueva Persona</button>' : ''}</div>
              </div>
              <div class="ne-per-fila ne-per-fila2">
                ${campo('Tipo de empleado', sel('tipo_empleado_id', opCod(X.tipos.filter((t) => t.activo || String(t.id) === String(v.tipo_empleado_id)))))}
                ${campo('Estado', sel('estado', [['ACTIVO', 'ACTIVO'], ['SUSPENDIDO', 'SUSPENDIDO'], ['BAJA', 'BAJA']], null), 'ne-est')}
                <label class="ne-f ne-motivo" ${v.estado === 'BAJA' ? '' : 'hidden'}><span>Motivo de baja</span>${motivos.length ? sel('motivo_baja', motivos) : inp('motivo_baja')}</label>
                <div class="ne-cab-acc"><button type="button" class="boton secundario-sm" data-accion="ver-persona" ${v.persona_id ? '' : 'disabled'}><i class="ti ti-id" aria-hidden="true"></i> Ver Datos Exist.</button>${ctx.admin ? `${st.nuevo || bo ? '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>' : ''}<button type="submit" class="boton primario-sm" ${X.ok402 ? '' : 'disabled'}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>` : ''}</div>
              </div>
              <input type="hidden" name="persona_id" value="${esc(String(v.persona_id || ''))}">
              <input type="hidden" name="empleado_anterior" value="${val('empleado_anterior')}">
            </div>
          </header>
          ${sinPersona ? '<p class="ne-alerta"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Este empleado aún no está ligado a una persona: búscala en «Persona» o créala con «Nueva Persona».</p>' : ''}
          <p class="modal-error tk-error" role="alert"></p>
          <div class="ne-secs">
            <section class="ne-sec-c"><h4><i class="ti ti-briefcase" aria-hidden="true"></i> Puesto y horario</h4><div class="ne-g2">
              ${campo('Unidad organizacional', sel('departamento_id', opCod(B.deptos.filter((d) => d.activo !== false || String(d.id) === String(v.departamento_id)))))}${campo('Cargo', sel('puesto_id', opCod(B.puestos)))}
              ${campo('Jornada', sel('jornada', jornadas.map(([a, t]) => [a, t]), null))}${campo('Turno', sel('turno_id', turnos))}
              <div class="ne-fechas ne-ancho">${campo('Fecha ingreso', fecha('fecha_ingreso'))}${campo('Inicio puesto', fecha('inicio_puesto'))}${campo('Fin puesto', fecha('fin_puesto'))}${campo('Fecha liquidación', fecha('fecha_baja'))}</div></div></section>
            <section class="ne-sec-c"><h4><i class="ti ti-building-bank" aria-hidden="true"></i> Pago y control</h4><div class="ne-g2">
              ${B.empleados.length && !N.conArea(B) ? '' : `<div class="ne-cuenta ne-ancho ne-area">${B.clases.length ? campo('Clasificación', sel('clasificacion_id', B.clases.filter((c) => c.activo || c.id === v.clasificacion_id).map((c) => [c.id, c.nombre]), v.clasificacion_id ? null : 'Según su puesto')) : ''}${campo('Área de la nómina', sel('area', N.areasDe(ctx, v.area), null))}${campo('Se le paga', sel('frecuencia_pago', [['MENSUAL', 'Mensual'], ['QUINCENAL', 'Quincenal']], 'Según la empresa'))}</div>`}
              ${campo('Forma de pago', sel('forma_pago', [['TRANSFERENCIA', 'TRANSFERENCIA'], ['CHEQUE', 'CHEQUE'], ['EFECTIVO', 'EFECTIVO']], null))}${campo('Banco', bancos.length ? sel('banco', bancos) : inp('banco'))}
              <div class="ne-cuenta ne-ancho">${campo('Cuenta bancaria', inp('cuenta_bancaria'))}${campo('Clave reloj', inp('clave_reloj'))}${campo('# Locker', inp('locker'))}</div>
              <div class="ne-marcaje ne-ancho"><div class="ne-checks">${check('marca_reloj', 'Marca reloj')}${check('paga_extras', 'Paga horas extra')}${check('paga_irtra', 'Paga IRTRA')}</div>${campo('Celular de marcaje', inp('celular_marcaje'))}${campo('Dónde trabaja', sel('lugar_trabajo', [['DENTRO', 'Dentro de la empresa'], ['FUERA', 'Fuera de la empresa']], st.nuevo ? 'Según el puesto' : null))}</div></div></section>
            <section class="ne-sec-c"><h4><i class="ti ti-shield-heart" aria-hidden="true"></i> IGSS y generales</h4><div class="ne-g2">
              ${campo('Afiliación IGSS', inp('igss_afiliacion'))}${campo('Suspendido IGSS', sel('suspendido_igss', [['false', 'No'], ['true', 'Sí']], null))}
              ${campo('Condición laboral IGSS', sel('igss_condicion', [['P', 'Permanente'], ['T', 'Temporal']], null))}${campo('Tiempo de contrato IGSS', sel('igss_tiempo_contrato', [['TC', 'Tiempo completo'], ['TP', 'Tiempo parcial']], null))}
              ${campo('Días de vacaciones', `<input type="number" min="0" max="60" name="dias_vacaciones" value="${val('dias_vacaciones')}" ${dis}>`)}${campo('Tipo de sangre', sel('tipo_sangre', SANGRE.map((x) => [x, x])))}</div></section>
          </div>
          <div class="ne-tabs-c">
            <nav class="ne-tabs" role="tablist">${PESTANAS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" class="${st.tab === k ? 'activa' : ''}" aria-selected="${st.tab === k}">${t}</button>`).join('')}${actualiza ? `<span class="ne-actualiza" title="Última modificación"><i class="ti ti-history" aria-hidden="true"></i> Actualizó ${esc(actualiza)}</span>` : ''}</nav>
            <div class="ne-panel">
              <div class="ne-tabcont" ${EN_FORM.includes(st.tab) ? 'hidden' : ''}></div>
              <div class="ne-plan" ${st.tab === 'tareas' ? '' : 'hidden'}>${planTareas(v, check, campo, sel, dis)}</div>
              <div class="ne-conf" ${st.tab === 'confidencial' ? '' : 'hidden'}>${confidencial(v, inp, sel, dis)}</div>
            </div>
          </div>
          ${num(v.salario_base) && num(B.par.salario_minimo) && num(v.salario_base) < num(B.par.salario_minimo) ? '<p class="ne-alerta"><i class="ti ti-alert-triangle" aria-hidden="true"></i> El salario (Cuentas/Confidencial) es menor al salario mínimo de los parámetros.</p>' : ''}
        </form>`;
      }

      // Cuentas/Confidencial en una sola banda: salario, Informe del Empleador y datos de la persona, lado a lado.
      function confidencial(v, inp, sel, dis) {
        const campo = (l, c) => `<label class="ne-f"><span>${l}</span>${c}</label>`;
        const n = (k, l, step = '0.01') => campo(l, `<input type="number" step="${step}" min="0" name="${k}" value="${esc(String(v[k] ?? ''))}" class="num" ${dis}>`);
        const t = (k, l) => campo(l, inp(k));
        const s = (k, l, ops, vacio = '—') => campo(l, sel(k, ops.map((x) => (Array.isArray(x) ? x : [x, x])), vacio));
        const per = X.personas.find((p) => String(p.id) === String(v.persona_id || ''));
        const dato = (l, x) => `<div><small>${l}</small><b title="${esc(x || '')}">${esc(x || '—')}</b></div>`;
        return `<div class="ne-conf-g${X.ok400 ? '' : ' sin400'}">
          <section class="ne-sec-c"><h4><i class="ti ti-lock" aria-hidden="true"></i> Salario y contrato</h4><div class="ne-g2">
            ${n('salario_base', 'Salario mensual Q *')}${n('bonificacion', 'Bonif. incentivo Q')}${s('tipo_contrato', 'Contrato', [['INDEFINIDO', 'Indefinido'], ['PLAZO FIJO', 'Plazo fijo'], ['POR OBRA', 'Por obra']], null)}
            ${conDestajo() ? `${s('modalidad_pago', 'Modalidad de pago', [['FIJO', 'Fijo en planilla'], ['DESTAJO', 'A destajo']], null)}<label class="ne-f" data-destajo ${v.modalidad_pago === 'DESTAJO' ? '' : 'hidden'}><span>A destajo desde</span><input type="date" name="destajo_desde" value="${esc(String(v.destajo_desde || ''))}" ${dis}></label><p class="ne-nota ne-ancho" data-destajo ${v.modalidad_pago === 'DESTAJO' ? '' : 'hidden'}>La nómina le paga el valor de sus actividades terminadas en lugar del salario mensual.</p>` : ''}
            ${X.ok400 ? s('tipo_cuenta', 'Tipo de cuenta', [['MONETARIA', 'Monetaria'], ['AHORRO', 'Ahorro']], null) : ''}</div></section>
          ${X.ok400 ? `<section class="ne-sec-c"><h4><i class="ti ti-file-certificate" aria-hidden="true"></i> Informe del Empleador y emergencias</h4><div class="ne-g4">
            ${n('hijos', 'Hijos', '1')}${s('pueblo', 'Pueblo de pertenencia', ['MAYA', 'GARÍFUNA', 'XINCA', 'LADINO / MESTIZO', 'OTRO'])}${t('idioma', 'Idioma')}${s('discapacidad', 'Discapacidad', [['false', 'No'], ['true', 'Sí']], null)}
            ${t('irtra_carne', 'Carné IRTRA')}${t('licencia', 'Licencia de conducir')}${t('contacto_emergencia', 'Contacto de emergencia')}${t('telefono_emergencia', 'Teléfono de emergencia')}</div></section>` : ''}
          <section class="ne-sec-c"><h4><i class="ti ti-id" aria-hidden="true"></i> Datos de la persona</h4>
            <div class="ne-datos">${dato('DPI', v.dpi)}${dato('NIT', v.nit)}${dato('Nacimiento', v.fecha_nacimiento ? fmt.fechaDia(v.fecha_nacimiento) : '')}${dato('Sexo', v.genero === 'M' ? 'Masculino' : v.genero === 'F' ? 'Femenino' : '')}${dato('Teléfono', v.telefono)}${dato('Correo', v.correo)}${X.ok400 ? `${dato('Dirección', v.direccion)}${dato('Estado civil', v.estado_civil)}${dato('Escolaridad', v.escolaridad)}${dato('Profesión', v.profesion)}` : ''}</div>
            <p class="ne-nota">${per && String(per.id) !== String(st.actualId ? actual()?.persona_id : '') ? 'Se copian de la persona al guardar.' : 'Se cambian en Datos Personas con «Ver Datos Exist.».'}</p></section>
        </div>`;
      }

      // ---------- Pestañas ----------
      async function cargarTab() {
        const caja = ctx.pDet.querySelector('.ne-tabcont'); if (!caja) return;
        const t = st.tab; if (EN_FORM.includes(t)) return;
        const e = st.nuevo ? null : actual();
        if (!e) { caja.innerHTML = '<p class="ne-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Guarda el empleado para ver y registrar esta pestaña.</p>'; return; }
        caja.innerHTML = '<p class="ne-nota">Cargando…</p>';
        let html;
        try { html = await TABS[t](e); } catch (x) { html = `<p class="ne-nota pc-rojo">${esc(err(x))}</p>`; }
        if (st.tab === t && caja.isConnected) { caja.innerHTML = html; ajustarTabla(); }
      }
      // La tabla de la pestaña ocupa todo el alto libre de la ficha (muestra el mayor número de registros);
      // si la pantalla es baja, conserva unas 5 filas y la ficha se desplaza para que nada quede oculto.
      function ajustarTabla() {
        const caja = ctx.pDet.querySelector('.ne-tabcont'), cuerpo = ctx.pDet.querySelector('.ne-cuerpo');
        const ts = [...(caja?.querySelectorAll('.ne-tabla-c') || [])]; if (!ts.length || !cuerpo || caja.hidden) return;
        ts.forEach((t) => { t.style.height = ''; t.style.maxHeight = 'none'; });
        // Alto libre: dentro de la ficha o, cuando la ficha crece con la página, lo que sobra de la ventana.
        const libre = Math.max(cuerpo.clientHeight - cuerpo.scrollHeight, window.innerHeight - document.documentElement.scrollHeight - 8);
        // Tablas lado a lado (Historia): todas toman el alto de la fila; apiladas: se reparten el espacio libre.
        const juntas = ts.every((t) => Math.abs(t.getBoundingClientRect().top - ts[0].getBoundingClientRect().top) < 4);
        const alto = Math.max(...ts.map((t) => t.offsetHeight));
        ts.forEach((t) => { t.style.height = juntas ? `${Math.max(200, alto + libre - 2)}px` : `${Math.max(ts.length > 1 ? 150 : 200, t.offsetHeight + libre / ts.length - 2)}px`; });
      }
      if (!window.__neAjuste) { window.__neAjuste = true; let tm; window.addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(() => window.__neAjustar?.(), 150); }); }
      window.__neAjustar = ajustarTabla;
      const tablaHtml = (cab, filas, vacio) => `<div class="ne-tabla-c"><table class="ne-tabla"><thead><tr>${cab.map(([t, c]) => `<th class="${c || ''}">${t}</th>`).join('')}</tr></thead><tbody>${filas.join('') || `<tr><td colspan="${cab.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;
      const td = (x, c = '') => `<td class="${c}">${esc(String(x ?? ''))}</td>`;

      async function tabConceptos(e, tipo) {
        const [r, rc] = await Promise.all([sb.from('nom_empleado_conceptos').select('*').eq('empleado_id', e.id).order('id'), sb.from('nom_conceptos').select('*').eq('localidad_id', ctx.sel.loc).order('codigo')]);
        if (r.error) throw r.error;
        if (!rc.error) B.conceptos = rc.data || []; // el catálogo pudo cambiar en otra pantalla
        const cons = B.conceptos.filter((c) => c.tipo === tipo);
        const filas = (r.data || []).filter((x) => cons.some((c) => c.id === x.concepto_id));
        const libres = cons.filter((c) => c.activo !== false && !filas.some((x) => x.concepto_id === c.id));
        const ed = ctx.admin ? '' : 'disabled';
        const auto = tipo === 'DESCUENTO'
          ? [['IGSS', 'IGSS LABORAL (automático)', `${num(B.par.igss_laboral)}`, ''], ['ISR', 'ISR EMPLEADOS (automático, según la tabla del año)', '', '']]
          : [['B.I.', 'BONIFICACIÓN INCENTIVO (Decreto 37-2001)', '', fmt.monto(e.bonificacion)]];
        const rows = [...auto.map(([c, d, p, v]) => `<tr class="ne-auto"><td class="ne-centro">${c}</td><td>${d}</td><td class="num">${p}</td><td class="num">${v}</td><td class="ne-centro"><input type="checkbox" checked disabled></td><td class="ne-centro"><input type="checkbox" disabled></td><td></td></tr>`),
          ...filas.map((x) => { const c = cons.find((y) => y.id === x.concepto_id); return `<tr data-ec-id="${x.id}" class="${x.suspender ? 'ne-susp' : ''}"><td class="ne-centro">${esc(c.codigo)}</td><td>${esc(c.nombre)}</td>
            <td><input data-ec="porcentaje" type="number" step="0.001" min="0" max="100" class="num" value="${num(x.porcentaje) || ''}" ${ed}></td><td><input data-ec="valor" type="number" step="0.01" min="0" class="num" value="${num(x.valor) ? r2(x.valor).toFixed(2) : ''}" ${ed}></td>
            <td class="ne-centro"><input data-ec="parte_salario" type="checkbox" ${x.parte_salario ? 'checked' : ''} ${ed}></td><td class="ne-centro"><input data-ec="suspender" type="checkbox" ${x.suspender ? 'checked' : ''} ${ed}></td>
            <td>${ctx.admin ? '<button type="button" class="icono-boton rp-peligro" data-quitar-ec title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td></tr>`; })];
        const titulo = tipo === 'DESCUENTO' ? 'ASIGNACIÓN DE DESCUENTOS' : 'ASIGNACIÓN DE BONIFICACIONES';
        return `<div class="ne-asig"><div class="ne-asig-t"><h4>${titulo}</h4><p>* Porcentaje: sobre el salario del período. Valor: monto mensual (en la quincena se toma la mitad). Se aplican en cada planilla ordinaria mientras no estén suspendidos. Los ${tipo === 'DESCUENTO' ? 'descuentos' : 'ingresos'} se definen en Catálogos › Conceptos de ingreso y descuento.</p></div>
          <div class="ne-asig-g">${tablaHtml([['Tipo', 'ne-centro'], ['Descripción'], ['Porcentaje', 'num'], ['Valor', 'num'], ['Parte salario', 'ne-centro'], ['Suspender', 'ne-centro'], ['']], rows, '')}
          ${ctx.admin ? `<div class="ne-asig-acc"><b>Incluir ${tipo === 'DESCUENTO' ? 'descuentos' : 'bonificaciones'}</b><button type="button" class="boton secundario-sm" data-accion="todos-conceptos" data-tipo="${tipo}" ${libres.length ? '' : 'disabled'}>Todos</button>
            <select data-agregar-concepto aria-label="Agregar concepto"><option value="">Selectivos…</option>${libres.map((c) => `<option value="${c.id}">${esc(c.codigo)} · ${esc(c.nombre)}</option>`).join('')}</select>
            <small>${filas.length} asignado(s) · Q ${fmt.monto(sum(filas.filter((x) => !x.suspender).map((x) => (num(x.porcentaje) ? num(e.salario_base) * num(x.porcentaje) / 100 : num(x.valor)))))} al mes</small></div>` : ''}</div>
          ${ctx.admin ? `<div class="ne-add" data-add="concepto" data-tipo="${tipo}"><b><i class="ti ti-plus" aria-hidden="true"></i> ${tipo === 'DESCUENTO' ? 'Nuevo descuento' : 'Nueva bonificación'}</b>
            <label><span>Descripción</span><input name="nc_nombre" maxlength="80" placeholder="${tipo === 'DESCUENTO' ? 'SEGURO MÉDICO, ANTICIPO…' : 'COMISIÓN, BONO POR PRODUCTIVIDAD…'}"></label>
            <label><span>Cálculo</span><select name="nc_calculo"><option value="MONTO">Valor mensual</option><option value="PORCENTAJE">Porcentaje del salario</option></select></label>
            <label><span>Valor o %</span><input name="nc_valor" type="number" step="0.01" min="0" class="num"></label>
            <button type="button" class="boton primario-sm" data-accion="crear-concepto" data-tipo="${tipo}">Agregar</button>
            <small>Se crea en el catálogo de ${tipo === 'DESCUENTO' ? 'descuentos' : 'bonificaciones'} y queda asignado a este empleado.</small></div>` : ''}</div>`;
      }
      async function tabRegistros(e, tipo) {
        const r = await sb.from('nom_empleado_registros').select('*').eq('empleado_id', e.id).eq('tipo', tipo).order('fecha', { ascending: false }); if (r.error) throw r.error;
        const ed = ctx.admin ? '' : 'disabled', resp = tipo === 'RESPONSABILIDAD';
        const rows = (r.data || []).map((x) => `<tr data-er-id="${x.id}"><td><input data-er="fecha" type="date" value="${x.fecha || ''}" ${ed}></td>
          <td><select data-er="clase" ${ed}><option value="">—</option>${CLASES[tipo].map((c) => `<option ${x.clase === c ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
          <td><input data-er="descripcion" value="${esc(x.descripcion || '')}" ${ed}></td>${resp ? `<td><input data-er="valor" type="number" step="0.01" min="0" class="num" value="${num(x.valor) || ''}" ${ed}></td>` : ''}
          <td><input data-er="documento" value="${esc(x.documento || '')}" ${ed}></td>${resp ? `<td class="ne-centro"><input data-er="devuelto" type="checkbox" ${x.devuelto ? 'checked' : ''} ${ed}></td>` : ''}
          <td>${ctx.admin ? '<button type="button" class="icono-boton rp-peligro" data-quitar-er title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td></tr>`);
        const cab = [['Fecha'], ['Clase'], ['Descripción'], ...(resp ? [['Valor Q', 'num']] : []), ['Documento'], ...(resp ? [['Devuelto', 'ne-centro']] : []), ['']];
        const pend = resp ? (r.data || []).filter((x) => !x.devuelto) : [];
        return `<div class="ne-asig"><div class="ne-asig-t"><h4>${resp ? 'RESPONSABILIDADES A CARGO' : 'RECORDS DEL EMPLEADO'}</h4><p>${resp ? 'Equipo, herramientas, vehículos, fondos o llaves a cargo del empleado. Al darle de baja revisa que todo esté devuelto.' : 'Reconocimientos, llamadas de atención, amonestaciones, capacitaciones y evaluaciones.'}</p></div>
          ${tablaHtml(cab, rows, resp ? 'Sin responsabilidades registradas.' : 'Sin records registrados.')}
          <div class="ne-asig-acc">${ctx.admin ? `<button type="button" class="boton secundario-sm" data-accion="nuevo-registro" data-tipo="${tipo}"><i class="ti ti-plus" aria-hidden="true"></i> Agregar</button>` : ''}${resp ? `<small>${pend.length} pendiente(s) de devolver · Q ${fmt.monto(sum(pend.map((x) => x.valor)))}</small>` : ''}</div></div>`;
      }
      const TABS = {
        descuentos: (e) => tabConceptos(e, 'DESCUENTO'),
        bonificaciones: (e) => tabConceptos(e, 'INGRESO'),
        responsabilidades: (e) => tabRegistros(e, 'RESPONSABILIDAD'),
        records: (e) => tabRegistros(e, 'RECORD'),
        async suspensiones(e) {
          const r = await sb.from('nom_suspensiones').select('*').eq('empleado_id', e.id).order('desde', { ascending: false });
          if (r.error) return `<p class="ne-nota">${/nom_suspensiones/.test(r.error.message || '') ? 'Falta instalar el script 400 (Nóminas · ampliación) en Supabase.' : esc(err(r.error))}</p>`;
          return `${tablaHtml([['No.', 'num'], ['Tipo'], ['Desde'], ['Hasta'], ['Días', 'num'], ['Paga empresa', 'num'], ['Certificado'], ['Documento'], ['Estado'], ['']], (st.susp = r.data || []).map((x) => `<tr data-susp="${x.id}">${td(x.numero, 'num')}${td(x.tipo)}${td(fmt.fechaDia(x.desde))}${td(fmt.fechaDia(x.hasta))}${td(x.dias, 'num')}${td(x.dias_empresa, 'num')}${td(x.certificado)}<td>${N.respaldo.celda(x, ctx.admin)}</td><td>${marca(x.estado)}</td><td>${ctx.admin && x.estado === 'VIGENTE' ? '<button type="button" class="icono-boton rp-peligro" data-accion="anular-susp" title="Anular"><i class="ti ti-ban" aria-hidden="true"></i></button>' : ''}</td></tr>`), 'Sin suspensiones.')}
            ${ctx.admin ? `<div class="ne-add"><b><i class="ti ti-plus" aria-hidden="true"></i> Nueva suspensión o licencia</b>
              <label><span>Tipo</span><select name="su_tipo">${['ENFERMEDAD', 'MATERNIDAD', 'ACCIDENTE', 'LICENCIA CON GOCE', 'LICENCIA SIN GOCE'].map((t) => `<option>${t}</option>`).join('')}</select></label>
              <label><span>Desde</span><input type="date" name="su_desde" value="${fmt.hoy()}"></label><label><span>Hasta</span><input type="date" name="su_hasta" value="${fmt.hoy()}"></label>
              <label><span>Días que paga la empresa</span><input type="number" name="su_emp" min="0" value="0" class="num"></label><label><span>Certificado IGSS</span><input name="su_cert" maxlength="40"></label>
              <div class="rd-fila">${N.respaldo.elegir('Adjuntar documento', 'data-doc-nuevo')}<button type="button" class="boton primario-sm" data-accion="agregar-susp">Agregar</button></div></div>` : ''}
            <p class="ne-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> También se ven en Nóminas, Planillas y RRHH › Registros › Suspensiones IGSS y licencias. Los días que no paga la empresa se rebajan del salario en la planilla.</p>`;
        },
        async inasistencias(e) {
          const r = await sb.from('nom_novedades').select('*').eq('empleado_id', e.id).eq('clase', 'AUSENCIA').order('anio', { ascending: false }).order('mes', { ascending: false }); if (r.error) throw r.error;
          const ls = r.data || [];
          const h = new Date();
          return `${tablaHtml([['Año', 'num'], ['Mes'], ['Quincena'], ['Días', 'num'], ['Descripción'], ['Planilla'], ['']], ls.map((x) => `<tr data-nov="${x.id}">${td(x.anio, 'num')}${td(MES[x.mes - 1])}${td(x.quincena ? `${x.quincena}.ª` : 'Mes')}${td(num(x.cantidad), 'num')}${td(x.descripcion)}${td(x.planilla_id ? 'Aplicada' : 'Pendiente')}<td>${ctx.admin && !x.planilla_id ? '<button type="button" class="icono-boton rp-peligro" data-accion="quitar-nov" title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td></tr>`), 'Sin inasistencias.')}
            ${ctx.admin ? `<div class="ne-add"><b><i class="ti ti-plus" aria-hidden="true"></i> Nueva inasistencia</b>
              <label><span>Año</span><input type="number" name="in_anio" value="${h.getFullYear()}" min="2000" max="2100" class="num"></label>
              <label><span>Mes</span><select name="in_mes">${MES.map((m, i) => `<option value="${i + 1}" ${i === h.getMonth() ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
              <label><span>Quincena</span><select name="in_q"><option value="0">Mes</option><option value="1">1.ª</option><option value="2">2.ª</option></select></label>
              <label><span>Días</span><input type="number" name="in_dias" step="0.5" min="0.5" value="1" class="num"></label>
              <label class="ne-add-ancho"><span>Descripción</span><input name="in_desc" maxlength="200" placeholder="MOTIVO DE LA INASISTENCIA"></label>
              <button type="button" class="boton primario-sm" data-accion="agregar-inas">Agregar</button></div>` : ''}
            <p class="ne-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> ${ls.length ? `${sum(ls.map((x) => x.cantidad))} día(s) en total. ` : ''}Se rebajan del salario en la planilla ordinaria del período (también se ven en Novedades del período, clase AUSENCIA).</p>`;
        },
        async vacaciones(e) {
          const r = await sb.from('nom_vacaciones').select('*').eq('empleado_id', e.id).order('desde', { ascending: false }); if (r.error) throw r.error;
          const ls = r.data || [], hasta = e.fecha_baja || fmt.hoy();
          const anios = Math.max(0, dias(e.fecha_ingreso, hasta) / 365), porAnio = num(e.dias_vacaciones) || 15;
          const ganadas = r2(anios * porAnio), gozadas = sum(ls.filter((x) => x.estado !== 'ANULADA').map((x) => x.dias));
          return `<div class="ec-kpis">${kpi('Años de servicio', anios.toFixed(2))}${kpi(`Ganadas (${porAnio} por año)`, ganadas.toFixed(2))}${kpi('Gozadas', gozadas)}${kpi('Pendientes', r2(ganadas - gozadas).toFixed(2), 'ec-fin')}</div>
            ${tablaHtml([['Desde'], ['Hasta'], ['Días', 'num'], ['Período'], ['Observaciones'], ['Estado'], ['']], ls.map((x) => `<tr data-vac="${x.id}">${td(fmt.fechaDia(x.desde))}${td(fmt.fechaDia(x.hasta))}${td(x.dias, 'num')}${td(x.periodo)}${td(x.observaciones)}${td(x.estado || 'REGISTRADA')}<td>${ctx.admin && (!x.estado || x.estado === 'REGISTRADA') ? '<button type="button" class="icono-boton rp-peligro" data-accion="quitar-vac" title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td></tr>`), 'Sin vacaciones gozadas.')}
            ${ctx.admin ? `<div class="ne-add"><b><i class="ti ti-plus" aria-hidden="true"></i> Nuevo goce de vacaciones</b>
              <label><span>Desde</span><input type="date" name="va_desde" value="${fmt.hoy()}"></label><label><span>Hasta</span><input type="date" name="va_hasta" value="${fmt.hoy()}"></label>
              <label><span>Días hábiles</span><input type="number" name="va_dias" step="0.5" min="0" placeholder="auto" class="num"></label>
              <label><span>Período</span><input name="va_periodo" maxlength="20" placeholder="2025-2026"></label>
              <label class="ne-add-ancho"><span>Observaciones</span><input name="va_obs" maxlength="200"></label>
              <button type="button" class="boton primario-sm" data-accion="agregar-vac">Agregar</button></div>` : ''}
            <p class="ne-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Si dejas los días en blanco se cuentan los días de lunes a viernes. El pago de las vacaciones se calcula en Procesos › Liquidación de vacaciones.</p>`;
        },
        async historia(e) {
          const [a, l] = await Promise.all([sb.from('nom_acciones').select('*').eq('empleado_id', e.id).order('fecha_vigencia', { ascending: false }), sb.from('nom_planilla_lineas').select('*').eq('empleado_id', e.id).order('id', { ascending: false }).limit(36)]);
          if (l.error) throw l.error;
          const ls = l.data || [], ids = [...new Set(ls.map((x) => x.planilla_id))];
          const pl = ids.length ? (await sb.from('nom_planillas').select('id, numero, tipo, anio, mes, quincena, estado').in('id', ids)).data || [] : [];
          const P = (id) => pl.find((x) => x.id === id) || {};
          // Dos paneles lado a lado (acciones de personal y planillas), cada uno con su resumen y su tabla
          // con desplazamiento propio: todo cabe en una pantalla.
          const as = a.error ? [] : a.data || [];
          const cab = (icono, titulo, n, extra = '') => `<header class="ne-hist-cab"><h4><i class="ti ${icono}" aria-hidden="true"></i> ${titulo} <small>${n}</small></h4>${extra}</header>`;
          const chip = (t, v) => `<span><small>${t}</small><b>${v}</b></span>`;
          const acc = a.error ? '' : `<section class="ne-hist-p">${cab('ti-user-edit', 'Acciones de personal', as.length, as.length ? `<div class="ne-hist-res">${chip('Última', esc(fmt.fechaDia(as[0].fecha_vigencia) || '—'))}</div>` : '')}
            ${tablaHtml([['No.', 'num'], ['Tipo'], ['Vigencia'], ['Motivo'], ['Autorizó'], ['Estado']], as.map((x) => `<tr>${td(x.numero, 'num')}${td(x.tipo)}${td(fmt.fechaDia(x.fecha_vigencia))}${td(x.motivo, 'ne-corta')}${td(x.autorizo, 'ne-corta')}<td>${marca(x.estado)}</td></tr>`), 'Sin acciones de personal.')}</section>`;
          const tot = (k) => fmt.monto(sum(ls.map((x) => num(x[k]))));
          const pla = `<section class="ne-hist-p">${cab('ti-file-dollar', 'Planillas', ls.length ? `últimas ${ls.length}` : '0', ls.length ? `<div class="ne-hist-res">${chip('Ingresos', tot('total_ingresos'))}${chip('Descuentos', tot('total_descuentos'))}${chip('Líquido', tot('liquido'))}</div>` : '')}
            ${tablaHtml([['Planilla', 'num'], ['Tipo'], ['Período'], ['Días', 'num'], ['Ingresos', 'num'], ['Descuentos', 'num'], ['Líquido', 'num'], ['Estado']],
            ls.map((x) => { const p = P(x.planilla_id); return `<tr>${td(p.numero, 'num')}${td(p.tipo)}${td(p.mes ? `${MES[p.mes - 1]} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª q.` : ''}` : '')}${td(num(x.dias), 'num')}${td(fmt.monto(x.total_ingresos), 'num')}${td(fmt.monto(x.total_descuentos), 'num')}<td class="num fuerte">${esc(fmt.monto(x.liquido))}</td><td>${p.estado ? marca(p.estado) : ''}</td></tr>`; }), 'Sin planillas.')}</section>`;
          return `<div class="ne-hist${acc ? '' : ' uno'}">${acc}${pla}</div>`;
        }
      };

      // ---------- Fotografía (bucket privado «empleados», script 403) ----------
      const FOTOS = 'empleados', urls = new Map();
      async function cargarFoto(e) {
        const img = ctx.pDet.querySelector('[data-foto-img]'); if (!img) return;
        let src = null;
        if (!e && st.fotoNueva) src = URL.createObjectURL(st.fotoNueva);
        else if (e?.foto_ruta) {
          src = urls.get(e.foto_ruta);
          if (!src) { const r = await sb.storage.from(FOTOS).createSignedUrl(e.foto_ruta, 3600); src = r.data?.signedUrl || null; if (src) urls.set(e.foto_ruta, src); }
        }
        if (!src || !img.isConnected) return;
        img.src = src; img.hidden = false; img.closest('.ne-foto')?.classList.add('con');
      }
      // Reduce la imagen a 600 px como máximo (JPEG) para que la foto pese poco.
      function reducir(file) {
        return new Promise((ok, mal) => {
          const im = new Image(), u = URL.createObjectURL(file);
          im.onload = () => {
            const k = Math.min(1, 600 / Math.max(im.width, im.height)), c = document.createElement('canvas');
            c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
            c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
            c.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la imagen'))), 'image/jpeg', 0.85);
          };
          im.onerror = () => { URL.revokeObjectURL(u); mal(new Error('El archivo no es una imagen válida')); };
          im.src = u;
        });
      }
      const errFoto = (e) => (/bucket|not found|row-level|policy/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 403_nominas_empleado_foto.sql (fotografía del empleado).' : err(e));
      async function subirFoto(id, blob, anterior) {
        const ruta = `${ctx.sel.org}/${ctx.sel.loc}/${id}-${Date.now()}.jpg`;
        const up = await sb.storage.from(FOTOS).upload(ruta, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        const r = await sb.from('nom_empleados').update({ foto_ruta: ruta }).eq('id', id);
        if (r.error) { await sb.storage.from(FOTOS).remove([ruta]); throw r.error; }
        if (anterior) await sb.storage.from(FOTOS).remove([anterior]);
        const e = B.empleados.find((x) => x.id === id); if (e) e.foto_ruta = ruta;
      }
      async function elegirFoto(file) {
        if (!file) return;
        if (!/^image\//.test(file.type)) return window.FIN.aviso('Elige una imagen JPG, PNG o WebP.');
        if (file.size > 15 * 1024 * 1024) return window.FIN.aviso('La imagen pesa más de 15 MB.');
        let blob; try { blob = await reducir(file); } catch (x) { return window.FIN.aviso(x.message); }
        const e = st.nuevo ? null : actual();
        if (!e) { st.fotoNueva = blob; st.borrador = leerForm(); return pintar(); }
        try { await subirFoto(e.id, blob, e.foto_ruta); window.FIN.aviso('Fotografía guardada'); } catch (x) { return window.FIN.aviso(errFoto(x)); }
        st.borrador = leerForm(); pintar();
      }
      async function quitarFoto() {
        const e = st.nuevo ? null : actual();
        if (!e) { st.fotoNueva = null; st.borrador = leerForm(); return pintar(); }
        if (!e.foto_ruta || !confirm('¿Quitar la fotografía del empleado? Se borra del sistema y no se puede deshacer.')) return;
        const r = await sb.from('nom_empleados').update({ foto_ruta: null }).eq('id', e.id);
        if (r.error) return window.FIN.aviso(errFoto(r.error));
        await sb.storage.from(FOTOS).remove([e.foto_ruta]); e.foto_ruta = null;
        st.borrador = leerForm(); pintar();
      }

      // ---------- Lectura y guardado ----------
      function leerForm() {
        const f = ctx.pDet.querySelector('form.ne-form'); if (!f) return null;
        const o = { de: st.nuevo ? 'nuevo' : st.actualId };
        f.querySelectorAll('input[name], select[name]').forEach((el) => { if (el.name === 'persona') return; o[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
        o.persona_id = Number(o.persona_id) || null; ['departamento_id', 'puesto_id', 'tipo_empleado_id', 'turno_id', 'clasificacion_id'].forEach((k) => { o[k] = Number(o[k]) || null; });
        return o;
      }
      const conDestajo = () => !B.empleados.length || B.empleados.some((x) => 'modalidad_pago' in x);
      async function guardar(form) {
        const msg = (t) => { form.querySelector('.modal-error').textContent = t; };
        if (!X.ok402) return msg(AVISO402);
        const o = leerForm(), e = st.nuevo ? null : actual();
        const nul = (k) => String(o[k] ?? '').trim() || null, up = (k) => (nul(k) || '').toUpperCase() || null;
        if (!o.persona_id && !e) return msg('Elige la persona o créala con «Nueva Persona».');
        if (!o.fecha_ingreso) return msg('La fecha de ingreso es obligatoria.');
        if (o.persona_id && B.empleados.some((x) => x.persona_id === o.persona_id && x.id !== e?.id)) return msg('Esa persona ya es empleado de esta empresa.');
        const v = { codigo: Number(o.codigo) || sigCod(B.empleados), tipo_empleado_id: o.tipo_empleado_id, departamento_id: o.departamento_id, puesto_id: o.puesto_id, jornada: o.jornada, turno_id: o.turno_id,
          fecha_ingreso: o.fecha_ingreso, inicio_puesto: nul('inicio_puesto'), fin_puesto: nul('fin_puesto'), marca_reloj: !!o.marca_reloj, paga_extras: !!o.paga_extras, clave_reloj: nul('clave_reloj'), locker: up('locker'),
          empleado_anterior: up('empleado_anterior'), dias_vacaciones: Math.max(0, Math.round(num(o.dias_vacaciones))) || 15, forma_pago: o.forma_pago, banco: up('banco'), cuenta_bancaria: nul('cuenta_bancaria'),
          igss_afiliacion: nul('igss_afiliacion'), suspendido_igss: o.suspendido_igss === 'true', paga_irtra: !!o.paga_irtra, tipo_sangre: nul('tipo_sangre'),
          salario_base: num(o.salario_base), bonificacion: num(o.bonificacion), tipo_contrato: o.tipo_contrato || 'INDEFINIDO' };
        // Planilla electrónica del IGSS (script 416): solo si la base ya tiene las columnas.
        if (B.empleados.some((x) => 'igss_condicion' in x)) Object.assign(v, { igss_condicion: o.igss_condicion === 'T' ? 'T' : 'P', igss_tiempo_contrato: o.igss_tiempo_contrato === 'TP' ? 'TP' : 'TC' });
        // Fijo en planilla o a destajo (script 785).
        if (conDestajo()) { v.modalidad_pago = o.modalidad_pago === 'DESTAJO' ? 'DESTAJO' : 'FIJO'; v.destajo_desde = v.modalidad_pago === 'DESTAJO' ? nul('destajo_desde') || fmt.hoy() : null; }
        // Marcaje desde el celular (script 673): vacío, se copia el teléfono y el lugar sale del puesto.
        if (!B.empleados.length || B.empleados.some((x) => 'lugar_trabajo' in x)) Object.assign(v, { celular_marcaje: nul('celular_marcaje'), lugar_trabajo: nul('lugar_trabajo') });
        // Plan de tareas (script 771).
        if (conPlan()) Object.assign(v, { ejecuta_tareas: !!o.ejecuta_tareas, tareas_frecuencias: FREC.map(([k]) => k).filter((k) => o[`tf_${k}`]), sucursal_id: Number(o.sucursal_id) || null, perfil_id: nul('perfil_id') });
        if (v.ejecuta_tareas && !v.tareas_frecuencias.length) { st.tab = 'tareas'; return msg('Plan de tareas: marca al menos una frecuencia o quita la casilla.'); }
        // Área y frecuencia de pago (script 742).
        if (B.clases.length && o.clasificacion_id) v.clasificacion_id = o.clasificacion_id;
        if (!B.empleados.length || N.conArea(B)) Object.assign(v, { area: o.area || 'ADMINISTRATIVA', frecuencia_pago: nul('frecuencia_pago') });
        if (e) Object.assign(v, { estado: o.estado, fecha_baja: nul('fecha_baja'), motivo_baja: o.estado === 'BAJA' ? up('motivo_baja') : nul('motivo_baja') });
        else Object.assign(v, { estado: o.estado || 'ACTIVO', fecha_baja: nul('fecha_baja') });
        if (X.ok400) Object.assign(v, { tipo_cuenta: o.tipo_cuenta || 'MONETARIA', hijos: Math.max(0, Math.round(num(o.hijos))), pueblo: nul('pueblo'), idioma: up('idioma'), discapacidad: o.discapacidad === 'true', irtra_carne: nul('irtra_carne'), licencia: nul('licencia'), contacto_emergencia: up('contacto_emergencia'), telefono_emergencia: nul('telefono_emergencia') });
        if (o.persona_id) {
          const p = await sb.from('personas').select('*').eq('id', o.persona_id).maybeSingle();
          if (p.error || !p.data) return msg(p.error ? err(p.error) : 'No se encontró la persona.');
          if (p.data.organizacion_id !== ctx.sel.org) return msg('La persona es de otra organización: elige una de esta organización.');
          Object.assign(v, dePersona(p.data, X.cat, X.ok400));
          if (!v.nombres) return msg('La persona no tiene nombres: complétala en Datos Personas.');
        }
        if (v.estado === 'BAJA' && !v.fecha_baja) return msg('Escribe la fecha de liquidación (baja).');
        const btn = form.querySelector('[type=submit]'); if (btn) btn.disabled = true;
        const r = e ? await sb.from('nom_empleados').update(v).eq('id', e.id).select('id').single() : await sb.from('nom_empleados').insert({ ...v, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc }).select('id').single();
        if (btn) btn.disabled = false;
        if (r.error) return msg(/nom_empleados_persona_unica/.test(r.error.message) ? 'Esa persona ya es empleado de esta empresa.' : /unique|duplicate/i.test(r.error.message) ? 'Ese código de empleado ya existe.' : err(r.error));
        st.nuevo = false; st.borrador = null; st.actualId = r.data.id;
        if (!e && st.fotoNueva) { try { await subirFoto(r.data.id, st.fotoNueva, null); } catch (x) { window.FIN.aviso(`Empleado guardado, pero la fotografía no: ${errFoto(x)}`); st.fotoNueva = null; return cargar(); } }
        st.fotoNueva = null;
        window.FIN.aviso('Empleado guardado'); cargar();
      }

      // ---------- Eventos ----------
      // ---------- Persona: lista desplegable por tipo de persona (por omisión EMPLEADO) ----------
      const tiposPersona = () => X.cat.filter((c) => c.tipo === 'TIPO' && c.activo !== false);
      const perTipo = () => { if (st.perTipo === null) st.perTipo = String(tiposPersona().find((c) => /^EMPLEADO/i.test(c.nombre))?.id || ''); return st.perTipo; };
      const sinAcento = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      function elegirPersona(inp, p) {
        const form = inp.form;
        const ya = B.empleados.find((x) => x.persona_id === p.id && x.id !== (st.nuevo ? null : st.actualId));
        if (ya) { window.FIN.aviso(`${etqPersona(p)} ya es el empleado ${ya.codigo}.`); return false; }
        inp.value = etqPersona(p); form.elements.persona_id.value = p.id;
        const c = form.querySelector('[data-per-cod]'); if (c) { c.textContent = `Persona ${p.codigo}`; c.hidden = false; }
        const f = form.querySelector('.ne-ini'); if (f) f.textContent = iniciales(`${p.nombres} ${p.apellidos || ''}`);
        const vb = form.querySelector('[data-accion="ver-persona"]'); if (vb) vb.disabled = false;
        cerrarPer(form);
        return true;
      }
      function cerrarPer(form) { const l = form?.querySelector('.ne-per-lista'); if (l) l.hidden = true; form?.elements.persona?.setAttribute('aria-expanded', 'false'); }
      // todo = true muestra toda la lista del tipo (al abrir); si no, filtra por lo escrito.
      function listaPer(inp, todo = false) {
        const caja = inp.form.querySelector('.ne-per-lista'); if (!caja) return;
        const tipo = perTipo(), txt = todo ? '' : sinAcento(inp.value.trim());
        const elegido = inp.form.elements.persona_id.value;
        const ps = X.personas.filter((p) => p.activo !== false && (!tipo || String(p.tipo_id) === String(tipo))
          && (!txt || sinAcento(`${p.codigo} ${p.nombres} ${p.apellidos || ''} ${p.dpi || ''} ${p.nit || ''}`).includes(txt)));
        const nTipo = tiposPersona().find((c) => String(c.id) === String(tipo))?.nombre;
        const max = 200;
        caja.innerHTML = `<div class="ne-per-cab">${ps.length} persona(s)${nTipo ? ` de tipo <b>${esc(nTipo)}</b>` : ''}${txt ? ' con «' + esc(inp.value.trim()) + '»' : ''}</div>`
          + (ps.slice(0, max).map((p) => { const ya = B.empleados.find((x) => x.persona_id === p.id && x.id !== (st.nuevo ? null : st.actualId));
            return `<div class="ne-per-op${String(p.id) === String(elegido) ? ' sel' : ''}${ya ? ' ya' : ''}" role="option" data-per-id="${p.id}" aria-disabled="${ya ? 'true' : 'false'}"><b>${esc(String(p.codigo))}</b><span>${esc([p.nombres, p.apellidos].filter(Boolean).join(' '))}</span><small>${ya ? `Empleado ${esc(String(ya.codigo))}` : p.dpi ? `DPI ${esc(p.dpi)}` : p.nit ? `NIT ${esc(p.nit)}` : ''}</small></div>`; }).join('')
          || `<p class="ne-per-vacio">No hay personas${nTipo ? ` de tipo ${esc(nTipo)}` : ''}${txt ? ' con ese texto' : ''}. ${tipo ? 'Elige «Todos los tipos» o ' : ''}usa «Nueva Persona».</p>`)
          + (ps.length > max ? `<p class="ne-per-vacio">Se muestran ${max}; escribe para filtrar.</p>` : '');
        caja.hidden = false; inp.setAttribute('aria-expanded', 'true');
        caja.querySelector('.ne-per-op.sel')?.scrollIntoView({ block: 'nearest' });
      }
      cont.addEventListener('input', (ev) => { if (ev.target.name === 'persona' && ev.target.form) listaPer(ev.target); });
      cont.addEventListener('focusin', (ev) => { if (ev.target.name === 'persona' && ev.target.form && !ev.target.disabled) listaPer(ev.target, true); });
      cont.addEventListener('mousedown', (ev) => {
        const op = ev.target.closest('.ne-per-op');
        if (op) { ev.preventDefault(); if (op.classList.contains('ya')) return window.FIN.aviso('Esa persona ya es un empleado.'); const p = X.personas.find((x) => String(x.id) === op.dataset.perId); const i = op.closest('form').elements.persona; if (p) elegirPersona(i, p); return; }
        if (!ev.target.closest('.ne-combo')) cont.querySelectorAll('.ne-form').forEach(cerrarPer);
      });
      cont.addEventListener('keydown', (ev) => {
        if (ev.target.name !== 'persona' || !ev.target.form) return;
        const caja = ev.target.form.querySelector('.ne-per-lista'); if (!caja) return;
        const ops = [...caja.querySelectorAll('.ne-per-op:not(.ya)')], i = ops.findIndex((o) => o.classList.contains('foco'));
        if (ev.key === 'Escape') { cerrarPer(ev.target.form); return; }
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault(); if (caja.hidden) listaPer(ev.target, true);
          const ops2 = [...caja.querySelectorAll('.ne-per-op:not(.ya)')]; if (!ops2.length) return;
          const n = ev.key === 'ArrowDown' ? Math.min(ops2.length - 1, i + 1) : Math.max(0, i - 1);
          ops2.forEach((o) => o.classList.remove('foco')); ops2[n].classList.add('foco'); ops2[n].scrollIntoView({ block: 'nearest' }); return;
        }
        if (ev.key === 'Enter' && !caja.hidden) { const o = ops[i] || (ops.length === 1 ? ops[0] : null); if (o) { ev.preventDefault(); const p = X.personas.find((x) => String(x.id) === o.dataset.perId); if (p) elegirPersona(ev.target, p); } }
      });

      cont.addEventListener('change', async (ev) => {
        if (ev.target.name === 'modalidad_pago') ev.target.form.querySelectorAll('[data-destajo]').forEach((x) => { x.hidden = ev.target.value !== 'DESTAJO'; });
        const t = ev.target;
        if (t.matches('[data-rd]')) { await N.respaldo.atender(ev, () => st.susp || [], cargarTab); return; }
        const cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') { st.actualId = null; st.nuevo = false; st.borrador = null; return cargar(); }
        if (['ver', 'clase'].includes(t.name) && t.closest('.bk-filtros')) { st[t.name] = t.value; if (!st.nuevo && actual() && !lista0().some((x) => x.id === st.actualId)) st.actualId = null; if (!st.nuevo && !actual()) { st.borrador = null; elegirInicial(); return pintar(); } return selector(); }
        if (t.matches('[data-emp]')) { const x = t.value.trim(), l = lista0(); const e = l.find((y) => etqEmp(y) === x) || l.find((y) => String(y.codigo) === x || (y.dpi && y.dpi.replace(/\D/g, '') === x.replace(/\D/g, '')) || nombre(y).toLowerCase() === x.toLowerCase()); if (e) return abrirEmp(e.id); return selector(); }
        if (t.matches('[data-foto]')) { const fl = t.files?.[0]; t.value = ''; return elegirFoto(fl); }
        if (t.matches('select[data-mini]')) { const m = t.previousElementSibling; if (m) m.value = t.selectedOptions[0]?.dataset.cod || ''; }
        if (t.name === 'puesto_id') { const p = B.puestos.find((x) => x.id === Number(t.value)), d = t.form?.elements.departamento_id; if (p?.departamento_id && d && (!d.value || String(d.value) === String(unidadAdmin()))) { d.value = p.departamento_id; d.dispatchEvent(new Event('change', { bubbles: true })); } }
        if (t.name === 'ejecuta_tareas' && t.form) t.form.querySelector('.ne-plan-f').disabled = !t.checked;
        if (t.name === 'estado' && t.form) { const m = t.form.querySelector('.ne-motivo'); if (m) m.hidden = t.value !== 'BAJA'; }
        if (t.name === 'per_tipo' && t.form) { st.perTipo = t.value || ''; const i = t.form.elements.persona; listaPer(i, true); i.focus(); return; }
        if (t.name === 'persona' && t.form) {
          const p = X.personas.find((x) => etqPersona(x) === t.value.trim()) || X.personas.find((x) => String(x.codigo) === t.value.trim() || (x.dpi && x.dpi === t.value.replace(/\D/g, '')));
          if (p) elegirPersona(t, p);
          return;
        }
        // Pestañas con guardado inmediato.
        const ec = t.closest('tr[data-ec-id]');
        if (ec && t.dataset.ec) {
          const k = t.dataset.ec, v = t.type === 'checkbox' ? t.checked : num(t.value);
          const cambio = { [k]: v }; if (k === 'porcentaje' && v) cambio.valor = 0; if (k === 'valor' && v) cambio.porcentaje = 0;
          const { error } = await sb.from('nom_empleado_conceptos').update(cambio).eq('id', Number(ec.dataset.ecId));
          if (error) window.FIN.aviso(err(error)); return cargarTab();
        }
        const er = t.closest('tr[data-er-id]');
        if (er && t.dataset.er) {
          const k = t.dataset.er, v = t.type === 'checkbox' ? t.checked : k === 'valor' ? num(t.value) : k === 'fecha' ? (t.value || null) : (t.value.trim().toUpperCase() || null);
          if (k === 'descripcion' && !v) { window.FIN.aviso('La descripción es obligatoria'); return cargarTab(); }
          const { error } = await sb.from('nom_empleado_registros').update({ [k]: v }).eq('id', Number(er.dataset.erId));
          if (error) { window.FIN.aviso(err(error)); cargarTab(); } else if (k === 'devuelto' || k === 'valor') cargarTab();
          return;
        }
        if (t.matches('[data-agregar-concepto]') && t.value) {
          const { error } = await sb.from('nom_empleado_conceptos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: st.actualId, concepto_id: Number(t.value), ...sugerido(B.conceptos.find((c) => c.id === Number(t.value))) });
          if (error) window.FIN.aviso(/unique|duplicate/i.test(error.message) ? 'Ya está asignado' : err(error)); return cargarTab();
        }
      });
      cont.addEventListener('submit', (ev) => { if (!ev.target.matches('.ne-form')) return; ev.preventDefault(); guardar(ev.target); });
      cont.addEventListener('click', async (ev) => {
        if (ev.target.closest('[data-accion="per-lista"]')) { const i = ev.target.closest('form').elements.persona; const l = i.form.querySelector('.ne-per-lista'); if (l && !l.hidden) return cerrarPer(i.form); listaPer(i, true); i.focus(); return; }
        const ex = ev.target.closest('[data-exp]');
        if (ex) return exportar({ titulo: 'Empleados', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Empleados', archivo: 'empleados', parametros: [`Empresa: ${empresaDe(ctx)}`, `Mostrar: ${st.ver}`, ...(st.clase ? [`Clasificación: ${N.claseTxt(B, st.clase)}`] : [])],
          columnas: [col('Emp.', 'texto', 7), col('Nombre', 'texto', 32), col('Tipo de empleado', 'texto', 18), col('Clasificación', 'texto', 18), col('Área', 'texto', 18), col('DPI', 'texto', 16), col('Afiliación IGSS', 'texto', 14), col('Unidad organizacional', 'texto', 22), col('Cargo', 'texto', 22), col('Ingreso', 'texto', 11), col('Salario Q', 'monto', 13), col('Bonificación Q', 'monto', 12), col('Estado', 'texto', 10)],
          filas: lista0().map((x) => ({ valores: [String(x.codigo), nombre(x), X.tipos.find((t) => t.id === x.tipo_empleado_id)?.nombre || '', N.claseTxt(B, x.clasificacion_id, ''), N.areaTxt(x.area || 'ADMINISTRATIVA'), x.dpi || '', x.igss_afiliacion || '', deptoTxt(B, x.departamento_id), B.puestos.find((p) => p.id === x.puesto_id)?.nombre || '', fmt.fechaDia(x.fecha_ingreso), r2(x.salario_base), r2(x.bonificacion), x.estado] })) }, ex.dataset.exp, false);
        if (ev.target.closest('.rd-doc')) { await N.respaldo.atender(ev, () => st.susp || [], cargarTab); return; }
        const tab = ev.target.closest('[data-tab]');
        if (tab) {
          st.tab = tab.dataset.tab; const f = tab.closest('form');
          f.querySelectorAll('[data-tab]').forEach((b) => { b.classList.toggle('activa', b === tab); b.setAttribute('aria-selected', b === tab); });
          f.querySelector('.ne-conf').hidden = st.tab !== 'confidencial'; f.querySelector('.ne-tabcont').hidden = EN_FORM.includes(st.tab); f.querySelector('.ne-plan').hidden = st.tab !== 'tareas';
          return cargarTab();
        }
        const nv = ev.target.closest('[data-nav]');
        if (nv) { const l = lista0(); if (!l.length) return; const i = l.findIndex((x) => x.id === st.actualId); const j = i < 0 ? 0 : (i + Number(nv.dataset.nav) + l.length) % l.length; return abrirEmp(l[j].id); }
        const b = ev.target.closest('[data-accion]'), a = b?.dataset.accion;
        if (a === 'quitar-foto') return quitarFoto();
        if (a === 'nuevo') { st.nuevo = true; st.actualId = null; st.borrador = null; st.fotoNueva = null; if (!EN_FORM.includes(st.tab)) st.tab = 'confidencial'; return pintar(); }
        if (a === 'cancelar') { st.nuevo = false; st.borrador = null; st.fotoNueva = null; elegirInicial(); return pintar(); }
        if (a === 'nueva-persona') { st.borrador = leerForm(); return verPersona(null); }
        if (a === 'ver-persona') { const o = leerForm(); if (!o?.persona_id) return; st.borrador = o; return verPersona(o.persona_id); }
        if (a === 'todos-conceptos') {
          const tipo = b.dataset.tipo, r = await sb.from('nom_empleado_conceptos').select('concepto_id').eq('empleado_id', st.actualId);
          const usados = new Set((r.data || []).map((x) => x.concepto_id));
          const nuevos = B.conceptos.filter((c) => c.tipo === tipo && c.activo !== false && !usados.has(c.id)).map((c) => ({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: st.actualId, concepto_id: c.id, ...sugerido(c) }));
          if (nuevos.length) { const { error } = await sb.from('nom_empleado_conceptos').insert(nuevos); if (error) window.FIN.aviso(err(error)); }
          return cargarTab();
        }
        const caja = b?.closest('.ne-add'), val = (n) => caja?.querySelector(`[name=${n}]`)?.value ?? '';
        const base = { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: st.actualId };
        if (a === 'crear-concepto') {
          const tipo = b.dataset.tipo, nom = val('nc_nombre').trim().toUpperCase(), calc = val('nc_calculo'), v = Math.max(0, num(val('nc_valor')));
          if (!nom) return window.FIN.aviso('Escribe la descripción');
          if (calc === 'PORCENTAJE' && v > 100) return window.FIN.aviso('El porcentaje no puede ser mayor que 100');
          const sinTilde = (x) => String(x || '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().trim();
          if (B.conceptos.some((c) => c.tipo === tipo && sinTilde(c.nombre) === sinTilde(nom))) return window.FIN.aviso('Ese concepto ya existe en el catálogo: elígelo en «Selectivos…»');
          const usados = new Set(B.conceptos.map((c) => String(c.codigo).toUpperCase())); const p = tipo === 'DESCUENTO' ? 'D' : 'B'; let n = 1; while (usados.has(`${p}${n}`)) n++;
          const ing = tipo === 'INGRESO';
          const r = await sb.from('nom_conceptos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: `${p}${n}`, nombre: nom, tipo, calculo: calc, valor: v, afecto_igss: ing, afecto_isr: ing, afecto_prestaciones: ing }).select('*').single();
          if (r.error) return window.FIN.aviso(err(r.error));
          B.conceptos.push(r.data);
          const { error } = await sb.from('nom_empleado_conceptos').insert({ ...base, concepto_id: r.data.id, ...(calc === 'PORCENTAJE' ? { porcentaje: v } : { valor: v }) });
          if (error) window.FIN.aviso(err(error)); else window.FIN.aviso(`${r.data.codigo} · ${nom} creado y asignado`);
          return cargarTab();
        }
        if (a === 'agregar-susp') {
          const t = val('su_tipo'), de = val('su_desde'), ha = val('su_hasta');
          if (!de || !ha || ha < de) return window.FIN.aviso('Revisa las fechas: «hasta» no puede ser antes de «desde»');
          const d = dias(de, ha), emp = t === 'LICENCIA CON GOCE' ? d : Math.min(d, Math.max(0, num(val('su_emp'))));
          const doc = caja.querySelector('[data-doc-nuevo]')?.files?.[0]; b.disabled = true;
          const m = await sb.from('nom_suspensiones').select('numero').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }).limit(1);
          const { data: nueva, error } = await sb.from('nom_suspensiones').insert({ ...base, numero: num(m.data?.[0]?.numero) + 1, tipo: t, desde: de, hasta: ha, dias: d, dias_empresa: emp, certificado: val('su_cert').trim().toUpperCase() || null, estado: 'VIGENTE' }).select('id').single();
          if (error) { b.disabled = false; return window.FIN.aviso(err(error)); }
          let aviso = 'Suspensión registrada';
          if (doc) { try { await N.respaldo.suspension({ ...base, id: nueva.id }, doc); aviso = 'Suspensión registrada con su documento'; } catch (x) { aviso = `Suspensión registrada, pero el documento no se guardó: ${N.respaldo.err(x)}`; } }
          window.FIN.aviso(aviso);
          return cargarTab();
        }
        if (a === 'anular-susp') {
          const m = prompt('Motivo de la anulación:'); if (!m) return;
          const { error } = await sb.from('nom_suspensiones').update({ estado: 'ANULADA', motivo_anulacion: m.trim().toUpperCase() }).eq('id', Number(b.closest('tr').dataset.susp));
          if (error) window.FIN.aviso(err(error)); return cargarTab();
        }
        if (a === 'agregar-inas') {
          const d = num(val('in_dias')); if (d <= 0) return window.FIN.aviso('Escribe los días de inasistencia');
          const { error } = await sb.from('nom_novedades').insert({ ...base, anio: Number(val('in_anio')), mes: Number(val('in_mes')), quincena: Number(val('in_q')), clase: 'AUSENCIA', cantidad: d, monto: 0, descripcion: val('in_desc').trim().toUpperCase() || null });
          if (error) window.FIN.aviso(err(error)); else window.FIN.aviso('Inasistencia registrada');
          return cargarTab();
        }
        if (a === 'quitar-nov') { if (!confirm('¿Quitar la inasistencia? No se puede deshacer.')) return; const { error } = await sb.from('nom_novedades').delete().eq('id', Number(b.closest('tr').dataset.nov)); if (error) window.FIN.aviso(err(error)); return cargarTab(); }
        if (a === 'agregar-vac') {
          const de = val('va_desde'), ha = val('va_hasta');
          if (!de || !ha || ha < de) return window.FIN.aviso('Revisa las fechas: «hasta» no puede ser antes de «desde»');
          let d = num(val('va_dias'));
          if (!val('va_dias')) { for (let x = new Date(`${de}T12:00:00`), f = new Date(`${ha}T12:00:00`); x <= f; x.setDate(x.getDate() + 1)) if (x.getDay() && x.getDay() !== 6) d++; }
          if (d <= 0) return window.FIN.aviso('El rango no tiene días hábiles: escribe los días');
          const { error } = await sb.from('nom_vacaciones').insert({ ...base, desde: de, hasta: ha, dias: d, periodo: val('va_periodo').trim().toUpperCase() || null, observaciones: val('va_obs').trim().toUpperCase() || null });
          if (error) window.FIN.aviso(err(error)); else window.FIN.aviso(`Vacaciones registradas: ${d} día(s)`);
          return cargarTab();
        }
        if (a === 'quitar-vac') { if (!confirm('¿Quitar el goce de vacaciones? No se puede deshacer.')) return; const { error } = await sb.from('nom_vacaciones').delete().eq('id', Number(b.closest('tr').dataset.vac)); if (error) window.FIN.aviso(err(error)); return cargarTab(); }
        if (a === 'nuevo-registro') {
          const { error } = await sb.from('nom_empleado_registros').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: st.actualId, tipo: b.dataset.tipo, fecha: fmt.hoy(), descripcion: b.dataset.tipo === 'RECORD' ? 'NUEVO RECORD' : 'NUEVA RESPONSABILIDAD' });
          if (error) window.FIN.aviso(err(error)); return cargarTab();
        }
        const qe = ev.target.closest('[data-quitar-ec]');
        if (qe) { if (!confirm('¿Quitar el concepto del empleado? No se puede deshacer.')) return; const { error } = await sb.from('nom_empleado_conceptos').delete().eq('id', Number(qe.closest('tr').dataset.ecId)); if (error) window.FIN.aviso(err(error)); return cargarTab(); }
        const qr = ev.target.closest('[data-quitar-er]');
        if (qr) { if (!confirm('¿Quitar el registro? No se puede deshacer.')) return; const { error } = await sb.from('nom_empleado_registros').delete().eq('id', Number(qr.closest('tr').dataset.erId)); if (error) window.FIN.aviso(err(error)); return cargarTab(); }
      });
      iniciar();
    }
  };
})();
