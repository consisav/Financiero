// Boletas de pago · un documento que ya estaba ingresado no se duplica: se actualiza (script 769).
//   Se completa lo que le falta con la nueva lectura (beneficiario, cuenta, banco, detalle, comisión) y, si estaba pendiente de aplicar y ya
//   se sabe de quién es, se termina su proceso: cuenta bancaria del proveedor, nota del banco, póliza y rebaja de la cuenta por pagar o de la nómina.
//   En una boleta contabilizada solo se completa la información: sus valores y su póliza no se tocan.
//   h: lo que comparte la pantalla de boletas.
(function () {
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, real = (l) => l.cuenta_real || window.BOLETA_LOTE.cuentaReal(l), norma = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^0+/, '');
  window.BOLETA_ACTUALIZAR = function (h) {
    const { sb } = h, esPago = (l) => l.operada !== false && (l.tipo || 'PAGO') === 'PAGO';
    // Reparte el valor guardado entre el pago y la comisión cuando la lectura nueva los trae por separado.
    function separar(d, r, cambios) {
      const a = d.lineas.filter(esPago), b = r.lineas.filter(esPago); if (a.length !== 1 || b.length !== 1 || d.lineas.some((l) => l.tipo === 'COMISION')) return false;
      const dif = q2(a[0].monto - b[0].monto); if (dif <= 0 || dif > Math.max(60, q2(b[0].monto * 0.02)) || a[0].facturas.some((x) => x.compra_id)) return false;
      a[0].monto = q2(b[0].monto); a[0].facturas = []; d.lineas.push({ tipo: 'COMISION', nombre: 'Comisión del banco', descripcion: /EXTERIOR/.test(r.convenio || '') ? 'COMISIÓN POR TRANSFERENCIA AL EXTERIOR' : 'COMISIÓN DEL BANCO', monto: dif, operada: true, facturas: [], numeros: [] });
      cambios.push(`comisión del banco ${h.dinero(dif, d)}`); return true;
    }
    // Lo leído que no se guarda con la boleta, para reconocer al proveedor.
    function heredar(d, r) { const a = d.lineas.filter(esPago), b = r.lineas.filter(esPago); if (a.length === b.length) a.forEach((l, i) => { ['numeros', 'banco', 'cuenta_real'].forEach((k) => { if (!l[k]?.length && b[i][k]) l[k] = b[i][k]; }); ['nombre', 'cuenta', 'identificador', 'estatus'].forEach((k) => { if ((!l[k] || l[k] === 'Por identificar') && b[i][k]) l[k] = b[i][k]; }); }); }
    const abiertas = (d) => d.lineas.filter((l) => /prov|suma/.test(h.falla(l) || '') && !(l.prov && l.facturas.some((x) => x.compra_id)) && !l.esEmp);

    // Boleta registrada. Devuelve { cambios: [texto], hecha, pendiente }.
    async function boleta(r, b) {
      const p = { id: b.id, cab: { empresa: r.empresa, convenio: r.datos?.formato === 'NOTA' ? null : r.convenio, tipo_convenio: r.tipo_convenio, usuario_creador: r.usuario_creador, cuenta_debitar: r.cuenta_debitar, fecha_creacion: r.fecha_creacion, fecha_aplicacion: r.fecha_aplicacion, operaciones: r.operaciones, banco_documento: r.deLote && r.lote !== b.lote ? r.lote : r.banco_documento },
        lineas: r.lineas.map((l) => ({ tipo: l.tipo || 'PAGO', nombre: l.nombre, cuenta: l.cuenta, identificador: l.identificador, descripcion: r.datos?.formato === 'NOTA' ? null : l.descripcion, estatus: l.estatus, banco: l.banco || r.datos?.banco_destino, cuenta_real: real(l) })) };
      const { data, error } = await sb.rpc('banco_boleta_informar', { p }); if (error) return { cambios: [], error: h.errorDe(error) };
      const cambios = data.cambios || []; if (data.contabilizada) return { cambios, hecha: true };
      const d = await h.detalle(b.id); if (h.esIgss(d) || h.esIgss(r)) return { cambios, pendiente: true };
      let toca = false; if (!d.datos && r.datos) { d.datos = { ...r.datos }; toca = true; }
      if (r.datos?.banco_destino && !d.datos?.banco_destino) { d.datos = { ...d.datos, banco_destino: r.datos.banco_destino }; toca = true; cambios.push('banco del beneficiario'); }
      // Lo que se guardó de forma provisional se confirma con el documento.
      const pe = d.datos?.pendiente || [], T = { cuenta: ['cuenta_bancaria_id', 'cuenta debitada'], lote: ['lote', 'número de lote'], fecha: ['fecha', 'fecha'], monto: ['monto_total', 'valor'] };
      if (pe.length) { const quedan = pe.filter((k) => { const [c, t] = T[k] || []; if (!c || !r[c]) return true; d[c] = r[c]; cambios.push(t); return false; }); if (quedan.length < pe.length) { toca = true; d.datos = { ...d.datos, pendiente: quedan }; if (!quedan.length) delete d.datos.pendiente; } if (!quedan.includes('monto') && pe.includes('monto')) d.lineas = r.lineas.map((l) => ({ ...l, facturas: l.facturas || [] })); }
      heredar(d, r); if (separar(d, r, cambios)) toca = true;
      if (!(Number(d.tipo_cambio) > 0)) await h.ponerCambio(d); h.topes(d);
      const xs = abiertas(d); if (xs.length) { const antes = xs.map((l) => `${l.prov}|${l.empleado_id}|${l.cuenta_id}`); await h.reconocer({ ...d, lineas: xs }); if (xs.some((l, i) => `${l.prov}|${l.empleado_id}|${l.cuenta_id}` !== antes[i])) { toca = true; xs.filter((l) => l.prov || l.esEmp).forEach((l) => cambios.push(l.prov ? `proveedor ${l.provTxt}` : `empleado ${l.empTxt}`)); } }
      await h.revisar(d); const falta = d.lineas.some((l) => /prov|suma/.test(h.falla(l) || '')) || d.datos?.pendiente?.length || h.falta(d) || (d.notas?.length && !d.nota_enlazar_id && !d.nota_nueva);
      // Completa: se aplica como con «Grabar y aplicar todo»; si no, se guarda lo que se averiguó y sigue pendiente.
      if (!falta && h.aplica()) {
        const pr = d.lineas.map((l, i) => [l, i]).filter(([l]) => esPago(l) && l.prov).map(([l, i]) => ({ linea: i + 1, proveedor_id: l.prov, cuenta: h.provs().find((x) => x.id === l.prov)?.cuenta_bancaria ? null : real(l) || null, banco_nombre: l.banco || d.datos?.banco_destino || null })).map((x) => (x.cuenta && x.banco_nombre && norma(x.cuenta).length >= 4 ? x : { linea: x.linea, proveedor_id: x.proveedor_id }));
        const y = await sb.rpc('banco_boleta_completar', { p: { boleta: h.carga(d), proveedores: pr } });
        if (!y.error) { const c = y.data.contable || {}; if ((y.data.proveedores || []).some((x) => x.cuenta === 'REGISTRADA')) cambios.push('cuenta bancaria del proveedor'); cambios.push(`aplicada con la nota ${c.folio}${c.partida ? `, póliza ${c.partida}` : ''}`); return { cambios, hecha: true, aplicada: true }; }
        if (toca) await sb.rpc('banco_boleta_guardar', { p: h.carga(d) }); return { cambios, pendiente: true, motivo: h.errorDe(y.error) };
      }
      if (toca) { const y = await sb.rpc('banco_boleta_guardar', { p: h.carga(d) }); if (y.error) return { cambios: data.cambios, pendiente: true, motivo: h.errorDe(y.error) }; if (y.data.contable) { cambios.push(`aplicada con la nota ${y.data.contable.folio}${y.data.contable.partida ? `, póliza ${y.data.contable.partida}` : ''}`); return { cambios, hecha: true, aplicada: true }; } }
      return { cambios, pendiente: true };
    }
    // Documento cargado que todavía no se registra: se completa en la revisión.
    async function carga(r, R) {
      const cambios = [], N = { empresa: '', convenio: '', tipo_convenio: '', usuario_creador: '', cuenta_debitar: '', fecha_creacion: '', fecha_aplicacion: '', operaciones: '', banco_documento: 'número de operación', cuenta_bancaria_id: 'cuenta debitada', lote: 'número de lote', fecha: 'fecha', monto_total: 'valor' };
      Object.entries(N).forEach(([k, t]) => { if (!R[k] && r[k]) { R[k] = r[k]; if (t) cambios.push(t); } });
      if (r.datos?.banco_destino && !R.datos?.banco_destino) R.datos = { ...R.datos, banco_destino: r.datos.banco_destino };
      if (!R.lineas.length && r.lineas.length) { R.lineas = r.lineas; R.manual = false; cambios.push('detalle del pago'); } else { const antes = R.lineas.filter(esPago).map((l) => [!!l.nombre, !!l.cuenta]); heredar(R, r); R.lineas.filter(esPago).forEach((l, i) => { if (!antes[i][0] && l.nombre) cambios.push('beneficiario'); if (!antes[i][1] && l.cuenta) cambios.push('cuenta del beneficiario'); }); separar(R, r, cambios); }
      if (!(Number(R.tipo_cambio) > 0)) await h.ponerCambio(R); h.topes(R); const xs = abiertas(R); if (xs.length && cambios.length) { await h.reconocer({ ...R, lineas: xs }); xs.filter((l) => l.prov || l.esEmp).forEach((l) => cambios.push(l.prov ? `proveedor ${l.provTxt}` : `empleado ${l.empTxt}`)); }
      await h.revisar(R); if (cambios.length) h.anotar(R); return { cambios };
    }
    return { boleta, carga };
  };
})();
