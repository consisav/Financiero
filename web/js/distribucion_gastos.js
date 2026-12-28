// Distribución y Rutas · Registros › Datos operativos › Reporte de Gastos (script 678). Cinco paletas:
//   Manuales: combustible, peajes, parqueos, reparaciones…, con su factura, recibo o boleta. Los del piloto quedan por revisar.
//   Logísticos: se registran solos al cerrar el viaje (combustible y viáticos del cierre, peajes según el GPS).
//   Depreciaciones: las de los vehículos, tomadas de Activos Fijos, que es donde se calculan y contabilizan.
//   Contabilización: la póliza automática de cada gasto. Cuentas: la cuenta contable de cada concepto y forma de pago.
// Abajo de cada lista, del gasto elegido: «Detalle contable» (la transacción que lo respalda y su asiento) y «Datos del gasto».
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS, D = window.DR;
  const { montar, num, r2, cant, kpi, err, aviso, empresaDe, leerTodo, col, salida, base } = D;
  const BUCKET = 'distribucion-gastos', EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const CONCEPTOS = ['COMBUSTIBLE', 'PEAJE', 'PARQUEO', 'VIÁTICOS', 'ALIMENTACIÓN', 'HOSPEDAJE', 'LUBRICANTES', 'REPARACIÓN Y MANTENIMIENTO', 'LLANTAS', 'LAVADO', 'GRÚA Y AUXILIO', 'CARGA Y DESCARGA', 'FLETES', 'PASAJES', 'TELÉFONO E INTERNET', 'MULTAS', 'SEGURO', 'PERMISOS E IMPUESTOS', 'OTROS'];
  const DOCS = [['FACTURA', 'Factura'], ['FACTURA PEQUEÑO CONTRIBUYENTE', 'Factura pequeño contribuyente'], ['RECIBO', 'Recibo'], ['BOLETA', 'Boleta de pago'], ['SIN DOCUMENTO', 'Sin documento']];
  const PAGOS = [['CAJA CHICA', 'Caja chica'], ['ANTICIPO', 'Anticipo entregado al piloto'], ['REEMBOLSO', 'Lo pagó el piloto (por reembolsar)'], ['CREDITO', 'Al crédito (por pagar)']];
  const CTAS = { 'PAGO CAJA CHICA': 'Caja chica', 'PAGO ANTICIPO': 'Anticipo entregado al piloto', 'PAGO REEMBOLSO': 'Por reembolsar al piloto', 'PAGO CREDITO': 'Por pagar al proveedor', 'PAGO LOGISTICO': 'Gastos logísticos del viaje', 'IVA IVA': 'IVA crédito fiscal' };
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const PALETAS = [['MANUAL', 'Manuales', 'ti-receipt'], ['LOGISTICO', 'Logísticos', 'ti-truck'], ['DEPRECIACION', 'Depreciaciones', 'ti-trending-down'], ['GRAFICAS', 'Gráficas', 'ti-chart-bar'], ['CONTA', 'Contabilización', 'ti-book-2'], ['CUENTAS', 'Cuentas', 'ti-list-tree']];
  const legible = (s) => { const t = String(s || '').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
  const fecha = (v) => (v ? fmt.fechaDia(String(v).slice(0, 10)) : ''), Q = (v) => `Q ${fmt.monto(v)}`;
  const opts = (ls, v, vacio) => `${vacio != null ? `<option value="">${vacio}</option>` : ''}${ls.map((x) => { const [k, t] = Array.isArray(x) ? x : [x, legible(x)]; return `<option value="${esc(String(k))}" ${String(v ?? '') === String(k) ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}`;
  const bot = (a, icono, t, cls = 'secundario-sm', extra = '') => `<button type="button" class="boton ${cls}" data-accion="${a}" ${extra}><i class="ti ${icono}" aria-hidden="true"></i> ${t}</button>`;
  const chip = (t, c) => `<span class="dr-chip dr-ch-${c}">${esc(t)}</span>`;
  const campo = (t, html, cls = '') => `<label class="campo ${cls}"><span>${t}</span>${html}</label>`;
  const sec = (t, icono, html) => `<fieldset class="dr-sec"><legend><i class="ti ${icono}" aria-hidden="true"></i> ${t}</legend>${html}</fieldset>`;
  // Cada columna: [título, clase, ancho %]. Con anchos fijos todas caben sin desplazarse de lado; lo que no cabe se lee completo al pasar el cursor.
  const lista = (cols, filas, vacio, cls = '') => `<div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-lista ${cls}"><table><colgroup>${cols.map(([,, w]) => `<col style="width:${w}%">`).join('')}</colgroup><thead><tr>${cols.map(([t, c]) => `<th class="${c || ''}">${t}</th>`).join('')}</tr></thead><tbody>${filas || `<tr><td colspan="${cols.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;
  const td = (t, cls = '') => `<td class="${cls}" title="${esc(t || '')}">${esc(t || '')}</td>`;
  const EST = { 'POR REVISAR': ['Por revisar', 'amb'], APROBADO: ['Aprobado', 'ok'], ANULADO: ['Anulado', 'gris'] };

  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS['dr-gastos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Reporte de Gastos', icono: 'ti-receipt', clase: 'bk-movimientos bm-solo cx-rep dr-bloq dr-reg dr-gas', grupo: 'Distribución y Rutas · Datos operativos' }), { sb } = ctx;
    window.addEventListener('resize', () => { if (cont.isConnected) alto(); });
    const f = { desde: `${D.hoy().slice(0, 8)}01`, hasta: D.hoy(), buscar: '' };
    let B = null, gs = [], viajes = [], partidas = new Map(), cuentas = [], plan = [], activos = [], deps = [], paleta = 'MANUAL', pie = 'CONTABLE', actual = null, activo = null, mesDep = null, asientos = new Map(), nuevo = false, turno = 0, archivo = null, ocupado = false;
    const yo = () => window.FIN.perfil()?.id, mios = () => (B?.ruteros || []).filter((r) => r.perfil_id === yo() && r.activo !== false), puede = () => ctx.admin || mios().length > 0;
    const placa = (id) => B.vehiculos.find((x) => x.id === id)?.placa || '', piloto = (id) => B.ruteros.find((x) => x.id === id)?.nombre || '', viaje = (id) => viajes.find((x) => x.id === id), nViaje = (id) => (viaje(id) ? `No. ${viaje(id).numero}` : '');
    const pol = (g) => { const p = partidas.get(g.partida_id); return p?.estado === 'VIGENTE' ? p : null; }, nPol = (p) => `${p.mes}-${p.numero}`;
    const vivos = (o) => gs.filter((g) => (!o || g.origen === o) && g.estado !== 'ANULADO'), suma = (xs, k = 'valor') => r2(xs.reduce((t, x) => t + num(x[k]), 0));
    const sinPol = () => gs.filter((g) => g.estado === 'APROBADO' && !pol(g) && !g.compra_id);
    const busca = (g) => { const q = f.buscar.trim().toLowerCase(); return !q || `${g.numero} ${g.concepto} ${g.proveedor || ''} ${g.serie || ''} ${g.documento || ''} ${g.nit || ''} ${g.descripcion || ''} ${placa(g.vehiculo_id)} ${piloto(g.rutero_id)}`.toLowerCase().includes(q); };
    const visibles = () => (paleta === 'GRAFICAS' ? vivos() : ['CONTA', 'CUENTAS'].includes(paleta) ? gs.filter((g) => g.estado === 'APROBADO') : gs.filter((g) => g.origen === paleta)).filter(busca);
    const falla = (e) => { ctx.pDet.innerHTML = `<section class="panel"><p class="vacio">${/dr_gasto/.test(e?.message || '') && /schema cache|does not exist/i.test(e?.message || '') ? 'Falta instalar el script 678 (Reporte de Gastos) en Supabase.' : esc(err(e))}</p></section>`; };
    function alto() { const c = ctx.pDet.querySelector('.dr-cat-c'); if (c) c.style.height = innerWidth < 1100 ? '' : `${Math.max(420, innerHeight - c.getBoundingClientRect().top - 14)}px`; }

    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      nuevo = false; actual = null; archivo = null; plan = [];
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-receipt'); return; }
      try { B = await base(ctx); if (ctx.admin) { const r = await sb.rpc('dr_gasto_cuentas_asegurar', { p_loc: ctx.sel.loc }); if (r.error) throw r.error; } } catch (e) { ctx.filtros(''); return falla(e); }
      ctx.filtros(`<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label><label class="campo cx-prov"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Gasto, documento, placa, piloto…" autocomplete="off"></label><div class="ec-kpis dr-bloq-k"></div>`,
        '');
      await consultar();
    }
    const PART = 'id, anio, mes, numero, fecha, descripcion, estado, aprobada, definitiva';
    const enLotes = async (ids, hacer) => { const out = []; for (let i = 0; i < ids.length; i += 200) out.push(...await leerTodo(() => hacer(ids.slice(i, i + 200)))); return out; };
    async function consultar(id = actual?.id) {
      if (!f.desde || !f.hasta || f.desde > f.hasta) return aviso('Revisa las fechas: la inicial no puede ser posterior a la final.');
      const mio = ++turno, loc = ctx.sel.loc;
      try {
        const [g, v, c, t] = await Promise.all([
          leerTodo(() => sb.from('dr_gastos').select('*').eq('localidad_id', loc).gte('fecha', f.desde).lte('fecha', f.hasta).order('fecha', { ascending: false }).order('numero', { ascending: false })),
          leerTodo(() => sb.from('dr_viajes').select('id, numero, fecha, estado, ruta_id, vehiculo_id, piloto_id').eq('localidad_id', loc).gte('fecha', f.desde).lte('fecha', f.hasta).neq('estado', 'ANULADO').order('fecha', { ascending: false }).order('numero', { ascending: false }).order('id')),
          leerTodo(() => sb.from('dr_gasto_cuentas').select('*').eq('localidad_id', loc).order('tipo').order('orden').order('id')),
          leerTodo(() => sb.from('af_tipos').select('id, nombre').eq('localidad_id', loc).order('id')).catch(() => [])]);
        const otros = [...new Set(g.map((x) => x.viaje_id).filter((x) => x && !v.some((y) => y.id === x)))]; if (otros.length) v.push(...await enLotes(otros, (l) => sb.from('dr_viajes').select('id, numero, fecha, estado, ruta_id, vehiculo_id, piloto_id').in('id', l).order('id')));
        const ps = await enLotes([...new Set(g.map((x) => x.partida_id).filter(Boolean))], (l) => sb.from('partidas').select(PART).in('id', l).order('id'));
        // Depreciación de los vehículos: los activos de tipo vehículo y los enlazados a un vehículo de ruta.
        const tv = t.filter((x) => /VEH[IÍ]C/i.test(x.nombre)).map((x) => x.id), enl = B.vehiculos.map((x) => x.activo_fijo_id).filter(Boolean);
        const a = (await leerTodo(() => sb.from('af_activos').select('id, codigo, descripcion, tipo_id, estado, costo, fecha_baja').eq('localidad_id', loc).order('codigo').order('id')).catch(() => [])).filter((x) => tv.includes(x.tipo_id) || enl.includes(x.id));
        const d = a.length ? await enLotes(a.map((x) => x.id), (l) => sb.from('af_depreciacion_lineas').select('id, activo_id, contable, acumulada_contable, valor_libros, af_depreciaciones!inner(anio, mes, estado, partida_id)').in('activo_id', l).eq('af_depreciaciones.estado', 'APLICADA').order('id')) : [];
        const pd = await enLotes([...new Set(d.map((x) => x.af_depreciaciones.partida_id).filter(Boolean))], (l) => sb.from('partidas').select(PART).in('id', l).order('id'));
        const as = await enLotes([...new Set([...ps, ...pd].filter((x) => x.estado === 'VIGENTE').map((x) => x.id))], (l) => sb.from('partida_lineas').select('id, partida_id, linea, concepto, debe, haber, cuentas(codigo, nombre)').in('partida_id', l).order('partida_id').order('linea').order('id')).catch(() => []);
        if (mio !== turno) return;
        asientos = new Map(); as.forEach((x) => { if (!asientos.has(x.partida_id)) asientos.set(x.partida_id, []); asientos.get(x.partida_id).push(x); });
        gs = g; viajes = v; cuentas = c; activos = a; partidas = new Map([...ps, ...pd].map((x) => [x.id, x]));
        deps = d.map((x) => ({ activo: x.activo_id, k: `${x.af_depreciaciones.anio}-${String(x.af_depreciaciones.mes).padStart(2, '0')}`, valor: num(x.contable), acum: num(x.acumulada_contable), libros: num(x.valor_libros), partida: x.af_depreciaciones.partida_id })).sort((x, y) => x.k.localeCompare(y.k));
      } catch (e) { return falla(e); }
      nuevo = false; archivo = null; actual = gs.find((x) => x.id === id) || null; elegir(); pintar();
    }
    const delRango = () => deps.filter((x) => x.k >= f.desde.slice(0, 7) && x.k <= f.hasta.slice(0, 7)), nomMes = (k) => `${MES[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
    const depActivos = () => { const q = f.buscar.trim().toLowerCase(); return activos.map((a) => ({ a, v: B.vehiculos.find((x) => x.activo_fijo_id === a.id), ls: delRango().filter((x) => x.activo === a.id) })).filter((x) => (x.ls.length || !x.a.fecha_baja) && (!q || `${x.a.codigo} ${x.a.descripcion} ${x.v?.placa || ''}`.toLowerCase().includes(q))); };

    // Siempre queda un registro elegido, para que su detalle contable esté a la vista.
    function elegir() {
      if (paleta === 'DEPRECIACION') { const ls = depActivos(); if (!ls.some((x) => x.a.id === activo)) { activo = (ls.find((x) => x.ls.length) || ls[0])?.a.id || null; mesDep = null; } return; }
      const ls = visibles(); if (!ls.includes(actual)) actual = ls[0] || null;
    }

    // ---------- Vista ----------
    function pintar() {
      if (!nuevo) elegir();
      const V = D.det.ventana, cols = [['No.', 'entero', (x) => x.numero], ['Fecha', 'texto', (x) => fecha(x.fecha)], ['Gasto', 'texto', (x) => legible(x.concepto)], ['Vehículo', 'texto', (x) => placa(x.vehiculo_id)], ['Piloto', 'texto', (x) => piloto(x.rutero_id)], ['Proveedor', 'texto', (x) => x.proveedor], ['Valor Q', 'monto', (x) => num(x.valor)]];
      const det = (t, xs, mas = []) => V(t, [...cols, ...mas], xs, { abre: (x) => (pol(x) ? window.DETALLE.doc.partida(x.partida_id) : null) });
      const m = vivos('MANUAL'), l = vivos('LOGISTICO'), d = delRango(), rev = gs.filter((g) => g.estado === 'POR REVISAR'), sp = sinPol();
      const k = ctx.pFil.querySelector('.dr-bloq-k');
      if (k) k.innerHTML = [['Total de gastos', Q(suma(m) + suma(l) + suma(d)), '', V('Total de gastos', [['Tipo', 'texto', (x) => x[0]], ['Valor Q', 'monto', (x) => x[1]]], [['Manuales', suma(m)], ['Logísticos', suma(l)], ['Depreciaciones', suma(d)]])], ['Por revisar', rev.length, rev.length ? 'ec-alerta' : '', det('Por revisar', rev)], ['Sin contabilizar', sp.length, sp.length ? 'ec-alerta' : '', det('Sin contabilizar', sp, [['Motivo', 'texto', (x) => x.partida_error || 'Pendiente']])]].map(([t, v, c, x]) => kpi(t, v, c, x)).join('');
      const tot = { MANUAL: suma(m), LOGISTICO: suma(l), DEPRECIACION: suma(d) };
      const antes = ctx.pDet.querySelector('.dr-lista')?.scrollTop || 0;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-cat-c"><div class="dr-gas-b"><div class="rp-pestanas" role="tablist">${PALETAS.map(([p, t, i]) => `<button type="button" role="tab" aria-selected="${p === paleta}" class="${p === paleta ? 'activa' : ''}" data-paleta="${p}"><i class="ti ${i}" aria-hidden="true"></i> ${t}${tot[p] ? ` <b>${fmt.monto(tot[p])}</b>` : p === 'CONTA' && sp.length ? ` <b>${sp.length}</b>` : ''}</button>`).join('')}</div><span class="dr-esp"></span>${acciones()}</div>
        <div class="dr-cat-g dr-gas-${paleta.toLowerCase()}">${{ MANUAL: vManual, LOGISTICO: vLogistico, DEPRECIACION: vDepre, GRAFICAS: vGraficas, CONTA: vConta, CUENTAS: vCuentas }[paleta]()}</div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); alto();
      const li = ctx.pDet.querySelector('.dr-lista'); if (li) li.scrollTop = antes;
    }
    const acciones = () => `${proceso1()}${puede() ? bot('nuevo', 'ti-plus', 'Nuevo gasto', 'primario-sm') : ''}${bot('pdf', 'ti-file-type-pdf', 'PDF')}${bot('excel', 'ti-file-spreadsheet', 'Excel')}`;
    function proceso1() {
      if (!ctx.admin) return '';
      if (paleta === 'LOGISTICO') return bot('traer', 'ti-refresh', 'Traer de los viajes cerrados', 'secundario-sm', 'title="Registra los gastos de los viajes cerrados de estas fechas y actualiza los que ya están"');
      if (paleta === 'CONTA') return bot('contabilizar', 'ti-book-upload', 'Contabilizar pendientes', 'secundario-sm', `title="Genera la póliza de los gastos aprobados que aún no la tienen" ${sinPol().length ? '' : 'disabled'}`);
      return '';
    }
    const docTxt = (g) => [DOCS.find((x) => x[0] === g.tipo_documento)?.[1], [g.serie, g.documento].filter(Boolean).join('-')].filter(Boolean).join(' ');
    const cPol = (g) => { const p = pol(g); return p ? `<button type="button" class="dr-gas-p"${window.DETALLE.attr(window.DETALLE.doc.partida(p.id))} title="Ver la póliza"><i class="ti ti-book-2" aria-hidden="true"></i> ${nPol(p)}</button>` : g.compra_id ? chip('En Compras', 'azul') : g.estado === 'APROBADO' ? chip('Pendiente', 'amb') : '—'; };
    const cDoc = (g) => (g.documento_ruta ? `<button type="button" class="dr-gas-p" data-ver="${g.id}" title="Ver ${esc(g.documento_nombre || 'el documento')}" aria-label="Ver el documento"><i class="ti ti-paperclip" aria-hidden="true"></i></button> ` : '');
    const VACIO = 'Sin gastos en estas fechas.';

    const fila = (g, celdas) => `<tr class="dr-fila${g === actual && !nuevo ? ' actual' : ''}" data-id="${g.id}">${celdas}</tr>`;
    const cEst = (g) => `<td title="${esc(g.motivo_anulacion || '')}">${chip(...EST[g.estado])}</td>`;
    const cVeh = (g) => `<td>${esc(placa(g.vehiculo_id))}${g.origen === 'MANUAL' && g.viaje_id ? ` <small class="tk-tenue">Viaje ${viaje(g.viaje_id)?.numero ?? ''}</small>` : ''}</td>`;
    function vManual() {
      return lista([['No.', '', 4], ['Fecha', '', 7], ['Gasto', '', 12], ['Documento', '', 15], ['Proveedor', '', 14], ['Vehículo', '', 8], ['Piloto', '', 13], ['Pago', '', 11], ['Valor Q', 'num', 7], ['Póliza', '', 6.5], ['Estado', '', 7]], visibles().map((g) => fila(g, `<td>${g.numero}</td><td>${fecha(g.fecha)}</td>${td(legible(g.concepto), 'fuerte')}<td title="${esc(docTxt(g))}">${cDoc(g)}${esc(docTxt(g))}</td>${td(g.proveedor)}${cVeh(g)}${td(piloto(g.rutero_id))}${td(CTAS[`PAGO ${g.forma_pago}`])}<td class="num">${fmt.monto(g.valor)}</td><td>${cPol(g)}</td>${cEst(g)}`)).join(''), gs.some((g) => g.origen === 'MANUAL') ? 'Ninguno con ese filtro.' : VACIO) + detalle();
    }

    // ---------- Detalle del registro elegido ----------
    const pestanas = () => `<div class="rp-pestanas dr-gas-pt" role="tablist">${[['CONTABLE', 'Detalle contable', 'ti-book-2'], ['DATOS', 'Datos del gasto', 'ti-receipt']].map(([k, t, i]) => `<button type="button" role="tab" aria-selected="${k === pie}" class="${k === pie ? 'activa' : ''}" data-pie="${k}"><i class="ti ${i}" aria-hidden="true"></i> ${t}</button>`).join('')}</div>`;
    const dato = (t, html) => (html ? `<div><dt>${t}</dt><dd>${html}</dd></div>` : '');
    const estPol = (p) => (p.definitiva ? chip('Definitiva', 'ok') : p.aprobada ? chip('Aprobada', 'ok') : chip('Por aprobar', 'amb'));
    // La transacción que respalda el registro (izquierda) y el asiento de su póliza (derecha).
    function contable(respaldo, p, falta) {
      const ls = p ? asientos.get(p.id) || [] : [], d = suma(ls, 'debe'), h = suma(ls, 'haber');
      return `<div class="dr-gas-ct">${sec('Transacción que lo respalda', 'ti-file-certificate', `<dl class="dr-gas-dl">${respaldo}</dl>`)}
        ${sec(p ? `Asiento contable · póliza ${nPol(p)}` : 'Asiento contable', 'ti-book-2', p ? `<div class="dr-gas-ph"><span>Registrada ${fecha(p.fecha)}</span>${estPol(p)}<span class="dr-gas-pd" data-no-traducir title="${esc(p.descripcion || '')}">${esc(p.descripcion || '')}</span><button type="button" class="dr-gas-p"${window.DETALLE.attr(window.DETALLE.doc.partida(p.id))}><i class="ti ti-external-link" aria-hidden="true"></i> Ver póliza</button></div>
          <div class="dr-gas-as"><table><colgroup><col style="width:15%"><col style="width:33%"><col style="width:26%"><col style="width:13%"><col style="width:13%"></colgroup><thead><tr><th>Cuenta</th><th>Nombre</th><th>Concepto</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody data-no-traducir>${ls.map((x) => `<tr>${td(x.cuentas?.codigo)}${td(x.cuentas?.nombre, 'fuerte')}${td(x.concepto)}<td class="num">${num(x.debe) ? fmt.monto(x.debe) : ''}</td><td class="num">${num(x.haber) ? fmt.monto(x.haber) : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="tk-vacio">No se pudo leer el asiento: abre la póliza.</td></tr>'}</tbody><tfoot><tr><td colspan="3">Total ${ls.length ? (d === h ? chip('Cuadra', 'ok') : chip('No cuadra', 'rojo')) : ''}</td><td class="num">${fmt.monto(d)}</td><td class="num">${fmt.monto(h)}</td></tr></tfoot></table></div>`
          : `<p class="ck-elige"><i class="ti ti-book-off" aria-hidden="true"></i> ${esc(falta)}</p>`)}</div>`;
    }
    const banda = (icono, t, mas, acc = '') => `<div class="cl-banda"><i class="ti ${icono}" aria-hidden="true"></i><span>${t}</span>${mas}<span class="dr-esp"></span>${acc}</div>`;
    const nada = (t) => `<section class="dr-ficha"><p class="ck-elige"><i class="ti ti-receipt" aria-hidden="true"></i> ${t}</p></section>`;
    function detalle() {
      const g = actual;
      if (nuevo) return ficha();
      if (!g) return nada(puede() ? 'Elige un gasto de la lista o presiona «Nuevo gasto».' : 'Elige un gasto de la lista.');
      const man = g.origen === 'MANUAL', edita = man && paleta === 'MANUAL';
      if (edita && pie === 'DATOS') return ficha();
      const res = man ? dato('Documento', `${esc(docTxt(g)) || 'Sin documento'} ${g.documento_ruta ? `<button type="button" class="dr-gas-p" data-ver="${g.id}"><i class="ti ti-paperclip" aria-hidden="true"></i> Ver</button>` : '<small class="tk-tenue">sin adjuntar</small>'}`) + dato('Proveedor', esc([g.proveedor, g.nit ? `NIT ${g.nit}` : ''].filter(Boolean).join(' · '))) + dato('Se pagó con', esc(CTAS[`PAGO ${g.forma_pago}`] || '')) + (g.viaje_id ? dato('Viaje', `<button type="button" class="dr-gas-p"${window.DETALLE.attr(D.det.viaje(g.viaje_id))}>${nViaje(g.viaje_id)}</button>`) : '')
        : dato('Cierre del viaje', `<button type="button" class="dr-gas-p"${window.DETALLE.attr(D.det.viaje(g.viaje_id))}><i class="ti ti-truck-delivery" aria-hidden="true"></i> ${nViaje(g.viaje_id)}</button>`) + dato('Cómo se obtuvo', esc(legible(g.descripcion))) + (num(g.galones) ? dato('Galones', cant(g.galones)) : '');
      const comun = dato('Vehículo y piloto', esc([placa(g.vehiculo_id), piloto(g.rutero_id)].filter(Boolean).join(' · '))) + dato('Total', `<b>${Q(g.valor)}</b>${num(g.iva) ? ` <small class="tk-tenue">IVA ${fmt.monto(g.iva)}</small>` : ''}`) + dato('Registró', esc(g.creado_por_nombre || ''));
      const falta = g.estado === 'ANULADO' ? `Gasto anulado: ${g.motivo_anulacion || 'sin motivo'}. No tiene póliza vigente.` : g.compra_id ? 'La factura está en Compras: se contabiliza allí.' : g.estado === 'POR REVISAR' ? 'La póliza se genera sola al aprobar el gasto.' : g.partida_error || 'Pendiente de contabilizar.';
      return `<section class="dr-ficha">${banda(man ? 'ti-receipt' : 'ti-truck-delivery', `Gasto No. ${g.numero} · ${esc(legible(g.concepto))}`, chip(...EST[g.estado]), edita ? pestanas() : '')}${contable(res + comun, pol(g), falta)}</section>`;
    }
    function ficha() {
      const g = nuevo ? { fecha: f.hasta < D.hoy() ? f.hasta : D.hoy(), concepto: 'COMBUSTIBLE', tipo_documento: 'FACTURA', forma_pago: 'CAJA CHICA', estado: ctx.admin ? 'APROBADO' : 'POR REVISAR', rutero_id: ctx.admin ? null : mios()[0]?.id } : actual;
      const e = g.estado !== 'ANULADO' && (ctx.admin || (g.estado === 'POR REVISAR' && (nuevo || g.creado_por === yo()))), dis = e ? '' : 'disabled', p = pol(g), pilotos = ctx.admin ? B.ruteros.filter((x) => x.activo !== false || x.id === g.rutero_id) : mios();
      return `<form class="dr-ficha" novalidate><div class="cl-banda"><i class="ti ti-receipt" aria-hidden="true"></i><span>${nuevo ? 'Nuevo gasto' : `Gasto No. ${g.numero}`}</span>${nuevo ? '' : chip(...EST[g.estado])}<span class="dr-bloq-m">${nuevo ? '' : esc([g.creado_por_nombre ? `Registró ${g.creado_por_nombre}` : '', g.revisado_por ? `Revisó ${g.revisado_por}` : '', p ? `Póliza ${nPol(p)}` : ''].filter(Boolean).join(' · '))}</span><span class="dr-esp"></span>${nuevo ? '' : pestanas()}
          <div class="dr-ficha-acc">${nuevo ? bot('cancelar', 'ti-x', 'Cancelar') : e ? bot('anular', 'ti-ban', 'Anular') : ''}${e && ctx.admin && g.estado === 'POR REVISAR' ? '<button type="submit" class="boton primario-sm" data-aprobar><i class="ti ti-check" aria-hidden="true"></i> Aprobar</button>' : e ? '<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>' : ''}</div></div>
        <p class="modal-error tk-error" role="alert"></p>${g.motivo_anulacion ? `<p class="dr-gas-n">Anulado: ${esc(g.motivo_anulacion)}</p>` : g.partida_error ? `<p class="dr-gas-n">${esc(g.partida_error)}</p>` : ''}
        <div class="dr-bloq-s">${sec('Gasto', 'ti-gas-station', `<div class="dr-sec-g">${campo('Tipo de gasto', `<select name="concepto" ${dis}>${opts(CONCEPTOS, g.concepto)}</select>`, 'dr-2')}${campo('Fecha', `<input type="date" name="fecha" value="${g.fecha}" ${dis}>`, 'dr-2')}
            ${campo('Viaje', `<select name="viaje_id" ${dis}>${opts(viajes.map((v) => [v.id, `No. ${v.numero} · ${fecha(v.fecha)} · ${placa(v.vehiculo_id)}`]), g.viaje_id, 'Sin viaje')}</select>`, 'dr-4')}
            ${campo('Vehículo', `<select name="vehiculo_id" ${dis || (g.viaje_id ? 'disabled' : '')}>${opts(B.vehiculos.filter((v) => v.estado !== 'INACTIVO' || v.id === g.vehiculo_id).map((v) => [v.id, `${v.codigo} · ${v.placa}`]), g.vehiculo_id, '')}</select>`, 'dr-2')}${campo('Piloto', `<select name="rutero_id" ${dis}>${opts(pilotos.map((x) => [x.id, x.nombre]), g.rutero_id, ctx.admin ? '' : null)}</select>`, 'dr-2')}
            ${campo('Descripción', `<input name="descripcion" maxlength="300" value="${esc(g.descripcion || '')}" ${dis}>`, 'dr-4')}</div>`)}
          ${sec('Documento y valor', 'ti-file-invoice', `<div class="dr-sec-g">${campo('Documento', `<select name="tipo_documento" ${dis}>${opts(DOCS, g.tipo_documento)}</select>`, 'dr-2')}${campo('Serie', `<input name="serie" maxlength="30" value="${esc(g.serie || '')}" ${dis}>`)}${campo('Número', `<input name="documento" maxlength="40" value="${esc(g.documento || '')}" ${dis}>`)}
            ${campo('NIT', `<input name="nit" maxlength="20" value="${esc(g.nit || '')}" ${dis}>`)}${campo('Proveedor', `<input name="proveedor" maxlength="150" value="${esc(g.proveedor || '')}" ${dis}>`, 'dr-gas-3')}
            ${campo('Total Q', `<input type="number" name="valor" min="0" step="0.01" value="${num(g.valor) || ''}" ${dis}>`)}${campo('Galones', `<input type="number" name="galones" min="0" step="0.001" value="${num(g.galones) || ''}" ${dis}>`)}${campo('IDP Q', `<input type="number" name="idp" min="0" step="0.01" value="${num(g.idp) || ''}" title="Impuesto a los combustibles que trae la factura: no lleva IVA" ${dis}>`)}${campo('IVA Q', `<input type="number" name="iva" min="0" step="0.01" value="${num(g.iva) || ''}" title="Se calcula solo; se puede ajustar por centavos" ${dis}>`)}</div>`)}
          ${sec('Pago y respaldo', 'ti-paperclip', `<div class="dr-sec-g">${campo('Se pagó con', `<select name="forma_pago" ${dis}>${opts(PAGOS, g.forma_pago)}</select>`, 'dr-4')}</div>
            <div class="dr-gas-r"><b>Factura, recibo o boleta</b><span class="dr-gas-a">${archivo ? `<i class="ti ti-file-upload" aria-hidden="true"></i> ${esc(archivo.name)}` : g.documento_ruta ? `<button type="button" class="dr-gas-p" data-ver="${g.id}"><i class="ti ti-file-check" aria-hidden="true"></i> ${esc(g.documento_nombre || 'Ver')}</button>` : 'Sin adjuntar'}</span>${e ? `<label class="boton secundario-sm dr-gas-f"><i class="ti ti-paperclip" aria-hidden="true"></i> <span>${g.documento_ruta || archivo ? 'Cambiar' : 'Adjuntar'}</span><input type="file" name="archivo" accept="${Object.keys(EXT).join(',')}" aria-label="Adjuntar el documento"></label>` : ''}<small>PDF o foto, hasta 10 MB.</small></div>`)}</div></form>`;
    }
    function vLogistico() {
      return lista([['No.', '', 5], ['Fecha', '', 8], ['Viaje', '', 8], ['Gasto', '', 13], ['Vehículo', '', 9], ['Piloto', '', 16], ['Cómo se obtuvo', '', 18], ['Galones', 'num', 7], ['Valor Q', 'num', 8], ['Póliza', '', 7], ['Estado', '', 8]], visibles().map((g) => fila(g, `<td>${g.numero}</td><td>${fecha(g.fecha)}</td><td>${nViaje(g.viaje_id)}</td>${td(legible(g.concepto), 'fuerte')}${cVeh(g)}${td(piloto(g.rutero_id))}${td(legible(g.descripcion))}<td class="num">${num(g.galones) ? cant(g.galones) : ''}</td><td class="num">${fmt.monto(g.valor)}</td><td>${cPol(g)}</td>${cEst(g)}`)).join(''), gs.some((g) => g.origen === 'LOGISTICO') ? 'Ninguno con ese filtro.' : 'Sin gastos logísticos en estas fechas.')
        + detalle() + '<p class="dr-gas-n"><i class="ti ti-info-circle" aria-hidden="true"></i> Se registran solos al cerrar cada viaje: el combustible y los viáticos anotados en el cierre y los peajes que cruzó según el GPS, menos lo que ya registraste a mano para ese viaje.</p>';
    }
    function vDepre() {
      const ls = depActivos(), ult = deps.length ? deps[deps.length - 1].k : '', t = ls.reduce((s, x) => s + suma(x.ls), 0);
      const pls = (x) => [...new Set(x.ls.map((y) => y.partida))].map((id) => partidas.get(id)).filter((p) => p?.estado === 'VIGENTE');
      return lista([['Código', '', 8], ['Activo fijo', '', 22], ['Vehículo de ruta', '', 14], ['Costo Q', 'num', 9], ['Meses', 'num', 6], ['Depreciación Q', 'num', 10], ['Acumulada Q', 'num', 10], ['Valor en libros Q', 'num', 10], ['Contabilización', '', 11]], ls.map((x) => { const u = x.ls[x.ls.length - 1], ps = pls(x); return `<tr class="dr-fila${x.a.id === activo ? ' actual' : ''}" data-act="${x.a.id}"><td>${esc(x.a.codigo)}</td><td class="fuerte" title="${esc(x.a.descripcion)}">${esc(x.a.descripcion)}</td><td>${ctx.admin ? `<select data-enlazar="${x.a.id}" aria-label="Vehículo de ruta">${opts(B.vehiculos.filter((v) => v.estado !== 'INACTIVO' && (!v.activo_fijo_id || v.activo_fijo_id === x.a.id)).map((v) => [v.id, `${v.codigo} · ${v.placa}`]), x.v?.id, 'Sin enlazar')}</select>` : esc(x.v?.placa || '')}</td><td class="num">${fmt.monto(x.a.costo)}</td><td class="num">${x.ls.length}</td><td class="num">${fmt.monto(suma(x.ls))}</td><td class="num">${u ? fmt.monto(u.acum) : ''}</td><td class="num">${u ? fmt.monto(u.libros) : ''}</td><td>${ps.length ? ps.map((p) => `<button type="button" class="dr-gas-p"${window.DETALLE.attr(window.DETALLE.doc.partida(p.id))}><i class="ti ti-book-2" aria-hidden="true"></i> ${nPol(p)}</button>`).join(' ') : x.ls.length ? chip('Aplicada sin póliza', 'amb') : '—'}</td></tr>`; }).join('') + (ls.length ? `<tr class="dr-gas-t"><td colspan="5">Total</td><td class="num">${fmt.monto(t)}</td><td colspan="3"></td></tr>` : ''), 'No hay vehículos en Activos Fijos de esta empresa.')
        + detDepre(ls.find((x) => x.a.id === activo)) + `<p class="dr-gas-n"><i class="ti ti-info-circle" aria-hidden="true"></i> ${ult ? `Última depreciación aplicada: ${nomMes(ult)}. ` : ''}La depreciación se calcula y se contabiliza cada mes en Activos Fijos; aquí se consulta para no registrarla dos veces. <a href="#/activos-fijos">Ir a Activos Fijos</a></p>`;
    }
    // Cada mes depreciado del vehículo y, del mes elegido, su asiento.
    function detDepre(x) {
      if (!x) return nada('Elige un vehículo de la lista.');
      const m = x.ls.find((y) => y.k === mesDep) || [...x.ls].reverse().find((y) => partidas.get(y.partida)?.estado === 'VIGENTE') || x.ls[x.ls.length - 1], p = m && partidas.get(m.partida), pv = p?.estado === 'VIGENTE' ? p : null;
      const res = dato('Activos Fijos', m ? `Depreciación de ${nomMes(m.k)}` : 'Sin depreciación en estas fechas') + dato('Activo', esc(`${x.a.codigo} · ${x.a.descripcion}`)) + dato('Vehículo de ruta', esc(x.v?.placa || 'Sin enlazar')) + (m ? dato('Valor del mes', `<b>${Q(m.valor)}</b>`) + dato('Valor en libros', Q(m.libros)) + dato('Mes', `<select data-mes aria-label="Mes">${opts(x.ls.map((y) => [y.k, `${nomMes(y.k)} · ${fmt.monto(y.valor)}`]), m.k)}</select>`) : '');
      return `<section class="dr-ficha">${banda('ti-trending-down', esc(`${x.a.codigo} · ${x.a.descripcion}`), '')}${contable(res, pv, m ? 'La depreciación está aplicada pero aún sin póliza: genérala en Activos Fijos.' : 'No hay depreciación aplicada en estas fechas.')}</section>`;
    }
    // Todos los gastos de las fechas (manuales, logísticos y depreciación de los vehículos), sin los anulados y con la búsqueda aplicada.
    function graficas() {
      const Z = window.GRAFICAS, K = Z.COLORES, xs = [...vivos().filter(busca).map((g) => ({ mes: String(g.fecha).slice(0, 7), dia: String(g.fecha), c: legible(g.concepto), v: placa(g.vehiculo_id), p: piloto(g.rutero_id), q: num(g.valor) })),
        ...depActivos().flatMap((a) => a.ls.map((y) => ({ mes: y.k, c: 'Depreciación', v: a.v?.placa || a.a.codigo, q: y.valor })))], total = r2(xs.reduce((t, x) => t + x.q, 0));
      const junta = (ls, k) => { const m = new Map(); ls.forEach((x) => { const c = x[k] || 'Sin definir'; m.set(c, r2((m.get(c) || 0) + x.q)); }); return [...m.entries()].filter((x) => x[1] > 0); };
      const barras = (t, ls, color) => { const o = ls.sort((a, b) => b[1] - a[1]), y = o.slice(0, 10), z = o.slice(10); if (z.length) y.push([`Otros (${z.length})`, r2(z.reduce((s, x) => s + x[1], 0))]); return Z.barras(t, y.map(([e, v]) => ({ etiqueta: e, valor: v, texto: `${Q(v)} (${Math.round((v / total) * 1000) / 10} %)` })), color); };
      const meses = junta(xs, 'mes').sort((a, b) => a[0].localeCompare(b[0])), dias = junta(xs.filter((x) => x.dia), 'dia').sort((a, b) => a[0].localeCompare(b[0])), un = meses.length < 2 && dias.length > 1, tm = (un ? dias : meses).slice(-31);
      return [barras('Gastos por concepto (Q)', junta(xs, 'c')), tm.length ? Z.columnas(un ? 'Gastos por día (Q)' : 'Gastos por mes (Q)', tm.map(([k]) => (un ? k.slice(8) : `${legible(MES[Number(k.slice(5)) - 1]).slice(0, 3)} ${k.slice(2, 4)}`)), [{ nombre: 'Gastos', color: K.NARANJA, valores: tm.map((x) => x[1]) }], (v) => fmt.monto(v)) : '',
        barras('Gastos por vehículo (Q)', junta(xs, 'v'), K.VERDE), barras('Gastos por piloto (Q)', junta(xs.filter((x) => x.p), 'p'), K.AZUL)].filter(Boolean);
    }
    function vGraficas() {
      const ls = graficas(); if (!ls.length) return nada(VACIO); requestAnimationFrame(altoGraf);
      return `<div class="gg-graf" data-pal="GRAFICAS"><section class="pr-graficas"><h3><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas <small>Manuales, logísticos y depreciación de los vehículos, sin los anulados.</small></h3>${ls.join('')}</section></div>`;
    }
    const altoGraf = () => window.dispatchEvent(new CustomEvent('gastos:medir'));
    const nomCta = (c) => plan.find((x) => x.codigo === c)?.nombre || '';
    const cuentaDe = (t, k) => cuentas.find((x) => x.tipo === t && x.clave === k)?.cuenta_codigo || '';
    function vConta() {
      // Las cuentas salen del asiento; si aún no hay póliza, las que se usarán.
      const de = (g, c) => { const p = pol(g), l = p && (asientos.get(p.id) || []).find((x) => num(x[c]) > 0); return l ? `${l.cuentas?.codigo || ''} · ${l.cuentas?.nombre || ''}` : c === 'debe' ? cuentaDe('CONCEPTO', g.concepto) : cuentaDe('PAGO', g.forma_pago); };
      return lista([['No.', '', 4], ['Fecha', '', 7], ['Origen', '', 7], ['Gasto', '', 12], ['Respaldo', '', 14], ['Debe', '', 18], ['Haber', '', 18], ['Valor Q', 'num', 7], ['IVA Q', 'num', 6], ['Póliza', '', 7]], visibles().map((g) => fila(g, `<td>${g.numero}</td><td>${fecha(g.fecha)}</td><td>${g.origen === 'MANUAL' ? 'Manual' : 'Logístico'}</td>${td(legible(g.concepto), 'fuerte')}${td(g.origen === 'MANUAL' ? docTxt(g) : `Viaje ${nViaje(g.viaje_id)}`)}${td(de(g, 'debe'))}${td(de(g, 'haber'))}<td class="num">${fmt.monto(g.valor)}</td><td class="num">${num(g.iva) ? fmt.monto(g.iva) : ''}</td><td title="${esc(g.partida_error || '')}">${cPol(g)}</td>`)).join(''), 'Sin gastos aprobados en estas fechas.') + detalle();
    }
    function vCuentas() {
      if (!plan.length) cargarPlan();
      const gr = (t, icono, xs) => sec(t, icono, `<div class="dr-gas-c">${xs.map((x) => `<label><span>${esc(x.tipo === 'CONCEPTO' ? legible(x.clave) : CTAS[`${x.tipo} ${x.clave}`])}</span><input data-cta="${x.id}" list="dr-gas-plan" value="${esc(x.cuenta_codigo || '')}" placeholder="Elige la cuenta" class="${x.cuenta_codigo ? '' : 'falta'}" ${ctx.admin ? '' : 'disabled'} autocomplete="off"><small title="${esc(nomCta(x.cuenta_codigo))}">${esc(nomCta(x.cuenta_codigo)) || (x.cuenta_codigo ? '' : 'Sin cuenta')}</small></label>`).join('')}</div>`);
      return `<div class="dr-gas-cs"><datalist id="dr-gas-plan">${plan.map((x) => `<option value="${esc(x.codigo)}">${esc(x.nombre)}</option>`).join('')}</datalist>${gr('Cuenta de cada gasto (debe)', 'ti-arrow-down-right', cuentas.filter((x) => x.tipo === 'CONCEPTO'))}${gr('IVA y forma de pago (haber)', 'ti-arrow-up-right', cuentas.filter((x) => x.tipo !== 'CONCEPTO'))}<p class="dr-gas-n"><i class="ti ti-info-circle" aria-hidden="true"></i> La póliza se genera sola al aprobar el gasto. Un cambio de cuenta vale para las pólizas nuevas.</p></div>`;
    }
    async function cargarPlan() {
      const loc = ctx.sel.loc;
      try {
        const k = await sb.from('catalogos_cuentas').select('id').eq('localidad_id', loc).eq('activo', true).order('version', { ascending: false }).limit(1); if (k.error) throw k.error; if (!k.data[0]) return;
        const cs = await leerTodo(() => sb.from('cuentas').select('id, codigo, nombre, cuenta_mayor_id, vigente').eq('catalogo_id', k.data[0].id).order('codigo').order('id')), may = new Set(cs.map((x) => x.cuenta_mayor_id));
        if (loc !== ctx.sel.loc) return; plan = cs.filter((x) => x.vigente && !may.has(x.id)); if (paleta === 'CUENTAS' && plan.length) pintar();
      } catch (e) { aviso(err(e)); }
    }

    // ---------- Guardar ----------
    const revisarArchivo = (a) => (!EXT[a.type] ? 'El documento debe ser PDF o imagen (JPG, PNG o WEBP).' : a.size > 10485760 ? 'El documento pesa más de 10 MB.' : '');
    async function guardar(form) {
      if (ocupado) return;
      const el = form.elements, er = form.querySelector('.modal-error'), t = (k) => el[k].value.trim() || null, no = (m, k) => { er.textContent = m; el[k]?.focus(); }; er.textContent = '';
      const d = { fecha: el.fecha.value, concepto: el.concepto.value, viaje_id: Number(el.viaje_id.value) || null, vehiculo_id: Number(el.vehiculo_id.value) || null, rutero_id: Number(el.rutero_id.value) || null, tipo_documento: el.tipo_documento.value, serie: t('serie'), documento: t('documento'), nit: t('nit'), proveedor: t('proveedor'), galones: num(el.galones.value) || null, valor: r2(el.valor.value), idp: r2(el.idp.value), iva: r2(el.iva.value), forma_pago: el.forma_pago.value, descripcion: t('descripcion') };
      if (!d.fecha) return no('Escribe la fecha del gasto.', 'fecha');
      if (d.fecha > D.hoy()) return no('La fecha del gasto no puede ser futura.', 'fecha');
      if (d.valor <= 0) return no('Escribe el total del gasto.', 'valor');
      if (d.tipo_documento.startsWith('FACTURA') && !d.documento) return no('Escribe el número de la factura.', 'documento');
      if (d.tipo_documento.startsWith('FACTURA') && !d.proveedor) return no('Escribe el nombre del proveedor.', 'proveedor');
      if (d.concepto === 'OTROS' && !d.descripcion) return no('Describe el gasto.', 'descripcion');
      const con = archivo || (!nuevo && actual.documento_ruta);
      if (!con && d.tipo_documento !== 'SIN DOCUMENTO' && !confirm('El gasto no tiene adjunta su factura, recibo o boleta. ¿Guardarlo así?')) return;
      if (ctx.admin) d.estado = 'APROBADO';
      ocupado = true; form.querySelectorAll('button').forEach((b) => { b.disabled = true; }); let ruta = null; const viejo = nuevo ? null : actual.documento_ruta;
      try {
        if (archivo) {
          ruta = `${ctx.sel.org}/${ctx.sel.loc}/${d.fecha.slice(0, 7)}-${Date.now()}.${EXT[archivo.type]}`;
          const s = await sb.storage.from(BUCKET).upload(ruta, archivo, { contentType: archivo.type, upsert: false }); if (s.error) throw s.error;
          d.documento_ruta = ruta; d.documento_nombre = archivo.name.slice(0, 200);
        }
        const r = nuevo ? await sb.from('dr_gastos').insert({ ...d, numero: 0, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc }).select('id').single() : await sb.from('dr_gastos').update(d).eq('id', actual.id).select('id').single();
        if (r.error) throw r.error;
        if (ruta && viejo) await sb.storage.from(BUCKET).remove([viejo]);
        const fuera = d.fecha < f.desde || d.fecha > f.hasta; if (fuera) { if (d.fecha < f.desde) f.desde = d.fecha; else f.hasta = d.fecha; ctx.pFil.querySelector('[name=desde]').value = f.desde; ctx.pFil.querySelector('[name=hasta]').value = f.hasta; }
        f.buscar = ''; const bu = ctx.pFil.querySelector('[name=buscar]'); if (bu) bu.value = ''; // que el gasto guardado quede a la vista
        if (ctx.admin) pie = 'CONTABLE';
        await consultar(r.data.id);
        aviso(!ctx.admin ? 'Gasto guardado: la oficina lo revisará' : pol(actual) ? `Gasto guardado · póliza ${nPol(pol(actual))}` : actual?.partida_error ? `Gasto guardado sin póliza: ${actual.partida_error}` : 'Gasto guardado');
      } catch (e) { if (ruta) await sb.storage.from(BUCKET).remove([ruta]); er.textContent = err(e); form.querySelectorAll('button').forEach((b) => { b.disabled = false; }); } finally { ocupado = false; }
    }
    async function anular() {
      const m = (prompt(`¿Por qué se anula el gasto No. ${actual.numero}?${pol(actual) ? ' También se anula su póliza.' : ''}`) || '').trim(); if (!m) return;
      const r = await sb.from('dr_gastos').update({ estado: 'ANULADO', motivo_anulacion: m.toUpperCase().slice(0, 300) }).eq('id', actual.id).select('id'); if (r.error) return aviso(err(r.error));
      aviso(r.data.length ? 'Gasto anulado' : 'No tienes permiso para anular este gasto'); await consultar();
    }
    async function ver(id) {
      const g = gs.find((x) => x.id === Number(id)), w = window.open('', '_blank'); // se abre antes de esperar el enlace para que el navegador no lo bloquee
      const r = await sb.storage.from(BUCKET).createSignedUrl(g.documento_ruta, 600);
      if (r.error || !r.data?.signedUrl) { if (w) w.close(); return aviso('No se pudo abrir el documento'); }
      if (w) w.location = r.data.signedUrl; else aviso('El navegador bloqueó la ventana: permite las ventanas emergentes de este sitio.');
    }
    async function proceso(b, fn) { if (ocupado) return; ocupado = true; b.disabled = true; try { await fn(); } catch (e) { aviso(err(e)); } finally { ocupado = false; } await consultar(); }
    const rpc = async (n) => { const r = await sb.rpc(n, { p_loc: ctx.sel.loc, p_desde: f.desde, p_hasta: f.hasta }); if (r.error) throw r.error; return r.data; };
    async function guardarCuenta(inp) {
      const x = cuentas.find((y) => y.id === Number(inp.dataset.cta)), c = inp.value.trim();
      if (c && !plan.some((y) => y.codigo === c)) { aviso('Elige una cuenta de movimiento del catálogo.'); inp.value = x.cuenta_codigo || ''; return; }
      const r = await sb.from('dr_gasto_cuentas').update({ cuenta_codigo: c || null }).eq('id', x.id).select('id'); if (r.error || !r.data.length) { inp.value = x.cuenta_codigo || ''; return aviso(r.error ? err(r.error) : 'No tienes permiso para cambiar la cuenta.'); }
      x.cuenta_codigo = c || null; inp.classList.toggle('falta', !c); const s = inp.nextElementSibling; s.textContent = c ? nomCta(c) : 'Sin cuenta'; s.title = nomCta(c); aviso('Cuenta guardada');
    }
    async function enlazar(s) {
      const a = Number(s.dataset.enlazar), n = Number(s.value) || null, ant = B.vehiculos.find((v) => v.activo_fijo_id === a);
      try {
        for (const [v, x] of [[ant, null], [B.vehiculos.find((y) => y.id === n), a]]) { if (!v) continue; const r = await sb.from('dr_vehiculos').update({ activo_fijo_id: x }).eq('id', v.id).select('id'); if (r.error) throw r.error; if (!r.data.length) throw new Error('No tienes permiso para enlazar el vehículo.'); v.activo_fijo_id = x; }
        aviso(n ? 'Vehículo enlazado con su activo fijo' : 'Enlace quitado');
      } catch (e) { aviso(err(e)); }
      pintar();
    }

    // Total sin IDP × 12 / 112, solo en factura.
    function calcular(form, k) {
      const el = form.elements, comb = el.concepto.value === 'COMBUSTIBLE', fac = el.tipo_documento.value === 'FACTURA', sin = el.tipo_documento.value === 'SIN DOCUMENTO';
      if (!comb) { el.galones.value = ''; el.idp.value = ''; }
      el.galones.disabled = el.idp.disabled = !comb; el.iva.disabled = !fac; ['serie', 'documento'].forEach((x) => { el[x].disabled = sin; if (sin) el[x].value = ''; });
      if (!fac) el.iva.value = ''; else if (['valor', 'idp', 'tipo_documento', 'concepto'].includes(k)) el.iva.value = Math.max(0, r2(((num(el.valor.value) - num(el.idp.value)) * 12) / 112)) || '';
    }
    const exporta = () => (paleta === 'CUENTAS' ? 'CONTA' : paleta);
    function exportar(formato) {
      const paleta = exporta();
      const par = [`Empresa: ${empresaDe(ctx)}`, `Del ${fecha(f.desde)} al ${fecha(f.hasta)}`], nom = PALETAS.find((x) => x[0] === paleta)[1], cfg = { titulo: `Reporte de Gastos · ${nom}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: nom, archivo: `gastos_${paleta.toLowerCase()}`, parametros: par };
      if (paleta === 'DEPRECIACION') {
        const ls = depActivos(); return salida(formato, { ...cfg, columnas: [col('Código', 'texto', 11), col('Activo fijo', 'texto', 40), col('Vehículo', 'texto', 12), col('Costo Q', 'monto', 13), col('Meses', 'entero', 8), col('Depreciación Q', 'monto', 14), col('Acumulada Q', 'monto', 14), col('Valor en libros Q', 'monto', 14)], filas: ls.length ? [...ls.map((x) => { const u = x.ls[x.ls.length - 1]; return { valores: [x.a.codigo, x.a.descripcion, x.v?.placa || '', r2(x.a.costo), x.ls.length, suma(x.ls), u ? r2(u.acum) : '', u ? r2(u.libros) : ''] }; }), { valores: ['Total', '', '', '', '', suma(ls.flatMap((x) => x.ls)), '', ''], tipo: 'total' }] : [] });
      }
      const ls = visibles().filter((g) => g.estado !== 'ANULADO'), por = new Map(); ls.forEach((g) => por.set(g.concepto, num(por.get(g.concepto)) + num(g.valor)));
      const cs = [['No.', 'entero', 7, (g) => g.numero], ['Fecha', 'texto', 11, (g) => fecha(g.fecha)], ...(paleta === 'CONTA' ? [['Origen', 'texto', 10, (g) => (g.origen === 'MANUAL' ? 'Manual' : 'Logístico')]] : []), ['Gasto', 'texto', 22, (g) => legible(g.concepto)], ...(paleta === 'LOGISTICO' ? [] : [['Documento', 'texto', 22, docTxt], ['Proveedor', 'texto', 26, (g) => g.proveedor || '']]), ['Viaje', 'texto', 9, (g) => nViaje(g.viaje_id)], ['Vehículo', 'texto', 11, (g) => placa(g.vehiculo_id)], ['Piloto', 'texto', 22, (g) => piloto(g.rutero_id)], ...(paleta === 'LOGISTICO' ? [['Cómo se obtuvo', 'texto', 30, (g) => legible(g.descripcion)]] : [['IVA Q', 'monto', 11, (g) => r2(g.iva)]]), ['Valor Q', 'monto', 13, (g) => r2(g.valor)], ['Póliza', 'texto', 11, (g) => (pol(g) ? nPol(pol(g)) : g.compra_id ? 'En Compras' : 'Pendiente')]];
      const total = cs.map(([t]) => (t === 'No.' ? 'Total' : t === 'Valor Q' ? suma(ls) : t === 'IVA Q' ? suma(ls, 'iva') : ''));
      salida(formato, { ...cfg, columnas: cs.map(([t, y, a]) => col(t, y, a)), filas: ls.length ? [...ls.map((g) => ({ valores: cs.map((c) => c[3](g)) })), { valores: total, tipo: 'total' }] : [] },
        paleta === 'GRAFICAS' ? graficas() : [ls.length ? window.GRAFICAS.barras('Gastos por tipo (Q)', [...por].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([e, v]) => ({ etiqueta: legible(e), valor: r2(v), texto: Q(v) }))) : null]);
    }

    // Al abrir los datos de un gasto: habilita los campos que aplican.
    const listo = () => { const fo = ctx.pDet.querySelector('form.dr-ficha'); if (fo && actual?.estado !== 'ANULADO' && fo.querySelector('[type=submit]')) calcular(fo); };

    // ---------- Eventos ----------
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return cargar();
      const t = e.target;
      if (t.matches('[data-cta]')) return guardarCuenta(t); if (t.matches('[data-enlazar]')) return enlazar(t); if (t.matches('[data-mes]')) { mesDep = t.value; return pintar(); }
      const fo = t.closest('.dr-ficha');
      if (fo) {
        if (t.name === 'archivo') { const a = t.files?.[0]; if (!a) return; const m = revisarArchivo(a); if (m) { t.value = ''; return aviso(m); } archivo = a; fo.querySelector('.dr-gas-a').innerHTML = `<i class="ti ti-file-upload" aria-hidden="true"></i> ${esc(a.name)}`; t.previousElementSibling.textContent = 'Cambiar'; return; }
        if (t.name === 'viaje_id') { const v = viaje(Number(t.value)), el = fo.elements; if (v) { el.vehiculo_id.value = v.vehiculo_id; if (ctx.admin && !el.rutero_id.value) el.rutero_id.value = v.piloto_id || ''; } el.vehiculo_id.disabled = !!v; }
        return calcular(fo, t.name);
      }
      if (t.closest('.bk-filtros') && ['desde', 'hasta'].includes(t.name)) { f[t.name] = t.value; consultar(); }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar') { f.buscar = e.target.value; pintar(); } else if (e.target.closest('.dr-ficha') && ['valor', 'idp'].includes(e.target.name)) calcular(e.target.form, e.target.name); });
    cont.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('.dr-ficha')) guardar(e.target); });
    cont.addEventListener('click', (e) => {
      const v = e.target.closest('[data-ver]'); if (v) return ver(v.dataset.ver);
      const pa = e.target.closest('[data-paleta]'); if (pa) { paleta = pa.dataset.paleta; nuevo = false; archivo = null; actual = null; pintar(); return ctx.pDet.querySelector(`[data-paleta=${paleta}]`)?.focus(); }
      const pt = e.target.closest('[data-pie]'); if (pt) { pie = pt.dataset.pie; archivo = null; pintar(); return listo(); }
      const b = e.target.closest('[data-accion]'), a = b?.dataset.accion;
      if (a === 'nuevo') { paleta = 'MANUAL'; nuevo = true; archivo = null; pintar(); const fo = ctx.pDet.querySelector('.dr-ficha'); calcular(fo); fo.scrollIntoView({ block: 'nearest' }); return fo.elements.concepto.focus({ preventScroll: true }); }
      if (a === 'cancelar') { nuevo = false; archivo = null; return pintar(); }
      if (a === 'anular') return anular();
      if (a === 'traer') return proceso(b, async () => { const n = await rpc('dr_gastos_traer'); aviso(n ? `${n} gasto(s) de los viajes cerrados` : 'Los viajes cerrados de estas fechas no tienen gastos anotados'); });
      if (a === 'contabilizar') return proceso(b, async () => { const r = await rpc('dr_gastos_contabilizar'); aviso(r.pendientes ? `${r.con_poliza} con póliza · ${r.pendientes} pendiente(s): revisa la observación` : 'Todos los gastos tienen su póliza'); });
      if (a === 'pdf' || a === 'excel') return exportar(a === 'pdf' ? 'PDF' : 'EXCEL');
      const tr = e.target.closest('tr.dr-fila'); if (!tr || e.target.closest('button, select, a')) return;
      nuevo = false; archivo = null;
      if (tr.dataset.act) { activo = Number(tr.dataset.act); mesDep = null; } else { actual = gs.find((x) => String(x.id) === tr.dataset.id); if (actual.estado === 'POR REVISAR') pie = 'DATOS'; }
      pintar(); listo(); if (innerWidth < 1100) ctx.pDet.querySelector('.dr-ficha')?.scrollIntoView({ block: 'start' });
    });
    iniciar();
  };
})();
