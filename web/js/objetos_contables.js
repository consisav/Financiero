// Catálogos · Objetos contables, con dos pantallas (pestañas) por organización y localidad:
//   Definición de objetos: a la izquierda la lista de objetos y a la derecha, a todo lo alto, el
//   elegido con sus cuentas (cuentas x objeto) y sus transacciones (transacciones x objeto, con la
//   cuenta bancaria).
//   Transacciones: a la izquierda la lista de transacciones (plantillas de partida) y a la derecha,
//   a todo lo alto, la elegida: su encabezado (estado, aplica póliza, tipo de operación) y sus cuentas (debe o haber, orden,
//   operación, centro de costo y columna para nóminas). Imprimir plantillas.
(function () {
  const { esc } = window.UI;

  const OPERACIONES = ['TOTAL', 'SUBTOTAL', 'IMPUESTO', 'RETENCIÓN', 'DESCUENTO', 'OTRO'];
  const zona = { timeZone: 'America/Guatemala', hour12: false };
  const fechaCorta = (f) => f ? new Date(f).toLocaleString('es-GT', { ...zona, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '';
  // La organización y localidad elegidas se conservan al cambiar de pestaña.
  const seleccion = { org: null, loc: null };

  // Base común: parámetros (organización, localidad) y pestañas en una franja, y maestro y detalle lado a lado.
  function base(cont, pestana) {
    const sb = window.FIN.sb;
    const yo = window.FIN.perfil();
    const ctx = {
      sb, yo, admin: window.FIN.puedeEditarCatalogos(), organizaciones: [], localidades: [],
      cuentas: [], centros: [], catalogoId: null
    };
    if (!seleccion.org) { seleccion.org = yo.organizacion_id || null; seleccion.loc = yo.localidad_id || null; }
    cont.innerHTML = `
      <div class="tz-espacio">
        <section class="tz-panel tz-barra" id="oc-filtros"></section>
        <div class="tz-cuerpo">
          <section class="tz-panel" id="oc-maestro"></section>
          <section class="tz-panel" id="oc-detalle"></section>
        </div>
      </div>`;
    ctx.espacio = cont.querySelector('.tz-espacio');
    ctx.pFil = cont.querySelector('#oc-filtros');
    ctx.pMae = cont.querySelector('#oc-maestro');
    ctx.pDet = cont.querySelector('#oc-detalle');

    ctx.ajustarAlto = function () {
      if (!ctx.espacio.isConnected) return window.removeEventListener('resize', ctx.ajustarAlto);
      const arriba = ctx.espacio.getBoundingClientRect().top + window.scrollY;
      const minimo = 560;
      const alto = Math.max(minimo, window.innerHeight - arriba - 16);
      ctx.espacio.style.setProperty('--tk-alto', `${alto}px`);
      const sobra = document.documentElement.scrollHeight - window.innerHeight;
      if (sobra > 0 && alto - sobra >= minimo) ctx.espacio.style.setProperty('--tk-alto', `${alto - sobra}px`);
    };
    window.addEventListener('resize', ctx.ajustarAlto);

    ctx.cargarBase = async function () {
      ctx.ajustarAlto();
      const [o, l] = await Promise.all([
        sb.from('organizaciones').select('id, codigo, nombre').eq('activo', true).order('codigo'),
        sb.from('localidades').select('id, codigo, correlativo, nombre_comercial, organizacion_id').eq('activo', true).order('organizacion_id').order('correlativo')
      ]);
      ctx.organizaciones = o.data || [];
      ctx.localidades = l.data || [];
      if (!seleccion.org) seleccion.org = ctx.organizaciones[0]?.id || null;
      if (!ctx.localidades.some((x) => x.id === seleccion.loc && x.organizacion_id === seleccion.org)) {
        seleccion.loc = ctx.localidades.find((x) => x.organizacion_id === seleccion.org)?.id || null;
      }
    };

    // Cuentas y centros de costo de la localidad. Las cuentas son las de la versión del catálogo
    // que usa el registro abierto (version_nomenclatura) o, si no tiene, la activa más reciente.
    ctx.cargarCatalogos = async function () {
      ctx.cuentas = []; ctx.centros = []; ctx.catalogoId = null; ctx.version = null;
      ctx.catalogos = []; ctx.catalogoBase = null; ctx.cacheCuentas = {};
      if (!seleccion.loc) return;
      const [k, kc] = await Promise.all([
        sb.from('catalogos_cuentas').select('id, version, activo').eq('localidad_id', seleccion.loc).order('version', { ascending: false }),
        sb.from('catalogos_centros').select('id').eq('localidad_id', seleccion.loc).eq('activo', true).order('version', { ascending: false }).limit(1)
      ]);
      ctx.catalogos = k.data || [];
      ctx.catalogoBase = ctx.catalogos.find((x) => x.activo) || null;
      const cc = kc.data?.[0] ? await sb.from('centros_costo').select('id, codigo, nombre, centro_mayor_id, vigente').eq('catalogo_id', kc.data[0].id).order('codigo') : { data: [] };
      const padresC = new Set((cc.data || []).map((x) => x.centro_mayor_id).filter(Boolean));
      ctx.centros = (cc.data || []).filter((x) => !padresC.has(x.id) && x.vigente);
      await ctx.usarVersion(null);
    };

    // Deja en ctx.cuentas las cuentas de la versión indicada del catálogo (se guardan en memoria).
    ctx.usarVersion = async function (version) {
      const cat = (version != null && ctx.catalogos.find((x) => x.version === version)) || ctx.catalogoBase;
      ctx.catalogoId = cat?.id || null;
      ctx.version = cat?.version ?? null;
      if (!cat) { ctx.cuentas = []; return; }
      if (!ctx.cacheCuentas[cat.id]) {
        const { data } = await sb.from('cuentas').select('id, codigo, nombre, cuenta_mayor_id, vigente').eq('catalogo_id', cat.id).order('codigo');
        const padres = new Set((data || []).map((x) => x.cuenta_mayor_id).filter(Boolean));
        ctx.cacheCuentas[cat.id] = (data || []).map((x) => ({ ...x, movimiento: !padres.has(x.id) && x.vigente }));
      }
      ctx.cuentas = ctx.cacheCuentas[cat.id];
    };

    ctx.pintarFiltros = function (extra = '') {
      const locs = ctx.localidades.filter((x) => x.organizacion_id === seleccion.org);
      ctx.pFil.innerHTML = `
        <h2>${pestana === 'definicion' ? '<i class="ti ti-category" aria-hidden="true"></i> Definición de objetos' : '<i class="ti ti-arrows-exchange" aria-hidden="true"></i> Transacciones'}</h2>
        <label class="campo"><span>Organización</span><select name="org">${ctx.organizaciones.map((o) => `<option value="${o.id}" ${seleccion.org === o.id ? 'selected' : ''}>${o.codigo} · ${esc(o.nombre)}</option>`).join('')}</select></label>
        <label class="campo"><span>Localidad</span><select name="loc">${locs.map((x) => `<option value="${x.id}" ${seleccion.loc === x.id ? 'selected' : ''}>${esc(x.codigo)} · ${esc(x.nombre_comercial)}</option>`).join('') || '<option value="">Sin localidades</option>'}</select></label>
        <nav class="oc-pestanas" aria-label="Objetos contables">
          <a href="#/contabilidad/objetos-definicion" class="${pestana === 'definicion' ? 'activa' : ''}"><i class="ti ti-category" aria-hidden="true"></i> Definición de objetos</a>
          <a href="#/contabilidad/objetos-transacciones" class="${pestana === 'transacciones' ? 'activa' : ''}"><i class="ti ti-arrows-exchange" aria-hidden="true"></i> Transacciones</a>
        </nav>
        <div class="oc-extra">${extra}</div>`;
    };

    // Cambio de organización o localidad: se vuelve a consultar.
    ctx.alCambiarFiltro = function (e, recargar) {
      if (!e.target.closest('#oc-filtros')) return false;
      if (e.target.name === 'org') {
        seleccion.org = Number(e.target.value);
        seleccion.loc = ctx.localidades.find((x) => x.organizacion_id === seleccion.org)?.id || null;
      } else if (e.target.name === 'loc') seleccion.loc = e.target.value ? Number(e.target.value) : null;
      else return false;
      recargar();
      return true;
    };

    ctx.cuentaPorCodigo = (cod, soloMovimiento) => ctx.cuentas.find((c) => c.codigo === cod && (!soloMovimiento || c.movimiento));
    // Con las flechas se recorre la lista; Enter pasa a la descripción del registro.
    ctx.teclasLista = (abrirId) => cont.addEventListener('keydown', async (e) => {
      const fila = e.target.closest('tr[data-fila]');
      if (!fila || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      const va = e.key === 'Enter' ? fila : e.key === 'ArrowDown' ? fila.nextElementSibling : fila.previousElementSibling;
      if (!va) return;
      va.focus();
      await abrirId(va.dataset.fila);
      if (e.key === 'Enter') ctx.pDet.querySelector('[name=descripcion]')?.focus();
    });
    ctx.marcarFila = (x) => ctx.pMae.querySelectorAll('tr[data-fila]').forEach((tr) => {
      const es = !!x && tr.dataset.fila === String(x.id);
      tr.classList.toggle('actual', es);
      if (es) tr.scrollIntoView({ block: 'nearest' });
    });
    return ctx;
  }

  window.PANTALLAS = window.PANTALLAS || {};

  // ===================== Definición de objetos =====================
  window.PANTALLAS['objetos-definicion'] = function (cont) {
    const ctx = base(cont, 'definicion');
    const { sb } = ctx;
    let objetos = [];
    let transacciones = [];
    let actual = null;
    let derivadas = new Map(); // objeto_id → cuentas de sus transacciones
    let cuentasObj = [];    // { cuenta_id, linea }
    let transObj = [];      // { transaccion_id, cuenta_bancaria }
    let buscar = '';

    async function iniciar() {
      await ctx.cargarBase();
      ctx.pintarFiltros();
      const prueba = await sb.from('objetos_contables').select('id').limit(1);
      if (prueba.error) {
        ctx.espacio.innerHTML = `<section class="panel"><p class="vacio">${/objetos_contables/.test(prueba.error.message) ? 'Falta instalar el script 36 (objetos contables) en Supabase.' : esc(prueba.error.message)}</p></section>`;
        return;
      }
      await consultar();
    }

    async function consultar() {
      await ctx.cargarCatalogos();
      if (!seleccion.loc) { objetos = []; transacciones = []; pintarMaestro(); return abrir(null); }
      const [o, t, ot, tc] = await Promise.all([
        sb.from('objetos_contables').select('*, cuentas:objeto_cuentas(count), transacciones:objeto_transacciones(count)').eq('localidad_id', seleccion.loc).order('numero'),
        sb.from('transacciones_contables').select('id, numero, descripcion, estado').eq('localidad_id', seleccion.loc).order('numero'),
        sb.from('objeto_transacciones').select('objeto_id, transaccion_id, objetos_contables!inner(localidad_id)').eq('objetos_contables.localidad_id', seleccion.loc),
        sb.from('transaccion_cuentas').select('transaccion_id, cuenta_id, cuenta_codigo, transacciones_contables!inner(localidad_id)').eq('transacciones_contables.localidad_id', seleccion.loc).order('linea')
      ]);
      objetos = o.data || [];
      transacciones = t.data || [];
      // Cuentas de cada objeto tomadas de sus transacciones (sin repetir), con las transacciones que las usan.
      derivadas = new Map();
      for (const v of ot.data || []) {
        const numero = transacciones.find((x) => x.id === v.transaccion_id)?.numero;
        const lista = derivadas.get(v.objeto_id) || [];
        for (const l of (tc.data || []).filter((x) => x.transaccion_id === v.transaccion_id && (x.cuenta_id || x.cuenta_codigo))) {
          let d = lista.find((x) => (l.cuenta_id && x.cuenta_id === l.cuenta_id) || (!l.cuenta_id && x.cuenta_codigo === l.cuenta_codigo));
          if (!d) lista.push(d = { cuenta_id: l.cuenta_id, cuenta_codigo: l.cuenta_codigo, trx: [] });
          if (numero != null && !d.trx.includes(numero)) d.trx.push(numero);
        }
        derivadas.set(v.objeto_id, lista);
      }
      for (const lista of derivadas.values()) lista.sort((a, b) => String(a.cuenta_codigo).localeCompare(String(b.cuenta_codigo)));
      if (actual && !objetos.some((x) => x.id === actual.id)) actual = null;
      pintarMaestro();
      await abrir(actual ? objetos.find((x) => x.id === actual.id) : objetos[0] || null);
    }

    function pintarMaestro() {
      const q = buscar.trim().toLowerCase();
      const filas = objetos.filter((x) => !q || `${x.numero} ${x.descripcion}`.toLowerCase().includes(q));
      const desde = ctx.pMae.querySelector('.tz-tabla')?.scrollTop || 0;
      ctx.pMae.innerHTML = `
        <header class="tz-cab">
          <h3>Objetos <small>${q ? `${filas.length} / ` : ''}${objetos.length}</small></h3>
          <label class="tz-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Buscar objeto…" value="${esc(buscar)}" aria-label="Buscar objetos"></label>
          ${ctx.admin && seleccion.loc ? '<button type="button" class="boton primario-sm" data-accion="nuevo" title="Nuevo objeto"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo</button>' : ''}
        </header>
        <div class="tz-tabla">
          <table class="tz-lista tz-objetos">
            <colgroup><col class="a"><col><col class="b"><col class="c"><col class="d"><col class="e"><col class="f"></colgroup>
            <thead><tr><th>#</th><th>Descripción</th><th class="tz-n" title="No. cuentas">Cuentas</th><th class="tz-n" title="Cuentas que tenía el objeto en el sistema anterior">Ant.</th><th class="tz-n" title="Versión nomenclatura">Vers.</th><th class="tz-n" title="No. transacciones">Trans.</th><th>Estado</th></tr></thead>
            <tbody>
              ${filas.map((x) => `
                <tr class="${actual && actual.id === x.id ? 'actual' : ''}" data-fila="${x.id}" tabindex="0">
                  <td><b>${x.numero}</b></td>
                  <td title="${esc(x.descripcion)}">${esc(x.descripcion)}</td>
                  <td class="tz-n">${x.cuentas?.[0]?.count || (derivadas.get(x.id)?.length ? `<span class="tz-nada" title="Cuentas de sus transacciones">${derivadas.get(x.id).length}</span>` : 0)}</td>
                  <td class="tz-n tz-nada">${x.no_cuentas_anterior ?? ''}</td>
                  <td class="tz-n tz-nada">${x.version_nomenclatura ?? ''}</td>
                  <td class="tz-n">${x.transacciones?.[0]?.count ?? 0}</td>
                  <td><span class="tz-punto ${x.activo ? '' : 'inactiva'}"></span><span>${x.activo ? 'Activo' : 'Inactivo'}</span></td>
                </tr>`).join('') || `<tr class="tz-sin"><td colspan="7">${objetos.length ? 'Ningún objeto coincide con la búsqueda.' : 'Todavía no hay objetos contables en esta localidad.'}</td></tr>`}
            </tbody>
          </table>
        </div>`;
      ctx.pMae.querySelector('.tz-tabla').scrollTop = desde;
    }

    let turno = 0; // si se elige otro objeto mientras carga el anterior, vale el último
    async function abrir(x) {
      const mio = ++turno;
      let ctas = [], tras = [];
      if (x) {
        const [c, t] = await Promise.all([
          sb.from('objeto_cuentas').select('cuenta_id, linea').eq('objeto_id', x.id).order('id'),
          sb.from('objeto_transacciones').select('transaccion_id, cuenta_bancaria').eq('objeto_id', x.id).order('id')
        ]);
        if (mio !== turno) return;
        ctas = (c.data || []).map((r) => ({ cuenta_id: r.cuenta_id, linea: r.linea || '' }));
        tras = (t.data || []).map((r) => ({ transaccion_id: r.transaccion_id, cuenta_bancaria: r.cuenta_bancaria || '' }));
      }
      await ctx.usarVersion(x?.version_nomenclatura ?? null);
      if (mio !== turno) return;
      actual = x;
      cuentasObj = ctas.length ? ctas : [{ cuenta_id: null, linea: '' }];
      transObj = tras.length ? tras : [{ transaccion_id: null, cuenta_bancaria: '' }];
      pintarDetalle();
      ctx.marcarFila(x);
    }

    const quitar = (tipo, i, dis) => dis ? '' : `<button type="button" class="tz-quitar" data-quitar-${tipo}="${i}" title="Quitar" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button>`;
    function filaCuenta(r, i, dis) {
      const c = ctx.cuentas.find((x) => x.id === r.cuenta_id);
      return `<tr data-cta="${i}">
        <td class="tz-n tz-nada">${i + 1}</td>
        <td><input list="oc-cuentas" data-campo="cuenta" value="${esc(c ? c.codigo : '')}" placeholder="Código" ${dis} aria-label="Cuenta ${i + 1}"></td>
        <td data-nombre title="${esc(c ? c.nombre : '')}">${esc(c ? c.nombre : '')}</td>
        <td><input data-campo="linea" value="${esc(r.linea)}" maxlength="20" ${dis} aria-label="Línea ${i + 1}"></td>
        <td class="tz-c">${quitar('cta', i, dis)}</td></tr>`;
    }
    function filasDerivadas(x) {
      if (!x || cuentasObj.some((r) => r.cuenta_id)) return '';
      return (derivadas.get(x.id) || []).map((d) => {
        const c = ctx.cuentas.find((y) => y.id === d.cuenta_id) || ctx.cuentas.find((y) => y.codigo === d.cuenta_codigo);
        return `<tr class="tz-derivada">
          <td></td>
          <td>${esc(c ? c.codigo : d.cuenta_codigo || '')}</td>
          <td title="${esc(c ? c.nombre : '')}">${esc(c ? c.nombre : '')}</td>
          <td colspan="2" title="Trx ${d.trx.join(', ')}">Trx ${d.trx.join(', ')}</td></tr>`;
      }).join('');
    }
    function notaCuentas(x) {
      if (!x || cuentasObj.some((r) => r.cuenta_id)) return '';
      if (derivadas.get(x.id)?.length) return '<p class="rp-nota tz-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Cuentas de sus transacciones (en gris). Agrega cuentas propias si el objeto las necesita.</p>';
      if (x.no_cuentas_anterior) return `<p class="rp-nota tz-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> En el sistema anterior tenía ${x.no_cuentas_anterior} cuenta${x.no_cuentas_anterior === 1 ? '' : 's'}; no vinieron en los archivos migrados ni tiene transacciones ligadas.</p>`;
      return '';
    }
    const opcionesTrans = () => transacciones.slice().sort((a, b) => String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es'));
    function filaTrans(r, i, dis) {
      const t = transacciones.find((x) => x.id === r.transaccion_id);
      return `<tr data-tra="${i}">
        <td class="tz-n tz-nada">${i + 1}</td>
        <td><select data-campo="transaccion" ${dis} title="${esc(t ? `${t.numero} · ${t.descripcion}` : '')}" aria-label="Transacción ${i + 1}"><option value="">Elegir…</option>${opcionesTrans().map((x) => `<option value="${x.id}" ${r.transaccion_id === x.id ? 'selected' : ''}>${esc(x.descripcion || '')} · ${x.numero}</option>`).join('')}</select></td>
        <td><input data-campo="banco" value="${esc(r.cuenta_bancaria)}" maxlength="40" placeholder="No. de cuenta" title="No. de cuenta bancaria" ${dis} aria-label="Cuenta bancaria ${i + 1}"></td>
        <td class="tz-c">${quitar('tra', i, dis)}</td></tr>`;
    }

    function contar() {
      const pon = (k, n) => { const e = ctx.pDet.querySelector(`[data-total-${k}]`); if (e) e.textContent = n; };
      pon('cta', cuentasObj.filter((r) => r.cuenta_id).length);
      pon('tra', transObj.filter((r) => r.transaccion_id).length);
    }

    function pintarDetalle(valores) {
      const x = actual;
      if (!seleccion.loc) { ctx.pDet.innerHTML = '<div class="tk-vacio ta-elige"><i class="ti ti-building" aria-hidden="true"></i>Elige la organización y la localidad.</div>'; return; }
      const v = valores || { descripcion: x ? x.descripcion : '', activo: !x || x.activo };
      const dis = ctx.admin ? '' : 'disabled';
      const desde = valores ? [...ctx.pDet.querySelectorAll('.tz-tabla')].map((t) => t.scrollTop) : [];
      ctx.pDet.innerHTML = `
        <form class="tz-form oc-form" novalidate>
          <header class="tz-cab">
            <h2 title="${esc(x ? x.descripcion : '')}">${x ? `<b>${x.numero}</b> · <span>${esc(x.descripcion)}</span>` : 'Nuevo objeto'}</h2>
            ${ctx.version != null ? `<small>Catálogo versión ${ctx.version}</small>` : ''}
            ${ctx.admin ? `<div class="tz-acciones">
              ${x ? `<button type="button" class="boton secundario-sm tz-peligro" data-eliminar="${x.id}"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar</button>` : ''}
              <button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${x ? 'Guardar' : 'Crear'}</button>
            </div>` : ''}
          </header>
          <p class="modal-error tz-error" role="alert"></p>
          ${!ctx.catalogoId ? '<p class="tz-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> La localidad no tiene un catálogo de cuentas activo.</p>' : ''}
          <div class="tz-campos tz-campos-obj">
            <label><span>Descripción *</span><input name="descripcion" value="${esc(v.descripcion)}" maxlength="120" placeholder="Ej. PROVEEDORES, CRÉDITOS, IMPUESTOS…" ${dis}></label>
            <label class="tz-check"><input type="checkbox" name="activo" ${v.activo ? 'checked' : ''} ${dis}> Activo</label>
          </div>
          <div class="tz-dos">
            <section>
              <header class="tz-sub"><h3>Cuentas x objeto <small data-total-cta></small></h3>${ctx.admin ? '<button type="button" class="boton secundario-sm" data-agregar="cta" title="Agregar cuenta"><i class="ti ti-plus" aria-hidden="true"></i> Cuenta</button>' : ''}</header>
              <div class="tz-tabla"><table class="tz-lineas tz-ctas"><colgroup><col class="n"><col class="k"><col><col class="l"><col class="x"></colgroup>
                <thead><tr><th class="tz-n">#</th><th>Cuenta</th><th>Nombre de la cuenta</th><th>Línea</th><th></th></tr></thead>
                <tbody data-tabla="cta">${cuentasObj.map((r, i) => filaCuenta(r, i, dis)).join('')}${filasDerivadas(x)}</tbody></table></div>
              ${notaCuentas(x)}
            </section>
            <section>
              <header class="tz-sub"><h3>Transacciones x objeto <small data-total-tra></small></h3>${ctx.admin ? '<button type="button" class="boton secundario-sm" data-agregar="tra" title="Agregar transacción"><i class="ti ti-plus" aria-hidden="true"></i> Transacción</button>' : ''}</header>
              <div class="tz-tabla"><table class="tz-lineas tz-tras"><colgroup><col class="n"><col><col class="b"><col class="x"></colgroup>
                <thead><tr><th class="tz-n">#</th><th>Transacción</th><th>Cuenta bancaria</th><th></th></tr></thead>
                <tbody data-tabla="tra">${transObj.map((r, i) => filaTrans(r, i, dis)).join('')}</tbody></table></div>
              ${!transacciones.length ? '<p class="rp-nota tz-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Crea las transacciones en la pestaña Transacciones.</p>' : ''}
            </section>
          </div>
          <datalist id="oc-cuentas">${ctx.cuentas.map((c) => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('')}</datalist>
        </form>`;
      ctx.pDet.querySelectorAll('.tz-tabla').forEach((t, i) => { t.scrollTop = desde[i] || 0; });
      contar();
    }
    // Vuelve a pintar el detalle sin perder lo escrito en el encabezado.
    const repintar = () => { const f = ctx.pDet.querySelector('.oc-form').elements; pintarDetalle({ descripcion: f.descripcion.value, activo: f.activo.checked }); };

    function leerFilas() {
      ctx.pDet.querySelectorAll('tr[data-cta]').forEach((tr) => {
        const r = cuentasObj[Number(tr.dataset.cta)];
        const cod = tr.querySelector('[data-campo=cuenta]').value.trim();
        const c = ctx.cuentaPorCodigo(cod, false);
        r.cuenta_id = c ? c.id : null;
        r.linea = tr.querySelector('[data-campo=linea]').value.trim();
        const nom = tr.querySelector('[data-nombre]');
        nom.innerHTML = c ? esc(c.nombre) : cod ? '<span class="pc-error">Cuenta no encontrada</span>' : '';
        nom.title = nom.textContent;
      });
      ctx.pDet.querySelectorAll('tr[data-tra]').forEach((tr) => {
        const r = transObj[Number(tr.dataset.tra)];
        const sel = tr.querySelector('[data-campo=transaccion]');
        r.transaccion_id = Number(sel.value) || null;
        r.cuenta_bancaria = tr.querySelector('[data-campo=banco]').value.trim();
        const t = transacciones.find((x) => x.id === r.transaccion_id);
        sel.title = t ? `${t.numero} · ${t.descripcion}` : '';
      });
      contar();
    }

    async function guardar(form) {
      const error = form.querySelector('.modal-error');
      leerFilas();
      const d = { descripcion: form.elements.descripcion.value.trim(), activo: form.elements.activo.checked };
      if (!d.descripcion) { error.textContent = 'Escribe la descripción del objeto.'; return; }
      const ctas = cuentasObj.filter((r) => r.cuenta_id);
      if (cuentasObj.some((r, i) => !r.cuenta_id && ctx.pDet.querySelector(`tr[data-cta="${i}"] [data-campo=cuenta]`).value.trim())) { error.textContent = 'Hay cuentas que no existen en el catálogo de la localidad.'; return; }
      if (new Set(ctas.map((r) => r.cuenta_id)).size !== ctas.length) { error.textContent = 'Una cuenta está repetida en el objeto.'; return; }
      const tras = transObj.filter((r) => r.transaccion_id);
      if (new Set(tras.map((r) => r.transaccion_id)).size !== tras.length) { error.textContent = 'Una transacción está repetida en el objeto.'; return; }
      error.textContent = '';
      let id = actual?.id;
      const eraNuevo = !actual;
      try {
        if (actual) {
          const r = await sb.from('objetos_contables').update(d).eq('id', id);
          if (r.error) throw r.error;
          const [a, b] = await Promise.all([sb.from('objeto_cuentas').delete().eq('objeto_id', id), sb.from('objeto_transacciones').delete().eq('objeto_id', id)]);
          if (a.error || b.error) throw a.error || b.error;
        } else {
          const r = await sb.from('objetos_contables').insert({ ...d, organizacion_id: seleccion.org, localidad_id: seleccion.loc, version_nomenclatura: ctx.version }).select('id').single();
          if (r.error) throw r.error;
          id = r.data.id;
        }
        if (ctas.length) { const r = await sb.from('objeto_cuentas').insert(ctas.map((x) => ({ objeto_id: id, cuenta_id: x.cuenta_id, linea: x.linea || null }))); if (r.error) throw r.error; }
        if (tras.length) { const r = await sb.from('objeto_transacciones').insert(tras.map((x) => ({ objeto_id: id, transaccion_id: x.transaccion_id, cuenta_bancaria: x.cuenta_bancaria || null }))); if (r.error) throw r.error; }
        window.FIN.aviso(actual ? 'Objeto guardado' : 'Objeto creado');
        actual = { id };
        await consultar();
      } catch (err) {
        const texto = window.UI.traducirError(err);
        // Si el encabezado se creó pero falló el detalle, se abre el registro creado para corregirlo.
        if (eraNuevo && id) { actual = { id }; await consultar(); }
        const e2 = ctx.pDet.querySelector(".modal-error");
        if (e2) e2.textContent = texto;
      }
    }

    cont.addEventListener('change', (e) => {
      if (ctx.alCambiarFiltro(e, () => { actual = null; ctx.pintarFiltros(); consultar(); })) return;
      if (e.target.closest('tr[data-cta], tr[data-tra]')) leerFilas();
    });
    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar]')) {
        buscar = e.target.value;
        const pos = e.target.selectionStart;
        pintarMaestro();
        const b = ctx.pMae.querySelector('[data-buscar]'); b.focus(); b.setSelectionRange(pos, pos);
        return;
      }
      if (e.target.closest('tr[data-cta]')) leerFilas();
    });
    cont.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-eliminar]');
      if (el) {
        const x = objetos.find((o) => String(o.id) === el.dataset.eliminar);
        if (!confirm(`¿Eliminar el objeto ${x.numero} · ${x.descripcion} con sus cuentas y transacciones?`)) return;
        const { error } = await sb.from('objetos_contables').delete().eq('id', x.id);
        if (error) return window.FIN.aviso(window.UI.traducirError(error));
        window.FIN.aviso('Objeto eliminado');
        if (actual && actual.id === x.id) actual = null;
        return consultar();
      }
      const fila = e.target.closest('tr[data-fila]');
      if (fila) return abrir(objetos.find((x) => String(x.id) === fila.dataset.fila));
      if (e.target.closest('[data-accion=nuevo]')) { await abrir(null); return ctx.pDet.querySelector('[name=descripcion]')?.focus(); }
      const ag = e.target.closest('[data-agregar]');
      if (ag) {
        leerFilas();
        if (ag.dataset.agregar === 'cta') cuentasObj.push({ cuenta_id: null, linea: '' }); else transObj.push({ transaccion_id: null, cuenta_bancaria: '' });
        repintar();
        return ctx.pDet.querySelector(`tr[data-${ag.dataset.agregar}="${(ag.dataset.agregar === 'cta' ? cuentasObj : transObj).length - 1}"] :is(input, select)`)?.focus();
      }
      const qc = e.target.closest('[data-quitar-cta], [data-quitar-tra]');
      if (qc) {
        leerFilas();
        if (qc.dataset.quitarCta !== undefined) cuentasObj.splice(Number(qc.dataset.quitarCta), 1); else transObj.splice(Number(qc.dataset.quitarTra), 1);
        if (!cuentasObj.length) cuentasObj.push({ cuenta_id: null, linea: '' });
        if (!transObj.length) transObj.push({ transaccion_id: null, cuenta_bancaria: '' });
        repintar();
      }
    });
    ctx.teclasLista((id) => abrir(objetos.find((x) => String(x.id) === id)));
    cont.addEventListener('submit', (e) => { if (e.target.matches('.oc-form')) { e.preventDefault(); guardar(e.target); } });

    iniciar();
  };

  // ===================== Transacciones =====================
  window.PANTALLAS['objetos-transacciones'] = function (cont) {
    const ctx = base(cont, 'transacciones');
    const { sb } = ctx;
    let transacciones = [];
    let actual = null;
    let lineas = [];        // { cuenta_id, naturaleza, orden, operacion, centro_id, columna_nomina }
    let buscar = '';
    const nuevaLinea = (n) => ({ cuenta_id: null, cuenta_codigo: "", naturaleza: 'D', orden: n, operacion: 'TOTAL', centro_id: null, columna_nomina: '' });

    async function iniciar() {
      await ctx.cargarBase();
      ctx.pintarFiltros('<button type="button" class="boton secundario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir plantillas</button>');
      const prueba = await sb.from('transacciones_contables').select('id').limit(1);
      if (prueba.error) {
        ctx.espacio.innerHTML = `<section class="panel"><p class="vacio">${/transacciones_contables/.test(prueba.error.message) ? 'Falta instalar el script 36 (objetos contables) en Supabase.' : esc(prueba.error.message)}</p></section>`;
        return;
      }
      await consultar();
    }

    async function consultar() {
      await ctx.cargarCatalogos();
      if (!seleccion.loc) { transacciones = []; pintarMaestro(); return abrir(null); }
      const { data } = await sb.from('transacciones_contables').select('*, cuentas:transaccion_cuentas(count)').eq('localidad_id', seleccion.loc).order('numero');
      transacciones = data || [];
      if (actual && !transacciones.some((x) => x.id === actual.id)) actual = null;
      pintarMaestro();
      await abrir(actual ? transacciones.find((x) => x.id === actual.id) : transacciones[0] || null);
    }

    function pintarMaestro() {
      const q = buscar.trim().toLowerCase();
      const sucTxt = (x) => x.sucursal != null ? String(x.sucursal) : '';
      const filas = transacciones.filter((x) => !q || `${x.numero} ${x.descripcion} ${x.tipo_operacion || ''} ${sucTxt(x)}`.toLowerCase().includes(q));
      const desde = ctx.pMae.querySelector('.tz-tabla')?.scrollTop || 0;
      ctx.pMae.innerHTML = `
        <header class="tz-cab">
          <h3>Transacciones <small>${q ? `${filas.length} / ` : ''}${transacciones.length}</small></h3>
          <label class="tz-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Buscar transacción…" value="${esc(buscar)}" aria-label="Buscar transacciones"></label>
          ${ctx.admin && seleccion.loc ? '<button type="button" class="boton primario-sm" data-accion="nueva" title="Nueva transacción"><i class="ti ti-plus" aria-hidden="true"></i> Nueva</button>' : ''}
        </header>
        <div class="tz-tabla">
          <table class="tz-lista">
            <colgroup><col class="a"><col><col class="b"><col class="c"><col class="d"><col class="e"><col class="f"></colgroup>
            <thead><tr><th>#</th><th>Descripción</th><th class="tz-c" title="Sucursal">Suc.</th><th>Estado</th><th class="tz-c" title="Aplica póliza">Póliza</th><th title="Tipo de operación (migración de documentos)">Tipo oper.</th><th class="tz-n" title="Cuentas">Ctas.</th></tr></thead>
            <tbody>
              ${filas.map((x) => `
                <tr class="${actual && actual.id === x.id ? 'actual' : ''}" data-fila="${x.id}" tabindex="0">
                  <td><b>${x.numero}</b></td>
                  <td title="${esc(x.descripcion)}">${esc(x.descripcion)}</td>
                  <td class="tz-c">${esc(sucTxt(x)) || '<span class="tz-nada">—</span>'}</td>
                  <td><span class="tz-punto ${x.estado === 'ACTIVO' ? '' : 'inactiva'}"></span><span>${x.estado === 'ACTIVO' ? 'Activa' : 'Inactiva'}</span></td>
                  <td class="tz-c">${x.aplica_poliza ? '<i class="ti ti-square-check marca-si" aria-label="Sí"></i>' : '<i class="ti ti-square marca-no" aria-label="No"></i>'}</td>
                  <td title="${esc(x.tipo_operacion || '')}">${esc(x.tipo_operacion || '')}</td>
                  <td class="tz-n">${x.cuentas?.[0]?.count ?? 0}</td>
                </tr>`).join('') || `<tr class="tz-sin"><td colspan="7">${transacciones.length ? 'Ninguna transacción coincide con la búsqueda.' : 'Todavía no hay transacciones en esta localidad.'}</td></tr>`}
            </tbody>
          </table>
        </div>`;
      ctx.pMae.querySelector('.tz-tabla').scrollTop = desde;
    }

    let turno = 0; // si se elige otra transacción mientras carga la anterior, vale la última
    async function abrir(x) {
      const mio = ++turno;
      let nuevas = [];
      if (x) {
        const { data } = await sb.from('transaccion_cuentas').select('*').eq('transaccion_id', x.id).order('linea');
        nuevas = (data || []).map((l) => ({ cuenta_id: l.cuenta_id, cuenta_codigo: l.cuenta_codigo || "", naturaleza: l.naturaleza, orden: l.orden, operacion: l.operacion, centro_id: l.centro_id, columna_nomina: l.columna_nomina || '' }));
        if (mio !== turno) return;
      }
      await ctx.usarVersion(x?.version_nomenclatura ?? null);
      if (mio !== turno) return;
      actual = x;
      lineas = nuevas.length ? nuevas : [nuevaLinea(1), { ...nuevaLinea(2), naturaleza: 'H' }];
      pintarDetalle();
      ctx.marcarFila(x);
    }

    // Línea con un código que todavía no existe en el catálogo de la localidad.
    const pendiente = '<span class="oc-pendiente" title="La línea se guarda con este código y se liga sola cuando la cuenta exista en el catálogo de la localidad"><i class="ti ti-clock-exclamation" aria-hidden="true"></i> Pendiente: no existe en el catálogo</span>';
    function filaLinea(l, i, dis) {
      const c = ctx.cuentas.find((x) => x.id === l.cuenta_id);
      const cc = ctx.centros.find((x) => x.id === l.centro_id);
      const lado = (v, t) => `<label title="${t}"><input type="radio" name="dh${i}" value="${v}" ${l.naturaleza === v ? 'checked' : ''} ${dis} aria-label="${t}"><span>${v}</span></label>`;
      return `<tr data-linea="${i}">
        <td class="tz-n tz-nada">${i + 1}</td>
        <td><input list="oc-cuentas-mov" data-campo="cuenta" value="${esc(c ? c.codigo : l.cuenta_codigo || '')}" placeholder="Código" ${dis} aria-label="Cuenta de la línea ${i + 1}"></td>
        <td data-nombre-cuenta title="${esc(c ? c.nombre : '')}">${c ? esc(c.nombre) : l.cuenta_codigo ? pendiente : ''}</td>
        <td><span class="tz-dh">${lado('D', 'Debe')}${lado('H', 'Haber')}</span></td>
        <td><input class="tz-c" type="number" min="1" data-campo="orden" value="${l.orden ?? ''}" ${dis} aria-label="Orden de la línea ${i + 1}"></td>
        <td><select data-campo="operacion" ${dis} aria-label="Operación de la línea ${i + 1}">${OPERACIONES.map((o) => `<option ${l.operacion === o ? 'selected' : ''}>${o}</option>`).join('')}</select></td>
        <td><input list="oc-centros" data-campo="centro" value="${esc(cc ? cc.codigo : '')}" placeholder="Código" ${dis} aria-label="Centro de costo de la línea ${i + 1}"></td>
        <td data-nombre-centro title="${esc(cc ? cc.nombre : '')}">${esc(cc ? cc.nombre : '')}</td>
        <td><input data-campo="columna" value="${esc(l.columna_nomina)}" maxlength="40" ${dis} aria-label="Columna para nóminas de la línea ${i + 1}"></td>
        <td class="tz-c">${dis ? '' : `<button type="button" class="tz-quitar" data-quitar-linea="${i}" title="Quitar" aria-label="Quitar la línea ${i + 1}"><i class="ti ti-x" aria-hidden="true"></i></button>`}</td></tr>`;
    }

    // Cuántas cuentas tiene la transacción y cuántas van al debe y al haber.
    function contarLineas() {
      const con = lineas.filter((l) => l.cuenta_id || l.cuenta_codigo);
      const pon = (k, n) => { const e = ctx.pDet.querySelector(`[data-cuenta-${k}]`); if (e) e.textContent = n; };
      pon('todas', con.length);
      pon('debe', con.filter((l) => l.naturaleza === 'D').length);
      pon('haber', con.filter((l) => l.naturaleza === 'H').length);
    }

    function pintarDetalle(valores) {
      const x = actual;
      if (!seleccion.loc) { ctx.pDet.innerHTML = '<div class="tk-vacio ta-elige"><i class="ti ti-building" aria-hidden="true"></i>Elige la organización y la localidad.</div>'; return; }
      // Código sugerido para una transacción nueva: el siguiente de la localidad.
      const sugerido = Math.max(1000, ...transacciones.map((t) => t.numero)) + 1;
      const v = valores || (x ? { numero: x.numero, descripcion: x.descripcion, estado: x.estado, aplica_poliza: x.aplica_poliza, tipo_operacion: x.tipo_operacion || '', sucursal: x.sucursal ?? '' } : { numero: sugerido, descripcion: '', estado: 'ACTIVO', aplica_poliza: true, tipo_operacion: '', sucursal: '' });
      const dis = ctx.admin ? '' : 'disabled';
      const desde = valores ? ctx.pDet.querySelector('.tz-tabla')?.scrollTop || 0 : 0;
      const quien = (t, n, f) => `<span><span>${t}</span> <b>${esc(n || '—')}</b> ${esc(fechaCorta(f))}</span>`;
      ctx.pDet.innerHTML = `
        <form class="tz-form tz-trx" novalidate>
          <header class="tz-cab">
            <h2 title="${esc(x ? x.descripcion : '')}">${x ? `<b>${x.numero}</b> · <span>${esc(x.descripcion)}</span>` : 'Nueva transacción'}</h2>
            ${ctx.version != null ? `<small>Catálogo versión ${ctx.version}</small>` : ''}
            ${ctx.admin ? `<div class="tz-acciones">
              <button type="button" class="boton secundario-sm" data-accion="linea" title="Agregar línea"><i class="ti ti-plus" aria-hidden="true"></i> Línea</button>
              ${x ? `<button type="button" class="boton secundario-sm tz-peligro" data-eliminar="${x.id}"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar</button>` : ''}
              <button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${x ? 'Guardar' : 'Crear'}</button>
            </div>` : ''}
          </header>
          <p class="modal-error tz-error" role="alert"></p>
          ${!ctx.catalogoId ? '<p class="tz-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> La localidad no tiene un catálogo de cuentas activo.</p>' : ''}
          <div class="tz-campos">
            <label><span>Código *</span><input type="number" name="numero" min="1" step="1" value="${esc(String(v.numero ?? ''))}" ${dis} aria-label="Código de la transacción"></label>
            <label><span>Descripción *</span><input name="descripcion" value="${esc(v.descripcion)}" maxlength="150" placeholder="Ej. DEPÓSITOS VARIOS, NOTAS DE CRÉDITO…" ${dis}></label>
            <label title="Número de sucursal a la que aplica la transacción (1, 2, 3…)"><span>Sucursal</span><input type="number" name="sucursal" min="1" step="1" value="${esc(String(v.sucursal ?? ''))}" placeholder="—" ${dis} aria-label="Número de sucursal"></label>
            <label><span>Estado</span><select name="estado" ${dis}><option ${v.estado === 'ACTIVO' ? 'selected' : ''}>ACTIVO</option><option ${v.estado === 'INACTIVO' ? 'selected' : ''}>INACTIVO</option></select></label>
            <label title="Tipo de operación para la migración de documentos"><span>Tipo operación</span><input name="tipo_operacion" value="${esc(v.tipo_operacion)}" maxlength="40" ${dis}></label>
            <label class="tz-check"><input type="checkbox" name="aplica_poliza" ${v.aplica_poliza ? 'checked' : ''} ${dis}> Aplica póliza</label>
          </div>
          <div class="tz-tabla">
            <table class="tz-lineas">
              <colgroup><col class="a"><col class="b"><col><col class="c"><col class="d"><col class="e"><col class="f"><col class="g"><col class="h"><col class="i"></colgroup>
              <thead><tr><th class="tz-n">#</th><th>Cuenta</th><th>Nombre de la cuenta</th><th title="Debe / Haber">D / H</th><th class="tz-c">Orden</th><th>Operación</th><th title="Centro de costo">Centro</th><th>Nombre centro</th><th title="Columna (nóminas)">Col. nóm.</th><th></th></tr></thead>
              <tbody>${lineas.map((l, i) => filaLinea(l, i, dis)).join('')}</tbody>
            </table>
          </div>
          <footer class="tz-pie">
            <span><b data-cuenta-todas></b> <span>cuentas</span></span><span><span>Debe</span> <b data-cuenta-debe></b></span><span><span>Haber</span> <b data-cuenta-haber></b></span>
            ${x ? `<div class="tz-aud">${quien('Ingresó', x.creado_por_nombre, x.creado_en)}${quien('Modificó', x.modificado_por_nombre, x.modificado_en)}</div>` : ''}
          </footer>
          <datalist id="oc-cuentas-mov">${ctx.cuentas.filter((c) => c.movimiento).map((c) => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('')}</datalist>
          <datalist id="oc-centros">${ctx.centros.map((c) => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('')}</datalist>
        </form>`;
      ctx.pDet.querySelector('.tz-tabla').scrollTop = desde;
      contarLineas();
    }

    const leerEncabezado = (form) => ({
      numero: Number(form.elements.numero.value) || null,
      descripcion: form.elements.descripcion.value.trim(), estado: form.elements.estado.value,
      aplica_poliza: form.elements.aplica_poliza.checked, tipo_operacion: form.elements.tipo_operacion.value.trim() || null,
      sucursal: form.elements.sucursal.value ? Number(form.elements.sucursal.value) : null
    });

    function leerLineas() {
      ctx.pDet.querySelectorAll('tr[data-linea]').forEach((tr) => {
        const l = lineas[Number(tr.dataset.linea)];
        const cod = tr.querySelector('[data-campo=cuenta]').value.trim();
        const c = ctx.cuentaPorCodigo(cod, true);
        const existe = ctx.cuentas.find((x) => x.codigo === cod);
        l.cuenta_id = c ? c.id : null;
        l.cuenta_codigo = cod;
        const nom = tr.querySelector('[data-nombre-cuenta]');
        nom.innerHTML = c ? esc(c.nombre) : existe ? '<span class="pc-error">Agrupa a otras cuentas: usa una cuenta de movimiento</span>' : cod ? pendiente : '';
        nom.title = nom.textContent.trim();
        const codc = tr.querySelector('[data-campo=centro]').value.trim();
        const cc = ctx.centros.find((x) => x.codigo === codc);
        l.centro_id = cc ? cc.id : null;
        tr.querySelector('[data-nombre-centro]').innerHTML = cc ? esc(cc.nombre) : codc ? '<span class="pc-error">Centro no encontrado</span>' : '';
        l.naturaleza = tr.querySelector('input[type=radio]:checked')?.value || 'D';
        l.orden = Number(tr.querySelector('[data-campo=orden]').value) || null;
        l.operacion = tr.querySelector('[data-campo=operacion]').value;
        l.columna_nomina = tr.querySelector('[data-campo=columna]').value.trim();
      });
      contarLineas();
    }

    async function guardar(form) {
      const error = form.querySelector('.modal-error');
      leerLineas();
      const d = leerEncabezado(form);
      if (!d.numero || d.numero < 1 || !Number.isInteger(d.numero)) { error.textContent = 'Escribe el código de la transacción (número entero mayor que cero).'; form.elements.numero.focus(); return; }
      if (transacciones.some((t) => t.numero === d.numero && (!actual || t.id !== actual.id))) { error.textContent = `Ya existe la transacción ${d.numero} en esta localidad: usa otro código.`; form.elements.numero.focus(); return; }
      if (!d.descripcion) { error.textContent = 'Escribe la descripción de la transacción.'; return; }
      if (d.sucursal != null && (d.sucursal < 1 || !Number.isInteger(d.sucursal))) { error.textContent = 'La sucursal debe ser un número entero mayor que cero (1, 2, 3…).'; form.elements.sucursal.focus(); return; }
      const validas = lineas.filter((l) => l.cuenta_id || l.cuenta_codigo);
      // Una cuenta que existe pero agrupa a otras no sirve; un código que no existe queda pendiente.
      const mala = lineas.findIndex((l) => !l.cuenta_id && l.cuenta_codigo && ctx.cuentas.some((x) => x.codigo === l.cuenta_codigo));
      if (mala >= 0) { error.textContent = `La cuenta de la línea ${mala + 1} agrupa a otras cuentas: usa una cuenta de movimiento.`; return; }
      error.textContent = '';
      let id = actual?.id;
      const eraNuevo = !actual;
      try {
        if (actual) {
          const r = await sb.from('transacciones_contables').update(d).eq('id', id);
          if (r.error) throw r.error;
          const del = await sb.from('transaccion_cuentas').delete().eq('transaccion_id', id);
          if (del.error) throw del.error;
        } else {
          const r = await sb.from('transacciones_contables').insert({ ...d, organizacion_id: seleccion.org, localidad_id: seleccion.loc, version_nomenclatura: ctx.version }).select('id').single();
          if (r.error) throw r.error;
          id = r.data.id;
        }
        if (validas.length) {
          const r = await sb.from('transaccion_cuentas').insert(validas.map((l, i) => ({
            transaccion_id: id, linea: i + 1, cuenta_id: l.cuenta_id || null, cuenta_codigo: l.cuenta_codigo || null, version: ctx.version, naturaleza: l.naturaleza, orden: l.orden, operacion: l.operacion, centro_id: l.centro_id || null, columna_nomina: l.columna_nomina || null
          })));
          if (r.error) throw r.error;
        }
        window.FIN.aviso(actual ? 'Transacción guardada' : 'Transacción creada');
        actual = { id };
        await consultar();
      } catch (err) {
        const texto = window.UI.traducirError(err);
        // Si el encabezado se creó pero falló el detalle, se abre el registro creado para corregirlo.
        if (eraNuevo && id) { actual = { id }; await consultar(); }
        const e2 = ctx.pDet.querySelector(".modal-error");
        if (e2) e2.textContent = texto;
      }
    }

    // Imprime todas las transacciones de la localidad con sus cuentas.
    async function imprimirPlantillas() {
      const ids = transacciones.map((t) => t.id);
      const { data } = ids.length ? await sb.from('transaccion_cuentas').select('*').in('transaccion_id', ids).order('linea') : { data: [] };
      const org = ctx.organizaciones.find((o) => o.id === seleccion.org);
      const loc = ctx.localidades.find((l) => l.id === seleccion.loc);
      const cuerpo = transacciones.map((t) => {
        const ls = (data || []).filter((l) => l.transaccion_id === t.id);
        return `<h3>${t.numero} · ${esc(t.descripcion)} <small>${esc(t.estado)}${t.aplica_poliza ? ' · aplica póliza' : ''}${t.tipo_operacion ? ` · ${esc(t.tipo_operacion)}` : ''}</small></h3>
          <table><thead><tr><th>Línea</th><th>Cuenta</th><th>Nombre</th><th>D/H</th><th>Orden</th><th>Operación</th><th>Centro de costo</th><th>Columna</th></tr></thead><tbody>
          ${ls.map((l) => { const c = ctx.cuentas.find((x) => x.id === l.cuenta_id); const cc = ctx.centros.find((x) => x.id === l.centro_id); return `<tr><td>${l.linea}</td><td>${esc(c?.codigo || l.cuenta_codigo || '')}</td><td>${esc(c?.nombre || (l.cuenta_codigo ? '(cuenta pendiente)' : ''))}</td><td>${l.naturaleza}</td><td>${l.orden ?? ''}</td><td>${esc(l.operacion)}</td><td>${esc(cc ? `${cc.codigo} ${cc.nombre}` : '')}</td><td>${esc(l.columna_nomina || '')}</td></tr>`; }).join('') || '<tr><td colspan="8">Sin cuentas</td></tr>'}
          </tbody></table>`;
      }).join('');
      // Encabezado común de los reportes (logo, parámetros, fecha y usuario): window.BANCOS.imprimir.
      window.BANCOS.imprimir(`Plantillas de transacciones`, `<style>
        body{font:12px/1.4 Arial,sans-serif;color:#111;margin:28px}h1{font-size:16px;margin:0 0 4px}h2{font-size:12px;font-weight:normal;color:#555;margin:0 0 16px}
        h3{font-size:13px;margin:18px 0 6px}h3 small{font-weight:normal;color:#666}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:3px 6px;text-align:left}th{background:#eee;font-size:11px}
        @media print{body{margin:10mm}h3{break-after:avoid}table{break-inside:avoid}}</style>
        <h1>Plantillas de transacciones</h1><h2>${esc(org?.nombre || '')} · ${esc(loc ? `${loc.codigo} ${loc.nombre_comercial}` : '')} · ${transacciones.length} transacciones</h2>
        ${cuerpo || '<p>No hay transacciones.</p>'}`, { locId: loc?.id, orgId: org?.id });
    }

    cont.addEventListener('change', (e) => {
      if (ctx.alCambiarFiltro(e, () => { actual = null; ctx.pintarFiltros('<button type="button" class="boton secundario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir plantillas</button>'); consultar(); })) return;
      if (e.target.closest('tr[data-linea]')) leerLineas();
    });
    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar]')) {
        buscar = e.target.value;
        const pos = e.target.selectionStart;
        pintarMaestro();
        const b = ctx.pMae.querySelector('[data-buscar]'); b.focus(); b.setSelectionRange(pos, pos);
        return;
      }
      if (e.target.closest('tr[data-linea]')) leerLineas();
    });
    cont.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-eliminar]');
      if (el) {
        const x = transacciones.find((t) => String(t.id) === el.dataset.eliminar);
        if (!confirm(`¿Eliminar la transacción ${x.numero} · ${x.descripcion} con sus cuentas? También se quita de los objetos que la usan.`)) return;
        const { error } = await sb.from('transacciones_contables').delete().eq('id', x.id);
        if (error) return window.FIN.aviso(window.UI.traducirError(error));
        window.FIN.aviso('Transacción eliminada');
        if (actual && actual.id === x.id) actual = null;
        return consultar();
      }
      const fila = e.target.closest('tr[data-fila]');
      if (fila) return abrir(transacciones.find((x) => String(x.id) === fila.dataset.fila));
      const ac = e.target.closest('[data-accion]');
      if (ac) {
        if (ac.dataset.accion === 'nueva') { await abrir(null); return ctx.pDet.querySelector('[name=descripcion]')?.focus(); }
        if (ac.dataset.accion === 'imprimir') return imprimirPlantillas();
        if (ac.dataset.accion === 'linea') {
          leerLineas();
          const v = leerEncabezado(ctx.pDet.querySelector('.tz-trx'));
          lineas.push(nuevaLinea(lineas.length + 1));
          pintarDetalle({ ...v, tipo_operacion: v.tipo_operacion || '' });
          return ctx.pDet.querySelector('tr[data-linea]:last-child [data-campo=cuenta]')?.focus();
        }
      }
      const ql = e.target.closest('[data-quitar-linea]');
      if (ql) {
        leerLineas();
        const v = leerEncabezado(ctx.pDet.querySelector('.tz-trx'));
        lineas.splice(Number(ql.dataset.quitarLinea), 1);
        if (!lineas.length) lineas.push(nuevaLinea(1));
        pintarDetalle({ ...v, tipo_operacion: v.tipo_operacion || '' });
      }
    });
    ctx.teclasLista((id) => abrir(transacciones.find((x) => String(x.id) === id)));
    cont.addEventListener('submit', (e) => { if (e.target.matches('.tz-trx')) { e.preventDefault(); guardar(e.target); } });

    iniciar();
  };
})();
