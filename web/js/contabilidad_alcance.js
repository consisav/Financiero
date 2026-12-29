// Alcance de los estados financieros y libros (Contabilidad › Reportes y gráficas): la organización consolidada, la
// empresa o una de sus sucursales. La sucursal de cada línea la da el servidor (conta_lineas_sucursal, scripts 713 y 714) con
// la misma regla de la Integración corporativa: número de sucursal, centro de costo o documento de origen;
// las demás líneas de la partida siguen a su única sucursal o se reparten entre las que tenga.
//   f.alcance: CONSOLIDADO | EMPRESA | SUCURSAL   ·   f.sucursal: id, TODAS o SIN (lo que no indica sucursal)
(function () {
  const { esc } = window.UI;
  const opcion = (v, t, x) => `<option value="${v}" ${String(x) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
  let lista = null, planilla = new Set(); const centros = new Map();

  async function preparar(ctx) {
    const { data, error } = await ctx.sb.from('sucursales').select('id, localidad_id, numero, codigo, nombre, centro_costo_id').order('numero').order('id'); if (error) throw error; lista = data || [];
    // Empresas que reparten la planilla sin sucursal según las ventas del mes (Parámetros generales): se dice en el título.
    const r = await ctx.sb.from('parametros_generales').select('localidad_id').eq('planilla_por_ventas', true); planilla = new Set((r.data || []).map((x) => x.localidad_id));
  }
  const de = (ctx) => (lista || []).filter((s) => s.localidad_id === ctx.sel.loc);
  const nombre = (ctx, s) => `${s.codigo || `${ctx.localidad(s.localidad_id)?.codigo || ''}-${String(s.numero).padStart(2, '0')}`} · ${s.nombre}`;
  const porSuc = (f) => f.alcance === 'SUCURSAL';
  const empresa = (ctx) => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
  // Deja elegida una sucursal de la empresa; si no tiene, lo dice.
  function validar(ctx, f) {
    if (!porSuc(f)) return; const xs = de(ctx);
    if (!xs.length) throw new Error(`${empresa(ctx)} no tiene sucursales registradas. Se registran en Catálogos › Organizaciones, con su número, centro de costo o bodega.`);
    if (!['TODAS', 'SIN'].includes(f.sucursal) && !xs.some((s) => String(s.id) === String(f.sucursal))) f.sucursal = 'TODAS';
  }
  function filtro(ctx, f) {
    const xs = de(ctx); if (porSuc(f) && xs.length) validar(ctx, f);
    return `<label class="campo ca-alcance"><span>Alcance</span><select name="alcance">${opcion('CONSOLIDADO', 'Organización', f.alcance)}${opcion('EMPRESA', 'Empresa', f.alcance)}${opcion('SUCURSAL', 'Sucursal', f.alcance)}</select></label>${porSuc(f) && xs.length ? `<label class="campo ca-sucursal"><span>Sucursal</span><select name="sucursal">${opcion('TODAS', 'Todas las sucursales', f.sucursal)}${xs.map((s) => opcion(s.id, nombre(ctx, s), f.sucursal)).join('')}${opcion('SIN', 'Sin sucursal asignada', f.sucursal)}</select></label>` : ''}`;
  }
  const locs = (ctx, f) => (f.alcance === 'CONSOLIDADO' ? ctx.localidades.filter((l) => l.organizacion_id === ctx.sel.org).map((l) => l.id) : [ctx.sel.loc]);
  const clave = (ctx, f) => `${locs(ctx, f).join(',')}|${porSuc(f) ? f.sucursal : ''}`;
  function texto(ctx, f) {
    if (f.alcance === 'CONSOLIDADO') { const o = ctx.organizaciones.find((x) => x.id === ctx.sel.org), n = locs(ctx, f).length; return `Organización: ${o?.nombre || ''} (${n} ${n === 1 ? 'empresa' : 'empresas'})`; }
    if (!porSuc(f)) return `Empresa: ${empresa(ctx)}`;
    const s = de(ctx).find((x) => String(x.id) === String(f.sucursal)), rep = planilla.has(ctx.sel.loc) ? ' · planilla repartida por ventas' : '';
    return s ? `Sucursal: ${nombre(ctx, s)}${rep}` : f.sucursal === 'SIN' ? `Sin sucursal asignada: ${empresa(ctx)}` : `Todas las sucursales: ${empresa(ctx)}${rep}`;
  }
  // Las líneas de la sucursal elegida.
  async function filtrar(ctx, f, lineas) {
    if (!porSuc(f)) return lineas; validar(ctx, f);
    const { data, error } = await ctx.sb.rpc('conta_lineas_sucursal', { p_locs: [ctx.sel.loc] }); if (error) throw error;
    const { partes = {}, ...enteras } = data, una = !['TODAS', 'SIN'].includes(f.sucursal), ids = new Set(una ? enteras[f.sucursal] || [] : Object.values(enteras).flat());
    if (!una) return lineas.filter((l) => (ids.has(l.id) || l.id in partes) === (f.sucursal !== 'SIN'));
    // De una línea repartida entre varias sucursales va solo lo que le toca a esta.
    return lineas.flatMap((l) => { if (ids.has(l.id)) return [l]; const p = (partes[l.id] || []).find((x) => String(x[0]) === String(f.sucursal)); return p ? [{ ...l, debe: p[1], haber: p[2] }] : []; });
  }
  // Presupuesto: la sucursal sale del centro de costo del rubro o del presupuesto.
  async function filtrarPresupuesto(ctx, f, ps, lineas) {
    if (!porSuc(f)) return lineas; validar(ctx, f); const org = ctx.sel.org;
    if (!centros.has(org)) { const { data, error } = await ctx.sb.from('centros_costo').select('id, centro_mayor_id').eq('organizacion_id', org).order('id'); if (error) throw error; centros.set(org, new Map((data || []).map((c) => [c.id, c.centro_mayor_id]))); }
    const mayor = centros.get(org), porCentro = new Map(de(ctx).filter((s) => s.centro_costo_id).map((s) => [s.centro_costo_id, s.id])), porP = new Map(ps.map((p) => [p.id, p]));
    const suc = (l) => { let c = l.centro_id || porP.get(l.presupuesto_id)?.centro_id, n = 0; while (c && n++ < 12) { if (porCentro.has(c)) return porCentro.get(c); c = mayor.get(c); } return null; };
    return lineas.filter((l) => { const s = suc(l); return f.sucursal === 'TODAS' ? s : f.sucursal === 'SIN' ? !s : String(s) === String(f.sucursal); });
  }
  // Una sucursal lleva solo su parte de cada partida: la diferencia no es un descuadre.
  const cuadre = (f, titulo, dif, texto) => (Math.abs(dif) < 0.01 ? [titulo, 'Cuadra', 'ec-fin'] : porSuc(f) ? ['Registrado fuera de la sucursal', texto(dif), ''] : [titulo, `Dif. ${texto(dif)}`, 'ec-alerta']);

  window.ALCANCE_CONTA = { preparar, validar, filtro, locs, clave, texto, filtrar, filtrarPresupuesto, cuadre, porSuc };
})();
