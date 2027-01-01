// Nóminas, Planillas y RRHH › Procesos › Detalle de salarios: boletas de pago firmadas por cada empleado (script 677).
//   Una boleta (PDF o foto, hasta 10 MB) por empleado y nómina, en el bucket privado «nominas-documentos».
//   Se adjuntan de una en una o varias a la vez: el empleado se propone por el nombre, el DPI o el código que
//   lleve el nombre del archivo, y siempre se revisa antes de guardar.
//   Solo en nóminas aprobadas o pagadas (antes los montos todavía pueden cambiar).
(function () {
  const { esc } = window.UI;
  const { fmt } = window.BANCOS;
  const { respaldo, MES, nombre, deptoTxt } = window.NOM;
  const T = 'nom_boletas_firmadas', sb = () => window.FIN.sb;
  const err = (e) => (/nom_boletas_firmadas/i.test(e?.message || '') && /schema cache|does not exist|no existe/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 677 (boletas firmadas).' : /bucket/i.test(e?.message || '') ? respaldo.err(e) : window.UI.traducirError(e));
  const abierta = (p) => ['APROBADA', 'PAGADA'].includes(p?.estado);
  const plano = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

  // Boletas de una nómina, por empleado; null si no se pudieron leer.
  async function leer(p) {
    if (!p) return null;
    const r = await sb().from(T).select('*').eq('planilla_id', p.id);
    return r.error ? null : new Map(r.data.map((b) => [b.empleado_id, b]));
  }
  // Empleado que indica el nombre del archivo; null si no hay uno solo.
  function deArchivo(archivo, emps) {
    const t = plano(archivo.replace(/\.[^.]+$/, '')), palabras = new Set(t.split(/[^A-Z]+/).filter((y) => y.length > 2)), numeros = t.split(/\D+/).filter(Boolean);
    const unico = (xs) => (xs.length === 1 ? xs[0] : null);
    const dpi = unico(emps.filter((e) => { const d = String(e.dpi || '').replace(/\D/g, ''); return d.length === 13 && t.replace(/[\s_-]/g, '').includes(d); }));
    if (dpi) return dpi;
    const pts = emps.map((e) => [e, plano(nombre(e)).split(/[^A-Z]+/).filter((y) => y.length > 2 && palabras.has(y)).length]), max = Math.max(0, ...pts.map(([, n]) => n));
    if (max >= 2) return unico(pts.filter(([, n]) => n === max).map(([e]) => e));
    return unico(emps.filter((e) => numeros.includes(String(e.codigo))));
  }
  async function guardar(ctx, p, empId, archivo, anterior) {
    const ruta = await respaldo.subir(ctx.sel.org, ctx.sel.loc, `boletas/${p.id}-${empId}`, archivo);
    const d = { documento_ruta: ruta, documento_nombre: archivo.name.slice(0, 200) };
    const r = anterior ? await sb().from(T).update(d).eq('id', anterior.id).select('id') : await sb().from(T).insert({ ...d, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, planilla_id: p.id, empleado_id: empId }).select('id');
    if (r.error || !r.data?.length) { await respaldo.borrar(ruta); throw r.error || new Error('No tienes permiso para adjuntar boletas.'); }
    if (anterior) await respaldo.borrar(anterior.documento_ruta);
  }

  // Ventana de la nómina. o: { B, p, lineas, listo(boletas) }
  async function abrir(ctx, o) {
    const { B, p, lineas, listo } = o;
    const r0 = await sb().from(T).select('*').eq('planilla_id', p.id);
    if (r0.error) return window.FIN.aviso(err(r0.error));
    let bol = new Map(r0.data.map((b) => [b.empleado_id, b])), cola = [], pend = false, ocupada = false;
    const emps = lineas.map((l) => B.empleados.find((e) => e.id === l.empleado_id)).filter(Boolean), edita = ctx.admin && abierta(p);
    const m = document.createElement('div'); m.className = 'sl-modal';
    const refrescar = async () => { bol = (await leer(p)) || bol; listo?.(bol); if (m.isConnected) pintar(); };

    function filaCola(c, i) {
      return `<div class="nb-c"><button type="button" class="rd-ver" data-previa="${i}" title="Ver el archivo antes de guardarlo"><i class="ti ti-file" aria-hidden="true"></i><span>${esc(c.archivo.name)}</span></button>
        <select data-de="${i}" aria-label="Empleado de la boleta"><option value="">Elige el empleado…</option>${emps.map((e) => `<option value="${e.id}" ${e.id === c.emp ? 'selected' : ''}>${esc(`${e.codigo} · ${nombre(e)}`)}</option>`).join('')}</select>
        <em>${c.emp && bol.has(c.emp) ? 'Reemplaza la boleta actual' : ''}</em>
        <button type="button" class="icono-boton rp-peligro" data-sacar="${i}" title="No subir este archivo" aria-label="No subir este archivo"><i class="ti ti-x" aria-hidden="true"></i></button></div>`;
    }
    function pintar() {
      const n = lineas.filter((l) => bol.has(l.empleado_id)).length, vis = lineas.filter((l) => !pend || !bol.has(l.empleado_id));
      const ant = m.querySelector('.sl-det-t')?.scrollTop || 0;
      m.innerHTML = `<div class="sl-modal-c sl-det rd-modal nb-modal" role="dialog" aria-modal="true" aria-label="Boletas firmadas">
        <header><b>Boletas firmadas · nómina ${p.numero} · ${MES[p.mes - 1].toLowerCase()} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª quincena` : ''}</b><span class="nb-n${n === lineas.length ? ' ok' : ''}">${n} de ${lineas.length}</span>
          <button type="button" class="boton secundario-sm rd-cerrar" data-cerrar>Cerrar</button></header>
        <div class="nb-barra">${edita ? `<label class="rd-elegir" title="Elegir varios archivos a la vez"><i class="ti ti-files" aria-hidden="true"></i><span>Subir varias</span><input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" data-varias aria-label="Subir varias"></label>` : ''}
          <label class="pc-check"><input type="checkbox" data-pend ${pend ? 'checked' : ''}> Solo pendientes</label>
          <small>${!abierta(p) ? (p.estado === 'ANULADA' ? 'La nómina está anulada: solo se pueden consultar sus boletas.' : 'Aprueba la nómina para adjuntar las boletas firmadas.') : edita ? 'PDF o foto, hasta 10 MB por boleta.' : ''}</small></div>
        ${cola.length ? `<div class="nb-cola"><b>Revisa de quién es cada boleta</b>${cola.map(filaCola).join('')}<div class="nb-pie"><button type="button" class="boton secundario-sm" data-descartar>Descartar</button><button type="button" class="boton primario-sm" data-guardar><i class="ti ti-upload" aria-hidden="true"></i> Guardar boletas</button></div></div>` : ''}
        <div class="sl-det-t"><table><thead><tr><th>Cód.</th><th>Empleado</th><th class="nb-x">Centro de costo</th><th class="num">Líquido</th><th class="nb-x">Adjuntada</th><th>Boleta firmada</th></tr></thead><tbody>
          ${vis.map((l) => { const e = emps.find((y) => y.id === l.empleado_id), b = bol.get(l.empleado_id), n0 = nombre(e); return `<tr><td>${e?.codigo ?? ''}</td><td title="${esc(n0)}">${esc(n0)}</td><td class="nb-x">${esc(deptoTxt(B, l.departamento_id))}</td><td class="num">${fmt.monto(l.liquido)}</td>
            <td class="nb-x">${b ? esc(`${fmt.fechaDia(new Date(b.modificado_en || b.creado_en).toLocaleDateString('en-CA'))}${b.modificado_por_nombre || b.creado_por_nombre ? ` · ${b.modificado_por_nombre || b.creado_por_nombre}` : ''}`) : ''}</td>
            <td>${b ? `<span class="rd-doc"><button type="button" class="rd-ver" data-ver="${l.empleado_id}" title="Ver ${esc(b.documento_nombre)}"><i class="ti ti-file-check" aria-hidden="true"></i><span>${esc(b.documento_nombre)}</span></button>${edita ? respaldo.elegir('Cambiar', `data-una="${l.empleado_id}"`, 'rd-ico') : ''}${ctx.admin ? `<button type="button" class="icono-boton rp-peligro" data-quitar="${l.empleado_id}" title="Quitar la boleta" aria-label="Quitar la boleta"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</span>` : edita ? respaldo.elegir('Adjuntar', `data-una="${l.empleado_id}"`, 'rd-mini') : '<span class="texto-suave">Pendiente</span>'}</td></tr>`; }).join('') || `<tr><td colspan="6" class="vacio">${lineas.length ? 'Todas las boletas están firmadas y adjuntas.' : 'La nómina no tiene empleados.'}</td></tr>`}</tbody></table></div></div>`;
      const t = m.querySelector('.sl-det-t'); if (t) t.scrollTop = ant;
    }
    const cerrar = () => {
      if (ocupada) return window.FIN.aviso('Espera a que terminen de guardarse las boletas');
      if (cola.length && !confirm('Hay boletas elegidas que no se han guardado. ¿Cerrar de todos modos?')) return;
      m.remove(); document.removeEventListener('keydown', tecla);
    };
    const tecla = (ev) => { if (ev.key === 'Escape') cerrar(); };
    async function trabajar(f) { if (ocupada) return; ocupada = true; m.classList.add('nb-ocupada'); try { await f(); } catch (e) { window.FIN.aviso(err(e)); } finally { ocupada = false; m.classList.remove('nb-ocupada'); } await refrescar(); }

    m.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.matches('[data-pend]')) { pend = t.checked; return pintar(); }
      if (t.matches('[data-de]')) { cola[t.dataset.de].emp = Number(t.value) || null; return pintar(); }
      if (t.matches('[data-una]')) {
        const a = t.files?.[0], id = Number(t.dataset.una); if (!a) return;
        return trabajar(async () => { await guardar(ctx, p, id, a, bol.get(id)); window.FIN.aviso('Boleta guardada'); });
      }
      if (t.matches('[data-varias]')) {
        const malos = [];
        [...t.files].forEach((a) => { if (respaldo.revisar(a)) return malos.push(a.name); const e = deArchivo(a.name, emps); cola.push({ archivo: a, emp: e?.id || null }); });
        if (malos.length) window.FIN.aviso(`No se agregaron (deben ser PDF o imagen de hasta 10 MB): ${malos.join(', ')}`);
        pintar();
      }
    });
    m.addEventListener('click', (ev) => {
      if (ev.target === m || ev.target.closest('[data-cerrar]')) return cerrar();
      const de = (k) => ev.target.closest(`[data-${k}]`)?.dataset[k];
      const v = de('ver'); if (v) return respaldo.ver(bol.get(Number(v)).documento_ruta);
      const pv = de('previa'); if (pv) { const u = URL.createObjectURL(cola[pv].archivo); window.open(u, '_blank'); return setTimeout(() => URL.revokeObjectURL(u), 60000); }
      if (ocupada) return;
      const s = de('sacar'); if (s) { cola.splice(Number(s), 1); return pintar(); }
      if (ev.target.closest('[data-descartar]')) { cola = []; return pintar(); }
      const qt = de('quitar');
      if (qt) {
        const b = bol.get(Number(qt)); if (!confirm('¿Quitar la boleta firmada? El archivo se borra y no se puede deshacer.')) return;
        return trabajar(async () => { const r = await sb().from(T).delete().eq('id', b.id).select('id'); if (r.error) throw r.error; if (!r.data.length) throw new Error('No tienes permiso para quitar boletas.'); await respaldo.borrar(b.documento_ruta); window.FIN.aviso('Boleta quitada'); });
      }
      if (ev.target.closest('[data-guardar]')) {
        if (cola.some((c) => !c.emp)) return window.FIN.aviso('Elige el empleado de cada boleta o quita las que no correspondan');
        if (new Set(cola.map((c) => c.emp)).size < cola.length) return window.FIN.aviso('Hay dos boletas para el mismo empleado: deja solo una');
        return trabajar(async () => {
          const total = cola.length;
          while (cola.length) { const c = cola[0]; await guardar(ctx, p, c.emp, c.archivo, bol.get(c.emp)); cola.shift(); }   // si una falla, quedan las que faltan
          window.FIN.aviso(total === 1 ? 'Boleta guardada' : `${total} boletas guardadas`);
        });
      }
    });
    document.addEventListener('keydown', tecla);
    pintar(); document.body.appendChild(m); m.querySelector('[data-cerrar]').focus();
  }
  window.NOM_BOLETAS = { leer, abrir };
})();
