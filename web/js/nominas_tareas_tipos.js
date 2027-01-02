// Tipos de actividades (scripts 775 y 778). Cada actividad del catálogo puede llevar su tipo, y el tablero y el reporte la agrupan por él.
//   · Nóminas, Planillas y RRHH › Catálogos: una pestaña por negocio. · Catálogos de cada sistema (Cultivo, Avícola, Rutas…): solo los de ese sistema.
//   Dentro de cada negocio hay una paleta por grupo; al elegir una se ven sus tipos con las actividades que los usan.
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM, { col, kpi, botonesExp, exportar, empresaDe } = N, { op, campo, lista, ico, dato } = window.NOM_TAREAS;
  window.PANTALLAS = window.PANTALLAS || {};
  const NEG = { AVÍCOLA: ['Avícola', 'ti-egg'], CULTIVO: ['Cultivo', 'ti-plant-2'], DISTRIBUCIÓN: ['Distribución y rutas', 'ti-truck-delivery'], CRÉDITOS: ['Créditos', 'ti-pig-money'], LOTIFICACIONES: ['Lotificaciones', 'ti-map-2'], HOSPITAL: ['Hospital', 'ti-building-hospital'], CLÍNICAS: ['Clínicas médicas', 'ti-stethoscope'], ALMACENES: ['Almacenes y logística', 'ti-building-warehouse'] }, SUG = Object.keys(NEG);
  const nomNeg = (n) => NEG[n]?.[0] || n, icoNeg = (n) => NEG[n]?.[1] || 'ti-briefcase';
  // Icono de cada grupo por lo que dice su nombre; el color va por su lugar en el negocio.
  const ICG = [[/UBICACIÓN/, 'ti-truck-loading'], [/PREPARACIÓN DE PEDIDOS/, 'ti-basket'], [/DESPACHO Y/, 'ti-truck-delivery'], [/EXISTENCIAS/, 'ti-clipboard-list'], [/ORDEN Y EQUIPO/, 'ti-forklift'], [/HUEVO/, 'ti-egg'], [/GALLINA|AVES/, 'ti-feather'], [/ESQUEMA/, 'ti-building-store'], [/ALIMENTO/, 'ti-grain'], [/TERRENO|OBRA/, 'ti-shovel'], [/PLÁNTULA|TRASPLANTE/, 'ti-seeding'], [/LABORES/, 'ti-tools'], [/RIEGO|SERVICIOS/, 'ti-droplet'], [/FITO/, 'ti-bug'], [/COSECHA/, 'ti-basket'], [/CIERRE|REGISTRO|ADMINISTRACIÓN/, 'ti-clipboard-check'], [/RUTAS/, 'ti-route'], [/ENTREGA/, 'ti-package'], [/VEHÍCULO/, 'ti-truck'], [/ASOCIADO/, 'ti-users'], [/OTORGA/, 'ti-file-certificate'], [/COBRO|RECUPERA/, 'ti-cash'], [/CARTERA/, 'ti-folder-check'], [/VENTA/, 'ti-home-dollar'], [/PACIENTE/, 'ti-user-heart'], [/QUIRÓFANO/, 'ti-heart-rate-monitor'], [/LIMPIEZA/, 'ti-spray'], [/FARMACIA|CLÍNICO/, 'ti-pill']];
  const icoGru = (g) => ICG.find(([r]) => r.test(g))?.[1] || 'ti-category', COL = ['#1f7a5a', '#b45f06', '#2f6fd0', '#7a4fb5', '#0f7f8c', '#b23a5e', '#5d6b1e', '#4a5a72'];
  const falta = (e) => (/nom_tarea_tipo/.test(e?.message || '') && /find|exist|schema/.test(e?.message || '') ? 'Falta instalar el script 775 (Tipos de actividades) en Supabase.' : window.UI.traducirError(e)), aviso = (t) => window.FIN.aviso(t);
  // fijo: negocio del sistema desde el que se abre; sin él, todos los negocios en pestañas.
  const pantalla = (titulo, grupo, fijo) => function (cont) {
    const ctx = montar(cont, { titulo, icono: 'ti-category', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant ntt', grupo }), { sb } = ctx;
    let tareas = []; const f = { negocio: fijo || '', grupo: '', estado: 'ACTIVOS', q: '' }; let xs = null, uso = new Map(), turno = 0;
    const negocios = () => { const n = new Set(xs.map((x) => x.negocio)); return [...SUG.filter((k) => n.delete(k)), ...n]; }, MOD = { AVÍCOLA: 'avicola', CULTIVO: 'cultivo' }, faltan = () => SUG.filter((n) => !negocios().includes(n) && (!MOD[n] || window.FIN.conModulo?.(ctx.localidad(ctx.sel.loc), MOD[n]) !== false));
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      xs = null; if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-category'); return; }
      const mio = ++turno, loc = ctx.sel.loc; ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { const [a, b] = await Promise.all([dato(sb.from('nom_tarea_tipos').select('*').eq('localidad_id', loc).order('codigo')), dato(sb.from('nom_tareas').select('id, codigo, nombre, activo, tipo_actividad_id').eq('localidad_id', loc))]); if (mio !== turno || !cont.isConnected) return;
        xs = a; tareas = b.filter((t) => t.activo !== false); uso = new Map(); tareas.forEach((t) => uso.set(t.tipo_actividad_id, (uso.get(t.tipo_actividad_id) || 0) + 1)); } catch (e) { if (mio === turno) ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; return; }
      if (!fijo && f.negocio !== '+' && !negocios().includes(f.negocio)) f.negocio = negocios()[0] || '+'; filtros(); pintar();
    }
    function filtros() {
      ctx.filtros(`${campo('Estado', `<select name="estado">${op([['ACTIVOS', 'Activos'], ['INACTIVOS', 'Inactivos'], ['', 'Todos']], f.estado)}</select>`)}${campo('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="Tipo, grupo o descripción">`)}`,
        `${ctx.admin ? `<button type="button" class="boton primario-sm" data-accion="nuevo">${ico('ti-plus')} Nuevo tipo</button>` : ''}${irActs ? `<a class="boton secundario-sm" href="#/nominas/nom-tareas">${ico('ti-checklist')} Tareas y Actividades</a>` : ''}${botonesExp}`);
    }
    const irActs = window.FIN.puedeVerModulo('nominas');
    const visibles = () => { const q = f.q.trim().toUpperCase(); return xs.filter((x) => x.negocio === f.negocio && (!f.grupo || x.grupo === f.grupo) && (!f.estado || x.activo === (f.estado === 'ACTIVOS')) && (!q || `${x.negocio} ${x.grupo} ${x.nombre} ${x.descripcion || ''}`.toUpperCase().includes(q))); };
    const grupos = (ys) => { const m = new Map(); ys.forEach((x) => { if (!m.has(x.grupo)) m.set(x.grupo, []); m.get(x.grupo).push(x); }); return [...m.values()]; };
    const act = (id) => uso.get(id) || 0;
    const sugerir = (n) => `<article class="ntt-su">${ico(icoNeg(n))}<div><b>${esc(nomNeg(n))}</b><p>Trae los tipos de actividades sugeridos para este negocio; después los ajustas.</p></div>${ctx.admin ? `<button type="button" class="boton primario-sm" data-sugerido="${n}">${ico('ti-download')} Cargar catálogo</button>` : ''}</article>`;
    function pintar() {
      const g0 = f.grupo; f.grupo = ''; const todos = visibles(); f.grupo = todos.some((x) => x.grupo === g0) ? g0 : ''; const ys = visibles(), P = grupos(todos), nA = (zs) => zs.reduce((s, x) => s + act(x.id), 0);
      // El color sigue al grupo aunque haya un filtro puesto.
      const orden = [...new Set(xs.filter((x) => x.negocio === f.negocio).map((x) => x.grupo))], color = (g) => COL[orden.indexOf(g) % COL.length], y = ctx.pDet.querySelector('.ntt-gs')?.scrollTop || 0;
      const tabs = fijo ? '' : `<nav class="cre-tabs ntt-tabs" role="tablist">${negocios().map((n) => `<button type="button" role="tab" data-neg="${esc(n)}" class="${n === f.negocio ? 'activa' : ''}" aria-selected="${n === f.negocio}">${ico(icoNeg(n))} <span>${esc(nomNeg(n))}</span> (${xs.filter((x) => x.negocio === n && x.activo).length})</button>`).join('')}${ctx.admin && faltan().length ? `<button type="button" role="tab" data-neg="+" class="${f.negocio === '+' ? 'activa' : ''}" aria-selected="${f.negocio === '+'}">${ico('ti-plus')} Agregar negocio</button>` : ''}</nav>`;
      const tarjeta = (x) => { const as = f.grupo ? tareas.filter((t) => t.tipo_actividad_id === x.id) : [];
        return `<article data-id="${x.id}" class="${x.activo ? '' : 'ntt-in'}"><div><b class="notranslate">${esc(x.nombre)}</b>${x.descripcion ? `<p class="notranslate">${esc(x.descripcion)}</p>` : ''}${f.grupo ? (as.length ? `<ul class="notranslate">${as.map((t) => `<li>${esc(t.nombre)}</li>`).join('')}</ul>` : '<p class="ntt-no">Ninguna actividad lo usa todavía.</p>') : ''}</div><button type="button" class="ntt-u" data-ver="${x.id}" title="Ver sus actividades" ${act(x.id) && irActs ? '' : 'disabled'}>${ico('ti-checklist')} <strong>${act(x.id)}</strong></button>${ctx.admin ? `<button type="button" class="icono-boton" data-accion="editar" title="Modificar" aria-label="Modificar">${ico('ti-pencil')}</button>` : ''}</article>`; };
      const paleta = (g, zs, c, ic) => `<button type="button" data-gru="${esc(g)}" style="--c:${c}" class="${g === f.grupo ? 'activa' : ''}" aria-pressed="${g === f.grupo}">${ico(ic)}<span><b${g ? ' class="notranslate"' : ''}>${g ? esc(g) : 'Todos los grupos'}</b><small>${zs.length} tipos · ${nA(zs)} actividades</small></span></button>`;
      const cuerpo = f.negocio === '+' ? `<div class="ntt-sus">${faltan().map(sugerir).join('')}</div>`
        : !xs.some((x) => x.negocio === f.negocio) ? (SUG.includes(f.negocio) ? `<div class="ntt-sus">${sugerir(f.negocio)}</div>` : '<p class="vacio">Todavía no hay tipos de actividades.</p>')
          : `<div class="ntt-pal">${paleta('', todos, '#0d2747', 'ti-layout-grid')}${P.map((g) => paleta(g[0].grupo, g, color(g[0].grupo), icoGru(g[0].grupo))).join('')}</div>
        <div class="ntt-gs"><div class="ntt-cs${f.grupo ? ' ntt-uno' : ''}">${grupos(ys).map((g) => `<section class="ntt-g" style="--c:${color(g[0].grupo)}"><header>${ico(icoGru(g[0].grupo))}<h3 class="notranslate">${esc(g[0].grupo)}</h3><small>${g.length}</small></header><div class="ntt-as">${g.map(tarjeta).join('')}</div></section>`).join('') || '<p class="vacio">No hay tipos de actividades con ese filtro.</p>'}</div></div>`;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo">${tabs}${cuerpo}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); const n = ctx.pDet.querySelector('.ntt-gs'); if (n) n.scrollTop = y;
    }
    function editar(x) {
      window.UI.formulario({ titulo: x ? 'Modificar tipo de actividad' : 'Nuevo tipo de actividad', subtitulo: 'Con el negocio y el grupo se ordena el catálogo. Elige uno que ya exista o escribe otro.', columnas: 6, valores: x || { negocio: f.negocio === '+' ? '' : f.negocio, grupo: f.grupo, activo: true },
        campos: [{ nombre: 'negocio', etiqueta: 'Tipo de negocio', requerido: true, max: 60, ancho: 2 }, { nombre: 'grupo', etiqueta: 'Grupo de actividades', requerido: true, max: 80, ancho: 4 }, { nombre: 'nombre', etiqueta: 'Tipo de actividad', requerido: true, max: 80, ancho: 6 }, { nombre: 'descripcion', etiqueta: 'Qué comprende', tipo: 'area', ancho: 6 }, { nombre: 'activo', etiqueta: 'Activo', tipo: 'casilla', ancho: 3 }],
        alPreparar(form) {
          const E = form.elements, dl = (n, vs) => { const d = document.createElement('datalist'); d.id = `ntt-${n}`; form.append(d); E[n].setAttribute('list', d.id); const p = () => { d.innerHTML = [...new Set(vs())].map((v) => `<option value="${esc(v)}"></option>`).join(''); }; p(); return p; };
          dl('negocio', () => [...SUG, ...negocios()]); if (fijo) E.negocio.readOnly = true; const g = dl('grupo', () => xs.filter((y) => !E.negocio.value || y.negocio === E.negocio.value.trim().toUpperCase()).map((y) => y.grupo)); E.negocio.addEventListener('input', g); E.descripcion.maxLength = 400;
        },
        alGuardar: async (d) => { const { error } = await sb.rpc('nom_tarea_tipo_guardar', { p_id: x?.id || null, p_localidad: ctx.sel.loc, p: d }); if (error) throw new Error(falta(error)); aviso('Tipo de actividad guardado'); if (!fijo) f.negocio = String(d.negocio).trim().toUpperCase(); await cargar(); } });
    }
    const cfg = () => ({ titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Tipos', archivo: 'tipos_de_actividades', parametros: [`Empresa: ${empresaDe(ctx)}`, `Tipo de negocio: ${nomNeg(f.negocio)}`, `Grupo: ${f.grupo || 'Todos'}`, `Al ${fmt.fechaDia(fmt.hoy())}`],
      columnas: [col('Código', 'texto', 8), col('Tipo de actividad', 'texto', 34), col('Qué comprende', 'texto', 80), col('Actividades', 'numero', 12), col('Estado', 'texto', 10)],
      filas: grupos(visibles()).flatMap((g) => [{ valores: [g[0].grupo], tipo: 'grupo', combinar: true }, ...g.map((x) => ({ valores: [String(x.codigo), x.nombre, x.descripcion || '', act(x.id), x.activo ? 'ACTIVO' : 'INACTIVO'] }))]),
      graficas: [N.G().barras('Actividades por tipo', visibles().filter((x) => act(x.id)).sort((a, b) => act(b.id) - act(a.id)).slice(0, 15).map((x) => ({ etiqueta: x.nombre, valor: act(x.id), texto: String(act(x.id)) })), N.G().COLORES.VERDE)] });
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { f.negocio = fijo || ''; f.grupo = ''; return cargar(); } const n = e.target.name; if (!xs || !(n in f) || n === 'q' || !e.target.closest('.bk-filtros')) return; f[n] = e.target.value; pintar(); });
    cont.addEventListener('input', (e) => { if (e.target.name === 'q' && xs) { f.q = e.target.value; pintar(); } });
    cont.addEventListener('click', async (e) => {
      if (!xs) return; const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, true);
      const ne = e.target.closest('[data-neg]'); if (ne) { f.negocio = ne.dataset.neg; f.grupo = ''; return pintar(); }
      const gr = e.target.closest('[data-gru]'); if (gr) { f.grupo = gr.dataset.gru; return pintar(); }
      const s = e.target.closest('[data-sugerido]'); if (s) { s.disabled = true; const { data, error } = await sb.rpc('nom_tarea_tipos_cargar', { p_localidad: ctx.sel.loc, p_negocio: s.dataset.sugerido }); if (error) { s.disabled = false; return aviso(falta(error)); } f.negocio = s.dataset.sugerido; await cargar(); return aviso(`Tipos de actividades agregados: ${data}`); }
      const v = e.target.closest('[data-ver]'); if (v) { N.abrirTipo = Number(v.dataset.ver); location.hash = '#/nominas/nom-tareas'; return; }
      const a = e.target.closest('[data-accion]'); if (a?.dataset.accion === 'nuevo') editar(null); if (a?.dataset.accion === 'editar') editar(xs.find((x) => x.id === Number(a.closest('[data-id]').dataset.id)));
    });
    iniciar();
  };
  window.PANTALLAS['nom-tareas-tipos'] = pantalla('Tipos de actividades por negocio', 'Nóminas, Planillas y RRHH · Catálogos');
  [['cul', 'del cultivo', 'Administración de Cultivos', 'CULTIVO'], ['avi', 'avícolas', 'Administración Avícola', 'AVÍCOLA'], ['con', 'de la planta', 'Administración de Concentrados', 'CONCENTRADOS'], ['dr', 'de rutas', 'Distribución y Rutas', 'DISTRIBUCIÓN'], ['cre', 'de créditos', 'Créditos Cooperativa', 'CRÉDITOS'], ['lot', 'de lotificaciones', 'Lotificaciones', 'LOTIFICACIONES'], ['hos', 'del hospital', 'Hospital', 'HOSPITAL'], ['cli', 'de clínicas', 'Clínicas Médicas', 'CLÍNICAS'], ['alm', 'del almacén', 'Almacenes y Logística', 'ALMACENES']]
    .forEach(([s, t, m, n]) => { window.PANTALLAS[`${s}-tipos-actividades`] = pantalla(`Tipos de actividades ${t}`, `${m} · Catálogos`, n); });
})();
