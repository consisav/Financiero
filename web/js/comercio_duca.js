// DUCA de la póliza de importación (script 455): lectura del PDF, datos estructurados y etapas aduaneras.
//   Lectura: el PDF de la DUCA trae el texto con su posición; cada casilla numerada del formulario (4.1, 25., 45.…)
//   se toma como ancla y su valor es el texto que queda dentro de su recuadro (hasta la casilla de la derecha y la de abajo).
//   Formato probado: DUCA-D impresa por el sistema de ASPRADCO (hoja principal, «DUCA por línea» y hoja de ampliación).
//   Etapas: el flujo de una DUCA en las aduanas de Guatemala (CAUCA / RECAUCA y procedimientos de la SAT):
//   elaborada → transmitida → aceptada → tributos pagados → selectivo (verde o rojo) → [verificación si es rojo] → levante → retirada.
(function () {
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
  const WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  let pdfjs = null;
  async function cargarPdfjs() {
    if (!pdfjs) { pdfjs = await import(PDFJS); pdfjs.GlobalWorkerOptions.workerSrc = WORKER; }
    return pdfjs;
  }
  // Texto de cada hoja con su posición (x, y desde arriba) y tamaño de letra.
  async function leerHojas(buf) {
    const lib = await cargarPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
    const hojas = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pg = await doc.getPage(n), alto = pg.getViewport({ scale: 1 }).height, tc = await pg.getTextContent();
      hojas.push(tc.items.filter((i) => i.str.trim()).map((i) => ({ s: i.str.replace(/\s+/g, ' ').trim(), x: i.transform[4], y: alto - i.transform[5], sz: Math.abs(i.transform[0]) || Math.abs(i.transform[3]) })));
    }
    return hojas;
  }

  // ---------- Análisis ----------
  const ETQ = /^\d{1,2}\.(\d{1,2})?\s?[A-Za-zÁÉÍÓÚáéíóúÑñ]/; // «4.1 No.», «25. Valor», «55.Observaciones»
  const FIJO = /^(Identificación de la Declaración|Referencia|DUCA|Aceptación|Transporte|unidad de transporte|registro|semiremolque|\(remolques o semiremolques\)|dispositivos de|seguridad \(Precintos|o Marchamos\)|Equipamiento|equipamiento|carga|Números de|identificación del|contenedor\/es\)|de Tributo|Tributo|Pago|Contingente|Certificar Origen|Accesorias|Liquidación General|Liquidación por Línea|del Tipo de|Documento|Emisión de|de|Vencimiento|Emisión del|que aplica el|documento\)|o Entidad que Emitió el|Documento de Soporte|Uso de Aduanas|Uso de Ventanilla Única|Firma|Nombre|Empresa|Cargo|Representado por|Lugar y fecha|Firma del declarante|Exportador \/|Proveedor|Importador \/|Destinatario|Declarante|Transportista|Conductor|Valores|Totales|Mercancias|Documentos de|Soporte|Observaciones y|Firmas|DUCA-[DFT]|Hoja: .*|DECLARACIÓN ÚNICA.*|-DUCA POR LÍNEA-|-HOJA DE AMPLIACIÓN.*|Software Distribuido.*|emisión del|documento|de Documento|o entidad que emitió el)$/;
  const esEtq = (i) => ETQ.test(i.s) || (i.sz <= 6.6 && FIJO.test(i.s)) || /^(5[78]|59|6[012])\./.test(i.s);
  const numero = (t) => { const v = Number(String(t ?? '').replace(/,/g, '').trim()); return Number.isFinite(v) ? v : 0; };
  const fechaIso = (t) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  const unir = (xs) => xs.sort((a, b) => a.y - b.y || a.x - b.x).reduce((t, i, k, l) => (k && i.y > l[k - 1].y + 2 && /[a-záéíóúñ]$/.test(l[k - 1].s) && /^[a-záéíóúñ]/.test(i.s) ? t + i.s : `${t} ${i.s}`), '').replace(/\s+,/g, ',').replace(/,\s*,/g, ',').replace(/\s+/g, ' ').trim();

  function hojaAnalizable(items) {
    const etq = items.filter(esEtq), val = items.filter((i) => !esEtq(i));
    const anclas = etq.filter((i) => ETQ.test(i.s));
    const buscar = (pref, desde = -1, hasta = 1e9) => anclas.find((i) => i.s.startsWith(pref) && i.y > desde && i.y < hasta);
    // Recuadro de una casilla: hasta la casilla siguiente a la derecha (misma fila) y la de abajo (misma columna).
    function caja(a, { tope = 1e9, alto = 30, ancho = null } = {}) {
      // A la derecha: la casilla de la misma fila o la columna de casillas más cercana (formulario a dos columnas).
      const der = anclas.filter((b) => b !== a && Math.abs(b.y - a.y) < 4 && b.x > a.x + 4).map((b) => b.x);
      const cerca = anclas.filter((b) => b.x > a.x + 40 && Math.abs(b.y - a.y) <= 40).map((b) => b.x);
      const xr = Math.min(ancho ? a.x + ancho : 1e9, Math.min(...der, ...cerca, 1e9), tope);
      const aba = anclas.filter((b) => b.y > a.y + 4 && b.x < xr - 2 && b.x > a.x - 100).map((b) => b.y);
      const yb = aba.length ? Math.min(...aba) : a.y + alto;
      return val.filter((v) => v.x >= a.x - 3 && v.x < xr - 1 && v.y >= a.y - 2.5 && v.y < yb - 1.5);
    }
    const campo = (pref, op) => { const a = buscar(pref, op?.desde, op?.hasta); return a ? unir(caja(a, op)) : ''; };
    // Filas de una tabla (agrupa por altura).
    function filas(xs) { const out = []; xs.sort((a, b) => a.y - b.y || a.x - b.x).forEach((i) => { const f = out.find((r) => Math.abs(r.y - i.y) < 2); if (f) f.items.push(i); else out.push({ y: i.y, items: [i] }); }); out.forEach((r) => r.items.sort((a, b) => a.x - b.x)); return out; }
    return { items, etq, val, anclas, buscar, caja, campo, filas };
  }

  function tributosEn(H, a53, hastaY) {
    if (!a53) return [];
    return H.filas(H.val.filter((v) => v.y > a53.y + 3 && v.y < hastaY - 1 && v.x >= a53.x - 3))
      .filter((r) => /^[A-Z]{2,5}$/.test(r.items[0].s))
      .map((r) => { const n = r.items.slice(1).map((i) => i.s); return n.length >= 3 ? { tipo: r.items[0].s, tasa: numero(n[0]), total: numero(n[1]), mp: n[2] } : { tipo: r.items[0].s, total: numero(n[0]), mp: n[1] ?? '' }; });
  }

  function lineasDe(H) {
    const out = [];
    const ini = H.anclas.filter((a) => a.s.startsWith('35.')).sort((a, b) => a.y - b.y);
    const a531 = H.anclas.filter((a) => a.s.startsWith('53.1'));
    ini.forEach((a35, k) => {
      const fin = ini[k + 1] ? ini[k + 1].y - 3 : 1e9;
      const de = { desde: a35.y - 3, hasta: fin };
      const lim = Math.min(...a531.map((x) => x.x).concat([1e9]));
      const c = (pref) => H.campo(pref, { ...de, tope: lim });
      const linea = c('40.'); if (!/^\d+$/.test(linea)) return;
      const bloque = H.val.filter((v) => v.y > a35.y - 3 && v.y < fin);
      const partida = bloque.find((v) => /^\d{8,10}$/.test(v.s) && v.x < lim);
      const a45 = H.buscar('45.', de.desde, fin), a48 = H.buscar('48.', de.desde, fin);
      const a471 = H.anclas.find((x) => x.s.startsWith('47.1') && x.y > de.desde && x.y < fin);
      const desc = partida && a45 && a48 ? unir(bloque.filter((v) => v !== partida && v.y >= a45.y - 2 && v.y < a48.y - 2 && v.x > partida.x + 40 && v.x < (a471 ? a471.x - 3 : lim))) : '';
      const t53 = a531.find((x) => x.y > de.desde && x.y < fin);
      const tot = H.etq.find((x) => /^53\.5/.test(x.s) && x.y > de.desde && x.y < fin);
      const totVal = tot ? H.val.find((v) => Math.abs(v.y - tot.y) < 2 && v.x > tot.x) : null;
      out.push({
        linea: Number(linea), bultos: numero(c('35.')), clase_bultos: c('36.'), peso_neto: numero(c('37.')), peso_bruto: numero(c('38.')),
        pais: c('41.'), unidad: c('42.'), cantidad: numero(c('43.')), acuerdo: c('44.'), partida: partida?.s || '', descripcion: desc,
        valor: numero(c('48.')), transporte: numero(c('49.')), seguro: numero(c('50.')), otros: numero(c('51.')), aduana: numero(c('52.')),
        tributos: tributosEn(H, t53, tot ? tot.y : fin), total: numero(totVal?.s)
      });
    });
    return out;
  }

  const DOC_TIPO = { 380: 'Factura comercial', 705: 'Conocimiento de embarque', 714: 'Conocimiento de embarque (hijo)', 740: 'Guía aérea', 741: 'Guía aérea (hija)', 785: 'Manifiesto de carga', 861: 'Certificado de origen', 934: 'Esta declaración' };
  const AUTORIDAD = { PROV: 'Proveedor', PREX: 'Proveedor del exterior', NAVI: 'Naviera / transportista', SATA: 'SAT · Aduanas', ALMF: 'Almacén fiscal', AGEN: 'Agente aduanal', MAGA: 'MAGA', MSPA: 'Ministerio de Salud' };
  function documentosDe(H) {
    const col = H.anclas.filter((a) => /^54\.\d/.test(a.s)).sort((a, b) => a.x - b.x);
    if (!col.length) return [];
    const a541 = col[0], fin = H.buscar('55.')?.y ?? 1e9;
    const x = (n) => H.anclas.find((a) => a.s.startsWith(`54.${n}`))?.x ?? null;
    const X = { 3: x(3), 4: x(4), 5: x(5), 6: x(6), 7: x(7), 8: x(8) };
    const enCol = (i, n) => X[n] != null && i.x >= X[n] - 8 && (X[n + 1] == null || i.x < X[n + 1] - 8 || n === 8);
    return H.filas(H.val.filter((v) => v.y > a541.y + 8 && v.y < fin - 1))
      .filter((r) => r.items.length >= 3 && /^\d{1,4}$/.test(r.items[0].s) && Math.abs(r.items[0].x - a541.x) < 12)
      .map((r) => {
        const it = r.items, cod = Number(it[0].s), aut = it.find((i) => enCol(i, 7))?.s || '';
        return { codigo: cod, tipo: DOC_TIPO[cod] || `Documento ${cod}`, numero: it[1]?.s || '', fecha: fechaIso(it.find((i) => enCol(i, 3))?.s), vence: fechaIso(it.find((i) => enCol(i, 4))?.s),
          pais: it.find((i) => enCol(i, 5))?.s || '', lineas: it.find((i) => enCol(i, 6))?.s || '', autoridad: aut, autoridad_nombre: AUTORIDAD[aut] || aut, monto: numero(it.find((i) => enCol(i, 8))?.s) };
      });
  }

  function analizar(hojas) {
    const todo = hojas.flat();
    const H1 = hojaAnalizable(hojas[0] || []);
    const correlativo = todo.find((i) => /^\d{3}-\d{9,14}$/.test(i.s))?.s || '';
    const numeroDuca = todo.find((i) => /^[A-Z]{2}[A-Z0-9]{3,6}-\d{2}-\d{4,8}-\d{3,4}-\d$/.test(i.s))?.s || '';
    const cor = H1.val.find((i) => i.s === correlativo);
    const fAcep = cor ? H1.val.find((i) => Math.abs(i.y - cor.y) < 3 && /^\d{2}\/\d{2}\/\d{4}$/.test(i.s)) : null;
    const tipo = todo.find((i) => /^DUCA-[DFT]$/.test(i.s))?.s || 'DUCA-D';
    const c = H1.campo;
    const a341 = H1.buscar('34.1'), a344 = H1.etq.find((x) => /^34\.4/.test(x.s));
    const tributos = a341 ? tributosEn(H1, a341, a344 ? a344.y : a341.y + 30) : [];
    const totTrib = a344 ? numero(H1.val.find((v) => Math.abs(v.y - a344.y) < 2 && v.x > a344.x)?.s) : 0;
    const a55 = H1.buscar('55.'), a56 = H1.buscar('56.');
    const obs = a55 ? unir(H1.val.filter((v) => v.y > a55.y + 2 && v.y < (a56 ? a56.y : a55.y + 60) && v.x < 285)) : '';
    const lineas = hojas.flatMap((h) => lineasDe(hojaAnalizable(h))).sort((a, b) => a.linea - b.linea);
    const documentos = hojas.flatMap((h) => documentosDe(hojaAnalizable(h)));
    const facturas = todo.map((i) => /^(\S+) \(([A-Z]{3})\)$/.exec(i.s)).filter(Boolean).map((m) => ({ numero: m[1], incoterm: m[2] }));
    const d = {
      formato: 'DUCA', tipo, correlativo, numero: numeroDuca, fecha_aceptacion: fechaIso(fAcep?.s), hojas: hojas.length,
      exportador: { identificacion: c('4.1'), tipo_id: c('4.2'), pais: c('4.3'), nombre: c('4.4'), domicilio: c('4.5') },
      importador: { identificacion: c('5.1'), tipo_id: c('5.2'), pais: c('5.3'), nombre: c('5.4'), domicilio: c('5.5') },
      declarante: { codigo: c('6.1'), identificacion: c('6.2'), nombre: c('6.3').replace(/,\s*,/g, ',').replace(/\s*,\s*/g, ', ').replace(/, $/, ''), domicilio: c('6.4') },
      transportista: { codigo: c('19.1'), nombre: c('19.2') }, modo_transporte: c('20.'),
      aduana_registro: c('7.'), aduana_salida: c('8.'), aduana_ingreso: c('9.'), aduana_destino: c('10.'),
      regimen: c('11.'), modalidad: c('12.'), clase: c('13.'), fecha_vencimiento: fechaIso(c('14.')),
      pais_procedencia: c('15.'), pais_exportacion: c('16.'), pais_destino: c('17.'), deposito: c('18.'), lugar_embarque: c('21.'), lugar_desembarque: c('22.'),
      conductor: { identificacion: c('23.1'), licencia: c('23.2'), nombre: c('23.4') },
      unidad: { identificacion: c('24.1'), contenedores: c('24.11'), tipo_carga: c('24.10') },
      valores: { transaccion: numero(c('25.')), transporte: numero(c('26.')), seguro: numero(c('27.')), otros: numero(c('28.')), aduana: numero(c('29.')), incoterm: c('30.'), tasa: numero(c('31.')), peso_bruto: numero(c('32.')), peso_neto: numero(c('33.')) },
      tributos, total_tributos: totTrib, lineas, documentos, facturas, observaciones: obs, valida_hasta: fechaIso(c('56.'))
    };
    d.validaciones = validar(d);
    return d;
  }

  // Cuadres de la DUCA: suma de líneas contra totales y cálculo de DAI e IVA de cada línea.
  function validar(d) {
    const r2 = (n) => Math.round(n * 100) / 100, cerca = (a, b, t = 0.06) => Math.abs(a - b) <= t;
    const s = (k) => r2(d.lineas.reduce((t, l) => t + l[k], 0));
    const trib = (l, t) => l.tributos.find((x) => x.tipo === t);
    const tg = (t) => d.tributos.find((x) => x.tipo === t)?.total || 0;
    const v = d.valores, out = [];
    const ok = (cond, texto) => out.push({ ok: !!cond, texto });
    if (!d.numero) out.push({ ok: !!d.correlativo, aviso: !!d.correlativo, texto: d.correlativo ? `Sin número de DUCA ni fecha de aceptación: la DUCA aún no ha sido aceptada (correlativo ${d.correlativo}). Al procesar la DUCA aceptada se completan.` : 'No se encontró el número de DUCA' });
    if (!d.lineas.length) ok(false, 'No se encontraron las mercancías (líneas)');
    if (d.lineas.length) {
      ok(cerca(s('valor'), v.transaccion), `Valor de transacción: líneas ${s('valor').toFixed(2)} · total ${v.transaccion.toFixed(2)}`);
      ok(cerca(s('aduana'), v.aduana, 0.1), `Valor en aduana: líneas ${s('aduana').toFixed(2)} · total ${v.aduana.toFixed(2)}`);
      ['DAI', 'IVA'].forEach((t) => { const x = r2(d.lineas.reduce((a, l) => a + (trib(l, t)?.total || 0), 0)); ok(cerca(x, tg(t), 0.1), `${t}: líneas Q ${x.toFixed(2)} · liquidación general Q ${tg(t).toFixed(2)}`); });
      ok(cerca(r2(v.transaccion + (v.transporte || 0) + (v.seguro || 0) + (v.otros || 0)), v.aduana), 'Valor en aduana = transacción + transporte + seguro + otros gastos');
      if (v.tasa) {
        const malas = d.lineas.filter((l) => { const q = l.aduana * v.tasa, dai = trib(l, 'DAI'), iva = trib(l, 'IVA'); const daiQ = dai ? q * (dai.tasa || 0) / 100 : 0; return (dai && !cerca(daiQ, dai.total, 1)) || (iva && !cerca((q + (dai?.total || 0)) * (iva.tasa || 12) / 100, iva.total, 1)); });
        ok(!malas.length, malas.length ? `DAI o IVA no cuadran en la(s) línea(s) ${malas.map((l) => l.linea).join(', ')}` : 'DAI e IVA de cada línea calculados correctamente con la tasa de cambio');
      }
      if (d.total_tributos) ok(cerca(r2(d.tributos.reduce((a, t) => a + t.total, 0)), d.total_tributos), `Total de tributos Q ${d.total_tributos.toFixed(2)}`);
    }
    return out;
  }

  // ---------- Etapas ----------
  const ETAPAS = [
    { k: 'ELABORADA', t: 'Elaborada', d: 'El agente aduanal prepara la declaración con los documentos del importador.' },
    { k: 'TRANSMITIDA', t: 'Transmitida', d: 'Enviada electrónicamente a la SAT y validada (si hay errores se rechaza y se corrige).' },
    { k: 'ACEPTADA', t: 'Aceptada', d: 'Registrada en el sistema aduanero con su número y fecha de aceptación.' },
    { k: 'PAGADA', t: 'Tributos pagados', d: 'DAI, IVA y demás tributos pagados en el banco del sistema.' },
    { k: 'SELECTIVO', t: 'Selectivo', d: 'Análisis de riesgo: verde (levante sin revisión) o rojo (verificación).' },
    { k: 'VERIFICACION', t: 'Verificación', d: 'Solo con selectivo rojo: revisión física y documental (cantidades, pesos, valores y permisos).', rojo: true },
    { k: 'LEVANTE', t: 'Levante', d: 'Autorización de la aduana para retirar la mercancía.' },
    { k: 'RETIRADA', t: 'Retirada', d: 'Mercancía retirada del recinto aduanero o almacén fiscal: despacho cerrado.' }
  ];
  const ALTERNAS = { RETENIDA: 'Retenida / en liberación', RECHAZADA: 'Rechazada', ANULADA: 'Anulada' };
  const orden = (k) => ETAPAS.findIndex((e) => e.k === k);
  // Etapas que aplican: la verificación solo si el selectivo es rojo.
  const flujo = (selectivo) => ETAPAS.filter((e) => !e.rojo || selectivo === 'ROJO');
  // Siguiente etapa normal desde la actual (retenida vuelve al flujo con «liberar»; rechazada vuelve a elaborada).
  function siguiente(etapa, selectivo) {
    if (etapa === 'RECHAZADA') return 'ELABORADA';
    if (etapa === 'RETENIDA') return 'LEVANTE';
    if (etapa === 'ANULADA' || etapa === 'RETIRADA') return null;
    const f = flujo(selectivo), i = f.findIndex((e) => e.k === etapa);
    return f[i + 1]?.k || null;
  }
  const nombreEtapa = (k) => ETAPAS.find((e) => e.k === k)?.t || ALTERNAS[k] || k;

  // ===================== Panel DUCA de la póliza de importación =====================
  // Adjuntar el PDF → confirmar → procesar (datos estructurados y cuadres) → aplicar a la póliza; y las etapas aduaneras.
  const BUCKET = 'comercio-exterior';
  const esc = (t) => window.UI.esc(t);
  const fmt = () => window.BANCOS.fmt;
  const m2 = (n) => fmt().monto(n);
  // Fecha local (las marcas de tiempo vienen en UTC: de noche en Guatemala ya serían el día siguiente).
  const local = (iso) => { const t = String(iso); if (!t.includes('T')) return t.slice(0, 10); const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dia = (iso) => (iso ? fmt().fechaDia(local(iso)) : '—');
  const digitos = (t) => String(t || '').replace(/\D/g, '');
  const yo = () => { const p = window.FIN.perfil?.() || {}; return String(p.nombre || p.usuario || '').toUpperCase() || null; };
  const errTxt = (e) => (/com_ducas|com_duca_etapas|comercio-exterior|bucket|schema cache/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 455 (DUCA de la póliza).' : window.UI.traducirError(e));
  const diasEntre = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
  const esAlterna = (k) => !!ALTERNAS[k];

  function controlador({ ctx, cont, base, poliza, lineas, recargar, op = {} }) {
    const { sb } = ctx;
    // op: la misma DUCA para una exportación (fk exportacion_id, carpeta, etapas de salida y cómo se aplica al documento).
    const FK = op.fk || 'poliza_id', CARPETA = op.carpeta || 'poliza', DOC = op.doc || 'póliza', EXP = !!op.exportacion;
    const NOM_EXP = { LEVANTE: ['Autorización de embarque', 'La aduana autoriza la salida de la mercancía del país.'], RETIRADA: ['Embarcada', 'Mercancía embarcada hacia el destino: despacho cerrado.'] };
    const flujo = (s) => flujoBase(s).filter((e) => !EXP || e.k !== 'PAGADA').map((e) => (EXP && NOM_EXP[e.k] ? { ...e, t: NOM_EXP[e.k][0], d: NOM_EXP[e.k][1] } : e));
    const nombreEtapa = (k) => (EXP && NOM_EXP[k] ? NOM_EXP[k][0] : nombreBase(k));
    function siguiente(etapa, selectivo) {
      if (etapa === 'RECHAZADA') return 'ELABORADA';
      if (etapa === 'RETENIDA') return 'LEVANTE';
      if (etapa === 'ANULADA' || etapa === 'RETIRADA') return null;
      const f = flujo(selectivo), i = f.findIndex((e) => e.k === etapa);
      return i < 0 ? f.find((e) => orden(e.k) > orden(etapa))?.k || null : f[i + 1]?.k || null;
    }
    const st = { duca: null, etapas: [], error: '', abierto: false, ocupado: '', archivos: new Map(), borrador: null };
    const repintar = () => { const s = cont.querySelector('.du-duca'); if (s) s.outerHTML = html(!!poliza() && s.classList.contains('du-lado')); ajustar(); };
    // Póliza nueva con DUCA: la DUCA a la izquierda y el encabezado a la derecha, ocupando la pantalla.
    function ajustar() {
      const fm = cont.querySelector('.du-duca')?.closest('.bm-form'); if (!fm) return;
      const div = !poliza() && !!st.borrador; fm.classList.toggle('du-split', div);
    }
    async function cargar() {
      const p = poliza(); st.duca = null; st.etapas = []; st.error = '';
      if (!p) return;
      const r = await sb.from('com_ducas').select('*').eq(FK, p.id).maybeSingle();
      if (r.error) { st.error = errTxt(r.error); return; }
      st.duca = r.data || null;
      if (st.duca) { const e = await sb.from('com_duca_etapas').select('*').eq('duca_id', st.duca.id).order('fecha').order('id'); st.etapas = e.data || []; }
    }
    // Etapa del flujo en la que va (si está retenida, rechazada o anulada: la última etapa normal registrada).
    const etapaBase = () => { const d = st.duca; if (!d || !esAlterna(d.etapa)) return d?.etapa || 'ELABORADA'; return [...st.etapas].reverse().find((e) => !esAlterna(e.etapa))?.etapa || 'ELABORADA'; };
    const marcaEtapa = (k) => { const cls = { RETIRADA: 'aprobada', LEVANTE: 'aprobada', RETENIDA: 'pendiente', RECHAZADA: 'anulada', ANULADA: 'anulada' }[k] || 'editando'; return `<span class="pc-marca ${cls}">${esc(nombreEtapa(k))}</span>`; };
    const chipSel = (s) => (s ? `<span class="du-sel du-${s === 'ROJO' ? 'rojo' : 'verde'}"><i class="ti ti-point-filled" aria-hidden="true"></i>Selectivo ${s.toLowerCase()}</span>` : '');
    const btn = (accion, icono, texto, clase = 'secundario-sm', extra = '') => `<button type="button" class="boton ${clase}" data-duca="${accion}" ${extra}><i class="ti ${icono}" aria-hidden="true"></i>${texto ? ` ${texto}` : ''}</button>`;

    function html(lado = false) {
      const p = poliza(); if (!p) return ctx.admin ? htmlNueva() : '';
      if (st.error) return `<section class="du-duca"><div class="du-cab"><b><i class="ti ti-file-certificate" aria-hidden="true"></i> DUCA</b></div><p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(st.error)}</p></section>`;
      const d = st.duca, ed = ctx.admin, datos = d?.datos;
      const entrada = '<input type="file" accept="application/pdf" data-duca-archivo hidden>';
      let adj;
      if (!d?.pdf_ruta) adj = ed ? `<button type="button" class="du-soltar" data-duca="elegir"><i class="ti ti-file-upload" aria-hidden="true"></i><span><b>Adjuntar el PDF de la DUCA</b><small>Haz clic o arrastra aquí el PDF que entrega el agente aduanal</small></span></button>${entrada}` : '<p class="du-nota">Sin PDF de la DUCA.</p>';
      else adj = `<div class="du-adj"><span class="du-archivo"><i class="ti ti-file-type-pdf" aria-hidden="true"></i><span><b>${esc(d.pdf_nombre || 'DUCA.pdf')}</b><small>${d.pdf_tamano ? `${Math.max(1, Math.round(d.pdf_tamano / 1024))} KB · ` : ''}subido por ${esc(d.pdf_subido_por || '—')} · ${dia(d.pdf_subido_en)}</small></span></span>
        ${btn('ver', 'ti-eye', 'Ver')}${ed && !d.confirmada_en ? btn('elegir', 'ti-refresh', 'Cambiar') + btn('quitar', 'ti-trash', '', 'secundario-sm rp-peligro', 'title="Quitar el PDF" aria-label="Quitar el PDF"') : ''}
        <span class="du-adj-der">${d.confirmada_en ? `<span class="du-ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Confirmada por ${esc(d.confirmada_por || '—')} · ${dia(d.confirmada_en)}</span>${ed ? btn('desconfirmar', 'ti-arrow-back-up', '', 'secundario-sm', 'title="Quitar la confirmación para cambiar el PDF" aria-label="Quitar la confirmación"') : ''}` : ed ? btn('confirmar', 'ti-circle-check', 'Confirmar DUCA', 'primario-sm') : '<span class="du-nota">Pendiente de confirmar</span>'}
        ${d.confirmada_en && ed ? btn('procesar', 'ti-sparkles', datos ? 'Procesar de nuevo' : 'Procesar DUCA', datos ? 'secundario-sm' : 'primario-sm') : ''}</span>${entrada}</div>`;
      const ocup = st.ocupado ? `<p class="du-nota du-ocupado"><i class="ti ti-loader-2 du-gira" aria-hidden="true"></i> ${esc(st.ocupado)}</p>` : '';
      const numero = datos?.numero || p.duca;
      return `<section class="du-duca${lado ? ' du-lado' : ''}"><div class="du-cab"><b><i class="ti ti-file-certificate" aria-hidden="true"></i> DUCA${numero ? ` ${esc(numero)}` : ''}</b>${d ? marcaEtapa(d.etapa) : ''}${chipSel(d?.selectivo)}${datos ? `<small>${esc(datos.tipo)} · aceptada ${dia(datos.fecha_aceptacion)} · procesada ${dia(d.procesada_en)}</small>` : ''}</div>
        <div class="du-paso"><span class="du-n">1</span><div class="du-cuerpo">${adj}${ocup}</div></div>
        ${datos && !lado ? `<div class="du-paso"><span class="du-n">2</span><div class="du-cuerpo">${vistaDatos(datos, p)}</div></div>` : ''}
        ${d ? `<div class="du-paso"><span class="du-n">${datos ? 3 : 2}</span><div class="du-cuerpo">${vistaEtapas()}</div></div>` : ''}</section>`;
    }

    function partesDatos(x, p) {
      x = { ...x, exportador: x.exportador || {}, importador: x.importador || {}, declarante: x.declarante || {}, lineas: x.lineas || [], documentos: x.documentos || [] };
      const une = (sep, ...ps) => ps.filter(Boolean).join(sep);
      const v = x.valores || {}, ok = x.validaciones || [], malos = ok.filter((a) => !a.ok);
      const g = (t, val) => `<div><small>${t}</small>${esc(val || '—')}</div>`;
      const trib = (l, t) => l.tributos?.find((a) => a.tipo === t);
      const tg = (t) => x.tributos?.find((a) => a.tipo === t)?.total || 0;
      const kp = (t, val, cls = '') => `<div class="ec-kpi ${cls}"><small>${t}</small><b>${val}</b></div>`;
      const ed = ctx.admin && !p.nueva && p.estado === 'REGISTRADA';
      const resumen = `<div class="du-resumen"><div class="ec-kpis du-kpis">${kp('Valor de transacción $', m2(v.transaccion))}${kp('Transporte + seguro $', m2((v.transporte || 0) + (v.seguro || 0) + (v.otros || 0)))}${kp('Valor en aduana $', m2(v.aduana))}${kp('Valor en aduana Q', m2((v.aduana || 0) * (v.tasa || 0)))}${kp('DAI Q', m2(tg('DAI')))}${kp('IVA Q', m2(tg('IVA')))}${kp('Total tributos Q', m2(x.total_tributos), 'ec-fin')}</div><div class="du-g">${g('Exportador / proveedor', une(' · ', x.exportador.nombre, x.exportador.pais))}${g('Importador', une(' · ', x.importador.nombre, une(' ', x.importador.tipo_id, x.importador.identificacion)))}${g('Declarante (agente aduanal)', une(' · ', x.declarante.codigo, x.declarante.nombre))}${g('Correlativo del agente', x.correlativo)}
          ${g('Régimen · modalidad · clase', [x.regimen, x.modalidad, x.clase].filter(Boolean).join(' · '))}${g('Aduana de ingreso / destino', [x.aduana_ingreso, x.aduana_destino].filter(Boolean).join(' / '))}${g('Embarque → desembarque', `${x.lugar_embarque || '—'} → ${x.lugar_desembarque || '—'}`)}${g('Transporte · carga', [x.modo_transporte, x.unidad?.contenedores].filter(Boolean).join(' · '))}
          ${g('País de procedencia', x.pais_procedencia)}${g('Depósito / zona franca', x.deposito)}${g('Incoterm · tasa de cambio', `${v.incoterm || '—'} · ${v.tasa || '—'}`)}${g('Peso bruto / neto (kg)', `${m2(v.peso_bruto)} / ${m2(v.peso_neto)}`)}</div></div>`;
      const herr = `<span class="du-tabs-der"><span class="${malos.length ? 'pc-rojo' : 'du-ok'}"><i class="ti ${malos.length ? 'ti-alert-triangle' : 'ti-circle-check'}" aria-hidden="true"></i> ${malos.length ? `${malos.length} diferencia(s)` : 'Cuadra con sus totales'}</span>${btn('excel', 'ti-file-spreadsheet', 'Excel')}${p.nueva ? '' : ed ? btn('aplicar', 'ti-arrow-bar-to-down', `Aplicar a la ${DOC}`, 'primario-sm', `title="Llena el encabezado y los productos de la ${DOC} con los datos de la DUCA"`) : !p.nueva && p.estado && p.estado !== 'REGISTRADA' ? `<span class="du-nota">La ${DOC} está ${String(p.estado).toLowerCase()}: los datos ya no se aplican.</span>` : ''}</span>`;
      const tabs = [
        { k: 'mercancias', t: '<i class="ti ti-package" aria-hidden="true"></i> Mercancías', n: x.lineas.length, html: `<div class="du-tabla"><table><thead><tr><th>#</th><th>Partida</th><th>Descripción</th><th class="num">Cantidad</th><th>U.M.</th><th class="num du-op">Peso neto</th><th class="num">Valor $</th><th class="num du-op">Transporte $</th><th class="num du-op">Seguro $</th><th class="num">Aduana $</th><th class="num">DAI %</th><th class="num">DAI Q</th><th class="num">IVA Q</th><th class="num">Total Q</th></tr></thead>
          <tbody>${x.lineas.map((l) => `<tr><td>${l.linea}</td><td>${esc(l.partida)}</td><td class="du-desc" title="${esc(l.descripcion)}">${esc(l.descripcion)}</td><td class="num">${m2(l.cantidad)}</td><td>${esc(l.unidad)}</td><td class="num du-op">${m2(l.peso_neto)}</td><td class="num">${m2(l.valor)}</td><td class="num du-op">${m2(l.transporte)}</td><td class="num du-op">${m2(l.seguro)}</td><td class="num">${m2(l.aduana)}</td><td class="num">${trib(l, 'DAI')?.tasa ?? '—'}</td><td class="num">${m2(trib(l, 'DAI')?.total || 0)}</td><td class="num">${m2(trib(l, 'IVA')?.total || 0)}</td><td class="num fuerte">${m2(l.total)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="5">Totales</td><td class="num du-op">${m2(v.peso_neto)}</td><td class="num">${m2(v.transaccion)}</td><td class="num du-op">${m2(v.transporte)}</td><td class="num du-op">${m2(v.seguro)}</td><td class="num">${m2(v.aduana)}</td><td></td><td class="num">${m2(tg('DAI'))}</td><td class="num">${m2(tg('IVA'))}</td><td class="num">${m2(x.total_tributos)}</td></tr></tfoot></table></div>` },
        { k: 'documentos', t: '<i class="ti ti-files" aria-hidden="true"></i> Documentos', n: x.documentos.length, html: `<div class="du-tabla"><table><thead><tr><th>Código</th><th>Documento</th><th>Número</th><th>Fecha</th><th>Líneas</th><th>Emisor</th><th class="num">Monto</th></tr></thead>
          <tbody>${x.documentos.map((a) => `<tr><td>${a.codigo}</td><td>${esc(a.tipo)}</td><td>${esc(a.numero)}</td><td>${dia(a.fecha)}</td><td>${esc(a.lineas)}</td><td>${esc(a.autoridad_nombre)}</td><td class="num">${a.monto ? m2(a.monto) : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="tk-vacio">Sin documentos.</td></tr>'}</tbody></table></div>` },
        { k: 'revision', t: '<i class="ti ti-checklist" aria-hidden="true"></i> Revisión', n: malos.length ? malos.length + ' ✗' : '✓', cls: malos.length ? 'mal' : 'bien', html: `<div class="du-dos"><div><ul class="du-rev">${ok.map((a) => `<li class="${a.aviso ? 'du-aviso' : a.ok ? 'du-ok' : 'pc-rojo'}"><i class="ti ${a.aviso ? 'ti-info-circle' : a.ok ? 'ti-check' : 'ti-x'}" aria-hidden="true"></i> ${esc(a.texto)}</li>`).join('')}</ul>
          ${x.observaciones ? `<b class="du-sub">Observaciones</b><p class="du-obs">${esc(x.observaciones)}</p>` : ''}</div></div>` }];
      return { resumen, herr, tabs };
    }
    const tabBtn = (T, o) => `<button type="button" class="du-tab ${T === o.k ? 'activa' : ''}" data-duca="tab" data-t="${o.k}" role="tab" aria-selected="${T === o.k}">${o.t}${o.n != null ? ` <span class="du-cuenta ${o.cls || ''}">${o.n}</span>` : ''}</button>`;
    const tabPan = (T, o) => `<div class="du-panel du-p-${o.k}" data-panel="${o.k}" ${T === o.k ? '' : 'hidden'}>${o.html}</div>`;
    function vistaDatos(x, p) {
      const P = partesDatos(x, p), T = P.tabs.some((o) => o.k === st.tab) ? st.tab : 'mercancias';
      return `${P.resumen}<div class="du-datos"><div class="du-tabs" role="tablist">${P.tabs.map((o) => tabBtn(T, o)).join('')}${P.herr}</div>${P.tabs.map((o) => tabPan(T, o)).join('')}</div>`;
    }

    function vistaEtapas() {
      const d = st.duca, E = st.etapas, sel = d.selectivo, act = d.etapa, ed = ctx.admin, bas = etapaBase(), iB = orden(bas);
      const ult = (k) => [...E].reverse().find((e) => e.etapa === k);
      const pasos = flujo(sel).map((e) => { const r = ult(e.k), i = orden(e.k);
        const cls = !esAlterna(act) && e.k === act ? (act === 'RETIRADA' ? 'hecho' : 'actual') : i <= iB && r ? 'hecho' : i < iB ? 'hecho' : '';
        return `<li class="${cls}" title="${esc(e.d)}"><span>${e.t}${e.k === 'SELECTIVO' && sel ? ` ${sel.toLowerCase()}` : ''}</span><small>${r ? dia(r.fecha) : i < iB ? 'sin fecha' : '—'}</small></li>`; }).join('');
      // Avisos: lo que sigue según la etapa, los plazos y lo que dice la DUCA procesada.
      const av = [], hoy = fmt().hoy(), x = d.datos, sig = siguiente(act, sel);
      if (x?.fecha_aceptacion && iB < orden('ACEPTADA') && !esAlterna(act)) av.push(`<li class="du-sug"><i class="ti ti-bulb" aria-hidden="true"></i> La DUCA procesada ya tiene número y fecha de aceptación (${dia(x.fecha_aceptacion)}).${ed ? ` ${btn('hasta-aceptada', 'ti-player-track-next', 'Registrar hasta «Aceptada»')}` : ''}</li>`);
      if (act === 'SELECTIVO' && sel === 'ROJO') av.push('<li><i class="ti ti-alert-triangle" aria-hidden="true"></i> Selectivo rojo: sigue la verificación física y documental (cantidades, pesos, valores, documentos y permisos previos).</li>');
      if (act === 'SELECTIVO' && sel === 'VERDE') av.push('<li><i class="ti ti-circle-check" aria-hidden="true"></i> Selectivo verde: procede el levante sin revisión física (puede haber controles posteriores).</li>');
      if (act === 'RETENIDA') av.push('<li class="pc-rojo"><i class="ti ti-lock" aria-hidden="true"></i> Mercancía retenida: atiende las observaciones de la aduana (permisos sanitarios, fitosanitarios u otros) y registra el levante cuando se libere.</li>');
      if (act === 'RECHAZADA') av.push('<li class="pc-rojo"><i class="ti ti-x" aria-hidden="true"></i> Declaración rechazada: el agente la corrige y la vuelve a transmitir (regresa a «Elaborada»).</li>');
      if (act === 'ANULADA') av.push('<li class="pc-rojo"><i class="ti ti-ban" aria-hidden="true"></i> DUCA anulada.</li>');
      const acep = d.fecha_aceptacion || ult('ACEPTADA')?.fecha;
      if (acep && iB >= orden('ACEPTADA') && iB < orden('LEVANTE') && !['ANULADA', 'RECHAZADA'].includes(act)) av.push(`<li><i class="ti ti-clock" aria-hidden="true"></i> ${diasEntre(acep, hoy)} día(s) desde la aceptación sin ${EXP ? 'autorización de embarque' : 'levante'}.</li>`);
      const vence = d.fecha_vencimiento;
      if (vence && iB < orden('RETIRADA') && act !== 'ANULADA') { const n = diasEntre(hoy, vence); av.push(`<li class="${n <= 5 ? 'pc-rojo' : ''}"><i class="ti ti-calendar-due" aria-hidden="true"></i> ${n < 0 ? `Plazo de la DUCA (casilla 14) vencido hace ${-n} día(s)` : `Plazo de la DUCA (casilla 14) vence en ${n} día(s)`} · ${dia(vence)}.</li>`); }
      if (act === 'LEVANTE') av.push(EXP ? '<li><i class="ti ti-ship" aria-hidden="true"></i> Con la autorización de embarque la mercancía ya puede salir de la bodega y embarcarse.</li>' : '<li><i class="ti ti-truck" aria-hidden="true"></i> Con el levante ya se puede retirar la mercancía e ingresarla a la bodega.</li>');
      const opciones = [sig, ...(['TRANSMITIDA', 'ACEPTADA'].includes(act) ? ['RECHAZADA'] : []), ...(iB >= orden('SELECTIVO') && !['RETIRADA', 'RETENIDA', 'LEVANTE'].includes(act) ? ['RETENIDA'] : []), ...(!['RETIRADA', 'ANULADA'].includes(act) ? ['ANULADA'] : [])].filter((k, i, a) => k && a.indexOf(k) === i);
      const form = ed && opciones.length ? `<form class="du-etapa-form" novalidate><label class="campo"><span>Registrar etapa</span><select name="etapa">${opciones.map((k) => `<option value="${k}">${k === sig && act === 'RETENIDA' ? 'Liberada · ' : ''}${esc(nombreEtapa(k))}</option>`).join('')}</select></label>
          <label class="campo du-sel-campo" ${sig === 'SELECTIVO' ? '' : 'hidden'}><span>Resultado del selectivo</span><select name="selectivo"><option value="VERDE">Verde · levante sin revisión</option><option value="ROJO">Rojo · verificación física y documental</option></select></label>
          <label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${hoy}" max="${hoy}"></label><label class="campo du-nota-campo"><span>Nota</span><input name="nota" placeholder="Boleta de pago, observación de la aduana, marchamo…" autocomplete="off"></label>
          <button type="submit" class="boton primario-sm"><i class="ti ti-check" aria-hidden="true"></i> Registrar</button><p class="modal-error tk-error" role="alert"></p></form>` : '';
      return `<div class="du-et"><div class="du-et-cab"><b class="du-sub">Etapas de la DUCA</b>${esAlterna(act) ? marcaEtapa(act) : ''}</div><ol class="du-pasos">${pasos}</ol>
        ${av.length ? `<ul class="du-avisos">${av.join('')}</ul>` : ''}${form}
        ${E.length ? `<details class="du-hist"><summary>Historial de etapas (${E.length})</summary><table><tbody>${[...E].reverse().map((e, i) => `<tr><td>${dia(e.fecha)}</td><td>${esc(nombreEtapa(e.etapa))}${e.selectivo ? ` · ${e.selectivo.toLowerCase()}` : ''}</td><td>${esc(e.nota || '')}</td><td>${esc(e.usuario || '')}</td><td>${ed && i === 0 ? `<button type="button" class="icono-boton" data-duca="deshacer" data-id="${e.id}" title="Quitar esta etapa (la última)" aria-label="Quitar la última etapa"><i class="ti ti-arrow-back-up" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('')}</tbody></table></details>` : ''}</div>`;
    }

    // ---------- Acciones ----------
    async function asegurar() {
      if (st.duca) return st.duca;
      const r = await sb.from('com_ducas').insert({ [FK]: poliza().id }).select('*').single();
      if (r.error) throw r.error; st.duca = r.data; return st.duca;
    }
    async function subir(file) {
      if (!file) return;
      if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return window.FIN.aviso('La DUCA debe ser un archivo PDF');
      if (file.size > 15728640) return window.FIN.aviso('El PDF pasa de 15 MB');
      if (!poliza()) { st.borrador = { file, buffer: await file.arrayBuffer(), confirmada: false, datos: null }; window.FIN.aviso('DUCA adjuntada: revísala con «Ver» y confírmala'); return repintar(); }
      try {
        const d = await asegurar(), p = poliza(), ruta = `${ctx.sel.loc}/${CARPETA}-${p.id}/duca-${Date.now()}.pdf`;
        window.FIN.aviso('Subiendo la DUCA…');
        const up = await sb.storage.from(BUCKET).upload(ruta, file, { contentType: 'application/pdf', upsert: true }); if (up.error) throw up.error;
        const r = await sb.from('com_ducas').update({ pdf_ruta: ruta, pdf_nombre: file.name, pdf_tamano: file.size, pdf_subido_por: yo(), pdf_subido_en: new Date().toISOString(), confirmada_por: null, confirmada_en: null }).eq('id', d.id).select('*').single();
        if (r.error) { await sb.storage.from(BUCKET).remove([ruta]); throw r.error; }
        if (d.pdf_ruta && d.pdf_ruta !== ruta) await sb.storage.from(BUCKET).remove([d.pdf_ruta]);
        st.archivos.set(ruta, await file.arrayBuffer()); st.duca = r.data;
        window.FIN.aviso('DUCA adjuntada: revísala con «Ver» y confírmala'); await recargar();
      } catch (e) { window.FIN.aviso(errTxt(e)); }
    }
    async function pdfDe(d) {
      if (st.archivos.has(d.pdf_ruta)) return st.archivos.get(d.pdf_ruta).slice(0);
      const r = await sb.storage.from(BUCKET).download(d.pdf_ruta); if (r.error) throw r.error;
      const b = await r.data.arrayBuffer(); st.archivos.set(d.pdf_ruta, b); return b.slice(0);
    }
    async function ver() {
      const d = st.duca; if (!d?.pdf_ruta) return;
      const w = window.open('', '_blank');
      try { const r = await sb.storage.from(BUCKET).createSignedUrl(d.pdf_ruta, 600); if (r.error) throw r.error; if (w) w.location = r.data.signedUrl; else window.open(r.data.signedUrl, '_blank'); }
      catch (e) { if (w) w.close(); window.FIN.aviso(errTxt(e)); }
    }
    async function actualizar(patch, aviso) {
      const r = await sb.from('com_ducas').update(patch).eq('id', st.duca.id).select('*').single();
      if (r.error) { window.FIN.aviso(errTxt(r.error)); return false; }
      st.duca = r.data; if (aviso) window.FIN.aviso(aviso); await recargar(); return true;
    }
    async function procesar() {
      const d = st.duca; if (!d?.pdf_ruta) return;
      st.ocupado = 'Leyendo la DUCA…'; recargar(true);
      try {
        const x = await window.COM_DUCA.leer(await pdfDe(d));
        st.ocupado = ''; st.abierto = true;
        if (!x.numero && !x.lineas.length) { window.FIN.aviso('No se reconoció el contenido: el PDF no parece una DUCA con texto (si es una imagen escaneada no se puede leer)'); return recargar(true); }
        await actualizar({ datos: x, procesada_por: yo(), procesada_en: new Date().toISOString(), fecha_aceptacion: x.fecha_aceptacion, fecha_vencimiento: x.fecha_vencimiento },
          x.validaciones.every((a) => a.ok) ? `DUCA procesada: ${x.lineas.length} línea(s), cuadra con sus totales` : 'DUCA procesada con diferencias: mira la revisión de la DUCA');
      } catch (e) { st.ocupado = ''; window.FIN.aviso(`No se pudo leer el PDF: ${e.message || e}`); recargar(true); }
    }
    // Aplica la DUCA a la póliza: encabezado (DUCA, proveedor, Incoterm, tasa, flete, seguro, BL) y los productos con su partida.
    // Lo que la DUCA aporta a la póliza: encabezado, partidas por crear y líneas.
    // Aduana del catálogo: por código o por el nombre que corresponde al código SAT (GTPRQPQ = Puerto Quetzal…).
    const ADUANA_CLAVE = [[/PRQ|PQZ|QTZ/, 'QUETZAL'], [/PBR|BRR/, 'BARRIOS'], [/STC|STO|SAN?TO/, 'SANTO TOM'], [/ACG|CEN/, 'CENTRAL'], [/AUR|AER|GUAAA/, 'A[EÉ]RE|AURORA'], [/TCU|TEC/, 'TEC[UÚ]N'], [/PDA|PEA/, 'PEDRO'], [/MEL/, 'MELCHOR'], [/MES/, 'MESILLA'], [/CAR/, 'CARMEN'], [/AGC|AGU/, 'AGUA CALIENTE'], [/VNU|VLN/, 'VALLE NUEVO'], [/SCR/, 'CRIST[OÓ]BAL'], [/EXP|EXR/, 'EXPRESS'], [/ZOL/, 'ZOLIC']];
    function aduanaDe(B, x) {
      const cods = [x.aduana_ingreso, x.aduana_destino, x.aduana_registro].filter(Boolean).map((c) => String(c).toUpperCase());
      for (const c of cods) {
        const a = B.aduanas.find((y) => String(y.codigo || '').toUpperCase() === c); if (a) return a;
        const k = ADUANA_CLAVE.find(([re]) => re.test(c.replace(/^GT/, '')));
        const b = k && B.aduanas.find((y) => new RegExp(k[1], 'i').test(y.nombre || '')); if (b) return b;
      }
      return null;
    }
    // Agente aduanal del catálogo: por código de declarante, NIT o nombre.
    function agenteDe(B, x) {
      const d = x.declarante || {}, n = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      return (B.agentes || []).find((a) => (d.codigo && String(a.codigo ?? '') === String(d.codigo)) || (d.codigo && n(a.licencia) === n(d.codigo)) || (d.identificacion && n(a.nit) === n(d.identificacion))
        || (d.nombre && n(a.nombre).length > 5 && n(a.nombre) === n(d.nombre))) || null;
    }
    function deDuca(x, p = {}) {
      const B = base(), v = x.valores;
      const partidaDe = (cod) => { const d = digitos(cod); return B.partidas.find((a) => digitos(a.codigo) === d) || B.partidas.find((a) => digitos(a.codigo).length >= 8 && d.startsWith(digitos(a.codigo))); };
      const nuevas = [...new Set(x.lineas.map((l) => l.partida).filter((c) => c && !partidaDe(c)))];
      const norm = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const prov = B.proveedores.find((a) => norm(a.nombre_comercial).length > 3 && (norm(a.nombre_comercial) === norm(x.exportador.nombre) || norm(x.exportador.nombre).startsWith(norm(a.nombre_comercial))));
      const bl = x.documentos.find((a) => [705, 714, 740, 741].includes(a.codigo));
      const facturas = (x.facturas.length ? x.facturas.map((a) => a.numero) : x.documentos.filter((a) => a.codigo === 380).map((a) => a.numero)).filter((a, i, l) => l.indexOf(a) === i);
      const usd = ctx.monedas.find((m) => m.iso === 'USD');
      const enc = { tipo_duca: ['DUCA-D', 'DUCA-F', 'DUCA-T'].includes(x.tipo) ? x.tipo : p.tipo_duca, duca: x.numero || p.duca, fecha: x.fecha_aceptacion || p.fecha, proveedor_nombre: (prov?.nombre_comercial || x.exportador.nombre || p.proveedor_nombre || '').toUpperCase(), proveedor_id: prov?.id || p.proveedor_id || null,
        factura_exterior: facturas.join(', ') || p.factura_exterior, pais_origen: x.exportador.pais || x.pais_procedencia || p.pais_origen,
        incoterm: B.incoterms.some((a) => a.codigo === v.incoterm) ? v.incoterm : p.incoterm, moneda_id: usd?.id || p.moneda_id, tipo_cambio: v.tasa || p.tipo_cambio,
        documento_transporte: bl?.numero || p.documento_transporte, flete_moneda: v.transporte, seguro_moneda: v.seguro,
        aduana_id: aduanaDe(B, x)?.id || p.aduana_id, agente_id: agenteDe(B, x)?.id || p.agente_id };
      return { B, v, partidaDe, nuevas, prov, bl, enc };
    }
    // Crea las partidas que faltan y guarda los productos de la DUCA como líneas de la póliza (reemplaza las que tenga).
    async function guardarLineas(polizaId, x, borrar) {
      const { B, partidaDe, nuevas } = deDuca(x);
      let r;
      for (const cod of nuevas) {
        const l = x.lineas.find((a) => a.partida === cod), dai = l.tributos.find((a) => a.tipo === 'DAI')?.tasa || 0, iva = l.tributos.find((a) => a.tipo === 'IVA')?.tasa || 12, d = digitos(cod);
        const codigo = d.length >= 8 ? [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8), d.slice(8)].filter(Boolean).join('.') : cod;
        r = await sb.from('com_partidas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo, descripcion: (l.descripcion || codigo).slice(0, 120), dai, iva, observaciones: `Creada desde la DUCA ${x.numero || x.correlativo}` }).select('*').single();
        if (r.error) throw r.error; B.partidas.push(r.data);
      }
      if (borrar) { r = await sb.from('com_poliza_lineas').delete().eq('poliza_id', polizaId); if (r.error) throw r.error; }
      if (!x.lineas.length) return;
      r = await sb.from('com_poliza_lineas').insert(x.lineas.map((l, i) => ({ poliza_id: polizaId, linea: i + 1, descripcion: l.descripcion || `LÍNEA ${l.linea}`, partida_id: partidaDe(l.partida)?.id || null, cantidad: l.cantidad > 0 ? l.cantidad : 1, peso: l.peso_neto || 0, fob_moneda: l.valor })));
      if (r.error) throw r.error;
    }
    async function aplicar() {
      const p = poliza(), x = st.duca?.datos, actuales = lineas(); if (!p || !x) return;
      if (op.aplicar) return op.aplicar(x);
      if (p.estado !== 'REGISTRADA') return window.FIN.aviso('La póliza ya no está registrada');
      const { v, nuevas, prov, bl, enc } = deDuca(x, p);
      const ref = x.numero || `correlativo ${x.correlativo}`, ad = aduanaDe(base(), x), ag = agenteDe(base(), x);
      const msg = [`¿Aplicar la DUCA ${ref} a la póliza ${p.numero}?`, '',
        `Encabezado: ${x.tipo} ${ref}, fecha ${x.fecha_aceptacion ? dia(x.fecha_aceptacion) : 'sin aceptar'}, aduana ${ad ? ad.nombre : `${x.aduana_destino || x.aduana_ingreso || '—'} (no está en el catálogo)`}, agente ${ag ? ag.nombre : `${x.declarante?.nombre || '—'} (no está en el catálogo)`}, proveedor ${x.exportador.nombre}${prov ? ' (del catálogo)' : ''}, Incoterm ${v.incoterm}, tasa ${v.tasa}, flete $ ${m2(v.transporte)}, seguro $ ${m2(v.seguro)}${bl ? `, BL ${bl.numero}` : ''}.`,
        `Productos: ${x.lineas.length} línea(s) por $ ${m2(v.transaccion)}${actuales.length ? `; reemplazan las ${actuales.length} línea(s) que tiene ahora` : ''}.`,
        nuevas.length ? `Partidas nuevas en el catálogo: ${nuevas.join(', ')} (con el DAI y el IVA de la DUCA).` : 'Todas las partidas ya están en el catálogo.',
        v.otros ? `Otros gastos de la DUCA ($ ${m2(v.otros)}): regístralos en los gastos locales.` : ''].filter((a) => a !== '').join('\n');
      if (!confirm(msg)) return;
      try {
        const r = await sb.from('com_polizas').update(enc).eq('id', p.id); if (r.error) throw r.error;
        await guardarLineas(p.id, x, actuales.length > 0);
        window.FIN.aviso(`DUCA aplicada: ${x.lineas.length} producto(s) en la póliza`);
        await recargar();
      } catch (e) { window.FIN.aviso(errTxt(e)); recargar(); }
    }
    async function registrar(etapa, fecha, selectivo, nota) {
      const d = st.duca; if (!d) return '';
      const ultima = st.etapas[st.etapas.length - 1];
      if (ultima && fecha < ultima.fecha) return `La fecha no puede ser anterior a la última etapa (${dia(ultima.fecha)})`;
      if (fecha > fmt().hoy()) return 'La fecha no puede ser futura';
      const r = await sb.from('com_duca_etapas').insert({ duca_id: d.id, etapa, fecha, selectivo: etapa === 'SELECTIVO' ? selectivo : null, nota: nota || null, usuario: yo() });
      if (r.error) return errTxt(r.error);
      window.FIN.aviso(`Etapa registrada: ${nombreEtapa(etapa)}${etapa === 'SELECTIVO' ? ` ${selectivo.toLowerCase()}` : ''}`); await recargar(); return '';
    }
    async function hastaAceptada() {
      const d = st.duca, f = d.datos?.fecha_aceptacion; if (!f) return;
      const faltan = ['ELABORADA', 'TRANSMITIDA', 'ACEPTADA'].filter((k) => !st.etapas.some((e) => e.etapa === k));
      if (!faltan.length) return;
      const r = await sb.from('com_duca_etapas').insert(faltan.map((k) => ({ duca_id: d.id, etapa: k, fecha: f, nota: 'Según la DUCA procesada', usuario: yo() })));
      if (r.error) return window.FIN.aviso(errTxt(r.error));
      window.FIN.aviso('Etapas registradas hasta «Aceptada»'); recargar();
    }
    function excel() {
      const x = st.duca?.datos || st.borrador?.datos, p = poliza(); if (!x) return;
      const t = (l, k) => l.tributos.find((a) => a.tipo === k);
      const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
      window.COM_DUCA._exportar({ titulo: `DUCA ${x.numero}${p ? ` · póliza ${p.numero}` : ''}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'DUCA', archivo: `duca_${String(x.numero || p?.numero || 'nueva').replace(/[^\w-]/g, '_')}`,
        parametros: [`${x.tipo} ${x.numero} · aceptada ${dia(x.fecha_aceptacion)}`, `Exportador: ${x.exportador.nombre}`, `Importador: ${x.importador.nombre}`, `Incoterm ${x.valores.incoterm} · tasa ${x.valores.tasa}`],
        columnas: [col('#', 'entero', 5), col('Partida', 'texto', 12), col('Descripción', 'texto', 44), col('Cantidad', 'numero', 9), col('U.M.', 'texto', 6), col('Peso neto', 'numero', 10), col('Valor $', 'monto', 12), col('Transporte $', 'monto', 11), col('Seguro $', 'monto', 10), col('Aduana $', 'monto', 12), col('DAI %', 'numero', 7), col('DAI Q', 'monto', 12), col('IVA Q', 'monto', 12), col('Total Q', 'monto', 12)],
        filas: [...x.lineas.map((l) => ({ valores: [l.linea, l.partida, l.descripcion, l.cantidad, l.unidad, l.peso_neto, l.valor, l.transporte, l.seguro, l.aduana, t(l, 'DAI')?.tasa ?? 0, t(l, 'DAI')?.total || 0, t(l, 'IVA')?.total || 0, l.total] })),
          { valores: ['Total', '', '', '', '', x.valores.peso_neto, x.valores.transaccion, x.valores.transporte, x.valores.seguro, x.valores.aduana, '', x.tributos.find((a) => a.tipo === 'DAI')?.total || 0, x.tributos.find((a) => a.tipo === 'IVA')?.total || 0, x.total_tributos], tipo: 'total' }] }, 'EXCEL', false);
    }

    // ---------- Póliza nueva: la DUCA se adjunta, confirma y procesa antes de crearla ----------
    function htmlNueva() {
      const b = st.borrador, x = b?.datos;
      const entrada = '<input type="file" accept="application/pdf" data-duca-archivo hidden>';
      const adj = !b ? `<button type="button" class="du-soltar" data-duca="elegir"><i class="ti ti-file-upload" aria-hidden="true"></i><span><b>Adjuntar el PDF de la DUCA</b><small>Haz clic o arrastra aquí el PDF: al procesarlo se llena la ${DOC} con sus datos y productos</small></span></button>${entrada}`
        : `<div class="du-adj"><span class="du-archivo"><i class="ti ti-file-type-pdf" aria-hidden="true"></i><span><b>${esc(b.file.name)}</b><small>${Math.max(1, Math.round(b.file.size / 1024))} KB · se guarda al crear la ${DOC}</small></span></span>
          ${btn('ver', 'ti-eye', 'Ver')}${!b.confirmada ? btn('elegir', 'ti-refresh', 'Cambiar') : ''}${btn('quitar', 'ti-trash', '', 'secundario-sm rp-peligro', 'title="Quitar el PDF" aria-label="Quitar el PDF"')}
          <span class="du-adj-der">${b.confirmada ? `<span class="du-ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Confirmada por ${esc(yo() || '—')}</span>${btn('desconfirmar', 'ti-arrow-back-up', '', 'secundario-sm', 'title="Quitar la confirmación" aria-label="Quitar la confirmación"')}${btn('procesar', 'ti-sparkles', x ? 'Procesar de nuevo' : 'Procesar DUCA', x ? 'secundario-sm' : 'primario-sm')}` : btn('confirmar', 'ti-circle-check', 'Confirmar DUCA', 'primario-sm')}</span>${entrada}</div>`;
      const ocup = st.ocupado ? `<p class="du-nota du-ocupado"><i class="ti ti-loader-2 du-gira" aria-hidden="true"></i> ${esc(st.ocupado)}</p>` : '';
      return `<section class="du-duca"><div class="du-cab"><b><i class="ti ti-file-certificate" aria-hidden="true"></i> DUCA${x?.numero ? ` ${esc(x.numero)}` : ''}</b>${x ? `<small>${esc(x.tipo)} · aceptada ${dia(x.fecha_aceptacion)}</small>` : ''}</div>
        <div class="du-paso"><span class="du-n">1</span><div class="du-cuerpo">${adj}${ocup}</div></div>
        ${x ? `<div class="du-paso"><span class="du-n">2</span><div class="du-cuerpo">${vistaDatos(x, { nueva: true })}</div></div>` : ''}
        <p class="du-nota du-pie"><i class="ti ti-route" aria-hidden="true"></i> Las etapas de la DUCA (${EXP ? 'aceptada, selectivo, autorización de embarque…' : 'aceptada, pago, selectivo, levante…'}) se registran después de crear la ${DOC}.</p></section>`;
    }
    // Llena el encabezado de la póliza nueva con lo que dice la DUCA.
    function llenarForm(x) {
      const fm = cont.querySelector(op.form || 'form.com-enc'); if (!fm) return;
      const enc = op.encabezado ? op.encabezado(x) : deDuca(x).enc;
      Object.entries(enc).forEach(([k, v]) => { const c = fm.elements[k]; if (!c || v == null || v === '') return; c.value = v; c.classList.add('du-lleno'); });
    }
    async function procesarBorrador() {
      const b = st.borrador; if (!b) return;
      st.ocupado = 'Leyendo la DUCA…'; repintar();
      try {
        const x = await window.COM_DUCA.leer(b.buffer.slice(0));
        st.ocupado = '';
        if (!x.numero && !x.lineas.length) { window.FIN.aviso('No se reconoció el contenido: el PDF no parece una DUCA con texto (si es una imagen escaneada no se puede leer)'); return repintar(); }
        b.datos = x; st.abierto = true; repintar(); llenarForm(x);
        window.FIN.aviso(x.validaciones.every((a) => a.ok) ? `DUCA procesada: ${x.lineas.length} línea(s), cuadra. Revisa el encabezado y pulsa «Crear póliza»` : 'DUCA procesada con diferencias: mira la revisión de la DUCA');
      } catch (e) { st.ocupado = ''; window.FIN.aviso(`No se pudo leer el PDF: ${e.message || e}`); repintar(); }
    }
    // Recién creada la póliza: guarda el PDF, la DUCA procesada y sus productos.
    async function trasCrear(id) {
      const b = st.borrador; st.borrador = null; if (!b) return;
      const ruta = `${ctx.sel.loc}/${CARPETA}-${id}/duca-${Date.now()}.pdf`;
      try {
        const up = await sb.storage.from(BUCKET).upload(ruta, b.file, { contentType: 'application/pdf', upsert: true }); if (up.error) throw up.error;
        const ahora = new Date().toISOString(), x = b.datos;
        const r = await sb.from('com_ducas').insert({ [FK]: id, pdf_ruta: ruta, pdf_nombre: b.file.name, pdf_tamano: b.file.size, pdf_subido_por: yo(), pdf_subido_en: ahora,
          ...(b.confirmada ? { confirmada_por: yo(), confirmada_en: ahora } : {}),
          ...(x ? { datos: x, procesada_por: yo(), procesada_en: ahora, fecha_aceptacion: x.fecha_aceptacion, fecha_vencimiento: x.fecha_vencimiento } : {}) });
        if (r.error) { await sb.storage.from(BUCKET).remove([ruta]); throw r.error; }
        st.archivos.set(ruta, b.buffer);
        if (x) await (op.guardarLineas ? op.guardarLineas(id, x, false) : guardarLineas(id, x, false));
        window.FIN.aviso(x ? `${DOC[0].toUpperCase()}${DOC.slice(1)} creada con la DUCA: PDF guardado y ${x.lineas.length} producto(s)` : `${DOC[0].toUpperCase()}${DOC.slice(1)} creada con el PDF de la DUCA`);
      } catch (e) { window.FIN.aviso(`La ${DOC} se creó, pero no se guardó la DUCA: ${errTxt(e)}`); }
    }
    const limpiar = () => { st.borrador = null; st.ocupado = ''; };
    // Aviso al ingresar a bodega si la DUCA aún no tiene levante.
    const avisoIngreso = () => { const d = st.duca; return d && !['LEVANTE', 'RETIRADA'].includes(d.etapa) ? `La DUCA está en «${nombreEtapa(d.etapa)}» y todavía no tiene ${EXP ? 'autorización de embarque' : 'levante'} de la aduana.` : ''; };

    // ---------- Eventos (los reenvía la pantalla de pólizas) ----------
    async function click(e) {
      const b = e.target.closest('[data-duca]'); if (!b) return false;
      const a = b.dataset.duca;
      if (!poliza() && st.borrador && ['ver', 'quitar', 'confirmar', 'desconfirmar', 'procesar'].includes(a)) {
        const d = st.borrador;
        if (a === 'ver') window.open(URL.createObjectURL(d.file), '_blank');
        else if (a === 'quitar') { st.borrador = null; repintar(); }
        else if (a === 'confirmar') { d.confirmada = true; window.FIN.aviso('DUCA confirmada: ya se puede procesar'); repintar(); }
        else if (a === 'desconfirmar') { d.confirmada = false; d.datos = null; repintar(); }
        else procesarBorrador();
        return true;
      }
      if (a === 'tab') { st.tab = b.dataset.t; const box = b.closest('.du-datos'); box.querySelectorAll('.du-tab').forEach((x) => { const on = x === b; x.classList.toggle('activa', on); x.setAttribute('aria-selected', on); }); box.querySelectorAll('.du-panel').forEach((x) => { x.hidden = x.dataset.panel !== st.tab; }); return true; }
      if (a === 'elegir') cont.querySelector('[data-duca-archivo]')?.click();
      else if (a === 'ver') ver();
      else if (a === 'quitar') { if (confirm('¿Quitar el PDF de la DUCA? Se borra el archivo y su contenido procesado; no se puede deshacer.')) { const ruta = st.duca.pdf_ruta; if (await actualizar({ pdf_ruta: null, pdf_nombre: null, pdf_tamano: null, datos: null, procesada_en: null, procesada_por: null }, 'PDF de la DUCA quitado')) await sb.storage.from(BUCKET).remove([ruta]); } }
      else if (a === 'confirmar') await actualizar({ confirmada_por: yo(), confirmada_en: new Date().toISOString() }, 'DUCA confirmada: ya se puede procesar');
      else if (a === 'desconfirmar') { if (confirm('¿Quitar la confirmación de la DUCA para cambiar el PDF?')) await actualizar({ confirmada_por: null, confirmada_en: null }, 'Confirmación quitada'); }
      else if (a === 'procesar') procesar();
      else if (a === 'aplicar') aplicar();
      else if (a === 'excel') excel();
      else if (a === 'hasta-aceptada') hastaAceptada();
      else if (a === 'deshacer') { if (confirm('¿Quitar la última etapa registrada?')) { const r = await sb.from('com_duca_etapas').delete().eq('id', Number(b.dataset.id)); if (r.error) window.FIN.aviso(errTxt(r.error)); else recargar(); } }
      return true;
    }
    function change(e) {
      if (e.target.matches('[data-duca-archivo]')) { subir(e.target.files?.[0]); return true; }
      if (e.target.closest('.du-etapa-form') && e.target.name === 'etapa') { e.target.form.querySelector('.du-sel-campo').hidden = e.target.value !== 'SELECTIVO'; return true; }
      return !!e.target.closest('.du-duca');
    }
    async function submit(e) {
      if (!e.target.matches('.du-etapa-form')) return false;
      e.preventDefault();
      const el = e.target.elements, err = e.target.querySelector('.modal-error');
      err.textContent = (await registrar(el.etapa.value, el.fecha.value || fmt().hoy(), el.selectivo.value, el.nota.value.trim())) || '';
      return true;
    }
    function toggle(e) { if (e.target.matches?.('.du-datos')) st.abierto = e.target.open; }
    function soltar(e) {
      const z = e.target.closest?.('.du-soltar'); if (!z) return;
      if (e.type === 'dragover') { e.preventDefault(); z.classList.add('du-encima'); }
      if (e.type === 'dragleave') z.classList.remove('du-encima');
      if (e.type === 'drop') { e.preventDefault(); z.classList.remove('du-encima'); subir(e.dataTransfer.files?.[0]); }
    }
    ['dragover', 'dragleave', 'drop'].forEach((t) => cont.addEventListener(t, soltar));
    cont.addEventListener('toggle', toggle, true);
    function pestanas() {
      const p = poliza(), x = st.duca?.datos; if (!p || !x) return null;
      const P = partesDatos(x, p);
      return { herr: P.herr, tabs: [{ k: 'resumen', t: '<i class="ti ti-file-certificate" aria-hidden="true"></i> DUCA', html: P.resumen }, ...P.tabs.map((o) => (o.k === 'mercancias' ? { ...o, t: '<i class="ti ti-package" aria-hidden="true"></i> Mercancías' } : o))] };
    }
    return { lado: () => html(true), pestanas, tabBtn, tabPan, cargar, html, click, change, submit, avisoIngreso, trasCrear, limpiar, ajustar, estado: st };
  }

  const flujoBase = flujo, nombreBase = nombreEtapa;
  window.COM_DUCA = { controlador, leerHojas, analizar, leer: async (buf) => analizar(await leerHojas(buf)), validar, ETAPAS, ALTERNAS, flujo, siguiente, orden, nombreEtapa, fechaIso };
})();
