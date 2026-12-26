// Lectura de líneas contables para reportes (libro diario y mayor, balanza, estados financieros, cierre, flujo y SAT).
// Antes cada reporte pedía partida_lineas con un join a partidas filtrado (partidas!inner…) y ordenado por línea:
// la base recorría las líneas de todas las empresas y la consulta se cancelaba por tiempo (statement timeout).
// Ahora primero se filtran las partidas (empresa, estado, años, aprobadas) y luego se leen solo sus líneas:
//   1. con la función lineas_contables del servidor (por bloques de partidas), o
//   2. si la función aún no existe, desde el navegador: partidas por páginas y sus líneas por grupos de partidas.
// Devuelve las líneas con la misma forma de antes: { id, partida_id, linea, cuenta_id, centro_id, concepto, debe, haber,
// partidas: { id, localidad_id, fecha, anio, mes, numero, numero_anual, tipo_partida_id, descripcion, catalogo_id,
// estado, aprobada, cierre_ejercicio, origen } }, ordenadas por partida y línea.
(function () {
  const COLS_P = 'id, localidad_id, fecha, anio, mes, numero, numero_anual, tipo_partida_id, descripcion, catalogo_id, estado, aprobada, cierre_ejercicio, origen';
  let sinFuncion = false;

  async function paginas(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await hacer().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
    return out;
  }
  // Hace las tareas de a pocas a la vez (no satura la conexión).
  async function enGrupos(tareas, simultaneas = 4) {
    const res = new Array(tareas.length); let sig = 0;
    await Promise.all(Array.from({ length: Math.min(simultaneas, tareas.length) }, async () => { while (sig < tareas.length) { const k = sig++; res[k] = await tareas[k](); } }));
    return res.flat();
  }
  // Líneas de una lista de partidas (por grupos de ids); select con las columnas que se necesiten.
  async function dePartidas(sb, ids, select = 'id, partida_id, linea, cuenta_id, centro_id, concepto, debe, haber') {
    const grupos = []; for (let i = 0; i < ids.length; i += 150) grupos.push(ids.slice(i, i + 150));
    return enGrupos(grupos.map((g) => () => paginas(() => sb.from('partida_lineas').select(select).in('partida_id', g).order('id'))));
  }

  // locs: ids de localidades; anioDesde / anioHasta: años de las partidas; aprobadas: solo aprobadas.
  async function leer(sb, { locs, anioDesde = 0, anioHasta = 9999, aprobadas = false }) {
    if (!locs || !locs.length) return [];
    if (!sinFuncion) {
      try {
        const out = []; let despues = 0;
        for (;;) {
          const { data, error } = await sb.rpc('lineas_contables', { p_locs: locs, p_anio_desde: anioDesde, p_anio_hasta: anioHasta, p_aprobadas: !!aprobadas, p_despues: despues, p_limite: 500 });
          if (error) throw error;
          out.push(...(data?.lineas || []));
          if (!data || !data.ultimo || Number(data.partidas) < 500) break;
          despues = data.ultimo;
        }
        return out;
      } catch (e) {
        // La función no está instalada todavía: se usa la lectura desde el navegador.
        if (e && (e.code === 'PGRST202' || e.code === '42883' || /lineas_contables/.test(e.message || ''))) sinFuncion = true;
        else throw e;
      }
    }
    const ps = await paginas(() => {
      let q = sb.from('partidas').select(COLS_P).in('localidad_id', locs).eq('estado', 'VIGENTE').gte('anio', anioDesde).lte('anio', anioHasta);
      if (aprobadas) q = q.eq('aprobada', true);
      return q.order('id');
    });
    const porId = new Map(ps.map((p) => [p.id, p]));
    const ls = await dePartidas(sb, ps.map((p) => p.id));
    return ls.map((l) => ({ ...l, partidas: porId.get(l.partida_id) })).filter((l) => l.partidas)
      .sort((a, b) => a.partida_id - b.partida_id || (a.linea || 0) - (b.linea || 0) || a.id - b.id);
  }

  // Cuando la empresa tiene varios catálogos con los mismos códigos (versiones o uno copiado de otra empresa), cada
  // código toma los datos de la cuenta que tiene tipo definido y, entre ellas, la del catálogo más reciente: sin
  // tipo, sus valores no salían en el balance ni en el estado de resultados.
  const vigentesPrimero = (cuentas, tipo) => [...cuentas].sort((a, b) => tipo.has(b.tipo_cuenta_id) - tipo.has(a.tipo_cuenta_id) || b.id - a.id);

  // Un tipo de cuenta sin «Reporte financiero» se clasifica por su nombre (o por su código): vacío, sus cuentas no
  // salían en ningún estado financiero.
  const conReporte = (tipos) => (tipos || []).map((t) => (t.reporte_financiero ? t : { ...t, reporte_financiero: /ACTIVO|PASIVO|PATRIMONIO|CAPITAL/i.test(t.descripcion || '') ? 'B'
    : /INGRESO|COSTO|GASTO|EGRESO|VENTA/i.test(t.descripcion || '') ? 'E' : Number(t.codigo) > 0 ? (Number(t.codigo) <= 3 ? 'B' : 'E') : null }));

  window.LINEAS_CONTABLES = { leer, dePartidas, vigentesPrimero, conReporte };
})();
