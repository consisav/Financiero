// Catálogo común Organizaciones: organizaciones, sus localidades (empresas) y las sucursales de cada una, con detalle y auditoría.
(function () {
  const { esc, fecha, formulario, cascadaUbicacion } = window.UI;
  // Qué vende la localidad (empresa): define controles como lote, vencimiento y registro sanitario.
  const VENTA = { MEDICAMENTOS: 'Medicamentos', PERECEDEROS: 'Productos perecederos', 'NO PERECEDEROS': 'Productos no perecederos' };

  const EMBEBIDO = '*, pais:paises(nombre, iso2), departamento:departamentos(nombre), municipio:municipios(nombre)';

  const EMBEBIDO_SUC = `${EMBEBIDO}, establecimiento:sat_establecimientos(id, codigo, nombre), centro:centros_costo(id, codigo, nombre), bodega:bodegas(id, codigo, nombre)`;
  const TIPOS_SUC = { 'CASA MATRIZ': 'Casa matriz', SUCURSAL: 'Sucursal', BODEGA: 'Bodega', 'PUNTO DE VENTA': 'Punto de venta', OFICINA: 'Oficina' };
  const dia = (f) => f ? String(f).slice(0, 10).split('-').reverse().join('/') : '';
  const hoy = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  // Logo y eslogan: imágenes en el bucket público "organizaciones" de Supabase Storage.
  const BUCKET = 'organizaciones';
  const IMAGENES = [
    { campo: 'logo', columna: 'logo_ruta', etiqueta: 'Logo' },
    { campo: 'eslogan', columna: 'eslogan_ruta', etiqueta: 'Eslogan' }
  ];
  const urlImagen = (ruta) => ruta ? window.FIN.sb.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl : null;
  const imagen = (ruta, clase) => ruta ? `<img class="${clase}" src="${esc(urlImagen(ruta))}" alt="">` : '';

  // Sube, reemplaza o quita las imágenes de una organización (o de una localidad) ya guardada.
  // Las de la localidad van en la carpeta de su organización: <org>/localidad-<id>/.
  async function guardarImagenes(sb, id, anterior, datos, tabla = 'organizaciones', carpeta = String(id)) {
    const cambios = {};
    const viejas = [];
    for (const im of IMAGENES) {
      const v = datos[im.campo];
      if (!v || (!v.archivo && !v.quitar)) continue;
      if (anterior && anterior[im.columna]) viejas.push(anterior[im.columna]);
      if (v.archivo) {
        const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[v.archivo.type];
        const ruta = `${carpeta}/${im.campo}-${Date.now()}.${ext}`;
        const { error } = await sb.storage.from(BUCKET).upload(ruta, v.archivo, { contentType: v.archivo.type, cacheControl: '31536000' });
        if (error) throw new Error(`No se pudo subir el ${im.etiqueta.toLowerCase()}: ${error.message || error.error || 'error del almacenamiento'}.`);
        cambios[im.columna] = ruta;
      } else cambios[im.columna] = null;
    }
    if (!Object.keys(cambios).length) return;
    const { error } = await sb.from(tabla).update(cambios).eq('id', id);
    if (error) throw error;
    if (viejas.length) await sb.storage.from(BUCKET).remove(viejas);
  }

  const camposUbicacion = [
    { nombre: 'pais_id', etiqueta: 'País', tipo: 'select-numero' },
    { nombre: 'departamento_id', etiqueta: 'Estado / departamento', tipo: 'select-numero' },
    { nombre: 'municipio_id', etiqueta: 'Ciudad / municipio', tipo: 'select-numero' }
  ];

  // ---------- Ficha en ventana ----------
  // Organización y localidad se capturan en dos columnas de bloques que caben completos en la pantalla:
  // identificación y ubicación a la izquierda; contacto e imagen a la derecha.
  const iniciales = (t) => (String(t || '').toUpperCase().match(/[\p{L}\d]+/gu) || []).filter((p, i, a) => a.length < 3 || p.length > 2).slice(0, 2).map((p) => p[0]).join('');
  function enFicha(form, { nombre, icono, hereda }) {
    const velo = form.parentElement, cuerpo = form.querySelector('.modal-cuerpo'), pie = form.querySelector('.modal-pie'), error = form.querySelector('.modal-error');
    velo.classList.add('fo-velo');
    form.classList.add('fo');
    const columnas = [0, 1].map(() => { const c = document.createElement('div'); c.className = 'fo-col'; return c; });
    let bloque = null, n = 0;
    [...cuerpo.children].forEach((x) => {
      if (x.classList.contains('modal-seccion')) { bloque = document.createElement('section'); columnas[n++ % 2].append(bloque); }
      bloque.append(x);
    });
    cuerpo.append(...columnas);
    form.elements.direccion.closest('section').classList.add('fo-ubicacion');
    form.querySelectorAll('.modal-seccion, .campo.col-4, .campo.col-6').forEach((x) => x.classList.add('mv-ancho'));   // en teléfono, a todo lo ancho
    pie.prepend(error);
    pie.insertAdjacentHTML('afterbegin', '<small class="fo-nota">* Obligatorio</small>');

    // Distintivo de la cabecera: el logo o las iniciales, al momento.
    const marca = document.createElement('span');
    marca.className = 'fo-marca';
    marca.setAttribute('aria-hidden', 'true');
    form.querySelector('.modal-cab').prepend(marca);
    const campoNombre = form.elements[nombre];
    const pintarMarca = () => {
      const img = form.querySelector('[data-imagen="logo"] .imagen-vista img');
      const t = iniciales(campoNombre.value);
      marca.innerHTML = img ? `<img src="${esc(img.src)}" alt="">` : t ? esc(t) : `<i class="ti ${icono}"></i>`;
    };
    campoNombre.addEventListener('input', pintarMarca);

    // Imágenes: clic o arrastrar sobre el recuadro; si no hay propia, se ve la heredada.
    const cajas = [...form.querySelectorAll('[data-imagen]')];
    cajas.forEach((caja) => {
      const im = IMAGENES.find((x) => x.campo === caja.dataset.imagen), input = caja.querySelector('input[type=file]'), vista = caja.querySelector('.imagen-vista');
      const ruta = hereda && hereda[im.columna];
      const heredar = () => {
        if (ruta && !vista.querySelector('img')) vista.innerHTML = `<img class="fo-heredada" src="${esc(urlImagen(ruta))}" alt=""><small>De la organización</small>`;
        pintarMarca();
      };
      Object.assign(vista, { tabIndex: 0, title: 'Haz clic o arrastra aquí una imagen' });
      vista.setAttribute('role', 'button');
      vista.setAttribute('aria-label', `Subir imagen: ${im.etiqueta}`);
      vista.addEventListener('click', () => input.click());
      vista.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
      ['dragover', 'dragleave', 'drop'].forEach((t) => vista.addEventListener(t, (e) => {
        e.preventDefault();
        vista.classList.toggle('encima', t === 'dragover');
        if (t === 'drop' && e.dataTransfer.files.length) { input.files = e.dataTransfer.files; input.dispatchEvent(new Event('change', { bubbles: true })); }
      }));
      input.addEventListener('change', heredar);
      caja.querySelector('[data-quitar]').addEventListener('click', () => { velo.dataset.tocado = '1'; heredar(); });
      heredar();
    });
    const seccionImagen = cajas[0].parentElement, nota = seccionImagen.querySelector('.modal-seccion small');
    if (nota) { nota.className = 'fo-pie-imagen'; seccionImagen.append(nota); }
    seccionImagen.querySelector('.modal-seccion').insertAdjacentHTML('beforeend', '<small>PNG, JPG o WebP · máximo 2 MB</small>');
    seccionImagen.classList.add('fo-imagen');

    // NIT: se revisa el dígito verificador mientras se escribe; solo avisa.
    const nit = form.elements.nit;
    if (nit && window.PERSONAS?.validarNit) {
      const aviso = document.createElement('em');
      nit.previousElementSibling.append(' ', aviso);
      const revisar = () => {
        const pais = form.elements.pais_id.selectedOptions[0]?.textContent, t = nit.value.trim(), ok = window.PERSONAS.validarNit(t);
        const ver = t.length > 3 && pais === 'Guatemala';
        aviso.className = ok ? 'bien' : 'mal';
        aviso.textContent = !ver ? '' : ok ? 'Válido' : 'Revisa el número';
      };
      nit.addEventListener('input', revisar);
      form.addEventListener('change', revisar);
      form.revisarNit = revisar;
    }

    // Coordenadas: pegar «14.63, -90.50» o un enlace de mapa llena las dos; también la ubicación del equipo.
    const lat = form.elements.latitud, lon = form.elements.longitud;
    if (lat && lon) {
      const poner = (a, b) => { lat.value = a; lon.value = b; lat.dispatchEvent(new Event('input', { bubbles: true })); };
      const cab = lat.closest('section').querySelector('.modal-seccion');
      cab.insertAdjacentHTML('beforeend', `<span class="fo-mapa"><a target="_blank" rel="noopener noreferrer" hidden><i class="ti ti-map-2" aria-hidden="true"></i> <span>Ver mapa</span></a>
        <button type="button"><i class="ti ti-current-location" aria-hidden="true"></i> <span>Usar mi ubicación</span></button></span>`);
      const ver = cab.querySelector('a'), aqui = cab.querySelector('button');
      const enlazar = () => { ver.hidden = lat.value === '' || lon.value === ''; if (!ver.hidden) ver.href = `https://www.google.com/maps?q=${encodeURIComponent(`${lat.value},${lon.value}`)}`; };
      [lat, lon].forEach((x) => {
        x.addEventListener('input', enlazar);
        x.addEventListener('paste', (e) => {
          const m = e.clipboardData.getData('text').match(/(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
          if (m) { e.preventDefault(); poner(m[1], m[2]); }
        });
      });
      aqui.addEventListener('click', () => {
        error.textContent = '';
        if (!navigator.geolocation) { error.textContent = 'Este navegador no puede dar la ubicación.'; return; }
        aqui.disabled = true;
        navigator.geolocation.getCurrentPosition((p) => { aqui.disabled = false; poner(p.coords.latitude.toFixed(6), p.coords.longitude.toFixed(6)); },
          () => { aqui.disabled = false; error.textContent = 'No se pudo obtener la ubicación. Revisa el permiso del navegador.'; }, { enableHighAccuracy: true, timeout: 12000 });
      });
      enlazar();
    }

    // Cerrar con cambios sin guardar pide confirmación.
    form.addEventListener('input', () => { velo.dataset.tocado = '1'; });
    const salir = (e) => {
      if (e.type === 'keydown' ? e.key !== 'Escape' : !e.target.closest('[data-cerrar]')) return;
      if (velo.dataset.tocado && !window.confirm('Hay cambios sin guardar. ¿Descartarlos?')) { e.stopPropagation(); e.preventDefault(); }
    };
    velo.addEventListener('click', salir, true);
    velo.addEventListener('keydown', salir, true);
  }

  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS.organizaciones = function (cont) {
    const sb = window.FIN.sb;
    const editable = window.FIN.puedeEditarCatalogos();
    const estado = { orgs: [], org: null, locs: [], loc: null, sucs: [], suc: null, faltaSuc: '', nLocs: new Map(), nSucs: new Map(), buscar: {} };

    // A la izquierda, a todo lo alto, solo las organizaciones. A la derecha, lo que las integra: la ficha de la
    // organización, sus localidades y las sucursales de la localidad elegida. Ocupan el alto de la ventana.
    const NIVELES = { org: 'Organizaciones', loc: 'Localidades', suc: 'Sucursales' };
    const cajaLado = (k, n) => `<div class="md3-lado" id="lado-${k}" data-n="${n}"></div>`;
    const cajaFicha = (k) => `<div class="md3-ficha" id="ficha-${k}"></div>`;
    cont.innerHTML = `<div class="md3">
      <section class="panel md3-orgs" aria-label="Organizaciones">${cajaLado('org', 1)}</section>
      <div class="md3-der">
        <section class="panel" aria-label="Organización">${cajaFicha('org')}</section>
        <section class="panel md3-nivel" aria-label="Localidades">${cajaLado('loc', 2)}${cajaFicha('loc')}</section>
        <section class="panel md3-nivel" id="panel-suc" aria-label="Sucursales">${cajaLado('suc', 3)}${cajaFicha('suc')}</section>
      </div></div>`;
    const lado = {}, ficha = {};
    Object.keys(NIVELES).forEach((k) => { lado[k] = cont.querySelector(`#lado-${k}`); ficha[k] = cont.querySelector(`#ficha-${k}`); });
    const rejilla = cont.querySelector('.md3');
    const ALTO_MIN = 740;
    const ajustar = () => {
      if (!rejilla.isConnected) { window.removeEventListener('resize', ajustar); return; }
      let alto = Math.max(ALTO_MIN, window.innerHeight - rejilla.getBoundingClientRect().top - window.scrollY - 14);
      rejilla.style.height = `${alto}px`;
      // Si el relleno inferior de la página aún deja desplazamiento, se descuenta.
      const sobra = document.scrollingElement.scrollHeight - window.innerHeight;
      if (sobra > 0 && alto - sobra >= ALTO_MIN) { alto -= sobra; rejilla.style.height = `${alto}px`; }
    };
    window.addEventListener('resize', ajustar);
    requestAnimationFrame(ajustar);

    // ---------- Piezas de la ficha ----------
    // valor: texto ya escapado o HTML; al pasar el cursor se lee completo (los muy largos se cortan con «…»).
    const d = (etiqueta, valor, ancho = 1) => `<div class="md3-d${ancho > 1 ? ` md3-x${ancho}` : ''}"><span>${esc(etiqueta)}</span><b title="${String(valor ?? '').replace(/<[^>]*>/g, '').replace(/"/g, '&quot;').trim()}">${valor || '—'}</b></div>`;
    const cabecera = (f, titulo, clave) => `
      <header class="md3-cab"><h2 title="${titulo}">${titulo}</h2><span class="md3-estado ${f.activo ? '' : 'inactiva'}">${f.activo ? 'Activa' : 'Inactiva'}</span>
        <span class="md3-aud"><span>Grabó</span> <b>${esc(f.creado_por_nombre || 'sistema')}</b> ${fecha(f.creado_en)}${f.modificado_en ? ` · <span>Modificó</span> <b>${esc(f.modificado_por_nombre || 'sistema')}</b> ${fecha(f.modificado_en)}` : ''}</span>
        <span class="md3-acc">${editable ? `<button type="button" class="boton primario-sm" data-accion="${clave}-modificar"><i class="ti ti-pencil" aria-hidden="true"></i> <span>Modificar</span></button>` : ''}
        <button type="button" class="boton secundario-sm md3-ico" data-accion="${clave}-actualizar" title="Actualizar" aria-label="Actualizar"><i class="ti ti-refresh" aria-hidden="true"></i></button></span></header>`;
    const imagenes = (fila, heredar) => `
      <div class="md3-imgs">${IMAGENES.map((im) => {
        const propia = fila[im.columna], her = !propia && heredar && heredar[im.columna];
        return `<figure title="${her ? 'Se usa el de la organización' : im.etiqueta}">${propia || her ? imagen(propia || her, her ? 'md3-heredada' : '') : '<i class="ti ti-photo" aria-hidden="true"></i>'}<figcaption><span>${im.etiqueta}</span>${her ? ' · <span>de la organización</span>' : ''}</figcaption></figure>`;
      }).join('')}</div>`;
    const vacia = (icono, texto, boton = '') => `<div class="md3-vacia"><i class="ti ${icono}" aria-hidden="true"></i><p>${esc(texto)}</p>${boton}</div>`;

    // ---------- Listas ----------
    // Mientras llegan los datos del nivel elegido, los que dependen de él no muestran los anteriores.
    const cargando = (...niveles) => niveles.forEach((k) => { lado[k].querySelector('ul').innerHTML = '<li class="md3-nada">Cargando…</li>'; ficha[k].innerHTML = ''; });
    const plural = (n, uno, varios) => n ? `${n} ${n === 1 ? uno : varios}` : '—';
    function pintarLado(k) {
      const o = estado.org, l = estado.loc;
      const caja = lado[k];
      const ul = caja.querySelector('ul');
      const alto = ul ? ul.scrollTop : 0;
      const conFoco = !!ul && ul.contains(document.activeElement);
      const cfg = {
        org: { filas: estado.orgs, sel: o, de: '', nuevo: editable && window.FIN.esGlobal(), boton: 'Nueva organización', vacio: 'Todavía no hay organizaciones. Crea la primera.',
          titulo: (f) => `${f.codigo} · ${f.nombre}`, dato: (f) => plural(estado.nLocs.get(f.id), 'empresa', 'empresas'), extra: (f) => [f.representante_legal, f.municipio?.nombre] },
        loc: { filas: estado.locs, sel: l, de: o ? ` de ${o.codigo}` : '', nuevo: editable && !!o, boton: 'Nueva localidad', vacio: o ? 'Esta organización todavía no tiene localidades.' : 'Elige una organización.',
          titulo: (f) => `${f.codigo} · ${f.nombre_comercial}`, dato: (f) => plural(estado.nSucs.get(f.id), 'sucursal', 'sucursales'), extra: (f) => [f.razon_social, f.nit && `NIT ${f.nit}`, f.siglas, f.municipio?.nombre] },
        suc: { filas: estado.sucs, sel: estado.suc, de: l ? ` de ${l.codigo}` : '', nuevo: editable && !!l && !estado.faltaSuc, boton: 'Nueva sucursal', vacio: estado.faltaSuc || (l ? 'Esta empresa todavía no tiene sucursales.' : 'Elige una localidad.'),
          titulo: (f) => `${f.codigo} · ${f.nombre}`, dato: (f) => TIPOS_SUC[f.tipo] || f.tipo, extra: (f) => [f.encargado_nombre, f.municipio?.nombre] }
      }[k];
      const buscando = estado.buscar[k] != null;
      caja.innerHTML = `
        <div class="md3-tit"><i>${caja.dataset.n}</i>${buscando
          ? `<input type="search" data-buscar="${k}" value="${esc(estado.buscar[k])}" placeholder="Buscar…" aria-label="Buscar en ${NIVELES[k].toLowerCase()}">`
          : `<h3><span>${NIVELES[k]}</span>${esc(cfg.de)} <small>${cfg.filas.length}</small></h3>`}
          ${cfg.filas.length > 4 || buscando ? `<button type="button" class="md3-bt" data-lupa="${k}" title="${buscando ? 'Cerrar la búsqueda' : 'Buscar'}" aria-label="${buscando ? 'Cerrar la búsqueda' : 'Buscar'}"><i class="ti ${buscando ? 'ti-x' : 'ti-search'}" aria-hidden="true"></i></button>` : ''}
          ${cfg.nuevo ? `<button type="button" class="md3-bt nueva" data-accion="nueva-${k}" title="${cfg.boton}" aria-label="${cfg.boton}"><i class="ti ti-plus" aria-hidden="true"></i> <span>Nueva</span></button>` : ''}</div>
        <ul>${cfg.filas.map((f) => {
          const t = cfg.titulo(f), x = cfg.extra(f).filter(Boolean).join(' · '), act = cfg.sel && cfg.sel.id === f.id;
          return `<li class="${act ? 'actual' : ''} ${f.activo ? '' : 'inactivo'}" data-${k}="${f.id}" tabindex="${act ? 0 : -1}" ${act ? 'aria-current="true"' : ''} title="${esc([t, x].filter(Boolean).join('\n'))}" data-texto="${esc(`${t} ${x}`.toLowerCase())}"><b>${esc(t)}</b><small>${f.activo ? esc(cfg.dato(f)) : 'Inactiva'}</small></li>`;
        }).join('') || `<li class="md3-nada">${esc(cfg.vacio)}</li>`}</ul>`;
      filtrarLista(k);
      const nueva = caja.querySelector('ul'), actual = nueva.querySelector('.actual');
      nueva.scrollTop = alto;
      if (actual) {
        const arriba = actual.offsetTop - nueva.offsetTop;
        if (arriba < nueva.scrollTop || arriba + actual.offsetHeight > nueva.scrollTop + nueva.clientHeight) nueva.scrollTop = arriba - 4;
        if (conFoco) actual.focus({ preventScroll: true });
      }
    }
    function filtrarLista(k) {
      const q = (estado.buscar[k] || '').trim().toLowerCase();
      lado[k].querySelectorAll('li[data-texto]').forEach((li) => { li.hidden = !!q && !li.dataset.texto.includes(q); });
    }
    // Cuántas empresas tiene cada organización y cuántas sucursales cada empresa (para las listas).
    async function contar() {
      const cuenta = (filas, campo) => (filas || []).reduce((m, x) => m.set(x[campo], (m.get(x[campo]) || 0) + 1), new Map());
      const [a, b] = await Promise.all([
        window.UI.todo(sb.from('localidades').select('id, organizacion_id').order('id')),
        window.UI.todo(sb.from('sucursales').select('id, localidad_id').order('id'))
      ]);
      estado.nLocs = cuenta(a.data, 'organizacion_id');
      estado.nSucs = cuenta(b.data, 'localidad_id');
      pintarLado('org'); pintarLado('loc');
    }

    // ---------- Organizaciones ----------
    async function cargarOrgs(seleccion) {
      const { data, error } = await sb.from('organizaciones').select(EMBEBIDO).order('codigo');
      if (error) { ficha.org.innerHTML = vacia('ti-alert-triangle', error.message); return; }
      // Solo el Super Administrador Global ve todas las organizaciones; los demás, únicamente la suya.
      const yo = window.FIN.perfil();
      estado.orgs = window.FIN.esGlobal() ? data : data.filter((x) => x.id === yo?.organizacion_id);
      const previo = seleccion || (estado.org && estado.org.id);
      estado.org = estado.orgs.find((x) => x.id === previo) || estado.orgs[0] || null;
      pintarOrgs();
      contar();
      await cargarLocs();
    }

    function pintarOrgs() {
      pintarLado('org');
      const o = estado.org;
      ficha.org.innerHTML = o ? `
        ${cabecera(o, `${o.codigo} · ${esc(o.nombre)}`, 'org')}
        <div class="md3-cuerpo"><div class="md3-g">
          ${d('Representante legal', esc(o.representante_legal), 2)}
          ${d('Teléfonos', esc(o.telefonos))}
          ${d('Correos', esc(o.correos), 2)}
          ${d('Org. anterior', esc(o.organizacion_anterior))}
          ${d('Dirección', esc(o.direccion), 3)}
          ${d('País', o.pais && esc(o.pais.nombre))}
          ${d('Departamento', o.departamento && esc(o.departamento.nombre))}
          ${d('Municipio', o.municipio && esc(o.municipio.nombre))}
        </div>${imagenes(o)}</div>` : vacia('ti-building', 'Elige o crea una organización.');
    }

    function formOrg(fila) {
      const valores = fila
        ? { ...fila, logo: urlImagen(fila.logo_ruta), eslogan: urlImagen(fila.eslogan_ruta) }
        : { activo: true, pais_id: (estado.orgs[0] || {}).pais_id };
      formulario({
        titulo: fila ? `Modificar organización · ${fila.codigo}` : 'Nueva organización',
        subtitulo: fila ? fila.nombre : 'Grupo de empresas que comparten usuarios y catálogos',
        columnas: 6,
        ancho: true,
        valores,
        campos: [
          { nombre: 'activo', etiqueta: 'Activa', tipo: 'casilla', enCabecera: true },
          { seccion: 'Identificación', icono: 'ti-id' },
          { nombre: 'nombre', etiqueta: 'Organización', requerido: true, ancho: 6 },
          { nombre: 'representante_legal', etiqueta: 'Representante legal', ancho: 4 },
          { nombre: 'organizacion_anterior', etiqueta: 'Organización anterior', placeholder: 'Código de migración', ancho: 2 },
          { seccion: 'Contacto', icono: 'ti-address-book' },
          { nombre: 'telefonos', etiqueta: 'Teléfonos', placeholder: '2219-3093', ancho: 2 },
          { nombre: 'correos', etiqueta: 'Correos', placeholder: 'contacto@empresa.com', ancho: 4 },
          { seccion: 'Ubicación', icono: 'ti-map-pin' },
          ...camposUbicacion.map((c) => ({ ...c, ancho: 2 })),
          { nombre: 'direccion', etiqueta: 'Dirección', tipo: 'area', ancho: 6 },
          { seccion: 'Imagen', icono: 'ti-photo', nota: 'Las localidades sin imagen propia usan estas.' },
          { nombre: 'logo', etiqueta: 'Logo', tipo: 'imagen', ancho: 3 },
          { nombre: 'eslogan', etiqueta: 'Eslogan', tipo: 'imagen', ancho: 3 }
        ],
        alPreparar: (form) => { enFicha(form, { nombre: 'nombre', icono: 'ti-building' }); return cascadaUbicacion(form, valores).then(() => form.revisarNit?.()); },
        alGuardar: async (d) => {
          const imagenes = { logo: d.logo, eslogan: d.eslogan };
          delete d.logo;
          delete d.eslogan;
          const r = fila ? await sb.from('organizaciones').update(d).eq('id', fila.id).select('id').single()
                         : await sb.from('organizaciones').insert(d).select('id').single();
          if (r.error) throw r.error;
          // Los datos ya quedaron guardados: si falla una imagen se avisa, sin dejar el formulario abierto.
          let fallo = null;
          try { await guardarImagenes(sb, r.data.id, fila, imagenes); } catch (err) { fallo = err; }
          window.FIN.aviso(fallo ? `Organización guardada, pero ${fallo.message.charAt(0).toLowerCase()}${fallo.message.slice(1)}` : 'Organización guardada');
          if (!fila) estado.loc = null;
          await cargarOrgs(r.data.id);
        }
      });
    }

    // ---------- Localidades ----------
    async function cargarLocs(seleccion) {
      if (!estado.org) { estado.locs = []; estado.loc = null; pintarLocs(); return cargarSucs(); }
      const o = estado.org;
      const { data, error } = await sb.from('localidades').select(EMBEBIDO).eq('organizacion_id', o.id).order('correlativo');
      if (estado.org !== o) return;   // se eligió otra organización mientras cargaba
      if (error) { ficha.loc.innerHTML = vacia('ti-alert-triangle', error.message); return; }
      estado.locs = data;
      const previo = seleccion || (estado.loc && estado.loc.id);
      estado.loc = data.find((x) => x.id === previo) || data[0] || null;
      pintarLocs();
      await cargarSucs();
    }

    function pintarLocs() {
      pintarLado('loc');
      const l = estado.loc, o = estado.org;
      ficha.loc.innerHTML = l ? `
        ${cabecera(l, `${esc(l.codigo)} · ${esc(l.nombre_comercial)}`, 'loc')}
        <div class="md3-cuerpo"><div class="md3-g">
          ${d('Razón social', esc(l.razon_social), 2)}
          ${d('NIT', esc(l.nit))}
          ${d('Siglas', esc(l.siglas || ''))}
          ${d('Tipo de venta', esc(VENTA[l.tipo_venta] || ''))}
          ${d('Emp. anterior', esc(l.empresa_anterior))}
          ${d('Correos', esc(l.correos), 3)}
          ${d('Teléfonos', esc(l.telefonos), 3)}
          ${d('Dirección', esc(l.direccion), 3)}
          ${d('País', l.pais && esc(l.pais.nombre))}
          ${d('Departamento', l.departamento && esc(l.departamento.nombre))}
          ${d('Municipio', l.municipio && esc(l.municipio.nombre))}
        </div>${imagenes(l, o)}</div>` : vacia('ti-building-store', o ? 'Esta organización todavía no tiene localidades.' : 'Elige una organización para ver sus localidades.',
          o && editable ? '<button type="button" class="boton primario-sm" data-accion="nueva-loc">+ Localidad</button>' : '');
    }

    // Ubicación y radio para el marcaje de los empleados (script 673).
    function revisarUbicacion(d) {
      if ((d.latitud == null) !== (d.longitud == null)) throw new Error('Escribe la latitud y la longitud, o deja las dos vacías.');
      if (Math.abs(d.latitud || 0) > 90 || Math.abs(d.longitud || 0) > 180) throw new Error('Revisa las coordenadas: la latitud va de -90 a 90 y la longitud de -180 a 180.');
      d.radio_marcaje_m = d.radio_marcaje_m == null ? 100 : Math.round(d.radio_marcaje_m);
      if (d.radio_marcaje_m < 20 || d.radio_marcaje_m > 5000) throw new Error('El radio de marcaje va de 20 a 5,000 metros.');
    }
    function formLoc(fila) {
      const o = estado.org;
      const valores = fila ? { ...fila, logo: urlImagen(fila.logo_ruta), eslogan: urlImagen(fila.eslogan_ruta) }
        : { activo: true, pais_id: o.pais_id, departamento_id: o.departamento_id, municipio_id: o.municipio_id };
      formulario({
        titulo: fila ? `Modificar localidad · ${fila.codigo}` : 'Nueva localidad',
        subtitulo: `${o.codigo} · ${o.nombre}`,
        columnas: 6,
        ancho: true,
        valores,
        campos: [
          { nombre: 'activo', etiqueta: 'Activa', tipo: 'casilla', enCabecera: true },
          { seccion: 'Identificación', icono: 'ti-id' },
          { nombre: 'nombre_comercial', etiqueta: 'Nombre comercial', requerido: true, ancho: 4 },
          { nombre: 'siglas', etiqueta: 'Siglas', placeholder: 'MSA', ancho: 2 },
          { nombre: 'razon_social', etiqueta: 'Razón social', ancho: 6 },
          { nombre: 'nit', etiqueta: 'NIT', placeholder: '1234567-8', ancho: 2 },
          { nombre: 'tipo_venta', etiqueta: 'Venta de productos', tipo: 'select', vacio: 'Sin definir', opciones: Object.entries(VENTA).map(([valor, texto]) => ({ valor, texto })), ancho: 2 },
          { nombre: 'empresa_anterior', etiqueta: 'Empresa anterior', placeholder: 'Código de migración', ancho: 2 },
          { seccion: 'Contacto', icono: 'ti-address-book' },
          { nombre: 'telefonos', etiqueta: 'Teléfonos', placeholder: '2222-3333', ancho: 2 },
          { nombre: 'correos', etiqueta: 'Correos', placeholder: 'contabilidad@empresa.com', ancho: 4 },
          { seccion: 'Ubicación', icono: 'ti-map-pin' },
          ...camposUbicacion.map((c) => ({ ...c, ancho: 2 })),
          { nombre: 'direccion', etiqueta: 'Dirección', tipo: 'area', ancho: 6 },
          { nombre: 'latitud', etiqueta: 'Latitud', tipo: 'numero', paso: 'any', placeholder: '14.6349', ancho: 2 },
          { nombre: 'longitud', etiqueta: 'Longitud', tipo: 'numero', paso: 'any', placeholder: '-90.5069', ancho: 2 },
          { nombre: 'radio_marcaje_m', etiqueta: 'Radio de marcaje (m)', tipo: 'numero', paso: '1', placeholder: '100', ancho: 2 },
          { seccion: 'Imagen', icono: 'ti-photo', nota: 'Si la localidad no tiene, se usa la de la organización.' },
          { nombre: 'logo', etiqueta: 'Logo', tipo: 'imagen', ancho: 3 },
          { nombre: 'eslogan', etiqueta: 'Eslogan', tipo: 'imagen', ancho: 3 }
        ],
        alPreparar: (form) => { enFicha(form, { nombre: 'nombre_comercial', icono: 'ti-building-store', hereda: o }); return cascadaUbicacion(form, valores).then(() => form.revisarNit?.()); },
        alGuardar: async (d) => {
          const imagenes = { logo: d.logo, eslogan: d.eslogan };
          delete d.logo;
          delete d.eslogan;
          revisarUbicacion(d);
          d.organizacion_id = o.id;
          d.tipo_venta = d.tipo_venta || null;
          if ('siglas' in d) d.siglas = (d.siglas || '').trim().toUpperCase() || null;
          const guardarLoc = (x) => fila ? sb.from('localidades').update(x).eq('id', fila.id).select('id').single() : sb.from('localidades').insert(x).select('id').single();
          let r = await guardarLoc(d);
          // Sin el script 117 la localidad aún no tiene siglas: se guarda sin ellas.
          if (r.error && /siglas/.test(r.error.message || '')) { delete d.siglas; r = await guardarLoc(d); }
          if (r.error) throw r.error;
          let fallo = null;
          try { await guardarImagenes(sb, r.data.id, fila, imagenes, 'localidades', `${o.id}/localidad-${r.data.id}`); } catch (err) { fallo = err; }
          window.FIN.aviso(fallo ? `Localidad guardada, pero ${fallo.message.charAt(0).toLowerCase()}${fallo.message.slice(1)}` : 'Localidad guardada');
          contar();
          await cargarLocs(r.data.id);
        }
      });
    }

    // ---------- Sucursales (script 601) ----------
    async function cargarSucs(seleccion) {
      const l = estado.loc;
      estado.sucs = []; estado.faltaSuc = '';
      if (!l) { estado.suc = null; pintarSuc(); return; }
      const { data, error } = await sb.from('sucursales').select(EMBEBIDO_SUC).eq('localidad_id', l.id).order('numero');
      if (estado.loc !== l) return;   // se eligió otra empresa mientras cargaba
      if (error) { estado.suc = null; estado.faltaSuc = /sucursales/.test(error.message) ? 'Falta ejecutar en Supabase el script 601_sucursales.sql.' : error.message; pintarSuc(); return; }
      estado.sucs = data || [];
      const previo = seleccion || (estado.suc && estado.suc.id);
      estado.suc = estado.sucs.find((x) => x.id === previo) || estado.sucs[0] || null;
      pintarSuc();
    }

    function pintarSuc() {
      pintarLado('suc');
      const s = estado.suc, l = estado.loc;
      if (!s) {
        ficha.suc.innerHTML = vacia('ti-map-pin', estado.faltaSuc || (l ? `${l.nombre_comercial} todavía no tiene sucursales.` : 'Elige una localidad para ver sus sucursales.'),
          l && editable && !estado.faltaSuc ? '<button type="button" class="boton primario-sm" data-accion="nueva-suc">+ Sucursal</button>' : '');
        return;
      }
      const bloque = (icono, titulo, col, html) => `<section><h4><i class="ti ${icono}" aria-hidden="true"></i> <span>${titulo}</span></h4><div class="md3-g" style="--c:${col}">${html}</div></section>`;
      const vencida = s.licencia_vence && s.licencia_vence < hoy();
      const coord = s.latitud != null && s.longitud != null ? `${Number(s.latitud)},${Number(s.longitud)}` : '';
      const cat = (x) => x ? `${esc(String(x.codigo))} · ${esc(x.nombre)}` : '';
      ficha.suc.innerHTML = `
        ${cabecera(s, `${esc(s.codigo)} · ${esc(s.nombre)}`, 'suc')}
        <div class="md3-bloques">
          ${bloque('ti-certificate', 'Identificación y SAT', 5, [
            d('Tipo', esc(TIPOS_SUC[s.tipo] || s.tipo)), d('Emite FEL', s.emite_fel ? 'Sí' : 'No'), d('Apertura', dia(s.fecha_apertura)), d('Establecimiento SAT', cat(s.establecimiento), 2),
            d('Patente reg.', esc(s.patente_registro)), d('Folio', esc(s.patente_folio)), d('Libro', esc(s.patente_libro)), d('Licencia sanitaria', esc(s.licencia_sanitaria), 2),
            d('Nombre en la SAT', esc(s.nombre_sat), 2), d('Actividad económica', esc(s.actividad_economica), 2), d(vencida ? 'Venció' : 'Vence', s.licencia_vence ? `<em class="${vencida ? 'md3-rojo' : ''}">${dia(s.licencia_vence)}</em>` : '')].join(''))}
          ${bloque('ti-user', 'Encargado', 5, [
            d('Nombre', esc(s.encargado_nombre), 5), d('Puesto', esc(s.encargado_puesto), 3), d('DPI', s.encargado_dpi ? esc(s.encargado_dpi.replace(/^(\d{4})(\d{5})(\d{4})$/, '$1 $2 $3')) : '', 2),
            d('Teléfono', esc(s.encargado_telefono), 2), d('Correo', esc(s.encargado_correo), 3)].join(''))}
          ${bloque('ti-map-pin', 'Contacto y ubicación', 5, [
            d('Teléfonos', esc(s.telefonos)), d('WhatsApp', esc(s.whatsapp)), d('Correo', esc(s.correos), 2), d('Código postal', esc(s.codigo_postal)),
            d('Dirección', esc(s.direccion), 3), d('Zona', s.zona != null ? String(s.zona) : ''),
            d('Mapa', coord ? `<a href="https://www.google.com/maps?q=${coord}" target="_blank" rel="noopener noreferrer" title="${coord.replace(',', ', ')}"><span>Abrir</span> <i class="ti ti-external-link" aria-hidden="true"></i></a>` : ''),
            d('Municipio', s.municipio && esc(s.municipio.nombre)), d('Departamento', s.departamento && esc(s.departamento.nombre)), d('País', s.pais && esc(s.pais.nombre)), d('Referencia', esc(s.referencia), 2)].join(''))}
          ${bloque('ti-clock', 'Operación', 2, [
            d('Horario', esc(s.horario), 2), d('Centro de costo', cat(s.centro)), d('Bodega', cat(s.bodega)), d('N.º en transacciones y SAT', String(s.numero), 2)].join(''))}
        </div>`;
    }

    // La sucursal se captura en su franja, no en una ventana: el formulario se coloca ahí, ordenado en los mismos
    // bloques de la ficha, y mientras está abierto ocupa el lugar de la lista y la ficha.
    function enFranja(form) {
      const caja = form.parentElement;
      caja.className = 'md3-edicion';
      form.setAttribute('role', 'form');
      form.removeAttribute('aria-modal');
      const cab = form.querySelector('.modal-cab'), pie = form.querySelector('.modal-pie'), cuerpo = form.querySelector('.modal-cuerpo');
      cab.querySelector('.icono-boton').remove();
      cab.querySelector('.modal-titulo').after(form.querySelector('.modal-error'));
      cab.append(...pie.children);
      pie.remove();
      let bloque = null;
      [...cuerpo.children].forEach((x) => {
        if (x.classList.contains('modal-seccion')) { bloque = document.createElement('section'); cuerpo.append(bloque); }
        if (bloque) bloque.append(x);
      });
      form.addEventListener('input', () => { caja.dataset.tocado = '1'; });
      cont.querySelector('#panel-suc').append(caja);
      caja.scrollIntoView({ block: 'nearest' });
    }
    // Antes de cambiar de registro: si hay una sucursal a medio escribir, pregunta si se descarta.
    function salirEdicion() {
      const caja = cont.querySelector('.md3-edicion');
      if (!caja) return true;
      if (caja.dataset.tocado && !window.confirm('Hay cambios sin guardar en la sucursal. ¿Descartarlos?')) return false;
      caja.remove();
      return true;
    }
    async function formSuc(fila) {
      const l = estado.loc;
      if (!l || !salirEdicion()) return;
      // Catálogos de la empresa: establecimientos de la SAT, bodegas y centros de costo de su catálogo vigente.
      const [es, bo, cv] = await Promise.all([
        sb.from('sat_establecimientos').select('id, codigo, nombre, activo').eq('localidad_id', l.id).order('codigo'),
        sb.from('bodegas').select('id, codigo, nombre').eq('localidad_id', l.id).order('codigo'),
        sb.from('catalogos_centros').select('id').eq('localidad_id', l.id).eq('activo', true).order('version', { ascending: false }).limit(1)
      ]);
      const ce = cv.data?.[0] ? await window.UI.todo(sb.from('centros_costo').select('id, codigo, nombre, centro_mayor_id, vigente').eq('catalogo_id', cv.data[0].id).order('codigo').order('id')) : { data: [] };
      const padres = new Set((ce.data || []).map((c) => c.centro_mayor_id).filter(Boolean));
      // Lo que ya tenía asignado se conserva en la lista aunque hoy esté inactivo.
      const op = (lista, actual) => {
        const r = (lista || []).map((x) => ({ valor: x.id, texto: `${x.codigo} · ${x.nombre}` }));
        if (actual && !r.some((x) => x.valor === actual.id)) r.unshift({ valor: actual.id, texto: `${actual.codigo} · ${actual.nombre}` });
        return r;
      };
      if (estado.loc !== l) return;   // se eligió otra empresa mientras cargaba
      const siguiente = Math.max(0, ...estado.sucs.map((x) => x.numero)) + 1;
      const valores = fila ? { ...fila }
        : { activo: true, numero: siguiente, tipo: estado.sucs.length ? 'SUCURSAL' : 'CASA MATRIZ', emite_fel: 'S', pais_id: l.pais_id, departamento_id: l.departamento_id, municipio_id: l.municipio_id };
      if (fila) valores.emite_fel = fila.emite_fel ? 'S' : 'N';
      formulario({
        titulo: fila ? `Modificar sucursal · ${fila.codigo}` : 'Nueva sucursal',
        subtitulo: `${l.codigo} · ${l.nombre_comercial}`,
        columnas: 12,
        ancho: true,
        valores,
        campos: [
          { nombre: 'activo', etiqueta: 'Activa', tipo: 'casilla', enCabecera: true },
          { seccion: 'Identificación y SAT', icono: 'ti-certificate', nota: 'El número es el mismo que se escribe en las transacciones contables y en las cargas SAT.' },
          { nombre: 'numero', etiqueta: 'N.º', tipo: 'numero', requerido: true, paso: '1', ancho: 1 },
          { nombre: 'nombre', etiqueta: 'Nombre de la sucursal', requerido: true, max: 120, ancho: 5 },
          { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', requerido: true, opciones: Object.entries(TIPOS_SUC).map(([valor, texto]) => ({ valor, texto })), ancho: 3 },
          { nombre: 'fecha_apertura', etiqueta: 'Fecha de apertura', tipo: 'fecha', ancho: 3 },
          { nombre: 'establecimiento_id', etiqueta: 'Establecimiento SAT', tipo: 'select-numero', vacio: es.data?.length ? 'Sin definir' : 'Sin establecimientos', opciones: op((es.data || []).filter((x) => x.activo), fila?.establecimiento), ancho: 4 },
          { nombre: 'emite_fel', etiqueta: 'Emite FEL', tipo: 'select', requerido: true, opciones: [{ valor: 'S', texto: 'Sí' }, { valor: 'N', texto: 'No' }], ancho: 2 },
          { nombre: 'patente_registro', etiqueta: 'Patente · registro', max: 20, ancho: 2 },
          { nombre: 'patente_folio', etiqueta: 'Folio', max: 20, ancho: 2 },
          { nombre: 'patente_libro', etiqueta: 'Libro', max: 20, ancho: 2 },
          { nombre: 'nombre_sat', etiqueta: 'Nombre en la SAT', max: 150, ancho: 3 },
          { nombre: 'actividad_economica', etiqueta: 'Actividad económica', max: 200, ancho: 3 },
          { nombre: 'licencia_sanitaria', etiqueta: 'Licencia sanitaria', max: 40, ancho: 3 },
          { nombre: 'licencia_vence', etiqueta: 'Vence', tipo: 'fecha', ancho: 3 },
          { seccion: 'Encargado', icono: 'ti-user' },
          { nombre: 'encargado_nombre', etiqueta: 'Nombre', max: 120, ancho: 7 },
          { nombre: 'encargado_puesto', etiqueta: 'Puesto', max: 80, ancho: 5 },
          { nombre: 'encargado_dpi', etiqueta: 'DPI', placeholder: '13 dígitos', max: 20, ancho: 6 },
          { nombre: 'encargado_telefono', etiqueta: 'Teléfono', max: 40, ancho: 6 },
          { nombre: 'encargado_correo', etiqueta: 'Correo', max: 120, ancho: 12 },
          { seccion: 'Contacto y ubicación', icono: 'ti-map-pin' },
          { nombre: 'telefonos', etiqueta: 'Teléfonos', placeholder: '2222-3333', max: 80, ancho: 3 },
          { nombre: 'whatsapp', etiqueta: 'WhatsApp', max: 40, ancho: 3 },
          { nombre: 'correos', etiqueta: 'Correo', placeholder: 'sucursal@empresa.com', max: 200, ancho: 6 },
          ...camposUbicacion.map((c) => ({ ...c, ancho: 3 })),
          { nombre: 'zona', etiqueta: 'Zona', tipo: 'numero', paso: '1', ancho: 1 },
          { nombre: 'codigo_postal', etiqueta: 'Código postal', max: 10, ancho: 2 },
          { nombre: 'direccion', etiqueta: 'Dirección', max: 250, ancho: 5 },
          { nombre: 'referencia', etiqueta: 'Referencia', max: 200, ancho: 3 },
          { nombre: 'latitud', etiqueta: 'Latitud', tipo: 'numero', paso: 'any', placeholder: '14.6349', ancho: 2 },
          { nombre: 'longitud', etiqueta: 'Longitud', tipo: 'numero', paso: 'any', placeholder: '-90.5069', ancho: 2 },
          { nombre: 'radio_marcaje_m', etiqueta: 'Radio de marcaje (m)', tipo: 'numero', paso: '1', placeholder: '100', ancho: 2 },
          { seccion: 'Operación', icono: 'ti-clock' },
          { nombre: 'horario', etiqueta: 'Horario de atención', placeholder: 'Lun a vie 8:00–17:00 · Sáb 8:00–12:00', max: 200, ancho: 12 },
          { nombre: 'centro_costo_id', etiqueta: 'Centro de costo', tipo: 'select-numero', vacio: 'Sin definir', opciones: op((ce.data || []).filter((c) => c.vigente && !padres.has(c.id)), fila?.centro), ancho: 12 },
          { nombre: 'bodega_id', etiqueta: 'Bodega', tipo: 'select-numero', vacio: 'Sin definir', opciones: op(bo.data, fila?.bodega), ancho: 12 }
        ],
        alPreparar: (form) => { enFranja(form); return cascadaUbicacion(form, valores); },
        alGuardar: async (d) => {
          d.emite_fel = d.emite_fel === 'S';
          if (d.encargado_dpi) {
            d.encargado_dpi = d.encargado_dpi.replace(/[\s-]/g, '');
            if (!/^\d{13}$/.test(d.encargado_dpi)) throw new Error('El DPI del encargado debe tener 13 dígitos.');
          }
          if (!Number.isInteger(d.numero) || d.numero < 1) throw new Error('El número de sucursal debe ser un entero mayor que cero.');
          if (d.zona != null && (!Number.isInteger(d.zona) || d.zona < 0 || d.zona > 99)) throw new Error('La zona debe ser un número entre 0 y 99.');
          revisarUbicacion(d);
          if (d.nombre_sat == null && !(fila && 'nombre_sat' in fila)) delete d.nombre_sat;   // sin el script 602 la columna no existe
          const r = fila ? await sb.from('sucursales').update(d).eq('id', fila.id).select('id').single()
                         : await sb.from('sucursales').insert({ ...d, organizacion_id: l.organizacion_id, localidad_id: l.id }).select('id').single();
          if (r.error) {
            if (/sucursales_numero_key/.test(r.error.message)) throw new Error(`Ya existe la sucursal ${d.numero} en esta empresa.`);
            if (/sucursales_una_matriz/.test(r.error.message)) throw new Error('La empresa ya tiene una casa matriz activa.');
            if (/nombre_sat/.test(r.error.message)) throw new Error('Falta ejecutar en Supabase el script 602 (nombre de la sucursal en la SAT).');
            throw r.error;
          }
          window.FIN.aviso('Sucursal guardada');
          contar();
          await cargarSucs(r.data.id);
        }
      });
    }

    // ---------- Eventos ----------
    cont.addEventListener('click', async (e) => {
      const accion = e.target.closest('[data-accion]');
      if (accion) {
        const a = accion.dataset.accion;
        if (!salirEdicion()) return;
        if (a === 'nueva-org') formOrg();
        if (a === 'org-modificar') formOrg(estado.org);
        if (a === 'org-actualizar') { await cargarOrgs(); window.FIN.aviso('Datos actualizados'); }
        if (a === 'nueva-loc') formLoc();
        if (a === 'loc-modificar') formLoc(estado.loc);
        if (a === 'loc-actualizar') { await cargarLocs(); window.FIN.aviso('Datos actualizados'); }
        if (a === 'nueva-suc') formSuc();
        if (a === 'suc-modificar') formSuc(estado.suc);
        if (a === 'suc-actualizar') { await cargarSucs(); window.FIN.aviso('Datos actualizados'); }
        return;
      }
      const lupa = e.target.closest('[data-lupa]');
      if (lupa) {
        const k = lupa.dataset.lupa;
        estado.buscar[k] = estado.buscar[k] == null ? '' : null;
        pintarLado(k);
        lado[k].querySelector('[data-buscar]')?.focus();
        return;
      }
      elegir(e.target.closest('.md3-lado li[data-texto]'));
    });

    // Al elegir un registro se actualizan los niveles que dependen de él.
    function elegir(li) {
      if (!li) return;
      if (li.dataset.org) {
        const f = estado.orgs.find((x) => String(x.id) === li.dataset.org);
        if (!f || f === estado.org || !salirEdicion()) return;
        Object.assign(estado, { org: f, locs: [], loc: null, sucs: [], suc: null });
        estado.buscar.loc = estado.buscar.suc = null;
        pintarOrgs();
        cargando('loc', 'suc');
        return cargarLocs();
      }
      if (li.dataset.loc) {
        const f = estado.locs.find((x) => String(x.id) === li.dataset.loc);
        if (!f || f === estado.loc || !salirEdicion()) return;
        Object.assign(estado, { loc: f, sucs: [], suc: null });
        estado.buscar.suc = null;
        pintarLocs();
        cargando('suc');
        return cargarSucs();
      }
      const f = estado.sucs.find((x) => String(x.id) === li.dataset.suc);
      if (f && f !== estado.suc) { estado.suc = f; pintarSuc(); }
    }

    // Doble clic: modificar. Teclado en las listas: flechas para moverse, Enter para elegir.
    cont.addEventListener('dblclick', (e) => {
      const li = e.target.closest('.md3-lado li[data-texto]');
      if (!li || !editable) return;
      if (li.dataset.org) formOrg(estado.org); else if (li.dataset.loc) formLoc(estado.loc); else formSuc(estado.suc);
    });
    cont.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && e.target.matches('[data-buscar]')) { const k = e.target.dataset.buscar; estado.buscar[k] = null; return pintarLado(k); }
      const li = e.target.closest('.md3-lado li[data-texto]');
      if (!li) return;
      if (e.key === 'Enter') return elegir(li);
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const visibles = [...li.parentElement.querySelectorAll('li[data-texto]')].filter((x) => !x.hidden);
      visibles[visibles.indexOf(li) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    });

    cont.addEventListener('input', (e) => {
      const k = e.target.dataset.buscar;
      if (!k) return;
      estado.buscar[k] = e.target.value;
      filtrarLista(k);
    });

    cargarOrgs();
  };
})();
