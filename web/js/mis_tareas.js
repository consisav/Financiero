// Mis actividades: lo que el empleado tiene planificado y cómo lo registra (script 771). Lo usan dos lugares:
//   1. El sistema: al ingresar, si el usuario está enlazado con un empleado que tiene actividades por registrar, se abre sola su
//      planificación del día; después queda a la mano en el encabezado (y en «Cuenta», en el celular).
//   2. El enlace de marcaje del celular (marcaje_empleado.html), debajo de sus entradas y salidas.
// Todas nacen pendientes. Se marca «Realizada» o «No realizada» con su justificación, y cada renglón lleva observaciones.
(function () {
  const ZONA = 'America/Guatemala', esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fechaTxt = (f, op = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-GT', { ...op, timeZone: 'UTC' });
  const hora = (v) => new Date(v).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA });
  const corta = (f) => f.split('-').reverse().join('/'), dura = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
  const pendientes = (d) => (d?.tareas || []).filter((t) => t.estado === 'PENDIENTE').length;

  // el: dónde se dibuja. marcar(id, estado, motivo, observacion): guarda y devuelve la hora. alCambiar(d): después de cada cambio.
  function pintar(el, d, { marcar, alCambiar }) {
    let abierta = null, ocupada = null, error = null, espera = 0; const T = (id) => d.tareas.find((t) => t.id === id);
    function tarjeta(t) {
      const si = t.estado === 'REALIZADA', no = t.estado === 'NO REALIZADA', pide = abierta === t.id || no, des = ocupada ? 'disabled' : '', M = d.motivos.filter((m) => m.loc == null || m.loc === t.loc);
      return `<li class="mt-t ${si ? 'si' : no ? 'no' : ''}" data-id="${t.id}"><div class="mt-cab"><span class="mt-h">${t.hora ? esc(t.hora) : '—'}</span><div><b class="notranslate">${esc(t.nombre)}</b>${t.prioridad === 'ALTA' ? '<em>Prioridad alta</em>' : ''}
        <span class="mt-dat"><small>${esc(t.sistema)}</small><small>${esc(t.frecuencia)}</small>${t.lugar ? `<small>${esc(t.lugar)}</small>` : ''}${t.minutos ? `<small>${dura(t.minutos)}</small>` : ''}${t.empresa ? `<small>${esc(t.empresa)}</small>` : ''}${t.fecha < d.dia ? `<small class="mt-atr">${`Era para el ${corta(t.fecha)}`}</small>` : ''}${t.limite > d.dia && t.estado === 'PENDIENTE' ? `<small>${`Puedes registrarla hasta el ${corta(t.limite)}`}</small>` : ''}</span></div></div>
        ${t.descripcion ? `<p class="mt-des notranslate">${esc(t.descripcion)}</p>` : ''}
        <div class="mt-bs"><button type="button" data-m="REALIZADA" aria-pressed="${si}" ${des}>${ocupada === t.id ? 'Guardando…' : 'Realizada'}${si && t.en ? `<small>${hora(t.en)}</small>` : ''}</button><button type="button" data-m="NO REALIZADA" aria-pressed="${pide}" ${des}>No realizada${no && t.en ? `<small>${hora(t.en)}</small>` : ''}</button></div>
        ${pide ? `<label class="mt-c"><span>¿Por qué no se realizó?</span><select data-mot ${des}><option value="">Elige la justificación…</option>${M.map((m) => `<option value="${m.id}" ${m.id === t.motivo ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>` : ''}
        <label class="mt-c"><span>Observaciones</span><textarea data-obs rows="1" maxlength="500" placeholder="Escribe aquí si hay algo que anotar" ${des}>${esc(t.borrador ?? t.observacion ?? '')}</textarea></label>${error?.id === t.id ? `<p class="mt-err" role="alert">${esc(error.t)}</p>` : ''}</li>`;
    }
    function ver() {
      const total = d.tareas.length, hechas = total - pendientes(d), antes = d.tareas.filter((t) => t.fecha < d.dia), hoy = d.tareas.filter((t) => t.fecha >= d.dia), foco = document.activeElement?.closest?.('.mt-t')?.dataset.id;
      el.innerHTML = `${total ? `<div class="mt-av"><span>${`${hechas} de ${total} registradas`}</span><i style="--p:${Math.round(hechas / total * 100)}%"></i></div>` : ''}
        ${antes.length ? `<h3>De días anteriores</h3><ul>${antes.map(tarjeta).join('')}</ul>${hoy.length ? '<h3>Hoy</h3>' : ''}` : ''}${hoy.length ? `<ul>${hoy.map(tarjeta).join('')}</ul>` : ''}${total ? '' : '<p class="mt-nada">No tienes actividades para hoy.</p>'}
        ${d.proximas?.length ? `<h3>Próximas</h3><ul class="mt-prox">${d.proximas.map((p) => `<li><b class="notranslate">${esc(p.nombre)}</b> <span>${fechaTxt(p.fecha, { weekday: 'short', day: 'numeric', month: 'short' })}${p.hora ? ` ${p.hora}` : ''}</span></li>`).join('')}</ul>` : ''}`;
      if (foco) el.querySelector(`.mt-t[data-id="${foco}"] button`)?.focus({ preventScroll: true });
    }
    async function guardar(id, estado, motivo) {
      const t = T(id), obs = el.querySelector(`.mt-t[data-id="${id}"] [data-obs]`).value; t.borrador = obs; error = null;
      if (estado === 'NO REALIZADA' && d.motivos.find((m) => m.id === motivo)?.detalle && obs.trim().length < 3) { t.motivo = motivo; error = { id, t: 'Con esta justificación escribe también la observación.' }; ver(); return el.querySelector(`.mt-t[data-id="${id}"] [data-obs]`).focus(); }
      ocupada = id; ver();
      try { const r = await marcar(id, estado, motivo, obs); Object.assign(t, { estado, motivo: estado === 'NO REALIZADA' ? motivo : null, observacion: obs.trim(), en: r?.en || null }); delete t.borrador; abierta = null; if (navigator.vibrate && estado !== 'PENDIENTE') navigator.vibrate(80); }
      catch (e) { error = { id, t: e.message }; }
      ocupada = null; ver(); alCambiar?.(d);
    }
    el.onclick = (e) => {
      const b = e.target.closest('[data-m]'); if (!b || ocupada) return; clearTimeout(espera); const id = Number(b.closest('.mt-t').dataset.id), t = T(id), k = b.dataset.m; t.borrador = b.closest('.mt-t').querySelector('[data-obs]').value; error = null;
      if (t.estado === k) return guardar(id, 'PENDIENTE', null); // tocar de nuevo la regresa a pendiente
      if (k === 'REALIZADA') return guardar(id, k, null);
      abierta = abierta === id ? null : id; ver(); el.querySelector(`.mt-t[data-id="${id}"] [data-mot]`)?.focus();
    };
    el.onchange = (e) => {
      const li = e.target.closest('.mt-t'), id = Number(li?.dataset.id); if (!li || ocupada) return; const t = T(id), m = Number(li.querySelector('[data-mot]')?.value) || null;
      if ('mot' in e.target.dataset) return clearTimeout(espera), m && guardar(id, 'NO REALIZADA', m);
      if ('obs' in e.target.dataset && e.target.value.trim() !== (t.observacion || '')) { if (abierta === id && !m) { t.borrador = e.target.value; return; } t.borrador = e.target.value;
        // Se espera un momento: si salió de la casilla para tocar un botón, se guarda junto con él.
        clearTimeout(espera); espera = setTimeout(() => { if (!ocupada && el.isConnected) guardar(id, abierta === id || t.estado === 'NO REALIZADA' ? 'NO REALIZADA' : t.estado, m); }, 400); }
    };
    ver();
  }

  // ---------- Dentro del sistema ----------
  let datos = null, velo = null;
  const sb = () => window.FIN.sb, visto = () => `mis-act:${window.FIN.perfil()?.id}`;
  async function leer() { let r; for (let i = 0; i < 3; i++) { r = await sb().rpc('nom_tareas_yo'); if (!r.error || r.error.code === 'PGRST202') break; await new Promise((x) => setTimeout(x, 1500)); } if (!r.error) datos = r.data?.ok ? r.data : null; boton(); return datos; }
  function boton() {
    let b = document.getElementById('mis-act'); if (!datos || (!datos.tareas.length && !datos.proximas.length)) { b?.remove(); return; }
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'mis-act'; b.className = 'mt-boton'; b.addEventListener('click', () => abrir(true)); document.getElementById('fecha')?.before(b); }
    const n = pendientes(datos); b.innerHTML = `<i class="ti ti-checklist" aria-hidden="true"></i><span>Mis actividades</span>${n ? `<b>${n}</b>` : '<i class="ti ti-circle-check" aria-hidden="true"></i>'}`; b.title = `Mis actividades: ${n ? `${n} por registrar` : 'Todo registrado'}`; b.setAttribute('aria-label', b.title);
  }
  function cerrar() { velo?.remove(); velo = null; }
  async function abrir(releer) {
    if (velo) return; if (releer) await leer(); if (!datos) return;
    velo = document.createElement('div'); velo.className = 'modal-velo mt-velo';
    velo.innerHTML = `<section class="modal mt-modal" role="dialog" aria-modal="true" aria-label="Mi planificación de hoy"><header class="modal-cab"><div class="modal-titulo"><h2>Mi planificación de hoy</h2><small>${esc(fechaTxt(datos.dia))}</small></div><button type="button" class="icono-boton" data-c aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header><div class="mt-lista"></div><footer class="modal-pie"><button type="button" class="boton primario-sm" data-c>Continuar</button></footer></section>`;
    velo.addEventListener('click', (e) => { if (e.target === velo || e.target.closest('[data-c]')) cerrar(); }); velo.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); }); document.body.append(velo);
    pintar(velo.querySelector('.mt-lista'), datos, { alCambiar: (d) => { datos = d; boton(); }, marcar: async (id, estado, motivo, obs) => { const { data, error } = await sb().rpc('nom_tarea_yo_marcar', { p_id: id, p_estado: estado, p_motivo: motivo, p_observacion: obs }); if (error) throw new Error(error.message || 'No se pudo guardar. Intenta de nuevo.'); return data; } });
    velo.querySelector('footer [data-c]').focus({ preventScroll: true });
  }
  // Una vez por conexión y por día; al salir y volver a entrar se muestra de nuevo.
  async function alEntrar() {
    if (!window.FIN?.perfil?.() || velo) return; try { await leer(); } catch (_) { return; }
    if (!datos || !pendientes(datos)) return; try { if (sessionStorage.getItem(visto()) === datos.dia) return; sessionStorage.setItem(visto(), datos.dia); } catch (_) { /* sin almacenamiento */ }
    abrir();
  }
  document.addEventListener('click', (e) => { if (!e.target.closest?.('[data-salir]')) return; cerrar(); datos = null; document.getElementById('mis-act')?.remove(); try { Object.keys(sessionStorage).filter((k) => k.startsWith('mis-act:')).forEach((k) => sessionStorage.removeItem(k)); } catch (_) { /* sin almacenamiento */ } }, true);
  // Si el sistema quedó abierto de un día para otro, al volver muestra la planificación nueva.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && datos && !velo && new Date().toLocaleDateString('en-CA', { timeZone: ZONA }) > datos.dia) alEntrar(); });
  window.MIS_TAREAS = { pintar, pendientes, alEntrar, abrir: () => abrir(true), hay: () => (datos ? pendientes(datos) : null) };
  // La sesión puede terminar de cargar antes que este archivo: en ese caso se muestra desde aquí.
  const app = document.getElementById('app'); if (app && !app.hidden) alEntrar();
})();
