// Nóminas · Registros nuevos (script 400): acciones de personal, suspensiones IGSS y licencias, embargos judiciales.
// Lista a la izquierda y ficha a la derecha, como Activos fijos.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  const N = window.NOM;
  const { num, r2, q, sum, col, kpi, botonesExp, exportar, empresaDe, nombre, dias, marca, baseNomina, deptoTxt, dm, detEmpleados } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const err = (e) => window.UI.traducirError(e);
  const yo = () => (window.FIN.perfil()?.usuario || window.FIN.perfil()?.nombre || '').toUpperCase();
  const falta = (ctx, e) => { ctx.pDet.innerHTML = `<p class="vacio">${/nom_(acciones|suspensiones|embargos)|nom_jornadas/.test(e?.message || '') ? 'Falta instalar el script 400 (Nóminas · ampliación) en Supabase.' : esc(err(e))}</p>`; };
  const opt = (xs, v) => xs.map(([a, b]) => `<option value="${esc(String(a))}" ${String(v ?? '') === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('');
  const campo = (l, html, cls = '') => `<label class="campo ${cls}"><span>${l}</span>${html}</label>`;
  const empOpts = (B, v, todos = false) => opt(B.empleados.filter((e) => todos || e.estado !== 'BAJA' || String(e.id) === String(v)).map((e) => [e.id, `${e.codigo} · ${nombre(e)}`]), v);
  const masDias = N.masDias;

  // Estructura común: filtros de fecha, lista y ficha.
  function registro(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep af-pant', grupo: 'Nóminas, Planillas y RRHH · Registros' });
    const { sb } = ctx;
    const h = new Date();
    const f = { desde: `${h.getFullYear()}-01-01`, hasta: `${h.getFullYear()}-12-31`, estado: 'TODOS', buscar: '' };
    const S = { B: null, regs: [], actual: null, nuevo: false };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = S.actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      try {
        S.B = await baseNomina(ctx);
        const r = await sb.from(op.tabla).select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false });
        if (r.error) throw r.error; S.regs = r.data || [];
        if (op.cargar) await op.cargar(ctx, S);
      } catch (e) { return falta(ctx, e); }
      S.actual = S.regs.find((x) => x.id === id) || null;
      ctx.filtros(`${campo('Desde', `<input type="date" name="desde" value="${f.desde}">`)}${campo('Hasta', `<input type="date" name="hasta" value="${f.hasta}">`)}${campo('Estado', `<select name="estado">${opt([['TODOS', 'TODOS'], ...op.estados.map((x) => [x, x])], f.estado)}</select>`)}
        <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar value="${esc(f.buscar)}" placeholder="Empleado o número…"></label>`,
        `${ctx.admin ? `<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> ${op.nuevoTxt}</button>` : ''}${botonesExp}`);
      pintar();
    }
    const emp = (id) => S.B.empleados.find((e) => e.id === id);
    const visibles = () => S.regs.filter((x) => (f.estado === 'TODOS' || x.estado === f.estado) && op.fecha(x) >= f.desde && op.fecha(x) <= f.hasta
      && (!f.buscar || `${x.numero} ${nombre(emp(x.empleado_id))} ${op.texto ? op.texto(x) : ''}`.toLowerCase().includes(f.buscar.toLowerCase())));
    function pintar() {
      const vs = visibles();
      ctx.pDet.innerHTML = `<div class="af-dos"><div class="af-lista"><div class="ec-kpis af-k3">${op.kpis(vs, S).map(([t, v, c, d]) => kpi(t, v, c, d)).join('')}</div>
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th class="num">No.</th><th>Fecha</th><th>Empleado</th><th>Estado</th></tr></thead><tbody>
        ${vs.map((x) => `<tr data-reg="${x.id}" class="${S.actual?.id === x.id ? 'af-sel' : ''}"><td class="num">${x.numero}</td><td>${fmt.fechaDia(op.fecha(x))}</td><td><b>${esc(nombre(emp(x.empleado_id)))}</b><small class="texto-suave">${esc(op.resumen(x, S))}</small></td><td>${marca(x.estado)}</td></tr>`).join('') || `<tr><td colspan="4" class="tk-vacio">${op.vacio}</td></tr>`}
        </tbody></table></div></div>
        <div class="af-ficha">${S.nuevo ? op.form(S, ctx) : S.actual ? op.ver(S.actual, S, ctx) : `<p class="vacio"><i class="ti ${op.icono}" aria-hidden="true"></i><br>Elige un registro de la lista${ctx.admin ? ` o presiona «${op.nuevoTxt}»` : ''}.</p>`}</div></div>`;
      if (op.despues) op.despues(ctx.pDet, S);
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const cfg = () => ({ titulo: op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, `Estado: ${f.estado}`],
      columnas: [col('No.', 'texto', 6), col('Fecha', 'texto', 11), col('Código', 'texto', 8), col('Empleado', 'texto', 32), ...op.columnas.map(([t, tipo, a]) => col(t, tipo, a)), col('Estado', 'texto', 11)],
      filas: visibles().map((x) => { const e = emp(x.empleado_id); return { valores: [String(x.numero), fmt.fechaDia(op.fecha(x)), String(e?.codigo ?? ''), nombre(e), ...op.valores(x, S), x.estado] }; }) });
    cont.addEventListener('change', async (e) => {
      if (e.target.matches('[data-rd]')) { await N.respaldo.atender(e, () => S.regs, () => cargar()); return; }
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(null);
      if (e.target.closest('.bk-filtros') && ['desde', 'hasta', 'estado'].includes(e.target.name)) { f[e.target.name] = e.target.value; return pintar(); }
      if (op.alCambiar && e.target.closest('.af-form')) op.alCambiar(e, ctx.pDet, S);
    });
    cont.addEventListener('input', (e) => { if (e.target.matches('[data-buscar]')) { f.buscar = e.target.value; pintar(); const i = ctx.pFil.querySelector('[data-buscar]'); i?.focus(); i?.setSelectionRange(f.buscar.length, f.buscar.length); } if (op.alCambiar && e.target.closest('.af-form')) op.alCambiar(e, ctx.pDet, S); });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.af-form')) return; e.preventDefault();
      const msg = e.target.querySelector('.modal-error'); msg.textContent = '';
      const v = op.leer(e.target.elements, S);
      if (typeof v === 'string') { msg.textContent = v; return; }
      const numero = Math.max(0, ...S.regs.map((x) => x.numero)) + 1, env = e.target.querySelector('[type=submit]'); if (env) env.disabled = true;
      const r = await sb.from(op.tabla).insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero, ...v }).select('id').single();
      if (r.error) { msg.textContent = err(r.error); if (env) env.disabled = false; return; }
      const extra = op.tras ? await op.tras({ id: r.data.id, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc }, e.target) : '';
      S.nuevo = false; window.FIN.aviso(`${op.singular} ${numero} registrado${extra}`); cargar(r.data.id);
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      if (e.target.closest('.rd-doc')) { await N.respaldo.atender(e, () => S.regs, () => cargar()); return; }
      const tr = e.target.closest('tr[data-reg]'); if (tr) { S.nuevo = false; S.actual = S.regs.find((x) => String(x.id) === tr.dataset.reg); return pintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nuevo') { S.nuevo = true; S.actual = null; return pintar(); }
      if (a === 'cancelar') { S.nuevo = false; return pintar(); }
      if (op.acciones?.[a]) { const ok = await op.acciones[a](S.actual, S, ctx); if (ok !== false) cargar(); }
    });
    iniciar();
  }
  const pie = (cancelar = true) => `<p class="modal-error tk-error" role="alert"></p><div class="pr-nueva-acc">${cancelar ? '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>' : ''}<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Registrar</button></div>`;
  const firmas = (xs) => `<div style="display:grid;grid-template-columns:repeat(${xs.length},1fr);gap:30px;margin-top:60px;text-align:center">${xs.map((x) => `<div style="border-top:1px solid #333;padding-top:4px">${esc(x)}</div>`).join('')}</div>`;

  // ===================== Acciones de personal =====================
  const TIPOS_ACC = ['AUMENTO DE SALARIO', 'CAMBIO DE PUESTO', 'TRASLADO', 'CAMBIO DE JORNADA', 'BAJA', 'REINGRESO', 'CONTRATACIÓN'];
  // Campos que cambia cada tipo de acción.
  const CAMPOS_ACC = {
    'AUMENTO DE SALARIO': ['salario_base', 'bonificacion'], 'CAMBIO DE PUESTO': ['puesto_id', 'departamento_id', 'salario_base'], TRASLADO: ['departamento_id'],
    'CAMBIO DE JORNADA': ['jornada'], BAJA: ['fecha_baja', 'motivo_baja'], REINGRESO: ['fecha_ingreso', 'salario_base', 'puesto_id', 'departamento_id'], 'CONTRATACIÓN': ['fecha_ingreso', 'salario_base', 'bonificacion', 'puesto_id', 'departamento_id', 'jornada']
  };
  const ETQ = { salario_base: 'Salario ordinario', bonificacion: 'Bonificación incentivo', puesto_id: 'Puesto', departamento_id: 'Unidad organizacional', jornada: 'Jornada', fecha_baja: 'Fecha de baja', motivo_baja: 'Motivo de baja', fecha_ingreso: 'Fecha de ingreso', estado: 'Estado' };
  const txtCampo = (B, k, v) => (v == null || v === '' ? '—' : k === 'puesto_id' ? (B.puestos.find((x) => x.id === Number(v))?.nombre || v) : k === 'departamento_id' ? deptoTxt(B, Number(v)) : ['salario_base', 'bonificacion'].includes(k) ? fmt.monto(v) : k.startsWith('fecha') ? fmt.fechaDia(v) : String(v));
  window.PANTALLAS['nom-acciones'] = (cont) => registro(cont, {
    titulo: 'Acciones de personal', icono: 'ti-user-edit', tabla: 'nom_acciones', singular: 'Acción', nuevoTxt: 'Nueva acción', estados: ['PENDIENTE', 'APLICADA', 'ANULADA'], vacio: 'Sin acciones en el período.',
    fecha: (x) => x.fecha_vigencia, texto: (x) => x.tipo, resumen: (x) => x.tipo,
    kpis: (vs, S) => {
      const D = (t, xs) => detEmpleados(S.B, t, xs, [['No.', 'texto', (x) => String(x.numero)], ['Vigente desde', 'texto', (x) => fmt.fechaDia(x.fecha_vigencia)], ['Tipo', 'texto', (x) => x.tipo], ['Cambio', 'texto', (x) => Object.keys(x.despues || {}).map((k) => `${ETQ[k] || k}: ${txtCampo(S.B, k, x.antes?.[k])} → ${txtCampo(S.B, k, x.despues[k])}`).join(' · ')], ['Estado', 'texto', (x) => x.estado]]);
      const pe = vs.filter((x) => x.estado === 'PENDIENTE'), au = vs.filter((x) => x.estado === 'APLICADA' && x.tipo === 'AUMENTO DE SALARIO');
      return [['Acciones', vs.length, '', D('Acciones de personal', vs)], ['Pendientes', pe.length, 'ec-fin', D('Pendientes', pe)], ['Aumentos aplicados', au.length, '', D('Aumentos aplicados', au)]];
    },
    columnas: [['Tipo', 'texto', 20], ['Cambio', 'texto', 50], ['Motivo', 'texto', 28], ['Autorizó', 'texto', 18]],
    valores: (x, S) => [x.tipo, Object.keys(x.despues || {}).map((k) => `${ETQ[k] || k}: ${txtCampo(S.B, k, x.antes?.[k])} → ${txtCampo(S.B, k, x.despues[k])}`).join(' · '), x.motivo || '', x.autorizo || ''],
    form(S) {
      const B = S.B, e0 = B.empleados.find((e) => e.estado !== 'BAJA') || B.empleados[0];
      return `<form class="af-form" novalidate><div class="cl-banda">Nueva acción de personal</div><div class="sat-g af-g3">
        ${campo('Empleado *', `<select name="empleado">${empOpts(B, e0?.id, true)}</select>`)}${campo('Tipo de acción *', `<select name="tipo">${opt(TIPOS_ACC.map((x) => [x, x]), 'AUMENTO DE SALARIO')}</select>`)}${campo('Vigente desde *', `<input type="date" name="fecha_vigencia" value="${fmt.hoy()}">`)}</div>
        <div class="nom-acc-campos"></div>
        <div class="sat-g af-g2">${campo('Motivo', '<input name="motivo" maxlength="200">')}${campo('Autorizó', '<input name="autorizo" maxlength="80">')}</div>
        ${campo('Observaciones', '<input name="observaciones" maxlength="300">', 'af-obs')}
        <p class="af-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> La acción queda PENDIENTE. Al «Aprobar y aplicar» cambia la ficha del empleado; el historial queda para el libro de salarios y el Informe del Empleador.</p>${pie()}</form>`;
    },
    despues(cont, S) { const fm = cont.querySelector('.af-form'); if (fm) camposAccion(fm, S); },
    alCambiar(e, cont, S) { if (['empleado', 'tipo'].includes(e.target.name)) camposAccion(e.target.closest('.af-form'), S); },
    leer(el, S) {
      const e = S.B.empleados.find((x) => String(x.id) === el.empleado.value); if (!e) return 'Elige el empleado.';
      const tipo = el.tipo.value, despues = {}, antes = {};
      for (const k of CAMPOS_ACC[tipo]) {
        const i = el[`n_${k}`]; if (!i) continue;
        let v = i.value.trim();
        if (['salario_base', 'bonificacion'].includes(k)) v = num(v); else if (['puesto_id', 'departamento_id'].includes(k)) v = Number(v) || null; else v = v || null;
        if (String(v ?? '') !== String(e[k] ?? '')) { despues[k] = v; antes[k] = e[k] ?? null; }
      }
      if (tipo === 'REINGRESO') { despues.estado = 'ACTIVO'; antes.estado = e.estado; despues.fecha_baja = null; antes.fecha_baja = e.fecha_baja; }
      if (!Object.keys(despues).length) return 'La acción no cambia ningún dato del empleado.';
      if (tipo === 'AUMENTO DE SALARIO' && despues.salario_base != null && despues.salario_base < num(e.salario_base)) return 'Un aumento no puede bajar el salario (Código de Trabajo art. 20: no se desmejoran las condiciones).';
      if (despues.salario_base != null && num(S.B.par.salario_minimo) && despues.salario_base < num(S.B.par.salario_minimo)) return `El salario queda abajo del mínimo de los parámetros (Q ${fmt.monto(S.B.par.salario_minimo)}).`;
      if (tipo === 'BAJA' && !despues.motivo_baja && !e.motivo_baja) return 'Elige el motivo de la baja.';
      return { empleado_id: e.id, tipo, fecha_vigencia: el.fecha_vigencia.value, antes, despues, motivo: el.motivo.value.trim().toUpperCase() || null, autorizo: el.autorizo.value.trim().toUpperCase() || null, observaciones: el.observaciones.value.trim() || null };
    },
    ver(x, S, ctx) {
      const B = S.B, e = B.empleados.find((y) => y.id === x.empleado_id), ks = Object.keys(x.despues || {});
      const dif = (k) => (['salario_base', 'bonificacion'].includes(k) ? (() => { const a = num(x.antes?.[k]), b = num(x.despues[k]), d = b - a; return `${d >= 0 ? '+' : ''}${fmt.monto(d)}${a ? ` (${(d / a * 100).toFixed(2)} %)` : ''}`; })() : '');
      return `<div class="cl-banda">Acción ${x.numero} · ${esc(x.tipo)} ${marca(x.estado)}</div>
        <div class="af-res"><div><small>Empleado</small><b>${esc(nombre(e))}</b></div><div><small>Vigente desde</small><b>${fmt.fechaDia(x.fecha_vigencia)}</b></div><div><small>Registró</small><b>${esc(x.creado_por_nombre || '—')}</b></div>${x.aplicada_por ? `<div><small>Aplicó</small><b>${esc(x.aplicada_por)}</b></div>` : ''}</div>
        <table class="af-mini"><thead><tr><th>Dato</th><th class="num">Antes</th><th class="num">Después</th><th class="num">Cambio</th></tr></thead><tbody>
        ${ks.map((k) => `<tr><td>${ETQ[k] || k}</td><td class="num">${esc(txtCampo(B, k, x.antes?.[k]))}</td><td class="num"><b>${esc(txtCampo(B, k, x.despues[k]))}</b></td><td class="num">${dif(k)}</td></tr>`).join('')}</tbody></table>
        <div class="af-res" style="margin-top:8px"><div><small>Motivo</small><b>${esc(x.motivo || '—')}</b></div><div><small>Autorizó</small><b>${esc(x.autorizo || '—')}</b></div></div>
        ${x.observaciones ? `<p class="af-nota"><i class="ti ti-notes" aria-hidden="true"></i> ${esc(x.observaciones)}</p>` : ''}${x.motivo_anulacion ? `<p class="af-nota pc-rojo"><i class="ti ti-ban" aria-hidden="true"></i> Anulada: ${esc(x.motivo_anulacion)}</p>` : ''}
        ${x.tipo === 'BAJA' && x.estado === 'APLICADA' && e?.estado !== 'BAJA' ? '<p class="af-nota"><i class="ti ti-user-minus" aria-hidden="true"></i> Falta la liquidación: calcúlala en Procesos › Liquidación laboral. Al pagarla el empleado queda de baja.</p>' : ''}
        <div class="pr-nueva-acc">${ctx.admin && x.estado === 'PENDIENTE' ? '<button type="button" class="boton primario-sm" data-accion="aplicar"><i class="ti ti-check" aria-hidden="true"></i> Aprobar y aplicar</button>' : ''}<button type="button" class="boton secundario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir acción</button>${ctx.admin && x.estado !== 'ANULADA' ? '<button type="button" class="boton secundario-sm" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''}</div>`;
    },
    acciones: {
      async aplicar(x, S, ctx) {
        if (x.fecha_vigencia > fmt.hoy() && !confirm(`La acción es vigente desde el ${fmt.fechaDia(x.fecha_vigencia)}. Si la aplicas ahora, la ficha cambia desde hoy. ¿Continuar?`)) return false;
        if (!confirm(`¿Aprobar y aplicar la acción ${x.numero}? Cambia la ficha del empleado.`)) return false;
        const u = await ctx.sb.from('nom_empleados').update(x.despues).eq('id', x.empleado_id); if (u.error) { window.FIN.aviso(err(u.error)); return false; }
        const { error } = await ctx.sb.from('nom_acciones').update({ estado: 'APLICADA', aplicada_por: yo(), aplicada_en: new Date().toISOString() }).eq('id', x.id);
        window.FIN.aviso(error ? err(error) : `Acción ${x.numero} aplicada`); return true;
      },
      async anular(x, S, ctx) {
        if (x.estado === 'APLICADA') {
          const ult = S.regs.filter((y) => y.empleado_id === x.empleado_id && y.estado === 'APLICADA').sort((a, b) => b.numero - a.numero)[0];
          if (ult?.id !== x.id) { window.FIN.aviso('Solo se anula la última acción aplicada del empleado'); return false; }
        }
        const m = prompt(`Motivo de la anulación de la acción ${x.numero}${x.estado === 'APLICADA' ? ' (la ficha del empleado regresa a los datos anteriores)' : ''}:`); if (!m) return false;
        if (x.estado === 'APLICADA') { const u = await ctx.sb.from('nom_empleados').update(x.antes).eq('id', x.empleado_id); if (u.error) { window.FIN.aviso(err(u.error)); return false; } }
        const { error } = await ctx.sb.from('nom_acciones').update({ estado: 'ANULADA', motivo_anulacion: m.trim().toUpperCase() }).eq('id', x.id);
        window.FIN.aviso(error ? err(error) : `Acción ${x.numero} anulada`); return true;
      },
      imprimir(x, S, ctx) {
        const B = S.B, e = B.empleados.find((y) => y.id === x.empleado_id);
        imprimir(`Acción de personal ${x.numero}`, `<h2 style="text-align:center;margin:0 0 4px">ACCIÓN DE PERSONAL No. ${x.numero}</h2><p style="text-align:center;margin:0 0 18px">${esc(x.tipo)} · vigente desde ${fmt.fechaDia(x.fecha_vigencia)}</p>
          <p><b>Empleado:</b> ${esc(nombre(e))} · código ${e?.codigo} · DPI ${esc(e?.dpi || '—')}<br><b>Puesto:</b> ${esc(B.puestos.find((p) => p.id === e?.puesto_id)?.nombre || '—')} · <b>Departamento:</b> ${esc(deptoTxt(B, e?.departamento_id))}</p>
          <table style="width:100%;border-collapse:collapse" border="1" cellpadding="5"><tr><th>Dato</th><th>Antes</th><th>Después</th></tr>${Object.keys(x.despues || {}).map((k) => `<tr><td>${ETQ[k] || k}</td><td>${esc(txtCampo(B, k, x.antes?.[k]))}</td><td><b>${esc(txtCampo(B, k, x.despues[k]))}</b></td></tr>`).join('')}</table>
          <p><b>Motivo:</b> ${esc(x.motivo || '—')}<br><b>Estado:</b> ${x.estado}${x.observaciones ? `<br><b>Observaciones:</b> ${esc(x.observaciones)}` : ''}</p>${firmas(['Empleado', 'Recursos Humanos', `Autorizó${x.autorizo ? `: ${x.autorizo}` : ''}`])}`, { locId: ctx.sel.loc });
        return false;
      }
    }
  });
  function camposAccion(fm, S) {
    const B = S.B, e = B.empleados.find((x) => String(x.id) === fm.elements.empleado.value) || {}, tipo = fm.elements.tipo.value;
    const inp = (k) => {
      const v = e[k] ?? '';
      if (k === 'puesto_id') return `<select name="n_${k}">${opt([['', '—'], ...B.puestos.filter((p) => p.activo).map((p) => [p.id, p.nombre])], v)}</select>`;
      if (k === 'departamento_id') return `<select name="n_${k}">${opt([['', '—'], ...B.deptos.filter((d) => d.activo).map((d) => [d.id, d.nombre])], v)}</select>`;
      if (k === 'jornada') return `<select name="n_${k}">${opt((B.jornadas.length ? B.jornadas.filter((j) => j.activo) : [{ codigo: 'DIURNA', nombre: 'DIURNA' }, { codigo: 'MIXTA', nombre: 'MIXTA' }, { codigo: 'NOCTURNA', nombre: 'NOCTURNA' }]).map((j) => [j.codigo, j.nombre]), v)}</select>`;
      if (k === 'motivo_baja') return `<select name="n_${k}">${opt([['', '—'], ...B.motivos.filter((m) => m.tipo === 'BAJA' && m.activo).map((m) => [m.nombre, m.nombre])], v)}</select>`;
      if (k.startsWith('fecha')) return `<input type="date" name="n_${k}" value="${k === 'fecha_baja' || tipo === 'REINGRESO' ? fmt.hoy() : v}">`;
      return `<input type="number" step="0.01" name="n_${k}" value="${v}">`;
    };
    fm.querySelector('.nom-acc-campos').innerHTML = `<div class="cl-banda af-sub">Datos que cambian · actual → nuevo</div><div class="sat-g af-g3">${CAMPOS_ACC[tipo].map((k) => campo(`${ETQ[k]} <span class="af-cta">actual: ${esc(txtCampo(B, k, e[k]))}</span>`, inp(k))).join('')}</div>`;
  }

  // ===================== Suspensiones IGSS y licencias =====================
  const DEF_SUSP = { ENFERMEDAD: [0, 0], MATERNIDAD: [84, 0], ACCIDENTE: [0, 0], 'LICENCIA CON GOCE': [0, -1], 'LICENCIA SIN GOCE': [0, 0] };
  window.PANTALLAS['nom-suspensiones'] = (cont) => registro(cont, {
    titulo: 'Suspensiones IGSS y licencias', icono: 'ti-shield-heart', tabla: 'nom_suspensiones', singular: 'Suspensión', nuevoTxt: 'Nueva suspensión', estados: ['VIGENTE', 'ANULADA'], vacio: 'Sin suspensiones en el período.',
    fecha: (x) => x.desde, texto: (x) => `${x.tipo} ${x.certificado || ''}`, resumen: (x) => `${x.tipo} · ${x.dias} día(s)`,
    kpis: (vs, S) => {
      const v = vs.filter((x) => x.estado === 'VIGENTE'), hoy = v.filter((x) => x.desde <= fmt.hoy() && x.hasta >= fmt.hoy());
      const D = (t, xs) => detEmpleados(S.B, t, xs, [['Tipo', 'texto', (x) => x.tipo], ['Desde', 'texto', (x) => fmt.fechaDia(x.desde)], ['Hasta', 'texto', (x) => fmt.fechaDia(x.hasta)], ['Paga la empresa', 'numero', (x) => (x.tipo === 'LICENCIA CON GOCE' ? num(x.dias) : num(x.dias_empresa)), true], ['Días', 'numero', (x) => num(x.dias), true]]);
      return [['Suspensiones', v.length, '', D('Suspensiones vigentes', v)], ['Días suspendidos', sum(v.map((x) => x.dias)), 'ec-fin', D('Días suspendidos', v)], ['Hoy suspendidos', hoy.length, '', D('Hoy suspendidos', hoy)]];
    },
    columnas: [['Tipo', 'texto', 18], ['Desde', 'texto', 11], ['Hasta', 'texto', 11], ['Días', 'numero', 6], ['Paga la empresa', 'numero', 8], ['Certificado IGSS', 'texto', 16], ['Documento', 'texto', 11]],
    valores: (x) => [x.tipo, fmt.fechaDia(x.desde), fmt.fechaDia(x.hasta), x.dias, x.dias_empresa, x.certificado || '', x.documento_ruta ? 'ADJUNTO' : ''],
    async tras(x, fm) {
      const doc = fm.querySelector('[data-doc-nuevo]')?.files?.[0]; if (!doc) return '';
      try { await N.respaldo.suspension(x, doc); return ' con su documento'; } catch (e) { return `, pero el documento no se guardó: ${N.respaldo.err(e)}`; }
    },
    form(S) {
      return `<form class="af-form" novalidate><div class="cl-banda">Nueva suspensión o licencia</div><div class="sat-g af-g3">
        ${campo('Empleado *', `<select name="empleado">${empOpts(S.B)}</select>`)}${campo('Tipo *', `<select name="tipo">${opt(Object.keys(DEF_SUSP).map((x) => [x, x]), 'ENFERMEDAD')}</select>`)}${campo('Certificado o boleta IGSS', '<input name="certificado" maxlength="40">')}
        ${campo('Desde *', `<input type="date" name="desde" value="${fmt.hoy()}">`)}${campo('Hasta *', `<input type="date" name="hasta" value="${fmt.hoy()}">`)}${campo('Días', '<input name="dias" readonly value="1">')}
        ${campo('Días que paga la empresa', '<input type="number" name="dias_empresa" min="0" value="0">')}<div class="campo"><span>Documento de respaldo</span>${N.respaldo.elegir('Adjuntar PDF o imagen', 'data-doc-nuevo')}</div>${campo('Observaciones', '<input name="observaciones" maxlength="300">', 'af-obs')}</div>
        <div class="af-res nom-susp-res"></div>
        <p class="af-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Los días que no paga la empresa se rebajan solos del salario en la planilla del mes. Enfermedad y accidente: el IGSS paga el subsidio según su reglamento (en enfermedad, desde el 4.º día); si la empresa paga algunos días, escríbelos. Maternidad: 84 días (30 antes y 54 después del parto) que paga el IGSS. Licencia con goce: la empresa paga todo.</p>${pie()}</form>`;
    },
    despues(cont) { const fm = cont.querySelector('.af-form'); if (fm) calcSusp(fm, false); },
    alCambiar(e) { const fm = e.target.closest('.af-form'); if (e.target.name === 'tipo') { const [d, emp] = DEF_SUSP[e.target.value]; if (d) fm.elements.hasta.value = masDias(fm.elements.desde.value, d - 1); fm.elements.dias_empresa.value = emp < 0 ? 0 : emp; } if (e.target.name === 'desde' && fm.elements.tipo.value === 'MATERNIDAD') fm.elements.hasta.value = masDias(e.target.value, 83); calcSusp(fm, e.target.name === 'tipo'); },
    leer(el) {
      if (!el.desde.value || !el.hasta.value || el.hasta.value < el.desde.value) return 'Revisa las fechas: «hasta» no puede ser antes de «desde».';
      const d = dias(el.desde.value, el.hasta.value), emp = el.tipo.value === 'LICENCIA CON GOCE' ? d : Math.min(d, Math.max(0, Number(el.dias_empresa.value) || 0));
      return { empleado_id: Number(el.empleado.value), tipo: el.tipo.value, desde: el.desde.value, hasta: el.hasta.value, dias: d, dias_empresa: emp, certificado: el.certificado.value.trim().toUpperCase() || null, observaciones: el.observaciones.value.trim() || null };
    },
    ver(x, S, ctx) {
      const e = S.B.empleados.find((y) => y.id === x.empleado_id), sinPago = x.tipo === 'LICENCIA CON GOCE' ? 0 : x.dias - x.dias_empresa, diario = num(e?.salario_base) / 30;
      return `<div class="cl-banda">Suspensión ${x.numero} · ${esc(x.tipo)} ${marca(x.estado)}</div>
        <div class="af-res"><div><small>Empleado</small><b>${esc(nombre(e))}</b></div><div><small>Del</small><b>${fmt.fechaDia(x.desde)}</b></div><div><small>Al</small><b>${fmt.fechaDia(x.hasta)}</b></div><div><small>Días</small><b>${x.dias}</b></div></div>
        <div class="af-res"><div class="af-pos"><small>Paga la empresa</small><b>${x.tipo === 'LICENCIA CON GOCE' ? x.dias : x.dias_empresa} día(s)</b></div><div class="${sinPago ? 'af-neg' : ''}"><small>Se rebajan del salario</small><b>${sinPago} día(s) · Q ${fmt.monto(sinPago * diario)}</b></div><div><small>Certificado IGSS</small><b>${esc(x.certificado || '—')}</b></div></div>
        <div class="rd-linea"><b>Documento de respaldo</b>${N.respaldo.celda(x, ctx.admin)}</div>
        ${x.observaciones ? `<p class="af-nota"><i class="ti ti-notes" aria-hidden="true"></i> ${esc(x.observaciones)}</p>` : ''}${x.motivo_anulacion ? `<p class="af-nota pc-rojo"><i class="ti ti-ban" aria-hidden="true"></i> Anulada: ${esc(x.motivo_anulacion)}</p>` : ''}
        <div class="pr-nueva-acc">${ctx.admin && x.estado === 'VIGENTE' ? '<button type="button" class="boton secundario-sm" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''}</div>`;
    },
    acciones: {
      async anular(x, S, ctx) { const m = prompt(`Motivo de la anulación de la suspensión ${x.numero}:`); if (!m) return false; const { error } = await ctx.sb.from('nom_suspensiones').update({ estado: 'ANULADA', motivo_anulacion: m.trim().toUpperCase() }).eq('id', x.id); window.FIN.aviso(error ? err(error) : 'Suspensión anulada'); return true; }
    }
  });
  function calcSusp(fm) {
    const el = fm.elements; if (!el.desde.value || !el.hasta.value) return;
    const d = el.hasta.value >= el.desde.value ? dias(el.desde.value, el.hasta.value) : 0;
    el.dias.value = d;
    const conGoce = el.tipo.value === 'LICENCIA CON GOCE', emp = conGoce ? d : Math.min(d, Number(el.dias_empresa.value) || 0);
    el.dias_empresa.disabled = conGoce;
    fm.querySelector('.nom-susp-res').innerHTML = `<div><small>Días</small><b>${d}</b></div><div class="af-pos"><small>Paga la empresa</small><b>${emp}</b></div><div class="${d - emp ? 'af-neg' : ''}"><small>Se rebajan del salario</small><b>${d - emp}</b></div>`;
  }

  // ===================== Embargos judiciales =====================
  window.PANTALLAS['nom-embargos'] = (cont) => registro(cont, {
    titulo: 'Embargos judiciales', icono: 'ti-gavel', tabla: 'nom_embargos', singular: 'Embargo', nuevoTxt: 'Nuevo embargo', estados: ['ACTIVO', 'FINALIZADO', 'ANULADO'], vacio: 'Sin embargos en el período.',
    fecha: (x) => x.desde, texto: (x) => `${x.juzgado || ''} ${x.expediente || ''} ${x.beneficiario || ''}`, resumen: (x) => `${x.tipo} · ${x.forma === 'PORCENTAJE' ? `${num(x.valor)} %` : q(x.valor)}${x.saldo != null ? ` · saldo ${q(x.saldo)}` : ''}`,
    kpis: (vs, S) => {
      const a = vs.filter((x) => x.estado === 'ACTIVO'), fijo = a.filter((x) => x.forma === 'MONTO');
      const D = (t, xs, cols) => detEmpleados(S.B, t, xs, [['No.', 'texto', (x) => String(x.numero)], ['Tipo', 'texto', (x) => x.tipo], ['Expediente', 'texto', (x) => x.expediente || ''], ...cols]);
      return [['Embargos activos', a.length, '', D('Embargos activos', a, [['Descuento', 'texto', (x) => (x.forma === 'PORCENTAJE' ? `${num(x.valor)} %` : q(x.valor))], dm('Saldo', 'saldo')])], ['Descuento mensual fijo', q(sum(fijo.map((x) => x.valor))), 'ec-fin', D('Descuento mensual fijo', fijo, [dm('Descuento mensual', 'valor')])], ['Saldo por descontar', q(sum(a.map((x) => num(x.saldo)))), '', D('Saldo por descontar', a.filter((x) => x.saldo != null), [dm('Monto total', 'monto_total'), ['Descontado', 'monto', (x) => num(x.monto_total) - num(x.saldo)], dm('Saldo', 'saldo')])]];
    },
    columnas: [['Tipo', 'texto', 11], ['Juzgado', 'texto', 26], ['Expediente', 'texto', 14], ['Beneficiario', 'texto', 26], ['Forma', 'texto', 11], ['Valor', 'numero', 10], ['Tope %', 'numero', 7], ['Saldo Q', 'monto', 12]],
    valores: (x) => [x.tipo, x.juzgado || '', x.expediente || '', x.beneficiario || '', x.forma, num(x.valor), num(x.tope_pct), x.saldo == null ? '' : r2(x.saldo)],
    form(S) {
      return `<form class="af-form" novalidate><div class="cl-banda">Nuevo embargo judicial</div><div class="sat-g af-g3">
        ${campo('Empleado *', `<select name="empleado">${empOpts(S.B)}</select>`)}${campo('Tipo *', `<select name="tipo">${opt([['ALIMENTOS', 'PENSIÓN ALIMENTICIA'], ['OTRO', 'OTRO EMBARGO']], 'ALIMENTOS')}</select>`)}${campo('Vigente desde *', `<input type="date" name="desde" value="${fmt.hoy()}">`)}
        ${campo('Juzgado *', '<input name="juzgado" maxlength="120">')}${campo('Expediente *', '<input name="expediente" maxlength="40">')}${campo('Hasta (opcional)', '<input type="date" name="hasta">')}
        ${campo('Beneficiario', '<input name="beneficiario" maxlength="120">')}${campo('DPI del beneficiario', '<input name="beneficiario_dpi" maxlength="20">')}${campo('Forma *', `<select name="forma">${opt([['MONTO', 'Monto fijo mensual'], ['PORCENTAJE', '% de lo devengado']], 'MONTO')}</select>`)}
        ${campo('Valor (Q o %) *', '<input type="number" step="0.01" min="0.01" name="valor">')}${campo('Tope % de lo devengado', '<input type="number" step="0.01" name="tope_pct" value="50">')}${campo('Monto total a descontar', '<input type="number" step="0.01" name="monto_total" placeholder="Sin límite">')}
        ${campo('Observaciones', '<input name="observaciones" maxlength="300">', 'af-obs')}</div>
        <p class="af-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> El descuento se calcula solo en cada planilla ordinaria y nunca pasa del tope ni de lo disponible. Los salarios son inembargables salvo por pensión alimenticia, que puede llegar al 50 % (Código de Trabajo arts. 96 y 97); para otros embargos usa el % que indique la resolución del juez. Con «monto total», el saldo baja al pagar cada planilla.</p>${pie()}</form>`;
    },
    alCambiar(e) { const fm = e.target.closest('.af-form'); if (e.target.name === 'tipo') fm.elements.tope_pct.value = e.target.value === 'ALIMENTOS' ? 50 : 10; },
    leer(el) {
      if (!el.juzgado.value.trim() || !el.expediente.value.trim()) return 'Escribe el juzgado y el número de expediente.';
      const valor = num(el.valor.value), tope = num(el.tope_pct.value); if (valor <= 0) return 'Escribe el valor del embargo.';
      if (el.forma.value === 'PORCENTAJE' && valor > 100) return 'El porcentaje no puede pasar de 100.';
      if (tope <= 0 || tope > (el.tipo.value === 'ALIMENTOS' ? 50 : 100)) return el.tipo.value === 'ALIMENTOS' ? 'El tope para pensión alimenticia va hasta 50 %.' : 'El tope va de 1 a 100 %.';
      const total = num(el.monto_total.value) || null;
      return { empleado_id: Number(el.empleado.value), tipo: el.tipo.value, juzgado: el.juzgado.value.trim().toUpperCase(), expediente: el.expediente.value.trim().toUpperCase(), beneficiario: el.beneficiario.value.trim().toUpperCase() || null, beneficiario_dpi: el.beneficiario_dpi.value.trim() || null, forma: el.forma.value, valor, tope_pct: tope, monto_total: total, saldo: total, desde: el.desde.value, hasta: el.hasta.value || null, observaciones: el.observaciones.value.trim() || null };
    },
    async cargar(ctx, S) { const r = await ctx.sb.from('nom_planilla_lineas').select('empleado_id, detalle, nom_planillas!inner(numero, mes, anio, estado, localidad_id)').eq('nom_planillas.localidad_id', ctx.sel.loc).eq('nom_planillas.estado', 'PAGADA').not('detalle->embargos', 'is', null).limit(2000); S.desc = r.error ? [] : r.data || []; },
    ver(x, S, ctx) {
      const e = S.B.empleados.find((y) => y.id === x.empleado_id);
      const hist = (S.desc || []).flatMap((l) => (l.detalle?.embargos || []).filter((g) => g.id === x.id).map((g) => ({ ...g, p: l.nom_planillas })));
      return `<div class="cl-banda">Embargo ${x.numero} · ${x.tipo === 'ALIMENTOS' ? 'PENSIÓN ALIMENTICIA' : 'OTRO'} ${marca(x.estado)}</div>
        <div class="af-res"><div><small>Empleado</small><b>${esc(nombre(e))}</b></div><div><small>Juzgado</small><b>${esc(x.juzgado || '—')}</b></div><div><small>Expediente</small><b>${esc(x.expediente || '—')}</b></div></div>
        <div class="af-res"><div><small>Beneficiario</small><b>${esc(x.beneficiario || '—')}</b></div><div><small>Descuento</small><b>${x.forma === 'PORCENTAJE' ? `${num(x.valor)} % de lo devengado` : `${q(x.valor)} al mes`}</b></div><div><small>Tope</small><b>${num(x.tope_pct)} %</b></div><div class="${x.saldo != null ? 'af-neg' : ''}"><small>Saldo</small><b>${x.saldo == null ? 'Sin límite' : q(x.saldo)}</b></div></div>
        <h4 class="af-h"><i class="ti ti-history" aria-hidden="true"></i> Descontado en planillas pagadas · ${q(sum(hist.map((g) => g.monto)))}</h4>
        <table class="af-mini"><thead><tr><th>Planilla</th><th>Período</th><th class="num">Monto</th></tr></thead><tbody>${hist.map((g) => `<tr><td>No. ${g.p.numero}</td><td>${N.MES[g.p.mes - 1]} ${g.p.anio}</td><td class="num">${fmt.monto(g.monto)}</td></tr>`).join('') || '<tr><td colspan="3" class="tk-vacio">Todavía no se ha descontado.</td></tr>'}</tbody></table>
        <div class="pr-nueva-acc">${ctx.admin && x.estado === 'ACTIVO' ? '<button type="button" class="boton secundario-sm" data-accion="finalizar"><i class="ti ti-circle-check" aria-hidden="true"></i> Finalizar</button><button type="button" class="boton secundario-sm" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''}</div>`;
    },
    acciones: {
      async finalizar(x, S, ctx) { if (!confirm(`¿Finalizar el embargo ${x.numero}? Ya no se descuenta en las siguientes planillas.`)) return false; const { error } = await ctx.sb.from('nom_embargos').update({ estado: 'FINALIZADO', hasta: x.hasta || fmt.hoy() }).eq('id', x.id); window.FIN.aviso(error ? err(error) : 'Embargo finalizado'); return true; },
      async anular(x, S, ctx) { const m = prompt(`Motivo de la anulación del embargo ${x.numero}:`); if (!m) return false; const { error } = await ctx.sb.from('nom_embargos').update({ estado: 'ANULADO', observaciones: `${x.observaciones ? `${x.observaciones} · ` : ''}ANULADO: ${m.trim().toUpperCase()}` }).eq('id', x.id); window.FIN.aviso(error ? err(error) : 'Embargo anulado'); return true; }
    }
  });
})();
