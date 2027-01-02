// Administración › Procesos › Depuración de empresas (script 812):
//   empresas de la organización cuya última operación es anterior a una fecha, o que nunca tuvieron, y si se eliminan o se conservan.
//   La pantalla solo registra la decisión: la eliminación se hace con el script de supabase/opcionales.
(function () {
  const { esc } = window.UI, { pantalla, columnas, chip, nombre, tab, ok, suma, cant, C } = window.GESTION;
  const col = (titulo, tipo = 'texto') => ({ titulo, tipo });
  const texto = (t, a, v, h) => ({ t, tipo: 'texto', a, v, h }), num = (t, v, a = 12) => ({ t, tipo: 'num', a, v });
  const DEC = { ELIMINAR: ['Eliminar', 'rojo'], CONSERVAR: ['Conservar', 'verde'], 'POR DECIDIR': ['Por decidir', 'ambar'] };
  const lapiz = (a, id, t, i) => `<button type="button" class="icono-boton" data-accion="${a}" data-id="${id}" title="${t}" aria-label="${t}"><i class="ti ${i}" aria-hidden="true"></i></button>`;
  const pl = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  window.PANTALLAS['depuracion-empresas'] = (cont) => pantalla(cont, { titulo: 'Depuración de empresas', icono: 'ti-building-off', grupo: 'Administración · Procesos', modulo: 'administracion', script: '812 (depuración de empresas)' }, (p) => {
    const f = Object.assign(p.f, { corte: '2025-12-01', ver: '', buscar: '', tab: 'empresas' }); let xs = [], puede = false;
    const est = (x) => (x.estado === 'ELIMINADA' ? ['Eliminada', 'gris'] : DEC[x.decision]), de = (d) => xs.filter((x) => x.estado === 'REGISTRADA' && x.decision === d);
    const vis = () => xs.filter((x) => (!f.ver || (f.ver === 'ELIMINADA' ? x.estado === 'ELIMINADA' : f.ver === 'SIN' ? x.tipo === 'SIN MOVIMIENTO' : x.estado === 'REGISTRADA' && x.decision === f.ver)) && (!f.buscar || pl(`${x.codigo} ${x.nombre} ${x.nit}`).includes(pl(f.buscar))));
    const ult = (x) => (x.ultimo ? p.dia(x.ultimo) : 'Sin operaciones');
    const det = (x) => () => ({ titulo: `${x.codigo} · ${x.nombre || ''}`, sub: x.ultimo ? `Última operación: ${p.dia(x.ultimo)}` : 'Sin operaciones', columnas: [col('Operación'), col('Registros', 'numero'), col('Hasta')], filas: x.detalle.map((d) => ({ valores: [d.tabla, d.n, d.hasta ? p.dia(d.hasta) : ''] })), vacio: 'Esta empresa no tiene operaciones.', nota: [x.motivo, x.decidido_por_nombre && `Decidió: ${x.decidido_por_nombre} · ${p.dia(String(x.decidido_en).slice(0, 10))}`, x.usuarios && `Usuarios: ${x.usuarios}`].filter(Boolean).join(' · ') });
    const lista = (t, ys) => ys.length && (() => ({ titulo: t, columnas: [col('Empresa'), col('NIT'), col('Última operación'), col('Registros', 'numero')], filas: ys.map((x) => ({ valores: [`${x.codigo} · ${x.nombre || ''}`, x.nit || '', ult(x), x.movimientos], det: det(x) })) }));
    const decidir = (ys, d) => p.formulario({ titulo: d === 'ELIMINAR' ? 'Marcar para eliminar' : d === 'CONSERVAR' ? 'Conservar la empresa' : 'Dejar por decidir', icono: d === 'ELIMINAR' ? 'ti-trash' : 'ti-shield-check', boton: 'Guardar', campos: [{ tipo: 'nota', t: ys.length === 1 ? `${ys[0].codigo} · ${ys[0].nombre || ''}` : `Empresas: ${ys.length}` }, ...(d === 'ELIMINAR' ? [{ tipo: 'nota', t: 'Solo queda marcada. Se borra hasta ejecutar el script de eliminación.' }] : []), { n: 'motivo', t: 'Motivo', tipo: 'area', completo: 1, max: 300, v: ys.length === 1 ? ys[0].motivo : '' }],
      guardar: async (r) => { ok(await p.sb.rpc('empresas_depuracion_decidir', { p_ids: ys.map((x) => x.id), p_decision: d, p_motivo: r.motivo })); window.FIN.aviso('Decisión guardada'); await p.cargar(true); } });
    return {
      filtros: () => p.fecha('corte', 'Sin operaciones desde', p.hoy) + p.select('ver', 'Mostrar', [['', 'Todas'], ['ELIMINAR', 'Por eliminar'], ['POR DECIDIR', 'Por decidir'], ['CONSERVAR', 'Se conservan'], ['SIN', 'Sin operaciones'], ['ELIMINADA', 'Eliminadas']]) + `<label class="campo"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Código, nombre o NIT"></label>`,
      acciones: () => (puede ? p.boton('revisar', 'ti-refresh', xs.length ? 'Revisar de nuevo' : 'Registrar listado', 'primario-sm') : ''),
      async cargar() {
        puede = !!window.FIN.esGlobal?.();
        const org = p.ctx.localidad(p.ctx.sel.loc)?.organizacion_id;
        xs = ok(await p.sb.from('empresas_depuracion').select('*').eq('organizacion_id', org).order('ultimo', { ascending: false, nullsFirst: false }).order('empresa_id'));
        if (xs.length && !p._c) { p._c = true; f.corte = xs[0].corte; } p.pintarFiltros();
      },
      tabs: () => [tab('empresas', 'Empresas', 'ti-building'), tab('grafica', 'Gráficas', 'ti-chart-bar')], nota: () => 'Aquí solo se decide: nada se borra desde esta pantalla',
      kpis: () => { const e = de('ELIMINAR'), c = de('CONSERVAR'), d = de('POR DECIDIR'), b = xs.filter((x) => x.estado === 'ELIMINADA'); return [['ti-building', 'Empresas en el listado', xs.length, xs.length ? `Sin operaciones desde ${p.dia(xs[0].corte)}` : ''], ['ti-trash', 'Por eliminar', e.length, 'Las toma el script', lista('Por eliminar', e)], ['ti-help-circle', 'Por decidir', d.length, 'Nunca tuvieron operaciones', lista('Por decidir', d)], ['ti-shield-check', 'Se conservan', c.length, 'El script no las toca', lista('Se conservan', c)], ['ti-files', 'Registros por eliminar', cant(suma(e, 'movimientos')), 'Pólizas, compras, ventas y SAT'], ['ti-circle-check', 'Eliminadas', b.length, 'Con copia de respaldo', lista('Eliminadas', b)]]; },
      vista: (t) => { if (t !== 'grafica') return p.hueco('empresas'); const a = [...new Set(xs.map((x) => (x.ultimo || '').slice(0, 4)))].filter(Boolean).sort(); return p.caja('Empresas por año de su última operación', p.graf((o) => columnas('Empresas por año de su última operación', a, [{ nombre: 'Empresas', color: C.azul, valores: a.map((y) => xs.filter((x) => (x.ultimo || '').startsWith(y)).length) }], { ...o, formato: cant }))); },
      tablas: { empresas: (exp) => ({ titulo: 'Depuración de empresas', hoja: 'Empresas', filas: vis(), det, vacio: 'No hay empresas registradas con esos filtros.', nota: 'Presiona una empresa para ver sus operaciones.', cols: [
        texto('Código', 9, (x) => x.codigo, (x) => `<b>${esc(x.codigo)}</b>`), texto('Empresa', 40, (x) => x.nombre || ''), texto('NIT', 13, (x) => x.nit || ''), texto('Última operación', 15, ult), texto('Dónde', 20, (x) => x.origen || ''), num('Registros', (x) => x.movimientos), texto('Usuarios', 18, (x) => x.usuarios || ''), texto('Decisión', 13, (x) => est(x)[0], (x) => chip(...est(x))), texto('Motivo', 30, (x) => x.motivo || ''),
        ...(puede && !exp ? [{ t: 'Acciones', tipo: 'texto', a: 10, v: () => '', h: (x) => (x.estado === 'ELIMINADA' ? '' : `<span class="ci-acc">${x.decision !== 'CONSERVAR' ? lapiz('conservar', x.id, 'Conservar', 'ti-shield-check') : ''}${x.decision !== 'ELIMINAR' && !x.usuarios ? lapiz('eliminar', x.id, 'Marcar para eliminar', 'ti-trash') : ''}</span>`) }] : [])] }) },
      otraEmpresa: () => { p._c = false; xs = []; },
      clic: async (a, b) => {
        if (a === 'revisar') { b.disabled = true; try { const r = ok(await p.sb.rpc('empresas_depuracion_registrar', { p_org: p.ctx.localidad(p.ctx.sel.loc).organizacion_id, p_corte: f.corte })); window.FIN.aviso(`Empresas registradas: ${r.registradas}`); p._c = false; await p.cargar(true); } catch (e) { window.FIN.aviso(window.UI.traducirError(e)); } finally { b.disabled = false; } return; }
        const x = xs.find((y) => y.id === Number(b.dataset.id)); if (x) decidir([x], a === 'conservar' ? 'CONSERVAR' : 'ELIMINAR');
      },
      hojas: () => ({ ids: ['empresas'], archivo: `Depuracion_de_empresas_${p.hoy}`, parametros: [`Organización: ${p.org()?.nombre || ''}`, `Sin operaciones desde: ${p.dia(f.corte)}`, `Empresas: ${vis().length}`] })
    };
  });
})();
