// Hospital · Paquetes de sala y catálogo de dispositivos (script 685).
// Cada paquete guarda su precio y su contenido por renglón (servicio, producto de inventario, dispositivo u otro) y se
// carga completo a la cuenta del paciente: un cargo por el precio y la salida de bodega de sus productos.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const { baseHospital, exportar, col, kpi, empresaDe, botonesExp, q, r2, ventana } = window.HOSPITAL;
  const { sel, campo, inp } = window.HOS_DOCS;
  const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const errorTxt = (e) => window.UI.traducirError(e);
  const FALTA = 'Falta instalar el script 685 (Paquetes de sala y dispositivos) en Supabase.';
  const esFalta = (e) => /hos_paquetes?_sala|hos_dispositivos/.test(e?.message || '') && /not find|does not exist|schema cache/i.test(e?.message || '');
  const TIPOS = [['SERVICIO', 'Servicio'], ['PRODUCTO', 'Producto'], ['DISPOSITIVO', 'Dispositivo'], ['OTRO', 'Otro']];
  const costoDe = (p) => r2((p.items || []).reduce((s, i) => s + num(i.cantidad) * num(i.costo), 0));

  // ===================== Catálogo de dispositivos =====================
  window.PANTALLAS['hos-dispositivos'] = (cont) => window.SALUD.catalogo(cont, { titulo: 'Catálogo de dispositivos', icono: 'ti-device-heart-monitor', grupo: 'Hospital · Catálogos', secciones: [
    { titulo: 'Dispositivos', tabla: 'hos_dispositivos', orden: 'codigo', ayuda: 'Equipos y dispositivos médicos con su área, costo de uso, precio y estado. Los activos se pueden incluir en los paquetes de sala.',
      kpis: (f) => [['Dispositivos', f.length], ['Activos', f.filter((x) => x.estado === 'ACTIVO').length, 'ec-fin'], ['En mantenimiento', f.filter((x) => x.estado === 'EN MANTENIMIENTO').length], ['Sin precio', f.filter((x) => !num(x.precio)).length]],
      campos: [{ k: 'codigo', titulo: 'Código', ancho: 10 }, { k: 'nombre', titulo: 'Dispositivo', ancho: 34 }, { k: 'marca', titulo: 'Marca' }, { k: 'modelo', titulo: 'Modelo' }, { k: 'serie', titulo: 'Serie' }, { k: 'area_id', titulo: 'Área', ancho: 22, ref: (B) => B.areas.map((a) => [a.id, a.nombre]) },
        { k: 'costo', titulo: 'Costo Q', tipo: 'numero' }, { k: 'precio', titulo: 'Precio Q', tipo: 'numero' }, { k: 'estado', titulo: 'Estado', ancho: 22, opciones: ['ACTIVO', 'EN MANTENIMIENTO', 'DE BAJA'] }, { k: 'observaciones', titulo: 'Observaciones', ancho: 24, mayus: false }],
      nuevo: (f) => { const n = prompt('Nombre del dispositivo:'); if (!n?.trim()) return null; const s = Math.max(0, ...f.map((x) => Number(String(x.codigo).replace(/^D-/, '')) || 0)) + 1; return { codigo: `D-${String(s).padStart(3, '0')}`, nombre: n.trim().toUpperCase() }; } }] });

  // ===================== Paquetes de sala =====================
  window.PANTALLAS['hos-paquetes-sala'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Paquetes de sala', icono: 'ti-package', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Hospital · Catálogos' });
    const { sb } = ctx;
    let B = null, paqs = [], disp = [], proc = [], bodegas = [], adms = [], actual = null, d = null, sucio = false, ver = 'ACTIVOS', buscar = '', prods = new Map(), espera = 0;
    const plano = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    const visibles = () => paqs.filter((p) => (ver === 'TODOS' || (ver === 'SIN PRECIO' ? !num(p.precio) : ver === 'INACTIVOS' ? !p.activo : p.activo)) && (!buscar || plano(p.nombre).includes(plano(buscar))));
    const seguir = () => !sucio || confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?');
    const etiqProd = (p) => `${p.codigo_producto || p.codigo} · ${p.nombre}`;

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      sucio = false;
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-package'); return; }
      const loc = ctx.sel.loc;
      try {
        const leer = (t, s, ord) => window.UI.todo(sb.from(t).select(s).eq('localidad_id', loc).order(ord).order('id'));
        const [b, p, di, pr, bo, ad] = await Promise.all([baseHospital(ctx), leer('hos_paquetes_sala', '*, items:hos_paquete_sala_items(*)', 'codigo'), leer('hos_dispositivos', '*', 'codigo'), leer('med_procedimientos', 'id, codigo, descripcion', 'codigo'),
          sb.from('bodegas').select('id, codigo, nombre').eq('localidad_id', loc).order('codigo'), sb.from('hos_admisiones').select('id, numero, paciente_id').eq('localidad_id', loc).eq('estado', 'ABIERTA').order('numero', { ascending: false }).limit(500)]);
        for (const r of [p, di, pr, bo, ad]) if (r.error) throw r.error;
        if (loc !== ctx.sel.loc) return;
        B = b; paqs = (p.data || []).map((x) => ({ ...x, items: (x.items || []).sort((m, n) => m.linea - n.linea) })); disp = di.data || []; proc = pr.data || []; bodegas = bo.data || []; adms = ad.data || [];
      } catch (e) { ctx.pDet.innerHTML = `<p class="vacio">${esFalta(e) ? FALTA : esc(errorTxt(e))}</p>`; return; }
      ctx.filtros(`${campo('Mostrar', sel('ver', [['ACTIVOS', 'Activos'], ['SIN PRECIO', 'Sin precio'], ['INACTIVOS', 'Inactivos'], ['TODOS', 'Todos']], ver, null))}<label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar value="${esc(buscar)}" placeholder="Buscar…"></label>`,
        `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo paquete</button>' : ''}${botonesExp}`);
      elegir(paqs.find((x) => x.id === id) || visibles()[0] || null);
    }
    async function elegir(p) {
      actual = p; sucio = false;
      d = p ? { ...p, items: p.items.map((i) => ({ tipo: i.tipo, ref: i.servicio_id || i.producto_id || i.dispositivo_id || '', descripcion: i.descripcion, cantidad: num(i.cantidad), costo: num(i.costo) })) } : null;
      pintar();
    }
    function nuevo() { actual = null; d = { nombre: '', precio: '', procedimiento_id: '', observaciones: '', activo: true, items: [] }; sucio = false; pintar(); cont.querySelector('.hps-form [name=nombre]')?.focus(); }

    const lista = () => visibles().map((p) => `<li><button type="button" data-paq="${p.id}" class="${p.id === actual?.id ? 'activo' : ''}"><span class="hps-n"><b>${esc(p.nombre)}</b><small>${p.items.length} ${p.items.length === 1 ? 'renglón' : 'renglones'}${p.activo ? '' : ' · inactivo'}</small></span>${num(p.precio) ? `<span class="hps-p">${q(p.precio)}</span>` : '<span class="pc-marca pendiente">Sin precio</span>'}</button></li>`).join('')
      || `<li class="tk-vacio">${paqs.length ? 'Ningún paquete coincide.' : 'Todavía no hay paquetes de sala.'}</li>`;
    function celdaRef(i, n, ed) {
      const dis = ed ? '' : 'disabled';
      if (i.tipo === 'SERVICIO') return `<select data-i="ref" ${dis} aria-label="Servicio"><option value="">Elige el servicio…</option>${B.servicios.filter((s) => s.activo || String(s.id) === String(i.ref)).map((s) => `<option value="${s.id}" ${String(s.id) === String(i.ref) ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select>`;
      if (i.tipo === 'DISPOSITIVO') return `<select data-i="ref" ${dis} aria-label="Dispositivo"><option value="">${disp.length ? 'Elige el dispositivo…' : 'Agrega dispositivos en su catálogo'}</option>${disp.filter((s) => s.estado === 'ACTIVO' || String(s.id) === String(i.ref)).map((s) => `<option value="${s.id}" ${String(s.id) === String(i.ref) ? 'selected' : ''}>${esc(`${s.codigo} · ${s.nombre}`)}</option>`).join('')}</select>`;
      if (i.tipo === 'PRODUCTO') return `<input data-i="prod" list="hps-prods" autocomplete="off" value="${esc(i.descripcion || '')}" placeholder="Escribe el código o el nombre" ${dis} aria-label="Producto">`;
      return `<input data-i="descripcion" value="${esc(i.descripcion || '')}" placeholder="Descripción" ${dis} aria-label="Descripción">`;
    }
    const totales = () => { const c = costoDe(d), p = num(d.precio); return [c, p, r2(p - c)]; };
    const resumen = () => {
      const [c, p, m] = totales();
      return `${kpi('Precio', q(p), p ? 'ec-fin' : '')}${kpi('Costo del contenido', q(c), '', ventana('Costo del contenido', [['Contenido', 'texto', (i) => i.descripcion], ['Cantidad', 'numero', (i) => num(i.cantidad)], ['Costo Q', 'monto', (i) => num(i.costo)], ['Total Q', 'monto', (i) => r2(num(i.cantidad) * num(i.costo))]], d.items))}${kpi('Margen', q(m))}${kpi('Margen sobre precio', p ? `${((m / p) * 100).toFixed(1)} %` : '—')}`;
    };
    function pintar() {
      const ed = ctx.admin, dis = ed ? '' : 'disabled';
      const form = !d ? ctx.vacio(ed ? 'Presiona «Nuevo paquete» para crear el primero.' : 'Elige un paquete.', 'ti-package') : `<form class="hps-form" novalidate>
          <div class="ec-kpis hps-kpis">${resumen()}</div>
          <fieldset ${dis}><div class="hi-g">${campo('Nombre del paquete *', inp('nombre', d.nombre, 'maxlength="150"'), 'hi-3')}${campo('Precio Q', inp('precio', d.precio, 'type="number" min="0" step="0.01" inputmode="decimal"'))}${campo('Procedimiento', sel('procedimiento_id', proc.map((x) => [x.id, `${x.codigo} · ${x.descripcion}`]), d.procedimiento_id), 'hi-2')}
            ${campo('Observaciones', inp('observaciones', d.observaciones, 'maxlength="400"'), 'hi-5')}<label class="hps-act"><input type="checkbox" name="activo" ${d.activo ? 'checked' : ''}> Activo</label></div></fieldset>
          <div class="hps-tit"><h3 class="hi-h">Contenido del paquete</h3>${ed ? '<button type="button" class="boton secundario-sm" data-accion="renglon"><i class="ti ti-plus" aria-hidden="true"></i> Agregar renglón</button>' : ''}</div>
          <div class="pc-lineas cx-tabla iv-tabla pr-tabla hps-items"><table><thead><tr><th>Tipo</th><th>Contenido</th><th class="num">Cantidad</th><th class="num">Costo Q</th><th class="num">Total Q</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
            ${d.items.map((i, n) => `<tr data-n="${n}"><td><select data-i="tipo" ${dis} aria-label="Tipo">${TIPOS.map(([v, t]) => `<option value="${v}" ${i.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select></td><td>${celdaRef(i, n, ed)}</td><td><input data-i="cantidad" type="number" min="0" step="any" inputmode="decimal" value="${esc(String(i.cantidad))}" ${dis} aria-label="Cantidad"></td><td><input data-i="costo" type="number" min="0" step="any" inputmode="decimal" value="${esc(String(i.costo))}" ${dis} aria-label="Costo"></td><td class="num" data-total>${fmt.monto(r2(num(i.cantidad) * num(i.costo)))}</td>${ed ? '<td><button type="button" class="icono-boton rp-peligro" data-quitar title="Quitar renglón" aria-label="Quitar renglón"><i class="ti ti-trash" aria-hidden="true"></i></button></td>' : ''}</tr>`).join('') || `<tr><td colspan="${ed ? 6 : 5}" class="tk-vacio">Sin contenido: agrega los servicios, productos y dispositivos que incluye.</td></tr>`}</tbody></table></div>
          <datalist id="hps-prods"></datalist><p class="modal-error tk-error" role="alert"></p>
          ${ed ? `<div class="hps-pie"><button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button>${actual ? '<button type="button" class="boton secundario-sm rp-peligro" data-accion="eliminar"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar</button>' : '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>'}</div>` : ''}
          ${ed && actual ? `<section class="hps-apl"><h3 class="hi-h">Cargar a la cuenta de un paciente</h3><div class="hi-g">${campo('Admisión abierta', sel('adm', adms.map((a) => { const p = B.pacientes.find((x) => x.id === a.paciente_id); return [a.id, `Adm. ${a.numero} · ${p ? `${p.nombres} ${p.apellidos}` : ''}`]; }), '', adms.length ? 'Elige la admisión…' : 'No hay admisiones abiertas'), 'hi-2')}${campo('Bodega de los productos', sel('bodega', bodegas.map((b) => [b.id, `${b.codigo} · ${b.nombre}`]), '', 'Sin descargar inventario'), 'hi-2')}<button type="button" class="boton secundario-sm hi-2" data-accion="aplicar"><i class="ti ti-file-invoice" aria-hidden="true"></i> Cargar paquete</button></div></section>` : ''}</form>`;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form"><div class="hps-split"><ul class="hi-lista hps-lista">${lista()}</ul><div class="hps-det">${form}</div></div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const refrescar = () => { const k = cont.querySelector('.hps-kpis'); if (k) k.innerHTML = resumen(); cont.querySelectorAll('.hps-items tr[data-n]').forEach((tr) => { const i = d.items[tr.dataset.n]; tr.querySelector('[data-total]').textContent = fmt.monto(r2(num(i.cantidad) * num(i.costo))); }); };
    const mal = (m) => { const e = cont.querySelector('.hps-form .modal-error'); if (e) e.textContent = m; else window.FIN.aviso(m); };

    // Los productos pueden ser miles: se buscan en el servidor mientras se escribe.
    async function buscarProductos(t) {
      const v = t.replace(/[%_,()*\\"]/g, ' ').trim(); if (v.length < 2) return;
      const turno = ++espera; await new Promise((ok) => setTimeout(ok, 250)); if (turno !== espera) return;
      const { data } = await sb.from('productos').select('id, codigo, codigo_producto, nombre, precio_costo').eq('localidad_id', ctx.sel.loc).or(`nombre.ilike.%${v}%,codigo_producto.ilike.%${v}%`).order('nombre').limit(40);
      if (turno !== espera) return; (data || []).forEach((p) => prods.set(etiqProd(p), p));
      const dl = cont.querySelector('#hps-prods'); if (dl) dl.innerHTML = (data || []).map((p) => `<option value="${esc(etiqProd(p))}"></option>`).join('');
    }
    const cfg = () => ({ titulo: 'Paquetes de sala', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Paquetes de sala', archivo: 'paquetes_de_sala', parametros: [`Empresa: ${empresaDe(ctx)}`],
      columnas: [col('No.', 'texto', 6), col('Paquete / contenido', 'texto', 46), col('Tipo', 'texto', 13), col('Cantidad', 'numero', 10), col('Costo Q', 'monto', 13), col('Precio Q', 'monto', 13)],
      filas: visibles().flatMap((p) => [{ valores: [String(p.codigo), p.nombre, '', '', costoDe(p), r2(p.precio)], tipo: 'subtotal' }, ...p.items.map((i) => ({ valores: ['', i.descripcion, i.tipo, num(i.cantidad), r2(num(i.cantidad) * num(i.costo)), ''] }))]) });

    cont.addEventListener('input', (e) => {
      const t = e.target;
      if (t.matches('[data-buscar]')) { buscar = t.value; const u = cont.querySelector('.hps-lista'); if (u) u.innerHTML = lista(); return; }
      if (!d || !t.closest('.hps-form') || t.closest('.hps-apl')) return;
      sucio = true; const tr = t.closest('tr[data-n]');
      if (tr) { const i = d.items[tr.dataset.n], k = t.dataset.i; if (k === 'prod') { i.descripcion = t.value; i.ref = ''; buscarProductos(t.value); } else if (k !== 'tipo' && k !== 'ref') i[k] = t.value; } else if (t.name) d[t.name] = t.type === 'checkbox' ? t.checked : t.value;
      refrescar();
    });
    cont.addEventListener('change', (e) => {
      const t = e.target;
      if (t.closest('.bk-filtros')) {
        const c = ctx.cambioOrgLoc(e);
        if (c === 'org' || c === 'loc') { actual = null; prods = new Map(); return cargar(null); }
        if (t.name === 'ver') { ver = t.value; const u = cont.querySelector('.hps-lista'); if (u) u.innerHTML = lista(); } return;
      }
      const tr = t.closest('.hps-items tr[data-n]'); if (!tr) return;
      const i = d.items[tr.dataset.n], k = t.dataset.i;
      if (k === 'tipo') { Object.assign(i, { tipo: t.value, ref: '', descripcion: '', costo: 0 }); sucio = true; return pintar(); }
      if (k === 'ref') { const o = (i.tipo === 'SERVICIO' ? B.servicios : disp).find((x) => String(x.id) === t.value); Object.assign(i, { ref: o?.id || '', descripcion: o?.nombre || '', costo: i.tipo === 'DISPOSITIVO' ? num(o?.costo) : i.costo }); tr.querySelector('[data-i=costo]').value = i.costo; sucio = true; refrescar(); }
      if (k === 'prod') { const p = prods.get(t.value); if (p) { Object.assign(i, { ref: p.id, descripcion: p.nombre, costo: num(p.precio_costo) }); tr.querySelector('[data-i=costo]').value = i.costo; refrescar(); } }
    });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.hps-form')) return; e.preventDefault(); mal('');
      if (!String(d.nombre || '').trim()) { mal('Escribe el nombre del paquete.'); return e.target.elements.nombre.focus(); }
      const n = d.items.findIndex((i) => (i.tipo === 'OTRO' ? !String(i.descripcion).trim() : !i.ref) || !(num(i.cantidad) > 0));
      if (n >= 0) return mal(`Renglón ${n + 1}: ${num(d.items[n].cantidad) > 0 ? 'elige el contenido de la lista.' : 'la cantidad debe ser mayor que cero.'}`);
      const b = e.target.querySelector('[type=submit]'); b.disabled = true;
      const { data, error } = await sb.rpc('hos_paquete_sala_guardar', { p_id: actual?.id || null, p_localidad: ctx.sel.loc, p_datos: { nombre: d.nombre, precio: num(d.precio), procedimiento_id: d.procedimiento_id || null, observaciones: d.observaciones || '', activo: !!d.activo, items: d.items } });
      b.disabled = false; if (error) return mal(esFalta(error) ? FALTA : errorTxt(error));
      window.FIN.aviso('Paquete guardado'); cargar(data);
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp);
      const pq = e.target.closest('[data-paq]'); if (pq) { if (!seguir()) return; return elegir(paqs.find((x) => String(x.id) === pq.dataset.paq)); }
      if (e.target.closest('.hps-items [data-quitar]')) { d.items.splice(Number(e.target.closest('tr').dataset.n), 1); sucio = true; return pintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nuevo') return seguir() && nuevo();
      if (a === 'cancelar') return seguir() && elegir(visibles()[0] || null);
      if (a === 'renglon') { d.items.push({ tipo: 'SERVICIO', ref: '', descripcion: '', cantidad: 1, costo: 0 }); sucio = true; pintar(); const c = cont.querySelector('.hps-items tr:last-child [data-i=tipo]'); c?.scrollIntoView({ block: 'nearest' }); return c?.focus(); }
      if (a === 'eliminar') {
        if (!confirm(`¿Eliminar el paquete «${actual.nombre}»?`)) return;
        const { error } = await sb.from('hos_paquetes_sala').delete().eq('id', actual.id); if (error) return mal(/foreign|referen/i.test(error.message) ? 'El paquete ya se cargó a una cuenta: desmarca «Activo» en vez de eliminarlo.' : errorTxt(error));
        window.FIN.aviso('Paquete eliminado'); return cargar(null);
      }
      if (a === 'aplicar') {
        const f = cont.querySelector('.hps-form').elements, adm = Number(f.adm.value), bod = Number(f.bodega.value) || null;
        if (sucio) return mal('Guarda los cambios del paquete antes de cargarlo.'); if (!adm) return mal('Elige la admisión.'); if (!num(actual.precio)) return mal('El paquete no tiene precio: escríbelo y guárdalo antes de cargarlo.');
        const np = actual.items.filter((i) => i.producto_id).length;
        if (!confirm(`Se cargará «${actual.nombre}» por ${q(actual.precio)} a ${f.adm.selectedOptions[0].textContent}.${np ? (bod ? ` Saldrán ${np} producto(s) de la bodega.` : ` Sus ${np} producto(s) no saldrán de bodega.`) : ''} ¿Continuar?`)) return;
        const btn = e.target.closest('button'); btn.disabled = true;
        const llamar = (rep) => sb.rpc('hos_paquete_sala_aplicar', { p_admision: adm, p_paquete: actual.id, p_bodega: bod, p_repetir: rep });
        let r = await llamar(false); if (r.error && /ya está cargado/.test(r.error.message) && confirm('Este paquete ya está cargado en la cuenta. ¿Cargarlo otra vez?')) r = await llamar(true);
        btn.disabled = false; if (r.error) return mal(errorTxt(r.error)); mal(''); window.FIN.aviso(`Paquete cargado: ${q(r.data.total)}`);
      }
    });
    iniciar();
  };
})();
