// Catálogo común Organizaciones: organizaciones, sus localidades (empresas) y las sucursales de cada una, con detalle y auditoría.
(function () {
  const { esc, bandera, auditoria, formulario, cascadaUbicacion } = window.UI;
  // Qué vende la localidad (empresa): define controles como lote, vencimiento y registro sanitario.
  const VENTA = { MEDICAMENTOS: 'Medicamentos', PERECEDEROS: 'Productos perecederos', 'NO PERECEDEROS': 'Productos no perecederos' };

  const EMBEBIDO = '*, pais:paises(nombre, iso2), departamento:departamentos(nombre), municipio:municipios(nombre)';

  const EMBEBIDO_SUC = `${EMBEBIDO}, establecimiento:sat_establecimientos(id, codigo, nombre), centro:centros_costo(id, codigo, nombre), bodega:bodegas(id, codigo, nombre)`;
  const TIPOS_SUC = { 'CASA MATRIZ': 'Casa matriz', SUCURSAL: 'Sucursal', BODEGA: 'Bodega', 'PUNTO DE VENTA': 'Punto de venta', OFICINA: 'Oficina' };
  const dia = (f) => f ? String(f).slice(0, 10).split('-').reverse().join('/') : '';
  const hoy = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  const dato = (etiqueta, valor, completo) =>
    `<div class="dato${completo ? ' completo' : ''}"><span>${esc(etiqueta)}</span><b>${valor || '—'}</b></div>`;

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

  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS.organizaciones = function (cont) {
    const sb = window.FIN.sb;
    const editable = window.FIN.puedeEditarCatalogos();
    const estado = { orgs: [], org: null, locs: [], loc: null, sucs: [], suc: null, faltaSuc: '', centro: 'loc', buscar: {} };

    // Tres columnas (opción A): a la izquierda las listas Organización → Localidad → Sucursal; al centro el detalle de
    // la localidad (o de la organización, si fue lo último que se eligió) y a la derecha la sucursal elegida.
    // Ocupan el alto de la ventana.
    cont.innerHTML = '<div class="og-a og-tres"><section class="panel og-col og-listas" id="p-lista"></section><section class="panel og-col" id="p-centro"></section><section class="panel og-col og-suc" id="p-suc"></section></div>';
    const pLista = cont.querySelector('#p-lista');
    const pCentro = cont.querySelector('#p-centro');
    const pSuc = cont.querySelector('#p-suc');
    const rejilla = cont.querySelector('.og-a');
    const ajustar = () => {
      if (!rejilla.isConnected) { window.removeEventListener('resize', ajustar); return; }
      let alto = Math.max(520, window.innerHeight - rejilla.getBoundingClientRect().top - 18);
      rejilla.style.height = `${alto}px`;
      // Si el relleno inferior de la página aún deja desplazamiento, se descuenta.
      const sobra = document.scrollingElement.scrollHeight - window.innerHeight;
      if (sobra > 0 && alto - sobra >= 520) { alto -= sobra; rejilla.style.height = `${alto}px`; }
    };
    window.addEventListener('resize', ajustar);
    requestAnimationFrame(ajustar);

    const logoDe = (ruta, icono) => imagen(ruta, 'logo-mini') || `<span class="logo-mini vacio-logo"><i class="ti ${icono}" aria-hidden="true"></i></span>`;
    const imagenes = (fila, heredar) => `
      <div class="imagenes-org">
        ${IMAGENES.map((im) => `
          <figure class="imagen-org">
            <figcaption>${im.etiqueta}</figcaption>
            <div class="imagen-marco">${imagen(fila[im.columna], '') || (heredar && heredar[im.columna]
              ? `${imagen(heredar[im.columna], 'imagen-heredada')}<span class="imagen-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Se usa el de la organización</span>`
              : `<span class="sin-imagen"><i class="ti ti-photo" aria-hidden="true"></i> Sin ${im.etiqueta.toLowerCase()}</span>`)}</div>
          </figure>`).join('')}
      </div>`;

    // Columna izquierda: organizaciones y localidades de la organización elegida.
    function pintarLista() {
      const o = estado.org, l = estado.loc, s = estado.suc;
      const fila = (tipo, f, act, titulo, sub, logo, marca = '') => `
        <li class="og-item ${act ? 'actual' : ''} ${f.activo ? '' : 'inactivo'}" data-${tipo}="${f.id}" tabindex="0" data-texto="${esc(`${titulo} ${sub}`.toLowerCase())}">
          ${logo}<span class="og-txt"><b>${titulo}</b><small>${sub}</small></span>
          ${f.activo ? marca : '<span class="og-inactivo">Inactiva</span>'}
          ${editable ? `<button type="button" class="og-editar" data-editar-${tipo}="${f.id}" title="Modificar" aria-label="Modificar"><i class="ti ti-pencil" aria-hidden="true"></i></button>` : ''}
        </li>`;
      pLista.innerHTML = `
        <div class="og-bloque og-b-orgs">
          <div class="panel-cab"><h2>Organizaciones <small>${estado.orgs.length}</small></h2>${editable && window.FIN.esGlobal() ? '<button type="button" class="boton primario-sm" data-accion="nueva-org">+ Organización</button>' : ''}</div>
          ${estado.orgs.length > 6 ? `<input type="search" class="buscar" data-buscar="orgs" placeholder="Buscar organización" value="${esc(estado.buscar.orgs || '')}">` : ''}
          <ul class="og-ul" data-lista="orgs">${estado.orgs.map((f) => fila('org', f, o && o.id === f.id, `${f.codigo} · ${esc(f.nombre)}`, esc([f.representante_legal, f.municipio && f.municipio.nombre].filter(Boolean).join(' · ') || '—'), logoDe(f.logo_ruta, 'ti-building'))).join('') || '<li class="og-vacio">Todavía no hay organizaciones. Crea la primera.</li>'}</ul>
        </div>
        ${o ? `<div class="og-bloque og-b-locs">
          <div class="panel-cab"><h2>Localidades de ${o.codigo} <small>${estado.locs.length}</small></h2>${editable ? '<button type="button" class="boton primario-sm" data-accion="nueva-loc">+ Localidad</button>' : ''}</div>
          ${estado.locs.length > 6 ? `<input type="search" class="buscar" data-buscar="locs" placeholder="Buscar localidad" value="${esc(estado.buscar.locs || '')}">` : ''}
          <ul class="og-ul" data-lista="locs">${estado.locs.map((f) => fila('loc', f, l && l.id === f.id, `${esc(f.codigo)} · ${esc(f.nombre_comercial)}`, esc([f.nit && `NIT ${f.nit}`, f.municipio && f.municipio.nombre].filter(Boolean).join(' · ') || '—'), logoDe(f.logo_ruta || o.logo_ruta, 'ti-building-store'))).join('') || '<li class="og-vacio">Esta organización todavía no tiene localidades.</li>'}</ul>
        </div>` : ''}
        ${l ? `<div class="og-bloque og-b-sucs">
          <div class="panel-cab"><h2>Sucursales de ${esc(l.codigo)} <small>${estado.sucs.length}</small></h2>${editable && !estado.faltaSuc ? '<button type="button" class="boton primario-sm" data-accion="nueva-suc">+ Sucursal</button>' : ''}</div>
          ${estado.sucs.length > 6 ? `<input type="search" class="buscar" data-buscar="sucs" placeholder="Buscar sucursal" value="${esc(estado.buscar.sucs || '')}">` : ''}
          <ul class="og-ul" data-lista="sucs">${estado.sucs.map((f) => fila('suc', f, s && s.id === f.id, `${esc(f.codigo)} · ${esc(f.nombre)}`, esc([f.zona != null && `Zona ${f.zona}`, f.municipio && f.municipio.nombre, f.encargado_nombre].filter(Boolean).join(' · ') || '—'), logoDe(null, 'ti-map-pin'), `<span class="og-tag ${f.tipo === 'CASA MATRIZ' ? 'matriz' : ''}">${esc(TIPOS_SUC[f.tipo] || f.tipo)}</span>`)).join('') || `<li class="og-vacio">${esc(estado.faltaSuc || 'Esta empresa todavía no tiene sucursales.')}</li>`}</ul>
        </div>` : ''}`;
      ['orgs', 'locs', 'sucs'].forEach((k) => filtrarLista(k, estado.buscar[k] || ''));
    }
    function filtrarLista(clave, texto) {
      const q = texto.trim().toLowerCase();
      pLista.querySelectorAll(`[data-lista="${clave}"] li[data-texto]`).forEach((li) => { li.hidden = !!q && !li.dataset.texto.includes(q); });
    }

    // ---------- Organizaciones ----------
    async function cargarOrgs(seleccion) {
      const { data, error } = await sb.from('organizaciones').select(EMBEBIDO).order('codigo');
      if (error) { pCentro.innerHTML = `<p class="vacio">${esc(error.message)}</p>`; return; }
      // Solo el Super Administrador Global ve todas las organizaciones; los demás, únicamente la suya.
      const yo = window.FIN.perfil();
      estado.orgs = window.FIN.esGlobal() ? data : data.filter((x) => x.id === yo?.organizacion_id);
      const previo = seleccion || (estado.org && estado.org.id);
      estado.org = estado.orgs.find((x) => x.id === previo) || estado.orgs[0] || null;
      await cargarLocs();
    }

    // Centro: la localidad elegida o, si se eligió la organización (o no tiene localidades), la organización.
    function pintarCentro() { if (estado.centro === 'loc' && estado.loc) pintarLocs(); else pintarOrgs(); }

    function pintarOrgs() {
      const o = estado.org;
      pCentro.innerHTML = o ? `
        <header class="og-cab"><span class="og-logo-cab">${logoDe(o.logo_ruta, 'ti-building')}</span><div><small>Organización</small><h2>${o.codigo} · ${esc(o.nombre)}</h2></div></header>
        ${auditoria(o, editable, 'org')}
        <div class="datos">
          ${dato('Representante legal', esc(o.representante_legal))}
          ${dato('Organización anterior', esc(o.organizacion_anterior))}
          ${dato('Teléfonos', esc(o.telefonos))}
          ${dato('Correos', esc(o.correos))}
          ${dato('Dirección', esc(o.direccion), true)}
          ${dato('País', o.pais && `${bandera(o.pais.iso2)} ${esc(o.pais.nombre)}`)}
          ${dato('Estado / departamento', o.departamento && esc(o.departamento.nombre))}
          ${dato('Ciudad / municipio', o.municipio && esc(o.municipio.nombre))}
        </div>
        ${imagenes(o)}` : '<p class="vacio">Elige o crea una organización.</p>';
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
        alPreparar: (form) => cascadaUbicacion(form, valores),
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
          estado.centro = 'org';
          if (!fila) estado.loc = null;
          await cargarOrgs(r.data.id);
        }
      });
    }

    // ---------- Localidades ----------
    async function cargarLocs(seleccion) {
      if (!estado.org) { estado.locs = []; estado.loc = null; pintarCentro(); return cargarSucs(); }
      const o = estado.org;
      const { data, error } = await sb.from('localidades').select(EMBEBIDO).eq('organizacion_id', o.id).order('correlativo');
      if (estado.org !== o) return;   // se eligió otra organización mientras cargaba
      if (error) { pCentro.innerHTML = `<p class="vacio">${esc(error.message)}</p>`; return; }
      estado.locs = data;
      const previo = seleccion || (estado.loc && estado.loc.id);
      estado.loc = data.find((x) => x.id === previo) || data[0] || null;
      pintarCentro();
      await cargarSucs();
    }

    function pintarLocs() {
      const l = estado.loc;
      pCentro.innerHTML = `
        <header class="og-cab"><span class="og-logo-cab">${logoDe(l.logo_ruta || estado.org.logo_ruta, 'ti-building-store')}</span><div><small>Localidad de ${estado.org.codigo} · ${esc(estado.org.nombre)}</small><h2>${esc(l.codigo)} · ${esc(l.nombre_comercial)}</h2></div></header>
        ${auditoria(l, editable, 'loc')}
        <div class="datos">
          ${dato('Razón social', esc(l.razon_social), true)}
          ${dato('NIT', esc(l.nit))}
          ${dato('Siglas', esc(l.siglas || ''))}
          ${dato('Empresa anterior', esc(l.empresa_anterior))}
          ${dato('Venta de productos', esc(VENTA[l.tipo_venta] || ''))}
          ${dato('Teléfonos', esc(l.telefonos))}
          ${dato('Correos', esc(l.correos), true)}
          ${dato('Dirección', esc(l.direccion), true)}
          ${dato('País', l.pais && `${bandera(l.pais.iso2)} ${esc(l.pais.nombre)}`)}
          ${dato('Estado / departamento', l.departamento && esc(l.departamento.nombre))}
          ${dato('Ciudad / municipio', l.municipio && esc(l.municipio.nombre))}
        </div>
        ${imagenes(l, estado.org)}`;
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
          { seccion: 'Imagen', icono: 'ti-photo', nota: 'Si la localidad no tiene, se usa la de la organización.' },
          { nombre: 'logo', etiqueta: 'Logo', tipo: 'imagen', ancho: 3 },
          { nombre: 'eslogan', etiqueta: 'Eslogan', tipo: 'imagen', ancho: 3 }
        ],
        alPreparar: (form) => cascadaUbicacion(form, valores),
        alGuardar: async (d) => {
          const imagenes = { logo: d.logo, eslogan: d.eslogan };
          delete d.logo;
          delete d.eslogan;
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
          estado.centro = 'loc';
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
      pintarLista();
      const s = estado.suc, l = estado.loc;
      if (!s) {
        pSuc.innerHTML = `<div class="og-sin"><i class="ti ti-map-pin" aria-hidden="true"></i><p>${estado.faltaSuc ? esc(estado.faltaSuc) : l ? `${esc(l.nombre_comercial)} todavía no tiene sucursales.` : 'Elige una localidad para ver sus sucursales.'}</p>${l && editable && !estado.faltaSuc ? '<button type="button" class="boton primario-sm" data-accion="nueva-suc">+ Sucursal</button>' : ''}</div>`;
        return;
      }
      const sec = (icono, texto) => `<div class="og-sec"><i class="ti ${icono}" aria-hidden="true"></i>${texto}</div>`;
      const d = (etiqueta, valor, clase = '') => `<div class="dato ${clase}"><span>${esc(etiqueta)}</span><b>${valor || '—'}</b></div>`;
      const patente = [s.patente_registro && `Reg. ${s.patente_registro}`, s.patente_folio && `Folio ${s.patente_folio}`, s.patente_libro && `Libro ${s.patente_libro}`].filter(Boolean).join(' · ');
      const vencida = s.licencia_vence && s.licencia_vence < hoy();
      const licencia = [esc(s.licencia_sanitaria || ''), s.licencia_vence && `<em class="${vencida ? 'og-vencida' : ''}">${vencida ? 'venció' : 'vence'} ${dia(s.licencia_vence)}</em>`].filter(Boolean).join(' · ');
      const coord = s.latitud != null && s.longitud != null ? `${Number(s.latitud)},${Number(s.longitud)}` : '';
      const cat = (x) => x ? `${esc(String(x.codigo))} · ${esc(x.nombre)}` : '';
      pSuc.innerHTML = `
        <header class="og-cab"><span class="og-logo-cab">${logoDe(null, 'ti-map-pin')}</span><div><small>Sucursal de ${esc(l.codigo)} · ${esc(l.nombre_comercial)}</small><h2>${esc(s.codigo)} · ${esc(s.nombre)}</h2></div></header>
        ${auditoria(s, editable, 'suc')}
        <div class="datos">
          ${sec('ti-id', 'Identificación y SAT')}
          ${d('Tipo', esc(TIPOS_SUC[s.tipo] || s.tipo))}
          ${d('Establecimiento SAT', cat(s.establecimiento))}
          ${d('Emite FEL', s.emite_fel ? 'Sí' : 'No')}
          ${d('Patente de comercio', esc(patente), 'og-2')}
          ${d('Fecha de apertura', dia(s.fecha_apertura))}
          ${d('Actividad económica', esc(s.actividad_economica), 'og-2')}
          ${d('Licencia sanitaria', licencia)}
          ${sec('ti-user', 'Encargado')}
          ${d('Nombre', esc(s.encargado_nombre))}
          ${d('Puesto', esc(s.encargado_puesto))}
          ${d('DPI', s.encargado_dpi ? esc(s.encargado_dpi.replace(/^(\d{4})(\d{5})(\d{4})$/, '$1 $2 $3')) : '')}
          ${d('Teléfono', esc(s.encargado_telefono))}
          ${d('Correo', esc(s.encargado_correo), 'og-2')}
          ${sec('ti-map-pin', 'Contacto y ubicación')}
          ${d('Teléfonos', esc(s.telefonos))}
          ${d('WhatsApp', esc(s.whatsapp))}
          ${d('Correo', esc(s.correos))}
          ${d('Dirección', esc([s.direccion, s.zona != null && `zona ${s.zona}`, s.codigo_postal].filter(Boolean).join(', ')), 'og-2')}
          ${d('Referencia', esc(s.referencia))}
          ${d('Municipio', s.municipio && esc(s.municipio.nombre))}
          ${d('Departamento', [s.departamento?.nombre, s.pais?.nombre].filter(Boolean).map(esc).join(', '))}
          ${d('Mapa', coord ? `<a href="https://www.google.com/maps?q=${coord}" target="_blank" rel="noopener noreferrer">${coord.replace(',', ', ')} <i class="ti ti-external-link" aria-hidden="true"></i></a>` : '')}
          ${sec('ti-clock', 'Operación')}
          ${d('Horario', esc(s.horario))}
          ${d('Centro de costo', cat(s.centro))}
          ${d('Bodega', cat(s.bodega))}
        </div>`;
    }

    async function formSuc(fila) {
      const l = estado.loc;
      if (!l) return;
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
          { seccion: 'Identificación', icono: 'ti-id', nota: 'El número es el mismo que se escribe en las transacciones contables y en las cargas SAT.' },
          { nombre: 'numero', etiqueta: 'N.º', tipo: 'numero', requerido: true, paso: '1', ancho: 1 },
          { nombre: 'nombre', etiqueta: 'Nombre de la sucursal', requerido: true, max: 120, ancho: 5 },
          { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', requerido: true, opciones: Object.entries(TIPOS_SUC).map(([valor, texto]) => ({ valor, texto })), ancho: 3 },
          { nombre: 'fecha_apertura', etiqueta: 'Fecha de apertura', tipo: 'fecha', ancho: 3 },
          { seccion: 'Información legal', icono: 'ti-certificate', nota: 'La razón social y el NIT son los de la empresa.' },
          { nombre: 'establecimiento_id', etiqueta: 'Establecimiento SAT', tipo: 'select-numero', vacio: es.data?.length ? 'Sin definir' : 'Sin establecimientos', opciones: op((es.data || []).filter((x) => x.activo), fila?.establecimiento), ancho: 3 },
          { nombre: 'emite_fel', etiqueta: 'Emite FEL', tipo: 'select', requerido: true, opciones: [{ valor: 'S', texto: 'Sí' }, { valor: 'N', texto: 'No' }], ancho: 2 },
          { nombre: 'patente_registro', etiqueta: 'Patente · registro', max: 20, ancho: 3 },
          { nombre: 'patente_folio', etiqueta: 'Folio', max: 20, ancho: 2 },
          { nombre: 'patente_libro', etiqueta: 'Libro', max: 20, ancho: 2 },
          { nombre: 'actividad_economica', etiqueta: 'Actividad económica', max: 200, ancho: 6 },
          { nombre: 'licencia_sanitaria', etiqueta: 'Licencia sanitaria', max: 40, ancho: 3 },
          { nombre: 'licencia_vence', etiqueta: 'Vence', tipo: 'fecha', ancho: 3 },
          { seccion: 'Encargado', icono: 'ti-user' },
          { nombre: 'encargado_nombre', etiqueta: 'Nombre', max: 120, ancho: 3 },
          { nombre: 'encargado_puesto', etiqueta: 'Puesto', max: 80, ancho: 2 },
          { nombre: 'encargado_dpi', etiqueta: 'DPI', placeholder: '13 dígitos', max: 20, ancho: 2 },
          { nombre: 'encargado_telefono', etiqueta: 'Teléfono', max: 40, ancho: 2 },
          { nombre: 'encargado_correo', etiqueta: 'Correo', max: 120, ancho: 3 },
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
          { seccion: 'Operación', icono: 'ti-clock' },
          { nombre: 'horario', etiqueta: 'Horario de atención', placeholder: 'Lun a vie 8:00–17:00 · Sáb 8:00–12:00', max: 200, ancho: 6 },
          { nombre: 'centro_costo_id', etiqueta: 'Centro de costo', tipo: 'select-numero', vacio: 'Sin definir', opciones: op((ce.data || []).filter((c) => c.vigente && !padres.has(c.id)), fila?.centro), ancho: 3 },
          { nombre: 'bodega_id', etiqueta: 'Bodega', tipo: 'select-numero', vacio: 'Sin definir', opciones: op(bo.data, fila?.bodega), ancho: 3 }
        ],
        alPreparar: (form) => { form.classList.add('og-suc-modal'); form.parentElement.classList.add('og-suc-velo'); return cascadaUbicacion(form, valores); },
        alGuardar: async (d) => {
          d.emite_fel = d.emite_fel === 'S';
          if (d.encargado_dpi) {
            d.encargado_dpi = d.encargado_dpi.replace(/[\s-]/g, '');
            if (!/^\d{13}$/.test(d.encargado_dpi)) throw new Error('El DPI del encargado debe tener 13 dígitos.');
          }
          if (!Number.isInteger(d.numero) || d.numero < 1) throw new Error('El número de sucursal debe ser un entero mayor que cero.');
          if (d.zona != null && (!Number.isInteger(d.zona) || d.zona < 0 || d.zona > 99)) throw new Error('La zona debe ser un número entre 0 y 99.');
          if ((d.latitud == null) !== (d.longitud == null)) throw new Error('Escribe la latitud y la longitud, o deja las dos vacías.');
          if (Math.abs(d.latitud || 0) > 90 || Math.abs(d.longitud || 0) > 180) throw new Error('Revisa las coordenadas: la latitud va de -90 a 90 y la longitud de -180 a 180.');
          const r = fila ? await sb.from('sucursales').update(d).eq('id', fila.id).select('id').single()
                         : await sb.from('sucursales').insert({ ...d, organizacion_id: l.organizacion_id, localidad_id: l.id }).select('id').single();
          if (r.error) {
            if (/sucursales_numero_key/.test(r.error.message)) throw new Error(`Ya existe la sucursal ${d.numero} en esta empresa.`);
            if (/sucursales_una_matriz/.test(r.error.message)) throw new Error('La empresa ya tiene una casa matriz activa.');
            throw r.error;
          }
          window.FIN.aviso('Sucursal guardada');
          await cargarSucs(r.data.id);
        }
      });
    }

    // ---------- Eventos ----------
    cont.addEventListener('click', async (e) => {
      const accion = e.target.closest('[data-accion]');
      if (accion) {
        const a = accion.dataset.accion;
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
      const eo = e.target.closest('[data-editar-org]');
      if (eo) return formOrg(estado.orgs.find((x) => String(x.id) === eo.dataset.editarOrg));
      const el = e.target.closest('[data-editar-loc]');
      if (el) return formLoc(estado.locs.find((x) => String(x.id) === el.dataset.editarLoc));
      const es = e.target.closest('[data-editar-suc]');
      if (es) return formSuc(estado.sucs.find((x) => String(x.id) === es.dataset.editarSuc));
      const io = e.target.closest('li[data-org]');
      if (io) { const f = estado.orgs.find((x) => String(x.id) === io.dataset.org); if (!f) return; estado.centro = 'org'; if (f === estado.org) return pintarCentro(); estado.org = f; estado.locs = []; estado.loc = null; estado.sucs = []; estado.suc = null; estado.buscar.locs = estado.buscar.sucs = ''; pintarCentro(); return cargarLocs(); }
      const il = e.target.closest('li[data-loc]');
      if (il) { const f = estado.locs.find((x) => String(x.id) === il.dataset.loc); if (!f) return; estado.centro = 'loc'; if (f === estado.loc) return pintarCentro(); estado.loc = f; estado.sucs = []; estado.suc = null; estado.buscar.sucs = ''; pintarCentro(); return cargarSucs(); }
      const is = e.target.closest('li[data-suc]');
      if (is) { const f = estado.sucs.find((x) => String(x.id) === is.dataset.suc); if (f && f !== estado.suc) { estado.suc = f; pintarSuc(); } }
    });

    cont.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('li[data-org], li[data-loc], li[data-suc]')) e.target.click();
    });

    cont.addEventListener('input', (e) => {
      const clave = e.target.dataset.buscar;
      if (!clave) return;
      estado.buscar[clave] = e.target.value;
      filtrarLista(clave, e.target.value);
    });

    cargarOrgs();
  };
})();
