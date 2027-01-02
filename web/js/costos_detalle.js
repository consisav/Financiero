// Qué integra cada costo (Avícola, Cultivos y Concentrados): arriba los conceptos con su valor (maestro) y abajo cada movimiento,
// compra, gasto o nómina que lo forma (detalle). La suma del detalle es el valor del concepto.
//   CDT.ver(ctx, { titulo, sub, conceptos: [{ id, n, v, nota, filas: [{ fecha, que, de, cant, uni, cu, tot, parte }] }], sel, ir: { t, icono, f } })
(function () {
  const C = window.CRE, { esc, num, r2, Q, icono } = C, dia = window.CUL.dia, suma = (xs, f) => r2(xs.reduce((t, x) => t + num(f(x)), 0));
  const dec = (n, d = 2) => num(n).toLocaleString('es-GT', { maximumFractionDigits: d });
  function ver(ctx, o) {
    const T = suma(o.conceptos, (c) => c.v), cs = o.conceptos.filter((c) => c.v || c.filas.length || c.id === o.sel).map((c) => ({ ...c, filas: [...c.filas].sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))).map((f, i) => ({ ...f, id: i })) }));
    if (!cs.length) return C.aviso('Ese registro no tiene costos en el periodo'); let sel = cs.some((c) => c.id === o.sel) ? o.sel : [...cs].sort((a, b) => b.v - a.v)[0].id;
    const reparte = (x) => x.filas.some((f) => f.tot != null && Math.abs(num(f.tot) - num(f.parte)) > 0.005), cu = (f) => f.cu ?? (num(f.cant) ? num(f.tot ?? f.parte) / num(f.cant) : null);
    const cols = (x, xls) => [['Fecha', 'texto', (f) => (f.fecha ? dia(f.fecha) : '')], ['Qué es', 'texto', (f) => f.que], ['Detalle', 'texto', (f) => f.de || ''], ...(x.filas.some((f) => num(f.cant)) ? [['Cantidad', 'numero', (f) => (num(f.cant) ? r2(f.cant) : ''), (f) => (num(f.cant) ? esc(`${dec(f.cant)} ${f.uni || ''}`.trim()) : '')], ...(xls ? [['Unidad', 'texto', (f) => f.uni || '']] : []), ['Costo por unidad Q', 'numero', (f) => (cu(f) == null ? '' : Number(num(cu(f)).toFixed(4)))]] : []), ...(reparte(x) ? [['Valor completo Q', 'numero', (f) => num(f.tot ?? f.parte), (f) => C.fmt.monto(num(f.tot ?? f.parte))]] : []), [reparte(x) ? 'Le corresponde Q' : 'Valor Q', 'monto', (f) => r2(f.parte)]];
    const w = C.ventana({ titulo: o.titulo, sub: o.sub || '', ancho: 'cdt', html: () => '<div class="cul avi cdt-z"></div>' }), m = document.querySelector('.cre-modal.cdt'), z = m.querySelector('.cdt-z'), cab = m.querySelector('.modal-cab [data-cerrar]');
    const bot = (a, i, t) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'boton secundario-sm'; b.innerHTML = `${icono(i)} ${t}`; b.addEventListener('click', a); cab.before(b); };
    if (o.ir) bot(() => { w.cerrar(); o.ir.f(); }, o.ir.icono, o.ir.t);
    bot(() => C.exportar(ctx, 'excel', { titulo: o.titulo, parametros: [o.sub || ''], cols: [['Concepto', 'texto', (f) => f.c], ...cols({ filas: cs.flatMap((c) => c.filas) }, true)], filas: cs.flatMap((c) => c.filas.map((f) => ({ ...f, c: c.n }))) }), 'ti-file-spreadsheet', 'Excel');
    const poner = () => window.KMD.pintar(z, { filas: cs, sel, elegir: (id) => { sel = id; }, cols: [['Concepto', 'texto', (x) => x.n], ['Registros que lo integran', 'numero', (x) => x.filas.length], ['Parte del costo', 'porcentaje', (x) => (T ? x.v / T : 0)], ['Costo Q', 'monto', (x) => r2(x.v)]], movs: (x) => x.filas, colsM: cols, titulo: (x) => x.n, sub: (x) => x.nota || 'Qué integra este costo', kpis: (x, ms) => [[Q(x.v), 'Costo'], [T ? `${dec((x.v / T) * 100, 1)} %` : '—', 'Parte del costo'], [String(ms.length), 'Registros'], [Q(T), 'Costo total', 'ec-fin']], vacioM: 'Este concepto no tiene movimientos en el periodo.' });
    poner(); return w;
  }
  window.CDT = { ver };
})();
