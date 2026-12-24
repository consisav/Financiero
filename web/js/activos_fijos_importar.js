// Activos fijos › Altas › Importar inventario (script 604): se adjunta el Excel, CSV, PDF o foto del inventario, el lector
// (activos_fijos_lector.js) lo interpreta y los activos se muestran en una tabla para revisarlos y corregirlos. Nada se
// guarda hasta presionar «Dar de alta». Los activos que ya existen se reconocen por código, serie, código de barras o
// factura con el mismo costo. El archivo queda de respaldo en el bucket privado «activos-inventarios».
(function () {
  const { esc } = window.UI;
  const { fmt } = window.BANCOS;
  const AF = window.AF, L = window.AF_LECTOR, BUCKET = 'activos-inventarios';
  const { r2, num, sum, kFecha, finMes, ultimaK, opt, errorTxt, nomK } = AF;
  const sinScript = (e) => /af_importaciones|importacion_id|bucket|not found/i.test(e?.message || '');
  const FALTA = 'Falta ejecutar en Supabase el script 604 (importación del inventario de activos).';
  const DATOS = [['marca', 'marca'], ['modelo', 'modelo'], ['serie', 'serie'], ['placa', 'placa'], ['color', 'color'], ['codigo_barras', 'código de barras'], ['proveedor_nombre', 'proveedor', 'proveedor'], ['proveedor_nit', 'NIT', 'nit'], ['factura_serie', 'serie de factura'], ['factura_numero', 'factura', 'factura']];

  function abrir({ ctx, B, listo }) {
    const { sb } = ctx, m = document.createElement('div'); m.className = 'sl-modal';
    const S = { paso: 'archivo', file: null, lec: null, hoja: 0, col: null, r: null, filas: [], ubi: '', res: '', saldo: '', conIva: false, existentes: 'NO', ver: 'TODOS', ocupado: '', error: '', cols: false, previas: null };
    const uActivas = B.ubicaciones.filter((x) => x.activo !== false), rActivos = B.responsables.filter((x) => x.activo !== false);
    if (uActivas.length === 1) S.ubi = String(uActivas[0].id);
    if (rActivos.length === 1) S.res = String(rActivos[0].id);
    const kU = ultimaK(B), hoy = fmt.hoy();
    const activos = B.activos.filter((a) => a.estado !== 'DADO DE BAJA');

    // ---------- Interpretación y validación ----------
    const enCatalogo = (lst, t) => { const n = L.norm(t); return n ? lst.find((x) => L.norm(x.nombre) === n || L.norm(x.codigo) === n) : null; };
    const valorCat = (lst, t) => { if (!t) return ''; const x = enCatalogo(lst, t); return x ? String(x.id) : `n:${t.slice(0, 120)}`; };
    const igual = (a, b) => { const p = (s) => new Set(L.norm(s).split(/[^A-Z0-9]+/).filter((w) => w.length > 2)), x = p(a), y = p(b); const c = [...x].filter((w) => y.has(w)).length; return c / Math.max(1, Math.min(x.size, y.size)) >= 0.5; };
    const conSerie = (x) => activos.find((y) => L.norm(y.serie) === L.norm(x.serie)), conBarra = (x) => B.activos.find((y) => L.norm(y.codigo_barras) === L.norm(x.codigo_barras));
    function existente(x) {
      const costo = (a) => Math.abs(num(a.costo) - num(x.costo)) < 0.02;
      const porCod = x.codigo && B.activos.find((a) => a.codigo.toUpperCase() === x.codigo);
      if (porCod && (costo(porCod) || igual(porCod.descripcion, x.descripcion))) return porCod;
      if (x.serie) { const a = conSerie(x); if (a && (costo(a) || igual(a.descripcion, x.descripcion))) return a; }
      if (x.codigo_barras) { const a = conBarra(x); if (a && (costo(a) || igual(a.descripcion, x.descripcion))) return a; }
      return B.activos.find((a) => costo(a) && num(x.costo) > 0 && L.norm(a.descripcion) === L.norm(x.descripcion) && (a.fecha_compra === x.fecha || (x.factura && a.factura_numero === x.factura))) || null;
    }
    const costear = (x) => { x.costo = x.valor == null ? null : r2(S.conIva ? x.valor / 1.12 : x.valor); x.ivaC = x.valor == null ? 0 : S.conIva ? r2(x.valor - x.costo) : r2(x.iva); };
    function interpretar() {
      const r = L.interpretar(S.lec.hojas[S.hoja], B.tipos.filter((t) => t.activo), S.col); S.r = r; S.col = r.col;
      if (!S.saldo) S.saldo = r.corte || finMes(kU >= 0 ? kU : kFecha(hoy) - 1);
      S.filas = r.activos.map((x, i) => ({ ...x, i, ub: valorCat(uActivas, x.ubicacion), rs: valorCat(rActivos, x.responsable) }));
      S.filas.forEach((x) => { costear(x); });
      revisar(true);
    }
    // Depreciación al saldo: la del archivo o, si no la trae, la calculada en línea recta.
    function depreciacion(x) {
      const t = B.tipo(Number(x.tipo_id)); x.auto = false; x.nota = '';
      const sin = { fecha: null, c: 0, f: 0, meses: 0 };
      if (!t || !t.deprecia || !x.fecha || !(x.costo > 0) || !S.saldo) return sin;
      const vida = x.vida || t.vida_util_meses, res = residual(x, t), base = r2(x.costo - res), uso = x.fecha_uso && x.fecha_uso >= x.fecha ? x.fecha_uso : x.fecha;
      const pasados = kFecha(S.saldo) - (kFecha(uso) + (t.inicio === 'MES_SIGUIENTE' ? 1 : 0)) + 1;
      if (pasados <= 0 && !(x.dep > 0)) return sin;
      let meses = Math.max(0, Math.min(vida, pasados)), c = x.dep;
      if (c == null) { c = r2((base * meses) / vida); x.auto = true; }
      // Ya pasó la vida útil pero falta por depreciar: los meses salen de lo depreciado para que no se cargue todo en un mes.
      if (meses >= vida && c < base * 0.99) { meses = Math.max(0, Math.min(vida - 1, Math.round((c / base) * vida))); x.nota = 'Ya pasó su vida útil y aún le falta por depreciar'; }
      const f = Math.abs(num(t.pct_fiscal) - 1200 / vida) < 0.1 ? c : Math.min(x.costo, r2((x.costo * num(t.pct_fiscal) * Math.max(0, pasados)) / 1200));
      return { fecha: S.saldo, c, f, meses };
    }
    const residual = (x, t) => r2(x.residual != null ? x.residual : (num(x.costo) * num(t.valor_residual_pct)) / 100);
    const ubDe = (x) => x.ub || S.ubi, rsDe = (x) => x.rs || S.res;
    function revisar(marcar) {
      const cods = new Map(), ser = new Map();
      S.filas.forEach((x) => {
        const e = []; x.ya = existente(x);
        const t = B.tipo(Number(x.tipo_id)), d = depreciacion(x); x.d = d;
        x.completa = x.ya ? DATOS.filter(([k, , o]) => x[o || k] && !x.ya[k] && k in x.ya) : [];
        if (!x.ya) {
          if (!x.descripcion) e.push('descripción'); if (!t) e.push('tipo');
          if (!x.fecha) e.push(x.fecha_txt ? `fecha («${x.fecha_txt}» no se entiende)` : 'fecha de compra'); else if (x.fecha > hoy) e.push('la fecha es futura');
          if (!(x.costo > 0)) e.push('costo'); else if (d.c > r2(x.costo) + 0.004) e.push('la depreciación es mayor que el costo'); else if (t && residual(x, t) >= x.costo) e.push('el valor residual no es menor que el costo');
          if (!ubDe(x)) e.push('ubicación'); if (!rsDe(x)) e.push('responsable');
          // La misma serie o etiqueta en un activo distinto no es el mismo activo: hay que revisarlo.
          const os = x.serie && conSerie(x), ob = x.codigo_barras && conBarra(x);
          if (os) e.push(`serie que ya tiene ${os.codigo}`); if (ob) e.push(`código de barras que ya tiene ${ob.codigo}`);
          const c = x.codigo && cods.get(x.codigo), s = x.serie && ser.get(L.norm(x.serie));
          if (s) e.push(`serie repetida en el renglón ${s}`); else if (c && x.descripcion === S.filas.find((y) => y.fila === c)?.descripcion) e.push(`repetido en el renglón ${c}`);
          if (x.codigo && !c) cods.set(x.codigo, x.fila); if (x.serie && !s) ser.set(L.norm(x.serie), x.fila);
        }
        const antes = x.est; x.err = e; x.est = x.ya ? 'YA' : e.length ? 'REV' : 'NUEVO';
        if (marcar || antes !== x.est) x.on = x.est === 'NUEVO';
      });
    }
    // Código: el del archivo si sigue la numeración de su tipo y está libre; si no, el siguiente del tipo.
    function codigos(lst) {
      const usados = new Set(B.activos.map((a) => a.codigo.toUpperCase())), sig = {};
      const pref = (x) => { const t = B.tipo(Number(x.tipo_id)); return t.prefijo || `${t.codigo}-`; };
      lst.forEach((x) => { x.nuevoCod = null; const p = pref(x); if (x.codigo && x.codigo.startsWith(p) && /^\d+$/.test(x.codigo.slice(p.length)) && !usados.has(x.codigo)) { x.nuevoCod = x.codigo; usados.add(x.codigo); } });
      lst.filter((x) => !x.nuevoCod).forEach((x) => { const p = pref(x); if (sig[p] == null) sig[p] = Math.max(0, ...[...usados].filter((c) => c.startsWith(p)).map((c) => Number(c.slice(p.length)) || 0)); do { sig[p] += 1; x.nuevoCod = `${p}${String(sig[p]).padStart(4, '0')}`; } while (usados.has(x.nuevoCod)); usados.add(x.nuevoCod); });
    }

    // ---------- Pantalla ----------
    const ESTADO = { NUEVO: ['aprobada', 'NUEVO'], REV: ['pendiente', 'REVISAR'], YA: ['consulta', 'YA EXISTE'] };
    const btnX = '<button type="button" class="boton secundario-sm" data-ai="cerrar">Cerrar</button>';
    function pintar() { m.innerHTML = `<div class="sl-modal-c sl-det ai-modal ${S.paso === 'archivo' ? 'ai-chico' : ''}" role="dialog" aria-modal="true" aria-label="Importar inventario de activos">${S.paso === 'archivo' ? archivo() : tabla()}</div>`; }
    const previas = () => (S.previas?.length ? `<h4>Importaciones anteriores</h4><div class="sl-det-t"><table><thead><tr><th>Fecha</th><th>Archivo</th><th class="num">Nuevos</th><th class="num">Completados</th><th class="num">Costo</th><th>Usuario</th></tr></thead><tbody>${S.previas.map((x) => `<tr><td>${esc(new Date(x.creado_en).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' }))}</td><td><button type="button" class="rd-ver" data-previa="${esc(x.archivo_ruta)}" title="Descargar ${esc(x.archivo_nombre)}"><i class="ti ti-download" aria-hidden="true"></i><span>${esc(x.archivo_nombre)}</span></button></td><td class="num">${x.nuevos}</td><td class="num">${x.completados}</td><td class="num">${fmt.monto(x.costo_total)}</td><td>${esc(x.creado_por_nombre || '')}</td></tr>`).join('')}</tbody></table></div>` : '');
    const archivo = () => `<header><div><small>Activos fijos · Altas</small><h3>Importar inventario de activos</h3></div><div class="sl-det-acc ai-der">${btnX}</div></header>
      <div class="ai-cuerpo"><label class="ai-soltar ${S.ocupado ? 'ocupado' : ''}"><i class="ti ${S.ocupado ? 'ti-loader-2' : 'ti-file-upload'}" aria-hidden="true"></i><b role="status">${esc(S.ocupado || 'Elige o arrastra aquí el inventario')}</b><small>Excel, CSV, PDF o foto · hasta 20 MB</small><input type="file" accept=".xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png" data-ai-archivo aria-label="Archivo del inventario" ${S.ocupado ? 'disabled' : ''}></label>
      ${S.error ? `<p class="modal-error" role="alert">${esc(S.error)}</p>` : ''}
      <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> El sistema reconoce las columnas por su encabezado y te muestra los activos para revisarlos. No se guarda nada hasta que lo confirmes.</p>${previas()}</div>`;
    const optCat = (lst, v, def) => `<option value="">${def ? `(${esc(def)})` : '—'}</option>${lst.map((x) => `<option value="${x.id}" ${String(x.id) === v ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}${v.startsWith('n:') ? `<option value="${esc(v)}" selected>＋ ${esc(v.slice(2))} (nuevo)</option>` : ''}`;
    const nomDef = (lst, v) => lst.find((x) => String(x.id) === v)?.nombre || '';
    const cEstado = (x) => { const [c, t] = ESTADO[x.est]; const n = x.est === 'REV' ? `Falta o está mal: ${x.err.join(', ')}` : x.est === 'YA' ? `Es ${x.ya.codigo} · ${x.ya.descripcion}${x.completa.length ? `. Puede completar: ${x.completa.map((d) => d[1]).join(', ')}` : ''}` : [x.tipo_sugerido && 'El tipo se dedujo de la descripción', x.nota].filter(Boolean).join('. ');
      return `<span class="pc-marca ${c}" title="${esc(n)}">${t}</span><small title="${esc(n)}">${esc(x.est === 'YA' ? `${x.ya.codigo}${S.existentes === 'SI' && x.completa.length ? ` · +${x.completa.length}` : ''}` : n)}</small>`; };
    const puede = (x) => x.est === 'NUEVO' || (x.est === 'YA' && S.existentes === 'SI' && x.completa.length > 0);
    const mal = (x, k) => (x.est === 'REV' && x.err.some((e) => e.startsWith(k)) ? 'ai-mal' : '');
    const fila = (x) => { const ya = x.est === 'YA', dis = ya ? 'disabled' : '', t = B.tipo(Number(x.tipo_id)); const inp = (k, c = '', extra = '') => `<input name="${k}" value="${esc(String(x[k] ?? ''))}" class="${c}" ${extra} ${dis} title="${esc(String(x[k] ?? ''))}">`;
      return `<tr data-i="${x.i}" class="ai-${x.est.toLowerCase()} ${x.on ? '' : 'ai-off'}"><td><input type="checkbox" name="on" ${x.on ? 'checked' : ''} ${puede(x) ? '' : 'disabled'} aria-label="Incluir ${esc(x.descripcion || '')}"></td><td class="ai-cod" title="Código en el archivo · renglón ${x.fila}">${esc(x.codigo || '')}</td>
        <td class="${mal(x, 'descripción')}">${inp('descripcion')}</td><td class="${mal(x, 'tipo')} ${x.tipo_sugerido && !ya ? 'ai-sug' : ''}"><select name="tipo_id" ${dis}>${opt(B.tipos.filter((k) => k.activo), x.tipo_id, 'id', (k) => k.nombre)}</select></td><td>${inp('marca')}</td><td>${inp('modelo')}</td><td class="${mal(x, 'serie')}">${inp('serie')}</td>
        <td class="${mal(x, 'fecha') || mal(x, 'la fecha')}"><input type="date" name="fecha" value="${x.fecha || ''}" ${dis}></td><td>${inp('proveedor')}</td><td>${inp('factura')}</td><td class="${mal(x, 'costo') || mal(x, 'el valor')}"><input name="costo" inputmode="decimal" class="num" value="${x.costo == null ? '' : fmt.monto(x.costo)}" ${dis}></td>
        <td class="${mal(x, 'la depreciación')} ${x.auto && !ya ? 'ai-auto' : ''}"><input name="dep" inputmode="decimal" class="num" value="${x.d.fecha || x.dep != null ? fmt.monto(x.d.fecha ? x.d.c : x.dep) : ''}" ${dis} title="${x.auto ? 'Calculada en línea recta: el archivo no la trae' : 'Depreciación acumulada del archivo'}"></td><td><input name="vida" inputmode="numeric" class="num" value="${x.vida || t?.vida_util_meses || ''}" ${dis}></td>
        <td class="${mal(x, 'ubicación')}"><select name="ub" ${dis}>${optCat(uActivas, x.ub, nomDef(uActivas, S.ubi))}</select></td><td class="${mal(x, 'responsable')}"><select name="rs" ${dis}>${optCat(rActivos, x.rs, nomDef(rActivos, S.res))}</select></td><td class="ai-est">${cEstado(x)}</td></tr>`; };
    const visibles = () => S.filas.filter((x) => S.ver === 'TODOS' || x.est === S.ver);
    const elegidos = () => ({ n: S.filas.filter((x) => x.on && x.est === 'NUEVO'), c: S.filas.filter((x) => x.on && x.est === 'YA' && puede(x)) });
    const nuevosCat = (k, lst) => [...new Set(lst.map((x) => (k === 'ub' ? ubDe(x) : rsDe(x))).filter((v) => v.startsWith('n:')))];
    function pie() {
      const { n, c } = elegidos(), u = nuevosCat('ub', n).length, r = nuevosCat('rs', n).length, viejo = kU >= 0 && S.saldo && kFecha(S.saldo) < kU && n.some((x) => x.d.fecha);
      return `<div class="ai-tot"><b>${n.length} por dar de alta</b> · Costo ${AF.q(sum(n.map((x) => x.costo)))} · Dep. acumulada ${AF.q(sum(n.map((x) => x.d.c)))}${c.length ? ` · ${c.length} por completar` : ''}${u || r ? ` · Se crean ${[u && `${u} ubicación(es)`, r && `${r} responsable(s)`].filter(Boolean).join(' y ')}` : ''}
        ${viejo ? `<span class="ai-ojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> La depreciación ya está aplicada hasta ${esc(nomK(kU).toLowerCase())}: los meses entre el saldo y esa fecha no se calculan para estos activos.</span>` : ''}</div>
        <button type="button" class="boton primario-sm" data-ai="guardar" ${(n.length || c.length) && !S.ocupado ? '' : 'disabled'}><i class="ti ti-circle-plus" aria-hidden="true"></i> ${S.ocupado ? esc(S.ocupado) : n.length ? `Dar de alta ${n.length}` : c.length ? `Completar ${c.length}` : 'Dar de alta'}</button>`;
    }
    const chips = () => [['TODOS', 'Todos', S.filas.length], ['NUEVO', 'Nuevos'], ['REV', 'Por revisar'], ['YA', 'Ya existen']].map(([k, t, n]) => `<button type="button" class="af2-chip ${S.ver === k ? 'on' : ''}" data-ver-est="${k}" aria-pressed="${S.ver === k}">${t} ${n ?? S.filas.filter((x) => x.est === k).length}</button>`).join('');
    const campo = (t, h, c = '') => `<label class="campo ${c}"><span>${t}</span>${h}</label>`;
    function tabla() {
      const vs = visibles(), sinCol = ['descripcion', 'costo', 'fecha'].filter((k) => S.col[k] == null);
      return `<header><div><small>Importar inventario · ${esc(S.file.name)}</small><h3>Revisa los activos leídos</h3></div><div class="af2-chips ai-chips">${chips()}</div><div class="sl-det-acc ai-der"><button type="button" class="boton secundario-sm" data-ai="otro"><i class="ti ti-file-upload" aria-hidden="true"></i> Otro archivo</button>${btnX}</div></header>
        <div class="ai-param">${S.lec.hojas.length > 1 ? campo('Hoja', `<select name="hoja">${S.lec.hojas.map((h, i) => `<option value="${i}" ${i === S.hoja ? 'selected' : ''}>${esc(h.nombre)}</option>`).join('')}</select>`) : ''}
          ${campo('Ubicación si no la trae', `<select name="ubi">${opt(uActivas, S.ubi, 'id', (x) => x.nombre)}</select>`)}${campo('Responsable si no lo trae', `<select name="res">${opt(rActivos, S.res, 'id', (x) => x.nombre)}</select>`)}
          ${campo('El costo del archivo', `<select name="conIva"><option value="">No incluye IVA</option><option value="1" ${S.conIva ? 'selected' : ''}>Incluye IVA (se separa)</option></select>`)}${campo('Depreciación acumulada al', `<input type="date" name="saldo" value="${S.saldo}">`)}
          ${campo('Los que ya existen', `<select name="existentes"><option value="NO">No tocarlos</option><option value="SI" ${S.existentes === 'SI' ? 'selected' : ''}>Completar datos vacíos</option></select>`)}
          <button type="button" class="boton secundario-sm" data-ai="cols" aria-expanded="${S.cols}"><i class="ti ti-columns-3" aria-hidden="true"></i> Columnas</button></div>
        ${S.cols || sinCol.length ? `<div class="ai-cols">${sinCol.length ? `<p class="ai-ojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> No se reconoció la columna de ${sinCol.map((k) => L.CAMPOS[k].toLowerCase()).join(', ')}: elígela aquí.</p>` : ''}<div>${Object.entries(L.CAMPOS).filter(([k]) => k !== 'estado').map(([k, t]) => campo(t, `<select data-col="${k}"><option value="">—</option>${S.r.cab.map((c, i) => `<option value="${i}" ${S.col[k] === i ? 'selected' : ''}>${esc(c || `Columna ${i + 1}`)}</option>`).join('')}</select>`)).join('')}</div></div>` : ''}
        ${S.lec.ocr ? '<p class="ai-ojo ai-ocr"><i class="ti ti-scan" aria-hidden="true"></i> El archivo es escaneado o una foto: compara los códigos, fechas y montos con el original antes de guardar.</p>' : ''}${S.error ? `<p class="modal-error" role="alert">${esc(S.error)}</p>` : ''}
        <div class="sl-det-t ai-tabla" tabindex="0"><table><thead><tr><th><input type="checkbox" data-ai-todos ${vs.some(puede) && vs.filter(puede).every((x) => x.on) ? 'checked' : ''} aria-label="Marcar todos"></th><th>Código</th><th>Descripción</th><th>Tipo</th><th>Marca</th><th>Modelo</th><th>Serie</th><th>Compra</th><th>Proveedor</th><th>Factura</th><th class="num">Costo sin IVA</th><th class="num">Dep. acum.</th><th class="num" title="Vida útil en meses">Vida</th><th>Ubicación</th><th>Responsable</th><th>Estado</th></tr></thead>
        <tbody>${vs.map(fila).join('') || `<tr><td colspan="16" class="tk-vacio">${S.filas.length ? 'No hay activos con ese estado.' : 'No se encontraron activos: revisa las columnas o elige otro archivo.'}</td></tr>`}</tbody></table></div><footer class="ai-pie">${pie()}</footer>`;
    }
    // Repinta conservando el desplazamiento de la tabla.
    function refrescar() { const t = m.querySelector('.ai-tabla'), y = t?.scrollTop || 0, x = t?.scrollLeft || 0; pintar(); const n = m.querySelector('.ai-tabla'); if (n) { n.scrollTop = y; n.scrollLeft = x; } }
    // Tras corregir un activo: se revisan todos (repetidos) y se actualizan solo los renglones que cambiaron.
    function actualizar(foco) {
      const antes = new Map(S.filas.map((x) => [x.i, x.est + x.err.join()])); revisar(false);
      m.querySelectorAll('.ai-tabla tr[data-i]').forEach((tr) => { const x = S.filas[Number(tr.dataset.i)]; if (x === foco || antes.get(x.i) !== x.est + x.err.join()) { const enf = tr.contains(document.activeElement) ? document.activeElement.name : null, t = document.createElement('tbody'); t.innerHTML = fila(x); const n = t.firstElementChild; tr.replaceWith(n); if (enf) n.querySelector(`[name="${enf}"]`)?.focus(); } });
      m.querySelector('.ai-pie').innerHTML = pie(); m.querySelector('.ai-chips').innerHTML = chips();
    }

    async function leer(file) {
      if (!file || S.ocupado) return;
      S.error = ''; S.ocupado = 'Leyendo el archivo…'; pintar();
      try {
        const lec = await L.leer(file, B.tipos.filter((t) => t.activo), (t) => { S.ocupado = t; const b = m.querySelector('.ai-soltar b'); if (b) b.textContent = t; });
        Object.assign(S, { file, lec, hoja: lec.mejor, col: null, saldo: '', ver: 'TODOS', cols: false, paso: 'tabla' });
        S.conIva = L.interpretar(lec.hojas[S.hoja], B.tipos).conIva; interpretar();
      } catch (e) { S.error = e.message || 'No se pudo leer el archivo'; if (/password|encrypt/i.test(S.error)) S.error = 'El archivo tiene contraseña: guárdalo sin ella y vuelve a intentarlo.'; }
      S.ocupado = ''; pintar(); m.querySelector('[data-ai="cerrar"]')?.focus();
    }

    // ---------- Guardar ----------
    async function crearCat(tabla, letra, lst, valores) {
      const ids = new Map(); if (!valores.length) return ids;
      const usados = new Set(lst.map((x) => String(x.codigo).toUpperCase())); let n = 0;
      const regs = valores.map((v) => { let c; do { n += 1; c = `${letra}${String(n).padStart(3, '0')}`; } while (usados.has(c)); usados.add(c); return { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: c, nombre: v.slice(2), activo: true }; });
      const { data, error } = await sb.from(tabla).insert(regs).select('*'); if (error) throw error;
      data.forEach((d) => { ids.set(`n:${d.nombre}`, d.id); lst.push(d); B[tabla === 'af_ubicaciones' ? 'ubicaciones' : 'responsables'].includes(d) || B[tabla === 'af_ubicaciones' ? 'ubicaciones' : 'responsables'].push(d); });
      return ids;
    }
    async function guardar() {
      const { n, c } = elegidos(); if (S.ocupado || (!n.length && !c.length)) return;
      S.error = ''; S.ocupado = 'Guardando…'; m.querySelector('.ai-pie').innerHTML = pie();
      let imp = null, ruta = null, aviso = '', malos = 0;
      try {
        const idU = await crearCat('af_ubicaciones', 'U', uActivas, nuevosCat('ub', n)), idR = await crearCat('af_responsables', 'R', rActivos, nuevosCat('rs', n));
        S.filas.forEach((x) => { if (idU.has(x.ub)) x.ub = String(idU.get(x.ub)); if (idR.has(x.rs)) x.rs = String(idR.get(x.rs)); });
        // Respaldo del archivo: si falta el script 604 los activos se guardan igual, sin el adjunto.
        try {
          const tipo = L.tipoArchivo(S.file); ruta = `${ctx.sel.org}/${ctx.sel.loc}/${Date.now()}.${L.ext(S.file)}`;
          const up = await sb.storage.from(BUCKET).upload(ruta, new Blob([S.file], { type: tipo }), { contentType: tipo, upsert: false }); if (up.error) { ruta = null; throw up.error; }
          const r = await sb.from('af_importaciones').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, archivo_nombre: S.file.name.slice(0, 200), archivo_ruta: ruta, saldo_fecha: S.saldo || null, nuevos: n.length, completados: c.length, costo_total: r2(sum(n.map((x) => x.costo))) }).select('id').single(); if (r.error) throw r.error;
          imp = r.data.id;
        } catch (e) { if (ruta) await sb.storage.from(BUCKET).remove([ruta]); ruta = null; aviso = `. El archivo no quedó adjunto: ${sinScript(e) ? FALTA : errorTxt(e)}`; }
        if (n.length) {
          codigos(n);
          const conBarras = B.activos.some((a) => 'codigo_barras' in a) || n.some((x) => x.codigo_barras);
          const regs = n.map((x) => {
            const t = B.tipo(Number(x.tipo_id)), vida = x.vida || t.vida_util_meses, u = (s) => String(s || '').trim().toUpperCase() || null;
            return { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: x.nuevoCod, tipo_id: t.id, descripcion: u(x.descripcion), marca: u(x.marca), modelo: u(x.modelo), serie: u(x.serie), placa: u(x.placa), color: u(x.color), ubicacion_id: Number(ubDe(x)), responsable_id: Number(rsDe(x)), estado: /BODEGA/.test(x.estado_txt || '') ? 'EN BODEGA' : /REPARA/.test(x.estado_txt || '') ? 'EN REPARACIÓN' : 'EN USO',
              fecha_compra: x.fecha, fecha_inicio_uso: x.fecha_uso && x.fecha_uso >= x.fecha ? x.fecha_uso : x.fecha, proveedor_nit: u(x.nit), proveedor_nombre: u(x.proveedor), factura_serie: u(x.factura_serie), factura_numero: u(x.factura), costo: r2(x.costo), iva: r2(x.ivaC), gastos_adicionales: 0, valor_residual: residual(x, t),
              metodo_codigo: t.metodo_codigo, pct_contable: vida === t.vida_util_meses ? num(t.pct_contable) : t.deprecia ? r2(1200 / vida) : 0, pct_fiscal: num(t.pct_fiscal), vida_util_meses: vida, deprecia: t.deprecia, inicio: t.inicio, saldo_inicial_fecha: x.d.fecha, dep_inicial_contable: x.d.c, dep_inicial_fiscal: x.d.f, meses_inicial: x.d.meses,
              observaciones: [x.observaciones, x.codigo && x.codigo !== x.nuevoCod ? `Código en el inventario importado: ${x.codigo}.` : null, `Importado de «${S.file.name}» (renglón ${x.fila}).`].filter(Boolean).join(' '), ...(conBarras ? { codigo_barras: u(x.codigo_barras) } : {}), ...(imp ? { importacion_id: imp } : {}) };
          });
          // Un solo insert: se guardan todos o ninguno.
          const r = await sb.from('af_activos').insert(regs).select('id, codigo'); if (r.error) throw r.error;
        }
        malos = 0;
        for (const x of c) { const reg = {}; x.completa.forEach(([k, , o]) => { reg[k] = String(x[o || k]).toUpperCase(); }); const r = await sb.from('af_activos').update(reg).eq('id', x.ya.id); if (r.error) malos += 1; }
        if (malos) aviso += `. No se completaron ${malos} activo(s)`;
      } catch (e) {
        if (imp) await sb.from('af_importaciones').delete().eq('id', imp); if (ruta) await sb.storage.from(BUCKET).remove([ruta]);
        S.ocupado = ''; S.error = `No se guardó ningún activo: ${/duplicate|unique/i.test(e.message || '') ? 'alguien dio de alta un activo con el mismo código o serie; cierra, vuelve a abrir la importación e inténtalo otra vez.' : errorTxt(e)}`; return refrescar();
      }
      S.ocupado = ''; cerrar(); window.FIN.aviso([n.length && `${n.length} activo(s) dados de alta`, c.length && `${c.length - malos} activo(s) completados`].filter(Boolean).join(' y ') + aviso); listo();
    }

    // ---------- Eventos ----------
    const tecla = (e) => { if (e.key === 'Escape' && !S.ocupado) intentar(); };
    const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); };
    const intentar = () => { if (S.ocupado) return; if (S.paso === 'tabla' && S.filas.some((x) => x.tocado) && !confirm('¿Cerrar sin guardar? Se pierden las correcciones que hiciste.')) return; cerrar(); };
    m.addEventListener('change', (e) => {
      const t = e.target; if (t.matches('[data-ai-archivo]')) return leer(t.files[0]);
      if (t.matches('[data-ai-todos]')) { visibles().filter(puede).forEach((x) => { x.on = t.checked; }); return refrescar(); }
      if ((t.dataset.col || t.name === 'hoja') && S.filas.some((x) => x.tocado) && !confirm('Se vuelve a leer el archivo y se pierden las correcciones que hiciste. ¿Continuar?')) return refrescar();
      if (t.dataset.col) { const v = t.value === '' ? null : Number(t.value); S.col = { ...S.col }; if (v == null) delete S.col[t.dataset.col]; else S.col[t.dataset.col] = v; S.cols = true; interpretar(); return refrescar(); }
      const tr = t.closest('tr[data-i]');
      if (tr) {
        const x = S.filas[Number(tr.dataset.i)], k = t.name;
        if (k === 'on') { x.on = t.checked; tr.classList.toggle('ai-off', !x.on); m.querySelector('.ai-pie').innerHTML = pie(); return; }
        x.tocado = true;
        if (k === 'costo') { x.costo = L.numero(t.value); x.valor = x.costo == null ? null : S.conIva ? x.costo * 1.12 : x.costo; if (S.conIva) x.ivaC = r2(num(x.costo) * 0.12); }
        else if (k === 'dep') x.dep = L.numero(t.value); else if (k === 'vida') x.vida = Math.round(num(t.value)) || null;
        else if (k === 'fecha') { x.fecha = t.value || null; x.fecha_txt = null; if (x.fecha_uso && x.fecha_uso < x.fecha) x.fecha_uso = null; }
        else if (k === 'tipo_id') { x.tipo_id = Number(t.value) || null; x.tipo_sugerido = false; } else if (k === 'ub' || k === 'rs') x[k] = t.value; else x[k] = t.value.trim().toUpperCase() || null;
        return actualizar(x);
      }
      if (t.name === 'hoja') { S.hoja = Number(t.value); S.col = null; S.saldo = ''; S.conIva = L.interpretar(S.lec.hojas[S.hoja], B.tipos).conIva; interpretar(); }
      else if (t.name === 'ubi') { S.ubi = t.value; revisar(false); } else if (t.name === 'res') { S.res = t.value; revisar(false); } else if (t.name === 'saldo') { S.saldo = t.value; revisar(false); }
      else if (t.name === 'conIva') { S.conIva = !!t.value; S.filas.forEach(costear); revisar(false); }
      else if (t.name === 'existentes') { S.existentes = t.value; S.filas.forEach((x) => { if (x.est === 'YA') x.on = puede(x); }); } else return;
      refrescar();
    });
    m.addEventListener('click', async (e) => {
      if (e.target === m) return intentar();
      const v = e.target.closest('[data-ver-est]'); if (v) { S.ver = v.dataset.verEst; return pintar(); }
      const p = e.target.closest('[data-previa]'); if (p) { const w = window.open('', '_blank'), r = await sb.storage.from(BUCKET).createSignedUrl(p.dataset.previa, 600); if (r.error || !r.data?.signedUrl) { w?.close(); return window.FIN.aviso('No se pudo abrir el archivo'); } if (w) w.location = r.data.signedUrl; return; }
      const b = e.target.closest('[data-ai]')?.dataset.ai;
      if (b === 'cerrar') intentar(); else if (b === 'guardar') guardar(); else if (b === 'cols') { S.cols = !S.cols; refrescar(); } else if (b === 'otro' && !S.ocupado) { S.paso = 'archivo'; S.error = ''; pintar(); }
    });
    ['dragover', 'dragleave', 'drop'].forEach((ev) => m.addEventListener(ev, (e) => { e.preventDefault(); const z = m.querySelector('.ai-soltar'); z?.classList.toggle('sobre', ev === 'dragover' && z.contains(e.target)); if (ev === 'drop' && S.paso === 'archivo') leer(e.dataTransfer.files[0]); }));
    document.addEventListener('keydown', tecla); pintar(); document.body.appendChild(m); m.querySelector('[data-ai-archivo]').focus();
    sb.from('af_importaciones').select('*').eq('localidad_id', ctx.sel.loc).order('id', { ascending: false }).limit(5).then((r) => { S.previas = r.error ? [] : r.data || []; if (S.paso === 'archivo' && !S.ocupado && S.previas.length) pintar(); });
  }
  window.AF_IMPORTAR = { abrir };
})();
