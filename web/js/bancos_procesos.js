// Caja y Bancos · Procesos (script 460):
//   Carga Estado de Cuenta Bancario: el archivo del banco (Excel o CSV de Banco Industrial, Banrural, G&T, BAM u otro con
//     las columnas Fecha, Documento, Descripción, Débito, Crédito y Saldo) por cuenta bancaria y mes. Cada línea se cruza
//     con los depósitos, cheques y notas del sistema; lo que solo está en el banco se registra como nota de débito o
//     crédito con su cuenta contable (y su partida) o se ignora. «Aplicar a la conciliación» marca conciliados los
//     movimientos enlazados y deja el saldo final del banco en la conciliación del mes.
//   Cierre mensual: revisión de todas las cuentas de la empresa (saldos en libros, banco y contable, estado de cuenta y
//     conciliación) y cierre del mes: desde entonces no se registran, modifican ni anulan documentos de ese mes.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const TIPOS = { DEPOSITO: 'Depósito', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito', CHEQUE: 'Cheque' };
  const egreso = (t) => t === 'CHEQUE' || t === 'NOTA_DEBITO';
  const FORMATOS = [['BI', 'Banco Industrial'], ['BANRURAL', 'Banrural'], ['GYT', 'G&T Continental'], ['BAM', 'BAM'], ['OTRO', 'Otro banco'], ['GENERICO', 'Formato genérico']];
  const falta460 = (e) => /banco_estados_cuenta|banco_ec_|bancos_cierre|bancos_cerrar|bancos_reabrir/.test(e?.message || '');
  const AVISO460 = 'Falta instalar el script 460 (carga del estado de cuenta y cierre mensual de bancos) en Supabase.';
  const finMes = (a, m) => new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  const iniMes = (a, m) => `${a}-${String(m).padStart(2, '0')}-01`;
  const sumaDias = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const q2 = (n) => Math.round(Number(n || 0) * 100) / 100;

  // ---------- Lectura del archivo del banco ----------
  const SHEETJS = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  let cargaLib = null;
  const libreria = () => cargaLib || (cargaLib = new Promise((ok, mal) => {
    if (window.XLSX) return ok(window.XLSX);
    const s = document.createElement('script'); s.src = SHEETJS; s.onload = () => ok(window.XLSX); s.onerror = () => { cargaLib = null; mal(new Error('No se pudo cargar el lector de Excel. Revisa la conexión.')); };
    document.head.appendChild(s);
  }));
  const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // Columnas reconocidas por su nombre (los bancos guatemaltecos usan variantes de estos encabezados).
  const COLS = [
    ['fecha', /^fecha( (de )?(operacion|transaccion|movimiento|contable|valor|registro))?$|^fecha\b/],
    ['debito', /\b(debitos?|cargos?|retiros?|egresos?|salidas?|debe)\b/],
    ['credito', /\b(creditos?|abonos?|depositos?|ingresos?|entradas?|haber)\b/],
    ['saldo', /^saldo\b/],
    ['documento', /\b(documento|doc|referencia|ref|cheque|boleta|comprobante|numero|no)\b/],
    ['descripcion', /\b(descripcion|concepto|detalle|transaccion|movimiento|observaciones?|narrativa|glosa)\b/],
    ['monto', /^(monto|valor|importe)\b/],
    ['tipo', /^(tipo|d c|db cr|dc|naturaleza)$/]
  ];
  function numero(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    let s = String(v).trim(); const neg = /^\(.*\)$/.test(s) || /-$/.test(s) || /^-/.test(s);
    s = s.replace(/[()Q$\s]/g, '').replace(/-$/, '').replace(/^-/, '');
    if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
    const n = Number(s); return isNaN(n) ? 0 : (neg ? -n : n);
  }
  function fecha(v, X) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    if (typeof v === 'number') { const d = X.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null; }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    m = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    return null;
  }
  // Devuelve cada hoja que trae movimientos, con el texto de su encabezado para reconocer la cuenta.
  async function leerEstado(file) {
    if (!/\.(xlsx?|csv|txt)$/i.test(file.name)) throw new Error('El archivo debe ser Excel (.xls, .xlsx) o CSV, como se descarga de la banca en línea.');
    const X = await libreria();
    const bytes = await file.arrayBuffer();
    let libro;
    if (/\.(csv|txt)$/i.test(file.name)) {
      let t = new TextDecoder('utf-8').decode(bytes); if (t.includes('�')) t = new TextDecoder('windows-1252').decode(bytes);
      libro = X.read(t.replace(/^﻿/, ''), { type: 'string', cellDates: true, raw: true });
    } else libro = X.read(bytes, { type: 'array', cellDates: true });
    const hojas = []; let falla = null;
    libro.SheetNames.forEach((h) => { try { hojas.push({ hoja: libro.SheetNames.length > 1 ? h : '', ...leerHoja(X.utils.sheet_to_json(libro.Sheets[h], { header: 1, raw: true, defval: null, blankrows: false }), X) }); } catch (e) { falla = falla || e; } });
    if (!hojas.length) throw falla || new Error('El archivo no trae movimientos con fecha y valor.');
    return hojas;
  }
  function leerHoja(filas, X) {
    let fi = -1, mapa = null;
    for (let i = 0; i < Math.min(filas.length, 40) && fi < 0; i += 1) {
      const enc = filas[i].map((c) => normal(c)); const m = {};
      COLS.forEach(([k, re]) => { const j = enc.findIndex((h, n) => h && re.test(h) && !Object.values(m).includes(n)); if (j >= 0) m[k] = j; });
      if (m.fecha != null && ((m.debito != null && m.credito != null) || m.monto != null)) { fi = i; mapa = m; }
    }
    if (fi < 0) throw new Error('No se reconocieron las columnas del estado de cuenta: el archivo debe tener Fecha y Débito/Crédito (o Monto). Usa la plantilla del formato genérico si tu banco trae otros encabezados.');
    const lineas = []; let saldoAnterior = null;
    filas.slice(fi + 1).forEach((r) => {
      const desc = mapa.descripcion != null ? String(r[mapa.descripcion] ?? '').trim() : '';
      const saldo = mapa.saldo != null && r[mapa.saldo] != null && r[mapa.saldo] !== '' ? numero(r[mapa.saldo]) : null;
      const f = fecha(r[mapa.fecha], X);
      if (/saldo (anterior|inicial)/i.test(normal(desc)) && saldo != null) { saldoAnterior = saldo; return; }
      if (!f) return;
      let deb = 0, cre = 0;
      if (mapa.debito != null || mapa.credito != null) { deb = Math.abs(numero(r[mapa.debito])); cre = Math.abs(numero(r[mapa.credito])); }
      if (!deb && !cre && mapa.monto != null) {
        const n = numero(r[mapa.monto]); const t = mapa.tipo != null ? normal(r[mapa.tipo]) : '';
        if (/^(d|db|debito|cargo)/.test(t) || (!t && n < 0)) deb = Math.abs(n); else cre = Math.abs(n);
      }
      if (deb && cre) { const n = cre - deb; deb = n < 0 ? -n : 0; cre = n > 0 ? n : 0; }
      if (!deb && !cre) return;
      const doc = mapa.documento != null && r[mapa.documento] != null ? String(r[mapa.documento]).trim() : '';
      lineas.push({ fecha: f, documento: doc || null, descripcion: desc ? desc.slice(0, 300) : null, debito: q2(deb), credito: q2(cre), saldo });
    });
    if (!lineas.length) throw new Error('El archivo no trae movimientos con fecha y valor.');
    const conSaldo = lineas.filter((l) => l.saldo != null);
    const p = conSaldo[0];
    const saldoInicial = saldoAnterior != null ? saldoAnterior : p ? q2(p.saldo - p.credito + p.debito) : null;
    const saldoFinal = conSaldo.length ? conSaldo[conSaldo.length - 1].saldo : null;
    return { lineas, saldoInicial, saldoFinal, encabezado: filas.slice(0, fi).flat().filter((x) => x != null).join(' | ') };
  }
  function plantilla() {
    const csv = '﻿Fecha,Documento,Descripción,Débito,Crédito,Saldo\r\n01/11/2026,,SALDO ANTERIOR,,,10000.00\r\n03/11/2026,118523,CHEQUE PAGADO,4500.00,,5500.00\r\n05/11/2026,DP88412,DEPOSITO,,12000.00,17500.00\r\n30/11/2026,,COMISION MANEJO DE CUENTA,35.00,,17465.00\r\n';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'plantilla_estado_de_cuenta.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ===================== Carga Estado de Cuenta Bancario =====================
  window.PANTALLAS['carga-estado-cuenta'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Carga Estado de Cuenta Bancario', icono: 'ti-file-spreadsheet', clase: 'bk-movimientos bm-solo bec', grupo: 'Bancos · Procesos' });
    const { sb } = ctx;
    const [a0, m0] = fmt.hoy().split('-').map(Number);
    const f = { anio: m0 === 1 ? a0 - 1 : a0, mes: m0 === 1 ? 12 : m0 - 1, cuenta: null, formato: 'BI', vista: 'TODAS', buscar: '' };
    let cuentas = [], contables = [], ec = null, lineas = [], movs = [], boletas = new Map(), abierta = null, ocupado = false, falta = false, cerrado = false;
    // Estados de cuenta ya cargados en la empresa (todas las cuentas y períodos), para encontrarlos sin abrir cuenta por cuenta.
    let cargados = [];
    // Cargas reversadas de la empresa y, por línea, dónde está ya registrado su documento (script 759).
    let revs = [], regs = new Map(), pols = new Map(), vent = null;
    const tieneEc = (id) => cargados.some((x) => x.cuenta_bancaria_id === id && x.anio === f.anio && x.mes === f.mes);
    async function leerCargados() {
      const { data } = await window.UI.todo(sb.from('banco_estados_cuenta').select('id, cuenta_bancaria_id, anio, mes, saldo_final, estado').eq('localidad_id', ctx.sel.loc).order('anio', { ascending: false }).order('mes', { ascending: false }).order('id'));
      cargados = (data || []).filter((x) => cuentas.some((c) => c.id === x.cuenta_bancaria_id));
      const rv = await window.UI.todo(sb.from('banco_ec_cargas_reversadas').select('id, cuenta_bancaria_id, anio, mes, archivo, lineas, estaba_aplicada, cargado_por, cargado_en, motivo, reversado_por, reversado_en, reaplicado_por, reaplicado_en, reaplicado_cuenta_id').eq('localidad_id', ctx.sel.loc).order('id', { ascending: false }));
      revs = rv.data || [];
    }
    // Proveedores y clientes de la empresa (lista de valores) y la ventana de liquidación abierta.
    let terceros = { PROVEEDOR: [], CLIENTE: [] }, liq = null;
    const natural = (l) => (Number(l.debito) > 0 ? 'PROVEEDOR' : 'CLIENTE');
    const tipoDe = (l) => l.tercero_tipo || natural(l);
    const ET_TIPO = { PROVEEDOR: 'Proveedor', CLIENTE: 'Cliente' };
    const terceroDe = (l) => { const t = tipoDe(l), id = t === 'PROVEEDOR' ? l.proveedor_id : l.cliente_id; return id ? terceros[t].find((x) => x.id === id) || null : null; };
    const etqTer = (x) => `${x.nombre} — ${x.codigo ?? ''}`;
    const buscarTer = (t, txt) => { const v = String(txt || '').trim(); if (!v) return null; const cod = v.includes(' — ') ? v.slice(v.lastIndexOf(' — ') + 3).trim() : null;
      return terceros[t].find((x) => etqTer(x) === v) || (cod && terceros[t].find((x) => String(x.codigo) === cod)) || terceros[t].find((x) => normal(x.nombre) === normal(v)) || terceros[t].find((x) => String(x.codigo) === v) || null; };
    const diaLocal = (ts) => { if (!ts) return ''; const d = new Date(ts); return Number.isNaN(d.getTime()) ? fmt.fechaDia(ts) : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
    const falta591 = (e) => /banco_ec_liquidar|tercero_tipo|proveedor_id|cliente_id/.test(e?.message || '');
    const AVISO591 = 'Falta instalar el script 591 (proveedor o cliente y liquidación de facturas desde el estado de cuenta) en Supabase.';
    const cb = () => cuentas.find((x) => x.id === f.cuenta);
    const formatoDe = (c) => { const b = normal(ctx.banco(c?.banco_id)?.nombre); return /industrial/.test(b) ? 'BI' : /banrural|desarrollo rural/.test(b) ? 'BANRURAL' : /\bg ?y? ?t\b/.test(b) ? 'GYT' : /\bbam\b|agromercantil/.test(b) ? 'BAM' : 'OTRO'; };
    const mov = (id) => movs.find((x) => x.id === id);
    const monedaCta = () => ctx.moneda(cb()?.moneda_id);

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargarEmpresa(); }
    async function cargarEmpresa() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-file-spreadsheet'); return; }
      const todo = async (tabla, cols) => { const out = []; for (let i = 0; ; i += 1000) { const { data, error } = await sb.from(tabla).select(cols).eq('localidad_id', ctx.sel.loc).order('id').range(i, i + 999); if (error || !data) break; out.push(...data); if (data.length < 1000) break; } return out; };
      let pv, cl;
      [cuentas, contables, pv, cl] = await Promise.all([ctx.cuentasBancarias(), ctx.cuentasContables(), todo('proveedores', 'id, codigo, nombre_comercial, nit'), todo('clientes', 'id, codigo, nombre, documento')]);
      const orden = (a, b) => a.nombre.localeCompare(b.nombre);
      terceros = { PROVEEDOR: pv.map((x) => ({ id: x.id, codigo: x.codigo, nombre: x.nombre_comercial || '', nit: x.nit || '' })).sort(orden),
        CLIENTE: cl.map((x) => ({ id: x.id, codigo: x.codigo, nombre: x.nombre || '', nit: x.documento || '' })).sort(orden) };
      cuentas = cuentas.filter((x) => x.activo !== false);
      contables = contables.filter((x) => x.movimiento);
      await leerCargados();
      // Se abre con una cuenta que sí tenga estado de cuenta en el período; si ninguna lo tiene, con la primera.
      if (!cuentas.some((x) => x.id === f.cuenta)) f.cuenta = (cuentas.find((x) => tieneEc(x.id)) || cuentas[0])?.id || null;
      await cargar();
    }
    async function cargar() {
      filtros();
      if (!f.cuenta) { ctx.pDet.innerHTML = ctx.vacio('La empresa no tiene cuentas bancarias activas.', 'ti-building-bank'); return; }
      const fin = finMes(f.anio, f.mes);
      const [e, m, c] = await Promise.all([
        sb.from('banco_estados_cuenta').select('*').eq('cuenta_bancaria_id', f.cuenta).eq('anio', f.anio).eq('mes', f.mes).maybeSingle(),
        window.UI.todo(sb.from('movimientos_bancarios').select('id, tipo, folio, numero_documento, fecha, valor_cuenta, descripcion, deposito_por, tercero_nombre, conciliado, estado, fecha_operacion').eq('cuenta_bancaria_id', f.cuenta).eq('estado', 'ACTIVO').eq('conciliado', false).lte('fecha', sumaDias(fin, 5)).order('fecha').order('id')),
        sb.from('bancos_cierres').select('estado').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).eq('mes', f.mes).maybeSingle()
      ]);
      falta = falta460(e.error);
      if (falta) { ctx.pDet.innerHTML = `<p class="vacio">${AVISO460}</p>`; return; }
      ec = e.data || null; f.formato = ec?.formato && FORMATOS.some((x) => x[0] === ec.formato) ? ec.formato : formatoDe(cb()); cerrado = c.data?.estado === 'CERRADO';
      lineas = [];
      if (ec) { for (let i = 0; ; i += 1000) { const { data } = await sb.from('banco_ec_lineas').select('*').eq('estado_cuenta_id', ec.id).order('linea').range(i, i + 999); lineas.push(...(data || [])); if (!data || data.length < 1000) break; } }
      regs = new Map();
      if (ec && lineas.some((l) => l.estado === 'PENDIENTE')) ((await sb.rpc('banco_ec_registros', { p_estado: ec.id })).data || []).forEach((x) => regs.set(x.linea_id, [...(regs.get(x.linea_id) || []), x]));
      // Póliza donde quedó contabilizado cada documento (script 761).
      const conPol = [...new Set(lineas.map((l) => docDe(l)).filter(Boolean))];
      pols = new Map(conPol.length ? ((await sb.rpc('banco_documentos_poliza', { p_movs: conPol })).data || []).map((x) => [x.movimiento_id, x]) : []);
      // Boletas de pago a proveedores que corresponden a los débitos (script 694).
      const bs = [...new Set(lineas.map((l) => l.boleta_id).filter(Boolean))];
      boletas = new Map(bs.length ? ((await sb.from('banco_boletas').select('id, lote, valor').in('id', bs)).data || []).map((x) => [x.id, { ...x, pagos: [] }]) : []);
      // Proveedores que pagó cada boleta, con sus facturas (script 695).
      if (bs.length) ((await window.UI.todo(sb.from('banco_boleta_pagos').select('id, boleta_id, proveedor, proveedor_codigo, monto, facturas, sin_registrar').in('boleta_id', bs).order('boleta_id').order('linea').order('id'))).data || []).forEach((p) => boletas.get(p.boleta_id)?.pagos.push(p));
      // Movimientos por conciliar y los ya enlazados a este estado de cuenta (aunque estén conciliados).
      const enl = new Set(lineas.map((l) => l.movimiento_id).filter(Boolean));
      movs = (m.data || []).filter((x) => !x.conciliado || enl.has(x.id));
      const faltan = [...enl].filter((id) => !movs.some((x) => x.id === id));
      for (let i = 0; i < faltan.length; i += 300) { const { data } = await sb.from('movimientos_bancarios').select('id, tipo, folio, numero_documento, fecha, valor_cuenta, descripcion, deposito_por, tercero_nombre, conciliado, estado, fecha_operacion').in('id', faltan.slice(i, i + 300)); movs.push(...(data || [])); }
      pintar();
    }
    function filtros() {
      ctx.filtros(`<label class="campo bec-cta"><span>Cuenta bancaria</span><select name="cuenta">${cuentas.map((x) => `<option value="${x.id}" ${x.id === f.cuenta ? 'selected' : ''}>${esc(ctx.nombreCuentaBancaria(x))} · ${esc(ctx.moneda(x.moneda_id)?.iso || '')}${tieneEc(x.id) ? ' · Con estado de cuenta' : ''}</option>`).join('') || '<option value="">Sin cuentas</option>'}</select></label>
        <label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}"></label>
        <label class="campo"><span>Mes</span><select name="mes">${MESES.map((n, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`, '');
    }
    const etqMov = (x) => x ? `${TIPOS[x.tipo] || x.tipo} ${x.tipo === 'CHEQUE' ? x.numero_documento || x.folio : x.folio}` : '';
    const detMov = (x) => x ? `${fmt.fechaDia(x.fecha)}${x.numero_documento && x.tipo !== 'CHEQUE' ? ` · Doc. ${esc(x.numero_documento)}` : ''}${x.deposito_por || x.tercero_nombre || x.descripcion ? ` · ${esc((x.deposito_por || x.tercero_nombre || x.descripcion || '').slice(0, 40))}` : ''}` : '';
    function candidatos(l) {
      const usados = new Set(lineas.map((x) => x.movimiento_id).filter(Boolean));
      const v = l.debito || l.credito;
      return movs.filter((x) => !usados.has(x.id) && !x.conciliado && egreso(x.tipo) === (l.debito > 0) && Math.abs(Number(x.valor_cuenta) - v) < 0.005)
        .sort((a, b) => Math.abs(new Date(a.fecha) - new Date(l.fecha)) - Math.abs(new Date(b.fecha) - new Date(l.fecha)));
    }
    // Cuando la cuenta elegida no tiene estado de cuenta: los que sí están cargados en la empresa, para abrirlos con un clic.
    function listaCargados() {
      if (!cargados.length) return '';
      return `<section class="bm-bloque bec-cargados"><h4><i class="ti ti-files" aria-hidden="true"></i> Estados de cuenta cargados en esta empresa</h4>
        <div class="bec-cargados-l">${cargados.map((x) => { const k = cuentas.find((q) => q.id === x.cuenta_bancaria_id), m = ctx.moneda(k.moneda_id);
          return `<button type="button" data-abrir-ec="${x.id}"><b data-no-traducir>${esc(ctx.nombreCuentaBancaria(k))}</b><span>${MESES[x.mes - 1]} ${x.anio}</span><em>${esc(m?.simbolo || 'Q')} ${fmt.monto(x.saldo_final)}</em></button>`; }).join('')}</div></section>`;
    }
    // La mayoría de los documentos está en otra cuenta: el archivo se cargó en la cuenta equivocada.
    function cuentaReal() {
      const n = new Map(); lineas.forEach((l) => { const x = yaReg(l).find((r) => r.cuenta_bancaria_id && r.area !== 'ESTADO_CUENTA'); if (x) n.set(x.cuenta_bancaria_id, (n.get(x.cuenta_bancaria_id) || 0) + 1); });
      const [id, k] = [...n].sort((a, b) => b[1] - a[1])[0] || []; return id && id !== f.cuenta && k >= 3 && k * 2 >= lineas.length && cuentas.some((c) => c.id === id) ? { id, k } : null;
    }
    function avisoCuenta() {
      const o = cuentaReal(); if (!o) return '';
      return `<div class="bec-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i><p><b>${o.k} de ${lineas.length} documentos ya están registrados en otra cuenta</b><small data-no-traducir>${esc(cuentaTx(o.id))}</small></p><button type="button" class="boton primario-sm" data-accion="pasar"><i class="ti ti-arrows-transfer-up" aria-hidden="true"></i> Pasar la carga a esa cuenta</button></div>`;
    }
    const hora = (t) => (t ? new Date(t).toLocaleString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
    function tablaRevs(xs) {
      return `<div class="bec-rev-w"><table class="bec-rev"><thead><tr><th>Archivo</th><th>Cuenta y mes</th><th class="num">Líneas</th><th>Motivo</th><th>Reversada</th><th></th></tr></thead><tbody>${xs.map((x) => `<tr>
        <td><b data-no-traducir>${esc(x.archivo || '')}</b><small>Cargada por ${esc(x.cargado_por || '')} · ${hora(x.cargado_en)}</small></td>
        <td><span data-no-traducir>${esc(cuentaTx(x.cuenta_bancaria_id))}</span><small><span>${MESES[x.mes - 1]} ${x.anio}</span>${x.estaba_aplicada ? ' · <span>Estaba aplicada</span>' : ''}</small></td>
        <td class="num">${x.lineas}</td><td data-no-traducir>${esc(x.motivo || '')}</td><td><span data-no-traducir>${esc(x.reversado_por || '')}</span><small>${hora(x.reversado_en)}</small></td>
        <td>${x.reaplicado_en ? `<span class="bec-chip ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Aplicada de nuevo</span><small data-no-traducir>${esc(cuentaTx(x.reaplicado_cuenta_id))}</small><small>${esc(x.reaplicado_por || '')} · ${hora(x.reaplicado_en)}</small>` : ctx.admin ? `<button type="button" class="boton primario-sm" data-reaplicar="${x.id}"><i class="ti ti-reload" aria-hidden="true"></i> Volver a aplicar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
    }
    // ---------- Ventana: reversar, pasar a otra cuenta, volver a aplicar, historial y registros de una línea ----------
    function ventana(v) {
      vent = v; let velo = cont.querySelector('.bec-vent');
      if (!v) { velo?.remove(); return; }
      if (!velo) { velo = document.createElement('div'); velo.className = 'modal-velo bec-vent'; cont.appendChild(velo); }
      const elegir = (id) => `<label class="campo"><span>Cuenta bancaria donde se carga</span><select name="v-cuenta">${cuentas.map((c) => `<option value="${c.id}" ${c.id === id ? 'selected' : ''}>${esc(ctx.nombreCuentaBancaria(c))}</option>`).join('')}</select></label>`;
      const motivo = (t) => `<label class="campo"><span>Motivo</span><textarea name="v-motivo" rows="2" maxlength="300">${esc(t)}</textarea></label>`;
      const nota = (ic, t) => `<p class="bec-vn"><i class="ti ${ic}" aria-hidden="true"></i><span>${t}</span></p>`;
      const T = {
        reversar: () => ['ti-rotate-2', 'Reversar carga', `${ec.archivo || ''}`, `${nota('ti-archive', 'La carga sale de la cuenta y queda guardada en Cargas reversadas, con sus líneas, para volver a aplicarla.')}${ec.estado === 'APLICADO' ? nota('ti-link-off', 'Está aplicada a la conciliación: sus documentos vuelven a quedar sin conciliar.') : ''}${nota('ti-shield-check', 'Los cheques, depósitos, notas y boletas ya registrados no se modifican.')}${motivo('')}`, 'Reversar carga', 'ti-rotate-2'],
        pasar: () => ['ti-arrows-transfer-up', 'Pasar la carga a otra cuenta', `${ec.archivo || ''}`, `${nota('ti-archive', 'Se reversa la carga de esta cuenta y se aplica en la que elijas, donde se cruza de nuevo con el sistema.')}${elegir(v.cuenta)}${motivo('Se cargó en otra cuenta')}`, 'Pasar la carga', 'ti-arrows-transfer-up'],
        reaplicar: () => ['ti-reload', 'Volver a aplicar la carga', `${v.x.archivo || ''}`, `${nota('ti-arrows-shuffle', 'Se cargan de nuevo sus líneas, con lo que ya habías trabajado, y se cruzan con los documentos del sistema.')}${elegir(v.x.cuenta_bancaria_id)}`, 'Volver a aplicar', 'ti-reload'],
        reversadas: () => ['ti-history', 'Cargas reversadas', '', tablaRevs(revs)],
        registros: () => ['ti-map-pin-check', 'Dónde está registrado el documento', `${v.l.documento || ''} · ${fmt.fechaDia(v.l.fecha)} · ${monedaCta()?.simbolo || 'Q'} ${fmt.monto(v.l.debito || v.l.credito)}`, `<ul class="bec-dr">${(regs.get(v.l.id) || []).map((x, i) => `<li><i class="ti ${AREAS[x.area]?.[2] || 'ti-file'}" aria-hidden="true"></i><div><b><span>${esc(areaDe(x, v.l))}</span> <span data-no-traducir>${esc(x.documento || '')}</span></b><small><span>Área:</span> <span>${esc(AREAS[x.area]?.[1] || '')}</span></small><small data-no-traducir>${esc(cuentaTx(x.cuenta_bancaria_id))}</small><small><span>${fmt.fechaDia(x.fecha)}</span>${x.tercero ? ` · <span data-no-traducir>${esc(x.tercero)}</span>` : ''}${x.usuario ? ` · <span data-no-traducir>${esc(x.usuario)}</span>` : ''}</small></div>
          <div class="bec-dr-d"><span class="bec-chip ${x.exacto ? 'ok' : 'amb'}">${x.exacto ? 'Mismo número y valor' : 'Mismo valor, fecha cercana'}</span>${x.conciliado ? '<span class="bec-chip gr">Conciliado</span>' : ''}${editable() && x.cuenta_bancaria_id === f.cuenta && DOC_BANCO.includes(x.area) ? `<button type="button" class="boton primario-sm" data-enlazar-reg="${x.registro_id}"><i class="ti ti-link" aria-hidden="true"></i> Enlazar con esta línea</button>` : ''}${x.area === 'RECIBO' ? '' : `<button type="button" class="boton secundario-sm" data-abrir-reg="${i}"><i class="ti ti-external-link" aria-hidden="true"></i> Abrir</button>`}</div></li>`).join('')}</ul>`]
      }[v.t]();
      velo.innerHTML = `<div class="modal bec-v ${v.t === 'reversadas' ? 'ancha' : ''}" role="dialog" aria-modal="true"><header class="bec-liq-cab"><span class="bec-logo"><i class="ti ${T[0]}" aria-hidden="true"></i></span><div class="bec-vt"><h3>${T[1]}</h3>${T[2] ? `<small data-no-traducir>${esc(T[2])}</small>` : ''}</div><button type="button" class="icono-boton" data-v="cerrar" title="Cerrar" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="bec-vc">${T[3]}<p class="modal-error" role="alert"></p></div>${T[4] ? `<footer class="modal-pie"><button type="button" class="boton secundario" data-v="cerrar">Cancelar</button><button type="button" class="boton primario" data-v="ok"><i class="ti ${T[5]}" aria-hidden="true"></i> ${T[4]}</button></footer>` : ''}</div>`;
      velo.querySelector('textarea, select')?.focus();
    }
    async function confirmarVent() {
      const velo = cont.querySelector('.bec-vent'), v = vent, mal = (t) => { const p = velo.querySelector('.modal-error'); p.textContent = t; velo.querySelectorAll('[data-v]').forEach((b) => { b.disabled = false; }); };
      const mot = velo.querySelector('[name=v-motivo]')?.value.trim(), cta = Number(velo.querySelector('[name=v-cuenta]')?.value) || null, mx = v.x || ec;
      if (v.t !== 'reaplicar' && !mot) return mal('Escribe el motivo de la reversión.');
      if (v.t === 'pasar' && cta === f.cuenta) return mal('Elige una cuenta distinta de la actual.');
      if (cta && cargados.some((x) => x.cuenta_bancaria_id === cta && x.anio === mx.anio && x.mes === mx.mes)) return mal('Esa cuenta ya tiene un estado de cuenta cargado en ese mes: reversa esa carga primero.');
      velo.querySelectorAll('[data-v]').forEach((b) => { b.disabled = true; });
      let id = v.x?.id, r;
      if (v.t !== 'reaplicar') {
        r = await sb.rpc('banco_ec_reversar_carga', { p_estado: ec.id, p_motivo: mot }); if (r.error) return mal(window.UI.traducirError(r.error));
        id = r.data.id;
        if (v.t === 'reversar') { ventana(null); window.FIN.aviso(`Carga reversada: ${r.data.lineas} líneas guardadas${r.data.desconciliados ? ` y ${r.data.desconciliados} documentos sin conciliar` : ''}`); f.vista = 'TODAS'; abierta = null; await leerCargados(); return cargar(); }
      }
      r = await sb.rpc('banco_ec_reaplicar_carga', { p_carga: id, p_cuenta: cta });
      ventana(null); abierta = null;
      if (!r.error && cta !== mx.cuenta_bancaria_id) await sb.from('banco_estados_cuenta').update({ formato: formatoDe(cuentas.find((x) => x.id === cta)) }).eq('id', r.data.estado);
      if (!r.error) { Object.assign(f, { cuenta: r.data.cuenta, anio: r.data.anio, mes: r.data.mes, vista: 'TODAS' }); window.FIN.aviso(`Carga aplicada de nuevo: ${r.data.conciliadas} de ${r.data.lineas} líneas conciliadas${r.data.boletas ? `, ${r.data.boletas} con su boleta de pago` : ''}`); }
      await leerCargados(); await cargar(); if (r.error) error(r.error);
    }
    cont.addEventListener('click', (e) => {
      const id = e.target.closest('[data-ir-doc]'); if (id) return abrirDoc(Number(id.dataset.irDoc));
      const rg = e.target.closest('[data-reg]'); if (rg) return ventana({ t: 'registros', l: lineas.find((x) => x.id === Number(rg.dataset.reg)) });
      const re = e.target.closest('[data-reaplicar]'); if (re) return ventana({ t: 'reaplicar', x: revs.find((x) => x.id === Number(re.dataset.reaplicar)) });
      const en = e.target.closest('[data-enlazar-reg]'); if (en) return enlazarReg(Number(en.dataset.enlazarReg), en);
      const ar = e.target.closest('[data-abrir-reg]');
      if (ar) {
        const x = regs.get(vent.l.id)[Number(ar.dataset.abrirReg)];
        if (x.area === 'BOLETA') { ventana(null); return window.BOLETAS.ventana(sb, x.registro_id, () => cargar()); }
        if (x.area === 'ESTADO_CUENTA') { const c = cargados.find((q) => q.id === x.registro_id); ventana(null); if (c) { Object.assign(f, { cuenta: c.cuenta_bancaria_id, anio: c.anio, mes: c.mes, vista: 'TODAS' }); cargar(); } return; }
        return window.DETALLE.abrir(window.DETALLE.doc.banco(x.registro_id));
      }
      if (e.target.classList.contains('bec-vent')) return ventana(null);
      const b = e.target.closest('[data-v]'); if (b) { if (b.dataset.v === 'ok') confirmarVent(); else ventana(null); }
    });
    cont.addEventListener('keydown', (e) => { if (vent && e.key === 'Escape') ventana(null); });
    async function enlazarReg(mid, b) {
      const mal = (t) => { cont.querySelector('.bec-vent .modal-error').textContent = t; b.disabled = false; }; b.disabled = true;
      const u = await sb.from('banco_ec_lineas').select('id').eq('movimiento_id', mid).range(0, 0);
      if (u.error) return mal(window.UI.traducirError(u.error));
      if (u.data?.length) return mal('Ese documento ya está enlazado a otra línea de un estado de cuenta.');
      const r = await sb.from('banco_ec_lineas').update({ movimiento_id: mid, estado: 'ENLAZADA', automatica: false }).eq('id', vent.l.id);
      if (r.error) return mal(window.UI.traducirError(r.error));
      ventana(null); window.FIN.aviso('Línea enlazada'); return cargar();
    }
    // Antes de crear otro documento por una línea que ya lo tiene.
    const otraVez = (l) => { const x = yaReg(l)[0]; return !x || confirm(`El documento ${l.documento} ya está registrado: ${areaDe(x, l)} ${x.documento || ''} del ${fmt.fechaDia(x.fecha)} en ${cuentaTx(x.cuenta_bancaria_id)}. Si continúas quedará duplicado. ¿Continuar?`); };
    const editable = () => ctx.admin && !cerrado && ec?.estado !== 'APLICADO';
    const zona = () => `<label class="cg-drop bec-drop ${ocupado ? 'ocupado' : ''}"><i class="ti ${ocupado ? 'ti-loader-2' : ec ? 'ti-file-spreadsheet' : 'ti-cloud-upload'}" aria-hidden="true"></i><span>${ocupado ? '<b>Cargando el estado de cuenta…</b>' : ec ? `<b>${esc(ec.archivo || 'Estado de cuenta')}</b><small>${lineas.length} líneas · ${esc(FORMATOS.find((x) => x[0] === ec.formato)?.[1] || ec.formato || '')}${ec.usuario ? ` · ${esc(ec.usuario)}` : ''}</small><small>Arrastra aquí otro archivo para actualizarlo</small>` : '<b>Arrastra aquí el estado de cuenta</b><small>Excel o CSV de cualquier banco; puedes soltar varios</small>'}</span><span class="boton secundario-sm"><i class="ti ti-paperclip" aria-hidden="true"></i> ${ec ? 'Cargar de nuevo' : 'Elegir archivos'}</span><input type="file" accept=".xls,.xlsx,.csv,.txt" multiple data-accion="archivo" hidden></label>`;
    function pintar() {
      const c = cb(), mon = monedaCta(), ed = ctx.admin && ec?.estado !== 'APLICADO' && !cerrado;
      const n = { ENLAZADA: 0, PENDIENTE: 0, IGNORADA: 0 }; lineas.forEach((l) => { n[l.estado] += 1; });
      const enl = new Set(lineas.map((l) => l.movimiento_id).filter(Boolean));
      const soloSistema = ec ? movs.filter((x) => !x.conciliado && !enl.has(x.id) && x.fecha <= finMes(f.anio, f.mes)) : [];
      const deb = q2(lineas.reduce((t, l) => t + Number(l.debito), 0)), cre = q2(lineas.reduce((t, l) => t + Number(l.credito), 0));
      const nd = lineas.filter((l) => Number(l.debito) > 0).length, nc = lineas.filter((l) => Number(l.credito) > 0).length;
      const cuadre = ec ? q2(Number(ec.saldo_inicial) + cre - deb - Number(ec.saldo_final)) : 0;
      const qb = normal(f.buscar);
      const vis = f.vista === 'SISTEMA' ? [] : lineas.filter((l) => (f.vista === 'TODAS' || (f.vista === 'REGISTRADA' ? yaReg(l).length : l.estado === f.vista)) && (!qb || normal(`${l.documento || ''} ${l.descripcion || ''} ${l.debito} ${l.credito}`).includes(qb)));
      const sim = mon?.simbolo || 'Q';
      const det = (t, k, ls) => { const xs = ls.filter((l) => Number(l[k]) > 0); return window.DETALLE.attr(xs.length && window.BANCO_DET.lista(t, xs, [['Fecha', 'texto', (l) => fmt.fechaDia(l.fecha)], ['Documento', 'texto', (l) => l.documento || ''], ['Descripción', 'texto', (l) => l.descripcion || ''], ['Estado', 'texto', (l) => ({ ENLAZADA: 'Conciliada', PENDIENTE: 'Por revisar', IGNORADA: 'Ignorada' }[l.estado] || l.estado)], ['Valor', 'monto', (l) => Number(l[k])]], { sub: `${ctx.nombreCuentaBancaria(c)} · ${MESES[f.mes - 1]} ${f.anio}`, det: (l) => (l.movimiento_id ? window.DETALLE.doc.banco(l.movimiento_id) : null) })); };
      ctx.pDet.innerHTML = `<div class="bm-form bec-form">
        <section class="bec-cab${ec ? '' : ' solo'}">
          <div class="bec-id">
            <span class="bec-logo"><i class="ti ti-building-bank" aria-hidden="true"></i></span>
            <div class="bec-tit"><h3>${esc(ctx.nombreCuentaBancaria(c))}</h3>
              <p><span class="bec-chip az"><i class="ti ti-calendar" aria-hidden="true"></i> ${MESES[f.mes - 1]} ${f.anio}</span>${mon?.iso ? `<span class="bec-mon">${esc(mon.nombre || '')}${mon.nombre ? ' · ' : ''}${esc(mon.iso)}</span>` : ''}
              ${ec ? (ec.estado === 'APLICADO' ? '<span class="bec-chip ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Aplicado a la conciliación</span>' : '<span class="bec-chip amb"><i class="ti ti-clock" aria-hidden="true"></i> Cargado, sin aplicar</span>') : '<span class="bec-chip gr"><i class="ti ti-file-off" aria-hidden="true"></i> Sin estado de cuenta</span>'}
              ${cerrado ? '<span class="bec-chip err"><i class="ti ti-lock" aria-hidden="true"></i> Mes cerrado</span>' : ''}</p></div>
          </div>
          <div class="bec-lado">
            ${editable() ? zona() : ec ? `<div class="bec-archivo"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i><div><b title="${esc(ec.archivo || '')}">${esc(ec.archivo || 'Estado de cuenta')}</b><small>${lineas.length} líneas · ${esc(FORMATOS.find((x) => x[0] === ec.formato)?.[1] || ec.formato || '')}${ec.usuario ? ` · ${esc(ec.usuario)}` : ''}</small></div></div>` : ''}
            ${editable() ? (ec ? `
              <details class="bec-menu"><summary class="icono-boton" title="Más opciones" aria-label="Más opciones"><i class="ti ti-dots-vertical" aria-hidden="true"></i></summary>
                <div class="bec-menu-p">
                  <label class="campo"><span>Formato del archivo</span><select name="formato">${FORMATOS.map(([k, t]) => `<option value="${k}" ${f.formato === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
                  <button type="button" data-accion="plantilla"><i class="ti ti-download" aria-hidden="true"></i> Plantilla del formato genérico</button>
                </div></details>` : `
              <label class="campo bec-fmt"><span>Formato</span><select name="formato">${FORMATOS.map(([k, t]) => `<option value="${k}" ${f.formato === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
              <button type="button" class="boton secundario-sm" data-accion="plantilla" title="Plantilla CSV del formato genérico"><i class="ti ti-download" aria-hidden="true"></i> Plantilla</button>`) : ''}
          </div>
        </section>
        ${ec ? `<section class="bec-ecu" aria-label="Saldos del estado de cuenta">
          <div class="bec-k"><small>Saldo inicial</small><b>${sim} ${fmt.monto(ec.saldo_inicial)}</b></div><span class="bec-op" aria-hidden="true">−</span>
          <div class="bec-k"${det('Débitos', 'debito', lineas)}><small>Débitos · ${nd}</small><b class="bec-deb">${sim} ${fmt.monto(deb)}</b></div><span class="bec-op" aria-hidden="true">+</span>
          <div class="bec-k"${det('Créditos', 'credito', lineas)}><small>Créditos · ${nc}</small><b class="bec-cre">${sim} ${fmt.monto(cre)}</b></div><span class="bec-op" aria-hidden="true">=</span>
          <div class="bec-k bec-fin"><small>Saldo final banco${ed ? ' <i class="ti ti-pencil" aria-hidden="true"></i>' : ''}</small>${ed ? `<input type="number" step="0.01" name="saldo_final" value="${Number(ec.saldo_final).toFixed(2)}" aria-label="Saldo final según el banco">` : `<b>${sim} ${fmt.monto(ec.saldo_final)}</b>`}</div>
          <div class="bec-k bec-conc"><small>Conciliación</small><b>${n.ENLAZADA} de ${lineas.length} líneas</b>
            <div class="bec-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${lineas.length}" aria-valuenow="${n.ENLAZADA}"><span style="width:${lineas.length ? Math.round(n.ENLAZADA * 100 / lineas.length) : 0}%"></span></div>
            ${Math.abs(cuadre) < 0.005 ? '<span class="bec-cuadra ok"><i class="ti ti-circle-check" aria-hidden="true"></i> El archivo cuadra</span>' : `<span class="bec-cuadra mal" title="Saldo inicial + créditos − débitos − saldo final"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Diferencia ${sim} ${fmt.monto(cuadre)}</span>`}</div>
        </section>` : ''}
        ${ec && ed ? avisoCuenta() : ''}
        <p class="modal-error tk-error" role="alert"></p>
        ${ec ? `<section class="bm-bloque bec-revision">
          <div class="bec-barra">
            <div class="rp-pestanas" role="tablist">${[['TODAS', 'Todas', lineas.length], ['ENLAZADA', 'Conciliadas', n.ENLAZADA], ['PENDIENTE', 'Por revisar', n.PENDIENTE], ['REGISTRADA', 'Ya registradas', lineas.filter((l) => yaReg(l).length).length], ['IGNORADA', 'Ignoradas', n.IGNORADA], ['SISTEMA', 'Solo en el sistema', soloSistema.length]].map(([k, t, x]) => `<button type="button" role="tab" data-vista="${k}" class="${f.vista === k ? 'activa' : ''} ${k === 'PENDIENTE' && x ? 'bec-alerta' : ''}">${t} <b>${x}</b></button>`).join('')}</div>
            
            <label class="campo bec-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Documento, descripción o valor"></label>
            ${revs.length || (ctx.admin && !cerrado) ? '<span class="bec-esp"></span>' : ''}${revs.length ? `<button type="button" class="boton secundario-sm" data-accion="reversadas" title="Cargas reversadas" aria-label="Cargas reversadas"><i class="ti ti-history" aria-hidden="true"></i> <b>${revs.length}</b></button>` : ''}
            ${ctx.admin && !cerrado ? `<button type="button" class="boton secundario-sm rp-peligro" data-accion="quitar" title="Quita esta carga y la guarda para volver a aplicarla"><i class="ti ti-rotate-2" aria-hidden="true"></i> Reversar carga</button>${ec.estado === 'APLICADO'
              ? '<button type="button" class="boton secundario-sm rp-peligro" data-accion="reversar"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir aplicación</button>'
              : `<button type="button" class="boton secundario-sm" data-accion="cruzar" title="Buscar en el sistema las líneas por revisar y registrar en contabilidad las que falten"><i class="ti ti-arrows-shuffle" aria-hidden="true"></i> Cruzar y registrar</button>
                 <button type="button" class="boton primario-sm" data-accion="aplicar" ${n.ENLAZADA && !n.PENDIENTE ? '' : 'disabled'} title="${n.PENDIENTE ? `Quedan ${n.PENDIENTE} líneas por liquidar, enlazar o ignorar` : 'Marca conciliados los documentos y pasa el saldo del banco a la conciliación'}"><i class="ti ti-checks" aria-hidden="true"></i> Aplicar a la conciliación</button>`}` : ''}
          </div>
          <div class="pc-lineas bec-tabla">${f.vista === 'SISTEMA' ? tablaSistema(soloSistema, sim) : `<table>
            <thead><tr><th>Fecha</th><th>Documento</th><th>Descripción</th><th class="num">Débito</th><th class="num">Crédito</th><th class="num">Saldo</th><th>Estado</th><th class="bec-c-tt">Tipo</th><th class="bec-c-ter">Proveedor / Cliente</th><th class="bec-c-acc"></th></tr></thead>
            <tbody>${vis.map((l) => fila(l, ed)).join('') || '<tr><td colspan="10" class="tk-vacio">No hay líneas con ese filtro.</td></tr>'}</tbody>
            ${vis.length ? `<tfoot><tr><td colspan="3">${vis.length} líneas</td><td class="num bec-deb"${det('Débitos', 'debito', vis)}>${fmt.monto(vis.reduce((t, l) => t + Number(l.debito), 0))}</td><td class="num bec-cre"${det('Créditos', 'credito', vis)}>${fmt.monto(vis.reduce((t, l) => t + Number(l.credito), 0))}</td><td colspan="5"></td></tr></tfoot>` : ''}
          </table>`}</div>
          <datalist id="bec-cuentas">${contables.map((x) => `<option value="${esc(x.nombre)} — ${esc(x.codigo)}"></option>`).join('')}</datalist>
        </section>` : `<section class="bm-bloque bec-vacio">${ctx.vacio(`Arrastra a esta pantalla el estado de cuenta de ${MESES[f.mes - 1]} ${f.anio} descargado de la banca en línea (Excel o CSV). Se reconocen las columnas Fecha, Documento, Descripción, Débito, Crédito y Saldo de Banco Industrial, Banrural, G&T, BAM y otros; si tu banco usa otros encabezados, usa la plantilla.`, 'ti-file-spreadsheet')}</section>${revs.some((x) => !x.reaplicado_en) ? `<section class="bm-bloque bec-cargados"><h4><i class="ti ti-history" aria-hidden="true"></i> Cargas reversadas que puedes volver a aplicar</h4>${tablaRevs(revs.filter((x) => !x.reaplicado_en))}</section>` : ''}${listaCargados()}`}
      </div>`;
      if (ocupado) ctx.pDet.querySelectorAll('button, input, select').forEach((x) => { x.disabled = true; });
    }
    // Descripción en dos renglones: la del banco y, después de «—», lo anotado (cliente, factura, ID).
    const desc2 = (d) => { const s = String(d || ''), k = s.indexOf(' — '); return k < 0 ? `<span class="bec-d1">${esc(s)}</span>` : `<span class="bec-d1">${esc(s.slice(0, k))}</span><span class="bec-d2">${esc(s.slice(k + 3))}</span>`; };
    // Estado de la línea que solo está en el banco: por liquidar, en liquidación (borrador descuadrado) o cuadrada sin crear.
    const AREAS = { CHEQUE: ['Cheque', 'Cheques', 'ti-writing-sign'], DEPOSITO: ['Depósito', 'Depósitos', 'ti-cash-banknote'], NOTA_DEBITO: ['Nota de débito', 'Notas de débito', 'ti-file-minus'], NOTA_CREDITO: ['Nota de crédito', 'Notas de crédito', 'ti-file-plus'], BOLETA: ['Boleta de pago', 'Boletas de Pago a Proveedores', 'ti-receipt-2'], RECIBO: ['Recibo de cliente', 'Recibos de clientes', 'ti-receipt'], ESTADO_CUENTA: ['Otro estado de cuenta', 'Carga Estado de Cuenta Bancario', 'ti-file-spreadsheet'] };
    // Las notas que el banco describe como transferencia o ACH se muestran como transferencia.
    const areaDe = (x, l) => (/^NOTA_/.test(x.area) && /transf|traspaso|\bach\b/i.test(l?.descripcion || '') ? 'Transferencia' : AREAS[x.area]?.[0] || x.area);
    const cuentaTx = (id) => { const c = cuentas.find((x) => x.id === id); return c ? ctx.nombreCuentaBancaria(c) : ''; };
    // Documento bancario de la línea: el enlazado o, si está por revisar, donde aparece registrado.
    const DOC_BANCO = ['CHEQUE', 'DEPOSITO', 'NOTA_DEBITO', 'NOTA_CREDITO'];
    const docDe = (l) => l.movimiento_id || (l.estado === 'PENDIENTE' && (regs.get(l.id) || []).find((x) => DOC_BANCO.includes(x.area))?.registro_id) || null;
    function irDoc(l) {
      const id = docDe(l); if (!id) return '';
      const x = pols.get(id), n = x && `${String(x.mes).padStart(2, '0')}-${x.numero}`;
      return `<button type="button" class="bec-ir" data-ir-doc="${id}" title="${x ? 'Ir a la póliza donde quedó contabilizado' : 'Ir al documento: todavía no tiene póliza'}"><i class="ti ${x ? 'ti-book-2' : 'ti-external-link'}" aria-hidden="true"></i><span>${x ? `<small>Póliza</small><b data-no-traducir>${n}</b>` : '<small>Sin póliza</small><b>Documento</b>'}</span></button>`;
    }
    function abrirDoc(id) {
      const x = pols.get(id), D = window.DETALLE; if (!x) return D.abrir(D.doc.banco(id));
      return D.abrir(async () => ({ ...await D.doc.partida(x.partida_id)(), ...(x.resumen ? { nota: 'Póliza resumen del sistema anterior: contabiliza juntos los documentos de este tipo del mes, por eso no aparece el número de cada uno.' } : {}) }));
    }
    const yaReg = (l) => (l.estado === 'PENDIENTE' ? (regs.get(l.id) || []).filter((x) => x.exacto) : []);
    function estadoReg(l) {
      const rs = regs.get(l.id); if (!rs?.length) return '';
      const x = rs[0], otra = x.cuenta_bancaria_id && x.cuenta_bancaria_id !== f.cuenta;
      return `<button type="button" class="bec-reg-b ${x.exacto ? 'si' : 'quiza'}" data-reg="${l.id}" title="Ver dónde está registrado"><span><i class="ti ${x.exacto ? 'ti-circle-check' : 'ti-help-circle'}" aria-hidden="true"></i> ${x.exacto ? 'Ya registrado' : 'Posible registro'}${rs.length > 1 ? ` · ${rs.length}` : ''}</span><small><span>${esc(areaDe(x, l))}</span>${x.exacto && x.documento === l.documento ? '' : ` <span data-no-traducir>${esc(x.documento || '')}</span>`}${otra ? ` · <span data-no-traducir>${esc(cuentaTx(x.cuenta_bancaria_id).split(' · ')[0])}</span>` : ''}</small></button>`;
    }
    function estadoPend(l) {
      if (boletas.has(l.boleta_id)) return `<button type="button" class="bec-chip az bec-bol" data-l="${l.id}" data-op="boleta" title="El débito corresponde a la boleta de pago registrada: ábrela para contabilizarla y cuadrar la línea"><i class="ti ti-receipt-2" aria-hidden="true"></i> Boleta lote ${esc(boletas.get(l.boleta_id).lote)}</button>`;
      const rg = estadoReg(l); if (rg && !l.liquidacion) return rg;
      if (!l.liquidacion) return '<span class="bec-chip amb" title="Solo está en el banco: falta liquidarla, enlazarla o ignorarla"><i class="ti ti-alert-circle" aria-hidden="true"></i> Por liquidar</span>';
      const dif = q2(Number(l.debito || l.credito) - sumaBorrador(l.liquidacion));
      return Math.abs(dif) < 0.005 ? '<span class="bec-chip az" title="El detalle guardado cuadra con la línea: falta crear el documento"><i class="ti ti-circle-check" aria-hidden="true"></i> Cuadrada · por crear</span>'
        : `<span class="bec-chip rj" title="Detalle guardado sin cuadrar: no se puede liquidar"><i class="ti ti-progress" aria-hidden="true"></i> En liquidación · ${dif > 0 ? 'falta' : 'excede'} ${fmt.monto(Math.abs(dif))}</span>`;
    }
    function fila(l, ed) {
      const x = mov(l.movimiento_id), ab = abierta === l.id, enlace = window.DETALLE.attr(l.movimiento_id ? window.DETALLE.doc.banco(l.movimiento_id) : null);
      const sis = l.estado === 'ENLAZADA' ? `<span class="bec-mov"><i class="ti ${l.automatica ? 'ti-link' : 'ti-hand-click'}" aria-hidden="true" title="${l.automatica ? 'Enlace automático' : 'Enlace manual o nota registrada'}"></i><b>${esc(etqMov(x) || 'Documento')}</b><small>${detMov(x)}</small>${x?.fecha_operacion ? `<small class="bec-reg"><i class="ti ti-circle-check" aria-hidden="true"></i> Registrado el ${diaLocal(x.fecha_operacion)}</small>` : ''}</span>${boletas.has(l.boleta_id) ? `<button type="button" class="bec-chip az bbp-marca" data-bolv="${l.boleta_id}" title="Ver la boleta de pago"><i class="ti ti-receipt-2" aria-hidden="true"></i> Boleta lote ${esc(boletas.get(l.boleta_id).lote)}</button>` : ''}`
        : l.estado === 'IGNORADA' ? '<span class="bec-chip gr"><i class="ti ti-eye-off" aria-hidden="true"></i> Ignorada</span>' : estadoPend(l);
      const acc = !ed ? '' : l.estado === 'PENDIENTE'
        ? `<button type="button" class="boton primario-sm" data-l="${l.id}" data-op="liquidar" title="${tipoDe(l) === 'PROVEEDOR' ? 'Liquidar facturas de compra de uno o varios proveedores' : 'Liquidar facturas de venta de uno o varios clientes'}"><i class="ti ti-receipt-2" aria-hidden="true"></i> Liquidar</button><button type="button" class="boton secundario-sm" data-l="${l.id}" data-op="abrir" title="Enlazar o registrar">${ab ? '<i class="ti ti-chevron-up" aria-hidden="true"></i>' : '<i class="ti ti-link-plus" aria-hidden="true"></i><span class="bec-txt"> Resolver</span>'}</button><button type="button" class="icono-boton" data-l="${l.id}" data-op="ignorar" title="Ignorar la línea"><i class="ti ti-eye-off" aria-hidden="true"></i></button>`
        : `<button type="button" class="icono-boton" data-l="${l.id}" data-op="soltar" title="${l.estado === 'IGNORADA' ? 'Volver a revisar' : 'Quitar el enlace'}"><i class="ti ${l.estado === 'IGNORADA' ? 'ti-eye' : 'ti-unlink'}" aria-hidden="true"></i></button>`;
      return `<tr class="bec-${l.estado.toLowerCase()} ${ab ? 'abierta' : ''}"><td>${fmt.fechaDia(l.fecha)}</td><td>${esc(l.documento || '')}</td><td class="bec-desc" title="${esc(l.descripcion || '')}">${desc2(l.descripcion)}</td>
        <td class="num bec-deb"${l.debito > 0 ? enlace : ''}>${l.debito > 0 ? fmt.monto(l.debito) : ''}</td><td class="num bec-cre"${l.credito > 0 ? enlace : ''}>${l.credito > 0 ? fmt.monto(l.credito) : ''}</td><td class="num bec-sal">${l.saldo != null ? fmt.monto(l.saldo) : ''}</td>
        <td><div class="bec-ed"><div>${sis}</div>${irDoc(l)}</div></td><td class="bec-c-tt">${celdaTipo(l, ed)}</td><td class="bec-c-ter">${celdaTer(l, ed, x)}</td><td class="bec-c-acc">${acc}</td></tr>${ab ? `<tr class="bec-resolver"><td colspan="10">${resolver(l)}</td></tr>` : ''}`;
    }
    // Columna Proveedor / Cliente: la línea enlazada muestra el tercero del documento; la que solo está en el banco,
    // la lista de valores de proveedores (débitos) o de clientes (créditos).
    // Línea pagada con boleta: todos sus proveedores con las facturas y el valor de cada uno.
    const pagosBol = (l) => { const ps = boletas.get(l.boleta_id)?.pagos || []; return ps.length ? `<div class="bec-pagos">${ps.map((p) => `<div><b>${esc(p.proveedor || 'Sin proveedor')}</b><em>${fmt.monto(p.monto)}</em><small>${p.facturas ? `Fac. ${esc(p.facturas)}` : 'Sin factura'}${p.sin_registrar ? ' · por registrar' : ''}</small></div>`).join('')}</div>` : ''; };
    function celdaTer(l, ed, x) {
      if (l.estado !== 'IGNORADA' && boletas.has(l.boleta_id)) { const h = pagosBol(l); if (h) return h; }
      if (l.estado === 'ENLAZADA') return x ? `<span class="bec-ter-n" title="${esc(x.tercero_nombre || x.deposito_por || '')}">${esc(x.tercero_nombre || x.deposito_por || '')}</span>` : '';
      if (l.estado !== 'PENDIENTE') return '';
      const t = tipoDe(l), ter = terceroDe(l), et = t === 'PROVEEDOR' ? 'Proveedor' : 'Cliente';
      if (!ed) return ter ? `<span class="bec-ter-n">${esc(ter.nombre)}</span>` : '';
      return `<div class="bec-ter"><i class="ti ti-search" aria-hidden="true"></i>
        <input data-tercero="${l.id}" data-lov="${t}" value="${ter ? esc(etqTer(ter)) : ''}" placeholder="Buscar ${et.toLowerCase()}…" aria-label="${et} de la línea" autocomplete="off"></div>`;
    }

    // Columna Tipo: si la línea es de un proveedor o de un cliente; define la lista de valores de la columna siguiente.
    function celdaTipo(l, ed) {
      if (l.estado === 'IGNORADA') return '';
      const t = l.estado === 'ENLAZADA' ? l.tercero_tipo : tipoDe(l);
      if (l.estado !== 'PENDIENTE' || !ed) return t ? `<span class="bec-tt ${t === 'PROVEEDOR' ? 'pv' : 'cl'}">${ET_TIPO[t]}</span>` : '';
      return `<select class="bec-tsel ${t === 'PROVEEDOR' ? 'pv' : 'cl'}" data-ttipo="${l.id}" aria-label="Tipo de la línea">${Object.entries(ET_TIPO).map(([k, v]) => `<option value="${k}" ${t === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
    }

    // ---------- Lista de valores de proveedores o clientes (nombre, código y NIT), como la del sistema anterior ----------
    let lov = null;
    function lovPanel() {
      let p = document.getElementById('bec-lov');
      if (!p) {
        p = document.createElement('div'); p.id = 'bec-lov'; p.className = 'bec-lov'; p.setAttribute('role', 'listbox'); p.hidden = true; document.body.appendChild(p);
        p.addEventListener('mousedown', (e) => { const o = e.target.closest('[data-i]'); e.preventDefault(); if (o) lovElegir(Number(o.dataset.i)); });
      }
      return p;
    }
    function lovMostrar(input) {
      const tipo = input.dataset.lov, lista = terceros[tipo] || [], exacto = lista.some((x) => etqTer(x) === input.value), q = exacto ? '' : normal(input.value);
      const todos = q ? lista.filter((x) => normal(`${x.nombre} ${x.codigo ?? ''} ${x.nit}`).includes(q)) : lista, items = todos.slice(0, 100);
      lov = { input, tipo, items, idx: 0 };
      const p = lovPanel(), r = input.getBoundingClientRect(), w = Math.max(r.width, 520), arriba = r.bottom + 340 > innerHeight && r.top > 340;
      p.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`; p.style.width = `${w}px`;
      p.style.top = arriba ? 'auto' : `${r.bottom + 3}px`; p.style.bottom = arriba ? `${innerHeight - r.top + 3}px` : 'auto';
      p.innerHTML = `<div class="bec-lov-cab"><span>Nombre</span><span>${ET_TIPO[tipo]}</span><span>NIT</span></div><div class="bec-lov-l">${items.map((x, i) => `<div class="bec-lov-o ${i === 0 ? 'act' : ''}" data-i="${i}" role="option"><span>${esc(x.nombre)}</span><span>${esc(String(x.codigo ?? ''))}</span><span>${esc(x.nit)}</span></div>`).join('') || '<p class="bec-lov-vacio">Sin coincidencias</p>'}</div>
        <div class="bec-lov-pie">${todos.length > items.length ? `${items.length} de ${todos.length} · escribe para filtrar` : `${todos.length} ${tipo === 'PROVEEDOR' ? (todos.length === 1 ? 'proveedor' : 'proveedores') : (todos.length === 1 ? 'cliente' : 'clientes')}`}</div>`;
      p.hidden = false;
    }
    function lovMarcar(i) { if (!lov || !lov.items.length) return; lov.idx = (i + lov.items.length) % lov.items.length; const p = lovPanel(); p.querySelectorAll('.bec-lov-o').forEach((o, k) => o.classList.toggle('act', k === lov.idx)); p.querySelector('.bec-lov-o.act')?.scrollIntoView({ block: 'nearest' }); }
    function lovCerrar() { const p = document.getElementById('bec-lov'); if (p) p.hidden = true; lov = null; }
    function lovElegir(i) { const x = lov?.items[i]; if (!x) return; const inp = lov.input; inp.value = etqTer(x); lovCerrar(); inp.dispatchEvent(new Event('change', { bubbles: true })); }
    cont.addEventListener('focusin', (e) => { if (e.target.dataset?.lov) { e.target.select?.(); lovMostrar(e.target); } });
    cont.addEventListener('input', (e) => { if (e.target.dataset?.lov) lovMostrar(e.target); });
    cont.addEventListener('focusout', (e) => { if (e.target.dataset?.lov) setTimeout(() => { if (lov?.input === e.target && document.activeElement !== e.target) lovCerrar(); }, 120); });
    cont.addEventListener('keydown', (e) => {
      if (!lov || e.target !== lov.input) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); lovMarcar(lov.idx + (e.key === 'ArrowDown' ? 1 : -1)); }
      else if (e.key === 'Enter') { e.preventDefault(); lovElegir(lov.idx); }
      else if (e.key === 'Escape') { e.stopImmediatePropagation(); lovCerrar(); }
    });
    cont.addEventListener('scroll', () => { if (lov) lovCerrar(); }, true);

    // ---------- Ventana de liquidación: un solo documento paga (o cobra) facturas de uno o varios proveedores (o clientes) ----------
    async function docsDe(t, ter) {
      const loc = ctx.sel.loc, ccb = cb(), iso = monedaCta()?.iso;
      const cta = (saldo, m, tc) => (m === ccb.moneda_id ? q2(saldo) : iso === 'GTQ' ? q2(saldo * (Number(tc) || 1)) : null);
      const filtro = (campo, cod) => `${campo}_id.eq.${ter.id}${ter.codigo != null && ter.codigo !== '' ? `,and(${campo}_id.is.null,${campo}_codigo.eq.${ter.codigo})` : ''}`;
      if (t === 'PROVEEDOR') {
        const { data, error } = await sb.from('compras_saldo').select('id, numero, tipo_documento, serie, documento, fecha_documento, fecha_vencimiento, neto, pendiente, moneda_id, tipo_cambio, cuenta_pagar_id')
          .eq('localidad_id', loc).eq('estado', 'ACTIVA').gt('pendiente', 0).or(filtro('proveedor')).order('fecha_documento').order('numero').limit(500);
        if (error) throw error;
        return (data || []).map((c) => ({ id: c.id, doc: `${c.tipo_documento ? `${c.tipo_documento} ` : ''}${c.serie ? `${c.serie}-` : ''}${c.documento || ''}`, sub: `Compra ${c.numero}`, fecha: c.fecha_documento, vence: c.fecha_vencimiento,
          total: Number(c.neto), saldo: Number(c.pendiente), otra: c.moneda_id !== ccb.moneda_id ? ctx.moneda(c.moneda_id)?.iso : '', cta: cta(c.pendiente, c.moneda_id, c.tipo_cambio), cpag: c.cuenta_pagar_id, sel: false, abono: 0 }));
      }
      const { data, error } = await sb.from('facturas_venta').select('id, numero, serie, numero_dte, fecha_emision, fecha_cobro, total, saldo, moneda_id, tipo_cambio')
        .eq('localidad_id', loc).neq('estado', 'ANULADA').gt('saldo', 0).or(filtro('cliente')).order('fecha_emision').order('numero').limit(500);
      if (error) throw error;
      return (data || []).map((v) => ({ id: v.id, doc: v.serie ? `${v.serie}-${v.numero_dte || ''}` : `Interna ${v.numero}`, sub: `Factura ${v.numero}`, fecha: String(v.fecha_emision || '').slice(0, 10), vence: v.fecha_cobro,
        total: Number(v.total), saldo: Number(v.saldo), otra: v.moneda_id !== ccb.moneda_id ? ctx.moneda(v.moneda_id)?.iso : '', cta: cta(v.saldo, v.moneda_id, v.tipo_cambio), sel: false, abono: 0 }));
    }
    const liqMal = () => (liq.tipo === 'PROVEEDOR') !== (Number(liq.l.debito) > 0);
    const liqValor = () => q2(Number(liq.l.debito) || Number(liq.l.credito));
    const subG = (g) => q2(g.docs.reduce((t, d) => t + (d.sel ? Number(d.abono) || 0 : 0), 0) + g.sin.reduce((t, x) => t + (Number(x.abono) || 0), 0));
    const liqAplicado = () => q2(liq.grupos.reduce((t, g) => t + subG(g), 0));
    // Cuentas de integración CXP y CXC de la empresa (contrapartida de facturas y valores sin factura).
    let integ = { loc: null, CXP: null, CXC: null };
    async function cargarInteg() {
      if (integ.loc === ctx.sel.loc) return;
      integ = { loc: ctx.sel.loc, CXP: null, CXC: null };
      try { const { data } = await sb.from('cuentas_integracion').select('clave, cuenta_codigo').eq('localidad_id', ctx.sel.loc).in('clave', ['CXP', 'CXC']); (data || []).forEach((r) => { integ[r.clave] = contables.find((x) => x.codigo === r.cuenta_codigo) || null; }); } catch { /* sin integración: la operación contable lo indica */ }
    }
    const falta592 = (e) => /liquidacion|sin_factura/.test(e?.message || '');
    const AVISO592 = 'Falta instalar el script 592 (valores sin factura y borrador de la liquidación) en Supabase.';
    // Suma del borrador guardado de una línea (estado de la línea en la tabla).
    const sumaBorrador = (b) => q2((b?.grupos || []).reduce((t, g) => t + (g.docs || []).reduce((u, d) => u + (Number(d.abono) || 0), 0) + (g.sin || []).reduce((u, d) => u + (Number(d.abono) || 0), 0), 0));
    // Reparte lo que falta de la línea entre las facturas sin marcar, de la más antigua a la más reciente.
    function repartir(grupos) {
      let resta = q2(liqValor() - liqAplicado());
      grupos.forEach((g) => g.docs.forEach((d) => { if (resta <= 0 || d.sel || d.cta == null) return; d.sel = true; d.abono = Math.min(d.cta, resta); resta = q2(resta - d.abono); }));
    }
    async function abrirLiq(l, ter) {
      liq = { l, tipo: tipoDe(l), grupos: [], act: 0, filtro: '', sug: [], desc: '', error: '', ocupado: false, borrador: false };
      pintarLiq();
      await cargarInteg();
      const b = l.liquidacion && l.liquidacion.tipo === liq.tipo ? l.liquidacion : null;
      if (b) {
        liq.desc = b.desc || ''; liq.borrador = true;
        for (const gg of b.grupos || []) { const t = (terceros[liq.tipo] || []).find((x) => x.id === gg.id); if (t && liq) await agregarGrupo(t, gg); }
        if (liq) liq.act = 0;
      }
      if (liq && ter && !liq.grupos.some((g) => g.ter.id === ter.id)) await agregarGrupo(ter);
      if (!liq) return;
      pintarLiq(); sugerir();
      if (!ter && !b) cont.querySelector('[data-liq-add]')?.focus();
    }
    // Sugerencias: proveedores o clientes cuyo nombre o NIT aparece en la descripción de la línea, y los que tienen una
    // factura pendiente por el mismo valor de la línea.
    async function sugerir() {
      const yo = liq; if (!yo || liqMal()) return;
      const lista = terceros[yo.tipo] || [], desc = ` ${normal(`${yo.l.descripcion || ''} ${yo.l.documento || ''}`)} `, dig = String(yo.l.descripcion || '').replace(/\D+/g, ' ');
      const vacias = new Set(['sociedad', 'anonima', 's', 'a', 'sa', 'de', 'la', 'el', 'y', 'cia', 'ltda', 'servicios', 'empresa', 'comercial', 'grupo']);
      const sug = new Map();
      lista.forEach((x) => {
        const core = normal(x.nombre).split(' ').filter((w) => w.length > 2 && !vacias.has(w)).join(' ');
        const nit = String(x.nit || '').replace(/\D/g, '');
        if ((core.length >= 5 && desc.includes(` ${core} `)) || (nit.length >= 6 && ` ${dig} `.includes(` ${nit} `))) sug.set(x.id, { ter: x, motivo: 'Aparece en la descripción' });
      });
      try {
        const v = liqValor(), prov = yo.tipo === 'PROVEEDOR';
        const r = await (prov
          ? sb.from('compras_saldo').select('proveedor_id, proveedor_codigo, pendiente').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVA').gte('pendiente', v - 0.005).lte('pendiente', v + 0.005).limit(8)
          : sb.from('facturas_venta').select('cliente_id, cliente_codigo, saldo').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').gte('saldo', v - 0.005).lte('saldo', v + 0.005).limit(8));
        (r.data || []).forEach((c) => {
          const id = prov ? c.proveedor_id : c.cliente_id, cod = prov ? c.proveedor_codigo : c.cliente_codigo;
          const x = lista.find((t) => (id ? t.id === id : cod != null && String(t.codigo) === String(cod)));
          if (x && !sug.has(x.id)) sug.set(x.id, { ter: x, motivo: 'Tiene una factura por el mismo valor' });
        });
      } catch { /* las sugerencias son una ayuda: si fallan no se muestran */ }
      if (liq !== yo) return;
      yo.sug = [...sug.values()].slice(0, 6); pintarLiq();
    }
    async function agregarGrupo(ter, guardado) {
      const k = liq.grupos.findIndex((g) => g.ter.id === ter.id);
      if (k >= 0) { liq.act = k; liq.error = ''; return pintarLiq(); }
      const g = { ter, docs: [], sin: [], cargando: true }; liq.grupos.push(g); liq.act = liq.grupos.length - 1; liq.filtro = ''; liq.error = ''; pintarLiq();
      try { g.docs = await docsDe(liq.tipo, ter); } catch (e) { liq.error = window.UI.traducirError(e); }
      if (!liq) return;
      g.cargando = false;
      if (guardado) {
        g.docs.forEach((d) => { const x = (guardado.docs || []).find((y) => y.id === d.id); if (x && d.cta != null) { d.sel = true; d.abono = Math.min(d.cta, Number(x.abono) || 0); } });
        g.sin = (guardado.sin || []).map((x) => { const c = contables.find((y) => y.id === x.cuenta_id) || null; return { abono: Number(x.abono) || 0, ref: x.ref || '', cta: c, txt: c ? `${c.nombre} — ${c.codigo}` : '' }; });
      } else {
        repartir([g]);
        // Sin facturas pendientes: se propone el valor sin factura por lo que falta de la línea.
        if (!g.docs.length) { const resta = q2(liqValor() - liqAplicado()); g.sin.push({ abono: resta > 0 ? resta : 0, ref: '', cta: null, txt: '' }); }
      }
      pintarLiq();
    }
    function cerrarLiq() { liq = null; lovCerrar(); cont.querySelector('.bec-liq-velo')?.remove(); }
    // Operación contable que respalda la liquidación (la misma que genera banco_ec_liquidar).
    function partidaLiq() {
      const prov = liq.tipo === 'PROVEEDOR', clave = prov ? 'CXP' : 'CXC', def = integ[clave], ccb = cb();
      const cbc = contables.find((x) => x.id === ccb?.cuenta_id) || (ccb?.cuenta_id ? { id: ccb.cuenta_id, codigo: '', nombre: 'Cuenta contable del banco' } : null);
      const m = new Map();
      const add = (c, v, concepto, falta) => { const k = c ? `c${c.id}` : `f${falta}`; const r = m.get(k) || { c, v: 0, conceptos: new Set(), falta: c ? '' : falta }; r.v = q2(r.v + v); r.conceptos.add(concepto); m.set(k, r); };
      liq.grupos.forEach((g) => {
        g.docs.forEach((d) => { if (!d.sel || !(Number(d.abono) > 0)) return;
          const c = prov && d.cpag ? contables.find((x) => x.id === d.cpag) || { id: d.cpag, codigo: '', nombre: 'Cuenta por pagar de la compra' } : def;
          add(c, Number(d.abono), prov ? 'Compras pagadas' : 'Facturas cobradas', `Define la cuenta de integración ${clave}`); });
        g.sin.forEach((x) => { if (!(Number(x.abono) > 0)) return; add(x.cta || def, Number(x.abono), 'Sin factura', `Indica la cuenta del valor sin factura o define la de integración ${clave}`); });
      });
      const tot = liqAplicado(), contra = [...m.values()].map((r) => ({ ...r, concepto: [...r.conceptos].join(' · ') }));
      const banco = { c: cbc, v: tot, concepto: `Banco · ${prov ? 'nota de débito' : 'depósito'}`, falta: cbc ? '' : 'La cuenta bancaria no tiene cuenta contable' };
      return prov ? [...contra.map((r) => ({ ...r, debe: r.v, haber: 0 })), { ...banco, debe: 0, haber: tot }] : [{ ...banco, debe: tot, haber: 0 }, ...contra.map((r) => ({ ...r, debe: 0, haber: r.v }))];
    }
    function totalesLiq() {
      const v = liqValor(), a = liqAplicado(), dif = q2(v - a), sim = monedaCta()?.simbolo || 'Q', prov = liq.tipo === 'PROVEEDOR';
      const n = liq.grupos.reduce((t, g) => t + g.docs.filter((d) => d.sel).length, 0), ns = liq.grupos.reduce((t, g) => t + g.sin.filter((x) => Number(x.abono) > 0).length, 0);
      const nt = liq.grupos.filter((g) => subG(g) > 0).length;
      const k = cont.querySelector('.bec-liq-k'); if (!k) return;
      const ok = Math.abs(dif) < 0.005, pct = v ? Math.min(100, (a / v) * 100) : 0;
      const faltaCta = partidaLiq().some((r) => r.falta && (r.debe || r.haber));
      k.className = `bec-liq-k ${ok ? 'ok' : dif < 0 ? 'exc' : ''}`;
      k.innerHTML = `<div><small>Línea del banco · ${Number(liq.l.debito) > 0 ? 'débito' : 'crédito'}</small><b>${sim} ${fmt.monto(v)}</b></div>
        <div><small>Aplicado · ${n} factura${n === 1 ? '' : 's'}${ns ? ` y ${ns} sin factura` : ''} de ${nt} ${prov ? `proveedor${nt === 1 ? '' : 'es'}` : `cliente${nt === 1 ? '' : 's'}`}</small><b>${sim} ${fmt.monto(a)}</b></div>
        <div class="bec-liq-dif"><small>${ok ? (faltaCta ? 'Cuadrado · falta una cuenta contable' : 'Cuadrado · se puede liquidar') : dif < 0 ? 'Excede la línea · no se puede liquidar' : 'Por aplicar · no se puede liquidar'}</small><b>${ok ? '<i class="ti ti-circle-check" aria-hidden="true"></i> ' : ''}${sim} ${fmt.monto(Math.abs(dif))}</b></div>
        <div class="bec-liq-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><span style="width:${pct}%"></span></div>`;
      // Operación contable
      const ps = partidaLiq(), faltan = ps.filter((r) => r.falta && (r.debe || r.haber)), td = q2(ps.reduce((t, r) => t + r.debe, 0)), th = q2(ps.reduce((t, r) => t + r.haber, 0));
      const pt = cont.querySelector('.bec-liq-ptd');
      if (pt) pt.innerHTML = a > 0 ? `<table><thead><tr><th>Cuenta</th><th>Nombre</th><th>Concepto</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead>
        <tbody>${ps.filter((r) => r.debe || r.haber).map((r) => `<tr class="${r.falta ? 'falta' : ''}"><td class="bec-liq-cod">${r.c ? esc(r.c.codigo) : '<i class="ti ti-alert-triangle" aria-hidden="true"></i>'}</td><td>${r.c ? esc(r.c.nombre) : esc(r.falta)}</td><td class="bec-liq-con">${esc(r.concepto)}</td><td class="num">${r.debe ? fmt.monto(r.debe) : ''}</td><td class="num">${r.haber ? fmt.monto(r.haber) : ''}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="3">${prov ? 'Nota de débito' : 'Depósito'} · partida al crear el documento</td><td class="num">${fmt.monto(td)}</td><td class="num">${fmt.monto(th)}</td></tr></tfoot></table>`
        : '<p class="bec-liq-ptv">La operación contable aparece al marcar facturas o agregar valores sin factura.</p>';
      const b = cont.querySelector('[data-liq="crear"]');
      if (b) { b.disabled = liq.ocupado || !(n + ns) || !ok || liqMal() || faltan.length > 0; b.title = liqMal() ? 'El tipo no corresponde a la línea' : !(n + ns) ? 'Marca facturas o agrega un valor sin factura' : !ok ? 'El detalle debe sumar exactamente la línea del banco' : faltan.length ? faltan[0].falta : ''; }
      liq.grupos.forEach((g, i) => { const x = cont.querySelector(`[data-liq-sub="${i}"]`); if (x) { const m = subG(g); x.textContent = m ? `${sim} ${fmt.monto(m)}` : ''; x.hidden = !m; } });
      cont.querySelectorAll('[data-liq-queda]').forEach((c) => { const [i, j] = c.dataset.liqQueda.split(':').map(Number), d = liq.grupos[i]?.docs[j]; if (d) c.textContent = fmt.monto(q2((d.cta ?? d.saldo) - (d.sel ? Number(d.abono) || 0 : 0))); });
    }
    const hoyIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    function filasLiq() {
      const i = liq.act, g = liq.grupos[i]; if (!g) return '';
      const q = normal(liq.filtro), hoy = hoyIso();
      const vis = g.docs.map((d, j) => [d, j]).filter(([d]) => !q || normal(`${d.doc} ${d.sub} ${fmt.fechaDia(d.fecha)} ${d.total}`).includes(q));
      if (!vis.length) return `<tr><td colspan="8" class="bec-liq-nada">Ninguna factura coincide con «${esc(liq.filtro)}».</td></tr>`;
      return vis.map(([d, j]) => {
        const venc = d.vence && String(d.vence).slice(0, 10) < hoy;
        return `<tr class="${d.sel ? 'sel' : ''}"><td class="bec-liq-ck"><input type="checkbox" data-liq-sel="${i}:${j}" ${d.sel ? 'checked' : ''} ${d.cta == null ? 'disabled title="En otra moneda que la cuenta"' : ''} aria-label="Liquidar ${esc(d.doc)}"></td>
          <td><b>${esc(d.doc)}</b><small>${esc(d.sub)}${d.otra ? ` · ${esc(d.otra)}` : ''}</small></td><td>${fmt.fechaDia(d.fecha)}</td>
          <td>${d.vence ? `<span class="${venc ? 'bec-liq-venc' : ''}" ${venc ? 'title="Vencida"' : ''}>${fmt.fechaDia(d.vence)}</span>` : '—'}</td>
          <td class="num">${fmt.monto(d.total)}</td><td class="num">${d.cta == null ? fmt.monto(d.saldo) : fmt.monto(d.cta)}</td>
          <td class="num"><input type="number" step="0.01" min="0" data-liq-abono="${i}:${j}" value="${d.sel ? Number(d.abono).toFixed(2) : ''}" ${d.sel ? '' : 'disabled'} placeholder="—" aria-label="Abono a ${esc(d.doc)}"></td>
          <td class="num bec-liq-queda" data-liq-queda="${i}:${j}"></td></tr>`;
      }).join('');
    }
    function pintarLiq() {
      if (!liq) return;
      const l = liq.l, prov = liq.tipo === 'PROVEEDOR', et = prov ? 'proveedor' : 'cliente', ets = prov ? 'proveedores' : 'clientes', sim = monedaCta()?.simbolo || 'Q';
      if (liq.act >= liq.grupos.length) liq.act = Math.max(0, liq.grupos.length - 1);
      const ga = liq.grupos[liq.act];
      let velo = cont.querySelector('.bec-liq-velo');
      if (!velo) { velo = document.createElement('div'); velo.className = 'modal-velo bec-liq-velo'; cont.appendChild(velo); }
      const enfocado = document.activeElement?.matches?.('[data-liq-filtro]');
      const tarjeta = (g, i) => {
        const saldo = g.docs.reduce((t, d) => t + (d.cta || 0), 0);
        return `<li class="bec-liq-t ${i === liq.act ? 'act' : ''} ${!g.cargando && !g.docs.length ? 'vacio' : ''}">
          <button type="button" class="bec-liq-tb" data-liq="ver" data-g="${i}" aria-pressed="${i === liq.act}">
            <b>${esc(g.ter.nombre)}</b><small>${esc(String(g.ter.codigo ?? ''))}${g.ter.nit ? ` · NIT ${esc(g.ter.nit)}` : ''}</small>
            <small class="bec-liq-tm">${g.cargando ? 'Buscando facturas…' : g.docs.length ? `${g.docs.length} pendiente${g.docs.length === 1 ? '' : 's'} · ${sim} ${fmt.monto(saldo)}` : 'Sin facturas pendientes'}</small>
            <em data-liq-sub="${i}" hidden></em></button>
          <button type="button" class="icono-boton bec-liq-tx" data-liq="quitar" data-g="${i}" title="Quitar del pago" aria-label="Quitar ${esc(g.ter.nombre)}"><i class="ti ti-x" aria-hidden="true"></i></button></li>`;
      };
      const sugs = liq.sug.filter((s) => !liq.grupos.some((g) => g.ter.id === s.ter.id));
      const panel = !ga
        ? `<div class="bec-liq-blanco"><i class="ti ti-${prov ? 'building-store' : 'users'}" aria-hidden="true"></i><b>Agrega el primer ${et}</b>
            <p>Búscalo a la izquierda por nombre, código o NIT${sugs.length ? ', o elige una de las sugerencias' : ''}. Un solo documento puede liquidar facturas de varios ${ets}${prov ? '; por ejemplo, el pago de una tarjeta de crédito' : ''}.</p></div>`
        : `<header class="bec-liq-ph"><div><b>${esc(ga.ter.nombre)}</b><small>${esc(String(ga.ter.codigo ?? ''))}${ga.ter.nit ? ` · NIT ${esc(ga.ter.nit)}` : ''} · facturas ${prov ? 'de compra' : 'de venta'} pendientes</small></div>
            ${ga.docs.length ? `<label class="bec-liq-fil"><i class="ti ti-filter" aria-hidden="true"></i><input data-liq-filtro value="${esc(liq.filtro)}" placeholder="Filtrar facturas" aria-label="Filtrar facturas"></label>
            <button type="button" class="boton secundario-sm" data-liq="repartir" title="Reparte lo que falta entre las facturas sin marcar, de la más antigua a la más reciente"><i class="ti ti-arrows-split-2" aria-hidden="true"></i> Repartir</button>` : ''}</header>
          ${ga.cargando ? '<p class="bec-liq-blanco"><i class="ti ti-loader-2" aria-hidden="true"></i> Buscando sus facturas pendientes…</p>'
            : !ga.docs.length ? `<p class="bec-liq-nofac"><i class="ti ti-file-off" aria-hidden="true"></i> El ${et} no tiene facturas ${prov ? 'de compra' : 'de venta'} con saldo en esta empresa: registra abajo el valor sin factura (anticipo, pago a cuenta o factura todavía no registrada).</p>`
            : `<div class="bec-liq-tb-w"><table class="bec-liq-tabla">
              <thead><tr><th class="bec-liq-ck"><input type="checkbox" data-liq-todas="${liq.act}" ${ga.docs.every((d) => d.sel || d.cta == null) ? 'checked' : ''} aria-label="Marcar todas" title="Marcar todas"></th><th>Factura</th><th>Fecha</th><th>Vence</th><th class="num">Total</th><th class="num">Saldo</th><th class="num">Abono</th><th class="num">Queda</th></tr></thead>
              <tbody>${filasLiq()}</tbody></table></div>`}
          ${ga.cargando ? '' : `<div class="bec-liq-sf">
            <header><b><i class="ti ti-file-dollar" aria-hidden="true"></i> Valores sin factura</b><small>Anticipo, pago a cuenta o factura que todavía no está registrada. Si no indicas la cuenta se usa la de integración ${prov ? 'CXP' : 'CXC'}${integ[prov ? 'CXP' : 'CXC'] ? ` (${esc(integ[prov ? 'CXP' : 'CXC'].codigo)})` : ''}.</small>
              <button type="button" class="boton secundario-sm" data-liq="sin-add"><i class="ti ti-plus" aria-hidden="true"></i> Agregar valor</button></header>
            ${ga.sin.map((x, k) => `<div class="bec-liq-sfl"><input data-sin-ref="${k}" value="${esc(x.ref)}" maxlength="60" placeholder="Referencia: No. de factura, anticipo…" aria-label="Referencia del valor sin factura">
              <input data-sin-cta="${k}" list="bec-cuentas" value="${esc(x.txt)}" placeholder="Cuenta contable (${integ[prov ? 'CXP' : 'CXC'] ? `integración: ${esc(integ[prov ? 'CXP' : 'CXC'].nombre)}` : 'obligatoria: no hay integración'})" aria-label="Cuenta contable del valor sin factura" autocomplete="off">
              <input type="number" step="0.01" min="0" data-sin-val="${k}" value="${Number(x.abono) ? Number(x.abono).toFixed(2) : ''}" placeholder="0.00" aria-label="Valor sin factura">
              <button type="button" class="icono-boton" data-liq="sin-quitar" data-s="${k}" title="Quitar el valor" aria-label="Quitar el valor sin factura"><i class="ti ti-trash" aria-hidden="true"></i></button></div>`).join('')}
          </div>`}`;
      velo.innerHTML = `<div class="modal bec-liq" role="dialog" aria-modal="true" aria-label="${prov ? 'Liquidar pago a proveedores' : 'Liquidar cobro a clientes'}">
        <header class="bec-liq-cab"><span class="bec-liq-ico ${prov ? 'pv' : 'cl'}"><i class="ti ti-${prov ? 'receipt-2' : 'cash'}" aria-hidden="true"></i></span>
          <div class="bec-liq-tit"><h2>${prov ? 'Liquidar pago a proveedores' : 'Liquidar cobro a clientes'}</h2>
            <small><b>${fmt.fechaDia(l.fecha)}</b>${l.documento ? ` · Doc. <b>${esc(l.documento)}</b>` : ''} · <span title="${esc(l.descripcion || '')}">${esc(l.descripcion || '')}</span></small></div>
          <button type="button" class="icono-boton" data-liq="cerrar" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="bec-liq-k"></div>
        ${liqMal() ? `<p class="bec-liq-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${prov ? 'La línea es un crédito del banco (entra dinero): un pago a proveedores sale del banco como débito. Si es un cobro, cambia el tipo de la línea a Cliente.' : 'La línea es un débito del banco (sale dinero): un cobro a clientes entra al banco como crédito. Si es un pago, cambia el tipo de la línea a Proveedor.'}</p>` : ''}
        <div class="bec-liq-cuerpo">
          <aside class="bec-liq-izq">
            <label class="bec-liq-bus"><i class="ti ti-search" aria-hidden="true"></i><input data-liq-add data-lov="${liq.tipo}" placeholder="Agregar ${et}: nombre, código o NIT" autocomplete="off" aria-label="Agregar ${et}"></label>
            <h3>${prov ? 'Proveedores' : 'Clientes'} del ${prov ? 'pago' : 'cobro'} <span>${liq.grupos.length}</span></h3>
            <ul class="bec-liq-lista">${liq.grupos.map(tarjeta).join('') || `<li class="bec-liq-sin">Todavía no hay ${ets}.</li>`}</ul>
            ${sugs.length ? `<h3><i class="ti ti-sparkles" aria-hidden="true"></i> Sugeridos</h3><ul class="bec-liq-sug">${sugs.map((s) => `<li><button type="button" data-liq="sug" data-t="${s.ter.id}" title="${esc(s.motivo)}"><i class="ti ti-plus" aria-hidden="true"></i><span><b>${esc(s.ter.nombre)}</b><small>${esc(s.motivo)}</small></span></button></li>`).join('')}</ul>` : ''}
          </aside>
          <section class="bec-liq-der">${panel}</section>
        </div>
        <section class="bec-liq-op"><h3><i class="ti ti-book-2" aria-hidden="true"></i> Operación contable que respalda la liquidación</h3><div class="bec-liq-ptd"></div></section>
        <p class="modal-error" role="alert">${esc(liq.error || '')}</p>
        <footer class="bec-liq-pie">
          <label class="bec-liq-desc"><span>Descripción del documento</span><input data-liq-desc maxlength="250" value="${esc(liq.desc)}" placeholder="${prov ? 'PAGO' : 'COBRO'} y las facturas liquidadas"></label>
          <small class="bec-liq-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Se crea ${prov ? 'una nota de débito' : 'un depósito'} con la partida de arriba, conciliado con la línea.</small>
          <button type="button" class="boton secundario-sm" data-liq="cerrar">Cancelar</button>
          <button type="button" class="boton secundario-sm" data-liq="borrador" title="Guarda el detalle para terminarlo después; la línea queda en liquidación hasta que cuadre"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar borrador</button>
          <button type="button" class="boton primario" data-liq="crear"><i class="ti ti-${liq.ocupado ? 'loader-2' : 'circle-check'}" aria-hidden="true"></i> ${liq.ocupado ? 'Creando…' : prov ? 'Crear nota de débito y pagar' : 'Crear depósito y cobrar'}</button></footer>
      </div>`;
      totalesLiq();
      if (enfocado) { const f = cont.querySelector('[data-liq-filtro]'); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } }
    }
    async function crearLiq() {
      const mala = liq.grupos.flatMap((g) => g.sin).find((x) => Number(x.abono) > 0 && x.txt.trim() && !x.cta);
      if (mala) { liq.error = `La cuenta «${mala.txt}» no está en el catálogo de la empresa.`; return pintarLiq(); }
      const docs = liq.grupos.flatMap((g) => [...g.docs.filter((d) => d.sel && Number(d.abono) > 0).map((d) => ({ id: d.id, abono: q2(d.abono) })),
        ...g.sin.filter((x) => Number(x.abono) > 0).map((x) => ({ sin_factura: true, tercero_id: g.ter.id, abono: q2(x.abono), referencia: x.ref.trim() || null, cuenta_id: x.cta?.id || null }))]);
      liq.ocupado = true; liq.error = ''; pintarLiq();
      const r = await sb.rpc('banco_ec_liquidar', { p_linea: liq.l.id, p_tipo: liq.tipo, p_docs: docs, p_descripcion: liq.desc.trim() || null, p_tipo_cambio: Number(monedaCta()?.cambio) || 1 });
      if (!liq) return;
      liq.ocupado = false;
      if (r.error) { liq.error = falta591(r.error) ? AVISO591 : /sin factura|detalle suma/.test(r.error.message || '') || !docs.some((x) => x.sin_factura) ? window.UI.traducirError(r.error) : AVISO592; return pintarLiq(); }
      const d = r.data || {};
      liq.l.liquidacion = null; cerrarLiq();
      window.FIN.aviso(`${TIPOS[d.tipo] || 'Documento'} ${d.folio} ${d.tipo === 'DEPOSITO' ? 'creado' : 'creada'}: ${d.terceros > 1 ? `${d.terceros} ${d.tipo === 'DEPOSITO' ? 'clientes' : 'proveedores'}` : d.tercero || ''} · ${d.documentos || ''}${d.partida ? ` · partida ${d.partida}` : ''}`);
      if (d.aviso) setTimeout(() => window.FIN.aviso(d.aviso), 2500);
      abierta = null; return cargar();
    }
    async function guardarBorrador() {
      const vacio = !liq.grupos.length;
      const b = vacio ? null : { tipo: liq.tipo, desc: liq.desc, grupos: liq.grupos.map((g) => ({ id: g.ter.id,
        docs: g.docs.filter((d) => d.sel && Number(d.abono) > 0).map((d) => ({ id: d.id, abono: q2(d.abono) })),
        sin: g.sin.filter((x) => Number(x.abono) > 0 || x.ref.trim()).map((x) => ({ abono: q2(x.abono), ref: x.ref.trim(), cuenta_id: x.cta?.id || null })) })) };
      const r = await sb.from('banco_ec_lineas').update({ liquidacion: b }).eq('id', liq.l.id);
      if (!liq) return;
      if (r.error) { liq.error = falta592(r.error) ? AVISO592 : window.UI.traducirError(r.error); return pintarLiq(); }
      liq.l.liquidacion = b;
      const dif = q2(liqValor() - liqAplicado());
      cerrarLiq(); pintar();
      window.FIN.aviso(vacio ? 'Se quitó el borrador de la liquidación.' : Math.abs(dif) < 0.005 ? 'Borrador guardado: el detalle está cuadrado, falta crear el documento.' : `Borrador guardado: la línea queda en liquidación (${dif > 0 ? 'falta' : 'excede'} ${fmt.monto(Math.abs(dif))}).`);
    }
    // Eventos de la ventana (van dentro de cont: la ventana se agrega a cont).
    cont.addEventListener('click', (e) => {
      if (!liq) return;
      if (e.target.classList.contains('bec-liq-velo')) return cerrarLiq();
      const b = e.target.closest('[data-liq]'); if (!b) return;
      const a = b.dataset.liq;
      if (a === 'cerrar') return cerrarLiq();
      if (a === 'ver') { liq.act = Number(b.dataset.g); liq.filtro = ''; return pintarLiq(); }
      if (a === 'quitar') { const i = Number(b.dataset.g); liq.grupos.splice(i, 1); if (liq.act >= i && liq.act > 0) liq.act -= 1; return pintarLiq(); }
      if (a === 'sug') { const x = (terceros[liq.tipo] || []).find((t) => String(t.id) === b.dataset.t); if (x) agregarGrupo(x); return; }
      if (a === 'repartir') { repartir(liq.grupos); return pintarLiq(); }
      if (a === 'borrador') return guardarBorrador();
      if (a === 'sin-add') { const g = liq.grupos[liq.act]; if (g) { const resta = q2(liqValor() - liqAplicado()); g.sin.push({ abono: resta > 0 ? resta : 0, ref: '', cta: null, txt: '' }); pintarLiq(); cont.querySelector(`[data-sin-ref="${g.sin.length - 1}"]`)?.focus(); } return; }
      if (a === 'sin-quitar') { liq.grupos[liq.act]?.sin.splice(Number(b.dataset.s), 1); return pintarLiq(); }
      if (a === 'crear' && !b.disabled) return crearLiq();
    });
    cont.addEventListener('change', (e) => {
      if (!liq || !e.target.closest('.bec-liq-velo')) return;
      const t = e.target;
      if (t.matches('[data-liq-add]')) {
        const ter = buscarTer(liq.tipo, t.value);
        if (!ter) { liq.error = t.value.trim() ? `«${t.value.trim()}» no está en la lista de ${liq.tipo === 'PROVEEDOR' ? 'proveedores' : 'clientes'} de la empresa.` : ''; return pintarLiq(); }
        return agregarGrupo(ter);
      }
      if (t.dataset.sinCta != null) {
        const x = liq.grupos[liq.act]?.sin[Number(t.dataset.sinCta)]; if (!x) return;
        const txt = t.value.trim(); x.txt = txt; x.cta = txt ? cuentaDe(txt) || null : null;
        if (x.cta && x.cta.movimiento === false) { liq.error = `La cuenta ${x.cta.codigo} no es de movimiento: elige una cuenta de detalle.`; x.cta = null; }
        else liq.error = txt && !x.cta ? `La cuenta «${txt}» no está en el catálogo de la empresa.` : '';
        if (x.cta) x.txt = `${x.cta.nombre} — ${x.cta.codigo}`;
        return pintarLiq();
      }
      if (t.dataset.sinVal != null) { const x = liq.grupos[liq.act]?.sin[Number(t.dataset.sinVal)]; if (x) { x.abono = Math.max(0, q2(t.value)); pintarLiq(); } return; }
      if (t.dataset.liqTodas != null) { const g = liq.grupos[Number(t.dataset.liqTodas)]; g.docs.forEach((d) => { if (d.cta == null) return; d.sel = t.checked; d.abono = t.checked ? d.cta : 0; }); return pintarLiq(); }
      if (t.dataset.liqSel) {
        const [i, j] = t.dataset.liqSel.split(':').map(Number), d = liq.grupos[i].docs[j];
        d.sel = t.checked;
        d.abono = t.checked ? Math.max(0, Math.min(d.cta, q2(liqValor() - liqAplicado()))) || d.cta : 0;
        return pintarLiq();
      }
      if (t.dataset.liqAbono) {
        const [i, j] = t.dataset.liqAbono.split(':').map(Number), d = liq.grupos[i].docs[j];
        let v = q2(t.value); if (v > d.cta) { v = d.cta; liq.error = `El abono a ${d.doc} no puede pasar de su saldo (${fmt.monto(d.cta)}).`; } else liq.error = '';
        if (v <= 0) { d.sel = false; d.abono = 0; } else d.abono = v;
        return pintarLiq();
      }
    });
    cont.addEventListener('input', (e) => {
      if (!liq) return;
      const t = e.target;
      if (t.matches('[data-liq-desc]')) { liq.desc = t.value; return; }
      if (t.dataset.sinRef != null) { const x = liq.grupos[liq.act]?.sin[Number(t.dataset.sinRef)]; if (x) x.ref = t.value; return; }
      if (t.dataset.sinVal != null) { const x = liq.grupos[liq.act]?.sin[Number(t.dataset.sinVal)]; if (x) { x.abono = Math.max(0, Number(t.value) || 0); totalesLiq(); } return; }
      if (t.matches('[data-liq-filtro]')) { liq.filtro = t.value; const tb = cont.querySelector('.bec-liq-tabla tbody'); if (tb) tb.innerHTML = filasLiq(); return totalesLiq(); }
      if (t.dataset.liqAbono) { const [i, j] = t.dataset.liqAbono.split(':').map(Number); liq.grupos[i].docs[j].abono = Math.max(0, Number(t.value) || 0); totalesLiq(); }
    });
    cont.addEventListener('keydown', (e) => { if (liq && e.key === 'Escape') cerrarLiq(); });
    function resolver(l) {
      const cs = candidatos(l), nota = l.debito > 0 ? 'nota de débito' : 'nota de crédito', usd = monedaCta()?.iso && monedaCta().iso !== 'GTQ';
      return `<div class="bec-res">
        <div class="bec-res-g"><h4><i class="ti ti-link" aria-hidden="true"></i> Enlazar con un documento del sistema</h4>
          ${cs.length ? `<select data-enlazar="${l.id}"><option value="">Elige el ${l.debito > 0 ? 'cheque o nota de débito' : 'depósito o nota de crédito'} por ${fmt.monto(l.debito || l.credito)}…</option>${cs.map((x) => `<option value="${x.id}">${esc(etqMov(x))} · ${detMov(x)}</option>`).join('')}</select>`
            : `<p class="bec-nota">No hay ${l.debito > 0 ? 'cheques ni notas de débito' : 'depósitos ni notas de crédito'} por conciliar con ese valor. Si es un cargo o abono del banco, regístralo como ${nota}.</p>`}
        </div>
        <form class="bec-res-g bec-nota-f" data-nota="${l.id}" novalidate><h4><i class="ti ti-file-plus" aria-hidden="true"></i> Registrar como ${nota}</h4>
          <div class="bec-nota-c"><label class="campo"><span>${l.debito > 0 ? 'Cuenta del gasto (comisión, ISR, cargo…)' : 'Cuenta del ingreso (intereses, abono…)'}</span><input name="cuenta" list="bec-cuentas" placeholder="Código o nombre de la cuenta" autocomplete="off"></label>
          <label class="campo"><span>Descripción</span><input name="descripcion" value="${esc(l.descripcion || '')}" maxlength="250"></label>
          ${usd ? `<label class="campo bec-tc"><span>Tipo de cambio</span><input type="number" step="0.000001" name="tc" value="${monedaCta().cambio || 1}"></label>` : ''}
          <button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Registrar</button></div>
          <small>Se crea la ${nota} por ${fmt.monto(l.debito || l.credito)} con su detalle contable (banco contra la cuenta elegida) y su partida, y queda conciliada con esta línea.</small>
        </form></div>`;
    }
    function tablaSistema(xs, sim) {
      return `<table><thead><tr><th>Fecha</th><th>Documento</th><th>Detalle</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead>
        <tbody>${xs.map((x) => `<tr${window.DETALLE.attr(window.DETALLE.doc.banco(x.id))}><td>${fmt.fechaDia(x.fecha)}</td><td><b>${esc(etqMov(x))}</b></td><td>${esc((x.deposito_por || x.tercero_nombre || x.descripcion || '').slice(0, 80))}</td><td class="num">${egreso(x.tipo) ? fmt.monto(x.valor_cuenta) : ''}</td><td class="num">${egreso(x.tipo) ? '' : fmt.monto(x.valor_cuenta)}</td></tr>`).join('') || '<tr><td colspan="5" class="tk-vacio">Todos los documentos del mes están en el estado de cuenta.</td></tr>'}</tbody>
        ${xs.length ? `<tfoot><tr><td colspan="3">${xs.length} documentos en circulación (en el sistema y no en el banco)</td><td class="num">${sim} ${fmt.monto(xs.filter((x) => egreso(x.tipo)).reduce((t, x) => t + Number(x.valor_cuenta), 0))}</td><td class="num">${sim} ${fmt.monto(xs.filter((x) => !egreso(x.tipo)).reduce((t, x) => t + Number(x.valor_cuenta), 0))}</td></tr></tfoot>` : ''}</table>`;
    }
    const error = (e) => { const p = ctx.pDet.querySelector('.tk-error'); const t = falta460(e) ? AVISO460 : window.UI.traducirError(e); if (p) p.textContent = t; else window.FIN.aviso(t); };
    const cuentaDe = (txt) => { const v = txt.includes(' — ') ? txt.slice(txt.lastIndexOf(' — ') + 3).trim() : txt.trim(); return contables.find((x) => x.codigo === v) || contables.find((x) => x.codigo.replace(/\./g, '') === v.replace(/\./g, '')) || contables.find((x) => normal(x.nombre) === normal(v)); };

    const digitos = (t) => String(t ?? '').replace(/\D/g, '');
    // Cuentas de la empresa cuyo número aparece en el texto (con o sin guiones).
    const cuentasEn = (txt) => { const ns = (String(txt || '').match(/\d[\d\s.-]{4,}\d/g) || []).map(digitos); return cuentas.filter((c) => { const n = digitos(c.numero); return n.length >= 6 && ns.some((x) => x === n || x.replace(/^0+/, '') === n.replace(/^0+/, '')); }); };
    // Qué hoja va a qué cuenta: por el número que trae la hoja; si no dice, por el nombre del banco; si no, la cuenta elegida.
    function destino(hojas, file) {
      const con = hojas.map((h) => ({ h, cs: cuentasEn(`${h.encabezado} | ${h.hoja}`) })), sel = con.find((x) => x.cs.some((c) => c.id === f.cuenta)); if (sel) return { h: sel.h, c: cb() };
      const uno = con.find((x) => x.cs.length === 1); if (uno) return { h: uno.h, c: uno.cs[0], otra: true };
      const PAT = { BI: /industrial|\bbi\b/, BANRURAL: /banrural/, GYT: /\bg ?y? ?t\b|continental/, BAM: /\bbam\b/ }, fo = formatoDe(cb()), pat = PAT[fo];
      if (hojas.length === 1) {
        const cs = cuentasEn(file.name); if (cs.length === 1) return { h: hojas[0], c: cs[0], otra: cs[0].id !== f.cuenta };
        const dice = Object.keys(PAT).filter((k) => PAT[k].test(normal(file.name))); return { h: hojas[0], c: cb(), banco: dice.length === 1 && dice[0] !== fo ? FORMATOS.find((x) => x[0] === dice[0])[1] : '' };
      }
      const hs = pat ? hojas.filter((h) => pat.test(normal(h.hoja))) : [];
      return hs.length === 1 ? { h: hs[0], c: cb() } : { h: hs[0] || hojas[0], c: cb(), duda: true };
    }
    // Uno o varios archivos, elegidos o arrastrados: se cargan en orden y al final se dice cuáles no pasaron.
    async function subirTodos(files) {
      if (ocupado || !f.cuenta) return; const mal = [], ok = [];
      for (const file of files) { try { const t = await subir(file); if (t) ok.push(files.length > 1 ? `${file.name}: ${t}` : t); } catch (e) { ocupado = false; await cargar(); mal.push(files.length > 1 ? `${file.name}: ${falta460(e) ? AVISO460 : window.UI.traducirError(e)}` : falta460(e) ? AVISO460 : window.UI.traducirError(e)); } }
      if (ok.length) window.FIN.aviso(ok.join(' · ')); if (mal.length) error(new Error(mal.join(' · ')));
    }
    const simMon = (id) => ctx.monedas.find((m) => m.id === id)?.simbolo || 'Q';
    // Registra en contabilidad las líneas que no están y se pueden identificar (script 762); si falla, la carga sigue igual.
    async function automatico(id) { try { return await window.BOLETAS.auto(sb, ctx.sel.loc, id); } catch (e) { window.FIN.aviso(window.UI.traducirError(e)); return null; } }
    async function subir(file) {
      const { h: d, c, otra, duda, banco } = destino(await leerEstado(file), file), nom = ctx.nombreCuentaBancaria(c);
      if (otra && !confirm(`${file.name} es de la cuenta ${nom}, no de la que elegiste. ¿Cargarlo en ${nom}?`)) return null;
      if (banco && !confirm(`${file.name} dice ser de ${banco} y elegiste la cuenta ${nom}. ¿Cargarlo en ${nom}?`)) return null;
      if (duda && !confirm(`${file.name} trae varias hojas y ninguna dice el número de cuenta. ¿Cargar la hoja ${d.hoja} en ${nom}?`)) return null;
      // Mes del archivo: el de la mayoría de sus líneas.
      const cuenta = {}; d.lineas.forEach((l) => { const k = l.fecha.slice(0, 7); cuenta[k] = (cuenta[k] || 0) + 1; });
      const [km] = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0];
      const [ya, ym] = km.split('-').map(Number), mes = ya !== f.anio || ym !== f.mes;
      if (mes && !confirm(`El archivo es de ${MESES[ym - 1]} ${ya} y elegiste ${MESES[f.mes - 1]} ${f.anio}. ¿Cargarlo en ${MESES[ym - 1]} ${ya}?`)) return null;
      if (mes || c.id !== f.cuenta) { f.anio = ya; f.mes = ym; f.cuenta = c.id; abierta = null; await cargar(); }
      if (!ctx.admin) throw new Error('Solo un administrador puede cargar estados de cuenta.');
      if (cerrado) throw new Error(`${MESES[f.mes - 1]} ${f.anio} está cerrado: no se puede cargar el estado de cuenta.`);
      let msg = '';
      ocupado = true; pintar();
      try {
        // El mes ya tiene estado de cuenta: se actualiza con lo nuevo o lo corregido, sin reversarlo y sin tocar lo conciliado (script 763).
        if (ec) {
          const id = ec.id, u = await sb.rpc('banco_ec_actualizar', { p_estado: id, p: { archivo: d.hoja ? `${file.name} · hoja ${d.hoja}` : file.name, formato: f.formato, saldo_inicial: d.saldoInicial ?? null, saldo_final: d.saldoFinal ?? null, lineas: d.lineas.map((l) => ({ fecha: l.fecha, documento: l.documento, descripcion: l.descripcion, debito: l.debito, credito: l.credito, saldo: l.saldo })) } }); if (u.error) throw u.error;
          const a = u.data;
          if (!a.distinto) {
            msg = a.sin_cambios ? `El estado de cuenta ya estaba al día: ${a.iguales} líneas iguales` : `Estado de cuenta actualizado: ${a.nuevas} líneas nuevas, ${a.cambiadas} corregidas, ${a.quitadas} quitadas y ${a.iguales} que ya estaban`;
            if (a.conservadas && !a.sin_cambios) msg += ` · ${a.conservadas} anteriores se conservan`;
            if (a.sin_cambios && a.aplicado) return msg;
            const z = await sb.rpc('banco_ec_cruzar', { p_estado: id }); if (z.error) throw z.error;
            const au = await automatico(id); if (window.BOLETAS.autoN(au)) { msg += ` · ${window.BOLETAS.autoTxt(au)}`; window.BOLETAS.autoVer(au, simMon); }
            // Estaba aplicado a la conciliación: si todo quedó conciliado se vuelve a aplicar.
            if (a.aplicado) { const p = await sb.rpc('banco_ec_aplicar', { p_estado: id }); msg += p.error ? ' · Quedó sin aplicar a la conciliación: tiene líneas por revisar' : ' · Aplicado de nuevo a la conciliación'; }
            abierta = null; f.vista = 'TODAS'; return msg;
          }
          if (!confirm(`Ninguna línea de ${file.name} coincide con el estado de cuenta de ${MESES[f.mes - 1]} ${f.anio} (${a.lineas} líneas). ¿Reemplazarlo? El anterior queda en Cargas reversadas.`)) return null;
        }
        if (ec) { const r = await sb.rpc('banco_ec_reversar_carga', { p_estado: ec.id, p_motivo: `Reemplazada por ${file.name}` }); if (r.error) throw r.error; }
        const deb = q2(d.lineas.reduce((t, l) => t + l.debito, 0)), cre = q2(d.lineas.reduce((t, l) => t + l.credito, 0));
        const si = d.saldoInicial ?? 0, sf = d.saldoFinal ?? q2(si + cre - deb);
        const r = await sb.from('banco_estados_cuenta').insert({ localidad_id: ctx.sel.loc, organizacion_id: ctx.sel.org, cuenta_bancaria_id: f.cuenta, anio: f.anio, mes: f.mes, formato: f.formato, archivo: d.hoja ? `${file.name} · hoja ${d.hoja}` : file.name, saldo_inicial: si, saldo_final: sf, total_debitos: deb, total_creditos: cre }).select('id').single();
        if (r.error) throw r.error;
        const filas = d.lineas.map((l, i) => ({ estado_cuenta_id: r.data.id, linea: i + 1, fecha: l.fecha, documento: l.documento, descripcion: l.descripcion, debito: l.debito, credito: l.credito, saldo: l.saldo }));
        for (let i = 0; i < filas.length; i += 500) { const x = await sb.from('banco_ec_lineas').insert(filas.slice(i, i + 500)); if (x.error) { await sb.from('banco_estados_cuenta').delete().eq('id', r.data.id); throw x.error; } }
        const z = await sb.rpc('banco_ec_cruzar', { p_estado: r.data.id }); if (z.error) throw z.error;
        msg = `${filas.length} líneas cargadas: ${z.data.enlazadas} conciliadas con el sistema, ${z.data.pendientes} por revisar${d.saldoFinal == null ? '. El archivo no trae saldo: escribe el saldo final del banco' : ''}`;
        const au = await automatico(r.data.id); if (window.BOLETAS.autoN(au)) { msg += ` · ${window.BOLETAS.autoTxt(au)}`; window.BOLETAS.autoVer(au, simMon); }
        f.vista = z.data.pendientes ? 'PENDIENTE' : 'TODAS';
      } finally { ocupado = false; await leerCargados(); await cargar(); }
      return msg;
    }

    cont.addEventListener('change', async (e) => {
      const t = e.target;
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargarEmpresa();
      if (t.closest('.bk-filtros')) {
        if (t.name === 'cuenta') f.cuenta = Number(t.value) || null;
        if (t.name === 'anio') f.anio = Number(t.value) || f.anio;
        if (t.name === 'mes') f.mes = Number(t.value);
        abierta = null; return cargar();
      }
      if (t.name === 'formato') { f.formato = t.value; return; }
      if (t.dataset.accion === 'archivo') { const fl = [...t.files]; t.value = ''; if (fl.length) subirTodos(fl); return; }
      if (t.name === 'saldo_final' && ec) { const r = await sb.from('banco_estados_cuenta').update({ saldo_final: q2(t.value) }).eq('id', ec.id); if (r.error) return error(r.error); ec.saldo_final = q2(t.value); return pintar(); }
      if (t.dataset.ttipo) {
        const l = lineas.find((x) => x.id === Number(t.dataset.ttipo)); if (!l) return;
        const d = { tercero_tipo: t.value, proveedor_id: null, cliente_id: null };
        const r = await sb.from("banco_ec_lineas").update(d).eq("id", l.id);
        if (r.error) { t.value = tipoDe(l); return error(falta591(r.error) ? new Error(AVISO591) : r.error); }
        Object.assign(l, d); pintar();
        return ctx.pDet.querySelector(`[data-tercero="${l.id}"]`)?.focus();
      }
      if (t.dataset.tercero) {
        const l = lineas.find((x) => x.id === Number(t.dataset.tercero)); if (!l) return;
        const tt = tipoDe(l), txt = t.value.trim(), ter = buscarTer(tt, txt), td = t.closest("td");
        if (txt && !ter) {
          const ant = terceroDe(l); t.value = ant ? etqTer(ant) : "";
          error(new Error(`«${txt}» no está en la lista de ${tt === "PROVEEDOR" ? "proveedores" : "clientes"} de la empresa.`));
          t.classList.add("satc-invalida"); if (td) { td.dataset.error = `No existe en ${tt === "PROVEEDOR" ? "proveedores" : "clientes"}`; setTimeout(() => { t.classList.remove("satc-invalida"); delete td.dataset.error; }, 4000); }
          return;
        }
        const d = { tercero_tipo: ter ? tt : null, proveedor_id: tt === "PROVEEDOR" && ter ? ter.id : null, cliente_id: tt === "CLIENTE" && ter ? ter.id : null };
        const r = await sb.from("banco_ec_lineas").update(d).eq("id", l.id);
        if (r.error) return error(falta591(r.error) ? new Error(AVISO591) : r.error);
        Object.assign(l, d);
        if (ter) return otraVez(l) ? abrirLiq(l, ter) : pintar();
        return;
      }
      if (t.dataset.enlazar) {
        const id = Number(t.value); if (!id) return;
        const r = await sb.from('banco_ec_lineas').update({ movimiento_id: id, estado: 'ENLAZADA', automatica: false }).eq('id', Number(t.dataset.enlazar));
        if (r.error) return error(r.error);
        abierta = null; window.FIN.aviso('Línea enlazada'); return cargar();
      }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'buscar') { f.buscar = e.target.value; const pos = e.target.selectionStart; pintar(); const b = ctx.pDet.querySelector('[name=buscar]'); if (b) { b.focus(); b.setSelectionRange(pos, pos); } } });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.bec-nota-f')) return; e.preventDefault();
      const el = e.target.elements, c = cuentaDe(el.cuenta.value);
      if (!c) return error(new Error('Elige una cuenta contable de movimiento del catálogo de la empresa.'));
      if (!otraVez(lineas.find((x) => x.id === Number(e.target.dataset.nota)))) return;
      ocupado = true; pintar();
      const r = await sb.rpc('banco_ec_registrar_nota', { p_linea: Number(e.target.dataset.nota), p_cuenta: c.id, p_descripcion: el.descripcion.value.trim() || null, p_tipo_cambio: el.tc ? Number(el.tc.value) || 1 : 1 });
      ocupado = false;
      if (r.error) { pintar(); return error(r.error); }
      window.FIN.aviso(`${TIPOS[r.data.tipo]} ${r.data.folio} registrada${r.data.partida ? ` con su partida ${r.data.partida}` : ''}`);
      if (r.data.aviso) setTimeout(() => window.FIN.aviso(r.data.aviso), 2500);
      abierta = null; return cargar();
    });
    cont.addEventListener('click', async (e) => {
      cont.querySelectorAll('.bec-menu[open]').forEach((m) => { if (!m.contains(e.target)) m.open = false; });
      const ab = e.target.closest('[data-abrir-ec]');
      if (ab) { const x = cargados.find((q) => q.id === Number(ab.dataset.abrirEc)); if (!x) return; Object.assign(f, { cuenta: x.cuenta_bancaria_id, anio: x.anio, mes: x.mes }); abierta = null; return cargar(); }
      const v = e.target.closest('[data-vista]'); if (v) { f.vista = v.dataset.vista; abierta = null; return pintar(); }
      const op = e.target.closest('[data-op]');
      if (op) {
        const id = Number(op.dataset.l);
        if (op.dataset.op === 'boleta' || (op.dataset.op === 'liquidar' && boletas.has(lineas.find((x) => x.id === id)?.boleta_id))) return window.BOLETAS.ventana(sb, lineas.find((x) => x.id === id).boleta_id, () => cargar());
        if (op.dataset.op === 'liquidar') { const l = lineas.find((x) => x.id === id); return l && otraVez(l) && abrirLiq(l, terceroDe(l)); }
        if (op.dataset.op === 'abrir') { abierta = abierta === id ? null : id; return pintar(); }
        const d = op.dataset.op === 'ignorar' ? { estado: 'IGNORADA', movimiento_id: null } : { estado: 'PENDIENTE', movimiento_id: null, automatica: false };
        const r = await sb.from('banco_ec_lineas').update(d).eq('id', id); if (r.error) return error(r.error);
        return cargar();
      }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a || e.target.closest('input')) return;
      if (a === 'plantilla') return plantilla();
      if (a === 'quitar') return ventana({ t: 'reversar' });
      if (a === 'reversadas') return ventana({ t: 'reversadas' });
      if (a === 'pasar') return ventana({ t: 'pasar', cuenta: cuentaReal()?.id });
      if (a === 'cruzar' || a === 'aplicar' || a === 'reversar') {
        const pend = lineas.filter((l) => l.estado === 'PENDIENTE').length;
        if (a === 'aplicar' && !confirm(`¿Aplicar el estado de cuenta a la conciliación de ${MESES[f.mes - 1]} ${f.anio}? Se marcan conciliados ${lineas.filter((l) => l.estado === 'ENLAZADA').length} documentos y el saldo del banco queda en ${fmt.monto(ec.saldo_final)}.${pend ? ` Quedan ${pend} líneas por revisar.` : ''}`)) return;
        if (a === 'reversar' && !confirm('¿Revertir la aplicación? Los documentos enlazados vuelven a quedar sin conciliar.')) return;
        ocupado = true; pintar();
        if (a === 'cruzar') await sb.rpc('banco_boleta_vincular_todas', { p_loc: ctx.sel.loc }); // facturas registradas después de su boleta
        const r = await sb.rpc(a === 'cruzar' ? 'banco_ec_cruzar' : a === 'aplicar' ? 'banco_ec_aplicar' : 'banco_ec_reversar', { p_estado: ec.id });
        const au = a === 'cruzar' && !r.error ? await automatico(ec.id) : null;
        ocupado = false;
        if (r.error) { pintar(); return error(r.error); }
        if (au && !au.apagado) { await cargar(); return window.BOLETAS.autoVer(au, simMon); }
        window.FIN.aviso(a === 'cruzar' ? `${r.data.enlazadas} líneas más conciliadas${r.data.boletas ? ` (${r.data.boletas} con su boleta de pago)` : ''}; ${r.data.pendientes} por revisar` : a === 'aplicar' ? `${r.data.conciliados} documentos conciliados; saldo del banco en la conciliación` : `${r.data.desconciliados} documentos vuelven a estar sin conciliar`);
        return cargar();
      }
    });
    // Arrastrar y soltar en cualquier parte de la pantalla.
    const conArchivos = (e) => !liq && !vent && [...(e.dataTransfer?.types || [])].includes('Files'), marca = (v) => cont.querySelector('.bec-drop')?.classList.toggle('sobre', v);
    cont.addEventListener('dragover', (e) => { if (conArchivos(e)) { e.preventDefault(); marca(true); } });
    cont.addEventListener('dragleave', (e) => { if (!cont.contains(e.relatedTarget)) marca(false); });
    cont.addEventListener('drop', (e) => { if (!conArchivos(e)) return; e.preventDefault(); marca(false); if (!ctx.admin) return window.FIN.aviso('Tu usuario solo puede consultar.'); const fl = [...e.dataTransfer.files]; if (fl.length) subirTodos(fl); });
    iniciar();
  };

  // ===================== Cierre mensual de bancos =====================
  window.PANTALLAS['cierre-mensual-bancos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Cierre mensual', icono: 'ti-lock', clase: 'bk-movimientos bm-solo bcm', grupo: 'Bancos · Procesos' });
    const { sb } = ctx;
    const [a0, m0] = fmt.hoy().split('-').map(Number);
    const f = { anio: m0 === 1 ? a0 - 1 : a0, mes: m0 === 1 ? 12 : m0 - 1 };
    let rev = null, cierres = [], ocupado = false;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}"></label>`, '');
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-lock'); return; }
      const [r, c] = await Promise.all([
        sb.rpc('bancos_cierre_revision', { p_loc: ctx.sel.loc, p_anio: f.anio, p_mes: f.mes }),
        sb.from('bancos_cierres').select('anio, mes, estado, cerrado_por, cerrado_en').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio)
      ]);
      if (r.error) { ctx.pDet.innerHTML = `<p class="vacio">${falta460(r.error) || /function|does not exist/.test(r.error.message) ? AVISO460 : esc(window.UI.traducirError(r.error))}</p>`; return; }
      rev = r.data; cierres = c.data || [];
      pintar();
    }
    function pintar() {
      const ci = rev.cierre, cerrado = ci?.estado === 'CERRADO';
      const ctas = cerrado && Array.isArray(ci.saldos) && ci.saldos.length ? ci.saldos : rev.cuentas || [];
      const lista = (x) => x.conciliacion === 'CERRADA';
      const faltan = ctas.filter((x) => !lista(x)).length;
      const mon = (x) => ctx.monedas.find((m) => m.iso === x.moneda)?.simbolo || '';
      const d = (a, b) => (a == null || b == null ? null : Math.round((Number(a) - Number(b)) * 100) / 100);
      // El saldo en libros se abre en sus movimientos; los conteos, en los documentos del mes.
      const ini = `${f.anio}-${String(f.mes).padStart(2, '0')}-01`, fin = `${f.anio}-${String(f.mes).padStart(2, '0')}-${String(new Date(f.anio, f.mes, 0).getDate()).padStart(2, '0')}`, B = window.BANCO_DET, A = window.DETALLE.attr;
      const detMes = (x, sin) => A(x.cuenta_bancaria_id && (sin ? x.sin_partida : x.movimientos) ? async () => B.movs(sin ? 'Movimientos sin partida' : 'Movimientos del mes', (await B.leer(x.cuenta_bancaria_id, fin, ini)).filter((m) => !sin || !m.partida_id), { sub: `${x.banco || ''} ${x.numero || ''} · ${MESES[f.mes - 1]} ${f.anio}` })() : null);
      ctx.pDet.innerHTML = `<div class="bm-form bcm-form">
        <nav class="bcm-meses" aria-label="Meses del año">${MESES.map((n, i) => { const c = cierres.find((x) => x.mes === i + 1); return `<button type="button" data-mes="${i + 1}" class="${f.mes === i + 1 ? 'activa' : ''} ${c?.estado === 'CERRADO' ? 'cerrado' : ''}" title="${c?.estado === 'CERRADO' ? `Cerrado por ${esc(c.cerrado_por || '')}` : 'Abierto'}"><i class="ti ${c?.estado === 'CERRADO' ? 'ti-lock' : 'ti-lock-open'}" aria-hidden="true"></i> ${n.slice(0, 3)}</button>`; }).join('')}</nav>
        <section class="bcm-cab">
          <div><small>Cierre mensual de bancos</small><h2>${MESES[f.mes - 1]} ${f.anio} <span class="pc-marca ${cerrado ? 'definitiva' : 'pendiente'}">${cerrado ? 'Cerrado' : 'Abierto'}</span></h2>
            <p>${cerrado ? `Cerrado por ${esc(ci.cerrado_por || '')} el ${esc(fmt.fechaHora(ci.cerrado_en))}. No se registran, modifican ni anulan depósitos, notas ni cheques con fecha de este mes; los saldos son los guardados al cerrar.`
              : ci?.reabierto_por ? `Reabierto por ${esc(ci.reabierto_por)} el ${esc(fmt.fechaHora(ci.reabierto_en))}: ${esc(ci.motivo_reapertura || '')}` : 'Para cerrar el mes, cada cuenta bancaria debe tener su conciliación del mes cerrada.'}</p></div>
          <div class="bcm-acc">${ctx.admin ? (cerrado ? '<button type="button" class="boton secundario-sm rp-peligro" data-accion="reabrir"><i class="ti ti-lock-open" aria-hidden="true"></i> Reabrir mes</button>'
            : `<button type="button" class="boton primario-sm" data-accion="cerrar" ${faltan || !ctas.length ? 'disabled' : ''}><i class="ti ti-lock" aria-hidden="true"></i> Cerrar ${MESES[f.mes - 1].toLowerCase()}</button>`) : ''}</div>
        </section>
        <p class="modal-error tk-error" role="alert"></p>
        <div class="pc-lineas bcm-tabla"><table>
          <thead><tr><th>Cuenta bancaria</th><th class="num">Movimientos</th><th class="num">Sin partida</th><th>Estado de cuenta</th><th class="num">Saldo en libros</th><th class="num">Saldo según banco</th><th class="num">Saldo contable</th><th>Conciliación</th><th>Estado</th></tr></thead>
          <tbody>${ctas.map((x) => { const ok = lista(x), dc = d(x.saldo_libros, x.saldo_contable); return `<tr class="${ok ? '' : 'bcm-falta'}">
            <td><b>${esc(x.banco || '')} ${esc(x.numero || '')}</b><small>${esc(x.nombre || '')} · ${esc(x.moneda || '')}</small></td>
            <td class="num"${detMes(x)}>${x.movimientos ?? 0}</td><td class="num ${x.sin_partida ? 'bcm-aviso' : ''}"${detMes(x, true)}>${x.sin_partida ?? 0}</td>
            <td>${x.estado_cuenta ? `<span class="pc-marca ${x.estado_cuenta === 'APLICADO' ? 'aprobada' : 'pendiente'}">${x.estado_cuenta === 'APLICADO' ? 'Aplicado' : 'Cargado'}</span>` : '<span class="bcm-tenue">—</span>'}</td>
            <td class="num"${A(x.cuenta_bancaria_id ? B.saldo(x.cuenta_bancaria_id, fin, Number(x.saldo_libros)) : null)}>${mon(x)} ${fmt.monto(x.saldo_libros)}</td><td class="num">${x.saldo_banco != null ? `${mon(x)} ${fmt.monto(x.saldo_banco)}` : '—'}</td>
            <td class="num" title="${dc ? `Diferencia con libros: ${fmt.monto(dc)}` : ''}">${x.saldo_contable != null ? `Q ${fmt.monto(x.saldo_contable)}` : '<span class="bcm-tenue">Sin cuenta contable</span>'}</td>
            <td>${x.conciliacion === 'CERRADA' ? '<span class="pc-marca definitiva"><i class="ti ti-lock" aria-hidden="true"></i> Cerrada</span>' : x.conciliacion === 'ABIERTA' ? '<span class="pc-marca pendiente">Abierta</span>' : '<span class="pc-marca anulada">Sin conciliación</span>'}</td>
            <td>${ok ? '<span class="bcm-ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Lista</span>' : `<a class="bcm-ir" href="#/caja-bancos/conciliacion-bancaria"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${x.conciliacion === 'ABIERTA' ? 'Cerrar la conciliación' : 'Falta conciliar'}</a>`}</td></tr>`; }).join('') || '<tr><td colspan="9" class="tk-vacio">La empresa no tiene cuentas bancarias.</td></tr>'}</tbody>
        </table></div>
        ${!cerrado && ctas.length ? `<p class="bcm-pie ${faltan ? 'bcm-pie-mal' : 'bcm-pie-ok'}"><i class="ti ${faltan ? 'ti-alert-triangle' : 'ti-circle-check'}" aria-hidden="true"></i> ${faltan ? `${faltan} de ${ctas.length} cuentas no tienen su conciliación de ${MESES[f.mes - 1].toLowerCase()} cerrada.` : `Las ${ctas.length} cuentas están conciliadas: el mes se puede cerrar.`}</p>` : ''}
      </div>`;
      if (ocupado) ctx.pDet.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    }
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar();
      if (e.target.name === 'anio') { f.anio = Number(e.target.value) || f.anio; return cargar(); }
    });
    cont.addEventListener('click', async (e) => {
      const m = e.target.closest('[data-mes]'); if (m) { f.mes = Number(m.dataset.mes); return cargar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      let motivo = null;
      if (a === 'cerrar' && !confirm(`¿Cerrar ${MESES[f.mes - 1]} ${f.anio} en Bancos? Ya no se podrán registrar, modificar ni anular depósitos, notas ni cheques con fecha de ese mes.`)) return;
      if (a === 'reabrir') { motivo = prompt(`Motivo para reabrir ${MESES[f.mes - 1]} ${f.anio}:`); if (!motivo || !motivo.trim()) return; }
      ocupado = true; pintar();
      const r = a === 'cerrar' ? await sb.rpc('bancos_cerrar_mes', { p_loc: ctx.sel.loc, p_anio: f.anio, p_mes: f.mes }) : await sb.rpc('bancos_reabrir_mes', { p_loc: ctx.sel.loc, p_anio: f.anio, p_mes: f.mes, p_motivo: motivo.trim() });
      ocupado = false;
      if (r.error) { pintar(); ctx.pDet.querySelector('.tk-error').textContent = window.UI.traducirError(r.error); return; }
      window.FIN.aviso(a === 'cerrar' ? `${MESES[f.mes - 1]} ${f.anio} cerrado en Bancos` : `${MESES[f.mes - 1]} ${f.anio} reabierto`);
      return cargar();
    });
    iniciar();
  };
})();
