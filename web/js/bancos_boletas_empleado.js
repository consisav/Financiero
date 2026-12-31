// Boletas de pago · pagos a empleados (script 769): el renglón de una boleta puede ser de un proveedor o de un empleado.
//   El pago a un empleado rebaja el líquido de su nómina (sueldos por pagar) y aparece en Nóminas · Detalle de salarios › «Pagos».
//   h: { sb, loc(), valorQ(l, r): valor del renglón en quetzales, cuentaTxt(id), aviso }
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS, q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n), ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), dig = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, ''), clave = (s) => norm(s).split(' ').filter((w) => w.length > 1).sort().join(' ');
  const etq = (e) => `${e.nombre} — ${e.codigo}`;
  // Texto de la nómina de un renglón ya guardado.
  const titulo = (n) => (!n ? '' : `${n.tipo === 'ORDINARIA' ? 'NÓMINA' : `${n.tipo} · NÓMINA`} ${n.numero} · ${String(n.mes).padStart(2, '0')}/${n.anio}${n.quincena ? ` Q${n.quincena}` : ''}`);
  window.BOLETA_EMPLEADO = Object.assign(function (h) {
    let xs = null, de = '';
    // Empleados con nóminas por pagar. La boleta que se corrige no cuenta como ya pagada.
    async function leer(boleta = null, otra = false) {
      const k = `${h.loc()}|${boleta || ''}`; if (xs && de === k && !otra) return xs;
      const { data, error } = await h.sb.rpc('nom_pagos_pendientes', { p_loc: h.loc(), p_boleta: boleta }); if (error) { h.aviso(/nom_pagos_pendientes/.test(error.message) ? 'Falta el script 769 (pagos a empleados) en Supabase.' : window.UI.traducirError(error)); return []; }
      de = k; xs = data || []; return xs;
    }
    const emp = (id) => (xs || []).find((e) => e.id === id), pla = (l) => emp(l.empleado_id)?.planillas.find((p) => p.id === l.planilla_id);
    // La nómina con ese mismo saldo; si no hay, la más reciente que alcance.
    const proponer = (e, v) => e.planillas.find((p) => q2(p.saldo) === q2(v)) || e.planillas.find((p) => p.saldo >= v) || e.planillas[0] || null;
    function ponerNomina(l, p) { l.planilla_id = p?.id || null; l.planTxt = p?.titulo || ''; l.cuenta_id = p?.cuenta_id || null; l.ctaTxt = p?.cuenta_id ? h.cuentaTxt(p.cuenta_id) : ''; l.viaCta = ''; }
    function poner(l, e, r, via = '') { Object.assign(l, { esEmp: true, tipo: 'PAGO', prov: null, provTxt: '', facturas: [], pistas: null, verCta: false, empleado_id: e?.id || null, empTxt: e ? etq(e) : '', via }); ponerNomina(l, e ? proponer(e, h.valorQ(l, r)) : null); }
    const quitar = (l) => Object.assign(l, { esEmp: false, empleado_id: null, empTxt: '', planilla_id: null, planTxt: '', cuenta_id: null, ctaTxt: '', viaCta: '', via: '', facturas: [] });
    // Por su cuenta bancaria o por su nombre completo.
    const reconocer = (l) => { const c = dig(l.cuenta), n = clave(l.nombre), a = c.length >= 5 && (xs || []).find((e) => dig(e.cuenta) === c); if (a) return [a, 'Por la cuenta del empleado']; const b = n.includes(' ') ? (xs || []).filter((e) => clave(e.nombre) === n) : []; return b.length === 1 ? [b[0], 'Por el nombre del empleado'] : null; };
    const buscar = (v) => (!v ? null : (xs || []).find((e) => etq(e) === v) || (xs || []).find((e) => String(e.codigo) === v) || (xs || []).find((e) => clave(e.nombre) === clave(v)) || null);
    const excede = (l, r) => { const p = pla(l); return p ? q2(h.valorQ(l, r) - p.saldo) > 0 : false; };
    const falta = (l, r) => (!l.empleado_id ? 'Elige el empleado.' : !l.planilla_id ? 'Elige la nómina que se le pagó.' : !l.cuenta_id ? 'La nómina no tiene cuenta de sueldos por pagar: elígela.' : excede(l, r) ? `El pago pasa de lo que falta pagarle: Q ${m2(pla(l).saldo)}.` : '');
    const datalist = () => `<datalist id="bbp-emps">${(xs || []).map((e) => `<option value="${esc(etq(e))}"></option>`).join('')}</datalist>`;
    const opciones = (l, corto = false) => { const e = emp(l.empleado_id), ps = e?.planillas || []; return `${ps.some((p) => p.id === l.planilla_id) ? '' : `<option value="${l.planilla_id || ''}">${esc(l.planTxt || 'Elige la nómina')}</option>`}${ps.map((p) => `<option value="${p.id}" ${p.id === l.planilla_id ? 'selected' : ''}>${esc(p.titulo)}${corto ? '' : ` · Q ${m2(p.saldo)}`}</option>`).join('')}`; };
    const saldoTxt = (l, r) => { const p = pla(l); if (!p) return ''; const v = h.valorQ(l, r), q = q2(p.saldo - v); return q < 0 ? `<span class="bec-chip rj">Pasa en ${m2(-q)}</span>` : q > 0 ? `<span class="bec-chip amb">Queda por pagar ${m2(q)}</span>` : `<span class="bec-chip ok">${ico('ti-circle-check')} Líquido completo</span>`; };
    // Celdas de la tabla de pagos: el empleado en lugar del proveedor y su nómina en lugar de las facturas.
    const celdaQuien = (l, i, ed) => (!ed ? `<b>${esc(l.empTxt || 'Sin empleado')}</b><small>${ico('ti-book-2')} ${esc(l.ctaTxt || '')}</small>` : `<input data-k="emp" list="bbp-emps" value="${esc(l.empTxt || '')}" title="${esc(l.empTxt || '')}" placeholder="Nombre o código del empleado" aria-label="Empleado de la línea ${i + 1}" class="${l.empleado_id ? '' : 'mal'}" autocomplete="off">${l.via ? `<div class="bbp-fa"><small>${esc(l.via)}</small></div>` : ''}${l.planilla_id && !pla(l)?.cuenta_id ? `<input data-k="cta" list="bbp-ctas" value="${esc(l.ctaTxt || '')}" placeholder="Sueldos por pagar" aria-label="Cuenta contable de la línea ${i + 1}" class="bbp-cta ${l.cuenta_id ? '' : 'mal'}" autocomplete="off">` : ''}`);
    const celdaNomina = (l, i, ed, r) => `<div class="bbe-n">${ed ? `<select data-k="pla" aria-label="Nómina de la línea ${i + 1}" class="${l.planilla_id ? '' : 'mal'}" ${l.empleado_id ? '' : 'disabled'}>${opciones(l, true)}</select>${saldoTxt(l, r)}` : `<span>${ico('ti-users')} ${esc(l.planTxt || 'Sin nómina')}</span>`}</div>`;
    // Un cambio en la tabla o en el formulario de completar. Devuelve true si era de un empleado.
    async function cambio(l, k, v, r) {
      if (k === 'tipo') { if (v === 'E') { await leer(r.id || null); const x = reconocer(l); quitar(l); poner(l, x?.[0] || null, r, x?.[1] || ''); if (!(xs || []).length) h.aviso('No hay nóminas aprobadas o pagadas con saldo por pagar en esta empresa.'); } else quitar(l); return true; }
      if (k === 'emp') { await leer(r.id || null); const e = buscar(v); poner(l, e, r); if (!e) { l.empTxt = v; if (v) h.aviso(`«${v}» no tiene nóminas aprobadas o pagadas por pagar: elígelo de la lista.`); } return true; }
      if (k === 'pla') { ponerNomina(l, emp(l.empleado_id)?.planillas.find((p) => p.id === Number(v)) || null); return true; }
      return false;
    }
    return { leer, hay: () => !!xs?.length, emp, pla, poner, quitar, reconocer, falta, excede, datalist, opciones, saldoTxt, celdaQuien, celdaNomina, cambio, olvidar() { xs = null; } };
  }, { titulo, etq, tipoSel: (l, i) => `<select data-k="tipo" aria-label="Tipo de la línea ${i + 1}"><option value="P" ${l.esEmp ? '' : 'selected'}>Proveedor</option><option value="E" ${l.esEmp ? 'selected' : ''}>Empleado</option></select>`, chip: (l) => (l.esEmp ? `<span class="bec-chip az">${ico('ti-user')} Empleado</span>` : `<span class="bec-chip gr">${ico('ti-building-store')} Proveedor</span>`) });
})();
