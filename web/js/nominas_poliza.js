// Nóminas: transacción contable automática y póliza de cada nómina (scripts 654 y 676).
//   La usan Planilla, Detalle de salarios, Nóminas especiales, Comisiones, Bono 14, Aguinaldo, Vacaciones y Liquidación.
//   La póliza se genera al generar la nómina y se actualiza al recalcularla; desde aquí se abre, se cambia su transacción
//   y se genera si quedó pendiente.
//     const S = await NOM_POLIZA.leer(ctx, planilla, especial)     (planilla: fila de nom_planillas o nom_nominas_especiales;
//                                                                   especial 'VAC': fila de nom_vacaciones, script 727)
//     NOM_POLIZA.caja(ctx, S)                                      HTML de la caja
//     NOM_POLIZA.eventos(cont, ctx, () => S, recargar)             una sola vez por pantalla
(function () {
  const { esc } = window.UI;
  const { fmt } = window.BANCOS;
  const D = () => window.DETALLE;
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const nombreTrx = (t) => (t ? `${t.numero} · ${t.descripcion}` : '');

  async function leer(ctx, p, especial = false) {
    if (!p) return null;
    const { sb } = ctx, S = { p, especial, trx: [], vista: null, tipo: null, partida: null, sinScript: false };
    const [v, t, tp, pa] = await Promise.all([
      especial === 'VAC' ? sb.rpc('nom_vac_vista_poliza', { p_id: p.id }) : sb.rpc('nom_vista_poliza', { p_id: p.id, p_especial: especial }),
      sb.from('transacciones_contables').select('id, numero, descripcion').eq('localidad_id', p.localidad_id).eq('estado', 'ACTIVO').eq('aplica_poliza', true).order('numero'),
      p.tipo_planilla_id ? sb.from('nom_tipos_planilla').select('*').eq('id', p.tipo_planilla_id).maybeSingle() : { data: null },
      p.partida_id ? sb.from('partidas').select('id, anio, mes, numero, estado, total_debe').eq('id', p.partida_id).maybeSingle() : { data: null }
    ]);
    S.sinScript = !!v.error; S.vista = v.error ? null : v.data; S.trx = t.data || []; S.tipo = tp.data || null; S.partida = pa.data || null;
    return S;
  }
  const vigente = (S) => S?.partida?.estado === 'VIGENTE';
  const usada = (S) => S.trx.find((t) => t.id === ((vigente(S) && S.p.transaccion_id) || S.vista?.transaccion_id));
  const pendiente = (ctx, S) => ctx.admin && (S.especial === 'VAC' ? ['PAGADA'] : ['CALCULADA', 'APROBADA', 'PAGADA']).includes(S.p.estado) && !vigente(S) && S.tipo?.genera_partida !== false && !!S.vista?.lineas?.length;
  function caja(ctx, S, titulo = 'Póliza contable') {
    if (!S) return `<div class="ds-caja np-caja"><small>${titulo}</small><p class="lp-nota">Elige una nómina.</p></div>`;
    const p = S.p, est = p.estado, v = vigente(S), u = usada(S), elegida = S.tipo?.transaccion_id;
    const sug = S.vista?.sugerida ? S.trx.find((t) => t.id === S.vista.transaccion_id) : null;
    const de = S.trx.filter((t) => /NOMINA|PLANILLA|SUELDO|SALARIO/.test(norm(t.descripcion))), otras = S.trx.filter((t) => !de.includes(t));
    const op = (t) => `<option value="${t.id}" ${elegida === t.id ? 'selected' : ''}>${esc(nombreTrx(t))}</option>`;
    const editable = ctx.admin && est !== 'ANULADA' && S.tipo && !S.sinScript && 'transaccion_id' in S.tipo;
    const noGenera = S.tipo?.genera_partida === false;
    return `<div class="ds-caja np-caja"><small>${titulo}</small>
      <label class="campo"><span>Transacción automática</span>${editable
        ? `<select name="np_trx" title="Se aplica a esta nómina y a las siguientes de este tipo"><option value="">Automática${sug ? ` · ${esc(nombreTrx(sug))}` : ''}</option>${de.length ? `<optgroup label="De nómina">${de.map(op).join('')}</optgroup>` : ''}${otras.length ? `<optgroup label="Otras">${otras.map(op).join('')}</optgroup>` : ''}</select>`
        : `<input type="text" value="${esc(nombreTrx(u) || (S.sinScript ? '' : 'Se crea al generar la póliza'))}" title="${esc(nombreTrx(u))}" disabled>`}</label>
      <label class="campo"><span>Póliza</span><input type="text" value="${S.partida ? `${D().nPartida(S.partida)}${v ? '' : ' · ANULADA'}` : ''}" placeholder="Sin póliza" disabled></label>
      <button type="button" class="boton secundario-sm" data-np="ir" ${S.partida ? '' : 'disabled'}>Ir a la póliza</button>
      ${S.vista?.lineas?.length && !v ? '<button type="button" class="boton secundario-sm" data-np="vista">Ver cómo quedará</button>' : ''}
      ${v ? '<button type="button" class="boton secundario-sm" data-np="detalle">Ver detalle</button>' : ''}
      ${pendiente(ctx, S) ? '<button type="button" class="boton primario-sm" data-np="generar">Generar póliza</button>' : ''}
      ${p.partida_error && est !== 'ANULADA' ? `<p class="lp-nota np-error"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${v ? 'La póliza no se actualizó: ' : ''}${esc(p.partida_error)}</p>` : ''}
      ${noGenera ? '<p class="lp-nota">Este tipo de planilla no genera póliza.</p>' : S.sinScript ? '<p class="lp-nota">Falta ejecutar en Supabase el script 654_nominas_transaccion_automatica.sql.</p>' : !v && !p.partida_error && est === 'ABIERTA' ? '<p class="lp-nota">La póliza se genera sola al calcular la nómina.</p>' : ''}
    </div>`;
  }
  // En una sola línea, junto a los botones de la planilla.
  function linea(ctx, S) {
    if (!S || S.p.estado === 'ANULADA') return '';
    const v = vigente(S), u = usada(S);
    return `${u ? `<span class="np-trx" title="${esc(nombreTrx(u))}">Transacción ${u.numero}</span>` : ''}${S.partida ? `<button type="button" class="boton secundario-sm" data-np="ir"><i class="ti ti-notebook" aria-hidden="true"></i> Ir a la póliza ${D().nPartida(S.partida)}${v ? '' : ' (anulada)'}</button>` : ''}${S.vista?.lineas?.length && !v ? '<button type="button" class="boton secundario-sm" data-np="vista"><i class="ti ti-eye" aria-hidden="true"></i> Ver póliza</button>' : ''}${pendiente(ctx, S) ? '<button type="button" class="boton primario-sm" data-np="generar"><i class="ti ti-notebook" aria-hidden="true"></i> Generar póliza</button>' : ''}${S.p.partida_error && !v ? `<span class="np-error" title="${esc(S.p.partida_error)}"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(S.p.partida_error)}</span>` : ''}`;
  }
  const quien = (S) => (S.especial === 'VAC' ? 'Pago de vacaciones' : `Nómina ${S.p.numero}`);
  function vista(S) {
    const { col, r2 } = D(), ls = S.vista.lineas, faltan = ls.filter((l) => !l.cuenta_id).length;
    return { titulo: 'Así quedará la póliza', sub: `${quien(S)}${usada(S) ? ` · Transacción ${nombreTrx(usada(S))}` : ''}`, total: true,
      columnas: [col('Cuenta'), col('Nombre de la cuenta'), col('Concepto'), col('Debe', 'monto'), col('Haber', 'monto')],
      filas: ls.map((l) => ({ valores: [l.codigo || 'Falta la cuenta', l.nombre || '', l.concepto, r2(l.debe), r2(l.haber)] })),
      nota: faltan ? 'Faltan cuentas: elígelas en la transacción de nómina (Contabilidad › Catálogos) o en Nóminas, Planillas y RRHH › Parámetros.' : '' };
  }
  const generar = (ctx, S) => ctx.sb.rpc(S.especial === 'VAC' ? 'nom_vac_generar_partida' : S.especial ? 'nom_generar_partida_especial' : 'nom_generar_partida', { p_id: S.p.id });
  const irA = (id) => { location.hash = `#/contabilidad/partidas-contables/${id}`; };
  function eventos(cont, ctx, obtener, recargar) {
    cont.addEventListener('change', async (e) => {
      if (e.target.name !== 'np_trx') return;
      const S = obtener(), v = Number(e.target.value) || null;
      const { error } = await ctx.sb.from('nom_tipos_planilla').update({ transaccion_id: v }).eq('id', S.tipo.id);
      if (error) { window.FIN.aviso(window.UI.traducirError(error)); return recargar(); }
      // La póliza de esta nómina se rehace con la transacción elegida.
      const hay = S.vista?.lineas?.length && S.tipo.genera_partida !== false && S.p.estado !== 'ABIERTA';
      const r = hay ? await generar(ctx, S) : {};
      window.FIN.aviso(r.error ? `Transacción guardada, pero la póliza no se actualizó: ${window.UI.traducirError(r.error)}` : hay ? 'Transacción guardada y póliza actualizada' : 'Transacción guardada para este tipo de planilla'); recargar();
    });
    cont.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-np]'); if (!b || b.disabled) return;
      const S = obtener(); if (!S) return;
      if (b.dataset.np === 'ir') return irA(S.partida.id);
      if (b.dataset.np === 'detalle') return D().abrir(D().doc.partida(S.partida.id));
      if (b.dataset.np === 'vista') return D().abrir(vista(S));
      if (!confirm(S.especial === 'VAC' ? '¿Generar la póliza contable de estas vacaciones?' : `¿Generar la póliza contable de la nómina ${S.p.numero}?`)) return;
      b.disabled = true;
      const { error } = await generar(ctx, S);
      b.disabled = false;
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      window.FIN.aviso('Póliza generada en Contabilidad'); recargar();
    });
  }
  // Aviso después de generar la nómina o registrar su pago: con qué póliza quedó o qué le falta.
  function avisar(S, hecho = 'Pago registrado') {
    if (!S || (hecho === 'Pago registrado' && S.p.estado !== 'PAGADA')) return;
    if (vigente(S)) window.FIN.aviso(`${hecho} · póliza ${D().nPartida(S.partida)}`);
    else if (S.p.partida_error) window.FIN.aviso(`${hecho}, pero la póliza quedó pendiente: ${S.p.partida_error}`);
    else window.FIN.aviso(hecho);
  }
  window.NOM_POLIZA = { leer, caja, linea, eventos, vigente, avisar };
})();
