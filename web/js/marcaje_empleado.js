// Marcaje de ingresos y salidas desde el celular del empleado (script 673). La clave del enlace va después de «#»: no viaja en la
// dirección que ven los servidores. La hora que vale es la del servidor; el reloj de la página se ajusta a ella.
(function () {
  const $ = (id) => document.getElementById(id), C = window.FIN_CONFIG, clave = location.hash.slice(1), ZONA = 'America/Guatemala';
  const TIPOS = [['ENTRADA EMPRESA', 'Entrada empresa'], ['SALIDA ALMUERZO', 'Salida almuerzo'], ['ENTRADA ALMUERZO', 'Entrada almuerzo'], ['SALIDA EMPRESA', 'Salida empresa']];
  const hora = (v) => new Date(v).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: ZONA });
  const nodo = (t, texto) => { const e = document.createElement(t); e.textContent = texto; return e; };
  let datos = null, ajuste = 0, ocupado = false;
  // Identificador de este teléfono: el enlace queda ligado al primero que marca.
  function dispositivo() {
    try { let d = localStorage.getItem('marcaje-dispositivo'); if (!d) { d = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('marcaje-dispositivo', d); } return d; } catch (_) { return ''; }
  }
  async function llamar(fn, d) {
    let r; try { r = await fetch(`${C.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: C.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: clave, p_dispositivo: dispositivo(), ...d }) }); } catch (_) { throw new Error('No hay conexión a internet. Inténtalo de nuevo.'); }
    const x = await r.json().catch(() => null);
    if (!r.ok) throw new Error(x?.code === 'P0001' ? x.message : 'No se pudo completar. Avisa a tu administrador.');
    return x;
  }
  function mostrar(clase, titulo, ...lineas) { const e = $('res'); e.className = `r ${clase}`; e.replaceChildren(nodo('b', titulo), ...lineas.filter(Boolean).map((x) => nodo('div', x))); e.hidden = false; }
  function pintar(d) {
    datos = d; const si = !!d?.ok; $('botones').hidden = $('reloj').hidden = $('nota').hidden = !si;
    if (!si) { $('sub').textContent = d?.otro_celular ? 'Este enlace ya está ligado a otro celular. Marca con tu propio teléfono o pide a tu administrador que lo libere.' : 'Este enlace no es válido o fue anulado. Pide uno nuevo a tu administrador.'; return; }
    ajuste = new Date(d.ahora) - Date.now();
    $('nombre').textContent = d.nombre; $('sub').textContent = [d.empresa, d.turno && `Turno ${d.turno.inicio} a ${d.turno.fin}`, d.turno?.almuerzo && `Almuerzo ${d.turno.almuerzo}`].filter(Boolean).join(' · ');
    $('botones').replaceChildren(...TIPOS.map(([k, t], i) => { const m = d.marcajes.find((x) => x.tipo === k), b = nodo('button', t); b.type = 'button'; b.dataset.i = i; b.disabled = !!m || i < d.ultimo; b.className = m ? 'hecho' : i === d.ultimo ? 'sig' : ''; if (m) b.append(nodo('small', `${hora(m.en)}${m.manual ? ' · corregido' : ''}`)); return b; }));
    $('nota').textContent = `${d.fuera ? 'Trabajas fuera de la empresa: tu ubicación se guarda si el teléfono la da, pero no se exige.' : 'Tu ubicación se toma solo al tocar un botón, para comprobar que estás en la empresa.'} Este enlace es personal y queda ligado a este teléfono: no lo compartas.`;
    tic();
  }
  function tic() { if (!datos?.ok) return; const a = Date.now() + ajuste; $('hora').textContent = hora(a); $('fecha').textContent = new Date(a).toLocaleDateString('es-GT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONA }); }
  const leer = () => llamar('nom_marcaje_datos', {}).then(pintar);
  $('botones').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled || ocupado) return; const i = Number(b.dataset.i), [tipo, texto] = TIPOS[i];
    // La última salida cierra el día: se confirma si faltan marcajes antes.
    if (i > datos.ultimo && !confirm(`Todavía no marcas «${TIPOS[datos.ultimo][1]}». Si marcas «${texto}» ya no podrás hacerlo. ¿Continuar?`)) return;
    ocupado = true; [...$('botones').children].forEach((x) => { x.disabled = true; }); b.className = 'espera'; b.textContent = 'Buscando tu ubicación…'; $('res').hidden = true;
    try {
      let u = null; try { u = await window.UBICAR(); } catch (x) { if (!datos.fuera) throw x; }
      b.textContent = 'Guardando…';
      const d = await llamar('nom_marcaje_registrar', { p_tipo: tipo, p_latitud: u?.latitude ?? null, p_longitud: u?.longitude ?? null, p_precision: u ? Math.round(u.accuracy * 10) / 10 : null });
      if (d.ok) { mostrar('ok', `${texto}: ${hora(d.en)}`, d.lugar ? `Marcaste en ${d.lugar}.` : 'Marcaje guardado.'); if (navigator.vibrate) navigator.vibrate(120); } else mostrar('mal', 'No se marcó', d.error);
    } catch (x) { mostrar('mal', 'No se marcó', x.message); }
    ocupado = false; try { await leer(); } catch (_) { pintar(datos); }
    $('res').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  setInterval(tic, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ocupado) leer().catch(() => {}); });
  addEventListener('hashchange', () => location.reload());
  leer().catch((e) => { $('sub').textContent = e.message; });
})();
