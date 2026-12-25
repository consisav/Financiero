// Distribución y Rutas (script 625) · Registros › Tiempos de recorrido.
//   Hora y minutos de cada tramo del viaje: el plan original, el último recálculo y lo real según las Entradas y Salidas marcadas.
//   El tráfico en vivo de Google solo se muestra: sus condiciones no permiten guardarlo ni ponerlo junto a otro mapa (por eso aquí no hay mapa).
(function () {
  const { esc } = window.UI;
  const D = window.DR;
  const { fmt } = window.BANCOS, { montar, num, kpi, horaGt, err, aviso, empresaDe, leerTodo, falta, col, salida, base } = D;
  const TIPOS = [['TRÁFICO', 'Tráfico'], ['ACCIDENTE', 'Accidente'], ['BLOQUEO', 'Bloqueo'], ['MANTENIMIENTO', 'Mantenimiento'], ['CLIMA', 'Clima'], ['OTRO', 'Otro']];
  const TIPO = Object.fromEntries(TIPOS), ORIGEN = { OFICINA: 'Oficina', PILOTO: 'Piloto', IA: 'IA' };
  const EST = { IA: 'IA', HISTORIAL: 'Historial', DISTANCIA: 'Distancia', 'SIN UBICACIÓN': 'Sin ubicación' };
  const INC = { PROPUESTO: ['Por confirmar', 'pendiente'], CONFIRMADO: ['Confirmado', 'aprobada'], DESCARTADO: ['Descartado', 'anulada'], TERMINADO: ['Terminado', ''] };
  const hora = (v) => (v ? horaGt(v).slice(-5) : '—');
  const min = (n) => (n == null ? '—' : String(n));
  const difMin = (a, b) => (a && b ? Math.round((new Date(a) - new Date(b)) / 60000) : null);
  const dif = (n) => (n == null ? '—' : n > 0 ? `<span class="pc-rojo">+${n} min</span>` : n < 0 ? `<span class="dr-tr-ok">${n} min</span>` : 'A tiempo');

  // Llama a la Edge Function «tiempos-ruta» y devuelve su error en palabras claras.
  D.tiemposRuta = async function (sb, body) {
    const { data, error } = await sb.functions.invoke('tiempos-ruta', { body });
    if (!error) return data;
    let detalle = ''; try { detalle = (await error.context?.json())?.error || ''; } catch (_) { /* sin cuerpo */ }
    throw new Error(detalle || 'La función «tiempos-ruta» no está instalada en Supabase (Edge Functions).');
  };

  window.PANTALLAS['dr-tiempos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Tiempos de recorrido', icono: 'ti-clock-pin', clase: 'bk-movimientos bm-solo cx-rep dr-gl dr-tr', grupo: 'Distribución y Rutas · Registros' });
    const { sb } = ctx;
    const f = { fecha: '' };
    let B = null, mots = [], rutas = [], puntos = new Map(), viajes = [], tramos = [], incs = [], actual = null, vivo = null, ocupado = '', turno = 0, reloj = null;
    const ed = () => ctx.admin;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-clock-pin'); return; }
      const mio = ++turno;
      try {
        const [b, r, p] = await Promise.all([base(ctx), sb.from('dr_rutas').select('id, codigo, nombre, color').eq('localidad_id', ctx.sel.loc), leerTodo(() => sb.from('dr_puntos').select('id, nombre').eq('localidad_id', ctx.sel.loc).order('id'))]);
        if (mio !== turno) return;
        mots = await D.motivos(ctx, ['RETRASO', 'DESVÍO']); if (mio !== turno) return;
        B = b; rutas = r.data || []; puntos = new Map(p.map((x) => [x.id, x]));
        if (!f.fecha) {
          const { data } = await sb.from('dr_viajes').select('fecha').eq('localidad_id', ctx.sel.loc).in('estado', ['EN RUTA', 'CERRADO']).order('fecha', { ascending: false }).limit(1);
          f.fecha = data?.[0]?.fecha || D.hoy();
        }
        await leer();
      } catch (e) { ctx.filtros(''); return error(e); }
      if (mio === turno) { pintar(); vigilar(); }
    }
    const error = (e) => (/dr_tramos|dr_incidentes/.test(e?.message || '') ? (ctx.pDet.innerHTML = '<section class="panel"><p class="vacio">Falta instalar el script 625 (Tiempos de recorrido) en Supabase.</p></section>') : falta(ctx, e));
    async function leer() {
      const r = await sb.from('dr_viajes').select('*').eq('localidad_id', ctx.sel.loc).eq('fecha', f.fecha).in('estado', ['EN RUTA', 'CERRADO']).order('numero');
      if (r.error) throw r.error;
      const ids = (r.data || []).map((v) => v.id), [t, i] = await Promise.all([
        leerTodo(() => sb.from('dr_tramos').select('*').in('viaje_id', ids.length ? ids : [0]).order('id')), leerTodo(() => sb.from('dr_incidentes').select('*').in('viaje_id', ids.length ? ids : [0]).order('id'))]);
      viajes = r.data || []; tramos = t.sort((a, b) => a.orden - b.orden); incs = i;
      actual = viajes.find((v) => v.id === actual?.id) || viajes.find((v) => v.estado === 'EN RUTA') || viajes[0] || null;
    }
    async function refrescar() { const mio = ++turno; try { await leer(); } catch (e) { return error(e); } if (mio === turno) pintar(); }
    // Mientras haya viajes en ruta se vuelve a leer cada minuto, sin interrumpir lo que se escribe.
    function vigilar() {
      clearInterval(reloj);
      reloj = setInterval(() => {
        if (!cont.isConnected) return clearInterval(reloj);
        const e = cont.querySelector('.dr-tr-inc'), a = document.activeElement;
        if (document.hidden || ocupado || !viajes.some((v) => v.estado === 'EN RUTA') || cont.contains(a) && /INPUT|SELECT/.test(a.tagName) || e?.elements.minutos.value) return;
        refrescar();
      }, 60000);
    }
    const ruta = (v) => rutas.find((r) => r.id === v?.ruta_id);
    const persona = (v) => B.ruteros.find((r) => r.id === v.piloto_id)?.nombre || 'Sin piloto';
    const deViaje = (v) => tramos.filter((t) => t.viaje_id === v?.id);
    const hecho = (t) => !!(t.real_llegada_en || t.salio_en);
    const lugar = (t, id, esBodega) => (esBodega ? B.bodegas.find((b) => b.id === t.bodega_id)?.nombre || 'Bodega' : puntos.get(id)?.nombre || 'Punto eliminado');
    const nombre = (t) => `${lugar(t, t.desde_punto_id, t.orden === 1)} → ${lugar(t, t.hasta_punto_id, t.regreso)}`;
    // Atraso: lo último que se sabe del viaje contra su horario original.
    function resumen(v) {
      const ts = deViaje(v), u = ts.filter((t) => t.real_llegada_en).at(-1), fin = ts.at(-1), cerrado = !!(fin?.regreso && fin.real_llegada_en), sig = cerrado || v?.estado !== 'EN RUTA' ? null : ts.find((t) => !hecho(t));
      const suma = (k) => ts.reduce((s, t) => s + num(t[k]), 0);
      return { ts, sig, fin, hechos: ts.filter(hecho).length, atraso: sig ? difMin(sig.est_llegada_en, sig.plan_llegada_en) : u ? difMin(u.real_llegada_en, u.plan_llegada_en) : null, plan: suma('plan_min'), real: suma('real_min'), medidos: ts.filter((t) => t.real_min != null).length };
    }
    function pintar() {
      ctx.filtros(`<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${esc(f.fecha)}"></label>`,
        `<button type="button" class="boton secundario-sm" data-accion="actualizar"><i class="ti ti-refresh" aria-hidden="true"></i> Actualizar</button>
         <button type="button" class="boton secundario-sm" data-accion="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-accion="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
      const previo = cont.querySelector('.dr-tr-inc'), escrito = previo && Number(previo.dataset.viaje) === actual?.id ? Object.fromEntries(new FormData(previo)) : null;
      const r = resumen(actual), enRuta = actual?.estado === 'EN RUTA', V = vivo && vivo.viaje === actual?.id ? new Map(vivo.tramos.map((x) => [x.n, x])) : null, is = incs.filter((i) => i.viaje_id === actual?.id);
      const b = (a, ic, t, clase, tit) => `<button type="button" class="boton ${clase}" data-accion="${a}" title="${tit}" ${ocupado ? 'disabled' : ''}><i class="ti ${ocupado === a ? 'ti-loader-2 mm-gira' : ic}" aria-hidden="true"></i> ${ocupado === a ? (a === 'ia' ? 'Calculando… (1 a 2 min)' : 'Consultando…') : t}</button>`;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico dr-gl-p">
        <div class="ec-kpis">${kpi('Salida original', hora(r.ts[0]?.plan_salida_en))}${kpi('Salida real', hora(r.ts[0]?.real_salida_en))}${kpi('Puntos recorridos', r.ts.length ? `${r.hechos} de ${r.ts.length}` : '—')}
          ${kpi('Próxima llegada', r.sig ? hora(r.sig.est_llegada_en) : '—')}${kpi(r.sig ? 'Fin del recorrido (estimado)' : 'Fin del recorrido', hora(r.sig ? r.fin.est_llegada_en : r.fin?.real_llegada_en))}
          ${kpi('Atraso contra el plan', r.atraso == null ? '—' : r.atraso > 0 ? `${r.atraso} min` : r.atraso < 0 ? `${-r.atraso} min antes` : 'A tiempo', r.atraso > 10 ? 'ec-alerta' : '')}</div>
        <div class="dr-gl-g">
          <div class="dr-vivo-l">${viajes.map((v) => { const x = resumen(v), on = v === actual; return `<div class="dr-vivo-v${on ? ' elegido' : ''}" role="button" tabindex="0" aria-pressed="${on}" data-viaje="${v.id}"><b><span class="dr-color" style="--c:${esc(ruta(v)?.color || '#2f6fd6')}"></span>${esc(persona(v))}</b>
            <small>Viaje No. ${v.numero} · ${esc(ruta(v)?.nombre || 'Sin ruta')}</small><span class="dr-gl-m">${D.marcaViaje(v.estado)}<small>${x.hechos} de ${x.ts.length}</small>${x.atraso > 10 ? `<span class="pc-rojo">+${x.atraso} min</span>` : ''}</span></div>`; }).join('') || '<p class="tk-tenue">No hay viajes despachados en esta fecha.</p>'}</div>
          ${!actual ? '<div class="dr-gl-d"><p class="ck-elige"><i class="ti ti-clock-pin" aria-hidden="true"></i> Elige otra fecha.</p></div>' : `<div class="dr-gl-d">
            <div class="dr-gl-t"><h3>${esc(persona(actual))}<small>Viaje No. ${actual.numero} · ${esc(ruta(actual)?.nombre || 'Sin ruta')}</small></h3><span class="dr-esp"></span>
              ${enRuta && r.sig && ed() ? `${b('vivo', 'ti-traffic-lights', 'Tráfico en vivo', 'secundario-sm', 'Minutos con el tráfico de este momento (Google Maps). No se guardan')}${b('recalcular', 'ti-calculator', 'Recalcular', 'secundario-sm', 'Vuelve a calcular las llegadas pendientes desde la última hora marcada')}${b('ia', 'ti-sparkles', 'Calcular con IA', 'primario-sm', 'Estima los minutos por hora y día, y busca bloqueos, accidentes y obras')}` : ''}</div>
            <div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-gl-tabla"><table><thead>
              <tr><th rowspan="2">#</th><th rowspan="2">Tramo</th><th rowspan="2" class="num">Km</th><th colspan="2">Hora de salida</th><th colspan="3">Hora de llegada</th><th colspan="3">Minutos de traslado</th><th rowspan="2" class="num">Diferencia</th><th rowspan="2" class="num">Atención</th>${V ? '<th colspan="2">En vivo · <span translate="no" class="notranslate">Google Maps</span></th>' : ''}<th rowspan="2">Estado</th></tr>
              <tr><th class="num">Estimada</th><th class="num">Real</th><th class="num">Original</th><th class="num">Estimada</th><th class="num">Real</th><th class="num">Original</th><th class="num">Estimado</th><th class="num">Real</th>${V ? '<th class="num">Traslado</th><th class="num">Llegada</th>' : ''}</tr></thead>
              <tbody>${filas(r, V)}</tbody></table></div>
            <p class="dr-tr-n">${r.ts.some((t) => t.orden !== t.plan_orden) ? '<span>Se visitó en otro orden: el número entre paréntesis es el original.</span> ' : ''}<span>«Original» es el horario desde la hora de salida de la ruta; «Estimada» se recalcula en cada Entrada y Salida; «Real» es lo marcado.</span>${V ? ` <span>Tráfico consultado a las ${hora(vivo.consultado)}; no se guarda.</span>` : ''}</p>
            ${incidentes(is, r, enRuta)}
          </div>`}
        </div></div>`;
      if (escrito) { const n = cont.querySelector('.dr-tr-inc'); if (n) for (const k in escrito) if (n.elements[k]) n.elements[k].value = escrito[k]; }
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function filas(r, V) {
      let cur = null;
      return r.ts.map((t) => {
        const h = hecho(t), v = V?.get(t.orden);
        // Llegadas en vivo encadenadas: solo se muestran, no se guardan.
        let lleg = null; if (v) { const s = cur ?? new Date(t.est_salida_en).getTime(); lleg = Math.max(s + v.minutos * 60000, cur == null ? Date.now() : 0); cur = lleg + num(t.servicio_min) * 60000; }
        const e = h ? (t.real_llegada_en ? ['Recorrido', 'aprobada'] : ['Falta la entrada', 'pendiente']) : t === r.sig ? (t.real_salida_en ? ['En camino', 'pendiente'] : ['Con el cliente', 'pendiente']) : [actual.estado === 'CERRADO' || !r.sig ? 'Sin marcar' : 'Pendiente', ''];
        const sinSalida = t.real_llegada_en && !t.real_salida_en ? ' title="Faltó marcar la Salida del punto anterior"' : '';
        return `<tr class="${t === r.sig ? 'dr-tr-sig' : ''}"><td>${t.orden}${t.orden !== t.plan_orden ? ` (${t.plan_orden})` : ''}</td><td class="dr-tr-l"><b>${esc(lugar(t, t.hasta_punto_id, t.regreso))}</b><small>Viene de ${esc(lugar(t, t.desde_punto_id, t.orden === 1))}</small></td><td class="num">${t.km == null ? '—' : fmt.monto(t.km)}</td><td class="num">${hora(t.est_salida_en)}</td><td class="num"${sinSalida}>${sinSalida ? '<span class="dr-ambar">Sin marcar</span>' : hora(t.real_salida_en)}</td>
          <td class="num">${hora(t.plan_llegada_en)}</td><td class="num">${hora(t.est_llegada_en)}</td><td class="num fuerte">${hora(t.real_llegada_en)}</td><td class="num">${min(t.plan_min)}</td>
          <td class="num" title="${esc(`Calculado por: ${EST[t.est_origen] || '—'}`)}">${min(t.est_min)}${t.est_incidentes_min ? `<small class="dr-ambar"> (+${t.est_incidentes_min})</small>` : ''} <small class="dr-tr-o">${esc(EST[t.est_origen] || '')}</small></td><td class="num fuerte">${min(t.real_min)}</td>
          <td class="num">${t.real_min != null && t.est_min != null ? dif(t.real_min - t.est_min) : '—'}</td><td class="num">${min(t.atencion_min)}</td>${V ? `<td class="num">${v ? min(v.minutos) : '—'}</td><td class="num">${lleg ? hora(lleg) : '—'}</td>` : ''}<td><span class="pc-marca ${e[1]}">${e[0]}</span></td></tr>`;
      }).join('') || '<tr><td colspan="16" class="tk-vacio">Este viaje no tiene tramos: se despachó antes de instalar los tiempos o no tiene puntos.</td></tr>';
    }
    function incidentes(is, r, enRuta) {
      const pend = enRuta && r.sig ? r.ts.filter((t) => !hecho(t)) : [], T = new Map(r.ts.map((t) => [t.id, t]));
      return `<section class="dr-tr-i"><h4>Incidentes en la ruta</h4>
        ${is.length ? `<div class="pc-lineas cx-tabla iv-tabla pr-tabla dr-gl-tabla"><table><thead><tr><th>Tipo</th><th>Tramo</th><th>Detalle</th><th>Origen</th><th class="num">Hora</th><th class="num">Minutos</th><th>Estado</th><th></th></tr></thead><tbody>${is.map((i) => { const t = T.get(i.tramo_id), viva = ed() && t && !hecho(t) && enRuta;
          return `<tr><td>${TIPO[i.tipo] || esc(i.tipo)}</td><td class="dr-tr-l">${t ? `<b>${esc(lugar(t, t.hasta_punto_id, t.regreso))}</b><small>Viene de ${esc(lugar(t, t.desde_punto_id, t.orden === 1))}</small>` : '—'}</td><td class="dr-tr-l">${esc(i.descripcion || '')}${/^https?:\/\//.test(i.fuente_url || '') ? ` <a href="${esc(i.fuente_url)}" target="_blank" rel="noopener noreferrer">Ver la noticia</a>` : ''}</td><td class="dr-tr-l">${ORIGEN[i.origen] || ''}${i.origen !== 'IA' && i.creado_por_nombre ? ` · ${esc(i.creado_por_nombre)}` : ''}</td><td class="num">${hora(i.creado_en)}</td><td class="num">+${i.minutos}</td><td><span class="pc-marca ${INC[i.estado]?.[1] || ''}">${INC[i.estado]?.[0] || ''}</span></td>
            <td>${viva && i.estado === 'PROPUESTO' ? `<button type="button" class="boton primario-sm" data-inc="${i.id}" data-estado="CONFIRMADO">Confirmar</button> <button type="button" class="boton secundario-sm" data-inc="${i.id}" data-estado="DESCARTADO">Descartar</button>` : viva && i.estado === 'CONFIRMADO' ? `<button type="button" class="boton secundario-sm" data-inc="${i.id}" data-estado="TERMINADO">Ya terminó</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="tk-tenue">Sin incidentes registrados.</p>'}
        ${pend.length && ed() ? `<form class="dr-tr-inc" data-viaje="${actual.id}" novalidate><label class="campo"><span>Tipo</span><select name="tipo">${TIPOS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
          <label class="campo dr-tr-2"><span>Tramo afectado</span><select name="tramo">${pend.map((t) => `<option value="${t.id}">${t.orden}. ${esc(nombre(t))}</option>`).join('')}</select></label>
          <label class="campo"><span>Minutos de más</span><input type="number" name="minutos" min="1" max="600" step="1"></label><label class="campo dr-tr-2"><span>Detalle</span><input name="detalle" maxlength="200" autocomplete="off" list="dr-mot-lista"><datalist id="dr-mot-lista">${mots.map((m) => `<option value="${esc(m.nombre)}"></option>`).join('')}</datalist></label>
          <button type="submit" class="boton secundario-sm"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Agregar incidente</button></form>` : ''}</section>`;
    }
    async function hacer(clave, fn) {
      if (ocupado) return; ocupado = clave; pintar();
      let msj; try { msj = await fn(); } catch (e) { msj = e.message && !e.code ? e.message : err(e); }
      ocupado = ''; await refrescar(); if (msj) aviso(msj);
    }
    async function rpc(fn, args) { const { data, error: e } = await sb.rpc(fn, args); if (e) throw e; vivo = null; return data; }
    function exportar(formato) {
      const fs = [], x = (v) => (v ? hora(v) : '');
      viajes.forEach((v) => { const r = resumen(v); if (!r.ts.length) return;
        fs.push({ valores: [`${persona(v)} · Viaje No. ${v.numero} · ${ruta(v)?.nombre || 'Sin ruta'} · Traslado original ${r.plan} min · real ${r.real} min en ${r.medidos} de ${r.ts.length} tramos`], tipo: 'grupo' });
        r.ts.forEach((t) => fs.push({ valores: [t.orden, nombre(t), num(t.km), x(t.plan_salida_en), x(t.est_salida_en), x(t.real_salida_en), x(t.plan_llegada_en), x(t.est_llegada_en), x(t.real_llegada_en), t.plan_min ?? '', t.est_min ?? '', t.real_min ?? '', t.real_min != null && t.est_min != null ? t.real_min - t.est_min : '', t.atencion_min ?? '', EST[t.est_origen] || ''] })); });
      salida(formato, { titulo: 'Tiempos de recorrido', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Tiempos', archivo: 'tiempos_recorrido', filas: fs, parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fmt.fechaDia(f.fecha)}`],
        columnas: [col('#', 'entero', 4), col('Tramo', 'texto', 44), col('Km', 'numero', 8), col('Salida original', 'texto', 9), col('Salida estimada', 'texto', 9), col('Salida real', 'texto', 9), col('Llegada original', 'texto', 9), col('Llegada estimada', 'texto', 9), col('Llegada real', 'texto', 9), col('Min. original', 'entero', 8), col('Min. estimado', 'entero', 9), col('Min. real', 'entero', 8), col('Diferencia', 'entero', 10), col('Atención min', 'entero', 9), col('Calculado por', 'texto', 11)] });
    }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { f.fecha = ''; actual = null; vivo = null; return cargar(); }
      if (e.target.name === 'fecha') { f.fecha = e.target.value || D.hoy(); actual = null; vivo = null; return refrescar(); }
    });
    const elegir = (el) => { if (ocupado) return; actual = viajes.find((v) => v.id === Number(el.dataset.viaje)) || actual; pintar(); };
    cont.addEventListener('click', (e) => {
      const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v) return elegir(v);
      const i = e.target.closest('[data-inc]'); if (i) return hacer('incidente', async () => { await rpc('dr_incidente_estado', { p_id: Number(i.dataset.inc), p_estado: i.dataset.estado }); return 'Incidente actualizado y tiempos recalculados'; });
      const a = e.target.closest('[data-accion]')?.dataset.accion, id = actual?.id;
      if (a === 'actualizar') return refrescar();
      if (a === 'PDF' || a === 'EXCEL') return exportar(a);
      if (a === 'recalcular') return hacer(a, async () => { await rpc('dr_tiempos_recalcular', { p_viaje: id }); return 'Tiempos recalculados'; });
      if (a === 'vivo') return hacer(a, async () => { vivo = { viaje: id, ...(await D.tiemposRuta(sb, { accion: 'vivo', viaje: id })) }; });
      if (a === 'ia') return hacer(a, async () => { const d = await D.tiemposRuta(sb, { accion: 'ia', viaje: id }); vivo = null; return `Tiempos calculados con IA: ${d.tramos} tramos${d.incidentes ? ` · ${d.incidentes} incidentes por confirmar` : ' · sin incidentes nuevos'}`; });
    });
    cont.addEventListener('submit', (e) => {
      if (!e.target.matches('.dr-tr-inc')) return; e.preventDefault();
      const d = e.target.elements, m = Number(d.minutos.value);
      if (!Number.isInteger(m) || m < 1 || m > 600) { d.minutos.focus(); return aviso('Escribe los minutos de más (de 1 a 600).'); }
      const args = { p_tramo: Number(d.tramo.value), p_tipo: d.tipo.value, p_minutos: m, p_descripcion: d.detalle.value.trim() || null };
      return hacer('incidente', async () => { await rpc('dr_incidente_guardar', args); cont.querySelector('.dr-tr-inc')?.remove(); return 'Incidente agregado y tiempos recalculados'; });
    });
    cont.addEventListener('keydown', (e) => { const v = e.target.closest('.dr-vivo-v[data-viaje]'); if (v && ['Enter', ' '].includes(e.key)) { e.preventDefault(); elegir(v); } });
    iniciar();
  };
})();
