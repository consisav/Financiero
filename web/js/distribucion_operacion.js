// Distribución y Rutas (script 454) · Operación del día:
//   Planificación: genera los viajes del día con las rutas que salen ese día de la semana, sus paradas y lo que se
//     entrega a cada cliente (facturas de venta o productos sueltos); calcula la carga pedida.
//   Carga y despacho: se escanea lo que sube al vehículo (lector de código de barras), se compara con lo pedido y la
//     existencia de la bodega; «Despachar» traslada la carga de la bodega al vehículo en Inventarios.
//   Entregas (celular): el rutero ve sus paradas en orden, navega, entrega (escaneando), cobra, toma foto y firma;
//     queda la posición GPS de la entrega y el recorrido del vehículo.
//   Cierre diario: lo entregado, devuelto y cobrado contra el efectivo recibido; regresa al inventario lo no entregado.
(function () {
  const { esc } = window.UI;
  const { fmt } = window.BANCOS, { montar, paginarFilas, altoFijo } = window.DR;
  const D = window.DR;
  const { num, r2, cant, kpi, horaGt, err, aviso, empresaDe, leerTodo, falta, conGps, pt, km, col, salida, marcaViaje, base, diaDe } = D;
  window.PANTALLAS = window.PANTALLAS || {};
  const ESTADO_PARADA = { PENDIENTE: ['Pendiente', ''], ENTREGADA: ['Entregada', 'aprobada'], PARCIAL: ['Parcial', 'pendiente'], RECHAZADA: ['Rechazada', 'anulada'], 'NO VISITADA': ['No visitada', 'anulada'] };
  const marcaParada = (e) => `<span class="pc-marca ${ESTADO_PARADA[e]?.[1] || ''}">${ESTADO_PARADA[e]?.[0] || esc(e)}</span>`;
  const MOTIVOS = ['CLIENTE CERRADO', 'NO TIENE DINERO', 'NO HIZO EL PEDIDO', 'PRODUCTO DAÑADO', 'PRODUCTO EQUIVOCADO', 'PRECIO NO ACORDADO', 'DIRECCIÓN NO ENCONTRADA', 'FUERA DE HORARIO', 'OTRO'];
  const nomRutero = (B, id) => B.ruteros.find((x) => x.id === id)?.nombre || '';
  const placa = (B, id) => B.vehiculos.find((x) => x.id === id)?.placa || '';
  const nomBodega = (B, id) => { const b = B.bodegas.find((x) => x.id === id); return b ? `${b.codigo} · ${b.nombre}` : ''; };
  async function productosDe(ctx) {
    return leerTodo(() => ctx.sb.from('productos').select('id, codigo, codigo_producto, codigo_barras, nombre, precio_costo, estado').eq('localidad_id', ctx.sel.loc).order('id'));
  }
  async function rutasDe(ctx) { const { data } = await ctx.sb.from('dr_rutas').select('*').eq('localidad_id', ctx.sel.loc).order('codigo'); return data || []; }
  const docFactura = (f) => `FACT ${[f.serie, f.numero].filter((x) => x != null && x !== '').join('-')}`;

  // ===================== Planificación del día =====================
  // Viajes del día a la izquierda; a la derecha, los datos del viaje, su resumen, sus paradas y la parada elegida. En el teléfono, por secciones.
  window.PANTALLAS['dr-planificacion'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Planificación del día', icono: 'ti-calendar-event', clase: 'bk-movimientos bm-solo cx-rep dr-plan', grupo: 'Distribución y Rutas · Operación' });
    const { sb } = ctx;
    const f = { fecha: D.hoy() };
    let B = null, rutas = [], viajes = [], prods = [], puntos = [], ofrecer = [], actual = null, paradas = [], pprods = [], O = null, G = { geocercas: [], galon: 0, ia: new Map() };
    let cuantas = new Map(), sel = null, paso = 'viajes', lado = 'PARADAS', cambios = false; const pag = { V: null, L: null, P: 0 };
    const ed = () => ctx.admin && actual && ['PLANIFICADO', 'CARGANDO'].includes(actual.estado);
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-calendar-event'); return; }
      try {
        B = await base(ctx);
        const x = await D.sinRuta(ctx);
        [rutas, prods, puntos] = await Promise.all([rutasDe(ctx), productosDe(ctx), leerTodo(() => sb.from('dr_puntos').select('*').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('nombre'))]);
        G = await D.reglas.cargar(ctx); ofrecer = puntos.filter((p) => !x.has(p.cliente_id));
        const v = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', f.fecha).order('numero'); if (v.error) throw v.error;
        viajes = v.data || []; pag.V = null; cuantas = new Map();
        if (viajes.length) (await leerTodo(() => sb.from('dr_viaje_paradas').select('id, viaje_id').in('viaje_id', viajes.map((x) => x.id)).order('id'))).forEach((x) => cuantas.set(x.viaje_id, (cuantas.get(x.viaje_id) || 0) + 1));
      } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label>`,
        `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="generar" title="Crea un viaje por cada ruta activa que sale este día de la semana"><i class="ti ti-wand" aria-hidden="true"></i> Generar viajes del día</button><button type="button" class="boton secundario-sm" data-accion="viaje-libre"><i class="ti ti-plus" aria-hidden="true"></i> Viaje sin ruta</button>' : ''}`);
      await abrir(viajes.find((x) => x.id === id) || viajes[0] || null);
    }
    async function abrir(v) {
      if (v?.id !== actual?.id) { sel = null; pag.L = null; pag.P = 0; lado = 'PARADAS'; }
      actual = v; paradas = []; pprods = []; O = null; cambios = false;
      if (v) {
        const { data } = await sb.from('dr_viaje_paradas').select('*').eq('viaje_id', v.id).order('orden');
        paradas = data || [];
        if (paradas.length) pprods = await leerTodo(() => sb.from('dr_parada_productos').select('*').in('parada_id', paradas.map((p) => p.id)).order('id'));
        O = await operativos();
      }
      pintar();
    }
    // Pedidos del viaje, ficha de peso y volumen de cada producto y disponibilidad del día (script 633; sin él, no se revisan).
    async function operativos() {
      try {
        const ids = paradas.map((p) => p.id), [pe, pr, di] = await Promise.all([ids.length ? leerTodo(() => sb.from('dr_pedidos').select('id, numero, parada_id, entrega_fecha, entrega_hasta, temperatura, fragil, dr_pedido_lineas(producto_id, cantidad, peso_kg, volumen_m3)').in('parada_id', ids).order('id')) : [],
          leerTodo(() => sb.from('dr_productos').select('*').eq('localidad_id', ctx.sel.loc).order('producto_id')), sb.from('dr_disponibilidad').select('rutero_id, vehiculo_id, estado').eq('localidad_id', ctx.sel.loc).eq('fecha', f.fecha)]);
        if (di.error) throw di.error;
        return { pedidos: pe, fichas: new Map(pr.map((x) => [x.producto_id, x])), dispo: di.data || [] };
      } catch (_) { return null; }
    }
    // Peso y volumen de la carga: los del pedido y, en lo demás, los últimos que se usaron con ese producto.
    function cargaDe() {
      const t = { kg: 0, m3: 0, sin: new Set() };
      pprods.forEach((x) => {
        const ls = O.pedidos.filter((p) => p.parada_id === x.parada_id).flatMap((p) => p.dr_pedido_lineas || []).filter((l) => l.producto_id === x.producto_id), c = ls.reduce((s, l) => s + num(l.cantidad), 0);
        const u = (k) => (c ? ls.reduce((s, l) => s + num(l.cantidad) * num(l[k]), 0) / c : num(O.fichas.get(x.producto_id)?.[k]));
        if (num(x.cantidad) > 0 && !u('peso_kg')) t.sin.add(x.producto_id);
        t.kg += num(x.cantidad) * u('peso_kg'); t.m3 += num(x.cantidad) * u('volumen_m3');
      });
      return t;
    }
    function revisarOperativos(E) {
      const v = (k) => Number(ctx.pDet.querySelector(`.dr-viaje [name=${k}]`)?.value) || null, ve = B.vehiculos.find((x) => x.id === v('vehiculo_id')), t = cargaDe(), avisa = (i, texto, dato = '', grave = true) => E.avisos.push({ i, texto, dato, grave });
      const kg = num(ve?.capacidad_kg), m3 = num(ve?.capacidad_m3), n3 = (x) => cant(Math.round(x * 1000) / 1000);
      if (kg && t.kg > kg) avisa(null, 'La carga pesa más que la capacidad del vehículo', `${cant(r2(t.kg))} de ${cant(kg)} kg`);
      if (m3 && t.m3 > m3) avisa(null, 'La carga ocupa más que el espacio del vehículo', `${n3(t.m3)} de ${cant(m3)} m³`);
      if (t.sin.size) avisa(null, 'Productos sin peso registrado: el total es parcial', String(t.sin.size), false);
      const de = (k, id) => O.dispo.find((x) => x[k] === id)?.estado, ev = de('vehiculo_id', ve?.id);
      if (['EN TALLER', 'FUERA DE SERVICIO'].includes(ev)) avisa(null, 'El vehículo no está disponible este día', ev.toLowerCase());
      ['piloto_id', 'ayudante_id'].forEach((k) => { const id = v(k), e = de('rutero_id', id); if (id && e && !['PRESENTE', 'TARDE'].includes(e)) avisa(null, k === 'piloto_id' ? 'El piloto no está disponible este día' : 'El ayudante no está disponible este día', e.toLowerCase()); });
      O.pedidos.forEach((p) => {
        const i = paradas.findIndex((x) => x.id === p.parada_id), l = E.ls[i]?.llega, h = String(p.entrega_hasta).slice(0, 5);
        if (p.entrega_fecha < f.fecha) avisa(i, 'El pedido estaba comprometido para antes', fmt.fechaDia(p.entrega_fecha)); else if (p.entrega_fecha === f.fecha && l && String(l).slice(0, 5) > h) avisa(i, 'Llegaría después de la hora comprometida', h);
        const tc = ve?.tipo_carga; if (tc && ((p.temperatura === 'CONGELADO' && !['CONGELADA', 'MIXTA'].includes(tc)) || (p.temperatura === 'REFRIGERADO' && !['REFRIGERADA', 'CONGELADA', 'MIXTA'].includes(tc)))) avisa(i, 'El pedido necesita otro tipo de vehículo', p.temperatura.toLowerCase());
        if (p.fragil) avisa(i, 'Lleva producto frágil', '', false);
      });
      paradas.forEach((p, i) => { const q = punto(p.punto_id); if (!conGps(q)) avisa(i, 'Sin ubicación en el mapa: ubícala en «Geocodificación y validación»'); else if (q.geo_por_confirmar) avisa(i, 'Ubicación por confirmar', '', false); });
      // Los avisos de cada parada se muestran también junto a su hora.
      E.ls.forEach((x, i) => { x.avisos = E.avisos.filter((a) => a.i === i); });
      return kpi('Peso de la carga', `${cant(r2(t.kg))}${kg ? ` de ${cant(kg)}` : ''} kg`, kg && t.kg > kg ? 'ec-alerta' : '') + kpi('Volumen de la carga', `${n3(t.m3)}${m3 ? ` de ${cant(m3)}` : ''} m³`, m3 && t.m3 > m3 ? 'ec-alerta' : '');
    }
    async function traerPedidos() {
      if (!(await guardar(true))) return;
      let ps; try { ps = await leerTodo(() => sb.from('dr_pedidos').select('id, punto_id, entrega_fecha').eq('localidad_id', ctx.sel.loc).eq('estado', 'PENDIENTE').lte('entrega_fecha', f.fecha).order('id')); } catch (_) { return aviso('Falta instalar el script 633 (Registros operativos) en Supabase.'); }
      const mios = ps.filter((p) => paradas.some((x) => x.punto_id === p.punto_id)), otros = ps.length - mios.length, resto = otros ? ` Quedan ${otros} de otros clientes: prográmalos en «Pedidos y órdenes de entrega».` : '';
      if (!mios.length) return aviso(`No hay pedidos pendientes de estos clientes.${resto}`);
      const { data, error } = await sb.rpc('dr_pedidos_programar', { p_viaje: actual.id, p_pedidos: mios.map((p) => p.id) }); if (error) return aviso(err(error));
      aviso(`${data} pedido(s) agregados al viaje.${resto}`); await abrir(actual);
    }
    const prod = (id) => prods.find((p) => p.id === id);
    const punto = (id) => puntos.find((p) => p.id === id);
    // Horas de llegada, costo y avisos del viaje con el vehículo y el personal que están elegidos en la pantalla.
    function revisar() {
      const r = rutas.find((x) => x.id === actual.ruta_id), v = (k) => Number(ctx.pDet.querySelector(`.dr-viaje [name=${k}]`)?.value || actual[k]) || null, b = B.bodegas.find((x) => x.id === v('bodega_id'));
      return D.reglas.evaluar({ origen: conGps(b) ? pt(b) : null, paradas: paradas.map((p) => punto(p.punto_id) || { id: p.punto_id }), regresa: r?.regresa_a_bodega ?? true, salida: r?.hora_salida || '07:00', vehiculo: B.vehiculos.find((x) => x.id === v('vehiculo_id')),
        personal: ['piloto_id', 'ayudante_id'].map((k) => B.ruteros.find((x) => x.id === v(k))), zona_id: r?.zona_id, dias: [diaDe(f.fecha)], fecha: f.fecha, minutos: D.reglas.minutosIa(G.ia, b?.id), geocercas: G.geocercas, galon: G.galon });
    }
    function pintarRevision() {
      const el = ctx.pDet.querySelector('.dpl-rev'), av = ctx.pDet.querySelector('.dpl-avisos'); if (!el) return;
      if (!paradas.length) { el.innerHTML = ''; av.innerHTML = '<p class="tk-vacio">Agrega paradas para revisar el recorrido.</p>'; return; }
      const E = revisar(), r = rutas.find((x) => x.id === actual.ruta_id), carga = O ? revisarOperativos(E) : '', n = E.avisos.length;
      el.innerHTML = `<div class="ec-kpis">${kpi('Salida', String(r?.hora_salida || '07:00').slice(0, 5))}${kpi(E.vuelta ? 'Regreso a la bodega' : 'Última llegada', E.vuelta?.llega || E.ls.at(-1).llega)}${kpi('Distancia estimada', `${fmt.monto(E.km)} km`)}${kpi('Tiempo estimado', D.horas(E.total))}${E.costo.total ? `<div class="ec-kpi" title="${esc(D.reglas.detalle(E.costo))}"><small>Costo estimado</small><b>Q ${fmt.monto(E.costo.total)}</b></div>` : ''}${carga}${kpi('Avisos', n, E.avisos.some((x) => x.grave) ? 'ec-alerta' : '')}</div>`;
      av.innerHTML = D.reglas.lista(E); const ta = ctx.pDet.querySelector('[data-lado=AVISOS] span'); ta.textContent = `Avisos (${n})`; ta.classList.toggle('grave-n', E.avisos.some((x) => x.grave));
      ctx.pDet.querySelectorAll('.dr-pp-h').forEach((s, i) => { s.title = 'Llegada estimada'; s.innerHTML = `${D.reglas.icono(E.ls[i].avisos)}${E.ls[i].llega}`; });
    }
    function pintar() {
      const dia = diaDe(f.fecha), deHoy = rutas.filter((r) => r.activo && (r.dias || []).includes(dia));
      const sinViaje = deHoy.filter((r) => !viajes.some((v) => v.ruta_id === r.id && v.estado !== 'ANULADO'));
      const v = actual, dis = ed() ? '' : 'disabled';
      const opt = (lista, val, vacio = true) => `${vacio ? '<option value=""></option>' : ''}${lista.map(([id, t]) => `<option value="${id}" ${String(val ?? '') === String(id) ? 'selected' : ''}>${esc(t)}</option>`).join('')}`;
      if (!v && paso !== 'viajes') paso = 'viajes'; if (v && paso === 'parada' && !paradas.length) paso = 'lista';
      const nomRuta = (x) => rutas.find((r) => r.id === x.ruta_id)?.nombre || 'Sin ruta';
      const pasos = [['viajes', 'Viajes', 'ti-truck'], ['viaje', 'Datos', 'ti-edit'], ['resumen', 'Resumen', 'ti-gauge'], ['lista', 'Paradas', 'ti-list-numbers'], ['parada', 'Parada', 'ti-package']];
      ctx.pDet.innerHTML = `<div class="den dpl" data-ver="${paso}">
        <nav class="den-pasos" aria-label="Secciones de la planificación">${pasos.map(([k, tx, ic]) => `<button type="button" data-paso="${k}" aria-current="${k === paso ? 'step' : 'false'}" ${(!v && k !== 'viajes') || (k === 'parada' && !paradas.length) ? 'disabled' : ''}><i class="ti ${ic}" aria-hidden="true"></i><span>${tx}</span></button>`).join('')}</nav>
        <aside class="den-p dpl-viajes"><h3 class="den-h"><i class="ti ti-truck" aria-hidden="true"></i> Viajes del día (${viajes.length})</h3>
          <p class="dpl-guia${sinViaje.length ? ' falta' : ''}">${dia} · ${deHoy.length} ruta(s) programadas${sinViaje.length ? ` · <b title="${sinViaje.map((r) => esc(`${r.codigo} · ${r.nombre}`)).join(', ')}">${sinViaje.length} sin viaje</b>` : ''}</p>
          <div class="den-lista">${viajes.map((x) => { const n = x.id === v?.id ? paradas.length : cuantas.get(x.id) || 0; return `<button type="button" class="den-par est-v-${x.estado.replace(' ', '-').toLowerCase()}" data-viaje="${x.id}" ${x.id === v?.id ? 'aria-current="true"' : ''}><b>${x.numero}</b><span><span class="den-nom">${esc(nomRuta(x))}</span><small>${esc([placa(B, x.vehiculo_id), nomRutero(B, x.piloto_id)].filter(Boolean).join(' · '))}</small><span class="dpl-pie"><small>${n} parada${n === 1 ? '' : 's'}</small>${marcaViaje(x.estado)}</span></span></button>`; }).join('') || '<p class="ck-elige">No hay viajes para esta fecha.</p>'}</div>
          <div class="af3-pg" data-pie="V" hidden></div></aside>
        ${v ? `<form class="dr-viaje dpl-form" novalidate>
          <header class="den-p dpl-cab"><div class="dpl-tit"><b>Viaje ${v.numero}</b><strong>${esc(nomRuta(v))}</strong>${marcaViaje(v.estado)}</div>
            ${ed() ? `<div class="dpl-acc"><button type="button" class="boton secundario-sm" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>
              <button type="button" class="boton secundario-sm" data-accion="pedidos" title="Agrega a cada parada los pedidos pendientes de su cliente comprometidos hasta esta fecha"><i class="ti ti-clipboard-list" aria-hidden="true"></i> Traer pedidos</button>
              <button type="button" class="boton secundario-sm" data-accion="facturas" title="Agrega a cada parada las facturas de su cliente de los últimos 7 días que aún no van en un viaje"><i class="ti ti-file-invoice" aria-hidden="true"></i> Traer facturas</button>
              <button type="button" class="boton secundario-sm" data-accion="optimizar" title="Reparte los pedidos y paradas de esta fecha entre los vehículos y ordena cada recorrido"><i class="ti ti-route-alt-left" aria-hidden="true"></i> Optimizar el día</button>
              <button type="button" class="boton secundario-sm" data-accion="calcular" title="Suma los productos de todas las paradas: es lo que debe subir al vehículo"><i class="ti ti-calculator" aria-hidden="true"></i> Calcular carga</button>
              <button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button></div>` : ''}
            <div class="dpl-campos">
              <label class="campo"><span>Vehículo *</span><select name="vehiculo_id" ${dis}>${opt(B.vehiculos.filter((x) => x.estado !== 'INACTIVO').map((x) => [x.id, `${x.codigo} · ${x.placa}`]), v.vehiculo_id, false)}</select></label>
              <label class="campo"><span>Bodega de salida *</span><select name="bodega_id" ${dis}>${opt(B.bodegas.filter((b) => !B.vehiculos.some((x) => x.bodega_id === b.id)).map((b) => [b.id, `${b.codigo} · ${b.nombre}`]), v.bodega_id, false)}</select></label>
              <label class="campo"><span>Piloto</span><select name="piloto_id" ${dis}>${opt(B.ruteros.filter((x) => x.activo).map((x) => [x.id, x.nombre]), v.piloto_id)}</select></label>
              <label class="campo"><span>Ayudante</span><select name="ayudante_id" ${dis}>${opt(B.ruteros.filter((x) => x.activo).map((x) => [x.id, x.nombre]), v.ayudante_id)}</select></label>
              <label class="campo dpl-obs"><span>Observaciones</span><input name="observaciones" value="${esc(v.observaciones || '')}" maxlength="200" ${dis}></label>
            </div></header>
          <div class="dpl-rev"></div>
          <section class="den-p dpl-lista"><div class="rp-pestanas" role="tablist">${[['PARADAS', `Paradas (${paradas.length})`, 'ti-list-numbers'], ['AVISOS', 'Avisos', 'ti-alert-triangle']].map(([k, tx, ic]) => `<button type="button" role="tab" data-lado="${k}" aria-selected="${k === lado}" class="${k === lado ? 'activa' : ''}"><i class="ti ${ic}" aria-hidden="true"></i> <span>${tx}</span></button>`).join('')}</div>
            <div class="den-lista" data-l="PARADAS">${paradas.map((p, i) => { const pu = punto(p.punto_id); return `<button type="button" class="den-par dpl-par" data-elegir="${p.id}"><b>${i + 1}</b><time class="dr-pp-h"></time><span><span class="den-nom">${pu?.prioridad === 'ALTA' ? '<i class="ti ti-flag pc-rojo" role="img" aria-label="Prioridad alta" title="Prioridad alta"></i> ' : ''}${esc(pu?.nombre || 'Punto eliminado')}</span><small>${esc(pu?.direccion || '')}</small></span><span class="dpl-cob"></span></button>`; }).join('') || '<p class="tk-vacio">El viaje no tiene paradas.</p>'}</div>
            <div class="dpl-avisos" data-l="AVISOS"></div>
            <div class="af3-pg" data-pie="L" hidden></div>
            ${ed() ? '<input list="dr-puntos-l" data-ag-parada placeholder="Agregar parada: cliente o punto de entrega + Enter" aria-label="Agregar parada" autocomplete="off">' : ''}</section>
          <div class="dpl-det">${paradas.map((p, i) => { const ps = pprods.filter((x) => x.parada_id === p.id), pu = punto(p.punto_id); return `<section class="den-p dpl-parada" data-parada="${p.id}" hidden>
            <header class="den-quien"><b>${i + 1}</b><span><strong>${esc(pu?.nombre || 'Punto eliminado')}</strong><small>${esc(pu?.direccion || '')}</small></span>${ed() ? `<button type="button" class="icono-boton" data-quitar-parada="${p.id}" aria-label="Quitar parada" title="Quitar parada"><i class="ti ti-trash" aria-hidden="true"></i></button>` : ''}</header>
            <div class="dpl-cobro"><label class="campo"><span>Documento / pedido</span><input data-pp="documento" value="${esc(p.documento || '')}" maxlength="60" ${dis}></label>
              <label class="campo"><span>Forma de pago</span><select data-pp="forma_pago" ${dis}>${['CRÉDITO', 'EFECTIVO', 'CHEQUE', 'TRANSFERENCIA', 'TARJETA'].map((x) => `<option ${p.forma_pago === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
              <label class="campo"><span>Cobrar Q</span><input data-pp="cobro_valor" type="number" step="0.01" min="0" value="${num(p.cobro_valor) || ''}" ${dis}></label></div>
            <div class="den-fila den-cab"><span>Productos (${ps.length})</span><span>Cantidad</span><span></span></div>
            <div class="den-filas">${ps.map((x) => { const pr = prod(x.producto_id), n = esc(pr?.nombre || ''); return `<div class="den-fila" data-pprod="${x.id}"><span class="dpl-prod" title="${n}"><small>${esc(pr?.codigo_producto || pr?.codigo || '')}${x.de_factura ? ' · factura' : ''}</small><span>${n}</span></span><span><input type="number" min="0" step="any" data-cant aria-label="Cantidad de ${n}" value="${num(x.cantidad)}" ${dis}></span><span>${ed() ? `<button type="button" class="icono-boton" data-quitar-pprod="${x.id}" aria-label="Quitar ${n}"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</span></div>`; }).join('') || '<p class="tk-vacio">Sin productos: agrégalos abajo o trae los pedidos o las facturas.</p>'}</div>
            <div class="af3-pg" data-pie="P" hidden></div>
            ${ed() ? `<div class="dpl-ag"><input list="dr-prods" data-ag-prod placeholder="Agregar producto (código o nombre) + Enter" aria-label="Agregar producto" autocomplete="off"><input data-ag-fact placeholder="No. de factura + Enter" aria-label="Agregar factura" autocomplete="off"></div>
            <button type="submit" class="boton primario-sm dr-m-ok den-sig"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>` : ''}</section>`; }).join('') || '<section class="den-p den-nada"><p class="ck-elige"><i class="ti ti-map-pin-plus" aria-hidden="true"></i> Agrega la primera parada del viaje.</p></section>'}</div>
          <datalist id="dr-prods">${prods.filter((p) => p.estado === 'ACTIVO').map((p) => `<option value="${esc(`${p.nombre} — ${p.codigo_producto || p.codigo}`)}"></option>`).join('')}</datalist>
          <datalist id="dr-puntos-l">${ofrecer.map((p) => `<option value="${esc(`${p.nombre} — #${p.id}`)}">${esc(p.direccion || '')}</option>`).join('')}</datalist>
        </form>` : '<section class="den-p den-nada"><p class="ck-elige"><i class="ti ti-calendar-event" aria-hidden="true"></i> Genera los viajes del día o crea un viaje sin ruta.</p></section>'}
      </div>`;
      if (v) pintarRevision();
      elegir(sel);
    }
    // Muestra la parada elegida; las demás siguen en la pantalla, ocultas, para guardar todo junto.
    function elegir(id) {
      sel = paradas.some((p) => p.id === id) ? id : paradas[0]?.id ?? null;
      ctx.pDet.querySelectorAll('[data-parada]').forEach((s) => { s.hidden = Number(s.dataset.parada) !== sel; });
      ctx.pDet.querySelectorAll('[data-elegir]').forEach((b) => { if (Number(b.dataset.elegir) === sel) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      acomodar();
    }
    // Lo que se cobra y se entrega en cada parada, al día con lo que se escribe.
    function resumirParadas() {
      ctx.pDet.querySelectorAll('[data-elegir]').forEach((b) => {
        const s = ctx.pDet.querySelector(`[data-parada="${b.dataset.elegir}"]`), q = num(s.querySelector('[data-pp=cobro_valor]').value), n = s.querySelectorAll('[data-pprod]').length;
        b.querySelector('.dpl-cob').innerHTML = `<b>${q ? `Q ${fmt.monto(q)}` : esc(s.querySelector('[data-pp=forma_pago]').value)}</b><small>${n} producto${n === 1 ? '' : 's'}</small>`;
      });
    }
    function acomodar() {
      const el = ctx.pDet.querySelector('.dpl'); if (!el) return;
      altoFijo(el); resumirParadas();
      const pie = (k, d = el) => d.querySelector(`[data-pie=${k}]`), lv = el.querySelector('.dpl-viajes .den-lista');
      if (lv.clientHeight) pag.V = paginarFilas(lv, pie('V'), 'V', pag.V, viajes.findIndex((x) => x.id === actual?.id));
      if (!actual) return;
      el.querySelectorAll('.dpl-lista [data-l]').forEach((x) => { x.hidden = x.dataset.l !== lado; });
      const l = lado === 'PARADAS' ? el.querySelector('.dpl-lista .den-lista') : el.querySelector('.dpl-avisos .dr-avisos');
      if (l?.clientHeight) pag.L = paginarFilas(l, pie('L'), 'L', pag.L, lado === 'PARADAS' ? paradas.findIndex((p) => p.id === sel) : 0);
      const s = el.querySelector('[data-parada]:not([hidden])'), fs = s?.querySelector('.den-filas');
      if (fs?.clientHeight) pag.P = paginarFilas(fs, pie('P', s), 'P', pag.P, 0) ?? 0;
    }
    function irPaso(k) { paso = k; const el = ctx.pDet.querySelector('.dpl'); el.dataset.ver = k; el.querySelectorAll('[data-paso]').forEach((b) => b.setAttribute('aria-current', b.dataset.paso === k ? 'step' : 'false')); acomodar(); }
    const alCambiar = () => { if (!cont.isConnected) return removeEventListener('resize', alCambiar); setTimeout(acomodar); };
    addEventListener('resize', alCambiar);
    // Paradas de una ruta en un viaje nuevo.
    async function crearViaje(r, extra = {}) {
      const veh = extra.vehiculo_id || r?.vehiculo_id;
      const bod = extra.bodega_id || r?.bodega_id;
      if (!veh || !bod) throw new Error(`${r ? `La ruta ${r.codigo}` : 'El viaje'} no tiene vehículo o bodega de salida.`);
      const { data, error } = await sb.from('dr_viajes').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, fecha: f.fecha, ruta_id: r?.id || null, vehiculo_id: veh, bodega_id: bod,
        piloto_id: extra.piloto_id ?? r?.piloto_id ?? null, ayudante_id: extra.ayudante_id ?? r?.ayudante_id ?? null, km_inicial: B.vehiculos.find((x) => x.id === veh)?.km_actual ?? null }).select('*').single();
      if (error) throw error;
      if (r) {
        const { data: rp } = await sb.from('dr_ruta_puntos').select('punto_id, orden').eq('ruta_id', r.id).order('orden');
        const filas = (rp || []).map((x, i) => ({ viaje_id: data.id, punto_id: x.punto_id, cliente_id: punto(x.punto_id)?.cliente_id || null, orden: i + 1 }));
        if (filas.length) { const ins = await sb.from('dr_viaje_paradas').insert(filas); if (ins.error) throw ins.error; }
      }
      return data;
    }
    function leerParadas() {
      ctx.pDet.querySelectorAll('[data-parada]').forEach((s) => {
        const p = paradas.find((x) => String(x.id) === s.dataset.parada); if (!p) return;
        p.documento = s.querySelector('[data-pp=documento]').value.trim().toUpperCase() || null;
        p.forma_pago = s.querySelector('[data-pp=forma_pago]').value; p.cobro_valor = r2(s.querySelector('[data-pp=cobro_valor]').value);
        s.querySelectorAll('[data-pprod]').forEach((tr) => { const x = pprods.find((y) => String(y.id) === tr.dataset.pprod); if (x) x.cantidad = num(tr.querySelector('[data-cant]').value); });
      });
    }
    async function guardar(silencio = false) {
      leerParadas();
      const el = ctx.pDet.querySelector('.dr-viaje').elements, n = (k) => Number(el[k].value) || null;
      const r = await sb.from('dr_viajes').update({ vehiculo_id: n('vehiculo_id'), bodega_id: n('bodega_id'), piloto_id: n('piloto_id'), ayudante_id: n('ayudante_id'), observaciones: el.observaciones.value.trim().toUpperCase() || null }).eq('id', actual.id);
      if (r.error) { aviso(err(r.error)); return false; }
      for (const p of paradas) { const u = await sb.from('dr_viaje_paradas').update({ documento: p.documento, forma_pago: p.forma_pago, cobro_valor: p.cobro_valor, orden: paradas.indexOf(p) + 1 }).eq('id', p.id); if (u.error) { aviso(err(u.error)); return false; } }
      for (const x of pprods) { const u = await sb.from('dr_parada_productos').update({ cantidad: x.cantidad }).eq('id', x.id); if (u.error) { aviso(err(u.error)); return false; } }
      if (!silencio) aviso('Viaje guardado');
      return true;
    }
    // Suma lo de todas las paradas por producto y lo deja como «pedido» en la carga (conserva lo ya cargado).
    async function calcularCarga() {
      if (!(await guardar(true))) return;
      const tot = new Map(); pprods.forEach((x) => tot.set(x.producto_id, (tot.get(x.producto_id) || 0) + num(x.cantidad)));
      const { data: ya } = await sb.from('dr_viaje_productos').select('*').eq('viaje_id', actual.id);
      const existentes = ya || [];
      for (const [pid, q] of tot) {
        const filas = existentes.filter((x) => x.producto_id === pid);
        if (filas.length) { await sb.from('dr_viaje_productos').update({ pedido: 0 }).in('id', filas.slice(1).map((x) => x.id)); const u = await sb.from('dr_viaje_productos').update({ pedido: q }).eq('id', filas[0].id); if (u.error) return aviso(err(u.error)); }
        else { const i = await sb.from('dr_viaje_productos').insert({ viaje_id: actual.id, producto_id: pid, lote: '', pedido: q, costo_unitario: num(prod(pid)?.precio_costo) }); if (i.error) return aviso(err(i.error)); }
      }
      const sobran = existentes.filter((x) => !tot.has(x.producto_id) && num(x.cargado) === 0).map((x) => x.id);
      if (sobran.length) await sb.from('dr_viaje_productos').delete().in('id', sobran);
      await sb.from('dr_viaje_productos').update({ pedido: 0 }).eq('viaje_id', actual.id).not('producto_id', 'in', `(${[...tot.keys()].join(',') || 0})`);
      aviso(`Carga calculada: ${tot.size} producto(s), ${cant([...tot.values()].reduce((a, b) => a + b, 0))} unidades. Sigue en «Carga y despacho».`);
    }
    async function agregarFactura(parada, texto) {
      const t = String(texto).trim().toUpperCase(); if (!t) return;
      const m = t.match(/^(?:([A-Z0-9]+)\s*-\s*)?(\d+)$/); if (!m) return aviso('Escribe el número de factura (o serie-número)');
      let q = sb.from('facturas_venta').select('id, serie, numero, cliente_id, total, forma_pago, estado').eq('localidad_id', ctx.sel.loc).eq('numero', Number(m[2]));
      if (m[1]) q = q.eq('serie', m[1]);
      const { data, error } = await q; if (error) return aviso(err(error));
      const fs = (data || []).filter((x) => x.estado !== 'ANULADA');
      if (!fs.length) return aviso('No se encontró esa factura');
      if (fs.length > 1) return aviso('Hay varias facturas con ese número: escribe serie-número');
      return ponerFacturas(parada, fs);
    }
    async function ponerFacturas(parada, fs) {
      const ids = fs.map((x) => x.id);
      const { data: usadas } = await sb.from('dr_viaje_paradas').select('factura_id, viaje_id').in('factura_id', ids);
      const libres = fs.filter((x) => !(usadas || []).some((u) => u.factura_id === x.id));
      if (!libres.length) { aviso('Esa factura ya va en un viaje'); return 0; }
      const { data: ls, error } = await sb.from('factura_venta_lineas').select('*').in('factura_id', libres.map((x) => x.id));
      if (error) { aviso(err(error)); return 0; }
      const filas = (ls || []).filter((l) => l.producto_id && l.inventario !== false).map((l) => ({ parada_id: parada.id, producto_id: l.producto_id, cantidad: num(l.cantidad), precio: num(l.precio), de_factura: true }));
      if (filas.length) { const i = await sb.from('dr_parada_productos').insert(filas); if (i.error) { aviso(err(i.error)); return 0; } }
      const f0 = libres[0], contado = /CONTADO/.test(f0.forma_pago || '');
      const tot = r2(libres.reduce((t, x) => t + num(x.total), 0));
      const u = await sb.from('dr_viaje_paradas').update({ factura_id: f0.id, documento: libres.map(docFactura).join(', ').slice(0, 120), forma_pago: contado ? 'EFECTIVO' : 'CRÉDITO', cobro_valor: contado ? tot : 0 }).eq('id', parada.id);
      if (u.error) aviso(err(u.error));
      return libres.length;
    }
    async function traerFacturas() {
      if (!(await guardar(true))) return;
      const desde = new Date(`${f.fecha}T12:00:00`); desde.setDate(desde.getDate() - 7);
      const clientes = [...new Set(paradas.map((p) => p.cliente_id).filter(Boolean))];
      if (!clientes.length) return aviso('Las paradas no tienen cliente ligado (revisa los puntos de entrega)');
      const { data, error } = await sb.from('facturas_venta').select('id, serie, numero, cliente_id, total, forma_pago, estado, fecha_emision').eq('localidad_id', ctx.sel.loc).in('cliente_id', clientes)
        .gte('fecha_emision', desde.toISOString().slice(0, 10)).lte('fecha_emision', `${f.fecha}T23:59:59`);
      if (error) return aviso(err(error));
      let n = 0;
      for (const p of paradas) { if (p.factura_id) continue; const fs = (data || []).filter((x) => x.cliente_id === p.cliente_id && x.estado !== 'ANULADA'); if (fs.length) n += await ponerFacturas(p, fs); }
      aviso(n ? `${n} factura(s) agregadas a las paradas` : 'No hay facturas pendientes de esos clientes en los últimos 7 días');
      await abrir(actual);
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargar(null);
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); return cargar(null); }
      if (actual && ['vehiculo_id', 'bodega_id', 'piloto_id', 'ayudante_id'].includes(e.target.name)) { pintarRevision(); acomodar(); }
    });
    cont.addEventListener('input', (e) => { if (!e.target.closest('.dpl-form') || e.target.matches('[data-ag-prod], [data-ag-fact], [data-ag-parada]')) return; cambios = true; if (e.target.matches('[data-pp]')) resumirParadas(); });
    cont.addEventListener('submit', async (e) => { if (e.target.matches('.dr-viaje')) { e.preventDefault(); if (await guardar()) await cargar(actual.id); } });
    cont.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter') return;
      const ap = e.target.closest('[data-ag-prod]'), af = e.target.closest('[data-ag-fact]'), apa = e.target.closest('[data-ag-parada]');
      if (!ap && !af && !apa) return;
      e.preventDefault(); const t = e.target.value.trim(); e.target.value = ''; if (!t) return;
      await guardar(true);
      if (apa) {
        const id = Number((t.match(/#(\d+)$/) || [])[1]); const pu = ofrecer.find((p) => p.id === id) || ofrecer.find((p) => p.nombre.toUpperCase() === t.toUpperCase());
        if (!pu) return aviso('Elige un punto de entrega de la lista');
        const i = await sb.from('dr_viaje_paradas').insert({ viaje_id: actual.id, punto_id: pu.id, cliente_id: pu.cliente_id, orden: paradas.length + 1 }); if (i.error) return aviso(err(i.error));
        await abrir(actual); pag.L = null; pag.P = 0; lado = 'PARADAS'; elegir(paradas.at(-1)?.id); return ctx.pDet.querySelector('[data-ag-parada]')?.focus();
      }
      const parada = paradas.find((p) => String(p.id) === e.target.closest('[data-parada]').dataset.parada);
      if (af) { await agregarFactura(parada, t); return abrir(actual); }
      const cod = t.includes(' — ') ? t.slice(t.lastIndexOf(' — ') + 3) : t;
      const p = prods.find((x) => `${x.nombre} — ${x.codigo_producto || x.codigo}`.toUpperCase() === t.toUpperCase()) || window.LECTOR.buscar(prods, cod);
      if (!p) return aviso('Ese producto no está en el catálogo');
      const ya = pprods.find((x) => x.parada_id === parada.id && x.producto_id === p.id && !x.de_factura);
      const r = ya ? await sb.from('dr_parada_productos').update({ cantidad: num(ya.cantidad) + 1 }).eq('id', ya.id) : await sb.from('dr_parada_productos').insert({ parada_id: parada.id, producto_id: p.id, cantidad: 1 });
      if (r.error) return aviso(err(r.error));
      if (!ya) pag.P = 1e6; await abrir(actual);
      ctx.pDet.querySelector(`[data-parada="${parada.id}"] [data-ag-prod]`)?.focus();
    });
    cont.addEventListener('click', async (e) => {
      const tr = e.target.closest('.dpl [data-viaje]');
      if (tr) {
        const v = viajes.find((x) => String(x.id) === tr.dataset.viaje); if (v.id === actual?.id) return irPaso('viaje');
        if (cambios && !confirm('Hay cambios de este viaje sin guardar. ¿Abrir el otro viaje y descartarlos?')) return;
        paso = 'viaje'; await abrir(v); return ctx.pDet.querySelector(`[data-viaje="${v.id}"]`)?.focus({ preventScroll: true });
      }
      const el = e.target.closest('[data-elegir]'); if (el) { pag.P = 0; paso = 'parada'; elegir(Number(el.dataset.elegir)); return irPaso('parada'); }
      const pz = e.target.closest('[data-paso]'); if (pz) return irPaso(pz.dataset.paso);
      const ld = e.target.closest('[data-lado]'); if (ld) { lado = ld.dataset.lado; pag.L = lado === 'PARADAS' ? null : 0; ctx.pDet.querySelectorAll('[data-lado]').forEach((b) => { const si = b.dataset.lado === lado; b.classList.toggle('activa', si); b.setAttribute('aria-selected', si); }); return acomodar(); }
      const pg = e.target.closest('[data-pag]'); if (pg) { const [c, d] = pg.dataset.pag.split(':'); pag[c] = (pag[c] || 0) + Number(d); return acomodar(); }
      const qp = e.target.closest('[data-quitar-parada]');
      if (qp) { if (!confirm('¿Quitar la parada del viaje?')) return; await guardar(true); const r = await sb.from('dr_viaje_paradas').delete().eq('id', Number(qp.dataset.quitarParada)); if (r.error) return aviso(err(r.error)); return abrir(actual); }
      const qx = e.target.closest('[data-quitar-pprod]');
      if (qx) { await guardar(true); const r = await sb.from('dr_parada_productos').delete().eq('id', Number(qx.dataset.quitarPprod)); if (r.error) return aviso(err(r.error)); return abrir(actual); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'generar') {
        const dia = diaDe(f.fecha), faltan = rutas.filter((r) => r.activo && (r.dias || []).includes(dia) && !viajes.some((v) => v.ruta_id === r.id && v.estado !== 'ANULADO'));
        if (!faltan.length) return aviso('Todas las rutas de este día ya tienen su viaje');
        const malos = []; let n = 0;
        for (const r of faltan) { try { await crearViaje(r); n++; } catch (x) { malos.push(x.message); } }
        aviso(`${n} viaje(s) generados${malos.length ? ` · ${malos.join(' ')}` : ''}`); return cargar(null);
      }
      if (a === 'viaje-libre') {
        const veh = B.vehiculos.find((v) => v.estado === 'ACTIVO'), bod = B.bodegas.find((b) => !B.vehiculos.some((v) => v.bodega_id === b.id) && b.estado !== 'INACTIVO');
        if (!veh || !bod) return aviso('Registra primero un vehículo activo y una bodega');
        try { const v = await crearViaje(null, { vehiculo_id: veh.id, bodega_id: bod.id }); aviso(`Viaje ${v.numero} creado: agrégale las paradas`); return cargar(v.id); } catch (x) { return aviso(err(x)); }
      }
      if (a === 'optimizar') return D.irProceso?.('dr-optimizar', { fecha: f.fecha });
      if (a === 'calcular') return calcularCarga();
      if (a === 'facturas') return traerFacturas();
      if (a === 'pedidos') return traerPedidos();
      if (a === 'anular') {
        const m = prompt(`Motivo de la anulación del viaje ${actual.numero}:`); if (!m) return;
        const { error } = await sb.from('dr_viajes').update({ estado: 'ANULADO', motivo_anulacion: m.toUpperCase(), anulado_por: (window.FIN.perfil()?.usuario || '').toUpperCase() }).eq('id', actual.id);
        if (error) return aviso(err(error)); aviso('Viaje anulado'); return cargar(actual.id);
      }
    });
    iniciar();
  };

  // ===================== Carga y despacho =====================
  window.PANTALLAS['dr-carga'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Carga y despacho', icono: 'ti-truck-loading', clase: 'bk-movimientos bm-solo cx-rep dr-carga', grupo: 'Distribución y Rutas · Operación' });
    const { sb } = ctx;
    const f = { fecha: D.hoy(), formato: 'PDF' };
    let B = null, rutas = [], viajes = [], prods = [], actual = null, carga = [], exis = new Map(), ultima = null;
    const enCola = window.LECTOR.cola();
    const ed = () => ctx.admin && actual && ['PLANIFICADO', 'CARGANDO'].includes(actual.estado);
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-truck-loading'); return; }
      try {
        B = await base(ctx); [rutas, prods] = await Promise.all([rutasDe(ctx), productosDe(ctx)]);
        const v = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', f.fecha).neq('estado', 'ANULADO').order('numero'); if (v.error) throw v.error;
        viajes = v.data || [];
      } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      actual = viajes.find((x) => x.id === id) || viajes.find((x) => x.estado !== 'CERRADO') || viajes[0] || null;
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label>
        <label class="campo dr-2"><span>Viaje</span><select name="viaje">${viajes.map((v) => `<option value="${v.id}" ${v.id === actual?.id ? 'selected' : ''}>No. ${v.numero} · ${esc(rutas.find((r) => r.id === v.ruta_id)?.nombre || 'sin ruta')} · ${esc(placa(B, v.vehiculo_id))} · ${D.ESTADO_VIAJE[v.estado][0]}</option>`).join('')}</select></label>`,
        `<span class="iv-imp"><select name="formato" aria-label="Formato"><option ${f.formato === 'PDF' ? 'selected' : ''}>PDF</option><option ${f.formato === 'EXCEL' ? 'selected' : ''}>EXCEL</option></select><button type="button" class="boton secundario-sm" data-accion="manifiesto"><i class="ti ti-printer" aria-hidden="true"></i> Manifiesto de carga</button></span>`);
      await abrir(actual);
    }
    async function abrir(v) {
      actual = v; carga = []; exis = new Map();
      if (v) {
        const [c, e] = await Promise.all([sb.from('dr_viaje_productos').select('*').eq('viaje_id', v.id).order('id'),
          sb.from('existencias').select('producto_id, existencia').eq('bodega_id', v.bodega_id)]);
        carga = c.data || []; (e.data || []).forEach((x) => exis.set(x.producto_id, (exis.get(x.producto_id) || 0) + num(x.existencia)));
      }
      pintar();
    }
    const prod = (id) => prods.find((p) => p.id === id);
    function pintar() {
      const v = actual;
      if (!v) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="ck-elige"><i class="ti ti-truck-loading" aria-hidden="true"></i> No hay viajes para esta fecha: créalos en «Planificación del día».</p></div>`; return; }
      const ped = carga.reduce((t, x) => t + num(x.pedido), 0), car = carga.reduce((t, x) => t + num(x.cargado), 0);
      const pct = ped ? Math.min(100, Math.round((car / ped) * 100)) : car ? 100 : 0;
      const faltan = carga.filter((x) => num(x.cargado) < num(x.pedido)).length, sinEx = carga.filter((x) => num(x.cargado) > (exis.get(x.producto_id) || 0) + 0.00005 && v.estado !== 'EN RUTA' && v.estado !== 'CERRADO').length;
      const ve = B.vehiculos.find((x) => x.id === v.vehiculo_id);
      const detC = (t, xs) => D.det.ventana(t, [['Producto', 'texto', (x) => { const p = prod(x.producto_id); return p ? `${p.codigo_producto || p.codigo} · ${p.nombre}` : ''; }], ['Lote', 'texto', (x) => x.lote], ['Pedido', 'suma', (x) => num(x.pedido)], ['Cargado', 'suma', (x) => num(x.cargado)], ['Falta', 'suma', (x) => Math.max(0, num(x.pedido) - num(x.cargado))], ['Existencia en bodega', 'numero', (x) => exis.get(x.producto_id) || 0], ['Valor cargado', 'monto', (x) => num(x.cargado) * num(x.costo_unitario)]], xs, { sub: `Viaje No. ${v.numero}` });
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">
        <section class="pr-cab"><div class="pr-id"><small>Viaje</small><b>No. ${v.numero}</b>${marcaViaje(v.estado)}</div>
          <div class="pr-datos"><span><small>Ruta</small>${esc(rutas.find((r) => r.id === v.ruta_id)?.nombre || 'Sin ruta')}</span><span><small>Vehículo</small>${esc(ve ? `${ve.codigo} · ${ve.placa}` : '')}</span>
            <span><small>Bodega de salida</small>${esc(nomBodega(B, v.bodega_id))}</span><span><small>Piloto</small>${esc(nomRutero(B, v.piloto_id) || '—')}</span>
            ${v.despachado_en ? `<span><small>Despachó</small>${esc(`${v.despachado_por || ''} · ${horaGt(v.despachado_en)}`)}</span>` : ''}</div>
          <div class="pr-acc">${window.ETIQUETAS.boton(carga.length)}${ed() ? `<label class="campo dr-km"><span>Km de salida</span><input type="number" name="km_inicial" value="${v.km_inicial ?? ve?.km_actual ?? ''}" step="0.1"></label>
            <button type="button" class="boton secundario-sm" data-accion="todo" title="Marca como cargado todo lo pedido"><i class="ti ti-checks" aria-hidden="true"></i> Cargar todo lo pedido</button>
            <button type="button" class="boton primario-sm" data-accion="despachar"><i class="ti ti-truck-delivery" aria-hidden="true"></i> Despachar</button>` : ''}
            ${ctx.admin && v.estado === 'EN RUTA' ? '<button type="button" class="boton secundario-sm" data-accion="revertir"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir despacho</button>' : ''}</div></section>
        <div class="ec-kpis">${kpi('Productos', carga.length, '', detC('Productos', carga))}${kpi('Pedido', cant(ped), '', detC('Pedido', carga))}${kpi('Cargado', `${cant(car)} · ${pct} %`, pct >= 100 ? 'ec-fin' : '', detC('Cargado', carga))}${kpi('Faltan por cargar', faltan, faltan ? 'ec-alerta' : '', detC('Faltan por cargar', carga.filter((x) => num(x.cargado) < num(x.pedido))))}${sinEx ? kpi('Sin existencia suficiente', sinEx, 'ec-alerta', detC('Sin existencia suficiente', carga.filter((x) => num(x.cargado) > (exis.get(x.producto_id) || 0) + 0.00005))) : ''}
          ${ve && num(ve.capacidad_kg) ? kpi('Capacidad', `${cant(ve.capacidad_kg)} kg`) : ''}</div>
        ${ed() ? window.LECTOR.barra({ placeholder: 'Escanee cada producto que sube al vehículo (repetir suma 1)' }) : ''}
        <div class="pc-lineas cx-tabla iv-tabla pr-lineas"><table><thead><tr><th>Código</th><th>Producto</th><th>Lote</th><th class="num">Pedido</th><th class="num">Cargado</th><th class="num">Falta</th><th class="num">Existencia en bodega</th>${ed() ? '<th></th>' : ''}</tr></thead>
          <tbody>${carga.map((x) => { const p = prod(x.producto_id); const fal = num(x.pedido) - num(x.cargado); const ex = exis.get(x.producto_id) || 0; return `<tr data-c="${x.id}" class="${x.id === ultima ? 'lb-ultima' : ''}">
            <td class="fuerte">${esc(p?.codigo_producto || p?.codigo || '')}${p?.codigo_barras ? `<small class="lb-barras">${esc(p.codigo_barras)}</small>` : ''}</td><td>${esc(p?.nombre || '')}${num(x.pedido) === 0 ? ' <span class="pc-marca pendiente">no pedido</span>' : ''}</td>
            <td><input data-lote value="${esc(x.lote || '')}" maxlength="40" ${ed() ? '' : 'disabled'} aria-label="Lote"></td><td class="num">${cant(x.pedido)}</td>
            <td class="num"><input type="number" min="0" step="any" data-cargado value="${num(x.cargado)}" ${ed() ? '' : 'disabled'} aria-label="Cargado"></td>
            <td class="num ${fal > 0 ? 'pc-rojo' : fal < 0 ? 'dr-ambar' : 'tk-tenue'}">${fal ? cant(fal) : '✓'}</td><td class="num ${num(x.cargado) > ex && ed() ? 'pc-rojo' : ''}">${cant(ex)}</td>
            ${ed() ? `<td><button type="button" class="icono-boton" data-quitar="${x.id}" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button></td>` : ''}</tr>`; }).join('')
            || `<tr><td colspan="8" class="tk-vacio">Sin productos. Calcula la carga en «Planificación del día» o escanea lo que subes al vehículo.</td></tr>`}</tbody></table></div>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> «Despachar» crea y opera el traslado <b>${esc(nomBodega(B, v.bodega_id))} → ${esc(nomBodega(B, ve?.bodega_id))}</b> en Inventarios con lo cargado, y el viaje pasa a «En ruta».</p>
      </div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      if (ed()) window.LECTOR.enfocar(ctx.pDet);
    }
    async function guardarFila(tr) {
      const x = carga.find((y) => String(y.id) === tr.dataset.c); if (!x) return;
      const d = { cargado: num(tr.querySelector('[data-cargado]').value), lote: tr.querySelector('[data-lote]').value.trim().toUpperCase() };
      const { data, error } = await sb.from('dr_viaje_productos').update(d).eq('id', x.id).select('*').single();
      if (error) return aviso(/duplicate|unique/i.test(error.message) ? 'Ese producto ya tiene una línea con ese lote' : err(error));
      Object.assign(x, data); await marcarCargando(); pintar();
    }
    async function marcarCargando() { if (actual.estado === 'PLANIFICADO') { const r = await sb.from('dr_viajes').update({ estado: 'CARGANDO' }).eq('id', actual.id); if (!r.error) actual.estado = 'CARGANDO'; } }
    async function escanear(codigo) {
      const L = window.LECTOR; if (!ed()) return;
      const p = L.buscar(prods, codigo);
      if (!p) { L.pitar(false); return L.mensaje(ctx.pDet, `El código ${L.limpio(codigo)} no está en el catálogo de productos`, 'error'); }
      let x = carga.find((y) => y.producto_id === p.id && num(y.cargado) < num(y.pedido)) || carga.find((y) => y.producto_id === p.id);
      if (x) {
        const { data, error } = await sb.from('dr_viaje_productos').update({ cargado: num(x.cargado) + 1 }).eq('id', x.id).select('*').single();
        if (error) { L.pitar(false); return L.mensaje(ctx.pDet, err(error), 'error'); }
        Object.assign(x, data);
      } else {
        const { data, error } = await sb.from('dr_viaje_productos').insert({ viaje_id: actual.id, producto_id: p.id, lote: '', pedido: 0, cargado: 1, costo_unitario: num(p.precio_costo) }).select('*').single();
        if (error) { L.pitar(false); return L.mensaje(ctx.pDet, err(error), 'error'); }
        carga.push(data); x = data;
      }
      await marcarCargando(); ultima = x.id; pintar();
      const ex = exis.get(p.id) || 0, sobre = num(x.cargado) > num(x.pedido) && num(x.pedido) > 0, sinEx = num(x.cargado) > ex;
      L.pitar(!sobre && !sinEx && num(x.pedido) > 0);
      L.mensaje(ctx.pDet, `${p.nombre} · cargado ${cant(x.cargado)} de ${cant(x.pedido)}${num(x.pedido) === 0 ? ' · no estaba pedido' : sobre ? ' · más de lo pedido' : ''}${sinEx ? ` · la bodega solo tiene ${cant(ex)}` : ''}`, !sobre && !sinEx && num(x.pedido) > 0 ? 'ok' : 'aviso');
      ctx.pDet.querySelector(`tr[data-c="${x.id}"]`)?.scrollIntoView({ block: 'nearest' });
      L.enfocar(ctx.pDet);
    }
    async function despachar() {
      const kmI = ctx.pDet.querySelector('[name=km_inicial]')?.value;
      const car = carga.filter((x) => num(x.cargado) > 0);
      if (!car.length) return aviso('Escanea o escribe lo cargado antes de despachar');
      const faltan = carga.filter((x) => num(x.cargado) < num(x.pedido));
      if (!confirm(`¿Despachar el viaje ${actual.numero}?\n\n${car.length} producto(s) se trasladan de ${nomBodega(B, actual.bodega_id)} al vehículo ${placa(B, actual.vehiculo_id)}.${faltan.length ? `\n${faltan.length} producto(s) van incompletos.` : ''}`)) return;
      if (kmI !== '' && kmI != null) await sb.from('dr_viajes').update({ km_inicial: num(kmI) }).eq('id', actual.id);
      let r = await sb.rpc('dr_despachar', { p_viaje: actual.id, p_forzar: false });
      if (r.error && /EXISTENCIA/.test(r.error.message)) {
        if (!confirm(`${r.error.message.replace(/^.*EXISTENCIA:\s*/, '')}\n\n¿Despachar de todas formas (la bodega queda en negativo)?`)) return;
        r = await sb.rpc('dr_despachar', { p_viaje: actual.id, p_forzar: true });
      }
      if (r.error) return aviso(err(r.error));
      aviso(`Despachado: traslado ${r.data.traslado} operado en Inventarios. El viaje está en ruta.`);
      await cargar(actual.id);
    }
    function manifiesto() {
      const v = actual; if (!v) return aviso('Elige un viaje');
      const ve = B.vehiculos.find((x) => x.id === v.vehiculo_id);
      const cfg = { titulo: `Manifiesto de carga · Viaje No. ${v.numero}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Manifiesto', archivo: `manifiesto_viaje_${v.numero}`,
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fmt.fechaDia(v.fecha)}`, `Ruta: ${rutas.find((r) => r.id === v.ruta_id)?.nombre || 'sin ruta'}`, `Vehículo: ${ve ? `${ve.codigo} · ${ve.placa}` : ''}`, `Piloto: ${nomRutero(B, v.piloto_id) || '—'}`, `Bodega: ${nomBodega(B, v.bodega_id)}`],
        columnas: [col('Código', 'texto', 14), col('Producto', 'texto', 44), col('Lote', 'texto', 12), col('Pedido', 'numero', 10), col('Cargado', 'numero', 10), col('Diferencia', 'numero', 10), col('Costo', 'monto', 12), col('Valor cargado', 'monto', 14)],
        filas: carga.map((x) => { const p = prod(x.producto_id); return { valores: [p?.codigo_producto || String(p?.codigo ?? ''), p?.nombre || '', x.lote || '', num(x.pedido), num(x.cargado), r2(num(x.cargado) - num(x.pedido)), num(x.costo_unitario), r2(num(x.cargado) * num(x.costo_unitario))] }; }) };
      cfg.filas.push({ valores: ['Total', '', '', r2(carga.reduce((t, x) => t + num(x.pedido), 0)), r2(carga.reduce((t, x) => t + num(x.cargado), 0)), '', '', r2(carga.reduce((t, x) => t + num(x.cargado) * num(x.costo_unitario), 0))], tipo: 'total' });
      if (f.formato === 'PDF') cfg.firmas = ['Entregó (bodega)', `Recibió (piloto)${nomRutero(B, v.piloto_id) ? `: ${nomRutero(B, v.piloto_id)}` : ''}`, 'Vo. Bo. supervisor'];
      salida(f.formato, cfg);
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargar(null);
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); return cargar(null); }
      if (e.target.name === 'viaje') return abrir(viajes.find((v) => String(v.id) === e.target.value));
      if (e.target.name === 'formato') { f.formato = e.target.value; return; }
      if (e.target.matches('[data-cargado], [data-lote]')) return guardarFila(e.target.closest('tr[data-c]'));
    });
    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-escanear]')) { e.preventDefault(); const c = e.target.value; e.target.value = ''; if (c.trim()) enCola(() => escanear(c)); } });
    cont.addEventListener('click', async (e) => {
      const q = e.target.closest('[data-quitar]');
      if (q) { const r = await sb.from('dr_viaje_productos').delete().eq('id', Number(q.dataset.quitar)); if (r.error) return aviso(err(r.error)); return abrir(actual); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'manifiesto') return manifiesto();
      if (a === 'etiquetas') return window.ETIQUETAS.deDocumento(ctx.sel.loc, `Viaje ${actual.numero}`, carga.map((x) => ({ producto_id: x.producto_id, cantidad: num(x.cargado) || num(x.pedido), lote: x.lote })));
      if (a === 'despachar') return despachar();
      if (a === 'todo') { for (const x of carga) if (num(x.cargado) < num(x.pedido)) await sb.from('dr_viaje_productos').update({ cargado: x.pedido }).eq('id', x.id); await marcarCargando(); return abrir(actual); }
      if (a === 'revertir') {
        if (!confirm(`¿Revertir el despacho del viaje ${actual.numero}? Se anula el traslado y la carga vuelve a la bodega.`)) return;
        const r = await sb.rpc('dr_revertir_despacho', { p_viaje: actual.id }); if (r.error) return aviso(err(r.error));
        aviso('Despacho revertido'); return cargar(actual.id);
      }
    });
    iniciar();
  };

  // ===================== Entregas (celular del rutero) =====================
  // Pantalla pensada para el teléfono: tarjetas grandes, navegación con Google Maps o Waze, entrega escaneando,
  // cobro, foto y firma. En computadora todo va en tres paletas; en el teléfono, en cuatro pasos (paradas, cliente, productos y
  // entrega), siempre sin desplazar: lo que no cabe pasa a otra página. Mientras está abierta con un viaje en ruta, guarda la posición del vehículo cada minuto.
  window.PANTALLAS['dr-entregas'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Entregas (celular)', icono: 'ti-device-mobile', clase: 'bk-movimientos bm-solo cx-rep dr-movil', grupo: 'Distribución y Rutas · Operación' });
    const { sb } = ctx;
    let B = null, prods = [], misRuteros = [], viajes = [], actual = null, paradas = [], pprods = [], mots = [], puntos = new Map(), abierta = null, firma = null, foto = null, vigia = null, ultimaPos = null, lecturas = new Map(), bitacora = false, paso = 'cliente', inc = false, pagL = null, pagP = 0, cambios = false;
    const limpiarEvidencia = () => { firma = null; foto = null; };
    const enCola = window.LECTOR.cola();
    const yo = () => window.FIN.perfil();
    let tocado = false; const huella = (ps) => ps.map((p) => `${p.id}:${p.orden}`).join();
    async function iniciar() {
      if (!(await ctx.cargarBase())) return; await cargar();
      // Si la oficina cambia la ruta (re-optimización), el piloto la ve en un minuto; espera si está llenando una entrega.
      const reloj = setInterval(async () => {
        if (!cont.isConnected) return clearInterval(reloj); const v = actual; if (!v || document.hidden) return;
        const { data, error } = await sb.from('dr_viaje_paradas').select('id, orden').eq('viaje_id', v.id).order('orden'); if (error || v !== actual || huella(data || []) === huella(paradas)) return;
        if (tocado || firma || foto || lecturas.size) return aviso('La oficina actualizó tu ruta: se mostrará al terminar esta entrega'); await abrir(v); aviso('La oficina actualizó tu ruta');
      }, 60000);
    }
    cont.addEventListener('input', (e) => { if (e.target.name !== 'viaje') tocado = true; if (e.target.closest('.den-det') && !e.target.matches('[data-escanear]')) { cambios = true; marcar(); } });
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-device-mobile'); return; }
      try {
        B = await base(ctx); prods = await productosDe(ctx); mots = await D.motivos(ctx, ['ENTREGA FALLIDA', 'DEVOLUCIÓN']);
        misRuteros = B.ruteros.filter((r) => r.perfil_id && r.perfil_id === yo()?.id).map((r) => r.id);
        let q = sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'EN RUTA').order('fecha', { ascending: false }).order('numero');
        if (misRuteros.length && !ctx.admin) q = q.or(`piloto_id.in.(${misRuteros.join(',')}),ayudante_id.in.(${misRuteros.join(',')})`);
        const v = await q; if (v.error) throw v.error;
        viajes = (v.data || []).filter((x) => ctx.admin || misRuteros.includes(x.piloto_id) || misRuteros.includes(x.ayudante_id));
      } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      // El rutero con un solo viaje entra directo a él; el administrador elige.
      actual = viajes.find((x) => x.id === id) || viajes[0] || null;
      ctx.filtros(viajes.length > 1 ? `<label class="campo dr-2"><span>Viaje</span><select name="viaje">${viajes.map((v) => `<option value="${v.id}" ${v.id === actual?.id ? 'selected' : ''}>No. ${v.numero} · ${esc(placa(B, v.vehiculo_id))} · ${esc(nomRutero(B, v.piloto_id))}</option>`).join('')}</select></label>` : '');
      await abrir(actual);
    }
    async function abrir(v) {
      if (v?.id !== actual?.id) lecturas = new Map(); actual = v; paradas = []; pprods = []; abierta = null; tocado = cambios = inc = false; pagL = null; pagP = 0; limpiarEvidencia();
      if (v) {
        const { data } = await sb.from('dr_viaje_paradas').select('*').eq('viaje_id', v.id).order('orden');
        paradas = data || [];
        const ids = [...new Set(paradas.map((p) => p.punto_id).filter(Boolean))];
        if (ids.length) { const { data: ps } = await sb.from('dr_puntos').select('*').in('id', ids); puntos = new Map((ps || []).map((p) => [p.id, p])); }
        if (paradas.length) pprods = await leerTodo(() => sb.from('dr_parada_productos').select('*').in('parada_id', paradas.map((p) => p.id)).order('id'));
        abierta = paradas.find((p) => p.estado === 'PENDIENTE')?.id || null; paso = abierta ? 'cliente' : 'paradas';
        bitacora = !(await sb.from('dr_bitacora').select('id').limit(1)).error;
        rastrear();
      }
      pintar();
    }
    // Posición del vehículo: cada 15 segundos si avanzó más de 50 m y cada minuto si está detenido, mientras la pantalla esté abierta.
    // Con un viaje en ruta el celular mantiene la pantalla encendida: apagada, el navegador deja de dar la ubicación.
    let candado = null;
    async function despierto() { if (vigia == null || candado || document.hidden || !navigator.wakeLock) return; try { candado = await navigator.wakeLock.request('screen'); candado.addEventListener('release', () => { candado = null; }); if (!cont.isConnected) candado.release(); } catch (_) { candado = null; } }
    document.addEventListener('visibilitychange', () => { if (cont.isConnected) despierto(); });
    function rastrear() {
      if (vigia != null || !navigator.geolocation || !actual) return;
      vigia = navigator.geolocation.watchPosition(async (p) => {
        if (!cont.isConnected) { navigator.geolocation.clearWatch(vigia); vigia = null; candado?.release(); return; }
        const ahora = Date.now(), u = { lat: p.coords.latitude, lng: p.coords.longitude };
        if (ultimaPos && ahora - ultimaPos.t < 60000 && (ahora - ultimaPos.t < 15000 || km(ultimaPos, u) < 0.05)) return;
        ultimaPos = { ...u, t: ahora };
        await sb.from('dr_posiciones').insert({ localidad_id: ctx.sel.loc, viaje_id: actual.id, vehiculo_id: actual.vehiculo_id, latitud: u.lat, longitud: u.lng, precision_m: r2(p.coords.accuracy), velocidad_kmh: p.coords.speed != null ? r2(p.coords.speed * 3.6) : null });
        const g = ctx.pDet.querySelector('[data-gps]'); if (g) g.innerHTML = `<i class="ti ti-map-pin" aria-hidden="true"></i> GPS ±${Math.round(p.coords.accuracy)} m`;
      }, () => { const g = ctx.pDet.querySelector('[data-gps]'); if (g) g.innerHTML = '<i class="ti ti-map-pin-off" aria-hidden="true"></i> Sin GPS'; }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 60000 });
      despierto();
    }
    const prod = (id) => prods.find((p) => p.id === id);
    // Motivos del catálogo «Incidencias y motivos» (script 632); sin él, la lista fija. El que ya tenía la parada siempre aparece.
    function opMotivos(sel) {
      const op = (m) => `<option value="${esc(m)}" ${sel === m ? 'selected' : ''}>${esc(m)}</option>`;
      const g = (t, tx) => { const xs = mots.filter((m) => m.tipo === t); return xs.length ? `<optgroup label="${tx}">${xs.map((m) => op(m.nombre)).join('')}</optgroup>` : ''; };
      const lista = mots.length ? mots.map((m) => m.nombre) : MOTIVOS;
      return (sel && !lista.includes(sel) ? op(sel) : '') + (mots.length ? g('ENTREGA FALLIDA', 'Entrega fallida') + g('DEVOLUCIÓN', 'Devolución') : MOTIVOS.map(op).join(''));
    }
    // Horario de recepción, acceso y prioridad del punto, para el rutero.
    function recepcion(pu) {
      const h = [D.horario(pu.horario_desde, pu.horario_hasta), D.horario(pu.horario2_desde, pu.horario2_hasta)].filter(Boolean).join(' · ');
      const xs = [h && `<span><small>Recibe</small> <b>${esc(h)}</b></span>`, pu.tipo_acceso && `<span><small>Acceso</small> <b>${esc(pu.tipo_acceso)}</b></span>`, pu.prioridad === 'ALTA' && '<b class="pc-rojo">Prioridad alta</b>'].filter(Boolean);
      return xs.length ? `<p class="dr-m-rec">${xs.join('')}</p>` : '';
    }
    const tituloP = (ic, tx) => `<h3 class="den-h"><i class="ti ${ic}" aria-hidden="true"></i> ${tx}</h3>`;
    const direccion = (pu) => esc([pu.direccion, pu.zona ? `zona ${pu.zona}` : ''].filter(Boolean).join(' · '));
    function detalleParada(p) {
      const pu = puntos.get(p.punto_id) || {}, ps = pprods.filter((x) => x.parada_id === p.id);
      return `<section class="dr-m-p abierta den-det" data-p="${p.id}">
        <header class="den-p den-cli">
          <div class="den-quien"><b>${paradas.indexOf(p) + 1}</b><span><strong>${esc(pu.nombre || 'Parada')}</strong><small>${direccion(pu)}</small></span>${marcaParada(p.estado)}</div>
          <div class="den-datos">${p.documento ? `<p><small>Documento</small> <b>${esc(p.documento)}</b></p>` : ''}${recepcion(pu)}${pu.referencia ? `<p class="tk-tenue" title="${esc(pu.referencia)}">${esc(pu.referencia)}</p>` : ''}</div>
          <div class="den-acc">${conGps(pu) ? `<a class="boton secundario-sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${num(pu.latitud)},${num(pu.longitud)}"><i class="ti ti-navigation" aria-hidden="true"></i> Maps</a><a class="boton secundario-sm" target="_blank" rel="noopener" href="https://waze.com/ul?ll=${num(pu.latitud)},${num(pu.longitud)}&navigate=yes"><i class="ti ti-brand-waze" aria-hidden="true"></i> Waze</a>` : '<button type="button" class="boton secundario-sm" data-accion="georef"><i class="ti ti-current-location" aria-hidden="true"></i> Guardar ubicación del cliente</button>'}
            ${pu.telefono ? `<a class="boton secundario-sm" href="tel:${esc(pu.telefono.replace(/[^0-9+]/g, ''))}"><i class="ti ti-phone" aria-hidden="true"></i> Llamar</a>` : ''}
            ${p.estado === 'PENDIENTE' && 'salida_en' in p ? (p.llegada_en ? `<p class="dr-m-lle"><i class="ti ti-map-pin-check" aria-hidden="true"></i> <span>Llegaste a las</span> <b>${horaGt(p.llegada_en).slice(-5)}</b></p>` : '<button type="button" class="boton primario-sm den-llegue" data-accion="llegue"><i class="ti ti-map-pin-check" aria-hidden="true"></i> Llegué</button>') : ''}</div>
        </header>
        <div class="den-p den-prods">${tituloP('ti-package', 'Productos')}
          ${window.LECTOR.barra({ placeholder: 'Escanee lo que entrega' })}
          <div class="den-fila den-cab"><span>Producto</span><span>Pedido</span><span>Entrega</span></div>
          <div class="den-filas">${ps.map((x) => { const n = esc(prod(x.producto_id)?.nombre || ''); return `<div class="den-fila" data-pp="${x.id}"><span title="${n}">${n}</span><span>${cant(x.cantidad)}</span>
            <span class="dr-m-q"><button type="button" data-menos="${x.id}" aria-label="Menos">−</button><input type="number" min="0" step="any" inputmode="decimal" aria-label="Entrega de ${n}" data-entrega="${x.id}" value="${x._tocado || p.estado !== 'PENDIENTE' ? num(x.entregada) : num(x.cantidad)}"><button type="button" data-mas="${x.id}" aria-label="Más">+</button></span></div>`; }).join('') || '<p class="tk-tenue">Sin productos (escanee si entrega algo).</p>'}</div>
          <div class="den-pie"><div class="af3-pg" data-pie="P" hidden></div>
          <div class="den-fila den-tot"><span>Total</span><span data-tp></span><span data-te></span></div></div></div>
        <div class="den-p den-cobro">${tituloP('ti-signature', 'Resultado y cobro')}
          <select name="estado" hidden>${['ENTREGADA', 'PARCIAL', 'RECHAZADA'].map((k) => `<option ${p.estado === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
          <div class="den-res" role="group" aria-label="Resultado">${[['ENTREGADA', 'Completa', 'ti-circle-check'], ['PARCIAL', 'Parcial', 'ti-circle-half-2'], ['RECHAZADA', 'Rechazada', 'ti-circle-x']].map(([k, tx, ic]) => `<button type="button" data-res="${k}"><i class="ti ${ic}" aria-hidden="true"></i> ${tx}</button>`).join('')}</div>
          <div class="den-2">
            <label class="campo"><span>Motivo (no completa)</span><select name="motivo" title="Motivo de la entrega parcial o del rechazo"><option value=""></option>${opMotivos(p.motivo)}</select></label>
            <label class="campo"><span>Recibió (nombre)</span><input name="recibio_nombre" value="${esc(p.recibio_nombre || '')}" maxlength="80"></label>
            <label class="campo"><span>Forma de pago</span><select name="forma_pago">${['EFECTIVO', 'CRÉDITO', 'CHEQUE', 'TRANSFERENCIA', 'TARJETA'].map((x) => `<option ${p.forma_pago === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
            <label class="campo"><span>Cobrado Q</span><input type="number" name="cobro_valor" step="0.01" min="0" value="${num(p.cobro_valor) || ''}" inputmode="decimal"></label>
            <label class="campo"><span>Observaciones</span><input name="observaciones" value="${esc(p.observaciones || '')}" maxlength="200"></label>
            <div class="campo den-foto"><span data-foto-info>${p.foto_ruta ? 'Foto guardada' : 'Foto de la entrega'}</span><label class="boton secundario-sm dr-foto"><i class="ti ti-camera" aria-hidden="true"></i> Foto<input type="file" accept="image/*" capture="environment" data-foto hidden></label></div>
          </div>
          <div class="dr-firma den-firma"><canvas width="600" height="200" data-firma aria-label="Firma del cliente"></canvas><button type="button" class="icono-boton" data-accion="borrar-firma" aria-label="Borrar firma"><i class="ti ti-eraser" aria-hidden="true"></i></button><small class="tk-tenue">${p.firma_ruta ? 'Firma guardada · firme de nuevo para cambiarla' : 'Firma del cliente'}</small></div>
          <p class="modal-error tk-error" role="alert"></p>
          <button type="button" class="boton primario-sm dr-m-ok" data-accion="confirmar"><i class="ti ti-check" aria-hidden="true"></i> Confirmar entrega</button></div>
        <button type="button" class="boton primario-sm dr-m-ok den-sig" data-accion="seguir">Siguiente <i class="ti ti-arrow-right" aria-hidden="true"></i></button>
      </section>`;
    }
    // Resultado elegido y total entregado, al día con lo que se va llenando.
    function marcar() {
      const li = ctx.pDet.querySelector('.den-det'); if (!li) return;
      const est = li.querySelector('[name=estado]').value; li.querySelectorAll('[data-res]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.res === est));
      const ped = pprods.filter((x) => x.parada_id === abierta).reduce((s, x) => s + num(x.cantidad), 0), ent = [...li.querySelectorAll('[data-entrega]')].reduce((s, i) => s + num(i.value), 0);
      li.querySelector('[data-tp]').textContent = cant(ped); const te = li.querySelector('[data-te]'); te.textContent = cant(ent); te.classList.toggle('pc-rojo', ent < ped);
    }
    function acomodar() {
      const el = ctx.pDet.querySelector('.den'); if (!el) return;
      altoFijo(el);
      const l = el.querySelector('.den-lista'), f = el.querySelector('.den-filas');
      if (l.clientHeight) pagL = paginarFilas(l, el.querySelector('[data-pie=L]'), 'L', pagL, paradas.findIndex((x) => x.id === abierta));
      if (f?.clientHeight) { const u = f.querySelector('.lb-ultima'); pagP = paginarFilas(f, el.querySelector('[data-pie=P]'), 'P', u ? null : pagP, u ? [...f.children].indexOf(u) : 0) ?? 0; }
      marcar(); ajustarFirma();
    }
    function irPaso(k) {
      paso = k; const el = ctx.pDet.querySelector('.den'); el.dataset.ver = k;
      el.querySelectorAll('[data-paso]').forEach((b) => b.setAttribute('aria-current', b.dataset.paso === k ? 'step' : 'false')); acomodar();
    }
    const alCambiar = () => { if (!cont.isConnected) return removeEventListener('resize', alCambiar); setTimeout(acomodar); };
    addEventListener('resize', alCambiar);
    function pintar() {
      const v = actual;
      if (!v) { ctx.pDet.innerHTML = `<div class="dr-m"><p class="ck-elige"><i class="ti ti-truck-off" aria-hidden="true"></i> ${misRuteros.length || ctx.admin ? 'No tienes viajes en ruta. El viaje aparece aquí cuando bodega lo despacha.' : 'Tu usuario no está ligado a un rutero: pídelo en «Ruteros y pilotos».'}</p></div>`; return; }
      const hechas = paradas.filter((p) => p.estado !== 'PENDIENTE').length, cobrado = paradas.filter((p) => p.estado !== 'PENDIENTE' && p.forma_pago === 'EFECTIVO').reduce((t, p) => t + num(p.cobro_valor), 0);
      const gps = ctx.pDet.querySelector('[data-gps]')?.innerHTML || '<i class="ti ti-map-pin" aria-hidden="true"></i> GPS…', p = paradas.find((x) => x.id === abierta);
      if (!p) paso = 'paradas';
      const pasos = [['paradas', 'Paradas', 'ti-list-numbers'], ['cliente', 'Cliente', 'ti-map-pin'], ['productos', 'Productos', 'ti-package'], ['entrega', 'Entrega', 'ti-signature']];
      ctx.pDet.innerHTML = `<div class="den" data-ver="${paso}">
        <nav class="den-pasos" aria-label="Pasos de la entrega">${pasos.map(([k, tx, ic]) => `<button type="button" data-paso="${k}" aria-current="${k === paso ? 'step' : 'false'}" ${!p && k !== 'paradas' ? 'disabled' : ''}><i class="ti ${ic}" aria-hidden="true"></i><span>${tx}</span></button>`).join('')}</nav>
        <aside class="den-p den-viaje">
          <div class="dr-m-cab"><b>Viaje ${v.numero} · ${esc(placa(B, v.vehiculo_id))}</b><span data-gps class="tk-tenue">${gps}</span></div>
          <div class="dr-m-prog"><div style="width:${paradas.length ? Math.round((hechas / paradas.length) * 100) : 0}%"></div></div>
          <div class="dr-m-res"><span>${hechas} de ${paradas.length} paradas</span><span>Efectivo Q ${fmt.monto(cobrado)}</span></div>
          ${bitacora ? `<div class="dr-m-inc den-inc" ${inc ? '' : 'hidden'}>${tituloP('ti-alert-triangle', 'Reportar incidencia')}<label class="campo"><span>Qué pasó</span><select data-inc="tipo">${D.registros.T_PILOTO.map((x) => `<option>${x}</option>`).join('')}</select></label>
            <label class="campo"><span>Descripción</span><input data-inc="descripcion" maxlength="200"></label><button type="button" class="boton primario-sm" data-accion="incidencia"><i class="ti ti-send" aria-hidden="true"></i> Enviar a la oficina</button><button type="button" class="boton secundario-sm" data-accion="ver-inc">Cancelar</button></div>` : ''}
          <div class="den-lista" ${inc ? 'hidden' : ''}>${paradas.map((x, n) => { const pu = puntos.get(x.punto_id) || {}; return `<button type="button" class="den-par est-${x.estado.replace(' ', '-').toLowerCase()}" data-abrir="${x.id}" ${x.id === abierta ? 'aria-current="true"' : ''}><b>${n + 1}</b><span><span class="den-nom">${esc(pu.nombre || 'Parada')}</span><small>${direccion(pu)}</small></span>${marcaParada(x.estado)}</button>`; }).join('') || '<p class="ck-elige">Este viaje no tiene paradas.</p>'}</div>
          <div class="af3-pg" data-pie="L" hidden></div>
          ${bitacora ? `<button type="button" class="boton secundario-sm den-binc" data-accion="ver-inc" ${inc ? 'hidden' : ''}><i class="ti ti-alert-triangle" aria-hidden="true"></i> Reportar incidencia</button>` : ''}
        </aside>
        ${p ? detalleParada(p) : `<section class="den-p den-nada"><p class="ck-elige"><i class="ti ti-circle-check" aria-hidden="true"></i> ${paradas.length ? 'Todas las paradas están registradas. Elige una para revisarla.' : 'Este viaje no tiene paradas.'}</p></section>`}
      </div>`;
      acomodar();
      prepararFirma();
      if (foto) { const fi = ctx.pDet.querySelector('[data-foto-info]'); if (fi) fi.textContent = `Foto lista (${Math.round(foto.size / 1024)} KB)`; }
    }
    function trazo(c) {
      const g = c.getContext('2d'); g.lineWidth = 2.5; g.lineCap = 'round'; g.strokeStyle = '#111827';
      if (firma) { const im = new Image(); im.onload = () => { const k = Math.min(1, c.width / im.width, c.height / im.height); g.clearRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, im.width * k, im.height * k); }; im.src = firma; }
    }
    // El lienzo toma la proporción de su recuadro, para que la firma no se guarde estirada.
    function ajustarFirma() {
      const c = ctx.pDet.querySelector('[data-firma]'); if (!c?.clientHeight) return;
      const h = Math.round((600 * c.clientHeight) / c.clientWidth); if (Math.abs(h - c.height) > 3) { c.height = h; trazo(c); }
    }
    function prepararFirma() {
      const c = ctx.pDet.querySelector('[data-firma]'); if (!c) return;
      const g = c.getContext('2d'); let dibujando = false; trazo(c);
      const xy = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]; };
      c.addEventListener('pointerdown', (e) => { dibujando = true; c.setPointerCapture(e.pointerId); const [x, y] = xy(e); g.beginPath(); g.moveTo(x, y); e.preventDefault(); });
      c.addEventListener('pointermove', (e) => { if (!dibujando) return; const [x, y] = xy(e); g.lineTo(x, y); g.stroke(); e.preventDefault(); });
      c.addEventListener('pointerup', () => { if (dibujando) { firma = c.toDataURL('image/png'); cambios = true; } dibujando = false; });
    }
    // Foto reducida a 1280 px en JPEG para no gastar datos.
    function reducir(archivo) {
      return new Promise((ok, mal) => {
        const img = new Image(); img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.72); URL.revokeObjectURL(img.src); };
        img.onerror = () => mal(new Error('No se pudo leer la foto')); img.src = URL.createObjectURL(archivo);
      });
    }
    async function subir(blob, nombre, tipo) {
      const ruta = `${ctx.sel.loc}/${actual.id}/${nombre}`;
      const { error } = await sb.storage.from('distribucion').upload(ruta, blob, { upsert: true, contentType: tipo });
      if (error) throw new Error(/bucket/i.test(error.message) ? 'Falta instalar el script 454 (bucket de fotos) en Supabase.' : error.message);
      return ruta;
    }
    function leerCantidades(li) { li.querySelectorAll('[data-entrega]').forEach((i) => { const x = pprods.find((y) => String(y.id) === i.dataset.entrega); if (x) { x.entregada = Math.max(0, num(i.value)); x._tocado = true; } }); }
    async function escanear(codigo) {
      const L = window.LECTOR, li = ctx.pDet.querySelector('.dr-m-p.abierta'); if (!li) return;
      const p = L.buscar(prods, codigo);
      if (!p) { L.pitar(false); L.mensaje(li, `El código ${L.limpio(codigo)} no existe`, 'error'); return acomodar(); }
      leerCantidades(li);
      const pid = abierta; if (!lecturas.has(pid)) lecturas.set(pid, []);
      lecturas.get(pid).push({ c: L.limpio(codigo).slice(0, 80), t: new Date().toISOString() });
      let x = pprods.find((y) => y.parada_id === pid && y.producto_id === p.id);
      if (!x) {
        const { data, error } = await sb.from('dr_parada_productos').insert({ parada_id: pid, producto_id: p.id, cantidad: 0, entregada: 0 }).select('*').single();
        if (error) { L.pitar(false); L.mensaje(li, err(error), 'error'); return acomodar(); }
        pprods.push(data); x = data; x.entregada = 0;
      }
      // La primera lectura de un producto empieza desde 0 (la cantidad pedida es solo la sugerencia).
      x.entregada = (x._escaneado ? num(x.entregada) : 0) + 1; x._escaneado = true; x._tocado = true;
      const datos = guardarForm(li); pintar(); restaurarForm(datos);
      const li2 = ctx.pDet.querySelector('.dr-m-p.abierta');
      const extra = num(x.entregada) > num(x.cantidad);
      L.pitar(!extra); L.mensaje(li2, `${p.nombre} · entrega ${cant(x.entregada)} de ${cant(x.cantidad)}${num(x.cantidad) === 0 ? ' · no estaba en el pedido' : extra ? ' · más de lo pedido' : ''}`, extra ? 'aviso' : 'ok');
      li2.querySelector(`[data-pp="${x.id}"]`)?.classList.add('lb-ultima'); cambios = true; acomodar();
      L.enfocar(li2);
    }
    const CAMPOS = ['estado', 'motivo', 'forma_pago', 'cobro_valor', 'recibio_nombre', 'observaciones'];
    const guardarForm = (li) => Object.fromEntries(CAMPOS.map((k) => [k, li.querySelector(`[name=${k}]`)?.value]));
    const restaurarForm = (d) => { const li = ctx.pDet.querySelector('.dr-m-p.abierta'); if (li) CAMPOS.forEach((k) => { const i = li.querySelector(`[name=${k}]`); if (i && d[k] != null) i.value = d[k]; }); marcar(); };
    async function confirmar() {
      const li = ctx.pDet.querySelector('.dr-m-p.abierta'), error = li.querySelector('.modal-error'); error.textContent = '';
      const p = paradas.find((x) => x.id === abierta), pu = puntos.get(p.punto_id) || {};
      leerCantidades(li);
      const d = guardarForm(li), ps = pprods.filter((x) => x.parada_id === p.id);
      const ent = ps.reduce((t, x) => t + num(x.entregada), 0), ped = ps.reduce((t, x) => t + num(x.cantidad), 0);
      if (d.estado === 'RECHAZADA' && ent > 0) { error.textContent = 'Una entrega rechazada no lleva productos entregados (ponlos en 0).'; return; }
      if (d.estado !== 'ENTREGADA' && !d.motivo) { error.textContent = 'Elige el motivo de la entrega parcial o del rechazo.'; return; }
      if (d.estado === 'ENTREGADA' && ped > 0 && ent < ped - 0.00005) d.estado = 'PARCIAL';
      if (d.estado === 'PARCIAL' && !d.motivo) { error.textContent = 'Entregas menos de lo pedido: elige el motivo.'; return; }
      const boton = li.querySelector('[data-accion=confirmar]'); boton.disabled = true; boton.innerHTML = '<i class="ti ti-loader-2" aria-hidden="true"></i> Guardando…';
      try {
        let u = null; try { u = await D.ubicacion({ espera: 12000 }); } catch { /* sin GPS: se guarda sin posición */ }
        const datos = { estado: d.estado, motivo: d.estado === 'ENTREGADA' ? null : d.motivo, forma_pago: d.forma_pago, cobro_valor: d.estado === 'RECHAZADA' ? 0 : r2(d.cobro_valor), recibio_nombre: (d.recibio_nombre || '').trim().toUpperCase() || null,
          observaciones: (d.observaciones || '').trim().toUpperCase() || null, llegada_en: p.llegada_en || new Date().toISOString() };
        if ('codigos_escaneados' in p && lecturas.get(p.id)?.length) datos.codigos_escaneados = [...(p.codigos_escaneados || []), ...lecturas.get(p.id)].slice(-500);
        if (u) { datos.latitud = Number(u.lat.toFixed(7)); datos.longitud = Number(u.lng.toFixed(7)); datos.precision_m = r2(u.precision); if (conGps(pu)) datos.distancia_m = r2(km(pt(pu), u) * 1000); }
        if (foto) datos.foto_ruta = await subir(foto, `${p.id}_foto.jpg`, 'image/jpeg');
        if (firma) datos.firma_ruta = await subir(await (await fetch(firma)).blob(), `${p.id}_firma.png`, 'image/png');
        for (const x of ps) { const r = await sb.from('dr_parada_productos').update({ entregada: d.estado === 'RECHAZADA' ? 0 : num(x.entregada) }).eq('id', x.id); if (r.error) throw r.error; }
        const r = await sb.from('dr_viaje_paradas').update(datos).eq('id', p.id); if (r.error) throw r.error; lecturas.delete(p.id);
        // Primera visita a un cliente sin ubicación: queda georreferenciado con la posición de la entrega.
        if (u && !conGps(pu) && pu.id && u.precision <= 60) await sb.from('dr_puntos').update({ latitud: datos.latitud, longitud: datos.longitud, precision_m: datos.precision_m, georef_en: new Date().toISOString(), georef_por: (yo()?.usuario || '').toUpperCase() }).eq('id', pu.id);
        window.LECTOR.pitar(true);
        aviso(`${pu.nombre || 'Parada'}: ${ESTADO_PARADA[d.estado][0].toLowerCase()}${u ? '' : ' (sin ubicación GPS)'}${datos.distancia_m > 300 ? ` · a ${Math.round(datos.distancia_m)} m del punto registrado` : ''}`);
        await abrir(actual);
      } catch (x) { error.textContent = err(x); boton.disabled = false; boton.innerHTML = '<i class="ti ti-check" aria-hidden="true"></i> Confirmar entrega'; }
    }
    // Hora de llegada: la pone el servidor. La salida se guarda sola al confirmar.
    async function llegue(b) {
      const p = paradas.find((x) => x.id === abierta), li = ctx.pDet.querySelector('.dr-m-p.abierta'); b.disabled = true; leerCantidades(li);
      const { data, error } = await sb.from('dr_viaje_paradas').update({ llegada_en: new Date().toISOString() }).eq('id', p.id).select('llegada_en').single();
      if (error) { b.disabled = false; return aviso(err(error)); }
      p.llegada_en = data.llegada_en; const li2 = ctx.pDet.querySelector('.dr-m-p.abierta'); if (abierta !== p.id || !li2) return;
      leerCantidades(li2); const d = guardarForm(li2); pintar(); restaurarForm(d); aviso('Llegada registrada');
    }
    function verInc(si) {
      const q = (s) => ctx.pDet.querySelector(s); inc = si; q('.den-inc').hidden = !si; q('.den-lista').hidden = q('.den-binc').hidden = si;
      if (si) q('[data-pie=L]').hidden = true; acomodar(); q(si ? '[data-inc=tipo]' : '.den-binc').focus();
    }
    async function incidencia(b) {
      const c = b.closest('.dr-m-inc'), tipo = c.querySelector('[data-inc=tipo]').value, descripcion = c.querySelector('[data-inc=descripcion]').value.trim().toUpperCase();
      if (!descripcion) { aviso('Describe qué pasó'); return c.querySelector('[data-inc=descripcion]').focus(); }
      b.disabled = true; let u = null; try { u = await D.ubicacion({ espera: 8000 }); } catch { /* sin GPS: se envía sin posición */ }
      const { error } = await sb.from('dr_bitacora').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, viaje_id: actual.id, vehiculo_id: actual.vehiculo_id, rutero_id: misRuteros.find((x) => x === actual.piloto_id || x === actual.ayudante_id) || actual.piloto_id, origen: 'PILOTO', tipo, gravedad: ['FALLA MECÁNICA', 'ACCIDENTE', 'ROBO O ASALTO'].includes(tipo) ? 'ALTA' : 'MEDIA', descripcion, latitud: u ? Number(u.lat.toFixed(7)) : null, longitud: u ? Number(u.lng.toFixed(7)) : null });
      b.disabled = false; if (error) return aviso(err(error)); c.querySelector('[data-inc=descripcion]').value = ''; verInc(false); aviso('Incidencia enviada a la oficina');
    }
    cont.addEventListener('change', async (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargar(null);
      if (e.target.name === 'viaje') return abrir(viajes.find((v) => String(v.id) === e.target.value));
      if (e.target.matches('[data-foto]') && e.target.files[0]) { try { foto = await reducir(e.target.files[0]); ctx.pDet.querySelector('[data-foto-info]').textContent = `Foto lista (${Math.round(foto.size / 1024)} KB)`; cambios = true; } catch (x) { aviso(x.message); } }
    });
    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-escanear]')) { e.preventDefault(); const c = e.target.value; e.target.value = ''; if (c.trim()) enCola(() => escanear(c)); } });
    cont.addEventListener('click', async (e) => {
      const ab = e.target.closest('[data-abrir]'); if (ab) {
        const id = Number(ab.dataset.abrir); if (id === abierta) return irPaso('cliente');
        if (cambios) {
          if (!confirm('Hay datos de esta entrega sin confirmar. ¿Cambiar de parada y descartarlos?')) return;
          pprods.filter((x) => x.parada_id === abierta).forEach((x) => { x._tocado = x._escaneado = false; }); lecturas.delete(abierta);
        }
        abierta = id; cambios = tocado = false; pagP = 0; paso = 'cliente'; limpiarEvidencia(); pintar(); return ctx.pDet.querySelector(`[data-abrir="${id}"]`)?.focus({ preventScroll: true });
      }
      const pz = e.target.closest('[data-paso]'); if (pz) return irPaso(pz.dataset.paso);
      const pg = e.target.closest('[data-pag]'); if (pg) { const [c, d] = pg.dataset.pag.split(':'); if (c === 'L') pagL += Number(d); else { pagP += Number(d); ctx.pDet.querySelector('.den-filas .lb-ultima')?.classList.remove('lb-ultima'); } return acomodar(); }
      const rs = e.target.closest('[data-res]'); if (rs) { ctx.pDet.querySelector('.den-det [name=estado]').value = rs.dataset.res; cambios = tocado = true; return marcar(); }
      const mas = e.target.closest('[data-mas]'), menos = e.target.closest('[data-menos]');
      if (mas || menos) { const i = ctx.pDet.querySelector(`[data-entrega="${(mas || menos).dataset[mas ? 'mas' : 'menos']}"]`); i.value = Math.max(0, num(i.value) + (mas ? 1 : -1)); cambios = tocado = true; return marcar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'confirmar') return confirmar();
      if (a === 'ver-inc') return verInc(!inc);
      if (a === 'seguir') return irPaso(paso === 'cliente' ? 'productos' : 'entrega');
      if (a === 'llegue') return llegue(e.target.closest('button'));
      if (a === 'incidencia') return incidencia(e.target.closest('button'));
      if (a === 'borrar-firma') { const c = ctx.pDet.querySelector('[data-firma]'); c.getContext('2d').clearRect(0, 0, c.width, c.height); firma = null; return; }
      if (a === 'georef') {
        const p = paradas.find((x) => x.id === abierta), pu = puntos.get(p?.punto_id); if (!pu) return aviso('La parada no tiene punto de entrega');
        try { const u = await D.ubicacion(); const r = await sb.from('dr_puntos').update({ latitud: Number(u.lat.toFixed(7)), longitud: Number(u.lng.toFixed(7)), precision_m: r2(u.precision), georef_en: new Date().toISOString(), georef_por: (yo()?.usuario || '').toUpperCase() }).eq('id', pu.id);
          if (r.error) return aviso(err(r.error)); Object.assign(pu, { latitud: u.lat, longitud: u.lng }); aviso(`Ubicación del cliente guardada (±${Math.round(u.precision)} m)`); const d = guardarForm(ctx.pDet.querySelector('.dr-m-p.abierta')); pintar(); restaurarForm(d);
        } catch (x) { aviso(x.message); }
      }
    });
    iniciar();
  };

  // ===================== Cierre diario =====================
  window.PANTALLAS['dr-cierre'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Cierre diario de rutas', icono: 'ti-lock-check', clase: 'bk-movimientos bm-solo cx-rep dr-cierre', grupo: 'Distribución y Rutas · Procesos' });
    const { sb } = ctx;
    const f = { fecha: D.hoy(), formato: 'PDF' };
    let B = null, rutas = [], prods = [], viajes = [], actual = null, paradas = [], pprods = [], carga = [], fisico = new Map();
    const enCola = window.LECTOR.cola();
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-lock-check'); return; }
      try {
        B = await base(ctx); [rutas, prods] = await Promise.all([rutasDe(ctx), productosDe(ctx)]);
        const v = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).in('estado', ['EN RUTA', 'CERRADO']).lte('fecha', f.fecha).gte('fecha', f.fecha).order('numero'); if (v.error) throw v.error;
        const pend = await sb.from('dr_viajes').select('id, numero, fecha').eq('localidad_id', ctx.sel.loc).eq('estado', 'EN RUTA').lt('fecha', f.fecha);
        viajes = (v.data || []); ctx._atrasados = pend.data || [];
      } catch (e) { ctx.filtros(''); return falta(ctx, e); }
      actual = viajes.find((x) => x.id === id) || viajes.find((x) => x.estado === 'EN RUTA') || viajes[0] || null;
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${f.fecha}"></label>`,
        `<span class="iv-imp"><select name="formato" aria-label="Formato"><option ${f.formato === 'PDF' ? 'selected' : ''}>PDF</option><option ${f.formato === 'EXCEL' ? 'selected' : ''}>EXCEL</option></select><button type="button" class="boton secundario-sm" data-accion="acta"><i class="ti ti-printer" aria-hidden="true"></i> Liquidación</button></span><button type="button" class="boton secundario-sm" data-accion="recorrido" title="Muestra en el mapa por dónde fue la persona desde el despacho"><i class="ti ti-map-route" aria-hidden="true"></i> Recorrido GPS</button>`);
      await abrir(actual);
    }
    async function abrir(v) {
      actual = v; paradas = []; pprods = []; carga = []; fisico = new Map();
      if (v) {
        const [p, c] = await Promise.all([sb.from('dr_viaje_paradas').select('*, dr_puntos(nombre)').eq('viaje_id', v.id).order('orden'), sb.from('dr_viaje_productos').select('*').eq('viaje_id', v.id).order('id')]);
        paradas = p.data || []; carga = c.data || [];
        if (paradas.length) pprods = await leerTodo(() => sb.from('dr_parada_productos').select('*').in('parada_id', paradas.map((x) => x.id)));
      }
      pintar();
    }
    const prod = (id) => prods.find((p) => p.id === id);
    // Vista previa del cierre por producto: cargado, entregado y lo que debe regresar.
    function resumen() {
      const ent = new Map(); pprods.forEach((x) => ent.set(x.producto_id, (ent.get(x.producto_id) || 0) + num(x.entregada)));
      const g = new Map(); carga.forEach((x) => { const a = g.get(x.producto_id) || { pid: x.producto_id, cargado: 0, costo: num(x.costo_unitario) }; a.cargado += num(x.cargado); g.set(x.producto_id, a); });
      ent.forEach((q, pid) => { if (!g.has(pid)) g.set(pid, { pid, cargado: 0, costo: num(prod(pid)?.precio_costo) }); });
      return [...g.values()].map((a) => ({ ...a, entregado: ent.get(a.pid) || 0, devuelve: a.cargado - (ent.get(a.pid) || 0) }));
    }
    function totales() {
      const est = (e) => paradas.filter((p) => p.estado === e).length;
      // Solo lo cobrado en paradas entregadas o parciales (igual que dr_cerrar_viaje): las pendientes quedan «no visitada» al cerrar.
      const cobro = (fp) => r2(paradas.filter((p) => p.forma_pago === fp && ['ENTREGADA', 'PARCIAL'].includes(p.estado)).reduce((t, p) => t + num(p.cobro_valor), 0));
      return { ent: est('ENTREGADA'), par: est('PARCIAL'), rec: est('RECHAZADA'), pen: est('PENDIENTE') + est('NO VISITADA'), efectivo: cobro('EFECTIVO'), cheque: cobro('CHEQUE'), transf: cobro('TRANSFERENCIA'), tarjeta: cobro('TARJETA'), credito: cobro('CRÉDITO') };
    }
    function pintar() {
      const v = actual, atr = ctx._atrasados || [];
      if (!v) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">${atr.length ? `<p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Hay ${atr.length} viaje(s) de días anteriores sin cerrar: ${atr.map((x) => `No. ${x.numero} (${esc(fmt.fechaDia(x.fecha))})`).join(', ')}.</p>` : ''}<p class="ck-elige"><i class="ti ti-lock-check" aria-hidden="true"></i> No hay viajes despachados en esta fecha.</p></div>`; return; }
      const t = totales(), rs = resumen(), abierto = v.estado === 'EN RUTA' && ctx.admin, dis = abierto ? '' : 'disabled';
      const dev = rs.reduce((s, x) => s + Math.max(0, x.devuelve), 0), contado = [...fisico.values()].reduce((a, b) => a + b, 0);
      const ve = B.vehiculos.find((x) => x.id === v.vehiculo_id);
      const efe = abierto ? t.efectivo : num(v.efectivo_esperado);
      // Lo que integra cada total: las paradas y, por producto, su carga y lo entregado a cada cliente.
      const A = (det) => window.DETALLE.attr(det), detP = (t2, ok, op) => D.det.paradas(t2, paradas.filter(ok), [v], [['Pago', 'texto', (p) => D.det.legible(p.forma_pago)], ['Cobro Q', 'monto', (p) => num(p.cobro_valor)]], op), es = (...e) => (p) => e.includes(p.estado), detEfe = D.det.efectivo(v, paradas, efe), cobroDe = (t2, ...fp) => detP(t2, (p) => fp.includes(p.forma_pago) && es('ENTREGADA', 'PARCIAL')(p));
      const detPr = (x) => () => { const pa = (y) => paradas.find((p) => p.id === y.parada_id); return { titulo: prod(x.pid)?.nombre || 'Producto', sub: `Viaje No. ${v.numero}`, nota: 'Debe regresar: lo cargado menos lo entregado.', secciones: [
        D.det.ventana('Cargado', [['Lote', 'texto', (y) => y.lote || 'Sin lote'], ['Cargado', 'suma', (y) => num(y.cargado)]], carga.filter((y) => y.producto_id === x.pid), { total: ['Total', r2(x.cargado)] })(),
        D.det.ventana('Entregado por cliente', [['Cliente', 'texto', (y) => pa(y)?.dr_puntos?.nombre || 'Sin punto'], ['Pedido', 'suma', (y) => num(y.cantidad)], ['Entregado', 'suma', (y) => num(y.entregada)]], pprods.filter((y) => y.producto_id === x.pid), { abre: (y) => D.det.parada(y.parada_id) })()] }; };
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">
        ${atr.length ? `<p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Viajes de días anteriores sin cerrar: ${atr.map((x) => `No. ${x.numero} (${esc(fmt.fechaDia(x.fecha))})`).join(', ')}.</p>` : ''}
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th class="num">No.</th><th>Ruta</th><th>Vehículo</th><th>Piloto</th><th>Estado</th><th class="num">Diferencia</th></tr></thead><tbody>
          ${viajes.map((x) => `<tr data-viaje="${x.id}" class="dr-fila${x.id === v.id ? ' actual' : ''}"><td class="num fuerte">${x.numero}</td><td>${esc(rutas.find((r) => r.id === x.ruta_id)?.nombre || 'Sin ruta')}</td><td>${esc(placa(B, x.vehiculo_id))}</td><td>${esc(nomRutero(B, x.piloto_id))}</td><td>${marcaViaje(x.estado)}</td><td class="num ${num(x.diferencia) < 0 ? 'pc-rojo' : ''}">${x.estado === 'CERRADO' ? fmt.monto(x.diferencia) : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="ec-kpis">${kpi('Entregadas', `${t.ent} de ${paradas.length}`, t.ent === paradas.length ? 'ec-fin' : '', detP('Entregadas', es('ENTREGADA')))}${kpi('Parciales', t.par, t.par ? 'ec-alerta' : '', detP('Parciales', es('PARCIAL')))}${kpi('Rechazadas', t.rec, t.rec ? 'ec-alerta' : '', detP('Rechazadas', es('RECHAZADA')))}${kpi(v.estado === 'CERRADO' ? 'No visitadas' : 'Pendientes', t.pen, t.pen ? 'ec-alerta' : '', detP(v.estado === 'CERRADO' ? 'No visitadas' : 'Pendientes', es('PENDIENTE', 'NO VISITADA')))}
          ${kpi('Efectividad', `${paradas.length ? Math.round(((t.ent + t.par) / paradas.length) * 100) : 0} %`, '', detP('Efectividad', () => true, { nota: `Entregadas o parciales: ${t.ent + t.par} de ${paradas.length} visitas.` }))}${kpi('Efectivo a liquidar', `Q ${fmt.monto(efe)}`, '', detEfe)}</div>
        <div class="dr-cierre-g">
          <section><h3 class="dr-h3">Productos</h3>
            ${abierto ? window.LECTOR.barra({ placeholder: 'Escanee lo que regresa del vehículo para verificar la devolución' }) : ''}
            <div class="pc-lineas cx-tabla iv-tabla pr-lineas"><table><thead><tr><th>Producto</th><th class="num">Cargado</th><th class="num">Entregado</th><th class="num">${v.estado === 'CERRADO' ? 'Devuelto' : 'Debe regresar'}</th>${abierto ? '<th class="num">Contado</th>' : ''}</tr></thead>
              <tbody>${rs.map((x) => { const c = fisico.get(x.pid); const mal = c != null && Math.abs(c - x.devuelve) > 0.00005; return `<tr class="${x.devuelve < -0.00005 ? 'dr-mal' : ''}"${A(detPr(x))}><td>${esc(prod(x.pid)?.nombre || '')}</td><td class="num">${cant(x.cargado)}</td><td class="num">${cant(x.entregado)}</td><td class="num ${x.devuelve < 0 ? 'pc-rojo' : ''}">${cant(x.devuelve)}</td>${abierto ? `<td class="num ${mal ? 'pc-rojo' : c != null ? 'dr-ok' : 'tk-tenue'}">${c != null ? cant(c) : '—'}</td>` : ''}</tr>`; }).join('') || '<tr><td colspan="5" class="tk-vacio">Sin carga.</td></tr>'}</tbody>
              <tfoot><tr><td>Total</td><td class="num">${cant(rs.reduce((s, x) => s + x.cargado, 0))}</td><td class="num">${cant(rs.reduce((s, x) => s + x.entregado, 0))}</td><td class="num">${cant(dev)}</td>${abierto ? `<td class="num">${fisico.size ? cant(contado) : ''}</td>` : ''}</tr></tfoot></table></div>
            ${rs.some((x) => x.devuelve < -0.00005) ? '<p class="pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Se registró más entregado que cargado: corrige las entregas antes de cerrar.</p>' : ''}
          </section>
          <form class="dr-liq" novalidate><h3 class="dr-h3">Liquidación del rutero</h3>
            <table class="dr-liq-t"><tbody><tr${A(detEfe)}><td>Efectivo cobrado</td><td class="num">Q ${fmt.monto(efe)}</td></tr><tr${A(cobroDe('Cheques', 'CHEQUE'))}><td>Cheques</td><td class="num">Q ${fmt.monto(t.cheque)}</td></tr><tr${A(cobroDe('Transferencias / tarjeta', 'TRANSFERENCIA', 'TARJETA'))}><td>Transferencias / tarjeta</td><td class="num">Q ${fmt.monto(t.transf + t.tarjeta)}</td></tr><tr${A(cobroDe('Al crédito', 'CRÉDITO'))}><td>Al crédito</td><td class="num">Q ${fmt.monto(t.credito)}</td></tr></tbody></table>
            <div class="dr-campos">
              <label class="campo"><span>Efectivo recibido en caja *</span><input type="number" name="efectivo" step="0.01" min="0" value="${v.estado === 'CERRADO' ? num(v.efectivo_recibido) : ''}" ${dis}></label>
              <label class="campo"><span>Diferencia</span><output name="dif" class="${num(v.diferencia) < 0 ? 'pc-rojo' : ''}">${v.estado === 'CERRADO' ? `Q ${fmt.monto(v.diferencia)}` : '—'}</output></label>
              <label class="campo"><span>Km inicial</span><input type="number" value="${v.km_inicial ?? ''}" disabled></label>
              <label class="campo"><span>Km final</span><input type="number" name="km_final" step="0.1" value="${v.km_final ?? ''}" ${dis}></label>
              <label class="campo"><span>Combustible (galones)</span><input type="number" name="galones" step="0.01" min="0" value="${num(v.combustible_galones) || ''}" ${dis}></label>
              <label class="campo"><span>Combustible (Q)</span><input type="number" name="combustible" step="0.01" min="0" value="${num(v.combustible_valor) || ''}" ${dis}></label>
              <label class="campo"><span>Viáticos (Q)</span><input type="number" name="viaticos" step="0.01" min="0" value="${num(v.viaticos) || ''}" ${dis}></label>
              <label class="campo dr-3"><span>Observaciones</span><input name="observaciones" value="${esc(v.observaciones || '')}" maxlength="200" ${dis}></label>
              ${abierto ? '<label class="pc-check dr-3"><input type="checkbox" name="descargar" checked> Dar salida del vehículo a lo entregado sin factura (lo facturado ya salió del inventario con la factura)</label>' : ''}
            </div>
            <p class="modal-error tk-error" role="alert"></p>
            ${abierto ? '<button type="submit" class="boton primario-sm"><i class="ti ti-lock-check" aria-hidden="true"></i> Cerrar ruta</button>' : v.estado === 'CERRADO' ? `<p class="tk-tenue">Cerró ${esc(`${v.cerrado_por || ''} · ${horaGt(v.cerrado_en)}`)}${ve ? ` · ${esc(ve.placa)} quedó en ${cant(ve.km_actual)} km` : ''}</p>${ctx.admin ? '<button type="button" class="boton secundario-sm" data-accion="reabrir"><i class="ti ti-lock-open" aria-hidden="true"></i> Reabrir</button>' : ''}` : ''}
          </form>
        </div>
        <h3 class="dr-h3">Paradas</h3>
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th class="num">#</th><th>Cliente</th><th>Documento</th><th>Resultado</th><th>Motivo</th><th>Hora</th><th class="num">A (m)</th><th>Pago</th><th class="num">Cobrado</th><th>Evidencia</th></tr></thead>
          <tbody>${paradas.map((p, i) => `<tr${A(D.det.parada(p.id))}><td class="num">${i + 1}</td><td>${esc(p.dr_puntos?.nombre || '')}</td><td>${esc(p.documento || '')}</td><td>${marcaParada(p.estado)}</td><td>${esc(p.motivo || '')}</td><td>${esc(horaGt(p.llegada_en).slice(-5))}</td>
            <td class="num ${num(p.distancia_m) > 300 ? 'dr-ambar' : ''}">${p.distancia_m != null ? Math.round(num(p.distancia_m)) : ''}</td><td>${esc(p.forma_pago)}</td><td class="num">${fmt.monto(p.cobro_valor)}</td>
            <td>${p.foto_ruta ? `<button type="button" class="icono-boton" data-ver="${esc(p.foto_ruta)}" aria-label="Ver foto"><i class="ti ti-photo" aria-hidden="true"></i></button>` : ''}${p.firma_ruta ? `<button type="button" class="icono-boton" data-ver="${esc(p.firma_ruta)}" aria-label="Ver firma"><i class="ti ti-signature" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      </div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    async function cerrar(form) {
      const el = form.elements, error = form.querySelector('.modal-error'); error.textContent = '';
      if (el.efectivo.value === '') { error.textContent = 'Escribe el efectivo recibido en caja (0 si no entregó efectivo).'; el.efectivo.focus(); return; }
      if (resumen().some((x) => x.devuelve < -0.00005)) { error.textContent = 'Hay productos con más entregado que cargado: corrígelos antes de cerrar.'; return; }
      const t = totales(), dif = r2(num(el.efectivo.value) - t.efectivo);
      const pend = paradas.filter((p) => p.estado === 'PENDIENTE').length;
      if (!confirm(`¿Cerrar el viaje ${actual.numero}?\n\n${pend ? `${pend} parada(s) pendientes quedarán como «no visitada».\n` : ''}Efectivo cobrado Q ${fmt.monto(t.efectivo)} · recibido Q ${fmt.monto(el.efectivo.value)} · ${dif < 0 ? 'FALTANTE' : dif > 0 ? 'SOBRANTE' : 'diferencia'} Q ${fmt.monto(Math.abs(dif))}.\nLo no entregado regresa a ${nomBodega(B, actual.bodega_id)} en Inventarios.`)) return;
      const u = await sb.from('dr_viajes').update({ combustible_galones: num(el.galones.value), combustible_valor: num(el.combustible.value), viaticos: num(el.viaticos.value) }).eq('id', actual.id);
      if (u.error) { error.textContent = err(u.error); return; }
      const r = await sb.rpc('dr_cerrar_viaje', { p_viaje: actual.id, p_efectivo_recibido: num(el.efectivo.value), p_km_final: el.km_final.value === '' ? null : num(el.km_final.value), p_descargar: el.descargar?.checked ?? true, p_observaciones: el.observaciones.value || null });
      if (r.error) { error.textContent = err(r.error); return; }
      aviso(`Viaje ${actual.numero} cerrado${r.data.devolucion ? ` · regreso a bodega: traslado ${r.data.devolucion}` : ''}${r.data.salida ? ` · salida por entregas: ajuste ${r.data.salida}` : ''}`);
      await cargar(actual.id);
    }
    function acta() {
      const v = actual; if (!v) return aviso('Elige un viaje');
      const t = totales(), ve = B.vehiculos.find((x) => x.id === v.vehiculo_id), rs = resumen();
      const filas = paradas.map((p, i) => ({ valores: [i + 1, p.dr_puntos?.nombre || '', p.documento || '', ESTADO_PARADA[p.estado][0], p.motivo || '', p.forma_pago, num(p.cobro_valor)] }));
      filas.push({ valores: ['Productos', '', '', '', '', '', ''], tipo: 'grupo', combinar: true });
      rs.forEach((x) => filas.push({ valores: ['', prod(x.pid)?.nombre || '', `Cargado ${cant(x.cargado)}`, `Entregado ${cant(x.entregado)}`, `Regresa ${cant(x.devuelve)}`, '', r2(x.devuelve * x.costo)] }));
      const efe = v.estado === 'CERRADO' ? num(v.efectivo_esperado) : t.efectivo;
      const cfg = { titulo: `Liquidación de ruta · Viaje No. ${v.numero}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Liquidacion', archivo: `liquidacion_viaje_${v.numero}`,
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fmt.fechaDia(v.fecha)}`, `Ruta: ${rutas.find((r) => r.id === v.ruta_id)?.nombre || 'sin ruta'}`, `Vehículo: ${ve ? `${ve.codigo} · ${ve.placa}` : ''}`, `Piloto: ${nomRutero(B, v.piloto_id) || '—'} · Ayudante: ${nomRutero(B, v.ayudante_id) || '—'}`,
          `Entregadas ${t.ent} · parciales ${t.par} · rechazadas ${t.rec} · no visitadas ${t.pen}`, `Efectivo cobrado Q ${fmt.monto(efe)} · recibido Q ${fmt.monto(v.efectivo_recibido)} · diferencia Q ${fmt.monto(v.diferencia)}`,
          `Km ${cant(v.km_inicial)} → ${cant(v.km_final)} · combustible ${cant(v.combustible_galones)} gal Q ${fmt.monto(v.combustible_valor)} · viáticos Q ${fmt.monto(v.viaticos)}`, `Estado: ${D.ESTADO_VIAJE[v.estado][0]}`],
        columnas: [col('#', 'texto', 5), col('Cliente / producto', 'texto', 36), col('Documento', 'texto', 18), col('Resultado', 'texto', 14), col('Motivo', 'texto', 20), col('Pago', 'texto', 12), col('Valor Q', 'monto', 12)], filas };
      if (f.formato === 'PDF') cfg.firmas = [`Piloto${nomRutero(B, v.piloto_id) ? `: ${nomRutero(B, v.piloto_id)}` : ''}`, 'Recibió caja', 'Recibió bodega (devolución)'];
      salida(f.formato, cfg);
    }
    async function escanear(codigo) {
      const L = window.LECTOR, p = L.buscar(prods, codigo);
      if (!p) { L.pitar(false); return L.mensaje(ctx.pDet, `El código ${L.limpio(codigo)} no existe`, 'error'); }
      const x = resumen().find((y) => y.pid === p.id);
      fisico.set(p.id, (fisico.get(p.id) || 0) + 1);
      const c = fisico.get(p.id), ok = x && c <= x.devuelve + 0.00005;
      pintar(); L.pitar(ok);
      L.mensaje(ctx.pDet, `${p.nombre} · contado ${cant(c)} de ${cant(x?.devuelve || 0)} que debe regresar${x ? '' : ' · no iba en el vehículo'}`, ok ? 'ok' : 'aviso');
      L.enfocar(ctx.pDet);
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargar(null);
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); return cargar(null); }
      if (e.target.name === 'formato') { f.formato = e.target.value; return; }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'efectivo') { const o = ctx.pDet.querySelector('[name=dif]'); const d = r2(num(e.target.value) - totales().efectivo); o.textContent = `Q ${fmt.monto(d)}${d < 0 ? ' faltante' : d > 0 ? ' sobrante' : ''}`; o.className = d < 0 ? 'pc-rojo' : d > 0 ? 'dr-ambar' : 'dr-ok'; } });
    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-escanear]')) { e.preventDefault(); const c = e.target.value; e.target.value = ''; if (c.trim()) enCola(() => escanear(c)); } });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.dr-liq')) { e.preventDefault(); cerrar(e.target); } });
    cont.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr[data-viaje]'); if (tr) return abrir(viajes.find((v) => String(v.id) === tr.dataset.viaje));
      const ver = e.target.closest('[data-ver]');
      if (ver) { const { data, error } = await sb.storage.from('distribucion').createSignedUrl(ver.dataset.ver, 300); if (error) return aviso(err(error)); return window.open(data.signedUrl, '_blank', 'noopener'); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'acta') return acta();
      if (a === 'recorrido') { if (!actual) return aviso('Elige un viaje'); sessionStorage.setItem('dr-mapa', JSON.stringify({ org: ctx.sel.org, loc: ctx.sel.loc, fecha: actual.fecha, viaje: actual.id })); location.hash = '#/distribucion/dr-mapa'; return; }
      if (a === 'reabrir') {
        const m = prompt(`Motivo para reabrir el viaje ${actual.numero} (se revierten la devolución y la salida en Inventarios):`); if (!m) return;
        const r = await sb.rpc('dr_reabrir_viaje', { p_viaje: actual.id, p_motivo: m }); if (r.error) return aviso(err(r.error));
        aviso('Viaje reabierto'); return cargar(actual.id);
      }
    });
    iniciar();
  };
})();
