// Nóminas, Planillas y RRHH › Consultas › Tablero de actividades (script 771): qué tiene cada empleado en este momento.
//   Áreas: todas, administrativas, cultivo y avícola. Cada una se agrupa como se trabaja: por unidad, puesto, tipo de empleado, empresa u
//   organización; en cultivo, por invernadero y lote; en avícola, por galpón y lote; y siempre por actividad y tipo de actividad.
//   Se actualiza solo cada minuto mientras la pantalla está a la vista.
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM, { TIPOS, de, op, campo, lista, ico, falta, cuando } = window.NOM_TAREAS;
  const { col, kpi, botonesExp, exportar } = N, G = window.GRAFICAS;
  // Estado del momento: lo pendiente se separa en atrasado, lo que toca ahora y lo que viene después.
  const EST = { ATRASADA: ['Atrasada', 'ti-alert-triangle', 'atr'], AHORA: ['Le toca ahora', 'ti-player-play', 'aho'], PENDIENTE: ['Pendiente', 'ti-clock', 'pen'], 'NO REALIZADA': ['No realizada', 'ti-x', 'no'], REALIZADA: ['Realizada', 'ti-check', 'si'] }, ORDEN = Object.keys(EST);
  const AREAS = [['', 'Todas las áreas', 'ti-layout-grid'], ['ADMINISTRATIVA', 'Áreas administrativas', 'ti-building'], ['PRODUCCIÓN EN FINCAS', 'Cultivo', 'ti-plant-2'], ['PRODUCCIÓN AVÍCOLA', 'Avícola', 'ti-egg']];
  const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  // [rótulo, valor del grupo (vacío = sin dato), texto sin dato, es del empleado]
  const POR = { unidad: ['Unidad o departamento', (e) => e.unidad, 'Sin unidad', 1], puesto: ['Puesto', (e) => e.puesto, 'Sin puesto', 1], tipoEmp: ['Tipo de empleado', (e) => e.tipo, 'Sin tipo de empleado', 1], empresa: ['Empresa', (e) => `${e.loc_codigo} · ${e.empresa}`, '', 1], sucursal: ['Sucursal', (e) => e.sucursal, 'Sin sucursal', 1], org: ['Organización', (e) => `${e.org_codigo} · ${e.organizacion}`, '', 1],
    invernadero: ['Invernadero', (e, t) => t.invernadero, 'Sin invernadero'], nave: ['Galpón', (e, t) => t.nave, 'Sin galpón'], lote: ['Lote', (e, t) => t.lote, 'Sin lote'], actividad: ['Actividad', (e, t) => t.actividad, ''], claseAct: ['Tipo de actividad', (e, t) => t.tipo_act, 'Sin tipo'], tipoAct: ['Periodicidad', (e, t) => de(TIPOS, t.tipo), ''], sistema: ['Sistema', (e, t) => t.sistema, ''] };
  const COMUN = ['unidad', 'puesto', 'tipoEmp', 'empresa', 'sucursal', 'org', 'actividad', 'claseAct', 'tipoAct', 'sistema'], OPC = { '': [...COMUN, 'invernadero', 'nave', 'lote'], ADMINISTRATIVA: COMUN, 'PRODUCCIÓN EN FINCAS': ['invernadero', 'lote', ...COMUN], 'PRODUCCIÓN AVÍCOLA': ['nave', 'lote', ...COMUN] };

  window.PANTALLAS['nom-tareas-tablero'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Tablero de actividades', icono: 'ti-layout-kanban', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant nt-tab', grupo: 'Nóminas, Planillas y RRHH · Consultas' }), { sb } = ctx;
    const f = { org: '', loc: '', q: '', estado: '', por: {} }; let area = '', D = null, turno = 0, alDia = false, cfg = null;
    const por = () => f.por[area] || OPC[area][0];
    async function iniciar() { if (!(await ctx.cargarBase())) return; f.org = String(ctx.sel.org || ''); f.loc = String(ctx.sel.loc || ''); await cargar(); }
    async function cargar(solo) {
      const mio = ++turno; if (!solo) ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { if (!alDia) { const r = await sb.rpc('nom_tareas_al_dia'); if (r.error) throw r.error; alDia = true; }
        const { data, error } = await sb.rpc('nom_tareas_tablero', { p_org: Number(f.org) || null, p_localidad: Number(f.loc) || null }); if (error) throw error; if (mio !== turno || !cont.isConnected) return;
        const a = min(data.ahora), emp = new Map(data.empleados.map((e) => [e.id, e]));
        data.tareas.forEach((t) => { t.e = emp.get(t.emp); const h = t.hora && min(t.hora); t.sit = t.estado !== 'PENDIENTE' ? t.estado : t.fecha < data.dia ? 'ATRASADA' : h == null || h > a ? 'PENDIENTE' : a <= h + Math.max(t.minutos || 0, 60) ? 'AHORA' : 'ATRASADA'; }); data.tareas = data.tareas.filter((t) => t.e); D = data;
      } catch (e) { if (mio === turno && !solo) { D = null; filtros(); ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; } return; }
      if (!solo) filtros(); pintar();
    }
    const orgs = () => ctx.organizaciones.filter((o) => ctx.localidades.some((l) => l.organizacion_id === o.id)), locs = () => ctx.localidades.filter((l) => !f.org || l.organizacion_id === Number(f.org));
    function filtros() {
      ctx.pFil.innerHTML = `<div class="ta-titulo"><span class="tk-icono"><i class="ti ${ctx.icono}" aria-hidden="true"></i></span><div><small>${esc(ctx.grupo)}</small><h2>${esc(ctx.titulo)}</h2></div></div>
        ${lista('Organización', 'org', orgs().map((o) => [o.id, `${o.codigo} · ${o.nombre}`]), f.org, 'Todas')}${lista('Empresa', 'loc', locs().map((l) => [l.id, `${l.codigo} · ${l.nombre_comercial}`]), f.loc, 'Todas')}
        ${campo('Agrupar por', `<select name="por">${op(OPC[area].map((k) => [k, POR[k][0]]), por())}</select>`)}${lista('Estado', 'estado', ORDEN.map((k) => [k, EST[k][0]]), f.estado)}${campo('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="Empleado o actividad">`)}
        <div class="oc-extra"><button type="button" class="boton secundario-sm" data-accion="actualizar">${ico('ti-refresh')} Actualizar</button>${botonesExp}</div>`;
    }
    const coincide = (t, q) => !q || `${t.e.codigo} ${t.e.nombre} ${t.actividad}`.toUpperCase().includes(q);
    const n = (xs, k) => xs.filter((t) => t.sit === k).length;
    function datos() {
      const q = f.q.trim().toUpperCase(), xs = D.tareas.filter((t) => (!area || t.area === area) && (!f.estado || t.sit === f.estado) && coincide(t, q)), [, val, sin, delEmp] = POR[por()], m = new Map();
      const g = (k) => { const t = k || sin; if (!m.has(t)) m.set(t, { t, falta: !k, xs: [], emp: new Map() }); return m.get(t); };
      xs.forEach((t) => { const z = g(val(t.e, t)); z.xs.push(t); if (!z.emp.has(t.emp)) z.emp.set(t.emp, { e: t.e, xs: [] }); z.emp.get(t.emp).xs.push(t); });
      const con = new Set(D.tareas.map((t) => t.emp)), libres = f.estado ? [] : D.empleados.filter((e) => !con.has(e.id) && (!area || e.area === area) && (!q || `${e.codigo} ${e.nombre}`.toUpperCase().includes(q)));
      if (delEmp) libres.forEach((e) => g(val(e)).emp.set(e.id, { e, xs: [] }));
      return { xs, libres, delEmp, gs: [...m.values()].sort((a, b) => a.falta - b.falta || a.t.localeCompare(b.t, 'es', { numeric: true })) };
    }
    // Una etiqueta por actividad: las de «por horas» se juntan, con lo hecho del día y el estado que más urge.
    function pastillas(xs) {
      const m = new Map(); xs.forEach((t) => { const k = `${t.tarea}|${t.fecha}`; if (!m.has(k)) m.set(k, []); m.get(k).push(t); });
      return [...m.values()].map((v) => { const t = [...v].sort((a, b) => ORDEN.indexOf(a.sit) - ORDEN.indexOf(b.sit))[0]; return { t, v }; }).sort((a, b) => ORDEN.indexOf(a.t.sit) - ORDEN.indexOf(b.t.sit) || (a.t.hora || '99').localeCompare(b.t.hora || '99'));
    }
    const pastilla = ({ t, v }) => `<span class="nt-pa ${EST[t.sit][2]}" title="${esc(`${EST[t.sit][0]}${t.lugar ? ` · ${t.lugar}` : ''}`)}">${ico(EST[t.sit][1])}<span class="notranslate">${esc(t.actividad)}</span>${v.length > 1 ? `<b>${n(v, 'REALIZADA')}/${v.length}</b>` : t.fecha < D.dia ? `<b>${fmt.fechaDia(t.fecha).slice(0, 5)}</b>` : t.hora ? `<b>${t.hora}</b>` : ''}</span>`;
    const barra = (xs) => `<span class="nt-ba" role="img" aria-label="${n(xs, 'REALIZADA')} de ${xs.length} realizadas">${ORDEN.slice().reverse().map((k) => (n(xs, k) ? `<i class="${EST[k][2]}" style="flex:${n(xs, k)}"></i>` : '')).join('')}</span>`;
    function pintar() {
      const { xs, libres, delEmp, gs } = datos(), emps = new Set(xs.map((t) => t.emp)).size, caja = ctx.pDet.querySelector('.nt-gs'), y = caja?.scrollTop || 0;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><nav class="cre-tabs" role="tablist">${AREAS.filter(([k]) => !N.AREA_MOD[k] || D.tareas.some((x) => x.area === k) || N.areasDe(ctx).some(([a]) => a === k)).map(([k, t, i]) => `<button type="button" role="tab" data-area="${k}" class="${k === area ? 'activa' : ''}" aria-selected="${k === area}">${ico(i)} ${t} (${new Set(D.tareas.filter((x) => !k || x.area === k).map((x) => x.emp)).size})</button>`).join('')}<span class="nt-hora">${ico('ti-clock')} ${`Al ${fmt.fechaDia(D.dia)} ${D.ahora}`}</span></nav>
        <div class="ec-kpis">${kpi('Empleados con actividades', emps, 'ec-fin')}${kpi('Sin actividades hoy', libres.length)}${kpi('Actividades', xs.length)}${kpi('Realizadas', n(xs, 'REALIZADA'))}${kpi('Le toca ahora', n(xs, 'AHORA'), 'ec-fin')}${kpi('Atrasadas', n(xs, 'ATRASADA'), n(xs, 'ATRASADA') ? 'ec-alerta' : '')}${kpi('Pendientes', n(xs, 'PENDIENTE'))}${kpi('No realizadas', n(xs, 'NO REALIZADA'), n(xs, 'NO REALIZADA') ? 'ec-alerta' : '')}${kpi('Avance del día', xs.length ? `${Math.round(n(xs, 'REALIZADA') / xs.length * 100)} %` : '—', 'ec-fin')}</div>
        <div class="nt-ley">${ORDEN.map((k) => `<span class="nt-pa ${EST[k][2]}">${ico(EST[k][1])}<span>${EST[k][0]}</span></span>`).join('')}</div>
        <div class="nt-gs"><div class="nt-cols">${gs.map((g) => `<section class="nt-g"><header><h3>${esc(g.t)}</h3><small>${`${g.emp.size} empleado(s)`}</small><b>${g.xs.length ? `${n(g.xs, 'REALIZADA')}/${g.xs.length}` : ''}</b>${g.xs.length ? barra(g.xs) : ''}</header><ul>${[...g.emp.values()].map(({ e, xs: v }) => { const p = pastillas(v); return `<li><button type="button" data-emp="${e.id}"><span class="nt-q"><b>${esc(e.nombre)}</b><small>${esc([e.puesto, f.loc ? '' : e.loc_codigo].filter(Boolean).join(' · '))}</small></span><span class="nt-ps">${e.fuera ? `<em>${e.fuera}</em>` : ''}${p.slice(0, 5).map(pastilla).join('')}${p.length > 5 ? `<em>+${p.length - 5} más</em>` : ''}${p.length || e.fuera ? '' : '<em>Sin actividades hoy</em>'}</span></button></li>`; }).join('')}</ul></section>`).join('') || `<p class="vacio">${D.empleados.length ? 'No hay actividades con esos filtros.' : 'Todavía no hay actividades definidas. Créalas en Catálogos › Tareas y Actividades.'}</p>`}</div></div></div>`;
      const nueva = ctx.pDet.querySelector('.nt-gs'); window.CUENTAS_XLSX.ajustarAlto(cont); nueva.scrollTop = y;
      const o = ctx.organizaciones.find((x) => String(x.id) === f.org), l = ctx.localidades.find((x) => String(x.id) === f.loc), T = POR[por()][0];
      cfg = { orgId: Number(f.org) || ctx.sel.org, locId: Number(f.loc) || ctx.sel.loc, titulo: `Tablero de actividades por ${T.toLowerCase()}`, hoja: 'Tablero', archivo: 'tablero_actividades', firmas: ['Elaboró', 'Revisó'], vacio: 'No hay actividades con esos filtros.', parametros: [`Organización: ${o ? `${o.codigo} · ${o.nombre}` : 'Todas'}`, `Empresa: ${l ? `${l.codigo} · ${l.nombre_comercial}` : 'Todas'}`, `Área: ${AREAS.find(([k]) => k === area)[1]}`, `Al ${fmt.fechaDia(D.dia)} ${D.ahora}`],
        columnas: [col(T, 'texto', 30), col('Código', 'texto', 7), col('Empleado', 'texto', 30), col('Puesto', 'texto', 20), col('Actividad', 'texto', 30), col('Periodicidad', 'texto', 14), col('Lugar', 'texto', 28), col('Fecha', 'texto', 11), col('Hora', 'texto', 7), col('Estado', 'texto', 13), col('Observaciones', 'texto', 30)],
        filas: gs.flatMap((g) => [...[...g.emp.values()].flatMap(({ e, xs: v }) => (v.length ? v.map((t) => ({ valores: [g.t, String(e.codigo), e.nombre, e.puesto || '', t.actividad, de(TIPOS, t.tipo), t.lugar || '', fmt.fechaDia(t.fecha), t.hora || '', EST[t.sit][0], [t.motivo, t.observacion].filter(Boolean).join(' · ')], resaltar: t.sit === 'ATRASADA' })) : [{ valores: [g.t, String(e.codigo), e.nombre, e.puesto || '', e.fuera || 'Sin actividades hoy', '', '', '', '', '', ''] }])), ...(g.xs.length ? [{ valores: [`Total ${g.t}`, '', `${g.emp.size} empleado(s)`, '', `${n(g.xs, 'REALIZADA')} de ${g.xs.length} realizadas`, '', '', '', '', `${Math.round(n(g.xs, 'REALIZADA') / g.xs.length * 100)} %`, ''], tipo: 'subtotal' }] : [])]),
        graficas: [G.barras(`Avance por ${T.toLowerCase()} (%)`, gs.filter((g) => g.xs.length).slice(0, 15).map((g) => ({ etiqueta: g.t, valor: Math.round(n(g.xs, 'REALIZADA') / g.xs.length * 100), texto: `${n(g.xs, 'REALIZADA')} de ${g.xs.length}` })))] };
    }
    // Todo lo del empleado, con su justificación, observación y hora de registro.
    function ficha(id) {
      const e = D.empleados.find((x) => x.id === id), xs = D.tareas.filter((t) => t.emp === id), v = document.createElement('div'), antes = document.activeElement; if (!e) return; v.className = 'modal-velo';
      v.innerHTML = `<section class="modal nt-fi" role="dialog" aria-modal="true" aria-label="${esc(e.nombre)}"><header class="modal-cab"><div class="modal-titulo"><h2>${esc(e.nombre)}</h2><small>${esc([e.puesto, e.unidad, `${e.loc_codigo} · ${e.empresa}`, e.sucursal].filter(Boolean).join(' · '))}</small></div><button type="button" class="icono-boton" data-c aria-label="Cerrar">${ico('ti-x')}</button></header>
        <div class="nt-fil">${e.fuera ? `<p>${e.fuera}</p>` : ''}${xs.length ? `<ul>${xs.map((t) => `<li><span class="nt-pa ${EST[t.sit][2]}">${ico(EST[t.sit][1])}<span>${EST[t.sit][0]}</span></span><div><b class="notranslate">${esc(t.actividad)}</b><small>${esc([t.fecha < D.dia ? fmt.fechaDia(t.fecha) : '', t.hora, t.sistema, de(TIPOS, t.tipo), t.lugar].filter(Boolean).join(' · '))}</small>${t.motivo ? `<small>${esc(t.motivo)}</small>` : ''}${t.observacion ? `<p class="notranslate">${esc(t.observacion)}</p>` : ''}</div><time>${t.estado === 'PENDIENTE' ? '' : cuando(t.en)}</time></li>`).join('')}</ul>` : '<p>Sin actividades hoy.</p>'}</div>
        <footer class="modal-pie"><a class="boton secundario-sm" href="#/nominas/nom-tareas-registro" data-c>${ico('ti-list-check')} Registro</a><button type="button" class="boton primario-sm" data-c>Cerrar</button></footer></section>`;
      const fin = () => { v.remove(); antes?.focus?.({ preventScroll: true }); }; v.addEventListener('click', (x) => { if (x.target === v || x.target.closest('[data-c]')) fin(); }); v.addEventListener('keydown', (x) => { if (x.key === 'Escape') fin(); }); document.body.append(v); v.querySelector('footer button').focus();
    }
    cont.addEventListener('change', (e) => { const k = e.target.name, v = e.target.value; if (!e.target.closest('.bk-filtros') || !D) return; if (k === 'por') { f.por[area] = v; return pintar(); } if (k === 'estado') { f.estado = v; return pintar(); } if (k === 'org') Object.assign(f, { org: v, loc: '' }); else if (k === 'loc') f.loc = v; else return; cargar(); });
    cont.addEventListener('input', (e) => { if (e.target.name === 'q' && D) { f.q = e.target.value; pintar(); } });
    cont.addEventListener('click', (e) => {
      const x = e.target.closest('[data-exp]'); if (x) return cfg && exportar(cfg, x.dataset.exp, true); if (e.target.closest('[data-accion="actualizar"]')) return cargar(!!D);
      const a = e.target.closest('[data-area]'); if (a) { area = a.dataset.area; filtros(); return pintar(); } const b = e.target.closest('[data-emp]'); if (b) ficha(Number(b.dataset.emp));
    });
    const reloj = setInterval(() => { if (!cont.isConnected) return clearInterval(reloj); if (D && !document.hidden && !document.querySelector('.modal-velo') && !ctx.pDet.contains(document.activeElement)) cargar(true); }, 60000);
    iniciar();
  };
})();
