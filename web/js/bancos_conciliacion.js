// Caja y Bancos · Bancos · Conciliación bancaria, por empresa (organización y localidad), con el
// diseño de los depósitos:
//   Parámetros: empresa, año y mes.
//   Encabezado: banco y cuenta bancaria (se elige aquí), período, saldo según el banco (se digita)
//   y su valor en quetzales, control (estado, usuario, cierre, imagen del estado de cuenta) y los
//   saldos de la conciliación (contable, diferencia, sistema, conciliados, en circulación).
//   Pestañas: movimientos del mes para marcarlos conciliados, resumen del mes, detalle de
//   diferencias y las cuentas de la empresa con el estado de su conciliación.
//   Una conciliación guardada abre en consulta: «Modificar» la habilita; «Cerrar» la bloquea
//   hasta «Reversar cierre».
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir, adjunto, pestanas: barraPestanas, activarPestana } = window.BANCOS;
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const TIPOS = { DEPOSITO: 'Depósito', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito', CHEQUE: 'Cheque' };
  // Documentos que salen de la cuenta.
  const egreso = (m) => m.tipo === 'NOTA_DEBITO' || m.tipo === 'CHEQUE';
  const IMAGEN = { que: 'del estado de cuenta', ayuda: 'Estado de cuenta del banco del mes (imagen o PDF, hasta 10 MB)' };

  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS['conciliacion-bancaria'] = function (cont) {
    // Opción A: arriba las cuentas del mes en tarjetas; debajo la conciliación como una ecuación
    // (según banco ± en circulación = ajustado, frente al contable) con el control a la derecha, y
    // los movimientos con filtros (del mes, en circulación, conciliados, todos; tipo y búsqueda).
    const ctx = montar(cont, { titulo: 'Conciliación bancaria', icono: 'ti-scale', clase: 'bk-movimientos bk-conc bc-a' });
    const fm = { vista: 'CIRCULACION', tipo: '', buscar: '' };
    const PASO = 300;           // filas de movimientos que se pintan a la vez («Ver más» agrega otras)
    let limite = PASO;
    const { sb } = ctx;
    const [a0, m0] = fmt.hoy().split('-').map(Number);
    const f = { anio: a0, mes: m0 };
    let cuentas = [];
    let concs = {};         // conciliación del mes por cuenta bancaria
    let actual = null;      // cuenta bancaria elegida
    let conc = null;        // conciliación de la cuenta y el mes
    let movs = [];          // movimientos de la cuenta en el mes y anteriores sin conciliar
    let difs = [];          // { descripcion, valor_real, valor_conta }
    let saldoContable = 0;
    let saldoSistema = 0;
    let pestana = 'MOVIMIENTOS';
    let modificando = false;
    let imagenNueva = null;
    let quitarImagen = false;

    const finMes = () => new Date(Date.UTC(f.anio, f.mes, 0)).toISOString().slice(0, 10);
    const iniMes = () => `${f.anio}-${String(f.mes).padStart(2, '0')}-01`;
    const tc = (cb) => ctx.moneda(cb.moneda_id)?.cambio || 1;
    const local = (cb) => ctx.moneda(cb.moneda_id)?.iso === 'GTQ';
    const cerrada = () => conc?.estado === 'CERRADA';
    const editable = () => ctx.admin && !cerrada() && (!conc || modificando);
    const empresa = () => { const l = ctx.localidad(ctx.sel.loc); return l ? `${l.codigo} · ${l.nombre_comercial}` : ''; };
    const imagen = (extra = {}) => ({ nuevo: imagenNueva, ruta: conc?.comprobante_ruta, nombre: conc?.comprobante_nombre, tipo: conc?.comprobante_tipo, quitar: quitarImagen, ...IMAGEN, ...extra });
    const dato = (etq, val) => `<div class="bm-dato"><dt>${etq}</dt><dd>${val || '<span class="tk-tenue">—</span>'}</dd></div>`;

    function pintarFiltros() {
      const anios = []; for (let a = a0 + 1; a >= a0 - 6; a--) anios.push(a);
      ctx.filtros(`
        <label class="campo"><span>Año</span><select name="anio">${anios.map((a) => `<option ${f.anio === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label class="campo"><span>Mes</span><select name="mes">${MESES.map((n, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${String(i + 1).padStart(2, '0')} · ${n}</option>`).join('')}</select></label>`);
    }

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      pintarFiltros();
      await consultar();
    }

    async function consultar() {
      cuentas = await ctx.cuentasBancarias();
      concs = {};
      if (cuentas.length) {
        const { data } = await sb.from('conciliaciones').select('*').in('cuenta_bancaria_id', cuentas.map((c) => c.id)).eq('anio', f.anio).eq('mes', f.mes);
        (data || []).forEach((c) => { concs[c.cuenta_bancaria_id] = c; });
      }
      if (!actual || !cuentas.some((c) => c.id === actual.id)) actual = cuentas.find((c) => concs[c.id]) || cuentas[0] || null;
      else actual = cuentas.find((c) => c.id === actual.id);
      pintarMaestro();
      await abrir(actual, modificando);
    }

    // Cuentas de la empresa en el panel de la izquierda, con el estado de su conciliación del mes. Todas caben sin
    // desplazarse: las filas se reparten el alto y, con más de 16 cuentas, cada una ocupa una sola línea.
    function pintarMaestro() {
      const cerradas = Object.values(concs).filter((c) => c.estado === 'CERRADA').length;
      const abiertas = Object.values(concs).length - cerradas;
      const res = (cls, n, t) => `<span class="bcl-res ${cls}"><i class="bcl-punto" aria-hidden="true"></i><b>${n}</b> ${t}</span>`;
      ctx.pMae.innerHTML = `
        <div class="bcl">
          <div class="bcl-cab"><h2>Cuentas <b>${cuentas.length}</b></h2><small>${MESES[f.mes - 1]} ${f.anio}</small></div>
          <div class="bcl-resumen">${res('sin', cuentas.length - cerradas - abiertas, 'sin generar')}${res('abierta', abiertas, 'abiertas')}${res('cerrada', cerradas, 'cerradas')}</div>
          <div class="bcl-lista ${cuentas.length > 16 ? 'densa' : ''}" role="list">
            ${cuentas.map((c) => {
              const k = concs[c.id], b = ctx.banco(c.banco_id), mon = ctx.moneda(c.moneda_id);
              const est = !k ? 'Sin generar' : k.estado === 'CERRADA' ? 'Cerrada' : 'Abierta';
              return `<button type="button" role="listitem" class="bcl-fila ${actual && actual.id === c.id ? 'actual' : ''} ${!k ? 'sin' : k.estado === 'CERRADA' ? 'cerrada' : 'abierta'}" data-cuenta="${c.id}" title="${esc(`${b?.nombre || ''} · ${c.numero} · ${c.nombre}`)}">
                <i class="bcl-punto" aria-hidden="true"></i>
                <span class="bcl-txt"><b>${esc(c.numero)}</b><small>${esc(b?.siglas || b?.nombre || '')}${mon && mon.iso !== 'GTQ' ? ` · ${esc(mon.simbolo || mon.iso)}` : ''} · ${esc(c.nombre)}</small></span>
                <span class="bcl-est">${est}${k?.origen_anterior ? '<small>Sistema anterior</small>' : ''}</span>
              </button>`;
            }).join('') || '<p class="tk-vacio">La empresa no tiene cuentas bancarias: créalas en Bancos · Cuentas bancarias.</p>'}
          </div>
        </div>`;
    }

    // Movimientos según el filtro: del mes, en circulación (sin conciliar, de cualquier fecha), conciliados o todos.
    const delMes = (m) => m.fecha >= iniMes();
    const vistas = () => ({
      CIRCULACION: movs.filter((m) => !m.conciliado),
      MES: movs.filter(delMes),
      CONCILIADOS: movs.filter((m) => m.conciliado),
      TODOS: movs
    });
    // Qué conciliar: emitidos en el mes, conciliados o en circulación, por tipo de documento.
    const CATEGORIAS = [
      ['Emitidos en el mes', [['MES:DEPOSITO', 'Depósitos emitidos'], ['MES:NOTA_CREDITO', 'Notas de crédito'], ['MES:NOTA_DEBITO', 'Notas de débito'], ['MES:CHEQUE', 'Cheques emitidos']]],
      ['Estado', [['CONC', 'Conciliados']]],
      ['En circulación', [['CIRC:DEPOSITO', 'Depósitos en circulación'], ['CIRC:NOTA_CREDITO', 'Notas de crédito en circulación'], ['CIRC:NOTA_DEBITO', 'Notas de débito en circulación'], ['CIRC:CHEQUE', 'Cheques en circulación']]],
      ['Por tipo (cualquier estado)', [['TIPO:DEPOSITO', 'Todos los depósitos'], ['TIPO:NOTA_CREDITO', 'Todas las notas de crédito'], ['TIPO:NOTA_DEBITO', 'Todas las notas de débito'], ['TIPO:CHEQUE', 'Todos los cheques']]]
    ];
    const enCategoria = (m, cat) => {
      if (!cat) return true;
      if (cat === 'CONC') return m.conciliado;
      const [g, t] = cat.split(':');
      if (m.tipo !== t) return false;
      return g === 'MES' ? delMes(m) : g === 'CIRC' ? !m.conciliado : true;
    };
    const filtrados = () => {
      const q = fm.buscar.trim().toLowerCase();
      return vistas()[fm.vista].filter((m) => enCategoria(m, fm.tipo)
        && (!q || [m.numero_documento, m.folio, m.tercero_nombre, m.deposito_por, m.descripcion, fmt.fechaDia(m.fecha)].some((v) => String(v || '').toLowerCase().includes(q))));
    };
    function pintarMovs() {
      const caja = ctx.pDet.querySelector('[data-movs]');
      if (!caja) return;
      const ed = editable();
      const ls = filtrados();
      const vis = ls.slice(0, limite);
      caja.innerHTML = `<table><thead><tr><th class="bca-ck" title="Marca los movimientos que aparecen en el estado de cuenta">Conciliado</th><th>Tipo</th><th class="num">Folio</th><th>Documento</th><th>Fecha</th><th>Cliente / proveedor · descripción</th><th class="num">Valor</th><th class="num">Valor Q</th></tr></thead>
        <tbody>${vis.map((m) => `<tr class="bcd-abre ${!delMes(m) ? 'bc-anterior' : ''} ${m.conciliado ? 'bca-conc' : ''}" data-mov="${m.id}"><td class="bca-ck"><input type="checkbox" data-conciliar="${m.id}" ${m.conciliado ? 'checked' : ''} ${ed ? '' : 'disabled'} aria-label="Conciliado"></td>
          <td><button type="button" class="bcd-mas" title="Ver el detalle" aria-label="Ver el detalle">${flecha}</button><span class="bca-tipo bca-${m.tipo}">${esc(TIPOS[m.tipo])}</span></td><td class="num">${m.folio}</td><td>${esc(m.numero_documento || '')}</td><td>${esc(fmt.fechaDia(m.fecha))}${!delMes(m) ? ' <small class="bca-ant">anterior</small>' : ''}</td>
          <td class="bca-quien" title="${esc(m.descripcion || '')}"><b>${esc(m.tercero_nombre || m.deposito_por || '—')}</b><small>${esc(m.descripcion || '')}</small>${window.BOLETAS?.marca(m.id) || ''}</td>
          <td class="num ${egreso(m) ? 'pc-rojo' : ''}">${egreso(m) ? '−' : ''}${fmt.monto(m.valor_cuenta)}</td><td class="num">${fmt.monto(m.valor_ml)}</td></tr>`).join('')
          || `<tr><td colspan="8" class="tk-vacio">${movs.length ? 'No hay movimientos con este filtro.' : 'Sin movimientos en el mes ni en circulación.'}</td></tr>`}</tbody></table>
        ${ls.length > vis.length ? `<p class="bca-mas">Mostrando ${vis.length.toLocaleString('es-GT')} de ${ls.length.toLocaleString('es-GT')} · <button type="button" class="rp-enlace" data-ver-mas>Ver ${Math.min(PASO, ls.length - vis.length)} más</button> · usa la búsqueda o el tipo para encontrarlos</p>` : ''}`;
      const n = ctx.pDet.querySelector('[data-movs-n]');
      if (n) n.textContent = `${ls.length.toLocaleString('es-GT')} · Q ${fmt.monto(ls.reduce((s, m) => s + (egreso(m) ? -1 : 1) * Number(m.valor_ml), 0))}`;
    }

    async function abrir(cb, editar = false) {
      if (det) cerrarDetalle();
      actual = cb;
      conc = cb ? concs[cb.id] || null : null;
      modificando = !!conc && editar && ctx.admin && !cerrada();
      imagenNueva = null;
      quitarImagen = false;
      movs = []; difs = []; saldoContable = 0; saldoSistema = 0;
      limite = PASO;
      if (cb) {
        ctx.pDet.innerHTML = ctx.vacio('Cargando la conciliación…', 'ti-loader-2');
        // Movimientos del mes y los de meses anteriores que siguen sin conciliar (en circulación), por
        // páginas de 1,000 (el servidor devuelve como máximo 1,000 filas por consulta).
        const todos = async () => {
          const lista = [];
          for (let p = 0; p < 30000; p += 1000) {
            const { data, error } = await sb.from('movimientos_bancarios').select('*').eq('cuenta_bancaria_id', cb.id).eq('estado', 'ACTIVO').lte('fecha', finMes())
              .or(`fecha.gte.${iniMes()},conciliado.eq.false`).order('fecha').order('folio').order('id').range(p, p + 999);
            if (error) break;
            lista.push(...(data || []));
            if ((data || []).length < 1000) break;
          }
          return lista;
        };
        const [m, d, sc, ss] = await Promise.all([
          todos(),
          conc ? sb.from('conciliacion_diferencias').select('*').eq('conciliacion_id', conc.id).order('id') : { data: [] },
          sb.rpc('saldo_contable_cuenta_bancaria', { p_cuenta: cb.id, p_anio: f.anio, p_mes: f.mes }),
          sb.rpc('saldo_cuenta_bancaria', { p_cuenta: cb.id, p_hasta: finMes() })
        ]);
        if (actual !== cb) return;
        movs = m;
        difs = (d.data || []).map((x) => ({ descripcion: x.descripcion, valor_real: Number(x.valor_real), valor_conta: Number(x.valor_conta) }));
        saldoContable = Number(sc.data || 0);
        saldoSistema = Number(ss.data || 0);
      }
      pintarDetalle();
      ctx.pMae.querySelectorAll('[data-cuenta]').forEach((x) => x.classList.toggle('actual', !!cb && x.dataset.cuenta === String(cb.id)));
    }

    // Resumen por tipo: emitidos en el mes, conciliados y en circulación.
    function resumen() {
      const delMes = movs.filter((m) => m.fecha >= iniMes());
      const fila = (txt, ls, k) => ({ txt, k, n: ls.length, q: ls.reduce((s, m) => s + Number(m.valor_ml), 0), ml: ls.reduce((s, m) => s + Number(m.valor_cuenta), 0) });
      return [
        fila('Depósitos emitidos', delMes.filter((m) => m.tipo === 'DEPOSITO'), 'MES:DEPOSITO'),
        fila('Notas de crédito', delMes.filter((m) => m.tipo === 'NOTA_CREDITO'), 'MES:NOTA_CREDITO'),
        fila('Notas de débito', delMes.filter((m) => m.tipo === 'NOTA_DEBITO'), 'MES:NOTA_DEBITO'),
        fila('Cheques emitidos', delMes.filter((m) => m.tipo === 'CHEQUE'), 'MES:CHEQUE'),
        fila('Conciliados', movs.filter((m) => m.conciliado), 'CONC'),
        fila('Depósitos en circulación', movs.filter((m) => !m.conciliado && m.tipo === 'DEPOSITO'), 'CIRC:DEPOSITO'),
        fila('Notas de crédito en circulación', movs.filter((m) => !m.conciliado && m.tipo === 'NOTA_CREDITO'), 'CIRC:NOTA_CREDITO'),
        fila('Notas de débito en circulación', movs.filter((m) => !m.conciliado && m.tipo === 'NOTA_DEBITO'), 'CIRC:NOTA_DEBITO'),
        fila('Cheques en circulación', movs.filter((m) => !m.conciliado && m.tipo === 'CHEQUE'), 'CIRC:CHEQUE')
      ];
    }

    // ---------- Detalle de cada valor: del total a los documentos que lo suman, y de cada documento a lo que lo integra ----------
    let det = null;             // ventana abierta: { titulo, ls | partidas, limite }
    const DET_FILAS = 300;
    const pid = (p) => `${String(p.mes).padStart(2, '0')}-${p.numero}`;
    const abreDet = (clave, txt, cuerpo) => `role="button" tabindex="0" data-det="${clave}" title="${txt}"${cuerpo || ''}`;
    function cerrarDetalle() { const foco = det?.foco; det = null; cont.querySelector('.bcd-velo')?.remove(); foco?.isConnected && foco.focus(); }
    function ventana(titulo, sub, cuerpo) {
      let velo = cont.querySelector('.bcd-velo');
      if (!velo) { velo = document.createElement('div'); velo.className = 'modal-velo bcd-velo'; cont.appendChild(velo); }
      velo.innerHTML = `<div class="modal bcd" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
        <header class="modal-cab"><div class="modal-titulo"><h2>${esc(titulo)}</h2><small>${esc(sub)}</small></div><button type="button" class="icono-boton" data-cerrar-det aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="bcd-cuerpo pc-lineas">${cuerpo}</div></div>`;
      velo.querySelector('[data-cerrar-det]').focus();
    }
    const subtitulo = () => `${ctx.nombreCuentaBancaria(actual)} · ${MESES[f.mes - 1]} ${f.anio}`;
    const flecha = '<i class="ti ti-chevron-right bcd-fl" aria-hidden="true"></i>';
    async function verDetalle(clave, foco) {
      if (!actual) return;
      const cb = actual, ing = (m) => !egreso(m), v = ctx.pDet.querySelector('.bc-form');
      if (clave === 'AJUSTADO') {
        const sb0 = fmt.redondear(fmt.redondear(v.elements.saldo_banco.value) * tc(cb)), circ = (t) => movs.filter((m) => !m.conciliado && m.tipo === t).reduce((s, m) => s + Number(m.valor_ml), 0);
        const p = [['Depósitos en circulación', 'CIRC:DEPOSITO', 1], ['Notas de crédito en circulación', 'CIRC:NOTA_CREDITO', 1], ['Cheques en circulación', 'CIRC:CHEQUE', -1], ['Notas de débito en circulación', 'CIRC:NOTA_DEBITO', -1]].map(([x, k, s]) => [x, k, s * circ(k.slice(5))]);
        const aj = fmt.redondear(sb0 + p.reduce((s, x) => s + x[2], 0));
        const fila = (x, n, k, cl) => `<tr class="${k ? 'bcd-abre' : ''} ${cl || ''}" ${k ? abreDet(k, 'Ver el detalle') : ''}><td>${k ? flecha : ''}${x}</td><td class="num ${n < 0 ? 'pc-rojo' : ''}">${fmt.monto(n)}</td></tr>`;
        det = { foco };
        return ventana('Integración del saldo ajustado', subtitulo(), `<table><thead><tr><th>Concepto</th><th class="num">Valor Q</th></tr></thead><tbody>${fila('Saldo según banco', sb0)}${p.map(([x, k, n]) => fila(x, n, n ? k : '')).join('')}${fila('Saldo ajustado', aj, '', 'bcd-total')}${fila('Saldo contable', saldoContable, 'CONTABLE')}${fila('Diferencia', fmt.redondear(aj - saldoContable), '', 'bcd-total')}</tbody></table>`);
      }
      if (clave === 'CONTABLE') {
        const este = det = { foco };
        ventana('Integración del saldo contable', subtitulo(), ctx.vacio('Cargando el detalle…', 'ti-loader-2'));
        if (!cb.cuenta_id) return ventana('Integración del saldo contable', subtitulo(), ctx.vacio('La cuenta bancaria no tiene cuenta contable asignada: asígnala en Bancos · Cuentas bancarias.', 'ti-alert-triangle'));
        // Primero las líneas de la cuenta y luego sus partidas: el filtro sobre las dos tablas juntas se cancelaba por tiempo.
        let { data, error } = await window.UI.todo(sb.from('partida_lineas').select('id, partida_id, concepto, debe, haber').eq('cuenta_id', cb.cuenta_id).order('id'));
        if (!error) {
          const ids = [...new Set((data || []).map((l) => l.partida_id))], ps = new Map();
          for (let i = 0; i < ids.length && !error && det === este; i += 200) { const r = await sb.from('partidas').select('id, anio, mes, numero, fecha, descripcion, cierre_ejercicio').in('id', ids.slice(i, i + 200)).eq('estado', 'VIGENTE'); error = r.error; (r.data || []).forEach((x) => ps.set(x.id, x)); }
          data = (data || []).map((l) => ({ ...l, partidas: ps.get(l.partida_id) }));
        }
        if (det !== este || actual !== cb) return;
        if (error) return ventana('Integración del saldo contable', subtitulo(), ctx.vacio(esc(window.UI.traducirError(error)), 'ti-alert-triangle'));
        // Mismas partidas que suma el saldo contable: vigentes, hasta el mes, sin las de cierre del ejercicio.
        const ls = (data || []).filter((l) => l.partidas && !['PCE', 'PA'].includes(l.partidas.cierre_ejercicio || '') && (l.partidas.anio < f.anio || l.partidas.mes <= f.mes));
        const mes = ls.filter((l) => l.partidas.anio === f.anio && l.partidas.mes === f.mes).sort((a, b) => a.partidas.numero - b.partidas.numero || a.id - b.id);
        const suma = (x) => x.reduce((s, l) => s + Number(l.debe) - Number(l.haber), 0);
        Object.assign(det, { partidas: mes, anterior: fmt.redondear(suma(ls) - suma(mes)), limite: DET_FILAS });
        return pintarVentana();
      }
      const ls = clave === 'INGRESOS' ? movs.filter((m) => !m.conciliado && ing(m)) : clave === 'EGRESOS' ? movs.filter((m) => !m.conciliado && egreso(m)) : movs.filter((m) => enCategoria(m, clave));
      const titulo = clave === 'INGRESOS' ? 'Ingresos en circulación' : clave === 'EGRESOS' ? 'Egresos en circulación' : CATEGORIAS.flatMap((g) => g[1]).find((x) => x[0] === clave)?.[1] || 'Detalle';
      det = { titulo, ls, limite: DET_FILAS, foco };
      pintarVentana();
    }
    function pintarVentana() {
      const mas = (n) => n > det.limite ? `<p class="bca-mas"><button type="button" class="rp-enlace" data-det-mas>Ver más</button></p>` : '';
      if (det.partidas) {
        const l = det.partidas, D = l.reduce((s, x) => s + Number(x.debe), 0), H = l.reduce((s, x) => s + Number(x.haber), 0); let saldo = det.anterior;
        const filas = l.map((x) => { saldo += Number(x.debe) - Number(x.haber); return `<tr class="bcd-abre" role="button" tabindex="0" data-partida="${x.partidas.id}" title="Ver el detalle"><td>${flecha}${pid(x.partidas)}</td><td>${esc(fmt.fechaDia(x.partidas.fecha))}</td><td class="bca-quien"><b>${esc(x.concepto || x.partidas.descripcion || '—')}</b>${x.concepto ? `<small>${esc(x.partidas.descripcion || '')}</small>` : ''}</td><td class="num">${fmt.monto(x.debe)}</td><td class="num">${fmt.monto(x.haber)}</td><td class="num">${fmt.monto(saldo)}</td></tr>`; });
        const fin = fmt.redondear(det.anterior + D - H);
        return ventana('Integración del saldo contable', subtitulo(), `<table><thead><tr><th>Partida</th><th>Fecha</th><th>Concepto</th><th class="num">Debe</th><th class="num">Haber</th><th class="num">Saldo Q</th></tr></thead><tbody><tr class="bcd-total"><td colspan="5">Saldo de los meses anteriores</td><td class="num">${fmt.monto(det.anterior)}</td></tr>
          ${filas.slice(0, det.limite).join('') || '<tr><td colspan="6" class="tk-vacio">La cuenta contable no tiene partidas en el mes.</td></tr>'}</tbody><tfoot><tr class="bcd-total"><td colspan="3">Total</td><td class="num">${fmt.monto(D)}</td><td class="num">${fmt.monto(H)}</td><td class="num">${fmt.monto(fin)}</td></tr></tfoot></table>${mas(l.length)}${Math.abs(fin - saldoContable) > 0.005 ? '<p class="bca-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> El detalle no suma el saldo contable: puede haber partidas que tu usuario no puede ver.</p>' : ''}`);
      }
      const { ls } = det, s = (c) => ls.reduce((t, m) => t + Number(m[c]), 0);
      ventana(det.titulo, subtitulo(), ls.length ? `<table><thead><tr><th>Tipo</th><th>Folio</th><th>Documento</th><th>Fecha</th><th>Cliente / proveedor · descripción</th><th class="num">Valor Q</th><th class="num">En la cuenta ${esc(ctx.moneda(actual.moneda_id)?.simbolo || '')}</th></tr></thead>
        <tbody>${ls.slice(0, det.limite).map((m) => `<tr class="bcd-abre" role="button" tabindex="0" data-mov="${m.id}" title="Ver el detalle"><td>${flecha}${esc(TIPOS[m.tipo])}</td><td>${m.folio}</td><td>${esc(m.numero_documento || '')}</td><td>${esc(fmt.fechaDia(m.fecha))}</td><td class="bca-quien"><b>${esc(m.tercero_nombre || m.deposito_por || '—')}</b><small>${esc(m.descripcion || '')}</small></td><td class="num">${fmt.monto(m.valor_ml)}</td><td class="num">${fmt.monto(m.valor_cuenta)}</td></tr>`).join('')}</tbody>
        <tfoot><tr class="bcd-total"><td colspan="5">Total</td><td class="num">${fmt.monto(s('valor_ml'))}</td><td class="num">${fmt.monto(s('valor_cuenta'))}</td></tr></tfoot></table>${mas(ls.length)}` : ctx.vacio('No hay documentos que integren este valor.', 'ti-list-search'));
    }
    const tablaContable = (ls) => `<h4>Detalle contable</h4><table><thead><tr><th>Cuenta</th><th>Nombre</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody>${ls.map((x) => `<tr><td>${esc(x.cuentas?.codigo || '')}</td><td>${esc(x.cuentas?.nombre || '')}</td><td class="num">${fmt.monto(x.debe)}</td><td class="num">${fmt.monto(x.haber)}</td></tr>`).join('')}</tbody></table>`;
    const lineasPartida = (id) => window.UI.todo(sb.from('partida_lineas').select('id, linea, debe, haber, cuentas(codigo, nombre)').eq('partida_id', id).order('linea').order('id'));
    async function integra(m) {
      const [a, b, g] = await Promise.all([sb.from('movimiento_documentos').select('*').eq('movimiento_id', m.id).order('id'), sb.from('movimiento_lineas').select('linea, debe, haber, cuentas(codigo, nombre)').eq('movimiento_id', m.id).order('linea'), ctx.ligados(m.id)]);
      let ctas = b.data || [];
      if (!ctas.length && m.partida_id) ctas = (await lineasPartida(m.partida_id)).data || [];
      const docs = [...g.compras.map((x) => ['Compra', `${x.compras.numero} · ${x.compras.serie ? `${x.compras.serie}-` : ''}${x.compras.documento || ''}`, x.compras.fecha_documento, x.compras.proveedor_nombre, x.valor]),
        ...g.cajas.map((x) => ['Caja chica', x.doc, x.fecha, x.nombre, x.valor]), ...g.recibos.map((x) => ['Recibo', x.doc, x.fecha, x.nombre, x.valor]),
        ...(a.data || []).filter((x) => !x.compra_id || !g.compras.some((c) => c.compras.id === x.compra_id)).map((x) => ['Documento', [x.serie, x.numero].filter(Boolean).join('-'), x.fecha, x.nombre || x.tercero, Number(x.abono) || x.valor])];
      if (!docs.length && !ctas.length) return '<p class="tk-vacio">Este documento no tiene detalle contable ni documentos ligados.</p>';
      return (docs.length ? `<h4>Documentos que lo integran</h4><table><thead><tr><th>Tipo</th><th>Documento</th><th>Fecha</th><th>Nombre</th><th class="num">Valor</th></tr></thead><tbody>${docs.map((x) => `<tr><td>${x[0]}</td><td>${esc(x[1] || '')}</td><td>${x[2] ? esc(fmt.fechaDia(x[2])) : ''}</td><td>${esc(x[3] || '')}</td><td class="num">${fmt.monto(x[4])}</td></tr>`).join('')}</tbody></table>` : '') + (ctas.length ? tablaContable(ctas) : '');
    }
    // Abre o cierra, debajo de la fila, lo que integra ese documento o partida.
    async function alternarFila(tr) {
      const sig = tr.nextElementSibling;
      if (sig?.classList.contains('bcd-sub')) { sig.remove(); tr.classList.remove('abierta'); tr.setAttribute('aria-expanded', 'false'); return; }
      const sub = document.createElement('tr'); sub.className = 'bcd-sub'; sub.innerHTML = `<td colspan="${tr.children.length}"><p class="tk-vacio">Cargando el detalle…</p></td>`;
      tr.after(sub); tr.classList.add('abierta'); tr.setAttribute('aria-expanded', 'true');
      let h;
      try {
        if (tr.dataset.partida) { const r = await lineasPartida(Number(tr.dataset.partida)); if (r.error) throw r.error; h = tablaContable(r.data || []); }
        else h = await integra(movs.find((m) => String(m.id) === tr.dataset.mov));
      } catch (e) { h = `<p class="tk-vacio">${esc(window.UI.traducirError(e))}</p>`; }
      sub.firstElementChild.innerHTML = h;
    }

    function pintarDetalle(valores) {
      const cb = actual;
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.'); return; }
      if (!cb) { ctx.pDet.innerHTML = ctx.vacio('La empresa no tiene cuentas bancarias: créalas en Bancos · Cuentas bancarias.'); return; }
      const ed = editable();
      const dis = ed ? '' : 'disabled';
      const puede = ctx.admin && conc && !cerrada() && !modificando;
      const t = tc(cb);
      const banco = ctx.banco(cb.banco_id);
      const mon = ctx.moneda(cb.moneda_id);
      const v = valores || { saldo_banco: conc ? Number(conc.saldo_banco) : saldoSistema, observaciones: conc?.observaciones || '', fecha: conc?.fecha || fmt.hoy() };
      const bancoQ = fmt.redondear(v.saldo_banco * t);
      const contaQ = saldoContable;
      const contaMl = local(cb) ? contaQ : fmt.redondear(contaQ / t);
      const conciliados = movs.filter((m) => m.conciliado).length;
      const res = resumen();
      const marca = !conc ? '<span class="pc-marca pendiente">Sin generar</span>' : cerrada() ? '<span class="pc-marca definitiva"><i class="ti ti-lock" aria-hidden="true"></i> Cerrada</span>' : '<span class="pc-marca aprobada">Abierta</span>';
      // Ecuación de la conciliación: según banco + ingresos en circulación − egresos en circulación = ajustado.
      const pend = movs.filter((m) => !m.conciliado);
      const ingCirc = pend.filter((m) => !egreso(m)).reduce((s, m) => s + Number(m.valor_ml), 0);
      const egrCirc = pend.filter(egreso).reduce((s, m) => s + Number(m.valor_ml), 0);
      const ajustado = fmt.redondear(bancoQ + ingCirc - egrCirc);
      const dif = fmt.redondear(ajustado - contaQ);
      const vs = vistas();
      const ant = conc?.origen_anterior;
      ctx.pDet.innerHTML = `
        <form class="tk-form ta-form bm-form bc-form bca-form" novalidate data-ing="${ingCirc}" data-egr="${egrCirc}">
          <header class="tk-titulo bm-titulo">
            <span class="tk-icono"><i class="ti ti-scale" aria-hidden="true"></i></span>
            <div class="tk-titulo-texto"><small>${esc(banco?.nombre || '')} · ${esc(empresa())}</small><h2>Conciliación ${esc(cb.numero)} · ${MESES[f.mes - 1]} ${f.anio}</h2></div>
            <div class="tk-marcas">${marca}${ant ? '<span class="pc-marca">Sistema anterior</span>' : ''}${modificando ? '<span class="pc-marca pendiente"><i class="ti ti-pencil" aria-hidden="true"></i> Modificando</span>' : ''}</div>
            <div class="tk-titulo-acciones">
              <span class="bca-reportes" role="group" aria-label="Reporte de la conciliación"><button type="button" class="boton secundario-sm bca-pdf" data-accion="imprimir" title="Reporte de la conciliación para imprimir o guardar en PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm cqc-excel bca-xls" data-accion="excel" title="Reporte en Excel (.xlsx) con el encabezado de la empresa"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button></span>
              ${ctx.admin && cerrada() ? '<button type="button" class="boton secundario-sm rp-peligro" data-accion="reversar"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar cierre</button>' : ''}
              ${puede ? '<button type="button" class="boton secundario-sm" data-accion="cerrar"><i class="ti ti-lock" aria-hidden="true"></i> Cerrar conciliación</button>' : ''}
              ${puede ? '<button type="button" class="boton primario-sm" data-accion="modificar"><i class="ti ti-pencil" aria-hidden="true"></i> Modificar</button>' : ''}
              ${modificando ? '<button type="button" class="boton secundario-sm" data-accion="cancelar"><i class="ti ti-x" aria-hidden="true"></i> Cancelar</button>' : ''}
              ${ed ? `<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${conc ? 'Guardar cambios' : 'Generar conciliación'}</button>` : ''}
            </div>
          </header>
          <p class="modal-error tk-error" role="alert"></p>

          <div class="bca-cabecera ${ed ? 'editando' : 'consulta'}">
            <section class="bca-ecuacion">
              <div class="bca-pasos">
                <label class="bca-banco"><span>Saldo según banco ${esc(mon?.simbolo || '')}</span><input type="number" step="0.01" name="saldo_banco" value="${v.saldo_banco}" ${dis}><small>${local(cb) ? 'Del estado de cuenta' : `<b data-banco-q>Q ${fmt.monto(bancoQ)}</b> al cambio ${t}`}</small></label>
                <i class="bca-op">+</i>
                <div class="bcd-valor" ${abreDet('INGRESOS', 'Ver el detalle')}><span>Ingresos en circulación</span><b>${fmt.monto(ingCirc)}</b><small>Depósitos y notas de crédito</small></div>
                <i class="bca-op">−</i>
                <div class="bcd-valor" ${abreDet('EGRESOS', 'Ver el detalle')}><span>Egresos en circulación</span><b>${fmt.monto(egrCirc)}</b><small>Cheques y notas de débito</small></div>
                <i class="bca-op">=</i>
                <div class="bca-ajustado bcd-valor" ${abreDet('AJUSTADO', 'Ver el detalle')}><span>Saldo ajustado</span><b data-ajustado>${fmt.monto(ajustado)}</b><small>Debe igualar al contable</small></div>
                <i class="bca-op">vs</i>
                <div class="bcd-valor" ${abreDet('CONTABLE', 'Ver el detalle')}><span>Contable Q</span><b>${fmt.monto(contaQ)}</b><small>${local(cb) ? 'Partidas hasta el mes' : `${esc(mon?.simbolo || '')} ${fmt.monto(contaMl)}`}</small></div>
              </div>
              <div class="bca-linea">
                <div class="bca-resultado ${dif ? 'descuadre' : 'cuadra'}" data-resultado title="Saldo en el sistema Q ${fmt.monto(saldoSistema)} · ${conciliados} de ${movs.length} movimientos conciliados">
                  <i class="ti ${dif ? 'ti-alert-triangle' : 'ti-circle-check'}" aria-hidden="true"></i>
                  <span data-dif-txt>${dif ? 'Diferencia' : 'Cuadra'}</span><b data-dif>Q ${fmt.monto(dif)}</b>
                  <small>Sistema Q ${fmt.monto(saldoSistema)} · ${conciliados.toLocaleString('es-GT')} de ${movs.length.toLocaleString('es-GT')} conciliados</small>
                </div>
                <label class="campo bca-fecha"><span>Fecha</span><input type="date" name="fecha" value="${esc(v.fecha)}" ${dis}></label>
                <label class="campo bca-obs"><span>Observaciones</span><input name="observaciones" value="${esc(v.observaciones || '')}" maxlength="500" placeholder="${ed ? 'Notas de la conciliación' : ''}" ${dis}></label>
              </div>
            </section>

            <section class="bm-bloque bm-control bca-control">
              <h3 class="ta-col-titulo"><i class="ti ti-shield-check" aria-hidden="true"></i> Control</h3>
              <dl>
                ${dato('Estado', conc ? esc(conc.estado) : 'Sin generar')}
                ${dato('Usuario', esc(conc?.usuario || (ctx.yo.usuario || '').toUpperCase()))}
                ${dato('Moneda', esc(mon?.nombre || ''))}
                ${dato('Actualiza', conc?.modificado_en ? `${esc(conc.modificado_por_nombre || '')} <small>${esc(fmt.fechaHora(conc.modificado_en))}</small>` : '')}
                ${dato('Cierre', conc?.fecha_cierre ? `${esc(fmt.fechaHora(conc.fecha_cierre))}<small>${esc(conc.cerrada_por || '')}</small>` : '')}
                ${dato('Generada', conc?.creado_en ? esc(fmt.fechaHora(conc.creado_en)) : '')}
              </dl>
              ${conc ? adjunto.html(imagen({ ed, puede })) : '<div class="bm-comprobante"><span class="bm-sin-imagen"><i class="ti ti-info-circle" aria-hidden="true"></i> Estado de cuenta: genera la conciliación para adjuntarlo</span></div>'}
            </section>
          </div>

          <section class="bm-pestanas bca-pestanas">
            <div class="bm-tabs-barra">
              ${barraPestanas([
                { id: 'MOVIMIENTOS', texto: 'Movimientos', icono: 'ti-checklist', n: movs.length },
                { id: 'RESUMEN', texto: 'Resumen', icono: 'ti-list-numbers' },
                { id: 'DIFERENCIAS', texto: 'Diferencias', icono: 'ti-arrows-diff', n: difs.length },
                ...(ant ? [{ id: 'ANTERIOR', texto: 'Sistema anterior', icono: 'ti-history' }] : [])
              ], pestana)}
              <div class="bca-filtros" data-solo-mov ${pestana === 'MOVIMIENTOS' ? '' : 'hidden'}>
                <div class="bca-chips" role="radiogroup" aria-label="Movimientos que se muestran">
                  ${[['CIRCULACION', 'En circulación'], ['MES', 'Del mes'], ['CONCILIADOS', 'Conciliados'], ['TODOS', 'Todos']].map(([k, tx]) => `<button type="button" role="radio" aria-checked="${fm.vista === k}" class="bca-chip ${fm.vista === k ? 'activo' : ''}" data-vista="${k}">${tx} <b>${vs[k].length.toLocaleString('es-GT')}</b></button>`).join('')}
                </div>
                <label class="bca-conciliar"><span>Conciliar</span><select class="bca-tipo-sel" data-filtro-tipo aria-label="Qué deseas conciliar"><option value="">Todos los movimientos</option>${CATEGORIAS.map(([g, ops]) => `<optgroup label="${g}">${ops.map(([k, tx]) => `<option value="${k}" ${fm.tipo === k ? 'selected' : ''}>${tx} · ${movs.filter((m) => enCategoria(m, k)).length.toLocaleString('es-GT')}</option>`).join('')}</optgroup>`).join('')}</select></label>
                <label class="tk-buscar bca-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar-mov placeholder="Documento, folio, cliente o proveedor…" value="${esc(fm.buscar)}" aria-label="Buscar movimientos"></label>
                <span class="bca-suma" data-movs-n></span>
              </div>
            </div>
            <div class="bm-panel" data-panel="MOVIMIENTOS" ${pestana === 'MOVIMIENTOS' ? '' : 'hidden'}>
              <div class="pc-lineas bca-movs" data-movs></div>
            </div>
            <div class="bm-panel" data-panel="RESUMEN" ${pestana === 'RESUMEN' ? '' : 'hidden'}>
              <div class="pc-lineas"><table><thead><tr><th></th><th class="num">Cantidad</th><th class="num">Valor Q</th><th class="num">En la cuenta ${esc(mon?.simbolo || '')}</th></tr></thead>
                <tbody>${res.map((r) => `<tr ${r.n ? `class="bcd-abre" ${abreDet(r.k, 'Ver el detalle')}` : ''}><td>${r.n ? flecha : '<i class="bcd-fl"></i>'}${esc(r.txt)}</td><td class="num">${r.n}</td><td class="num">${fmt.monto(r.q)}</td><td class="num">${fmt.monto(r.ml)}</td></tr>`).join('')}</tbody></table></div>
            </div>
            <div class="bm-panel" data-panel="DIFERENCIAS" ${pestana === 'DIFERENCIAS' ? '' : 'hidden'}>
              <div class="pc-lineas"><table><thead><tr><th>Descripción</th><th class="num">Valor real Q</th><th class="num">Valor conta Q</th><th class="num">Diferencia</th><th>${ed ? '<button type="button" class="rp-enlace" data-accion="diferencia"><i class="ti ti-plus" aria-hidden="true"></i> Agregar</button>' : ''}</th></tr></thead>
                <tbody>${difs.map((x, i) => `<tr data-dif="${i}"><td><input data-campo="descripcion" value="${esc(x.descripcion)}" maxlength="200" ${dis} aria-label="Descripción"></td><td class="num"><input type="number" step="0.01" data-campo="valor_real" value="${x.valor_real || ''}" ${dis} aria-label="Valor real"></td><td class="num"><input type="number" step="0.01" data-campo="valor_conta" value="${x.valor_conta || ''}" ${dis} aria-label="Valor contable"></td><td class="num" data-dif-valor>${fmt.monto(x.valor_real - x.valor_conta)}</td><td>${ed ? `<button type="button" class="icono-boton" data-quitar-dif="${i}" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="tk-vacio">Sin diferencias registradas.${ed ? ' Usa «Agregar».' : ''}</td></tr>`}</tbody></table></div>
            </div>
            ${ant ? `<div class="bm-panel" data-panel="ANTERIOR" ${pestana === 'ANTERIOR' ? '' : 'hidden'}>
              <p class="bca-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Totales del mes tal como los calculó el sistema anterior${conc.fecha_inicial ? `, del ${esc(fmt.fechaDia(conc.fecha_inicial))} al ${esc(fmt.fechaDia(conc.fecha_final))}` : ''}.</p>
              <div class="pc-lineas"><table><thead><tr><th></th><th class="num">Cantidad</th><th class="num">Valor Q</th><th class="num">Valor otra moneda</th></tr></thead>
                <tbody>${[
                  ['Cheques emitidos', 'numero_cheques', 'valor_cheques', 'mi_valor_cheques'], ['Cheques anulados', 'cheques_anulados', 'valor_cheques_anulados', 'mi_valor_cheques_anulados'],
                  ['Cheques cobrados', 'cheques_cobrados', 'valor_cheques_cobrados', 'mi_valor_cheques_cobrados'], ['Cheques en circulación', 'cheques_circulacion', 'valor_cheques_circulacion', 'mi_valor_cheques_circulacion'],
                  ['Depósitos', 'numero_depositos', 'valor_depositos', 'mi_valor_depositos'], ['Depósitos en circulación', 'depositos_circulacion', 'valor_depositos_circulacion', 'mi_valor_depositos_circulacion'],
                  ['Notas de crédito', 'notas_cre', 'valor_notas_cre', 'mi_valor_notas_cre'], ['Notas de crédito en circulación', 'notas_cre_circulacion', 'valor_notas_cre_circulacion', 'mi_valor_notas_cre_circulacion'],
                  ['Notas de débito', 'notas_de', 'valor_notas_de', 'mi_valor_notas_de'], ['Notas de débito en circulación', 'notas_de_circulacion', 'valor_notas_de_circulacion', 'mi_valor_notas_de_circulacion'],
                  ['Saldo anterior', null, 'saldo_anterior', 'mi_saldo_anterior'], ['Saldo según banco', null, 'saldo_banco_ml', 'mi_saldo_segun_banco'],
                  ['Saldo actual', null, 'saldo_actual', 'mi_saldo_actual'], ['Diferencias', null, 'diferencias', 'mi_diferencias']
                ].map(([tx, nn, vq, vm], i) => `<tr class="${i >= 10 ? 'bca-saldo' : ''}"><td>${tx}</td><td class="num">${nn ? (conc[nn] ?? '—') : ''}</td><td class="num">${conc[vq] != null ? fmt.monto(conc[vq]) : '—'}</td><td class="num">${conc[vm] != null ? fmt.monto(conc[vm]) : '—'}</td></tr>`).join('')}</tbody></table></div>
            </div>` : ''}
          </section>
        </form>`;
      pintarMovs();
      adjunto.miniatura(ctx.pDet, imagen());
    }

    function leer(form) {
      ctx.pDet.querySelectorAll('tr[data-dif]').forEach((tr) => {
        const x = difs[Number(tr.dataset.dif)];
        x.descripcion = tr.querySelector('[data-campo=descripcion]').value.trim();
        x.valor_real = fmt.redondear(tr.querySelector('[data-campo=valor_real]').value);
        x.valor_conta = fmt.redondear(tr.querySelector('[data-campo=valor_conta]').value);
      });
      return { fecha: form.elements.fecha.value || fmt.hoy(), saldo_banco: fmt.redondear(form.elements.saldo_banco.value), observaciones: form.elements.observaciones.value.trim() || null };
    }
    const repintar = () => { const form = ctx.pDet.querySelector('.bc-form'); if (form) pintarDetalle(leer(form)); };

    async function guardar(form) {
      const error = form.querySelector('.modal-error');
      const v = leer(form);
      const d = { ...v, saldo_banco_ml: fmt.redondear(v.saldo_banco * tc(actual)), saldo_contable: saldoContable, saldo_contable_ml: local(actual) ? saldoContable : fmt.redondear(saldoContable / tc(actual)) };
      const r = conc
        ? await sb.from('conciliaciones').update(d).eq('id', conc.id).select('id').single()
        : await sb.from('conciliaciones').insert({ ...d, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, cuenta_bancaria_id: actual.id, anio: f.anio, mes: f.mes }).select('id').single();
      if (r.error) { error.textContent = window.UI.traducirError(r.error); return; }
      const id = r.data.id;
      const del = await sb.from('conciliacion_diferencias').delete().eq('conciliacion_id', id);
      if (del.error) { error.textContent = window.UI.traducirError(del.error); return; }
      const ds = difs.filter((x) => x.descripcion);
      if (ds.length) { const ins = await sb.from('conciliacion_diferencias').insert(ds.map((x) => ({ conciliacion_id: id, ...x }))); if (ins.error) { error.textContent = window.UI.traducirError(ins.error); return; } }
      const okImagen = await adjunto.guardar({ tabla: 'conciliaciones', id, carpeta: `${ctx.sel.loc}/conciliaciones/${id}`, nuevo: imagenNueva, quitar: quitarImagen, anterior: conc?.comprobante_ruta });
      window.FIN.aviso(`${conc ? 'Conciliación guardada' : 'Conciliación generada'}${okImagen ? '' : ' · la imagen no se pudo subir (¿falta el script 46?)'}`);
      modificando = false;
      await consultar();
    }

    // Valores de la conciliación tal como están en pantalla (también sin generar).
    function valoresReporte() {
      const cb = actual;
      const form = ctx.pDet.querySelector('.bca-form');
      const v = form ? leer(form) : { saldo_banco: conc ? Number(conc.saldo_banco) : saldoSistema, fecha: conc?.fecha || fmt.hoy(), observaciones: conc?.observaciones || '' };
      const bancoQ = fmt.redondear(v.saldo_banco * tc(cb));
      const pend = movs.filter((m) => !m.conciliado);
      const ing = pend.filter((m) => !egreso(m)).reduce((s, m) => s + Number(m.valor_ml), 0);
      const egr = pend.filter(egreso).reduce((s, m) => s + Number(m.valor_ml), 0);
      const ajustado = fmt.redondear(bancoQ + ing - egr);
      return { v, bancoQ, ing, egr, ajustado, contaQ: saldoContable, dif: fmt.redondear(ajustado - saldoContable), pend };
    }

    function reporte() {
      const cb = actual;
      if (!cb) return;
      const res = resumen();
      const r0 = valoresReporte();
      imprimir(`Conciliación ${cb.numero}`, `
        <h1>Conciliación bancaria</h1>
        <h2>${esc(empresa())} · ${esc(ctx.banco(cb.banco_id)?.nombre || '')} ${esc(cb.numero)} · ${MESES[f.mes - 1]} ${f.anio}${cerrada() ? ' · CERRADA' : !conc ? ' · SIN GENERAR' : ''}</h2>
        <div class="cab"><div><b>Según banco</b>${esc(ctx.moneda(cb.moneda_id)?.simbolo || '')} ${fmt.monto(r0.v.saldo_banco)} · Q ${fmt.monto(r0.bancoQ)}</div><div><b>+ Ingresos en circulación</b>Q ${fmt.monto(r0.ing)}</div><div><b>− Egresos en circulación</b>Q ${fmt.monto(r0.egr)}</div><div><b>= Saldo ajustado</b>Q ${fmt.monto(r0.ajustado)}</div>
          <div><b>Contable</b>Q ${fmt.monto(r0.contaQ)}</div><div><b>Diferencia</b>Q ${fmt.monto(r0.dif)}</div><div><b>Saldo en el sistema</b>${fmt.monto(saldoSistema)}</div><div><b>Fecha</b>${esc(fmt.fechaDia(r0.v.fecha))}</div>
          <div><b>Elaboró</b>${esc(conc?.usuario || (ctx.yo.usuario || '').toUpperCase())}</div><div><b>Cierre</b>${esc(conc?.fecha_cierre ? fmt.fechaHora(conc.fecha_cierre) : '—')}</div><div><b>Estado de cuenta</b>${esc(conc?.comprobante_nombre || 'Sin imagen')}</div>
          ${r0.v.observaciones ? `<div style="grid-column:1/-1"><b>Observaciones</b>${esc(r0.v.observaciones)}</div>` : ''}</div>
        <table><thead><tr><th></th><th class="n">Cantidad</th><th class="n">Valor Q</th><th class="n">En la cuenta ${esc(ctx.moneda(cb.moneda_id)?.simbolo || '')}</th></tr></thead><tbody>${res.map((r) => `<tr><td>${esc(r.txt)}</td><td class="n">${r.n}</td><td class="n">${fmt.monto(r.q)}</td><td class="n">${fmt.monto(r.ml)}</td></tr>`).join('')}</tbody></table>
        <h3>Movimientos en circulación</h3><table><thead><tr><th>Tipo</th><th>Folio</th><th>Documento</th><th>Fecha</th><th class="n">Valor</th></tr></thead><tbody>${movs.filter((m) => !m.conciliado).map((m) => `<tr><td>${esc(TIPOS[m.tipo])}</td><td>${m.folio}</td><td>${esc(m.numero_documento || '')}</td><td>${esc(fmt.fechaDia(m.fecha))}</td><td class="n">${fmt.monto(m.valor_cuenta)}</td></tr>`).join('') || '<tr><td colspan="5">Ninguno</td></tr>'}</tbody></table>
        ${difs.length ? `<h3>Detalle de diferencias</h3><table><thead><tr><th>Descripción</th><th class="n">Valor real</th><th class="n">Valor conta</th><th class="n">Diferencia</th></tr></thead><tbody>${difs.map((x) => `<tr><td>${esc(x.descripcion)}</td><td class="n">${fmt.monto(x.valor_real)}</td><td class="n">${fmt.monto(x.valor_conta)}</td><td class="n">${fmt.monto(x.valor_real - x.valor_conta)}</td></tr>`).join('')}</tbody></table>` : ''}
        <div class="firmas"><div>Elaboró</div><div>Revisó</div><div>Autorizó</div></div>`);
    }

    // Excel de la conciliación con el encabezado de las consultas: la ecuación, el resumen del mes, los
    // movimientos en circulación y conciliados, y el detalle de diferencias.
    function excel() {
      const cb = actual;
      if (!cb || !window.REPORTE_XLSX) return;
      const r0 = valoresReporte();
      const mon = ctx.moneda(cb.moneda_id);
      const fila = (m) => ({ valores: [TIPOS[m.tipo], m.folio, m.numero_documento || '', fmt.fechaDia(m.fecha), m.tercero_nombre || m.deposito_por || '', m.descripcion || '', (egreso(m) ? -1 : 1) * Number(m.valor_cuenta || 0), (egreso(m) ? -1 : 1) * Number(m.valor_ml || 0)] });
      const suma = (ls) => ls.reduce((s, m) => s + (egreso(m) ? -1 : 1) * Number(m.valor_ml || 0), 0);
      const conciliadosLs = movs.filter((m) => m.conciliado);
      const filas = [
        { tipo: 'grupo', valores: ['Conciliación'] },
        { valores: ['Saldo según banco', '', '', '', '', mon && mon.iso !== 'GTQ' ? `${mon.simbolo} ${fmt.monto(r0.v.saldo_banco)}` : '', '', r0.bancoQ] },
        { valores: ['+ Ingresos en circulación', '', '', '', '', 'Depósitos y notas de crédito', '', r0.ing] },
        { valores: ['− Egresos en circulación', '', '', '', '', 'Cheques y notas de débito', '', -r0.egr] },
        { tipo: 'subtotal', valores: ['= Saldo ajustado', '', '', '', '', '', '', r0.ajustado] },
        { valores: ['Saldo contable', '', '', '', '', 'Partidas hasta el mes', '', r0.contaQ] },
        { tipo: 'total', valores: [r0.dif ? 'Diferencia' : 'Cuadra', '', '', '', '', `Saldo en el sistema Q ${fmt.monto(saldoSistema)}`, '', r0.dif] },
        { tipo: 'nota', valores: [''] },
        { tipo: 'grupo', valores: ['Resumen del mes', '', '', '', 'Cantidad', '', `En la cuenta ${mon?.simbolo || ''}`, 'Valor Q'] },
        ...resumen().map((x) => ({ valores: [x.txt, '', '', '', x.n, '', x.ml, x.q] })),
        { tipo: 'nota', valores: [''] },
        { tipo: 'grupo', valores: [`Movimientos en circulación (${r0.pend.length})`] },
        ...r0.pend.map(fila),
        { tipo: 'subtotal', valores: ['Total en circulación', '', '', '', '', '', '', suma(r0.pend)] },
        { tipo: 'nota', valores: [''] },
        { tipo: 'grupo', valores: [`Movimientos conciliados (${conciliadosLs.length})`] },
        ...conciliadosLs.map(fila),
        { tipo: 'subtotal', valores: ['Total conciliado', '', '', '', '', '', '', suma(conciliadosLs)] }
      ];
      if (difs.length) {
        filas.push({ tipo: 'nota', valores: [''] }, { tipo: 'grupo', valores: ['Detalle de diferencias', '', '', '', '', 'Valor real Q', 'Valor conta Q', 'Diferencia'] });
        difs.forEach((x) => filas.push({ valores: [x.descripcion, '', '', '', '', x.valor_real, x.valor_conta, x.valor_real - x.valor_conta] }));
      }
      window.REPORTE_XLSX.generar({
        titulo: `Conciliación bancaria ${cb.numero} · ${MESES[f.mes - 1]} ${f.anio}`,
        parametros: [`Empresa: ${empresa()}`, `Banco: ${ctx.banco(cb.banco_id)?.nombre || ''}`, `Cuenta: ${cb.numero} · ${cb.nombre}`, `Moneda: ${mon?.nombre || ''}`,
          `Estado: ${conc ? conc.estado : 'SIN GENERAR'}${conc?.origen_anterior ? ' · sistema anterior' : ''}`, `Fecha: ${fmt.fechaDia(r0.v.fecha)}`],
        orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: `Conciliación ${f.mes}-${f.anio}`, archivo: `conciliacion_${cb.numero}_${f.anio}_${String(f.mes).padStart(2, '0')}`,
        columnas: [{ titulo: 'Tipo / concepto', ancho: 26 }, { titulo: 'Folio', ancho: 9 }, { titulo: 'Documento', ancho: 16 }, { titulo: 'Fecha', ancho: 12 }, { titulo: 'Cliente / proveedor', ancho: 34 },
          { titulo: 'Descripción', ancho: 40 }, { titulo: `Valor ${mon?.simbolo || ''}`, ancho: 16, tipo: 'monto' }, { titulo: 'Valor Q', ancho: 16, tipo: 'monto' }],
        filas
      });
    }

    cont.addEventListener('change', async (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { actual = null; modificando = false; pintarFiltros(); return consultar(); }
      if (cambio === 'otro') { f[e.target.name] = Number(e.target.value); modificando = false; return consultar(); }
      if (e.target.matches('[data-filtro-tipo]')) { fm.tipo = e.target.value; if (fm.tipo) { fm.vista = 'TODOS'; ctx.pDet.querySelectorAll('[data-vista]').forEach((x) => { x.classList.toggle('activo', x.dataset.vista === 'TODOS'); x.setAttribute('aria-checked', String(x.dataset.vista === 'TODOS')); }); } limite = PASO; return pintarMovs(); }
      if (e.target.matches('[data-comprobante]')) {
        const archivo = e.target.files[0];
        if (!archivo) return;
        const malo = adjunto.validar(archivo);
        if (malo) return window.FIN.aviso(malo);
        imagenNueva = archivo;
        quitarImagen = false;
        return repintar();
      }
      const ck = e.target.closest('[data-conciliar]');
      if (ck) {
        const { error } = await sb.rpc('procesar_movimiento_bancario', { p_id: Number(ck.dataset.conciliar), p_accion: ck.checked ? 'CONCILIAR' : 'DESCONCILIAR' });
        if (error) { ck.checked = !ck.checked; return window.FIN.aviso(window.UI.traducirError(error)); }
        const m = movs.find((x) => String(x.id) === ck.dataset.conciliar);
        if (m) m.conciliado = ck.checked;
        return repintar();
      }
    });
    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar-mov]')) { fm.buscar = e.target.value; limite = PASO; return pintarMovs(); }
      const form = e.target.closest('.bc-form');
      if (!form) return;
      if (e.target.name === 'saldo_banco') {
        const bq = fmt.redondear(Number(e.target.value || 0) * tc(actual));
        const bqx = form.querySelector('[data-banco-q]'); if (bqx) bqx.textContent = `Q ${fmt.monto(bq)}`;
        const aj = fmt.redondear(bq + Number(form.dataset.ing || 0) - Number(form.dataset.egr || 0));
        const df = fmt.redondear(aj - saldoContable);
        form.querySelector('[data-ajustado]').textContent = fmt.monto(aj);
        form.querySelector('[data-dif]').textContent = `Q ${fmt.monto(df)}`;
        form.querySelector('[data-dif-txt]').textContent = df ? 'Diferencia' : 'Cuadra';
        const rs = form.querySelector('[data-resultado]'); rs.classList.toggle('cuadra', !df); rs.classList.toggle('descuadre', !!df);
        rs.querySelector('.ti').className = `ti ${df ? 'ti-alert-triangle' : 'ti-circle-check'}`;
      }
      const tr = e.target.closest('tr[data-dif]');
      if (tr) { leer(form); const x = difs[Number(tr.dataset.dif)]; tr.querySelector('[data-dif-valor]').textContent = fmt.monto(x.valor_real - x.valor_conta); }
    });
    cont.addEventListener('click', async (e) => {
      const tab = e.target.closest('[data-pestana]');
      if (tab) { pestana = tab.dataset.pestana; const fl = ctx.pDet.querySelector('[data-solo-mov]'); if (fl) fl.hidden = pestana !== 'MOVIMIENTOS'; return activarPestana(ctx.pDet, pestana); }
      const fc = e.target.closest('[data-cuenta]');
      if (fc && ctx.pMae.contains(fc)) { if (modificando) return window.FIN.aviso('Guarda o cancela la conciliación antes de cambiar de cuenta'); return abrir(cuentas.find((c) => String(c.id) === fc.dataset.cuenta)); }
      const vi = e.target.closest('[data-vista]');
      if (vi) { fm.vista = vi.dataset.vista; fm.tipo = ''; const sel = ctx.pDet.querySelector('[data-filtro-tipo]'); if (sel) sel.value = ''; limite = PASO; ctx.pDet.querySelectorAll('[data-vista]').forEach((x) => { x.classList.toggle('activo', x === vi); x.setAttribute('aria-checked', String(x === vi)); }); return pintarMovs(); }
      if (e.target.closest('[data-ver-mas]')) { limite += PASO; return pintarMovs(); }
      const ac = e.target.closest('[data-accion]');
      if (ac) {
        const a = ac.dataset.accion;
        if (a === 'imprimir') return reporte();
        if (a === 'excel') return excel();
        if (a === 'modificar') { modificando = true; return repintar(); }
        if (a === 'cancelar') return abrir(actual);
        if (a === 'ver-comprobante') return adjunto.ver(imagen());
        if (a === 'quitar-comprobante') { if (imagenNueva) imagenNueva = null; else quitarImagen = true; return repintar(); }
        if (a === 'diferencia') { const form = ctx.pDet.querySelector('.bc-form'); const v = leer(form); difs.push({ descripcion: '', valor_real: 0, valor_conta: 0 }); pestana = 'DIFERENCIAS'; return pintarDetalle(v); }
        if (a === 'cerrar' || a === 'reversar') {
          if (a === 'cerrar' && !confirm(`¿Cerrar la conciliación de ${MESES[f.mes - 1]} ${f.anio}? Ya no se podrá modificar hasta reversar el cierre.`)) return;
          const { error } = await sb.rpc('cerrar_conciliacion', { p_id: conc.id, p_cerrar: a === 'cerrar' });
          if (error) return window.FIN.aviso(window.UI.traducirError(error));
          window.FIN.aviso(a === 'cerrar' ? 'Conciliación cerrada' : 'Cierre reversado');
          return consultar();
        }
      }
      const qd = e.target.closest('[data-quitar-dif]');
      if (qd) { const form = ctx.pDet.querySelector('.bc-form'); const v = leer(form); difs.splice(Number(qd.dataset.quitarDif), 1); return pintarDetalle(v); }
    });
    cont.addEventListener('click', (e) => {
      if (e.target.classList.contains('bcd-velo') || e.target.closest('[data-cerrar-det]')) return cerrarDetalle();
      if (e.target.closest('[data-det-mas]')) { det.limite += DET_FILAS; return pintarVentana(); }
      const d = e.target.closest('[data-det]'); if (d) return verDetalle(d.dataset.det, d.closest('.bcd-velo') ? det?.foco : d);
      // Un clic en la casilla solo concilia; en el resto de la fila abre lo que la integra.
      if (e.target.closest('input, label, .bca-ck') || String(window.getSelection())) return;
      const tr = e.target.closest('tr[data-mov], tr[data-partida]'); if (tr) alternarFila(tr);
    });
    cont.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && det) { e.stopPropagation(); return cerrarDetalle(); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-det], tr[role=button]')) { e.preventDefault(); e.target.click(); }
    });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.bc-form')) { e.preventDefault(); guardar(e.target); } });

    iniciar();
  };
})();
