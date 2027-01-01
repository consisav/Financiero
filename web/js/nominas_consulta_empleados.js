// Nóminas, Planillas y RRHH › Catálogos › Personal › Consulta de Empleados: con el diseño de la Consulta de Cheques.
//   Arriba el maestro con todos los empleados de la empresa, sus totales (activos, planilla mensual, promedio,
//   sin IGSS, sin persona) y búsqueda; abajo el detalle del empleado elegido: datos laborales, de pago y
//   personales, descuentos y bonificaciones fijas, préstamos y anticipos, acciones de personal y sus últimas
//   planillas. «Ver ficha» abre el empleado en Catálogos › Empleados.
// Filtros: estado, departamento, tipo de empleado y orden (código, nombre, ingreso o salario; también con clic
// en el encabezado). Exporta a PDF y Excel. Usa las utilidades de nominas.js (window.NOM).
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { num, q, sum, col, empresaDe, faltaScript, nombre, marca, botonesExp, exportar, baseNomina, deptoTxt, MES } = N;
  window.PANTALLAS = window.PANTALLAS || {};

  const ORDENES = [['codigo:asc', 'Código ↑'], ['codigo:desc', 'Código ↓'], ['nombre:asc', 'Nombre A-Z'], ['nombre:desc', 'Nombre Z-A'], ['ingreso:asc', 'Ingreso ↑'], ['ingreso:desc', 'Ingreso ↓'], ['salario:desc', 'Salario ↓'], ['salario:asc', 'Salario ↑']];
  const ESTADOS = [['ACTIVO', 'Activos'], ['SUSPENDIDO', 'Suspendidos'], ['BAJA', 'De baja'], ['TODOS', 'Todos']];
  const iniciales = (t) => (String(t || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('') || '?').toUpperCase();
  // Antigüedad en años y meses hasta hoy (o hasta la baja).
  function antiguedad(e) {
    if (!e.fecha_ingreso) return '';
    const a = new Date(`${e.fecha_ingreso}T12:00:00`), b = e.fecha_baja ? new Date(`${e.fecha_baja}T12:00:00`) : new Date();
    let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
    if (m < 0) m = 0;
    const y = Math.floor(m / 12); m %= 12;
    return [y ? `${y} año${y === 1 ? '' : 's'}` : '', m ? `${m} mes${m === 1 ? '' : 'es'}` : ''].filter(Boolean).join(' ') || 'menos de 1 mes';
  }

  window.PANTALLAS['nom-consulta-empleados'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Consulta de Empleados', icono: 'ti-file-search', clase: 'bk-movimientos bk-consultar cb-apilado bk-consulta-cheques nce', grupo: 'Nóminas, Planillas y RRHH · Catálogos' });
    const { sb } = ctx;
    const f = { estado: 'ACTIVO', depto: '', tipo: '', clase: '', buscar: '', orden: 'codigo', dir: 'asc' };
    let B = null, tipos = [], sel = null, consulta = 0, det = null;
    const urls = new Map();

    const puesto = (e) => B.puestos.find((p) => p.id === e.puesto_id)?.nombre || '';
    const tipoTxt = (e) => tipos.find((t) => t.id === e.tipo_empleado_id)?.nombre || '';
    const total = (e) => num(e.salario_base) + num(e.bonificacion);

    function pintarFiltros() {
      ctx.filtros(`
        <label class="campo"><span>Estado</span><select name="estado">${ESTADOS.map(([k, t]) => `<option value="${k}" ${f.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="campo"><span>Unidad organizacional</span><select name="depto"><option value="">Todos</option>${(B?.deptos || []).map((d) => `<option value="${d.id}" ${String(f.depto) === String(d.id) ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}</select></label>
        <label class="campo"><span>Tipo de empleado</span><select name="tipo"><option value="">Todos</option>${tipos.map((t) => `<option value="${t.id}" ${String(f.tipo) === String(t.id) ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select></label>
        ${B ? N.selClase(B, f.clase) : ''}
        <label class="campo"><span>Ordenar por</span><select name="orden">${ORDENES.map(([k, t]) => `<option value="${k}" ${`${f.orden}:${f.dir}` === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`,
        botonesExp);
    }

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = sel?.id) {
      if (!ctx.sel.loc) { B = null; pintarFiltros(); ctx.pMae.innerHTML = ctx.vacio('Elige la empresa.', 'ti-users'); ctx.pDet.innerHTML = ''; return; }
      const yo = ++consulta;
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const t = await sb.from('nom_tipos_empleado').select('id, codigo, nombre').eq('localidad_id', ctx.sel.loc).order('codigo');
      if (yo !== consulta) return;
      tipos = t.error ? [] : t.data || [];
      if (f.depto && !B.deptos.some((d) => String(d.id) === String(f.depto))) f.depto = '';
      if (f.tipo && !tipos.some((x) => String(x.id) === String(f.tipo))) f.tipo = '';
      if (f.clase && !B.clases.some((x) => String(x.id) === f.clase)) f.clase = '';
      pintarFiltros();
      sel = B.empleados.find((e) => e.id === id) || null;
      pintarMaestro();
      const v = visibles();
      await elegir(sel && v.includes(sel) ? sel : v[0] || null);
    }

    const visibles = () => {
      const b = f.buscar.trim().toLowerCase();
      return (B?.empleados || []).filter((e) => (f.estado === 'TODOS' || e.estado === f.estado) && (!f.clase || String(e.clasificacion_id) === f.clase) && (!f.depto || String(e.departamento_id) === String(f.depto)) && (!f.tipo || String(e.tipo_empleado_id) === String(f.tipo))
        && (!b || [e.codigo, nombre(e), e.dpi, e.nit, e.igss_afiliacion, puesto(e), deptoTxt(B, e.departamento_id)].some((x) => String(x || '').toLowerCase().includes(b))))
        .sort((a, c) => {
          const va = f.orden === 'nombre' ? nombre(a) : f.orden === 'ingreso' ? a.fecha_ingreso || '' : f.orden === 'salario' ? total(a) : Number(a.codigo);
          const vc = f.orden === 'nombre' ? nombre(c) : f.orden === 'ingreso' ? c.fecha_ingreso || '' : f.orden === 'salario' ? total(c) : Number(c.codigo);
          const d = va < vc ? -1 : va > vc ? 1 : Number(a.codigo) - Number(c.codigo);
          return f.dir === 'asc' ? d : -d;
        });
    };
    const ordenTh = (campo, texto, clase = '') => `<th class="${clase} cq-orden ${f.orden === campo ? 'activo' : ''}" data-ordenar="${campo}" title="Ordenar por ${texto.toLowerCase()}">${texto} <i class="ti ${f.orden === campo ? (f.dir === 'asc' ? 'ti-sort-ascending' : 'ti-sort-descending') : 'ti-arrows-sort'}" aria-hidden="true"></i></th>`;

    function pintarMaestro() {
      const filas = visibles(), act = filas.filter((e) => e.estado === 'ACTIVO');
      const planilla = sum(act.map(total));
      const A = window.DETALLE.attr, sinIgss = act.filter((e) => !e.igss_afiliacion), sinPer = filas.filter((e) => !e.persona_id);
      const det = (t, xs, nota) => A(xs.length && N.detEmpleados(B, t, xs, [['Unidad organizacional', 'texto', (e) => deptoTxt(B, e.departamento_id)], N.dm('Salario', 'salario_base'), N.dm('Bonificación', 'bonificacion'), ['Total mensual', 'monto', total]], { nota }));
      ctx.pMae.innerHTML = `
        <header class="tk-bandeja-cab cc-cab">
          <h2>Empleados <small>${filas.length}</small></h2>
          <div class="ta-totales pc-resumen">
            <span class="ta-total"${det('Empleados activos', act)}><b>${act.length}</b> activos</span>
            <span class="ta-total"${det('Planilla mensual', act)}><b>${q(planilla)}</b> planilla mensual</span>
            <span class="ta-total"${det('Planilla mensual', act, `Promedio: total ÷ ${act.length} empleado(s) = ${q(act.length ? planilla / act.length : 0)}`)}><b>${q(act.length ? planilla / act.length : 0)}</b> promedio</span>
            <span class="ta-total sin"${det('Sin afiliación IGSS', sinIgss)}><b>${filas.filter((e) => e.estado === 'ACTIVO' && !e.igss_afiliacion).length}</b> sin afiliación IGSS</span>
            <span class="ta-total sin"${det('Sin persona', sinPer)}><b>${filas.filter((e) => !e.persona_id).length}</b> sin persona</span>
          </div>
          <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Código, nombre, DPI, NIT, IGSS, puesto…" value="${esc(f.buscar)}" aria-label="Buscar empleados"></label>
        </header>
        <div class="ta-tabla cc-tabla">
          <table class="nce-tabla">
            <thead><tr>${ordenTh('codigo', 'Código', 'num')}${ordenTh('nombre', 'Empleado')}<th>DPI</th><th>Unidad organizacional</th><th>Puesto</th>${ordenTh('ingreso', 'Ingreso')}${ordenTh('salario', 'Total mensual', 'num')}<th>Estado</th></tr></thead>
            <tbody>${filas.map((e) => `<tr data-emp="${e.id}" class="${sel && sel.id === e.id ? 'actual' : ''} ${e.estado === 'BAJA' ? 'pc-anulada' : ''}" tabindex="0" title="Doble clic para abrir la ficha del empleado">
              <td class="num fuerte">${e.codigo}</td>
              <td class="nce-nom">${esc(nombre(e))}</td>
              <td class="nce-suave">${esc(e.dpi || '—')}</td>
              <td>${esc(deptoTxt(B, e.departamento_id) || '—')}</td>
              <td>${esc(puesto(e) || '—')}</td>
              <td title="${esc(antiguedad(e))}">${esc(fmt.fechaDia(e.fecha_ingreso))}</td>
              <td class="num fuerte" title="Salario ${q(e.salario_base)} + bonificación ${q(e.bonificacion)}">${q(total(e))}</td>
              <td>${marca(e.estado)}${e.suspendido_igss ? ' <span class="pc-marca anulada">IGSS</span>' : ''}</td></tr>`).join('')
              || `<tr><td colspan="8" class="tk-vacio"><i class="ti ti-users" aria-hidden="true"></i> ${B?.empleados.length ? 'Ningún empleado cumple los filtros.' : 'La empresa no tiene empleados: agrégalos en Catálogos › Empleados.'}</td></tr>`}</tbody>
          </table>
        </div>`;
    }

    async function elegir(e) {
      sel = e; det = null;
      ctx.pMae.querySelectorAll('tr[data-emp]').forEach((tr) => tr.classList.toggle('actual', !!e && tr.dataset.emp === String(e.id)));
      if (!e) return pintarDetalle();
      ctx.pDet.innerHTML = ctx.vacio('Cargando el detalle del empleado…', 'ti-loader-2');
      const [c, p, a, l] = await Promise.all([
        sb.from('nom_empleado_conceptos').select('*').eq('empleado_id', e.id),
        sb.from('nom_prestamos').select('*').eq('empleado_id', e.id).order('fecha', { ascending: false }),
        sb.from('nom_acciones').select('*').eq('empleado_id', e.id).order('fecha_vigencia', { ascending: false }).limit(12),
        sb.from('nom_planilla_lineas').select('*').eq('empleado_id', e.id).order('id', { ascending: false }).limit(12)
      ]);
      const ls = l.error ? [] : l.data || [], ids = [...new Set(ls.map((x) => x.planilla_id))];
      const pl = ids.length ? (await sb.from('nom_planillas').select('id, numero, tipo, anio, mes, quincena, estado').in('id', ids)).data || [] : [];
      if (sel !== e) return;
      det = { conceptos: c.error ? [] : c.data || [], prestamos: p.error ? [] : p.data || [], acciones: a.error ? [] : a.data || [], lineas: ls, planillas: pl };
      pintarDetalle();
    }

    async function foto(e) {
      const img = ctx.pDet.querySelector('[data-foto]');
      if (!img || !e.foto_ruta) return;
      let u = urls.get(e.foto_ruta);
      if (!u) { const r = await sb.storage.from('empleados').createSignedUrl(e.foto_ruta, 3600); u = r.data?.signedUrl; if (u) urls.set(e.foto_ruta, u); }
      if (u && img.isConnected) { img.src = u; img.hidden = false; img.closest('.nce-foto')?.classList.add('con'); }
    }

    function pintarDetalle() {
      const e = sel;
      if (!e) { ctx.pDet.innerHTML = ctx.vacio(ctx.sel.loc ? 'Elige un empleado para ver su detalle.' : 'Elige la empresa.', 'ti-file-search'); return; }
      const d = det || { conceptos: [], prestamos: [], acciones: [], lineas: [], planillas: [] };
      const dato = (t, v) => `<div><dt>${t}</dt><dd>${v === '' || v == null ? '—' : esc(String(v))}</dd></div>`;
      const si = (v) => (v ? 'Sí' : 'No');
      const cpt = (id) => B.conceptos.find((x) => x.id === id) || {};
      const fijos = d.conceptos.map((x) => ({ ...x, c: cpt(x.concepto_id) })).sort((a, b) => String(a.c.tipo).localeCompare(String(b.c.tipo)) || String(a.c.codigo).localeCompare(String(b.c.codigo)));
      const montoFijo = (x) => (num(x.porcentaje) ? `${num(x.porcentaje)} % del salario` : num(x.valor) ? q(x.valor) : 'Automático');
      const P = (id) => d.planillas.find((x) => x.id === id) || {};
      const vivos = d.prestamos.filter((x) => x.estado === 'ACTIVO');
      const filasVacias = (n, t) => `<tr><td colspan="${n}" class="tk-vacio">${t}</td></tr>`;
      ctx.pDet.innerHTML = `
        <div class="tk-form cq-ficha nce-ficha">
          <header class="tk-titulo cb-titulo">
            <span class="nce-foto"><img data-foto alt="" hidden><b>${esc(iniciales(nombre(e)))}</b></span>
            <div class="tk-titulo-texto"><small>Empleado ${e.codigo} · ${esc(deptoTxt(B, e.departamento_id))}${puesto(e) ? ` · ${esc(puesto(e))}` : ''}${tipoTxt(e) ? ` · ${esc(tipoTxt(e))}` : ''}</small><h2>${esc(nombre(e))} ${marca(e.estado)}</h2></div>
            <dl class="cq-datos">
              <div><dt>Ingreso</dt><dd>${esc(fmt.fechaDia(e.fecha_ingreso))}</dd></div>
              <div><dt>Antigüedad</dt><dd>${esc(antiguedad(e) || '—')}</dd></div>
              <div><dt>Salario</dt><dd>${q(e.salario_base)}</dd></div>
              <div><dt>Bonificación</dt><dd>${q(e.bonificacion)}</dd></div>
              <div${window.DETALLE.attr(N.detPartes('Total mensual', [['Salario', '', num(e.salario_base)], ['Bonificación', '', num(e.bonificacion)]], { sub: nombre(e) }))}><dt>Total mensual</dt><dd><b>${q(total(e))}</b></dd></div>
            </dl>
            <div class="tk-titulo-acciones"><a class="boton primario-sm" href="#/nominas/nom-empleados/${e.id}"><i class="ti ti-eye" aria-hidden="true"></i> Ver ficha</a></div>
          </header>
          ${e.estado === 'BAJA' ? `<p class="cqc-concepto pc-rojo"><i class="ti ti-user-off" aria-hidden="true"></i> De baja${e.fecha_baja ? ` desde el ${esc(fmt.fechaDia(e.fecha_baja))}` : ''}${e.motivo_baja ? ` · ${esc(e.motivo_baja)}` : ''}</p>` : ''}
          <div class="nce-datos">
            <section class="cb-bloque"><h3 class="ta-col-titulo"><i class="ti ti-briefcase" aria-hidden="true"></i> Puesto y horario</h3><dl>
              ${dato('Jornada', e.jornada)}${dato('Contrato', e.tipo_contrato)}${dato('Inicio del puesto', fmt.fechaDia(e.inicio_puesto))}${dato('Marca reloj', `${si(e.marca_reloj)}${e.clave_reloj ? ` · ${e.clave_reloj}` : ''}`)}${dato('Horas extra', si(e.paga_extras))}${dato('Vacaciones', e.dias_vacaciones ? `${e.dias_vacaciones} días` : '')}</dl></section>
            <section class="cb-bloque"><h3 class="ta-col-titulo"><i class="ti ti-cash" aria-hidden="true"></i> Pago e IGSS</h3><dl>
              ${dato('Forma de pago', e.forma_pago)}${dato('Banco', e.banco)}${dato('Cuenta', `${e.cuenta_bancaria || ''}${e.tipo_cuenta ? ` (${String(e.tipo_cuenta).toLowerCase()})` : ''}`)}${dato('Afiliación IGSS', e.igss_afiliacion)}${dato('Suspendido IGSS', si(e.suspendido_igss))}${dato('Paga IRTRA', si(e.paga_irtra))}</dl></section>
            <section class="cb-bloque"><h3 class="ta-col-titulo"><i class="ti ti-id" aria-hidden="true"></i> Datos personales</h3><dl>
              ${dato('DPI', e.dpi)}${dato('NIT', e.nit)}${dato('Nacimiento', fmt.fechaDia(e.fecha_nacimiento))}${dato('Teléfono', e.telefono)}${dato('Correo', e.correo)}${dato('Emergencias', [e.contacto_emergencia, e.telefono_emergencia].filter(Boolean).join(' · '))}</dl></section>
          </div>
          <div class="cq-det">
            <section class="cb-bloque cq-conta">
              <h3 class="ta-col-titulo"><i class="ti ti-list-details" aria-hidden="true"></i> Descuentos y bonificaciones fijas <small>${fijos.length}</small></h3>
              <div class="pc-lineas"><table><thead><tr><th>Tipo</th><th>Código</th><th>Concepto</th><th class="num">Valor</th><th>Estado</th></tr></thead>
                <tbody>${fijos.map((x) => `<tr class="${x.suspender ? 'pc-anulada' : ''}"><td><span class="pc-tipo">${x.c.tipo === 'INGRESO' ? 'bonificación' : 'descuento'}</span></td><td class="fuerte">${esc(x.c.codigo || '')}</td><td class="cc-nombre">${esc(x.c.nombre || '')}</td><td class="num">${esc(montoFijo(x))}</td><td>${x.suspender ? '<span class="pc-marca anulada">Suspendido</span>' : '<span class="pc-marca aprobada">Vigente</span>'}</td></tr>`).join('') || filasVacias(5, 'Sin descuentos ni bonificaciones fijas.')}</tbody></table></div>
              <h3 class="ta-col-titulo"><i class="ti ti-cash-banknote" aria-hidden="true"></i> Préstamos y anticipos <small>${d.prestamos.length}</small>${vivos.length ? ` <span class="pc-marca definitiva"${window.DETALLE.attr(N.detPrestamos(B, 'Saldo de préstamos', vivos))}>Saldo ${q(sum(vivos.map((x) => num(x.saldo))))}</span>` : ''}</h3>
              <div class="pc-lineas"><table><thead><tr><th>Fecha</th><th>Tipo</th><th class="num">Monto</th><th class="num">Cuota</th><th class="num">Saldo</th><th>Estado</th></tr></thead>
                <tbody>${d.prestamos.map((x) => `<tr><td>${esc(fmt.fechaDia(x.fecha))}</td><td>${esc(x.tipo || '')}</td><td class="num">${fmt.monto(x.monto)}</td><td class="num">${fmt.monto(x.cuota)}</td><td class="num fuerte">${fmt.monto(x.saldo)}</td><td>${marca(x.estado || '')}</td></tr>`).join('') || filasVacias(6, 'Sin préstamos ni anticipos.')}</tbody></table></div>
            </section>
            <section class="cb-bloque cq-lineas">
              <h3 class="ta-col-titulo"><i class="ti ti-file-dollar" aria-hidden="true"></i> Últimas planillas <small>${d.lineas.length}</small></h3>
              <div class="pc-lineas"><table><thead><tr><th class="num">Planilla</th><th>Tipo</th><th>Período</th><th class="num">Ingresos</th><th class="num">Descuentos</th><th class="num">Líquido</th></tr></thead>
                <tbody>${d.lineas.map((x) => { const p = P(x.planilla_id); return `<tr${window.DETALLE.attr(N.detLinea(B, x, p.id ? p : null))}><td class="num fuerte">${p.numero || ''}</td><td>${esc(p.tipo || '')}</td><td>${p.mes ? `${MES[p.mes - 1]} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª q.` : ''}` : ''}</td><td class="num">${fmt.monto(x.total_ingresos)}</td><td class="num">${fmt.monto(x.total_descuentos)}</td><td class="num fuerte">${fmt.monto(x.liquido)}</td></tr>`; }).join('') || filasVacias(6, 'Aún no aparece en planillas.')}</tbody></table></div>
              <h3 class="ta-col-titulo"><i class="ti ti-user-edit" aria-hidden="true"></i> Acciones de personal <small>${d.acciones.length}</small></h3>
              <div class="pc-lineas"><table><thead><tr><th class="num">No.</th><th>Tipo</th><th>Vigencia</th><th>Motivo</th><th>Estado</th></tr></thead>
                <tbody>${d.acciones.map((x) => `<tr><td class="num">${x.numero}</td><td>${esc(x.tipo)}</td><td>${esc(fmt.fechaDia(x.fecha_vigencia))}</td><td class="cc-nombre">${esc(x.motivo || '')}</td><td>${marca(x.estado)}</td></tr>`).join('') || filasVacias(5, 'Sin acciones de personal.')}</tbody></table></div>
            </section>
          </div>
        </div>`;
      foto(e);
    }

    const cfgExp = () => ({ titulo: 'Consulta de Empleados', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Empleados', archivo: 'consulta_empleados',
      parametros: [`Empresa: ${empresaDe(ctx)}`, `Estado: ${ESTADOS.find((x) => x[0] === f.estado)[1]}`, f.depto ? `Departamento: ${deptoTxt(B, Number(f.depto))}` : '', f.tipo ? `Tipo: ${tipos.find((t) => String(t.id) === String(f.tipo))?.nombre || ''}` : ''].filter(Boolean),
      columnas: [col('Código', 'numero', 8), col('Empleado', 'texto', 32), col('DPI', 'texto', 16), col('Unidad organizacional', 'texto', 22), col('Puesto', 'texto', 22), col('Tipo', 'texto', 16), col('Ingreso', 'texto', 11), col('Antigüedad', 'texto', 14), col('Salario', 'numero', 12), col('Bonificación', 'numero', 12), col('Total', 'numero', 12), col('Afiliación IGSS', 'texto', 14), col('Estado', 'texto', 11)],
      filas: visibles().map((e) => ({ valores: [Number(e.codigo), nombre(e), e.dpi || '', deptoTxt(B, e.departamento_id), puesto(e), tipoTxt(e), fmt.fechaDia(e.fecha_ingreso), antiguedad(e), num(e.salario_base), num(e.bonificacion), total(e), e.igss_afiliacion || '', e.estado] })) });

    cont.addEventListener('change', async (ev) => {
      const cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') { sel = null; return cargar(null); }
      const t = ev.target; if (!t.closest('.bk-filtros') || !B) return;
      if (t.name === 'orden') [f.orden, f.dir] = t.value.split(':');
      else if (['estado', 'depto', 'tipo', 'clase'].includes(t.name)) f[t.name] = t.value;
      else return;
      pintarMaestro();
      const v = visibles(); if (!sel || !v.includes(sel)) await elegir(v[0] || null);
    });
    cont.addEventListener('input', async (ev) => {
      if (!ev.target.matches('[data-buscar]')) return;
      f.buscar = ev.target.value;
      const pos = ev.target.selectionStart;
      pintarMaestro();
      const i = ctx.pMae.querySelector('[data-buscar]'); i.focus(); i.setSelectionRange(pos, pos);
      const v = visibles(); if (!sel || !v.includes(sel)) await elegir(v[0] || null);
    });
    cont.addEventListener('click', (ev) => {
      const ex = ev.target.closest('[data-exp]'); if (ex) return exportar(cfgExp(), ex.dataset.exp, false);
      const th = ev.target.closest('[data-ordenar]');
      if (th) { const c = th.dataset.ordenar; f.dir = f.orden === c ? (f.dir === 'asc' ? 'desc' : 'asc') : c === 'salario' || c === 'ingreso' ? 'desc' : 'asc'; f.orden = c; pintarFiltros(); pintarMaestro(); return; }
      if (ev.target.closest('a')) return;
      const tr = ev.target.closest('tr[data-emp]');
      if (tr) elegir(B.empleados.find((e) => String(e.id) === tr.dataset.emp) || null);
    });
    cont.addEventListener('dblclick', (ev) => {
      const tr = ev.target.closest('tr[data-emp]'); if (tr) location.hash = `#/nominas/nom-empleados/${tr.dataset.emp}`;
    });
    cont.addEventListener('keydown', (ev) => {
      const tr = ev.target.closest?.('tr[data-emp]'); if (!tr || ev.key !== 'Enter') return;
      elegir(B.empleados.find((e) => String(e.id) === tr.dataset.emp) || null);
    });
    iniciar();
  };
})();
