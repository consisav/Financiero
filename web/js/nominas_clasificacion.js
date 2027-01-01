// Nóminas, Planillas y RRHH › Catálogos › Personal › Clasificación de empleados (script 774).
//   Una fila por empleado y una columna por clasificación (administrativos, ventas, técnicos, mantenimiento, cultivo, avícola y
//   las propias): se marca a cuál pertenece. Arriba, cada clasificación con su personal, su costo mensual y su última nómina;
//   desde ahí se abre su planilla. No cambia el área de la nómina, que define la cuenta del gasto.
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM;
  const { num, q, sum, col, MES, empresaDe, nombre, botonesExp, exportar, baseNomina, deptoTxt, G, faltaScript } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`, err = (e) => window.UI.traducirError(e), aviso = (t) => window.FIN.aviso(t);
  const costo = (e) => num(e.salario_base) + num(e.bonificacion);
  const opc = (xs, v) => xs.map(([k, t]) => `<option value="${esc(String(k))}" ${String(v) === String(k) ? 'selected' : ''}>${esc(t)}</option>`).join('');

  window.PANTALLAS['nom-clasificaciones'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Clasificación de empleados', icono: 'ti-tags', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje ncl', grupo: 'Nóminas, Planillas y RRHH · Catálogos' }), { sb } = ctx;
    const f = { estado: 'ACTIVO', depto: '', clase: '', q: '' }; let B = null, plas = [], turno = 0; const cambios = new Map();
    const clase = (e) => (cambios.has(e.id) ? cambios.get(e.id) : e.clasificacion_id) || 0;
    const puesto = (e) => B.puestos.find((p) => p.id === e.puesto_id)?.nombre || '';
    const enUso = () => B.clases.filter((c) => c.activo || B.empleados.some((e) => clase(e) === c.id));
    const nom = (c) => (c.clave ? esc(c.nombre) : `<span class="notranslate">${esc(c.nombre)}</span>`);

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      cambios.clear();
      if (!ctx.sel.loc) { B = null; ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-tags'); return; }
      const yo = ++turno; let b, r; ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { b = await baseNomina(ctx); r = await sb.from('nom_planillas').select('id, numero, tipo, anio, mes, quincena, estado, clasificacion_id').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').not('clasificacion_id', 'is', null).order('anio', { ascending: false }).order('mes', { ascending: false }).order('numero', { ascending: false }); if (r.error) throw r.error; }
      catch (e) { if (yo !== turno) return; if (/clasificacion/.test(e?.message || '')) { ctx.pDet.innerHTML = '<p class="vacio">Falta instalar el script 774 (Clasificación de empleados) en Supabase.</p>'; return; } return faltaScript(ctx, e); }
      if (yo !== turno || !cont.isConnected) return; B = b; plas = r.data || []; filtros(); pintar();
    }
    function filtros() {
      ctx.filtros(`<label class="campo"><span>Estado</span><select name="estado">${opc([['ACTIVO', 'Activos'], ['SUSPENDIDO', 'Suspendidos'], ['BAJA', 'De baja'], ['TODOS', 'Todos']], f.estado)}</select></label>
        <label class="campo"><span>Unidad organizacional</span><select name="depto"><option value="">Todas</option>${opc(B.deptos.map((d) => [d.id, d.nombre]), f.depto)}</select></label>
        <label class="campo"><span>Clasificación</span><select name="clase"><option value="">Todas</option>${opc(enUso().map((c) => [c.id, c.nombre]), f.clase)}${B.empleados.some((e) => !clase(e)) ? opc([['0', 'Sin clasificar']], f.clase) : ''}</select></label>
        <label class="campo"><span>Buscar</span><input type="search" name="q" value="${esc(f.q)}" placeholder="Código, nombre o puesto"></label>`,
      `${ctx.admin ? `<button type="button" class="boton secundario-sm" data-accion="nueva">${ico('ti-plus')} Nueva clasificación</button>` : ''}${botonesExp}`);
    }
    const visibles = () => { const t = f.q.trim().toLowerCase(); return B.empleados.filter((e) => (f.estado === 'TODOS' || e.estado === f.estado) && (!f.depto || String(e.departamento_id) === f.depto) && (!f.clase || String(clase(e)) === f.clase) && (!t || `${e.codigo} ${nombre(e)} ${puesto(e)}`.toLowerCase().includes(t))); };
    const act = (c) => B.empleados.filter((e) => e.estado === 'ACTIVO' && clase(e) === c.id);
    function tarjetas() {
      return enUso().map((c) => {
        const xs = act(c), p = plas.find((x) => x.clasificacion_id === c.id);
        return `<div class="ncl-c ${String(c.id) === f.clase ? 'sel' : ''}"><button type="button" class="ncl-n" data-ver="${c.id}" aria-pressed="${String(c.id) === f.clase}"><b>${nom(c)}</b><span>${xs.length} activo(s)</span><strong>${q(sum(xs.map(costo)))}</strong></button>
          <small>${p ? `Última nómina: No. ${p.numero} · ${MES[p.mes - 1]} ${p.anio}` : 'Sin nómina propia'}</small>
          <div><button type="button" class="boton secundario-sm" data-nomina="${c.id}" ${xs.length ? '' : 'disabled'}>${ico('ti-file-dollar')} Su nómina</button>${ctx.admin ? `<button type="button" class="icono-boton" data-editar="${c.id}" title="Editar la clasificación" aria-label="Editar la clasificación">${ico('ti-pencil')}</button>` : ''}</div></div>`;
      }).join('');
    }
    function pintar() {
      const caja = ctx.pDet.querySelector('.ncl-t'), y = caja?.scrollTop || 0, xs = visibles(), cs = enUso(), ed = ctx.admin;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><div class="ncl-cs">${tarjetas()}</div>
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla nm-tabla ncl-t"><table><thead><tr><th class="num">Código</th><th>Empleado</th><th>Unidad organizacional</th><th>Puesto</th>${cs.map((c) => `<th class="ncl-m">${nom(c)}</th>`).join('')}</tr></thead>
        <tbody>${xs.map((e) => `<tr data-id="${e.id}" class="${cambios.has(e.id) ? 'ncl-cam' : ''}${e.estado === 'BAJA' ? ' pc-anulada' : ''}"><td class="num">${e.codigo}</td><td class="notranslate"><b>${esc(nombre(e))}</b></td><td>${esc(deptoTxt(B, e.departamento_id) || '—')}</td><td>${esc(puesto(e) || '—')}</td>${cs.map((c) => `<td class="ncl-m"><label><input type="radio" name="c${e.id}" value="${c.id}" ${clase(e) === c.id ? 'checked' : ''} ${ed && c.activo ? '' : 'disabled'} aria-label="${esc(`${nombre(e)}: ${c.nombre}`)}"><span>${nom(c)}</span></label></td>`).join('')}</tr>`).join('') || `<tr><td colspan="${4 + cs.length}" class="tk-vacio">No hay empleados con estos filtros.</td></tr>`}</tbody></table></div>
        <footer class="ncl-pie"><span>${xs.length} empleado(s)</span><span class="ncl-aviso">${cambios.size ? `${cambios.size} cambio(s) sin guardar` : 'El empleado se paga en la nómina de su clasificación. El área, que define la cuenta del gasto, no cambia.'}</span>${ed ? `<button type="button" class="boton secundario-sm" data-accion="deshacer" ${cambios.size ? '' : 'disabled'}>Deshacer</button><button type="button" class="boton primario-sm" data-accion="guardar" ${cambios.size ? '' : 'disabled'}>${ico('ti-device-floppy')} Guardar</button>` : ''}</footer></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); const n = ctx.pDet.querySelector('.ncl-t'); if (n) n.scrollTop = y;
    }
    async function guardar() {
      const { data, error } = await sb.rpc('nom_empleados_clasificar', { p_localidad: ctx.sel.loc, p: [...cambios].map(([empleado_id, clasificacion_id]) => ({ empleado_id, clasificacion_id })) });
      if (error) return aviso(err(error)); await cargar(); aviso(`Clasificación guardada: ${data} empleado(s)`);
    }
    function ventana(c) {
      const m = document.createElement('div'); m.className = 'sl-modal';
      m.innerHTML = `<div class="sl-modal-c ncl-modal" role="dialog" aria-modal="true" aria-label="Clasificación"><header><b>${c ? 'Editar clasificación' : 'Nueva clasificación'}</b><button type="button" class="boton secundario-sm" data-cerrar>Cerrar</button></header>
        <form novalidate><label class="campo"><span>Nombre</span><input type="text" name="nombre" maxlength="60" value="${esc(c?.nombre || '')}" placeholder="Ejemplo: BODEGA"></label>${c ? `<label class="pc-check"><input type="checkbox" name="activo" ${c.activo ? 'checked' : ''}> Activa</label>` : ''}<button type="submit" class="boton primario-sm">${ico('ti-device-floppy')} Guardar</button></form></div>`;
      const tecla = (ev) => { if (ev.key === 'Escape') cerrar(); }, cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); };
      m.addEventListener('click', (ev) => { if (ev.target === m || ev.target.closest('[data-cerrar]')) cerrar(); });
      m.addEventListener('submit', async (ev) => {
        ev.preventDefault(); const el = ev.target.elements, b = ev.target.querySelector('[type=submit]'); b.disabled = true;
        const { error } = await sb.rpc('nom_clasificacion_guardar', { p_id: c?.id ?? null, p_localidad: ctx.sel.loc, p_nombre: el.nombre.value, p_activo: el.activo ? el.activo.checked : true });
        if (error) { b.disabled = false; return aviso(err(error)); }
        // Lo que estaba marcado sin guardar se conserva.
        const pend = [...cambios]; cerrar(); await cargar(); pend.forEach(([k, v]) => cambios.set(k, v)); if (pend.length) pintar(); aviso('Grupo de empleados guardado');
      });
      document.addEventListener('keydown', tecla); document.body.append(m); m.querySelector('input').focus();
    }
    const cfg = () => { const cs = enUso(), xs = visibles().sort((a, b) => cs.findIndex((c) => c.id === clase(a)) - cs.findIndex((c) => c.id === clase(b)) || a.codigo - b.codigo), filas = [];
      [...cs, { id: 0, nombre: 'SIN CLASIFICAR' }].forEach((c) => { const g = xs.filter((e) => clase(e) === c.id); if (!g.length) return; filas.push({ valores: [`${c.nombre} · ${g.length}`], tipo: 'grupo', combinar: true }); g.forEach((e) => filas.push({ valores: [String(e.codigo), nombre(e), deptoTxt(B, e.departamento_id) || '', puesto(e), e.estado, num(e.salario_base), num(e.bonificacion), costo(e)] })); filas.push({ valores: ['', `Total ${c.nombre}`, '', '', '', sum(g.map((e) => num(e.salario_base))), sum(g.map((e) => num(e.bonificacion))), sum(g.map(costo))], tipo: 'subtotal' }); });
      const barras = (t, val, txt) => G().barras(t, cs.map((c) => { const v = val(xs.filter((e) => clase(e) === c.id)); return { etiqueta: c.nombre, valor: v, texto: txt(v) }; }).filter((x) => x.valor), G().COLORES.VERDE);
      return { titulo: 'Clasificación de empleados', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Clasificación', archivo: 'clasificacion_empleados', parametros: [`Empresa: ${empresaDe(ctx)}`, `Clasificación: ${f.clase === '0' ? 'Sin clasificar' : N.claseTxt(B, f.clase, 'Todas')}`, `Al ${fmt.fechaDia(fmt.hoy())}`], firmas: ['Elaboró', 'Revisó', 'Autorizó'],
        columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 34), col('Unidad organizacional', 'texto', 24), col('Puesto', 'texto', 26), col('Estado', 'texto', 11), col('Salario', 'monto', 13), col('Bonificación', 'monto', 13), col('Total mensual', 'monto', 14)], filas,
        graficas: [barras('Empleados por clasificación', (g) => g.length, String), barras('Costo mensual por clasificación (Q)', (g) => sum(g.map(costo)), q)] }; };
    cont.addEventListener('change', (ev) => {
      const t = ev.target, cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') { f.depto = ''; f.clase = ''; return cargar(); } if (!B) return;
      if (t.closest('.bk-filtros')) { if (t.name === 'q' || !(t.name in f)) return; f[t.name] = t.value; return pintar(); }
      const tr = t.closest('tr[data-id]'); if (!tr || t.type !== 'radio') return;
      const e = B.empleados.find((x) => x.id === Number(tr.dataset.id)), v = Number(t.value); if (v === e.clasificacion_id) cambios.delete(e.id); else cambios.set(e.id, v);
      pintar(); ctx.pDet.querySelector(`tr[data-id="${e.id}"] input:checked`)?.focus({ preventScroll: true });
    });
    cont.addEventListener('input', (ev) => { if (ev.target.name === 'q' && B) { f.q = ev.target.value; pintar(); } });
    cont.addEventListener('click', async (ev) => {
      if (!B) return; const ex = ev.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, true);
      const v = ev.target.closest('[data-ver]'); if (v) { f.clase = f.clase === v.dataset.ver ? '' : v.dataset.ver; filtros(); return pintar(); }
      const ed = ev.target.closest('[data-editar]'); if (ed) return ventana(B.clases.find((c) => c.id === Number(ed.dataset.editar)));
      const nn = ev.target.closest('[data-nomina]'); if (nn) { if (cambios.size && !confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?')) return; N.abrirClase = Number(nn.dataset.nomina); location.hash = '#/nominas/nom-planilla'; return; }
      const a = ev.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'nueva') ventana(null); else if (a === 'deshacer') { cambios.clear(); pintar(); } else if (a === 'guardar') { ev.target.closest('button').disabled = true; await guardar(); pintar(); }
    });
    iniciar();
  };
})();
