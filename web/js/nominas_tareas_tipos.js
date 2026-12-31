// Nóminas › Catálogos › Tareas y actividades › Tipos de actividades por negocio (script 775).
//   Avícola, Cultivo y los negocios que agregue la empresa, cada uno en grupos. Cada actividad del catálogo puede llevar su tipo,
//   y el tablero y el reporte la agrupan por él. «Cargar catálogo sugerido» agrega los tipos que falten, sin tocar los que ya están.
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM, { col, kpi, botonesExp, exportar, empresaDe } = N, { op, campo, lista, ico, dato } = window.NOM_TAREAS;
  window.PANTALLAS = window.PANTALLAS || {};
  const SUG = ['AVÍCOLA', 'CULTIVO'], ICO = { AVÍCOLA: 'ti-egg', CULTIVO: 'ti-plant-2' };
  const falta = (e) => (/nom_tarea_tipo/.test(e?.message || '') && /find|exist|schema/.test(e?.message || '') ? 'Falta instalar el script 775 (Tipos de actividades) en Supabase.' : window.UI.traducirError(e)), aviso = (t) => window.FIN.aviso(t);
  window.PANTALLAS['nom-tareas-tipos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Tipos de actividades por negocio', icono: 'ti-category', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant ntt', grupo: 'Nóminas · Catálogos' }), { sb } = ctx;
    const f = { negocio: '', estado: 'ACTIVOS', q: '' }; let xs = null, uso = new Map(), turno = 0;
    const negocios = () => [...new Set(xs.map((x) => x.negocio))];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      xs = null; if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-category'); return; }
      const mio = ++turno, loc = ctx.sel.loc; ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { const [a, b] = await Promise.all([dato(sb.from('nom_tarea_tipos').select('*').eq('localidad_id', loc).order('codigo')), dato(sb.from('nom_tareas').select('id, tipo_actividad_id').eq('localidad_id', loc))]); if (mio !== turno || !cont.isConnected) return;
        xs = a; uso = new Map(); b.forEach((t) => uso.set(t.tipo_actividad_id, (uso.get(t.tipo_actividad_id) || 0) + 1)); } catch (e) { if (mio === turno) ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; return; }
      if (f.negocio && !negocios().includes(f.negocio)) f.negocio = ''; filtros(); pintar();
    }
    function filtros() {
      const faltan = SUG.filter((n) => !negocios().includes(n));
      ctx.filtros(`${lista('Tipo de negocio', 'negocio', negocios().map((n) => [n, n]), f.negocio)}${campo('Estado', `<select name="estado">${op([['ACTIVOS', 'Activos'], ['INACTIVOS', 'Inactivos'], ['', 'Todos']], f.estado)}</select>`)}${campo('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="Tipo, grupo o descripción">`)}`,
        `${ctx.admin ? `<button type="button" class="boton primario-sm" data-accion="nuevo">${ico('ti-plus')} Nuevo tipo</button>${faltan.map((n) => `<button type="button" class="boton secundario-sm" data-sugerido="${n}">${ico(ICO[n])} ${n === 'AVÍCOLA' ? 'Cargar catálogo avícola' : 'Cargar catálogo de cultivo'}</button>`).join('')}` : ''}<a class="boton secundario-sm" href="#/nominas/nom-tareas">${ico('ti-checklist')} Actividades</a>${botonesExp}`);
    }
    const visibles = () => { const q = f.q.trim().toUpperCase(); return xs.filter((x) => (!f.negocio || x.negocio === f.negocio) && (!f.estado || x.activo === (f.estado === 'ACTIVOS')) && (!q || `${x.negocio} ${x.grupo} ${x.nombre} ${x.descripcion || ''}`.toUpperCase().includes(q))); };
    const grupos = (ys) => { const m = new Map(); ys.forEach((x) => { const k = `${x.negocio}|${x.grupo}`; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return [...m.values()].sort((a, b) => negocios().indexOf(a[0].negocio) - negocios().indexOf(b[0].negocio)); };
    const act = (id) => uso.get(id) || 0;
    function pintar() {
      const ys = visibles(), gs = grupos(ys), y = ctx.pDet.querySelector('.ntt-gs')?.scrollTop || 0;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><div class="ec-kpis">${kpi('Tipos de actividades', ys.length, 'ec-fin')}${negocios().map((n) => kpi(n, ys.filter((x) => x.negocio === n).length)).join('')}${kpi('Actividades que los usan', ys.reduce((s, x) => s + act(x.id), 0))}${kpi('Actividades sin tipo', act(null), act(null) ? 'ec-alerta' : '')}</div>
        <div class="ntt-gs"><div class="ntt-cs">${gs.map((g) => `<section class="ntt-g"><header>${ico(ICO[g[0].negocio] || 'ti-category')}<h3>${esc(g[0].grupo)}</h3><small>${esc(g[0].negocio)}</small></header>${g.map((x) => `<article data-id="${x.id}" class="${x.activo ? '' : 'ntt-in'}"><div><b>${esc(x.nombre)}</b>${x.descripcion ? `<p>${esc(x.descripcion)}</p>` : ''}</div><button type="button" class="ntt-u" data-ver="${x.id}" title="Ver sus actividades" ${act(x.id) ? '' : 'disabled'}>${ico('ti-checklist')} <strong>${act(x.id)}</strong></button>${ctx.admin ? `<button type="button" class="icono-boton" data-accion="editar" title="Modificar" aria-label="Modificar">${ico('ti-pencil')}</button>` : ''}</article>`).join('')}</section>`).join('') || `<p class="vacio">${xs.length ? 'No hay tipos de actividades con ese filtro.' : 'Todavía no hay tipos de actividades. Carga el catálogo sugerido o agrega el primero.'}</p>`}</div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); const n = ctx.pDet.querySelector('.ntt-gs'); if (n) n.scrollTop = y;
    }
    function editar(x) {
      window.UI.formulario({ titulo: x ? 'Modificar tipo de actividad' : 'Nuevo tipo de actividad', subtitulo: 'Con el negocio y el grupo se ordena el catálogo. Elige uno que ya exista o escribe otro.', columnas: 6, valores: x || { negocio: f.negocio, grupo: '', activo: true },
        campos: [{ nombre: 'negocio', etiqueta: 'Tipo de negocio', requerido: true, max: 60, ancho: 2 }, { nombre: 'grupo', etiqueta: 'Grupo de actividades', requerido: true, max: 80, ancho: 4 }, { nombre: 'nombre', etiqueta: 'Tipo de actividad', requerido: true, max: 80, ancho: 6 }, { nombre: 'descripcion', etiqueta: 'Qué comprende', tipo: 'area', ancho: 6 }, { nombre: 'activo', etiqueta: 'Activo', tipo: 'casilla', ancho: 3 }],
        alPreparar(form) {
          const E = form.elements, dl = (n, vs) => { const d = document.createElement('datalist'); d.id = `ntt-${n}`; form.append(d); E[n].setAttribute('list', d.id); const p = () => { d.innerHTML = [...new Set(vs())].map((v) => `<option value="${esc(v)}"></option>`).join(''); }; p(); return p; };
          dl('negocio', () => [...SUG, ...negocios()]); const g = dl('grupo', () => xs.filter((y) => !E.negocio.value || y.negocio === E.negocio.value.trim().toUpperCase()).map((y) => y.grupo)); E.negocio.addEventListener('input', g); E.descripcion.maxLength = 400;
        },
        alGuardar: async (d) => { const { error } = await sb.rpc('nom_tarea_tipo_guardar', { p_id: x?.id || null, p_localidad: ctx.sel.loc, p: d }); if (error) throw new Error(falta(error)); aviso('Tipo de actividad guardado'); await cargar(); } });
    }
    const cfg = () => ({ titulo: 'Tipos de actividades por negocio', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Tipos', archivo: 'tipos_de_actividades', parametros: [`Empresa: ${empresaDe(ctx)}`, `Tipo de negocio: ${f.negocio || 'Todos'}`, `Al ${fmt.fechaDia(fmt.hoy())}`],
      columnas: [col('Código', 'texto', 8), col('Tipo de actividad', 'texto', 34), col('Qué comprende', 'texto', 80), col('Actividades', 'numero', 12), col('Estado', 'texto', 10)],
      filas: grupos(visibles()).flatMap((g) => [{ valores: [`${g[0].negocio} · ${g[0].grupo}`], tipo: 'grupo', combinar: true }, ...g.map((x) => ({ valores: [String(x.codigo), x.nombre, x.descripcion || '', act(x.id), x.activo ? 'ACTIVO' : 'INACTIVO'] }))]),
      graficas: [N.G().barras('Actividades por tipo', visibles().filter((x) => act(x.id)).sort((a, b) => act(b.id) - act(a.id)).slice(0, 15).map((x) => ({ etiqueta: x.nombre, valor: act(x.id), texto: String(act(x.id)) })), N.G().COLORES.VERDE)] });
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { f.negocio = ''; return cargar(); } const n = e.target.name; if (!xs || !(n in f) || n === 'q' || !e.target.closest('.bk-filtros')) return; f[n] = e.target.value; pintar(); });
    cont.addEventListener('input', (e) => { if (e.target.name === 'q' && xs) { f.q = e.target.value; pintar(); } });
    cont.addEventListener('click', async (e) => {
      if (!xs) return; const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, true);
      const s = e.target.closest('[data-sugerido]'); if (s) { s.disabled = true; const { data, error } = await sb.rpc('nom_tarea_tipos_cargar', { p_localidad: ctx.sel.loc, p_negocio: s.dataset.sugerido }); if (error) { s.disabled = false; return aviso(falta(error)); } await cargar(); return aviso(`Tipos de actividades agregados: ${data}`); }
      const v = e.target.closest('[data-ver]'); if (v) { N.abrirTipo = Number(v.dataset.ver); location.hash = '#/nominas/nom-tareas'; return; }
      const a = e.target.closest('[data-accion]'); if (a?.dataset.accion === 'nuevo') editar(null); if (a?.dataset.accion === 'editar') editar(xs.find((x) => x.id === Number(a.closest('[data-id]').dataset.id)));
    });
    iniciar();
  };
})();
