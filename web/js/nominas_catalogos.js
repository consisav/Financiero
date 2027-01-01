// Nóminas · Catálogos nuevos (jornadas, bancos para el pago, motivos) y Mantenimientos (tabla de ISR, salarios mínimos,
// días de asueto, cuotas IGSS/INTECAP/IRTRA). Script 400. Usa las utilidades de nominas.js (window.NOM).
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { num, r2, col, kpi, botonesExp, exportar, empresaDe, MES } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const err = (e) => window.UI.traducirError(e);
  const falta = (ctx, e) => { ctx.pDet.innerHTML = `<p class="vacio">${/nom_(jornadas|bancos_pago|motivos|isr_tablas|salarios_minimos|asuetos|cuotas_igss)/.test(e?.message || '') ? 'Falta instalar el script 400 (Nóminas · ampliación) en Supabase.' : esc(err(e))}</p>`; };

  // Tabla editable en línea: cada cambio se guarda al salir del campo.
  function grilla(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pf-cat nom-cat', grupo: op.grupo });
    const { sb } = ctx;
    const f = { anio: new Date().getFullYear() };
    let filas = [], actualId = null;
    const ed = () => (op.global ? ctx.admin : ctx.admin) && !op.soloLectura;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!op.global && !ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros(op.porAnio ? `<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label>` : '',
        `${ed() && op.extra ? op.extra : ''}${ed() && op.nuevo ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo</button>' : ''}${botonesExp}`);
      try {
        if (op.antes && ed()) await op.antes(ctx, f);
        filas = await op.leer(ctx, f);
      } catch (e) { return falta(ctx, e); }
      pintar();
    }
    const valor = (c, x) => (c.calc ? c.calc(x) : c.ids ? (c.opciones.find(([o]) => o === x[c.k])?.[1] || '') : c.tipo === 'check' ? (x[c.k] ? 'Sí' : 'No') : c.tipo === 'fecha' ? fmt.fechaDia(x[c.k]) : x[c.k] ?? '');
    function celda(c, x) {
      if (c.calc || !ed() || c.fijo || (c.fijoSi && c.fijoSi(x))) return `<td class="${c.tipo === 'numero' ? 'num' : ''}">${esc(String(valor(c, x)))}</td>`;
      if (c.ids) return `<td><select data-c="${c.k}">${c.opciones.map(([o, t]) => `<option value="${o}" ${o === (x[c.k] ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></td>`;
      if (c.opciones) return `<td><select data-c="${c.k}">${c.opciones.map((o) => `<option ${String(x[c.k] ?? '') === String(o) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></td>`;
      if (c.tipo === 'check') return `<td><input type="checkbox" data-c="${c.k}" ${x[c.k] ? 'checked' : ''}></td>`;
      const tipo = c.tipo === 'numero' ? 'type="number" step="any" class="num"' : c.tipo === 'fecha' ? 'type="date"' : c.tipo === 'hora' ? 'type="time"' : '';
      const v0 = c.tipo === 'hora' ? String(x[c.k] || '').slice(0, 5) : c.dec != null && x[c.k] != null && x[c.k] !== '' ? num(x[c.k]).toFixed(c.dec) : x[c.k] ?? '';
      return `<td><input data-c="${c.k}" value="${esc(String(v0))}" ${tipo} ${c.ancho ? `style="min-width:${c.ancho}ch"` : ''}></td>`;
    }
    function pintar() {
      const quitar = ed() && op.quitar !== false;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${op.ayuda}</p>
        ${op.panel ? op.panel(filas, f) : ''}
        ${op.kpis ? `<div class="ec-kpis">${op.kpis(filas, f).map(([t, v, c, d]) => kpi(t, v, c, d)).join('')}</div>` : ''}
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla af-compacta"><table><thead><tr>${op.campos.map((c) => `<th>${c.titulo}</th>`).join('')}${quitar ? '<th></th>' : ''}</tr></thead>
        <tbody>${filas.map((x) => `<tr data-id="${x.id}" class="${op.clase ? op.clase(x) : ''}${op.detalle ? ` gr-sel${x.id === actualId ? ' actual' : ''}` : ''}">${op.campos.map((c) => celda(c, x)).join('')}${quitar ? `<td>${op.puedeQuitar && !op.puedeQuitar(x) ? '' : '<button type="button" class="icono-boton rp-peligro" data-quitar title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>'}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${op.campos.length + 1}" class="tk-vacio">${op.vacio || 'Sin registros.'}</td></tr>`}</tbody></table></div>
        ${op.pie ? `<p class="pr-guia">${op.pie}</p>` : ''}${op.detalle ? '<div class="gr-detalle"></div>' : ''}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      if (op.detalle) pintarDetalle();
    }
    async function pintarDetalle() {
      if (!filas.some((x) => x.id === actualId)) actualId = filas[0]?.id ?? null;
      ctx.pDet.querySelectorAll('tr.gr-sel').forEach((tr) => tr.classList.toggle('actual', tr.dataset.id === String(actualId)));
      const caja = ctx.pDet.querySelector('.gr-detalle'), fila = filas.find((x) => x.id === actualId);
      if (!caja) return;
      if (!fila) { caja.innerHTML = ''; return; }
      const html = await op.detalle.html(ctx, fila, ed());
      if (caja.isConnected && actualId === fila.id) caja.innerHTML = html;
    }
    const cfg = () => ({ titulo: op.titulo + (op.porAnio ? ` ${f.anio}` : ''), orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: op.global ? [op.subtitulo || 'Común a todas las empresas'] : [`Empresa: ${empresaDe(ctx)}`],
      columnas: op.campos.map((c) => col(c.titulo.replace(/<[^>]+>/g, ''), c.tipo === 'numero' ? 'numero' : 'texto', c.ancho || 14)), filas: filas.map((x) => ({ valores: op.campos.map((c) => (c.tipo === 'numero' ? num(valor(c, x)) : String(valor(c, x)))) })) });
    cont.addEventListener('change', async (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { actualId = null; return cargar(); }
      if (op.detalle && e.target.closest('.gr-detalle')) return op.detalle.evento(ctx, e, filas.find((x) => x.id === actualId), pintarDetalle);
      if (e.target.name === 'anio' && e.target.closest('.bk-filtros')) { f.anio = Number(e.target.value) || f.anio; return cargar(); }
      const tr = e.target.closest('tr[data-id]'); const k = e.target.dataset.c; if (!tr || !k) return;
      const c = op.campos.find((x) => x.k === k), fila = filas.find((x) => String(x.id) === tr.dataset.id);
      const t = e.target.value.trim();
      const v = c.ids ? (t ? Number(t) : null) : c.tipo === 'check' ? e.target.checked : c.tipo === 'numero' ? num(t) : c.tipo === 'fecha' || c.tipo === 'hora' ? (t || null) : c.mayus === false ? (t || null) : (t.toUpperCase() || null);
      let cambio = { [k]: v };
      if (op.validar) { const r = op.validar({ ...fila, ...cambio }, k); if (typeof r === 'string') { window.FIN.aviso(r); return pintar(); } if (r) cambio = { ...cambio, ...r }; }
      const { error } = await sb.from(op.tabla).update(cambio).eq('id', fila.id);
      if (error) { window.FIN.aviso(/unique|duplicate/i.test(error.message) ? 'Ya existe un registro con ese dato' : err(error)); return cargar(); }
      Object.assign(fila, cambio); if (op.kpis || Object.keys(cambio).length > 1 || op.repintar) pintar();
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      if (op.detalle && e.target.closest('.gr-detalle')) return op.detalle.evento(ctx, e, filas.find((x) => x.id === actualId), pintarDetalle);
      const trSel = op.detalle && e.target.closest('tr.gr-sel');
      if (trSel && !e.target.closest('[data-quitar]') && Number(trSel.dataset.id) !== actualId) { actualId = Number(trSel.dataset.id); pintarDetalle(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'nuevo') {
        const n = op.nuevo(filas, f); if (!n) return;
        const { error } = await sb.from(op.tabla).insert(op.global ? n : { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, ...n });
        if (error) return window.FIN.aviso(/unique|duplicate/i.test(error.message) ? 'Ya existe: cambia el registro anterior' : err(error)); return cargar();
      }
      if (a && op.acciones?.[a]) { await op.acciones[a](ctx, f, filas); return cargar(); }
      if (e.target.closest('[data-quitar]')) {
        if (!confirm('¿Quitar el registro? No se puede deshacer.')) return;
        const { error } = await sb.from(op.tabla).delete().eq('id', Number(e.target.closest('tr').dataset.id));
        if (error) return window.FIN.aviso(/foreign|referen/i.test(error.message) ? 'Está en uso: márcalo inactivo' : err(error)); cargar();
      }
    });
    iniciar();
  }
  const sigCod = (f) => Math.max(0, ...f.map((x) => Number(x.codigo) || 0)) + 1;
  // Siguiente código libre con prefijo (D1, D2…): no repite uno que ya exista, aunque se hayan borrado filas o el código lo use otro tipo.
  const libre = (p, codigos) => { const u = new Set([...codigos].map((c) => String(c).toUpperCase())); let n = 1; while (u.has(`${p}${n}`)) n++; return `${p}${n}`; };
  const deLoc = (tabla, orden = 'codigo') => async (ctx) => { const r = await ctx.sb.from(tabla).select('*').eq('localidad_id', ctx.sel.loc).order(orden); if (r.error) throw r.error; return r.data || []; };
  const asegurar = async (ctx) => { const r = await ctx.sb.from('nom_jornadas').select('id').eq('localidad_id', ctx.sel.loc).limit(1); if (r.error) throw r.error; if (!r.data.length) await ctx.sb.rpc('nom_asegurar_catalogos_2', { p_localidad: ctx.sel.loc }); };

  // ===================== Catálogos =====================
  window.PANTALLAS['nom-jornadas'] = (cont) => grilla(cont, { titulo: 'Jornadas y horarios', icono: 'ti-clock', tabla: 'nom_jornadas', grupo: 'Nóminas, Planillas y RRHH · Catálogos', leer: deLoc('nom_jornadas'), antes: asegurar,
    ayuda: 'Jornadas de trabajo con sus horas por día y por semana. Las horas por día dan el valor de la hora extra: salario ÷ 30 ÷ horas del día × 1.5 (Código de Trabajo arts. 116, 117 y 121). Asigna la jornada en la ficha de cada empleado.',
    kpis: (f) => [['Jornadas', f.length], ['Activas', f.filter((x) => x.activo).length, 'ec-fin']],
    campos: [{ k: 'codigo', titulo: 'Código', fijoSi: (x) => ['DIURNA', 'MIXTA', 'NOCTURNA'].includes(x.codigo), ancho: 10 }, { k: 'nombre', titulo: 'Nombre', ancho: 22 }, { k: 'horas_dia', titulo: 'Horas por día', tipo: 'numero' }, { k: 'horas_semana', titulo: 'Horas por semana', tipo: 'numero' },
      { k: 'hora_entrada', titulo: 'Entrada', tipo: 'hora' }, { k: 'hora_salida', titulo: 'Salida', tipo: 'hora' }, { k: 'descripcion', titulo: 'Descripción', ancho: 34, mayus: false }, { k: 'activo', titulo: 'Activa', tipo: 'check' }],
    validar: (x) => {
      if (num(x.horas_dia) <= 0 || num(x.horas_dia) > 12) return 'Las horas por día van de 1 a 12';
      const max = { DIURNA: 8, MIXTA: 7, NOCTURNA: 6 }[x.codigo];
      if (max && num(x.horas_dia) > max) return `La jornada ${x.codigo.toLowerCase()} es de ${max} horas como máximo (Código de Trabajo art. 116)`;
      return null;
    },
    puedeQuitar: (x) => !['DIURNA', 'MIXTA', 'NOCTURNA'].includes(x.codigo),
    nuevo: (f) => ({ codigo: libre('J', f.map((x) => x.codigo)), nombre: 'NUEVA JORNADA', horas_dia: 8, horas_semana: 44 }) });

  // Tipos de empleado y turnos (script 402): se eligen en la ficha del empleado.
  const falta402 = (e) => { if (/nom_(tipos_empleado|turnos)/.test(e?.message || '')) throw new Error('Falta ejecutar en Supabase el script 402_nominas_empleado_ficha.sql (ficha del empleado).'); throw e; };
  const deLoc402 = (tabla) => async (ctx) => { const r = await ctx.sb.from(tabla).select('*').eq('localidad_id', ctx.sel.loc).order('codigo'); if (r.error) falta402(r.error); return r.data || []; };
  const asegurar402 = async (ctx) => { const r = await ctx.sb.from('nom_tipos_empleado').select('id').eq('localidad_id', ctx.sel.loc).limit(1); if (r.error) falta402(r.error); if (!r.data.length) await ctx.sb.rpc('nom_asegurar_catalogos_3', { p_localidad: ctx.sel.loc }); };
  window.PANTALLAS['nom-tipos-empleado'] = (cont) => grilla(cont, { titulo: 'Tipos de empleado', icono: 'ti-user-cog', tabla: 'nom_tipos_empleado', grupo: 'Nóminas, Planillas y RRHH · Catálogos', leer: deLoc402('nom_tipos_empleado'), antes: asegurar402,
    ayuda: 'Clasificación del personal (gerencia, administrativo, operativo, ventas, temporal…). Se asigna en la ficha del empleado, junto a la persona.',
    campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero' }, { k: 'nombre', titulo: 'Nombre', ancho: 32 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }],
    nuevo: (f) => ({ codigo: sigCod(f), nombre: 'NUEVO TIPO' }) });
  window.PANTALLAS['nom-turnos'] = (cont) => grilla(cont, { titulo: 'Turnos', icono: 'ti-clock-hour-4', tabla: 'nom_turnos', grupo: 'Nóminas, Planillas y RRHH · Catálogos', leer: deLoc402('nom_turnos'), antes: asegurar402,
    ayuda: 'Turnos de trabajo con su hora de inicio y de fin. Se asignan en la ficha del empleado junto a la jornada (la jornada da las horas por día para la hora extra). El marcaje de ingresos y salidas se compara con estas horas; la tolerancia son los minutos que no cuentan como tarde.',
    campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero' }, { k: 'nombre', titulo: 'Nombre', ancho: 26 }, { k: 'hora_inicio', titulo: 'Inicio', tipo: 'hora' }, { k: 'hora_fin', titulo: 'Fin', tipo: 'hora' }, { k: 'almuerzo_inicio', titulo: 'Sale a almuerzo', tipo: 'hora' }, { k: 'almuerzo_fin', titulo: 'Vuelve de almuerzo', tipo: 'hora' }, { k: 'dias_laborales', titulo: 'Días laborales', opciones: ['LUNES A VIERNES', 'LUNES A SÁBADO', 'TODOS LOS DÍAS'] }, { k: 'tolerancia_min', titulo: 'Tolerancia (min)', tipo: 'numero', ancho: 6 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }],
    nuevo: (f) => ({ codigo: sigCod(f), nombre: 'NUEVO TURNO', hora_inicio: '08:00', hora_fin: '17:00' }) });

  window.PANTALLAS['nom-bancos-pago'] = (cont) => grilla(cont, { titulo: 'Bancos para el pago', icono: 'ti-building-bank', tabla: 'nom_bancos_pago', grupo: 'Nóminas, Planillas y RRHH · Catálogos', leer: deLoc('nom_bancos_pago'),
    ayuda: 'Bancos con los que la empresa acredita la planilla: la cuenta de la empresa y el formato del archivo (Excel, CSV o texto). El nombre del banco debe ser igual al que tiene cada empleado en su ficha.',
    campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero' }, { k: 'banco', titulo: 'Banco', ancho: 24 }, { k: 'cuenta_empresa', titulo: 'Cuenta de la empresa', ancho: 16 }, { k: 'tipo_cuenta', titulo: 'Tipo', opciones: ['MONETARIA', 'AHORRO'] },
      { k: 'formato', titulo: 'Formato', opciones: ['EXCEL', 'CSV', 'TXT'] }, { k: 'separador', titulo: 'Separador', ancho: 3, mayus: false }, { k: 'encabezado', titulo: 'Encabezado', tipo: 'check' }, { k: 'observaciones', titulo: 'Observaciones', ancho: 26, mayus: false }, { k: 'activo', titulo: 'Activo', tipo: 'check' }],
    nuevo: (f) => ({ codigo: sigCod(f), banco: 'NUEVO BANCO' }) });

  window.PANTALLAS['nom-motivos'] = (cont) => grilla(cont, { titulo: 'Motivos de baja y ausencia', icono: 'ti-tags', tabla: 'nom_motivos', grupo: 'Nóminas, Planillas y RRHH · Catálogos', leer: async (ctx) => { const r = await ctx.sb.from('nom_motivos').select('*').eq('localidad_id', ctx.sel.loc).order('tipo').order('codigo'); if (r.error) throw r.error; return r.data || []; }, antes: asegurar,
    ayuda: 'Motivos de baja (renuncia, despido, fin de contrato…) y de ausencia (permisos con o sin goce). «Indemniza» marca los motivos que pagan indemnización (despido injustificado, Código de Trabajo art. 82).',
    kpis: (f) => [['Motivos de baja', f.filter((x) => x.tipo === 'BAJA').length], ['Motivos de ausencia', f.filter((x) => x.tipo === 'AUSENCIA').length]],
    campos: [{ k: 'tipo', titulo: 'Tipo', opciones: ['BAJA', 'AUSENCIA'] }, { k: 'codigo', titulo: 'Código', ancho: 6 }, { k: 'nombre', titulo: 'Nombre', ancho: 30 }, { k: 'indemniza', titulo: 'Indemniza', tipo: 'check' }, { k: 'con_goce', titulo: 'Con goce', tipo: 'check' }, { k: 'base_legal', titulo: 'Base legal', ancho: 26, mayus: false }, { k: 'activo', titulo: 'Activo', tipo: 'check' }],
    nuevo: (f) => ({ tipo: 'BAJA', codigo: libre('M', f.map((x) => x.codigo)), nombre: 'NUEVO MOTIVO' }) });

  // ===================== Parámetros Nóminas (script 404) =====================
  const AVISO404 = 'Falta ejecutar en Supabase el script 404_nominas_parametros.sql (Parámetros Nóminas).';
  const falta404 = (e) => { if (/nom_(tipos_planilla|tipos_prestamo|operaciones_liquidacion)|calculo|basico/.test(e?.message || '')) throw new Error(AVISO404); throw e; };
  const deLoc404 = (tabla, orden = 'codigo') => async (ctx) => { const r = await ctx.sb.from(tabla).select('*').eq('localidad_id', ctx.sel.loc).order(orden); if (r.error) falta404(r.error); return r.data || []; };
  const asegurar404 = (tabla) => async (ctx) => { const r = await ctx.sb.from(tabla).select('id').eq('localidad_id', ctx.sel.loc).limit(1); if (r.error) falta404(r.error); if (!r.data.length) await ctx.sb.rpc('nom_asegurar_catalogos_4', { p_localidad: ctx.sel.loc }); };
  const cuenta = { k: 'cuenta_codigo', titulo: 'Cuenta contable', ancho: 12 };
  const activo = { k: 'activo', titulo: 'Activo', tipo: 'check' };

  // Operaciones por nómina (script 407): descuentos y bonificaciones que entran en el cálculo de cada tipo de planilla.
  const OPN = {
    ok: true, tab: 'DESCUENTO', conceptos: [],
    async html(ctx, tp, ed) {
      const sb = ctx.sb;
      const [o, c] = await Promise.all([sb.from('nom_tipo_planilla_operaciones').select('*').eq('tipo_planilla_id', tp.id), sb.from('nom_conceptos').select('*').eq('localidad_id', ctx.sel.loc).order('codigo')]);
      OPN.ok = !o.error && 'factor' in tp;
      if (!OPN.ok) return `<section class="op-nom"><p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Falta ejecutar en Supabase el script 407_nominas_operaciones_por_planilla.sql (operaciones por nómina).</p></section>`;
      OPN.conceptos = c.data || [];
      const cpt = (id) => OPN.conceptos.find((x) => x.id === id) || {};
      const ops = (o.data || []).map((x) => ({ ...x, c: cpt(x.concepto_id) }));
      const de = (t) => ops.filter((x) => x.c.tipo === t).sort((a, b) => String(a.c.codigo).localeCompare(String(b.c.codigo), 'es', { numeric: true }));
      const lista = de(OPN.tab), usados = new Set(ops.map((x) => x.concepto_id));
      const libres = OPN.conceptos.filter((x) => x.tipo === OPN.tab && x.activo !== false && !usados.has(x.id));
      const dis = ed ? '' : 'disabled';
      const nombreTab = OPN.tab === 'DESCUENTO' ? 'descuento' : 'bonificación';
      return `<section class="op-nom">
        <header><h3><i class="ti ti-list-details" aria-hidden="true"></i> Operaciones por nómina <small>${esc(tp.codigo)} · ${esc(tp.nombre)}</small></h3>
          <p><i class="ti ti-info-circle" aria-hidden="true"></i> Agrega los descuentos y bonificaciones de este tipo de planilla para que se incluyan en sus cálculos. Porcentaje sobre el salario del período, o un valor fijo.</p></header>
        <div class="op-tabs" role="tablist">${[['DESCUENTO', 'Descuentos', 'ti-receipt-2'], ['INGRESO', 'Bonificaciones', 'ti-gift']].map(([k, t, i]) => `<button type="button" role="tab" class="${OPN.tab === k ? 'activo' : ''}" data-op-tab="${k}"><i class="ti ${i}" aria-hidden="true"></i> ${t} <small>${de(k).length}</small></button>`).join('')}</div>
        <div class="pc-lineas"><table><thead><tr><th class="num">Tipo</th><th>Descripción</th><th class="num">Porcentaje %</th><th class="num">Valor Q</th><th>Activo</th>${ed ? '<th></th>' : ''}</tr></thead>
          <tbody>${lista.map((x) => `<tr data-op="${x.id}"><td class="num fuerte">${esc(x.c.codigo || '')}</td><td>${esc(x.c.nombre || '')}${x.c.basico ? ' <span class="pc-tipo">básico</span>' : ''}</td>
            <td><input type="number" step="any" min="0" max="100" class="num" data-op-k="porcentaje" value="${num(x.porcentaje) ? num(x.porcentaje) : ''}" placeholder="0" ${dis}></td>
            <td><input type="number" step="any" min="0" class="num" data-op-k="valor" value="${num(x.valor) ? num(x.valor).toFixed(2) : ''}" placeholder="0.00" ${dis}></td>
            <td><input type="checkbox" data-op-k="activo" ${x.activo ? 'checked' : ''} ${dis}></td>
            ${ed ? '<td><button type="button" class="icono-boton rp-peligro" data-op-quitar title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button></td>' : ''}</tr>`).join('') || `<tr><td colspan="6" class="tk-vacio">Sin ${OPN.tab === 'DESCUENTO' ? 'descuentos' : 'bonificaciones'} en este tipo de planilla.</td></tr>`}</tbody></table></div>
        ${ed ? `<div class="op-agregar"><label class="campo"><span>Agregar ${nombreTab}</span><select data-op-agregar ${libres.length ? '' : 'disabled'}><option value="">${libres.length ? 'Elige…' : 'No hay más en el catálogo'}</option>${libres.map((x) => `<option value="${x.id}">${esc(x.codigo)} · ${esc(x.nombre)}</option>`).join('')}</select></label>
          <button type="button" class="boton secundario-sm" data-op-todos ${libres.length ? '' : 'disabled'}><i class="ti ti-playlist-add" aria-hidden="true"></i> Agregar todos</button>
          <a class="rp-enlace" href="#/nominas/${OPN.tab === 'DESCUENTO' ? 'nom-tipos-descuento' : 'nom-tipos-bonificacion'}">Catálogo de tipos de ${OPN.tab === 'DESCUENTO' ? 'descuentos' : 'bonificaciones'}</a></div>` : ''}
      </section>`;
    },
    async evento(ctx, ev, tp, refrescar) {
      if (!tp) return;
      const sb = ctx.sb, t = ev.target;
      const sug = (c) => (c.calculo === 'PORCENTAJE' ? { porcentaje: num(c.valor) } : { valor: num(c.valor) });
      const nueva = (c) => ({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, tipo_planilla_id: tp.id, concepto_id: c.id, activo: true, ...sug(c) });
      if (ev.type === 'click') {
        const tb = t.closest('[data-op-tab]'); if (tb) { OPN.tab = tb.dataset.opTab; return refrescar(); }
        if (t.closest('[data-op-todos]')) {
          const r = await sb.from('nom_tipo_planilla_operaciones').select('concepto_id').eq('tipo_planilla_id', tp.id);
          const usados = new Set((r.data || []).map((x) => x.concepto_id));
          const nuevos = OPN.conceptos.filter((c) => c.tipo === OPN.tab && c.activo !== false && !usados.has(c.id)).map(nueva);
          if (nuevos.length) { const { error } = await sb.from('nom_tipo_planilla_operaciones').insert(nuevos); if (error) window.FIN.aviso(err(error)); }
          return refrescar();
        }
        const q = t.closest('[data-op-quitar]');
        if (q) { if (!confirm('¿Quitar la operación de este tipo de planilla?')) return; const { error } = await sb.from('nom_tipo_planilla_operaciones').delete().eq('id', Number(q.closest('tr').dataset.op)); if (error) window.FIN.aviso(err(error)); return refrescar(); }
        return;
      }
      if (t.matches('[data-op-agregar]') && t.value) {
        const c = OPN.conceptos.find((x) => x.id === Number(t.value));
        const { error } = await sb.from('nom_tipo_planilla_operaciones').insert(nueva(c));
        if (error) window.FIN.aviso(/unique|duplicate/i.test(error.message) ? 'Ya está agregado' : err(error));
        return refrescar();
      }
      const k = t.dataset.opK; if (!k) return;
      const v = k === 'activo' ? t.checked : num(t.value);
      if (k === 'porcentaje' && (v < 0 || v > 100)) { window.FIN.aviso('El porcentaje va de 0 a 100'); return refrescar(); }
      if (k === 'valor' && v < 0) { window.FIN.aviso('El valor no puede ser negativo'); return refrescar(); }
      const { error } = await sb.from('nom_tipo_planilla_operaciones').update({ [k]: v }).eq('id', Number(t.closest('tr').dataset.op));
      if (error) { window.FIN.aviso(err(error)); return refrescar(); }
      if (k === 'valor') t.value = v ? v.toFixed(2) : '';
    }
  };
  window.PANTALLAS['nom-tipos-planilla'] = (cont) => grilla(cont, { titulo: 'Tipos de planillas', icono: 'ti-file-spreadsheet', tabla: 'nom_tipos_planilla', grupo: 'Nóminas, Planillas y RRHH · Parámetros', leer: async (ctx) => { const r = await deLoc404('nom_tipos_planilla')(ctx); OPN.ok = !r.length || 'factor' in r[0]; return r; }, antes: asegurar404('nom_tipos_planilla'),
    ayuda: 'Planillas que maneja la empresa: ordinaria mensual o quincenal, Bono 14, aguinaldo, liquidación, extraordinarias y comisiones. Cada tipo indica si calcula IGSS e ISR, si incluye la bonificación incentivo y los descuentos, y si genera la partida contable. Elige un tipo para ver sus «Operaciones por nómina»: la planilla ordinaria toma el tipo ORDINARIA activo de su frecuencia (mensual o quincenal, el de menor código) y aplica sus operaciones a todos los empleados; si la ficha de un empleado ya tiene ese descuento o bonificación, manda la ficha.',
    kpis: (f) => [['Tipos', f.length], ['Ordinarias', f.filter((x) => x.clase === 'ORDINARIA').length, 'ec-fin'], ['Generan partida', f.filter((x) => x.genera_partida).length]],
    get campos() { return [{ k: 'codigo', titulo: 'Código', tipo: 'numero' }, { k: 'nombre', titulo: 'Nombre', ancho: 28 }, { k: 'clase', titulo: 'Clase', opciones: ['ORDINARIA', 'BONO 14', 'AGUINALDO', 'LIQUIDACIÓN', 'EXTRAORDINARIA', 'COMISIONES'] }, { k: 'frecuencia', titulo: 'Frecuencia', opciones: ['MENSUAL', 'QUINCENAL', 'SEMANAL', 'ÚNICA'] },
      ...(OPN.ok ? [{ k: 'factor', titulo: 'Factor', tipo: 'numero', dec: 2, ancho: 7 }, { k: 'dias_minimo', titulo: 'Días mínimo', tipo: 'numero', ancho: 6 }] : []),
      { k: 'calcula_igss', titulo: 'IGSS', tipo: 'check' }, { k: 'calcula_isr', titulo: 'ISR', tipo: 'check' }, { k: 'incluye_bonificacion', titulo: 'Bonif. incentivo', tipo: 'check' }, { k: 'incluye_descuentos', titulo: 'Descuentos', tipo: 'check' }, { k: 'genera_partida', titulo: 'Partida', tipo: 'check' }, cuenta, activo]; },
    validar: (x, k) => (x.clase === 'ORDINARIA' && x.frecuencia === 'ÚNICA' ? 'Una planilla ordinaria es mensual, quincenal o semanal' : k === 'factor' && (num(x.factor) <= 0 || num(x.factor) > 12) ? 'El factor va de 0.01 a 12 (quincenal 0.50, mensual 1.00)' : k === 'dias_minimo' && (num(x.dias_minimo) < 0 || num(x.dias_minimo) > 31) ? 'Los días mínimos van de 0 a 31' : null),
    detalle: OPN,
    nuevo: (f) => ({ codigo: sigCod(f), nombre: 'NUEVA PLANILLA', clase: 'EXTRAORDINARIA', frecuencia: 'ÚNICA' }) });

  // Tipos de descuentos y de bonificaciones: los conceptos de nómina de cada clase.
  // El código del concepto es único en la empresa para descuentos y bonificaciones juntos.
  let codConceptos = [];
  const conceptos = (tipo) => async (ctx) => { const t = await ctx.sb.from('nom_conceptos').select('codigo').eq('localidad_id', ctx.sel.loc); codConceptos = (t.data || []).map((x) => x.codigo); const r = await ctx.sb.from('nom_conceptos').select('*').eq('localidad_id', ctx.sel.loc).eq('tipo', tipo).order('codigo'); if (r.error) falta404(r.error); if (r.data.length && !('calculo' in r.data[0])) throw new Error(AVISO404); return r.data || []; };
  const camposConcepto = (pre) => [{ k: 'codigo', titulo: 'Código', ancho: 6 }, { k: 'nombre', titulo: 'Nombre', ancho: 28 }, { k: 'calculo', titulo: 'Cálculo', opciones: ['MONTO', 'PORCENTAJE'] }, { k: 'valor', titulo: 'Valor sugerido', tipo: 'numero' },
    { k: 'basico', titulo: 'Básico', tipo: 'check' }, { k: 'afecto_igss', titulo: 'Afecto IGSS', tipo: 'check' }, { k: 'afecto_isr', titulo: 'Afecto ISR', tipo: 'check' }, { k: 'afecto_prestaciones', titulo: 'Afecto prestaciones', tipo: 'check' }, cuenta, activo];
  const valConcepto = (x) => (num(x.valor) < 0 ? 'El valor no puede ser negativo' : x.calculo === 'PORCENTAJE' && num(x.valor) > 100 ? 'El porcentaje va de 0 a 100' : null);
  const kpiConcepto = (f) => [['Tipos', f.length], ['Básicos', f.filter((x) => x.basico).length, 'ec-fin'], ['Por porcentaje', f.filter((x) => x.calculo === 'PORCENTAJE').length]];
  window.PANTALLAS['nom-tipos-descuento'] = (cont) => grilla(cont, { titulo: 'Tipos de descuentos', icono: 'ti-receipt-2', tabla: 'nom_conceptos', grupo: 'Nóminas, Planillas y RRHH · Parámetros', leer: conceptos('DESCUENTO'),
    ayuda: 'Descuentos que se asignan a los empleados (seguro médico, embargos judiciales, cuota sindical, otros). «Cálculo» indica si el valor sugerido es un monto mensual o un porcentaje del salario; se propone al asignarlo en la ficha del empleado. «Básico» lo marca como descuento habitual. El IGSS y el ISR se calculan solos y no van aquí.',
    kpis: kpiConcepto, campos: camposConcepto(), validar: valConcepto,
    nuevo: (f) => ({ codigo: libre('D', [...codConceptos, ...f.map((x) => x.codigo)]), nombre: 'NUEVO DESCUENTO', tipo: 'DESCUENTO', calculo: 'MONTO', afecto_igss: false, afecto_isr: false, afecto_prestaciones: false }) });
  window.PANTALLAS['nom-tipos-bonificacion'] = (cont) => grilla(cont, { titulo: 'Tipos de bonificaciones', icono: 'ti-gift', tabla: 'nom_conceptos', grupo: 'Nóminas, Planillas y RRHH · Parámetros', leer: conceptos('INGRESO'),
    ayuda: 'Bonificaciones e ingresos adicionales (comisiones, bonos por productividad, viáticos, horas extra pactadas). Marca si son afectos a IGSS, ISR y prestaciones; la bonificación incentivo del Decreto 37-2001 no es afecta y se toma de la ficha del empleado.',
    kpis: kpiConcepto, campos: camposConcepto(), validar: valConcepto,
    nuevo: (f) => ({ codigo: libre('B', [...codConceptos, ...f.map((x) => x.codigo)]), nombre: 'NUEVA BONIFICACIÓN', tipo: 'INGRESO', calculo: 'MONTO', afecto_igss: true, afecto_isr: true, afecto_prestaciones: true }) });

  window.PANTALLAS['nom-tipos-prestamo'] = (cont) => grilla(cont, { titulo: 'Tipos de préstamos', icono: 'ti-cash-banknote', tabla: 'nom_tipos_prestamo', grupo: 'Nóminas, Planillas y RRHH · Parámetros', leer: deLoc404('nom_tipos_prestamo'), antes: asegurar404('nom_tipos_prestamo'),
    ayuda: 'Préstamos y anticipos que la empresa concede al personal. Define la tasa de interés anual, el número máximo de cuotas y el monto máximo como porcentaje del salario. Las cuotas se descuentan en la planilla ordinaria hasta saldar el préstamo.',
    kpis: (f) => [['Tipos', f.length], ['Préstamos', f.filter((x) => x.clase === 'PRÉSTAMO').length, 'ec-fin'], ['Anticipos', f.filter((x) => x.clase === 'ANTICIPO').length]],
    campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero' }, { k: 'nombre', titulo: 'Nombre', ancho: 26 }, { k: 'clase', titulo: 'Clase', opciones: ['PRÉSTAMO', 'ANTICIPO'] }, { k: 'tasa_interes', titulo: 'Interés anual %', tipo: 'numero' }, { k: 'cuotas_maximas', titulo: 'Cuotas máx.', tipo: 'numero' },
      { k: 'porcentaje_maximo', titulo: 'Máximo % del salario', tipo: 'numero' }, { k: 'requiere_autorizacion', titulo: 'Requiere autorización', tipo: 'check' }, cuenta, { k: 'descripcion', titulo: 'Descripción', ancho: 22, mayus: false }, activo],
    validar: (x) => {
      if (num(x.tasa_interes) < 0 || num(x.tasa_interes) > 100) return 'La tasa de interés va de 0 a 100 %';
      if (num(x.cuotas_maximas) < 1 || num(x.cuotas_maximas) > 120) return 'Las cuotas van de 1 a 120';
      if (num(x.porcentaje_maximo) <= 0) return 'El máximo debe ser mayor que cero';
      return x.clase === 'ANTICIPO' && num(x.cuotas_maximas) > 1 ? { cuotas_maximas: 1 } : null;
    },
    nuevo: (f) => ({ codigo: sigCod(f), nombre: 'NUEVO PRÉSTAMO', clase: 'PRÉSTAMO' }) });

  window.PANTALLAS['nom-operaciones-liquidacion'] = (cont) => grilla(cont, { titulo: 'Operaciones para liquidaciones', icono: 'ti-file-certificate', tabla: 'nom_operaciones_liquidacion', grupo: 'Nóminas, Planillas y RRHH · Parámetros', leer: deLoc404('nom_operaciones_liquidacion', 'orden'), antes: asegurar404('nom_operaciones_liquidacion'),
    ayuda: 'Rubros que integran la liquidación laboral, en el orden en que se presentan. Marca en qué casos aplica cada uno: la indemnización solo procede por despido injustificado (Código de Trabajo art. 82); aguinaldo, Bono 14 y vacaciones proporcionales se pagan en todos los casos.',
    kpis: (f) => [['Ingresos', f.filter((x) => x.clase === 'INGRESO').length, 'ec-fin'], ['Descuentos', f.filter((x) => x.clase === 'DESCUENTO').length]],
    clase: (x) => (x.clase === 'DESCUENTO' ? 'nom-desc' : ''),
    campos: [{ k: 'orden', titulo: 'Orden', tipo: 'numero' }, { k: 'codigo', titulo: 'Código', tipo: 'numero' }, { k: 'nombre', titulo: 'Nombre', ancho: 30 }, { k: 'clase', titulo: 'Clase', opciones: ['INGRESO', 'DESCUENTO'] },
      { k: 'calculo', titulo: 'Cálculo', opciones: ['SALARIO PENDIENTE', 'BONIFICACIÓN PENDIENTE', 'INDEMNIZACIÓN', 'AGUINALDO', 'BONO 14', 'VACACIONES', 'IGSS', 'PRÉSTAMOS', 'OTRO'] },
      { k: 'renuncia', titulo: 'Renuncia', tipo: 'check' }, { k: 'despido_justificado', titulo: 'Despido justificado', tipo: 'check' }, { k: 'despido_injustificado', titulo: 'Despido injustificado', tipo: 'check' }, { k: 'fin_contrato', titulo: 'Fin de contrato', tipo: 'check' },
      { k: 'base_legal', titulo: 'Base legal', ancho: 22, mayus: false }, cuenta, activo],
    validar: (x, k) => (k === 'calculo' ? { clase: ['IGSS', 'PRÉSTAMOS'].includes(x.calculo) ? 'DESCUENTO' : x.calculo === 'OTRO' ? x.clase : 'INGRESO' } : null),
    nuevo: (f) => ({ codigo: sigCod(f), orden: sigCod(f), nombre: 'NUEVA OPERACIÓN', clase: 'INGRESO', calculo: 'OTRO' }) });

  // ===================== Mantenimientos (comunes a todas las empresas) =====================
  const global = async (tabla, orden, asc = false) => { const r = await window.FIN.sb.from(tabla).select('*').order(orden, { ascending: asc }); if (r.error) throw r.error; return r.data || []; };

  window.PANTALLAS['nom-isr-tabla'] = (cont) => grilla(cont, { titulo: 'Tabla de ISR de asalariados', icono: 'ti-receipt-tax', tabla: 'nom_isr_tablas', grupo: 'Nóminas, Planillas y RRHH · Mantenimientos', global: true, leer: () => global('nom_isr_tablas', 'anio'),
    subtitulo: 'Decreto 10-2012, arts. 72 y 73 · común a todas las empresas', quitar: false,
    ayuda: 'Renta imponible = ingresos afectos del año − deducción personal − cuotas IGSS. Impuesto: tasa 1 hasta el límite del tramo y tasa 2 sobre el excedente (más el impuesto fijo del primer tramo). La planilla usa la fila del año; si no existe, usa los parámetros de la empresa.',
    kpis: (f) => { const a = f[0]; if (!a) return [['Años', 0]]; const ej = Math.max(0, 12000 * 12 - num(a.deduccion_personal) - 12000 * 12 * 0.0483); return [['Años', f.length], [`Impuesto fijo del 2.º tramo ${a.anio}`, `Q ${fmt.monto(num(a.limite_tramo) * num(a.tasa_1) / 100)}`], ['Ejemplo: salario Q 12,000', `Q ${fmt.monto(r2(ej * num(a.tasa_1) / 100 / 12))} al mes`, 'ec-fin']]; },
    campos: [{ k: 'anio', titulo: 'Año', fijo: true }, { k: 'deduccion_personal', titulo: 'Deducción personal Q', tipo: 'numero' }, { k: 'limite_tramo', titulo: 'Límite 1.er tramo Q', tipo: 'numero' }, { k: 'tasa_1', titulo: 'Tasa 1 %', tipo: 'numero' }, { k: 'tasa_2', titulo: 'Tasa 2 %', tipo: 'numero' },
      { k: 'fijo', titulo: 'Impuesto fijo 2.º tramo', calc: (x) => fmt.monto(num(x.limite_tramo) * num(x.tasa_1) / 100) }, { k: 'base_legal', titulo: 'Base legal', ancho: 28, mayus: false }, { k: 'activo', titulo: 'Vigente', tipo: 'check' }],
    validar: (x) => (num(x.tasa_1) < 0 || num(x.tasa_1) > 100 || num(x.tasa_2) < 0 || num(x.tasa_2) > 100 ? 'Las tasas van de 0 a 100' : null),
    nuevo: (f) => { const u = f[0]; return { anio: u ? u.anio + 1 : new Date().getFullYear(), deduccion_personal: u?.deduccion_personal ?? 48000, limite_tramo: u?.limite_tramo ?? 300000, tasa_1: u?.tasa_1 ?? 5, tasa_2: u?.tasa_2 ?? 7, base_legal: u?.base_legal || 'Decreto 10-2012, arts. 72 y 73' }; } });

  // ----- Salarios mínimos en línea: Edge Function «salarios-minimos-gt» lee la tabla del Ministerio de Trabajo -----
  let linea = null; // { anio, fuente, consultado, filas, actuales, acuerdo }
  const claveSM = (x) => `${x.actividad}|${x.circunscripcion}`;
  async function consultarLinea(ctx) {
    window.FIN.aviso('Consultando el sitio del Ministerio de Trabajo…');
    const { data, error } = await ctx.sb.functions.invoke('salarios-minimos-gt', { body: {} });
    if (error) {
      let detalle = error.message;
      try { detalle = (await error.context?.json())?.error || detalle; } catch { /* sin cuerpo */ }
      if (error.context?.status === 404 || /Failed to send|not found|404/i.test(detalle)) detalle = 'La función «salarios-minimos-gt» no está instalada en Supabase (Edge Functions › Deploy a new function, con el archivo supabase/functions/salarios-minimos-gt/index.ts).';
      linea = null; return window.FIN.aviso(detalle);
    }
    const r = await ctx.sb.from('nom_salarios_minimos').select('*').eq('anio', data.anio);
    linea = { ...data, actuales: r.data || [], acuerdo: (r.data || []).find((x) => x.acuerdo)?.acuerdo || '' };
  }
  function panelLinea() {
    if (!linea) return '';
    const act = new Map(linea.actuales.map((x) => [claveSM(x), x]));
    const m = (v) => fmt.monto(num(v));
    const filas = linea.filas.map((x) => {
      const a = act.get(claveSM(x)), igual = a && ['salario_diario', 'salario_mensual', 'bonificacion'].every((k) => Math.abs(num(a[k]) - num(x[k])) < 0.005);
      const estado = !a ? '<span class="ok-chip nuevo">Nuevo</span>' : igual ? '<span class="ok-chip igual">Sin cambio</span>' : '<span class="ok-chip cambia">Cambia</span>';
      const antes = (k) => (a && !igual && Math.abs(num(a[k]) - num(x[k])) >= 0.005 ? `<small class="sm-antes">${m(a[k])}</small> ` : '');
      return `<tr><td>${esc(x.actividad)}</td><td>${esc(x.circunscripcion)}</td><td class="num">${esc(x.incremento || '')}</td><td class="num">${antes('salario_diario')}${m(x.salario_diario)}</td><td class="num">${antes('salario_mensual')}${m(x.salario_mensual)}</td><td class="num">${m(x.bonificacion)}</td><td class="num"><b>${m(num(x.salario_mensual) + num(x.bonificacion))}</b></td><td>${estado}</td></tr>`;
    }).join('');
    const cambios = linea.filas.filter((x) => { const a = act.get(claveSM(x)); return !a || ['salario_diario', 'salario_mensual', 'bonificacion'].some((k) => Math.abs(num(a[k]) - num(x[k])) >= 0.005); }).length;
    return `<section class="sm-linea">
      <header><i class="ti ti-cloud-check" aria-hidden="true"></i><div><b>Salarios mínimos ${linea.anio} publicados por el Ministerio de Trabajo</b><small>Consultado el ${fmt.fechaDia(linea.consultado.slice(0, 10))} · <a href="${esc(linea.fuente)}" target="_blank" rel="noopener">${esc(linea.fuente)}</a></small></div>
        <span class="sm-resumen">${cambios ? `${cambios} fila(s) por actualizar` : 'Todo está al día'}</span></header>
      <div class="pc-lineas cx-tabla iv-tabla"><table><thead><tr><th>Actividad</th><th>Circunscripción</th><th class="num">Incremento</th><th class="num">Diario Q</th><th class="num">Mensual Q</th><th class="num">Bonificación Q</th><th class="num">Total mensual Q</th><th>Estado</th></tr></thead><tbody>${filas}</tbody></table></div>
      <footer><label class="campo"><span>Acuerdo Gubernativo</span><input data-acuerdo-linea value="${esc(linea.acuerdo)}" placeholder="Ej.: AG 256-2025 (vigente 01/01/${linea.anio})"></label>
        <p>Al aplicar, estos montos quedan como vigentes para ${linea.anio} y los de años anteriores se marcan no vigentes. Revisa el número del acuerdo en el Diario de Centro América.</p>
        <div class="sm-botones"><button type="button" class="boton secundario-sm" data-accion="cancelar-linea">Cancelar</button><button type="button" class="boton primario-sm" data-accion="aplicar-linea" ${cambios || linea.acuerdo !== (linea.actuales.find((x) => x.acuerdo)?.acuerdo || '') ? '' : 'disabled'}><i class="ti ti-check" aria-hidden="true"></i> Aplicar ${linea.anio}</button></div></footer>
    </section>`;
  }
  async function aplicarLinea(ctx, f) {
    if (!linea) return;
    const acuerdo = (document.querySelector('[data-acuerdo-linea]')?.value || '').trim() || `MINTRAB ${linea.anio} (consultado ${fmt.fechaDia(linea.consultado.slice(0, 10))})`;
    if (!confirm(`¿Actualizar los salarios mínimos de ${linea.anio} con la tabla del Ministerio de Trabajo? Aplica a todas las empresas.`)) return;
    const filas = linea.filas.map((x) => ({ anio: linea.anio, actividad: x.actividad, circunscripcion: x.circunscripcion, salario_diario: x.salario_diario, salario_mensual: x.salario_mensual, bonificacion: x.bonificacion, acuerdo, activo: true }));
    const { error } = await ctx.sb.from('nom_salarios_minimos').upsert(filas, { onConflict: 'anio,actividad,circunscripcion' });
    if (error) return window.FIN.aviso(err(error));
    await ctx.sb.from('nom_salarios_minimos').update({ activo: false }).lt('anio', linea.anio).eq('activo', true);
    window.FIN.aviso(`Salarios mínimos ${linea.anio} actualizados`);
    f.anio = linea.anio; linea = null;
  }
  window.PANTALLAS['nom-salarios-minimos'] = (cont) => grilla(cont, { titulo: 'Salarios mínimos', icono: 'ti-coin', tabla: 'nom_salarios_minimos', grupo: 'Nóminas, Planillas y RRHH · Mantenimientos', global: true, porAnio: true,
    leer: async (ctx, f) => { const r = await ctx.sb.from('nom_salarios_minimos').select('*').eq('anio', f.anio).order('actividad').order('circunscripcion'); if (r.error) throw r.error; return r.data || []; },
    subtitulo: 'Acuerdo Gubernativo de salarios mínimos · común a todas las empresas',
    ayuda: 'Escribe los salarios mínimos del Acuerdo Gubernativo vigente de cada año, por actividad y circunscripción económica. El mensual se calcula como diario × 365 ÷ 12 si lo dejas en cero. La ficha del empleado avisa si su salario queda abajo del mínimo (Parámetros › salario mínimo).',
    kpis: (f, x) => [['Año', x.anio], ['Registros', f.length], ['Mayor mínimo mensual', `Q ${fmt.monto(Math.max(0, ...f.map((y) => num(y.salario_mensual))))}`, 'ec-fin']],
    vacio: 'Sin salarios mínimos para el año: presiona «Actualizar en línea» o agrega una fila por actividad con «Nuevo».',
    extra: '<button type="button" class="boton secundario-sm" data-accion="en-linea"><i class="ti ti-cloud-download" aria-hidden="true"></i> Actualizar en línea</button>',
    panel: () => panelLinea(),
    acciones: {
      async 'en-linea'(ctx) { await consultarLinea(ctx); },
      async 'aplicar-linea'(ctx, f) { await aplicarLinea(ctx, f); },
      async 'cancelar-linea'() { linea = null; }
    },
    campos: [{ k: 'actividad', titulo: 'Actividad', opciones: ['NO AGRÍCOLA', 'AGRÍCOLA', 'EXPORTADORA Y DE MAQUILA'] }, { k: 'circunscripcion', titulo: 'Circunscripción', opciones: ['CIRCUNSCRIPCIÓN 1', 'CIRCUNSCRIPCIÓN 2'] }, { k: 'salario_diario', titulo: 'Diario Q', tipo: 'numero', dec: 2, ancho: 10 }, { k: 'salario_mensual', titulo: 'Mensual Q', tipo: 'numero', dec: 2, ancho: 12 },
      { k: 'bonificacion', titulo: 'Bonificación Q', tipo: 'numero', dec: 2, ancho: 10 }, { k: 'total', titulo: 'Total mensual Q', calc: (x) => fmt.monto(num(x.salario_mensual) + num(x.bonificacion)) }, { k: 'acuerdo', titulo: 'Acuerdo Gubernativo', ancho: 34, mayus: false }, { k: 'activo', titulo: 'Vigente', tipo: 'check' }],
    validar: (x, k) => (k === 'salario_diario' && !num(x.salario_mensual) ? { salario_mensual: r2(num(x.salario_diario) * 365 / 12) } : null), repintar: true,
    nuevo: (f, x) => { const usadas = new Set(f.map((y) => `${y.actividad}|${y.circunscripcion}`)); const op = ['NO AGRÍCOLA', 'AGRÍCOLA', 'EXPORTADORA Y DE MAQUILA'].flatMap((a) => ['CIRCUNSCRIPCIÓN 1', 'CIRCUNSCRIPCIÓN 2'].map((c) => [a, c])).find(([a, c]) => !usadas.has(`${a}|${c}`)); if (!op) { window.FIN.aviso('Ya están todas las actividades y circunscripciones del año'); return null; } return { anio: x.anio, actividad: op[0], circunscripcion: op[1], bonificacion: 250 }; } });

  // Domingo de Pascua (algoritmo de Meeus/Jones/Butcher) para la Semana Santa.
  function pascua(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mes - 1, dia, 12);
  }
  const iso = (d) => d.toLocaleDateString('en-CA');
  // Decreto 19-2018: el 30 de junio se goza en lunes; si cae martes o miércoles, el lunes anterior; de jueves a
  // domingo, el lunes siguiente. El 1 de mayo y el 20 de octubre no se trasladan (Corte de Constitucionalidad).
  function ejercito(y) { const d = new Date(y, 5, 30, 12), w = d.getDay(); d.setDate(d.getDate() + (w === 1 ? 0 : w === 2 || w === 3 ? 1 - w : (8 - w) % 7)); return iso(d); }
  function asuetosNacionales(y) {
    const p = pascua(y), dd = (n) => { const x = new Date(p); x.setDate(x.getDate() + n); return iso(x); };
    return [[`${y}-01-01`, 'AÑO NUEVO', false], [dd(-3), 'JUEVES SANTO', false], [dd(-2), 'VIERNES SANTO', false], [dd(-1), 'SÁBADO SANTO', false], [`${y}-05-01`, 'DÍA DEL TRABAJO', false],
      [ejercito(y), 'DÍA DEL EJÉRCITO (30 DE JUNIO, DECRETO 19-2018)', false], [`${y}-09-15`, 'DÍA DE LA INDEPENDENCIA', false], [`${y}-10-20`, 'REVOLUCIÓN DE 1944', false], [`${y}-11-01`, 'DÍA DE TODOS LOS SANTOS', false],
      [`${y}-12-24`, 'NOCHEBUENA (MEDIO DÍA)', true], [`${y}-12-25`, 'NAVIDAD', false], [`${y}-12-31`, 'FIN DE AÑO (MEDIO DÍA)', true]];
  }
  const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'].map((d) => window.IDIOMA?.dia?.(d, d) ?? d);
  window.PANTALLAS['nom-asuetos'] = (cont) => grilla(cont, { titulo: 'Días de asueto', icono: 'ti-calendar-event', tabla: 'nom_asuetos', grupo: 'Nóminas, Planillas y RRHH · Mantenimientos', global: true, porAnio: true,
    leer: async (ctx, f) => { const r = await ctx.sb.from('nom_asuetos').select('*').gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`).order('fecha'); if (r.error) throw r.error; return (r.data || []).filter((x) => !x.localidad_id || x.localidad_id === ctx.sel.loc); },
    subtitulo: 'Código de Trabajo art. 127',
    extra: '<button type="button" class="boton secundario-sm" data-accion="generar"><i class="ti ti-calendar-plus" aria-hidden="true"></i> Generar asuetos nacionales</button>',
    acciones: {
      async generar(ctx, f, filas) {
        const ya = new Set(filas.filter((x) => !x.localidad_id).map((x) => x.fecha));
        const nuevos = asuetosNacionales(f.anio).filter(([d]) => !ya.has(d)).map(([fecha, nombre, medio]) => ({ fecha, nombre, medio_dia: medio, tipo: 'NACIONAL' }));
        if (!nuevos.length) return window.FIN.aviso(`Los asuetos nacionales de ${f.anio} ya están registrados`);
        const { error } = await ctx.sb.from('nom_asuetos').insert(nuevos);
        window.FIN.aviso(error ? err(error) : `${nuevos.length} asueto(s) nacionales de ${f.anio} agregados`);
      }
    },
    ayuda: 'Asuetos con goce de salario del art. 127 del Código de Trabajo (la Semana Santa se calcula sola cada año). Agrega con «Nuevo» la fiesta del municipio de la empresa (tipo LOCAL). Las horas trabajadas en asueto se registran en Novedades como «HORAS ASUETO» y se pagan al doble (art. 128).',
    kpis: (f, x) => [['Año', x.anio], ['Asuetos', f.length], ['Días completos', f.filter((y) => !y.medio_dia).length + f.filter((y) => y.medio_dia).length / 2, 'ec-fin'], ['En día hábil', f.filter((y) => { const d = new Date(`${y.fecha}T12:00:00`).getDay(); return d > 0 && d < 6; }).length]],
    vacio: 'Sin asuetos para el año: presiona «Generar asuetos nacionales».',
    campos: [{ k: 'fecha', titulo: 'Fecha', tipo: 'fecha' }, { k: 'dia', titulo: 'Día', calc: (x) => DIA[new Date(`${x.fecha}T12:00:00`).getDay()] }, { k: 'nombre', titulo: 'Asueto', ancho: 30 }, { k: 'tipo', titulo: 'Tipo', opciones: ['NACIONAL', 'LOCAL', 'EMPRESA'] }, { k: 'medio_dia', titulo: 'Medio día', tipo: 'check' }, { k: 'activo', titulo: 'Vigente', tipo: 'check' }],
    validar: (x, k) => (k === 'tipo' && x.tipo !== 'NACIONAL' ? { localidad_id: window.BANCOS.seleccion?.loc || null } : k === 'tipo' ? { localidad_id: null } : null), repintar: true,
    nuevo: (f, x) => ({ fecha: `${x.anio}-08-15`, nombre: 'FIESTA LOCAL', tipo: 'LOCAL', localidad_id: window.BANCOS.seleccion?.loc || null }) });

  window.PANTALLAS['nom-cuotas-igss'] = (cont) => grilla(cont, { titulo: 'Cuotas IGSS, INTECAP e IRTRA', icono: 'ti-percentage', tabla: 'nom_cuotas_igss', grupo: 'Nóminas, Planillas y RRHH · Mantenimientos', global: true, leer: () => global('nom_cuotas_igss', 'vigente_desde'),
    subtitulo: 'Común a todas las empresas', quitar: false,
    ayuda: 'Cuotas sobre el salario afecto: laboral (la paga el trabajador) y patronal (IGSS + INTECAP + IRTRA, las paga la empresa). La planilla usa la fila vigente más reciente para el período; si no hay, usa los parámetros de la empresa. Agrega una fila nueva con su fecha si cambian las cuotas.',
    kpis: (f) => { const a = f[0]; return a ? [['Laboral vigente', `${num(a.laboral)} %`], ['Patronal total vigente', `${r2(num(a.igss_patronal) + num(a.intecap) + num(a.irtra))} %`, 'ec-fin'], ['Vigente desde', fmt.fechaDia(a.vigente_desde)]] : [['Registros', 0]]; },
    campos: [{ k: 'vigente_desde', titulo: 'Vigente desde', tipo: 'fecha' }, { k: 'tipo_patrono', titulo: 'Tipo de patrono', ancho: 10 }, { k: 'laboral', titulo: 'Laboral %', tipo: 'numero' }, { k: 'igss_patronal', titulo: 'IGSS patronal %', tipo: 'numero' }, { k: 'intecap', titulo: 'INTECAP %', tipo: 'numero' }, { k: 'irtra', titulo: 'IRTRA %', tipo: 'numero' },
      { k: 'total', titulo: 'Patronal total', calc: (x) => `${r2(num(x.igss_patronal) + num(x.intecap) + num(x.irtra))} %` }, { k: 'base_legal', titulo: 'Base legal', ancho: 30, mayus: false }, { k: 'activo', titulo: 'Vigente', tipo: 'check' }],
    nuevo: (f) => { const u = f[0] || {}; return { vigente_desde: fmt.hoy(), tipo_patrono: 'GENERAL', laboral: u.laboral ?? 4.83, igss_patronal: u.igss_patronal ?? 10.67, intecap: u.intecap ?? 1, irtra: u.irtra ?? 1, base_legal: u.base_legal || null }; } });

  window.NOM.asuetosNacionales = asuetosNacionales;
  window.NOM.grilla = grilla;
  void MES;
  // Accesos del grupo Parámetros Nóminas a pantallas que ya existen.
  window.PANTALLAS['nom-cargos'] = (cont, m, x) => window.PANTALLAS['nom-puestos'](cont, m, x);
  window.PANTALLAS['nom-feriados'] = (cont, m, x) => window.PANTALLAS['nom-asuetos'](cont, m, x);
})();
