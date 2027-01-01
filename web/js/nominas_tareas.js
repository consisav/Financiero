// Nóminas, Planillas y RRHH › Tareas y Actividades (script 771).
//   Catálogos: definición de cada actividad (sistema, frecuencia, a quién le toca), planificación del mes y justificaciones.
//   Registros: las actividades de cada empleado, todas pendientes hasta que se marcan realizadas o no realizadas con su justificación.
//   Reportes: nominas_tareas_reporte.js.
// El empleado las marca también desde su celular, debajo de sus entradas y salidas (marcaje_empleado.js).
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM;
  const { num, sum, col, kpi, botonesExp, exportar, empresaDe, nombre, baseNomina, deptoTxt, leerTodo } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const TIPOS = [['POR HORAS', 'Por horas'], ['DIARIA', 'Diaria'], ['SEMANAL', 'Semanal'], ['MENSUAL', 'Mensual'], ['POR RANGO', 'Por rango de fechas'], ['UNA VEZ', 'Una sola vez']];
  const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'], PRIO = [['ALTA', 'Alta'], ['NORMAL', 'Normal'], ['BAJA', 'Baja']];
  const HABIL = [['OMITIR', 'No se realiza'], ['SIGUIENTE', 'Pasa al siguiente día hábil'], ['MISMO DÍA', 'Se realiza igual']];
  const de = (xs, k) => xs.find(([x]) => x === k)?.[1] || '', ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const op = (xs, v) => xs.map(([k, t]) => `<option value="${esc(String(k))}" ${String(v) === String(k) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const campo = (t, h) => `<label class="campo"><span>${t}</span>${h}</label>`, lista = (t, n, xs, v, todos = 'Todos') => campo(t, `<select name="${n}"><option value="">${todos}</option>${op(xs, v)}</select>`);
  const boton = (a, t, i, cls = 'secundario-sm', mas = '') => `<button type="button" class="boton ${cls}" data-accion="${a}" ${mas}>${ico(i)} ${t}</button>`;
  const falta = (e) => (/nom_tarea/.test(e?.message || '') && /find|exist|schema/.test(e?.message || '') ? 'Falta instalar el script 771 (Tareas y Actividades) en Supabase.' : window.UI.traducirError(e));
  const aviso = (t) => window.FIN.aviso(t), hm = (h) => (h ? String(h).slice(0, 5) : '');
  const cuando = (v) => (v ? new Date(v).toLocaleString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : '');
  const sumar = (f, n) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dia1 = (f) => (new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7;
  const dato = async (q) => { const { data, error } = await q; if (error) throw error; return data || []; };
  // Pendiente cuyo plazo para registrarla ya pasó.
  const estadoDe = (r) => (r.estado === 'PENDIENTE' && r.limite < fmt.hoy() ? 'VENCIDA' : r.estado);
  const CLS = { REALIZADA: 'aprobada', 'NO REALIZADA': 'anulada', PENDIENTE: 'pendiente', VENCIDA: 'anulada' }, marca = (s) => `<span class="pc-marca ${CLS[s] || 'consulta'}">${esc(s)}</span>`;

  // Lo que usan las tres pantallas: pendientes al día, empleados, actividades, a quién le tocan, justificaciones y sistemas.
  async function base(ctx) {
    const { sb } = ctx, loc = ctx.sel.loc; await dato(sb.rpc('nom_tareas_preparar', { p_localidad: loc }));
    const [B, tareas, alcances, motivos, clases, tipos, mods, sucursales, lugares] = await Promise.all([baseNomina(ctx), dato(sb.from('nom_tareas_vista').select('*').eq('localidad_id', loc).order('codigo')), leerTodo(() => sb.from('nom_tarea_alcances').select('*').eq('localidad_id', loc).order('id')),
      dato(sb.from('nom_tarea_motivos').select('*').eq('localidad_id', loc).order('codigo')), sb.from('nom_tarea_tipos').select('*').eq('localidad_id', loc).order('codigo'), dato(sb.from('nom_tipos_empleado').select('id, codigo, nombre, activo').eq('localidad_id', loc).order('codigo')), dato(sb.from('modulos_sistema').select('id, descripcion').is('modulo_mayor_id', null).eq('activo', true).order('descripcion')), dato(sb.from('sucursales').select('id, codigo, nombre, activo').eq('localidad_id', loc).order('codigo')), dato(sb.rpc('nom_tareas_lugares', { p_localidad: loc }))]);
    const emp = new Map(B.empleados.map((e) => [e.id, e])), tar = new Map(tareas.map((t) => [t.id, t])), mot = new Map(motivos.map((m) => [m.id, m]));
    return { ...B, tareas, alcances, motivos, tiposAct: clases.data || [], tipos, mods, sucursales, lugares, emp: (id) => emp.get(id), tar: (id) => tar.get(id), mot: (id) => mot.get(id) };
  }
  const nom = (xs, id) => xs.find((x) => x.id === id)?.nombre || '';
  function alcanceTxt(B, t) {
    const xs = B.alcances.filter((a) => a.tarea_id === t.id).map((a) => [a.empleado_id && nombre(B.emp(a.empleado_id)), a.tipo_empleado_id && nom(B.tipos, a.tipo_empleado_id), a.sucursal_id && nom(B.sucursales, a.sucursal_id), a.departamento_id && deptoTxt(B, a.departamento_id), a.puesto_id && nom(B.puestos, a.puesto_id)].filter(Boolean).join(' · ') || 'Todos los empleados');
    return xs.join('; ');
  }
  const sistemas = (B) => [...new Set(B.tareas.map((t) => t.sistema))].sort().map((s) => [s, s]);
  const opTipos = (B, v, todos) => [...new Set(B.tiposAct.map((x) => x.negocio))].map((g) => `<optgroup label="${esc(g)}">${todos ? op([[`N:${g}`, `Todo ${g}`]], v) : ''}${op(B.tiposAct.filter((x) => x.negocio === g && (x.activo || String(x.id) === String(v))).map((x) => [x.id, x.nombre]), v)}</optgroup>`).join('');
  const esTipo = (t, v) => !v || (v.startsWith('N:') ? t.negocio === v.slice(2) : String(t.tipo_actividad_id) === v);
  const vigencia = (t) => (t.frecuencia === 'UNA VEZ' ? fmt.fechaDia(t.desde) : `Desde ${fmt.fechaDia(t.desde)}${t.hasta ? ` hasta ${fmt.fechaDia(t.hasta)}` : ''}`);

  const LUG = [['invernadero_id', 'Invernadero'], ['cul_lote_id', 'Lote del cultivo'], ['galpon_id', 'Galpón avícola'], ['avi_lote_id', 'Lote de aves']];

  // ===================== Catálogo: Tareas y Actividades =====================
  window.PANTALLAS['nom-tareas'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Tareas y Actividades', icono: 'ti-checklist', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant', grupo: 'Nóminas, Planillas y RRHH · Catálogos' }), { sb } = ctx;
    const f = { q: '', sistema: '', tipo: '', estado: 'ACTIVAS', empleado: '', area: '', tact: '', mes: fmt.hoy().slice(0, 7), dia: fmt.hoy() }; if (N.abrirTipo) { f.tact = String(N.abrirTipo); f.estado = ''; N.abrirTipo = null; } let tab = 'lista', B = null, plan = null, turno = 0;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      plan = null; usuarios = null; if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-checklist'); return; }
      const mio = ++turno; ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { const b = await base(ctx); if (mio !== turno) return; B = b; } catch (e) { if (mio === turno) ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; return; }
      filtros(); pintar();
    }
    function filtros() {
      // «N:» elige todo un negocio; un número, un solo tipo.
      const Y = B.tiposAct.length ? campo('Tipo de actividad', `<select name="tact"><option value="">Todos</option>${opTipos(B, f.tact, true)}</select>`) : '';
      const S = Y + lista('Sistema', 'sistema', sistemas(B), f.sistema), T = lista('Periodicidad', 'tipo', TIPOS, f.tipo, 'Todas');
      ctx.filtros(tab === 'lista' ? `${campo('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="Código o actividad">`)}${S}${T}${campo('Estado', `<select name="estado">${op([['ACTIVAS', 'Activas'], ['INACTIVAS', 'Inactivas'], ['', 'Todas']], f.estado)}</select>`)}`
        : tab === 'plan' ? `${campo('Mes', `<input type="month" name="mes" value="${f.mes}" required>`)}${lista('Área de trabajo', 'area', B.deptos.map((d) => [d.id, d.nombre]), f.area, 'Todas')}${lista('Empleado', 'empleado', B.empleados.filter((e) => e.estado !== 'BAJA').map((e) => [e.id, `${e.codigo} · ${nombre(e)}`]), f.empleado)}${S}${T}` : tab === 'equipo' ? `${campo('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="Código o empleado">`)}${lista('Área de trabajo', 'area', B.deptos.map((d) => [d.id, d.nombre]), f.area, 'Todas')}` : '',
      `${ctx.admin && ['lista', 'plan'].includes(tab) ? boton('nueva', 'Nueva actividad', 'ti-plus', 'primario-sm') : ''}${ctx.admin && tab === 'motivos' ? boton('motivo', 'Nueva justificación', 'ti-plus', 'primario-sm') : ''}<a class="boton secundario-sm" href="#/nominas/nom-tareas-tipos">${ico('ti-category')} Tipos de actividades</a><a class="boton secundario-sm" href="#/nominas/nom-tareas-registro">${ico('ti-list-check')} Registro</a>${['lista', 'plan'].includes(tab) ? botonesExp : ''}`);
    }
    function pintar() {
      const TABS = [['lista', `Actividades (${B.tareas.filter((t) => t.activo).length})`], ['plan', 'Planificación'], ['equipo', 'Empleados y usuarios'], ['motivos', `Justificaciones (${B.motivos.filter((m) => m.activo).length})`]];
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><nav class="cre-tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? 'activa' : ''}" aria-selected="${k === tab}">${t}</button>`).join('')}</nav><div class="nm-tab"></div></div>`;
      ({ lista: pintarLista, plan: pintarPlan, equipo: pintarEquipo, motivos: pintarMotivos })[tab](ctx.pDet.querySelector('.nm-tab')); window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const tabla = (cab, cuerpo, vacio) => `<div class="pc-lineas cx-tabla iv-tabla pr-tabla nm-tabla nt-tabla"><table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${cuerpo || `<tr><td colspan="${cab.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;
    const visibles = () => { const q = f.q.trim().toUpperCase(); return B.tareas.filter((t) => (!q || `${t.codigo} ${t.nombre} ${t.descripcion || ''}`.toUpperCase().includes(q)) && (!f.sistema || t.sistema === f.sistema) && esTipo(t, f.tact) && (!f.tipo || t.frecuencia === f.tipo) && (!f.estado || t.activo === (f.estado === 'ACTIVAS'))); };
    function pintarLista(el) {
      const xs = visibles(), n = (k) => xs.filter((t) => t.frecuencia === k).length;
      el.innerHTML = `<div class="ec-kpis">${kpi('Actividades', xs.length, 'ec-fin')}${TIPOS.map(([k, t]) => kpi(t, n(k))).join('')}</div>
        ${tabla(['Código', 'Actividad', 'Sistema', 'Tipo de actividad', 'Periodicidad', 'Frecuencia', 'A quién le toca', 'Prioridad', 'Plazo para registrar', 'Vigencia', 'Estado', ''], xs.map((t) => `<tr data-id="${t.id}"><td class="num">${t.codigo}</td><td class="nt-largo"><b class="notranslate">${esc(t.nombre)}</b>${t.lugar ? `<small>${ico('ti-map-pin')} ${esc(t.lugar)}</small>` : ''}${t.descripcion ? `<small>${esc(t.descripcion)}</small>` : ''}</td><td>${esc(t.sistema)}</td><td class="nt-tipo">${t.tipo_actividad ? `${esc(t.tipo_actividad)}<small>${esc(t.negocio)}</small>` : '—'}</td><td>${de(TIPOS, t.frecuencia)}</td><td class="nt-largo">${esc(t.frecuencia_txt)}</td><td class="nt-largo">${esc(alcanceTxt(B, t))}</td><td>${de(PRIO, t.prioridad)}</td><td>${t.dias_registro ? `${t.dias_registro} día(s) después` : 'El mismo día'}</td><td>${vigencia(t)}</td><td><span class="pc-marca ${t.activo ? 'aprobada' : 'consulta'}">${t.activo ? 'ACTIVA' : 'INACTIVA'}</span></td>
          <td class="nm-acc">${ctx.admin ? `<button type="button" class="icono-boton" data-accion="editar" title="Modificar" aria-label="Modificar ${esc(t.nombre)}">${ico('ti-pencil')}</button><button type="button" class="icono-boton" data-accion="copiar" title="Copiar como nueva" aria-label="Copiar ${esc(t.nombre)}">${ico('ti-copy')}</button>` : ''}</td></tr>`).join(''), B.tareas.length ? 'No hay actividades con ese filtro.' : 'Todavía no hay actividades. Pulsa «Nueva actividad» para definir la primera.')}`;
    }

    // ---------- Definición ----------
    function editar(t, copia) {
      const v = t ? { ...t, modulo_id: String(t.modulo_id || ''), tipo_actividad_id: String(t.tipo_actividad_id || ''), hora_inicio: hm(t.hora_inicio), hora_fin: hm(t.hora_fin), hasta: t.frecuencia === 'UNA VEZ' ? '' : t.hasta || '', nombre: copia ? `${t.nombre} (copia)` : t.nombre } : { frecuencia: 'DIARIA', cada: 1, unidad: 'SEMANAS', prioridad: 'NORMAL', desde: fmt.hoy(), dias_registro: 0, no_habil: 'OMITIR', dia_mes: 1, activo: true, hora_inicio: '', hora_fin: '' };
      LUG.forEach(([k]) => { v[k] = String(v[k] || ''); }); const lugar = (k) => B.lugares.filter((x) => x.tipo === k && (x.activo || String(x.id) === v[k])).map((x) => ({ valor: String(x.id), texto: `${x.codigo}${x.nombre ? ` · ${x.nombre}` : ''}` })), lugs = LUG.filter(([k]) => lugar(k).length);
      let alc = t ? B.alcances.filter((a) => a.tarea_id === t.id).map((a) => ({ ...a })) : [{}]; const dias = new Set(t?.dias_semana || [1]);
      window.UI.formulario({ titulo: t && !copia ? 'Modificar actividad' : 'Nueva actividad', subtitulo: 'Lo que ya se registró no cambia: la modificación aplica desde hoy.', columnas: 6, valores: v,
        campos: [{ nombre: 'nombre', etiqueta: 'Actividad', requerido: true, max: 160, ancho: 4 }, { nombre: 'modulo_id', etiqueta: 'Módulo o sistema', tipo: 'select', vacio: 'General (ningún sistema)', opciones: B.mods.map((m) => ({ valor: String(m.id), texto: m.descripcion })), ancho: 2 },
          ...(B.tiposAct.length ? [{ nombre: 'tipo_actividad_id', etiqueta: 'Tipo de actividad', tipo: 'select', vacio: 'Sin tipo', opciones: B.tiposAct.filter((x) => x.activo || x.id === t?.tipo_actividad_id).map((x) => ({ valor: String(x.id), texto: x.nombre })), ancho: 6 }] : []),
          { nombre: 'descripcion', etiqueta: 'Cómo se realiza (lo ve el empleado)', tipo: 'area', ancho: 6 },
          { seccion: 'Frecuencia', icono: 'ti-repeat' },
          { nombre: 'frecuencia', etiqueta: 'Periodicidad', tipo: 'select', requerido: true, opciones: TIPOS.map(([k, x]) => ({ valor: k, texto: x })), ancho: 2 }, { nombre: 'cada', etiqueta: 'Cada cuántos', tipo: 'numero', ancho: 2 }, { nombre: 'unidad', etiqueta: 'Unidad', tipo: 'select', opciones: [['DÍAS', 'Días'], ['SEMANAS', 'Semanas'], ['MESES', 'Meses']].map(([k, x]) => ({ valor: k, texto: x })), ancho: 2 }, { nombre: 'dia_mes', etiqueta: 'Día del mes (31 = último)', tipo: 'numero', ancho: 2 }, { nombre: 'hora_inicio', etiqueta: 'Hora', ancho: 2 }, { nombre: 'hora_fin', etiqueta: 'Última hora', ancho: 2 },
          { nombre: 'desde', etiqueta: 'Desde', tipo: 'fecha', requerido: true, ancho: 2 }, { nombre: 'hasta', etiqueta: 'Hasta (opcional)', tipo: 'fecha', ancho: 2 }, { nombre: 'no_habil', etiqueta: 'Si cae en descanso o asueto', tipo: 'select', requerido: true, opciones: HABIL.map(([k, x]) => ({ valor: k, texto: x })), ancho: 2 },
          { nombre: 'dias_registro', etiqueta: 'Días para registrarla', tipo: 'numero', ancho: 2 }, { nombre: 'duracion_min', etiqueta: 'Duración estimada (min)', tipo: 'numero', ancho: 2 }, { nombre: 'prioridad', etiqueta: 'Prioridad', tipo: 'select', requerido: true, opciones: PRIO.map(([k, x]) => ({ valor: k, texto: x })), ancho: 2 }, { nombre: 'activo', etiqueta: 'Activa', tipo: 'casilla', ancho: 2 },
          ...(lugs.length ? [{ seccion: '¿Dónde se realiza?', icono: 'ti-map-pin', nota: 'Solo para el cultivo o la avícola. Para repetirla en otro lugar, cópiala como nueva.' }, ...lugs.map(([k, x]) => ({ nombre: k, etiqueta: x, tipo: 'select', vacio: 'Ninguno', opciones: lugar(k), ancho: lugs.length === 4 ? 3 : 2 }))] : []),
          { seccion: '¿A quién le toca?', icono: 'ti-users', nota: 'Cada renglón suma empleados; dentro de un renglón se cumplen todos los datos elegidos.' }],
        alPreparar(form) {
          form.closest('.modal')?.classList.add('nt-form');
          if (form.elements.tipo_actividad_id) form.elements.tipo_actividad_id.innerHTML = `<option value="">Sin tipo</option>${opTipos(B, v.tipo_actividad_id || '')}`;
          const caja = (n) => form.elements[n].closest('.campo'), F = form.elements, rot = (n, x) => { caja(n).querySelector('span').textContent = x; };
          ['hora_inicio', 'hora_fin'].forEach((n) => { F[n].type = 'time'; F[n].value = v[n] || ''; }); F.cada.min = 1; F.cada.max = 366; F.dia_mes.min = 1; F.dia_mes.max = 31; F.dias_registro.min = 0; F.dias_registro.max = 60; F.duracion_min.min = 1; F.descripcion.maxLength = 600;
          const sem = document.createElement('div'); sem.className = 'campo col-2 nt-dias'; sem.innerHTML = `<span>Días de la semana *</span><div role="group" aria-label="Días de la semana">${DIAS.map((d, i) => `<button type="button" data-dia="${i + 1}" aria-pressed="${dias.has(i + 1)}">${d}</button>`).join('')}</div>`; caja('dia_mes').after(sem);
          sem.addEventListener('click', (e) => { const b = e.target.closest('[data-dia]'); if (!b) return; const d = Number(b.dataset.dia); if (dias.has(d)) dias.delete(d); else dias.add(d); b.setAttribute('aria-pressed', dias.has(d)); });
          const al = document.createElement('div'); al.className = 'nt-alc completo'; [...form.querySelectorAll('.modal-seccion')].pop().after(al);
          const sel = (i, k, todos, xs) => `<select data-i="${i}" data-k="${k}" aria-label="${todos}"><option value="">${todos}</option>${op(xs, alc[i][k] || '')}</select>`;
          const pinta = () => { al.innerHTML = `${alc.map((a, i) => `<div>${sel(i, 'tipo_empleado_id', 'Cualquier tipo de empleado', B.tipos.filter((x) => x.activo || x.id === a.tipo_empleado_id).map((x) => [x.id, x.nombre]))}${B.sucursales.length ? sel(i, 'sucursal_id', 'Cualquier sucursal', B.sucursales.filter((x) => x.activo || x.id === a.sucursal_id).map((x) => [x.id, x.nombre])) : ''}${sel(i, 'departamento_id', 'Cualquier área de trabajo', B.deptos.filter((x) => x.activo || x.id === a.departamento_id).map((x) => [x.id, x.nombre]))}${sel(i, 'puesto_id', 'Cualquier puesto', B.puestos.filter((x) => x.activo || x.id === a.puesto_id).map((x) => [x.id, x.nombre]))}${sel(i, 'empleado_id', 'Todos los empleados', B.empleados.filter((x) => x.estado !== 'BAJA').map((x) => [x.id, `${x.codigo} · ${nombre(x)}`]))}<button type="button" class="icono-boton" data-quita="${i}" title="Quitar renglón" aria-label="Quitar renglón" ${alc.length < 2 ? 'disabled' : ''}>${ico('ti-x')}</button></div>`).join('')}<p><button type="button" class="boton secundario-sm" data-mas>${ico('ti-plus')} Agregar otro grupo</button> <b></b></p>`; cuenta(); };
          const cuenta = () => { const k0 = form.elements.frecuencia.value, n = B.empleados.filter((e) => e.estado !== 'BAJA' && e.ejecuta_tareas !== false && (!e.tareas_frecuencias || e.tareas_frecuencias.includes(k0)) && alc.some((a) => ['tipo_empleado_id', 'sucursal_id', 'departamento_id', 'puesto_id'].every((k) => !a[k] || a[k] === e[k]) && (!a.empleado_id || a.empleado_id === e.id))).length; al.querySelector('p b').textContent = `Le toca a ${n} empleado(s)`; };
          al.addEventListener('change', (e) => { const s = e.target; if (s.dataset.k) { alc[s.dataset.i][s.dataset.k] = Number(s.value) || null; cuenta(); } });
          al.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.quita) { alc.splice(Number(b.dataset.quita), 1); pinta(); } else if (b && 'mas' in b.dataset) { alc.push({}); pinta(); } });
          const ver = () => {
            const k = F.frecuencia.value, CADA = { 'POR HORAS': 'Cada cuántas horas', DIARIA: 'Cada cuántos días', SEMANAL: 'Cada cuántas semanas', MENSUAL: 'Cada cuántos meses', 'POR RANGO': 'Cada cuántos' };
            caja('cada').hidden = k === 'UNA VEZ'; if (CADA[k]) rot('cada', CADA[k]); caja('unidad').hidden = k !== 'POR RANGO'; caja('dia_mes').hidden = k !== 'MENSUAL'; sem.hidden = k !== 'SEMANAL'; caja('hora_fin').hidden = k !== 'POR HORAS'; caja('hasta').hidden = k === 'UNA VEZ';
            rot('hora_inicio', k === 'POR HORAS' ? 'Primera hora' : 'Hora (opcional)'); rot('desde', k === 'UNA VEZ' ? 'Fecha *' : k === 'POR RANGO' ? 'Primera fecha *' : 'Desde *');
          };
          F.frecuencia.addEventListener('change', () => { const k = F.frecuencia.value; F.no_habil.value = ['POR HORAS', 'DIARIA'].includes(k) ? 'OMITIR' : 'SIGUIENTE'; if (k === 'POR HORAS' && !F.hora_inicio.value) { F.hora_inicio.value = '08:00'; F.hora_fin.value = '17:00'; } ver(); cuenta(); });
          ver(); pinta();
        },
        alGuardar: async (d) => {
          const { error } = await sb.rpc('nom_tarea_guardar', { p_id: t && !copia ? t.id : null, p_localidad: ctx.sel.loc, p: { ...d, modulo_id: Number(d.modulo_id) || null, tipo_actividad_id: Number(d.tipo_actividad_id) || null, dias_semana: [...dias], ...Object.fromEntries(LUG.map(([k]) => [k, Number(d[k]) || null])), alcances: alc.map((a) => ({ tipo_empleado_id: a.tipo_empleado_id || null, departamento_id: a.departamento_id || null, puesto_id: a.puesto_id || null, sucursal_id: a.sucursal_id || null, empleado_id: a.empleado_id || null })) } });
          if (error) throw new Error(falta(error)); aviso('Actividad guardada'); await cargar();
        } });
    }

    // ---------- Planificación: qué toca cada día del mes ----------
    const rejilla = () => { const a = `${f.mes}-01`, ini = sumar(a, -dia1(a)), fin1 = sumar(sumar(a, 32).slice(0, 8) + '01', -1); return { ini, fin: sumar(fin1, 6 - dia1(fin1)) }; };
    const delPlan = () => plan.filter((x) => { const e = B.emp(x.empleado_id), t = B.tar(x.tarea_id); return e && t && (!f.empleado || x.empleado_id === Number(f.empleado)) && (!f.area || e.departamento_id === Number(f.area)) && (!f.sistema || t.sistema === f.sistema) && esTipo(t, f.tact) && (!f.tipo || t.frecuencia === f.tipo); });
    async function pintarPlan(el) {
      const { ini, fin } = rejilla(), mio = turno;
      if (!plan) { el.innerHTML = '<p class="vacio">Cargando…</p>'; try { const p = await leerTodo(() => sb.rpc('nom_tareas_calendario', { p_localidad: ctx.sel.loc, p_desde: ini, p_hasta: fin }).order('fecha').order('hora').order('empleado_id').order('tarea_id')); if (mio !== turno || tab !== 'plan' || rejilla().ini !== ini) return; plan = p; } catch (e) { el.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; return; } return pintar(); }
      if (!(f.dia >= ini && f.dia <= fin)) f.dia = `${f.mes}-01`;
      const xs = delPlan(), porDia = new Map(); xs.forEach((x) => { const d = porDia.get(x.fecha) || new Map(), g = d.get(x.tarea_id) || { emp: new Set(), n: 0, horas: new Set() }; g.emp.add(x.empleado_id); g.n++; if (x.hora) g.horas.add(hm(x.hora)); d.set(x.tarea_id, g); porDia.set(x.fecha, d); });
      const celdas = []; for (let d = ini; d <= fin; d = sumar(d, 1)) { const g = [...(porDia.get(d) || [])]; celdas.push(`<button type="button" data-d="${d}" class="${d.slice(0, 7) !== f.mes ? 'fuera' : ''}${d === fmt.hoy() ? ' hoy' : ''}${d === f.dia ? ' elegido' : ''}" aria-pressed="${d === f.dia}"><b>${Number(d.slice(8))}</b>${g.slice(0, 3).map(([id, x]) => `<span>${esc(B.tar(id).nombre)}${x.emp.size > 1 ? ` (${x.emp.size})` : ''}</span>`).join('')}${g.length > 3 ? `<em>+${g.length - 3} más</em>` : ''}${g.length ? `<i>${g.length}</i>` : ''}</button>`); }
      const dd = [...(porDia.get(f.dia) || [])];
      el.innerHTML = `<div class="nt-plan"><div class="nt-cal"><div class="nt-sem">${DIAS.map((d) => `<span>${d}</span>`).join('')}</div><div class="nt-mes">${celdas.join('')}</div></div>
        <aside class="nt-dia"><h3>${fmt.fechaDia(f.dia)}</h3><p>${dd.length ? `${dd.length} actividad(es), ${sum(dd.map(([, x]) => x.n))} por marcar` : 'Sin actividades este día.'}</p>${dd.map(([id, x]) => { const t = B.tar(id); return `<article><b class="notranslate">${esc(t.nombre)}</b><small>${esc(t.sistema)} · ${esc(t.frecuencia_txt)}</small><p>${[...x.emp].map((e) => esc(nombre(B.emp(e)))).join(', ')}</p></article>`; }).join('')}</aside></div>`;
    }

    // ---------- Quién ejecuta el plan, con qué frecuencias, su sucursal y su usuario (también está en la ficha del empleado) ----------
    let usuarios = null;
    async function pintarEquipo(el) {
      if (!usuarios) { el.innerHTML = '<p class="vacio">Cargando…</p>'; const loc = ctx.sel.loc, r = ctx.admin ? await sb.rpc('nom_tareas_usuarios', { p_localidad: loc }) : { data: [] }; if (loc !== ctx.sel.loc || tab !== 'equipo') return; usuarios = r.error ? [] : r.data || []; el = ctx.pDet.querySelector('.nm-tab'); }
      const q = f.q.trim().toUpperCase(), dis = ctx.admin ? '' : 'disabled', xs = B.empleados.filter((e) => e.estado !== 'BAJA' && (!q || `${e.codigo} ${nombre(e)}`.toUpperCase().includes(q)) && (!f.area || e.departamento_id === Number(f.area)));
      el.innerHTML = tabla(['Código', 'Empleado', 'Área de trabajo', 'Ejecuta plan', 'Frecuencias que le corresponden', 'Sucursal', 'Usuario del sistema'], xs.map((e) => { const n = esc(nombre(e)); return `<tr data-id="${e.id}"><td class="num">${e.codigo}</td><td class="nt-largo">${n}</td><td>${esc(deptoTxt(B, e.departamento_id))}</td><td><input type="checkbox" data-eq="ejecuta_tareas" ${e.ejecuta_tareas !== false ? 'checked' : ''} ${dis} aria-label="Ejecuta plan de tareas: ${n}"></td><td class="nt-fr">${TIPOS.map(([k, t]) => `<label><input type="checkbox" data-eq="frec" value="${k}" ${!e.tareas_frecuencias || e.tareas_frecuencias.includes(k) ? 'checked' : ''} ${dis || (e.ejecuta_tareas === false ? 'disabled' : '')}> ${t}</label>`).join('')}</td>
        <td>${B.sucursales.length ? `<select data-eq="sucursal_id" ${dis} aria-label="Sucursal: ${n}"><option value="">Sin sucursal</option>${op(B.sucursales.map((x) => [x.id, x.nombre]), e.sucursal_id || '')}</select>` : '<span class="tk-tenue">La empresa no tiene sucursales</span>'}</td><td><select data-eq="perfil_id" ${dis} aria-label="Usuario del sistema: ${n}"><option value="">Sin usuario</option>${op(usuarios.map((u) => [u.id, `${u.nombre}${u.usuario ? ` (${u.usuario})` : ''}`]), e.perfil_id || '')}</select></td></tr>`; }).join(''), 'No hay empleados con ese filtro.');
    }
    async function cambiarEquipo(el) {
      const tr = el.closest('tr'), e = B.emp(Number(tr.dataset.id)), k = el.dataset.eq; let v = {};
      if (k === 'ejecuta_tareas') v = { ejecuta_tareas: el.checked };
      else if (k === 'frec') { const xs = [...tr.querySelectorAll('[data-eq="frec"]:checked')].map((x) => x.value); if (!xs.length) { el.checked = true; return aviso('Deja al menos una frecuencia o quita «Ejecuta plan»'); } v = { tareas_frecuencias: xs }; }
      else v = { [k]: k === 'sucursal_id' ? Number(el.value) || null : el.value || null };
      const { data, error } = await sb.from('nom_empleados').update(v).eq('id', e.id).select('ejecuta_tareas, tareas_frecuencias, sucursal_id, perfil_id').single(); if (error) aviso(falta(error)); else { Object.assign(e, data); plan = null; aviso('Guardado'); }
      const t = ctx.pDet.querySelector('.nt-tabla'), y = t?.scrollTop || 0; if (tab === 'equipo') { await pintarEquipo(ctx.pDet.querySelector('.nm-tab')); const n = ctx.pDet.querySelector('.nt-tabla'); if (n) n.scrollTop = y; }
    }

    // ---------- Justificaciones ----------
    function pintarMotivos(el) {
      el.innerHTML = tabla(['Código', 'Justificación', 'Pide observación', 'Estado', ''], B.motivos.map((m) => `<tr data-id="${m.id}"><td class="num">${m.codigo}</td><td class="nt-largo">${esc(m.nombre)}</td><td>${m.exige_detalle ? 'Sí' : 'No'}</td><td><span class="pc-marca ${m.activo ? 'aprobada' : 'consulta'}">${m.activo ? 'ACTIVA' : 'INACTIVA'}</span></td><td class="nm-acc">${ctx.admin ? `<button type="button" class="icono-boton" data-accion="motivo" title="Modificar" aria-label="Modificar">${ico('ti-pencil')}</button>` : ''}</td></tr>`).join(''), 'No hay justificaciones.');
    }
    function motivo(m) {
      window.UI.formulario({ titulo: m ? 'Modificar justificación' : 'Nueva justificación', subtitulo: 'El empleado la elige cuando no realizó una actividad.', columnas: 6, valores: m || { exige_detalle: false, activo: true }, campos: [{ nombre: 'nombre', etiqueta: 'Justificación', requerido: true, max: 160, ancho: 6 }, { nombre: 'exige_detalle', etiqueta: 'Pide escribir la observación', tipo: 'casilla', ancho: 3 }, { nombre: 'activo', etiqueta: 'Activa', tipo: 'casilla', ancho: 3 }],
        alGuardar: async (d) => { const { error } = await sb.rpc('nom_tarea_motivo_guardar', { p_id: m?.id || null, p_localidad: ctx.sel.loc, p_nombre: d.nombre, p_exige: d.exige_detalle, p_activo: d.activo }); if (error) throw new Error(falta(error)); aviso('Justificación guardada'); await cargar(); } });
    }

    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { Object.assign(f, { sistema: '', empleado: '', area: '', tact: '' }); return cargar(); }
      if (e.target.dataset.eq) return cambiarEquipo(e.target);
      const n = e.target.name; if (!B || !n || !(n in f) || !e.target.closest('.bk-filtros') || n === 'q') return; if (n === 'mes') { if (!e.target.value) return; plan = null; } f[n] = e.target.value; pintar();
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'q' && B) { f.q = e.target.value; pintar(); } });
    cont.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return tab === 'plan' && !plan ? null : exportar(tab === 'plan' ? cfgPlan() : cfgLista(), ex.dataset.exp, false);
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; filtros(); return pintar(); }
      const d = e.target.closest('[data-d]'); if (d) { f.dia = d.dataset.d; pintar(); if (innerWidth < 768) ctx.pDet.querySelector('.nt-dia')?.scrollIntoView({ block: 'nearest' }); return; }
      const b = e.target.closest('[data-accion]'), a = b?.dataset.accion, id = Number(b?.closest('tr')?.dataset.id); if (!a) return;
      if (a === 'nueva') editar(); if (a === 'editar') editar(B.tar(id)); if (a === 'copiar') editar(B.tar(id), true); if (a === 'motivo') motivo(id ? B.mot(id) : null);
    });
    const cab = (x) => ({ orgId: ctx.sel.org, locId: ctx.sel.loc, ...x });
    const cfgLista = () => cab({ titulo: 'Tareas y Actividades', hoja: 'Actividades', archivo: 'tareas_y_actividades', parametros: [`Empresa: ${empresaDe(ctx)}`], columnas: [col('Código', 'texto', 8), col('Actividad', 'texto', 34), col('Cómo se realiza', 'texto', 40), col('Sistema', 'texto', 22), col('Tipo de negocio', 'texto', 14), col('Tipo de actividad', 'texto', 28), col('Periodicidad', 'texto', 16), col('Frecuencia', 'texto', 34), col('A quién le toca', 'texto', 40), col('Prioridad', 'texto', 10), col('Vigencia', 'texto', 26), col('Estado', 'texto', 10)],
      filas: visibles().map((t) => ({ valores: [String(t.codigo), t.nombre, t.descripcion || '', t.sistema, t.negocio || '', t.tipo_actividad || '', de(TIPOS, t.frecuencia), t.frecuencia_txt, alcanceTxt(B, t), de(PRIO, t.prioridad), vigencia(t), t.activo ? 'ACTIVA' : 'INACTIVA'] })) });
    const cfgPlan = () => { const m = new Map(); delPlan().filter((x) => x.fecha.startsWith(f.mes)).forEach((x) => { const k = `${x.fecha}|${x.tarea_id}|${x.empleado_id}`, g = m.get(k) || { ...x, horas: [] }; if (x.hora) g.horas.push(hm(x.hora)); m.set(k, g); });
      return cab({ titulo: 'Planificación de tareas y actividades', hoja: 'Planificación', archivo: `planificacion_${f.mes}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Mes: ${f.mes.slice(5)}/${f.mes.slice(0, 4)}`], columnas: [col('Fecha', 'texto', 11), col('Horas', 'texto', 24), col('Actividad', 'texto', 34), col('Sistema', 'texto', 22), col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Área de trabajo', 'texto', 24)],
        filas: [...m.values()].map((x) => { const e = B.emp(x.empleado_id), t = B.tar(x.tarea_id); return { valores: [fmt.fechaDia(x.fecha), x.horas.join(', '), t.nombre, t.sistema, String(e.codigo), nombre(e), deptoTxt(B, e.departamento_id)] }; }) }); };
    iniciar();
  };

  // ===================== Registro de tareas y actividades =====================
  window.PANTALLAS['nom-tareas-registro'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Registro de tareas y actividades', icono: 'ti-list-check', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant', grupo: 'Nóminas, Planillas y RRHH · Registros' }), { sb } = ctx;
    const f = { fecha: fmt.hoy(), empleado: '', area: '', sistema: '', tipo: '', estado: '' }; let tab = 'dia', B = null, filas = [], atrasadas = [], eleg = new Set(), abre = null, reloj = null, turno = 0, ocupado = false, espera = 0;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); vigilar(); }
    async function cargar() {
      eleg.clear(); abre = null; if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-list-check'); return; }
      const mio = ++turno; ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { const b = await base(ctx); if (mio !== turno) return; B = b; await leer(); } catch (e) { if (mio === turno) ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; return; }
      if (mio === turno) { filtros(); pintar(); }
    }
    async function leer() {
      const q = () => sb.from('nom_tarea_registros').select('*').eq('localidad_id', ctx.sel.loc), fecha = f.fecha;
      const [a, b] = await Promise.all([leerTodo(() => q().eq('fecha', fecha).order('id')), leerTodo(() => q().eq('estado', 'PENDIENTE').lt('fecha', fmt.hoy()).gte('fecha', sumar(fmt.hoy(), -62)).order('id'))]);
      if (fecha === f.fecha) filas = a; atrasadas = b;
    }
    function filtros() {
      ctx.filtros(`${tab === 'dia' ? campo('Fecha', `<input type="date" name="fecha" value="${f.fecha}" max="${fmt.hoy()}" required>`) : ''}${lista('Empleado', 'empleado', B.empleados.filter((e) => e.estado !== 'BAJA').map((e) => [e.id, `${e.codigo} · ${nombre(e)}`]), f.empleado)}${lista('Área de trabajo', 'area', B.deptos.map((d) => [d.id, d.nombre]), f.area, 'Todas')}${lista('Sistema', 'sistema', sistemas(B), f.sistema)}${lista('Periodicidad', 'tipo', TIPOS, f.tipo, 'Todas')}${tab === 'dia' ? lista('Estado', 'estado', [['PENDIENTE', 'Pendientes'], ['REALIZADA', 'Realizadas'], ['NO REALIZADA', 'No realizadas']], f.estado) : ''}`,
        `<a class="boton secundario-sm" href="#/nominas/nom-tareas">${ico('ti-checklist')} Actividades</a><a class="boton secundario-sm" href="#/nominas/nom-marcaje">${ico('ti-fingerprint')} Marcaje</a><a class="boton secundario-sm" href="#/nominas/nom-rep-tareas">${ico('ti-report-analytics')} Reporte</a>${botonesExp}`);
    }
    const PR = { ALTA: 0, NORMAL: 1, BAJA: 2 };
    const pasa = (r) => { const e = B.emp(r.empleado_id), t = B.tar(r.tarea_id); return e && t && (!f.empleado || e.id === Number(f.empleado)) && (!f.area || e.departamento_id === Number(f.area)) && (!f.sistema || t.sistema === f.sistema) && (!f.tipo || t.frecuencia === f.tipo); };
    const ordenar = (xs) => xs.map((r) => ({ r, e: B.emp(r.empleado_id), t: B.tar(r.tarea_id) })).sort((a, b) => num(a.e.codigo) - num(b.e.codigo) || a.r.fecha.localeCompare(b.r.fecha) || (a.r.hora || '99').localeCompare(b.r.hora || '99') || PR[a.t.prioridad] - PR[b.t.prioridad] || a.t.codigo - b.t.codigo);
    const todas = () => ordenar((tab === 'dia' ? filas : atrasadas).filter(pasa)), vistas = () => todas().filter((x) => tab !== 'dia' || !f.estado || x.r.estado === f.estado);
    function pintar() {
      const TABS = [['dia', 'Actividades del día'], ['atras', `Pendientes de días anteriores (${atrasadas.filter(pasa).length})`]], T = todas(), xs = vistas(), n = (k) => T.filter((x) => x.r.estado === k).length, hechas = n('REALIZADA');
      [...eleg].forEach((id) => { if (!xs.some((x) => x.r.id === id)) eleg.delete(id); });
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><nav class="cre-tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? 'activa' : ''}" aria-selected="${k === tab}">${t}</button>`).join('')}</nav><div class="nm-tab">
        ${tab === 'dia' ? `<div class="ec-kpis">${kpi('Actividades', T.length)}${kpi('Realizadas', hechas, 'ec-fin')}${kpi('No realizadas', n('NO REALIZADA'), n('NO REALIZADA') ? 'ec-alerta' : '')}${kpi('Pendientes', n('PENDIENTE'))}${kpi('Avance', T.length ? `${Math.round((T.length - n('PENDIENTE')) / T.length * 100)} %` : '—')}${kpi('Empleados', new Set(T.map((x) => x.e.id)).size)}</div>` : ''}
        ${ctx.admin && xs.length ? `<div class="nt-varias" ${eleg.size ? '' : 'hidden'}><b></b>${boton('varias-si', 'Realizadas', 'ti-check', 'primario-sm')}<select data-varias aria-label="No realizadas, por"><option value="">No realizadas, por…</option>${op(B.motivos.filter((m) => m.activo && !m.exige_detalle).map((m) => [m.id, m.nombre]), '')}</select>${boton('varias-p', 'Volver a pendientes', 'ti-arrow-back-up')}</div>` : ''}
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla nm-tabla nt-tabla"><table><thead><tr>${ctx.admin ? `<th><input type="checkbox" data-todas aria-label="Elegir todas" ${xs.length && eleg.size === xs.length ? 'checked' : ''}></th>` : ''}<th>Empleado</th>${tab === 'dia' ? '' : '<th>Fecha</th>'}<th>Hora</th><th>Actividad</th><th>Sistema</th><th>¿Se realizó?</th><th>Justificación</th><th>Observaciones</th><th>Registrado</th></tr></thead><tbody>${xs.map(fila).join('') || `<tr><td colspan="10" class="tk-vacio">${tab === 'atras' ? 'No quedaron actividades pendientes de días anteriores.' : B.tareas.length ? 'No hay actividades en esta fecha con ese filtro.' : 'Todavía no hay actividades definidas. Créalas en Catálogos › Tareas y Actividades.'}</td></tr>`}</tbody></table></div></div></div>`;
      contar(); window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function contar() { const v = ctx.pDet.querySelector('.nt-varias'); if (v) { v.hidden = !eleg.size; v.querySelector('b').textContent = `${eleg.size} elegida(s):`; } }
    function fila({ r, e, t }) {
      const si = r.estado === 'REALIZADA', no = r.estado === 'NO REALIZADA', ed = ctx.admin, q = esc(`${t.nombre}, ${nombre(e)}`), pide = no || abre === r.id;
      const b = (k, txt, on) => (ed ? `<button type="button" class="nm-b ${on ? (k === 'REALIZADA' ? 'nt-si' : 'nt-no') : ''}" data-marca="${k}" aria-pressed="${on}" aria-label="${txt}: ${q}" ${on ? 'title="Tocar de nuevo la regresa a pendiente"' : ''}>${on ? ico(k === 'REALIZADA' ? 'ti-check' : 'ti-x') : ''}<span>${txt}</span></button>` : '');
      return `<tr data-id="${r.id}">${ed ? `<td><input type="checkbox" data-elige ${eleg.has(r.id) ? 'checked' : ''} aria-label="Elegir ${q}"></td>` : ''}<td class="nt-emp">${esc(`${e.codigo} · ${nombre(e)}`)}<small>${esc(deptoTxt(B, e.departamento_id))}</small></td>${tab === 'dia' ? '' : `<td>${fmt.fechaDia(r.fecha)}</td>`}<td>${hm(r.hora) || '—'}</td><td class="nt-largo"><b class="notranslate">${esc(t.nombre)}</b>${t.prioridad === 'ALTA' ? ' <span class="pc-marca pendiente">ALTA</span>' : ''}<small>${esc(t.frecuencia_txt)}</small></td><td>${esc(t.sistema)}</td>
        <td class="nt-bs">${ed ? `<div>${b('REALIZADA', 'Realizada', si)}${b('NO REALIZADA', 'No realizada', no)}</div>` : marca(estadoDe(r))}</td><td>${ed ? (pide ? `<select data-motivo aria-label="Justificación: ${q}"><option value="">Elige la justificación…</option>${op(B.motivos.filter((m) => m.activo || m.id === r.motivo_id).map((m) => [m.id, m.nombre]), r.motivo_id || '')}</select>` : '<span class="tk-tenue">—</span>') : esc(B.mot(r.motivo_id)?.nombre || '')}</td>
        <td>${ed ? `<input type="text" data-obs maxlength="500" value="${esc(r.observacion || '')}" placeholder="Observaciones" aria-label="Observaciones: ${q}">` : esc(r.observacion || '')}</td><td class="nt-reg">${r.marcado_en ? `${cuando(r.marcado_en)}<small>${r.origen === 'CELULAR' ? 'Desde su celular' : r.origen === 'SISTEMA' ? 'Desde su usuario' : esc(r.usuario || '')}</small>` : estadoDe(r) === 'VENCIDA' ? marca('VENCIDA') : '<span class="tk-tenue">Pendiente</span>'}</td></tr>`;
    }
    async function guardar(ids, estado, motivo, obs) {
      if (ocupado) return; ocupado = true; ctx.pDet.querySelectorAll('.nt-tabla button, .nt-varias button, .nt-varias select').forEach((b) => { b.disabled = true; });
      let bien = false; for (let i = 0; i < ids.length; i += 500) { const { error } = await sb.rpc('nom_tarea_registrar', { p_ids: ids.slice(i, i + 500), p_estado: estado, p_motivo: motivo || null, p_observacion: obs ?? null }); if (error) { aviso(falta(error)); bien = false; break; } bien = true; }
      if (bien) { abre = null; eleg.clear(); aviso(ids.length > 1 ? `${ids.length} actividades registradas` : estado === 'PENDIENTE' ? 'Guardado como pendiente' : 'Actividad registrada'); }
      await refrescar(); ocupado = false; return bien;
    }
    async function refrescar() { const t = ctx.pDet.querySelector('.nt-tabla')?.scrollTop || 0; try { await leer(); } catch (e) { aviso(falta(e)); } pintar(); const n = ctx.pDet.querySelector('.nt-tabla'); if (n) n.scrollTop = t; }
    const reg = (id) => filas.find((r) => r.id === id) || atrasadas.find((r) => r.id === id);
    // Se actualiza solo cada 30 segundos, sin interrumpir a quien está escribiendo o eligiendo.
    function vigilar() { clearInterval(reloj); reloj = setInterval(() => { if (!cont.isConnected) return clearInterval(reloj); if (document.hidden || !B || ocupado || abre || eleg.size || document.querySelector('.modal-velo') || cont.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return; refrescar(); }, 30000); }
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { Object.assign(f, { empleado: '', area: '', sistema: '' }); return cargar(); }
      const el = e.target, id = Number(el.closest('tr')?.dataset.id), r = id && reg(id); if (!B) return;
      if ('todas' in el.dataset) { eleg = new Set(el.checked ? vistas().map((x) => x.r.id) : []); return pintar(); }
      if ('elige' in el.dataset) { if (el.checked) eleg.add(id); else eleg.delete(id); return contar(); }
      if ('varias' in el.dataset) return el.value && guardar([...eleg], 'NO REALIZADA', Number(el.value));
      const obs = el.closest('tr')?.querySelector('[data-obs]')?.value;
      if ('motivo' in el.dataset) { clearTimeout(espera); if (!el.value) return; if (B.mot(Number(el.value))?.exige_detalle && (obs || '').trim().length < 3) { aviso('Escribe la observación para esta justificación'); return el.closest('tr').querySelector('[data-obs]').focus(); } return guardar([id], 'NO REALIZADA', Number(el.value), obs); }
      if ('obs' in el.dataset) { const m = Number(el.closest('tr').querySelector('[data-motivo]')?.value) || null; if (abre === id && !m) { r.observacion = el.value; return; } clearTimeout(espera); espera = setTimeout(() => guardar([id], abre === id && m ? 'NO REALIZADA' : r.estado, m || r.motivo_id, el.value), 400); return; } // si salió para tocar un botón, se guarda junto con él
      const n = el.name; if (n in f && el.closest('.bk-filtros')) { if (n === 'fecha') { if (!el.value) return; f.fecha = el.value; eleg.clear(); return refrescar(); } f[n] = el.value; pintar(); }
    });
    cont.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; eleg.clear(); abre = null; filtros(); return pintar(); }
      const m = e.target.closest('[data-marca]'); if (m && !m.disabled) {
        clearTimeout(espera);
        const id = Number(m.closest('tr').dataset.id), r = reg(id), k = m.dataset.marca, obs = m.closest('tr').querySelector('[data-obs]').value;
        if (r.estado === k) return guardar([id], 'PENDIENTE', null, obs); if (k === 'REALIZADA') return guardar([id], k, null, obs);
        r.observacion = obs; abre = id; const y = ctx.pDet.querySelector('.nt-tabla').scrollTop; pintar(); ctx.pDet.querySelector('.nt-tabla').scrollTop = y; return ctx.pDet.querySelector(`tr[data-id="${id}"] [data-motivo]`).focus();
      }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (a === 'varias-si') guardar([...eleg], 'REALIZADA'); if (a === 'varias-p') guardar([...eleg], 'PENDIENTE');
    });
    const cfg = () => ({ titulo: tab === 'dia' ? 'Registro de tareas y actividades' : 'Actividades pendientes de días anteriores', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Actividades', archivo: `actividades_${f.fecha}`, parametros: [`Empresa: ${empresaDe(ctx)}`, ...(tab === 'dia' ? [`Fecha: ${fmt.fechaDia(f.fecha)}`] : [])], columnas: COLS, filas: vistas().map((x) => filaRep(B, x)), firmas: ['Elaboró', 'Revisó'] });
    iniciar();
  };
  const COLS = [col('Fecha', 'texto', 11), col('Hora', 'texto', 7), col('Código', 'texto', 7), col('Empleado', 'texto', 28), col('Área de trabajo', 'texto', 20), col('Actividad', 'texto', 32), col('Sistema', 'texto', 20), col('Periodicidad', 'texto', 14), col('Estado', 'texto', 14), col('Justificación', 'texto', 30), col('Observaciones', 'texto', 36), col('Registrado', 'texto', 14), col('Desde', 'texto', 10)];
  const filaRep = (B, { r, e, t }) => ({ valores: [fmt.fechaDia(r.fecha), hm(r.hora), String(e.codigo), nombre(e), deptoTxt(B, e.departamento_id), t.nombre, t.sistema, de(TIPOS, t.frecuencia), estadoDe(r), B.mot(r.motivo_id)?.nombre || '', r.observacion || '', cuando(r.marcado_en), r.origen === 'CELULAR' ? 'Celular' : r.origen === 'OFICINA' ? 'Oficina' : r.origen === 'SISTEMA' ? 'Su usuario' : ''], resaltar: estadoDe(r) === 'VENCIDA' });

  window.NOM_TAREAS = { TIPOS, de, op, campo, lista, ico, falta, hm, cuando, sumar, marca, dato };
})();
