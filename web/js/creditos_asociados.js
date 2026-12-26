// Créditos Cooperativa: Asociados (ficha completa, beneficiarios, expediente, créditos y ahorros) y Eventos y seguimiento.
//   Los documentos y la fotografía se guardan en el depósito privado «creditos», en la carpeta de la organización.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso, hoy } = C;
  const BUCKET = 'creditos';
  const VACIO = () => ({ codigo: '', fecha_ingreso: hoy(), primer_nombre: '', tipo_documento: 'DPI', nacionalidad: 'GUATEMALTECA', estado: 'ACTIVO', ficha: {} });
  const TABS = [['general', 'Datos generales'], ['trabajo', 'Trabajo y cónyuge'], ['referencias', 'Referencias'], ['patrimonio', 'Estado patrimonial'], ['beneficiarios', 'Beneficiarios'], ['documentos', 'Documentos'], ['cuentas', 'Créditos y ahorros'], ['eventos', 'Eventos']];
  // Campos de la ficha (jsonb): se manejan con el prefijo «x_grupo_campo» y se guardan en ficha.grupo.campo.
  const X = (g, k, t, m = {}) => ({ k: `x_${g}_${k}`, t, ...m });
  const abrirFicha = (a) => { const v = { ...a, ficha: a.ficha || {} }; for (const g of ['empleo', 'conyuge', 'vivienda', 'ive']) for (const [k, z] of Object.entries(v.ficha[g] || {})) v[`x_${g}_${k}`] = z; return v; };
  const CLASES_REF = ['PERSONAL', 'FAMILIAR', 'LABORAL', 'COMERCIAL', 'BANCARIA'];
  const CAMPOS = (B, geo) => ({
    general: [{ k: 'primer_nombre', t: 'Primer nombre', req: true }, { k: 'segundo_nombre', t: 'Otros nombres' }, { k: 'primer_apellido', t: 'Primer apellido', req: true }, { k: 'segundo_apellido', t: 'Segundo apellido' },
      { k: 'apellido_casada', t: 'Apellido de casada' }, { k: 'sexo', t: 'Sexo', tipo: 'sel', op: ['FEMENINO', 'MASCULINO'] }, { k: 'estado_civil', t: 'Estado civil', tipo: 'sel', op: ['SOLTERO(A)', 'CASADO(A)', 'UNIDO(A)', 'DIVORCIADO(A)', 'VIUDO(A)'] }, { k: 'fecha_nacimiento', t: 'Fecha de nacimiento', tipo: 'fecha', max: hoy() },
      { k: 'tipo_documento', t: 'Tipo de documento', tipo: 'sel', op: ['DPI', 'PASAPORTE', 'CÉDULA', 'PATENTE'], req: true }, { k: 'documento', t: 'No. de documento' }, { k: 'nit', t: 'NIT' }, { k: 'nacionalidad', t: 'Nacionalidad' },
      { k: 'etnia', t: 'Etnia', tipo: 'sel', op: ['LADINO', 'MAYA', 'GARÍFUNA', 'XINCA', 'OTRA'] }, { k: 'profesion_id', t: 'Profesión u oficio', tipo: 'sel', op: (v) => B.lista('PROFESIÓN', v.profesion_id) }, { k: 'departamento_id', t: 'Departamento', tipo: 'sel', op: geo.deptos.map((d) => [d.id, d.nombre]) }, { k: 'municipio_id', t: 'Municipio', tipo: 'sel', op: (v) => geo.munis.filter((m) => m.departamento_id === v.departamento_id).map((m) => [m.id, m.nombre]) },
      { k: 'direccion', t: 'Dirección', ancho: 2 }, X('vivienda', 'tipo', 'Tipo de vivienda', { tipo: 'sel', op: ['PROPIA', 'ALQUILADA', 'FAMILIAR', 'PAGANDO'] }), X('vivienda', 'anios', 'Años de residir', { tipo: 'num', nulo: true }),
      { k: 'telefono', t: 'Teléfono' }, { k: 'telefono_2', t: 'Otro teléfono' }, { k: 'correo', t: 'Correo electrónico', min: true, ancho: 2 },
      { k: 'emergencia_nombre', t: 'En caso de emergencia llamar a', ancho: 2 }, { k: 'emergencia_telefono', t: 'Teléfono de emergencia' }, { k: 'fecha_ingreso', t: 'Fecha de ingreso', tipo: 'fecha', req: true },
      { k: 'cooperativista_antes', t: 'Ya fue asociado antes', tipo: 'check' }, { k: 'veces', t: 'Veces', tipo: 'num', si: (v) => v.cooperativista_antes }, { k: 'estado', t: 'Estado', tipo: 'sel', op: ['ACTIVO', 'INACTIVO', 'RETIRADO'], req: true }, { k: 'observaciones', t: 'Observaciones', ancho: 2 }],
    trabajo: [{ tipo: 'seccion', t: 'Trabajo e ingresos' }, { k: 'trabaja', t: 'Trabaja actualmente', tipo: 'check' }, { k: 'ingresos', t: 'Ingresos mensuales Q', tipo: 'num', dec: 2 }, { k: 'egresos', t: 'Egresos mensuales Q', tipo: 'num', dec: 2 }, X('empleo', 'dependientes', 'Dependientes', { tipo: 'num', nulo: true }),
      X('empleo', 'empresa', 'Empresa o negocio', { ancho: 2 }), X('empleo', 'puesto', 'Puesto'), X('empleo', 'telefono', 'Teléfono'), X('empleo', 'direccion', 'Dirección del trabajo', { ancho: 2 }), X('empleo', 'desde', 'Trabaja desde', { tipo: 'fecha' }), X('empleo', 'otros', 'Otra fuente de ingresos'),
      { tipo: 'seccion', t: 'Cónyuge o conviviente' }, X('conyuge', 'nombre', 'Nombre completo', { ancho: 2 }), X('conyuge', 'documento', 'No. de documento'), X('conyuge', 'telefono', 'Teléfono'), X('conyuge', 'empresa', 'Lugar de trabajo', { ancho: 2 }), X('conyuge', 'puesto', 'Puesto'), X('conyuge', 'ingresos', 'Ingresos mensuales Q', { tipo: 'num', dec: 2, nulo: true }),
      { tipo: 'seccion', t: 'Datos para el inicio de relaciones (IVE)' }, X('ive', 'nombre_propio', 'Actúa en nombre propio', { tipo: 'check' }), X('ive', 'pep', 'Es persona expuesta políticamente (PEP)', { tipo: 'check' }), X('ive', 'pariente_pep', 'Es pariente o asociado cercano de una PEP', { tipo: 'check' }), X('ive', 'cpe', 'Es contratista o proveedor del Estado (CPE)', { tipo: 'check' }), X('ive', 'riqueza', 'Origen de la riqueza (si es PEP)', { ancho: 2, si: (v) => v.x_ive_pep }), X('ive', 'representa', 'En nombre de quién actúa', { ancho: 2, si: (v) => !v.x_ive_nombre_propio })]
  });

  window.PANTALLAS['cre-asociados'] = (cont, _m, extra) => {
    let xs = [], B, geo, v = null, hijos = null, tab = 'general', sucio = false, foto = null, campos;
    const seguir = () => !sucio || confirm('Hay cambios sin guardar. ¿Continuar sin guardarlos?');
    const op = {
      titulo: 'Asociados', icono: 'ti-users', grupo: 'Créditos Cooperativa', dos: true, f: { estado: 'ACTIVO', sel: Number(extra) || null },
      filtros: (ctx) => [`${C.fSel('estado', 'Estado', ['ACTIVO', 'INACTIVO', 'RETIRADO'], { todos: 'Todos' })}${C.fBuscar()}`, `${ctx.ed ? boton('nuevo', 'Nuevo', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx) => {
        [B, xs, geo] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_asociados', 'nombre'), geo || Promise.all([C.leerTodo(() => ctx.sb.from('departamentos').select('id, nombre').order('nombre').order('id')), C.leerTodo(() => ctx.sb.from('municipios').select('id, departamento_id, nombre').order('nombre').order('id'))]).then(([deptos, munis]) => ({ deptos, munis }))]);
        campos = CAMPOS(B, geo); v = null; sucio = false;
      },
      pintar: async (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => !f.estado || x.estado === f.estado || x.id === f.sel), f.q, 'codigo', 'nombre', 'documento', 'telefono');
        ctx.vis = ys;
        if (f.sel !== 0 && !ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null;
        if (v && (v.id || 0) !== f.sel && !seguir()) f.sel = v.id || 0;
        C.lista(ctx.pMae, ys, (x) => ({ a: x.codigo, b: x.nombre, c: [x.tipo_documento, x.documento].filter(Boolean).join(' '), d: x.telefono || '', marca: x.estado }), f.sel, 'No hay asociados con ese filtro.');
        if (f.sel == null) { v = null; ctx.pDet.innerHTML = ctx.vacio(ctx.ed ? 'Registra el primer asociado con «Nuevo».' : 'Sin asociados.', 'ti-users'); return; }
        if (!v || (v.id || 0) !== f.sel) { v = abrirFicha(f.sel ? xs.find((x) => x.id === f.sel) : VACIO()); if (!v.id) { v.x_ive_nombre_propio = true; tab = 'general'; } sucio = false; hijos = null; foto = null; }
        detalle(ctx);
        if (v.id && !hijos) { const id = v.id; hijos = await leerHijos(ctx, id); if (v?.id === id) detalle(ctx); }
      },
      cambio: (e, ctx) => {
        if (e.target.name === 'archivo') return subir(ctx, e.target);
        const c = C.tomar(e.target, campos[tab] || [], v); if (!c) return; sucio = true;
        if (c.k === 'departamento_id') v.municipio_id = null;
        if (['departamento_id', 'cooperativista_antes', 'x_ive_pep', 'x_ive_nombre_propio'].includes(c.k)) detalle(ctx);
      },
      clic: (e, ctx) => {
        const t = e.target.closest('[data-tab]'); if (t) { if (!v.id && t.dataset.tab !== 'general' && t.dataset.tab !== 'trabajo') return aviso('Guarda primero los datos generales'); tab = t.dataset.tab; return detalle(ctx); }
      },
      accion
    };
    async function leerHijos(ctx, id) {
      const de = (t, o, k = 'asociado_id') => C.leerTodo(() => ctx.sb.from(t).select('*').eq(k, id).order(o, { ascending: o !== 'fecha' }).order('id'));
      const [ben, docs, creditos, cuentas, eventos] = await Promise.all([de('cre_beneficiarios', 'nombre'), de('cre_documentos', 'carpeta'), de('cre_creditos_resumen', 'fecha'), de('aho_cuentas_resumen', 'numero'), de('cre_eventos', 'fecha')]);
      const a = xs.find((x) => x.id === id);
      if (a?.foto_ruta) { const r = await ctx.sb.storage.from(BUCKET).createSignedUrl(a.foto_ruta, 3600); foto = r.data?.signedUrl || null; }
      return { ben, docs, creditos, cuentas, eventos };
    }
    function detalle(ctx) {
      const h = hijos, ed = ctx.ed;
      ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab"><span class="cre-foto">${foto ? `<img src="${esc(foto)}" alt="Fotografía">` : icono('ti-user')}</span><div><h3>${v.id ? `${esc(v.codigo)} · ${esc(v.nombre)}` : 'Nuevo asociado'}</h3><small>${v.id ? [C.nombreDe(B.listas, v.profesion_id), v.fecha_nacimiento ? `${edad(v.fecha_nacimiento)} años` : '', v.telefono].filter(Boolean).map(esc).join(' · ') : 'El código se asigna al guardar'}</small></div>${v.id ? marca(v.estado) : ''}</header>
        ${C.pestanas(TABS, tab)}<section class="cre-tab"></section>
        <footer class="cre-acc">${ed && campos[tab] ? boton('guardar', 'Guardar', 'ti-device-floppy', { p: 1 }) : ''}${tab === 'referencias' && ed ? boton('ref', 'Agregar referencia', 'ti-plus') : ''}${tab === 'patrimonio' && ed ? boton('pat', 'Agregar bien o deuda', 'ti-plus') : ''}${tab === 'beneficiarios' && ed ? boton('ben', 'Agregar beneficiario', 'ti-plus') : ''}
          ${tab === 'documentos' && ed ? `<label class="boton secundario-sm cre-subir">${icono('ti-upload')} Agregar documento<input type="file" name="archivo" data-que="doc" accept="application/pdf,image/*"></label>` : ''}${tab === 'eventos' && ed ? boton('evento', 'Agregar evento', 'ti-plus') : ''}
          ${v.id ? `${ed && tab === 'general' ? `<label class="boton secundario-sm cre-subir">${icono('ti-camera')} Fotografía<input type="file" name="archivo" data-que="foto" accept="image/*"></label>` : ''}${ed ? boton('inicial', 'Pago inicial', 'ti-cash') : ''}${boton('ficha', 'Ficha de ingreso', 'ti-printer')}${boton('ive', 'Datos para IVE', 'ti-file-description')}${ed && tab === 'general' ? boton('eliminar', 'Eliminar', 'ti-trash', { cls: 'cre-peligro' }) : ''}` : boton('cancelar', 'Cancelar', 'ti-x')}</footer></div>`;
      const c = ctx.pDet.querySelector('.cre-tab');
      if (campos[tab]) { c.innerHTML = C.formulario(campos[tab], v, ed); return; }
      if (!h) { c.innerHTML = '<p class="tk-vacio">Cargando…</p>'; return; }
      const quitar = (q, i) => (ed ? `<button type="button" class="icono-boton rp-peligro" data-a="quitar" data-que="${q}" data-i="${i}" aria-label="Quitar" title="Quitar">${icono('ti-trash')}</button>` : '');
      const T = (cols, filas, o) => C.tabla(c, cols, filas, o);
      if (tab === 'referencias') { const ls = (v.ficha.referencias || []).map((x, i) => ({ ...x, id: i })); return T([['Clase', 'texto', (x) => x.clase], ['Nombre', 'texto', (x) => x.nombre], ['Parentesco o relación', 'texto', (x) => x.relacion], ['Teléfono', 'texto', (x) => x.telefono], ['Dirección', 'texto', (x) => x.direccion], ['', 'texto', () => '', (x) => quitar('ref', x.id)]], ls, { vacio: 'Sin referencias personales, laborales, comerciales, familiares ni bancarias.' }); }
      if (tab === 'patrimonio') {
        const ls = (v.ficha.patrimonio || []).map((x, i) => ({ ...x, id: i })), s = (k) => r2(ls.filter((x) => x.grupo === k).reduce((t, x) => t + num(x.valor), 0));
        c.innerHTML = `<div class="ec-kpis cre-k3">${C.kpi('Activos', Q(s('ACTIVO')))}${C.kpi('Deudas', Q(s('PASIVO')))}${C.kpi('Patrimonio', Q(s('ACTIVO') - s('PASIVO')))}</div><div class="cre-hueco"></div>`;
        return C.tabla(c.querySelector('.cre-hueco'), [['Grupo', 'texto', (x) => (x.grupo === 'ACTIVO' ? 'Activo' : 'Deuda')], ['Clase', 'texto', (x) => x.clase], ['Descripción', 'texto', (x) => x.descripcion], ['Valor Q', 'monto', (x) => num(x.valor)], ['', 'texto', () => '', (x) => quitar('pat', x.id)]], ls, { vacio: 'Sin bienes ni deudas registrados.' });
      }
      if (tab === 'beneficiarios') return T([['Nombre', 'texto', (x) => x.nombre], ['Parentesco', 'texto', (x) => x.parentesco], ['Nacimiento', 'texto', (x) => (x.fecha_nacimiento ? fmt.fechaDia(x.fecha_nacimiento) : '')], ['Teléfono', 'texto', (x) => x.telefono], ['Dirección', 'texto', (x) => x.direccion], ['Porcentaje', 'monto', (x) => num(x.porcentaje)], ['', 'texto', () => '', (x) => quitar('ben', x.id)]], h.ben, { total: true, clic: false, vacio: 'Sin beneficiarios.' });
      if (tab === 'documentos') return T([['Carpeta', 'texto', (x) => x.carpeta], ['Papelería', 'texto', (x) => x.papeleria], ['Documento', 'texto', (x) => x.nombre], ['Agregado', 'texto', (x) => fmt.fechaDia(String(x.creado_en).slice(0, 10))], ['Por', 'texto', (x) => x.creado_por_nombre], ['', 'texto', () => '', (x) => `<button type="button" class="icono-boton" data-a="ver" data-i="${x.id}" aria-label="Abrir" title="Abrir">${icono('ti-eye')}</button>${quitar('doc', x.id)}`]], h.docs, { vacio: 'Sin documentos en el expediente.' });
      if (tab === 'eventos') return T([['Fecha', 'texto', (x) => fmt.fechaDia(x.fecha)], ['Evento', 'texto', (x) => x.evento], ['Descripción', 'texto', (x) => x.descripcion], ['Seguimiento', 'texto', (x) => (x.seguimiento ? fmt.fechaDia(x.seguimiento) : '')], ['Usuario', 'texto', (x) => x.creado_por_nombre], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)]], h.eventos, { vacio: 'Sin eventos.' });
      const filas = [...h.creditos.map((x) => ({ id: `c${x.id}`, t: 'Crédito', n: x.codigo, f: x.fecha, m: num(x.monto), s: num(x.capital_pendiente), e: x.situacion, ir: `#/creditos/cre-creditos/${x.id}` })), ...h.cuentas.map((x) => ({ id: `a${x.id}`, t: x.tipo_nombre, n: x.numero, f: x.fecha, m: num(x.saldo), s: num(x.en_certificados), e: x.estado, ir: `#/creditos/aho-cuentas/${x.id}` }))];
      return T([['Producto', 'texto', (x) => x.t], ['Número', 'texto', (x) => x.n, (x) => `<a class="rp-enlace" href="${x.ir}">${esc(x.n)}</a>`], ['Fecha', 'texto', (x) => fmt.fechaDia(x.f)], ['Monto o ahorro Q', 'monto', (x) => x.m], ['Capital pendiente o en certificados Q', 'monto', (x) => x.s], ['Estado', 'texto', (x) => x.e, (x) => marca(x.e)]], filas, { vacio: 'Sin créditos ni cuentas de ahorro.' });
    }
    const edad = (f) => { const h = hoy(); return Number(h.slice(0, 4)) - Number(f.slice(0, 4)) - (h.slice(5) < f.slice(5) ? 1 : 0); };
    async function guardar(ctx, silencio) {
      for (const k of ['general', 'trabajo']) { const m = C.revisar(campos[k], v); if (m) { tab = k; detalle(ctx); aviso(m); return false; } }
      if (v.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.correo)) { aviso('El correo no es válido'); return false; }
      const d = {}, ficha = { ...v.ficha };
      [...campos.general, ...campos.trabajo].filter((c) => c.k).forEach((c) => { if (!c.k.startsWith('x_')) { d[c.k] = v[c.k] ?? (c.tipo === 'check' ? false : c.tipo === 'num' ? 0 : null); return; } const [, g, ...r] = c.k.split('_'); ficha[g] = { ...ficha[g], [r.join('_')]: v[c.k] ?? null }; });
      d.ficha = ficha;
      const r = await dato(v.id ? ctx.sb.from('cre_asociados').update(d).eq('id', v.id).select().single() : ctx.sb.from('cre_asociados').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: '', ...d }).select().single()).catch((e) => { if (/cre_asociados_documento/.test(e.message)) throw new Error('Ya hay un asociado con ese número de documento'); throw e; });
      const nuevo = !v.id; sucio = false;
      if (nuevo) { xs.push(r); xs.sort((a, b) => a.nombre.localeCompare(b.nombre)); } else xs[xs.findIndex((x) => x.id === r.id)] = r;
      const h = hijos; ctx.f.sel = r.id; v = abrirFicha(r); hijos = nuevo ? null : h;
      if (!silencio) aviso(nuevo ? `Asociado ${r.codigo} registrado` : 'Cambios guardados');
      await ctx.pintar(); return true;
    }
    async function subir(ctx, el) {
      const a = el.files?.[0]; el.value = ''; if (!a || !v.id) return;
      if (a.size > 15 * 1048576) return aviso('El archivo pasa de 15 MB'); if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(a.type)) return aviso('Solo se aceptan PDF e imágenes JPG, PNG o WEBP');
      const ruta = `${v.organizacion_id}/${v.localidad_id}/${v.id}/${crypto.randomUUID()}.${a.type === 'application/pdf' ? 'pdf' : a.type.split('/')[1].replace('jpeg', 'jpg')}`;
      const almacen = ctx.sb.storage.from(BUCKET), id = v.id;
      if (el.dataset.que === 'foto') {
        if (a.type === 'application/pdf') return aviso('La fotografía debe ser una imagen');
        try {
          const u = await almacen.upload(ruta, a, { contentType: a.type }); if (u.error) throw u.error; const antes = v.foto_ruta;
          await dato(ctx.sb.from('cre_asociados').update({ foto_ruta: ruta }).eq('id', id)); if (antes) await almacen.remove([antes]);
          xs.find((x) => x.id === id).foto_ruta = ruta; if (v?.id === id) v.foto_ruta = ruta; hijos = null; aviso('Fotografía guardada'); await ctx.pintar();
        } catch (e) { aviso(C.texto(e)); }
        return;
      }
      C.ventana({ titulo: 'Agregar documento', sub: a.name, valor: { carpeta: 'COOPERATIVA', nombre: a.name.replace(/\.[^.]+$/, '') }, campos: [{ k: 'carpeta', t: 'Carpeta', tipo: 'sel', op: ['COOPERATIVA', 'FINANCIERA', 'CONFIDENCIAL'], req: true, ancho: 2 }, { k: 'papeleria', t: 'Tipo de papelería', tipo: 'sel', op: B.nombres('PAPELERÍA'), ancho: 2 }, { k: 'nombre', t: 'Nombre del documento', req: true, ancho: 4 }],
        guardar: async (d) => {
          const u = await almacen.upload(ruta, a, { contentType: a.type }); if (u.error) throw u.error;
          try { await dato(ctx.sb.from('cre_documentos').insert({ organizacion_id: v.organizacion_id, localidad_id: v.localidad_id, asociado_id: id, ...d, ruta, tipo: a.type })); } catch (e) { await almacen.remove([ruta]); throw e; }
          hijos = null; aviso('Documento agregado'); await ctx.pintar();
        } });
    }
    async function accion(a, el, ctx, f) {
      const sb = ctx.sb, nuevoHijo = (t) => async (d) => { await dato(sb.from(t).insert({ organizacion_id: v.organizacion_id, localidad_id: v.localidad_id, asociado_id: v.id, ...d })); hijos = null; await ctx.pintar(); };
      if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Listado de asociados', total: false, filas: ctx.vis, parametros: [f.estado ? `Estado: ${f.estado}` : 'Todos los estados'], cols: [['Código', 'texto', (x) => x.codigo], ['Nombre', 'texto', (x) => x.nombre], ['Documento', 'texto', (x) => `${x.tipo_documento} ${x.documento || ''}`], ['Ingreso', 'texto', (x) => fmt.fechaDia(x.fecha_ingreso)], ['Teléfono', 'texto', (x) => x.telefono], ['Dirección', 'texto', (x) => x.direccion], ['Estado', 'texto', (x) => x.estado]] });
      if (a === 'nuevo') { if (!seguir()) return; v = null; sucio = false; f.sel = 0; return ctx.pintar(); }
      if (a === 'cancelar') { v = null; sucio = false; f.sel = null; return ctx.pintar(); }
      if (a === 'guardar') return guardar(ctx);
      if (sucio && !(await guardar(ctx, true))) return;
      if (a === 'eliminar') { if (!confirm(`¿Eliminar a ${v.nombre}? No se puede deshacer.`)) return; const { error } = await sb.from('cre_asociados').delete().eq('id', v.id); if (error) return aviso(/foreign|referen/i.test(error.message) ? 'El asociado ya tiene operaciones: cambia su estado a INACTIVO o RETIRADO' : C.texto(error)); xs = xs.filter((x) => x.id !== v.id); v = null; f.sel = null; aviso('Asociado eliminado'); return ctx.pintar(); }
      if (a === 'ficha') return ficha(ctx, v, hijos, B, geo, foto);
      if (a === 'ive') return ive(ctx, v, B, geo);
      if (a === 'inicial') return C.recibo.libre(ctx, B, { asociado: v, inicial: true });
      if (a === 'ref') return C.ventana({ titulo: 'Agregar referencia', valor: { clase: 'PERSONAL' }, campos: [{ k: 'clase', t: 'Clase', tipo: 'sel', op: CLASES_REF, req: true, ancho: 2 }, { k: 'relacion', t: 'Parentesco o relación', ancho: 2 }, { k: 'nombre', t: 'Nombre o institución', req: true, ancho: 4 }, { k: 'telefono', t: 'Teléfono o No. de cuenta', ancho: 2 }, { k: 'direccion', t: 'Dirección', ancho: 2 }], guardar: async (d) => { v.ficha = { ...v.ficha, referencias: [...(v.ficha.referencias || []), d] }; await guardar(ctx, true); } });
      if (a === 'pat') return C.ventana({ titulo: 'Agregar bien o deuda', valor: { grupo: 'ACTIVO' }, cambio: (k) => k === 'grupo', campos: (d) => [{ k: 'grupo', t: 'Grupo', tipo: 'sel', op: [['ACTIVO', 'Activo (bien)'], ['PASIVO', 'Deuda']], req: true, ancho: 2 }, { k: 'clase', t: 'Clase', tipo: 'sel', op: d.grupo === 'ACTIVO' ? ['EFECTIVO Y BANCOS', 'INMUEBLE', 'VEHÍCULO', 'NEGOCIO', 'MOBILIARIO', 'OTRO'] : ['PRÉSTAMO', 'HIPOTECA', 'TARJETA DE CRÉDITO', 'PROVEEDORES', 'OTRA'], req: true, ancho: 2 }, { k: 'descripcion', t: 'Descripción', req: true, ancho: 2 }, { k: 'valor', t: 'Valor Q', tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }], guardar: async (d) => { v.ficha = { ...v.ficha, patrimonio: [...(v.ficha.patrimonio || []), d] }; await guardar(ctx, true); } });
      if (a === 'ben') { const usado = hijos.ben.reduce((t, x) => t + num(x.porcentaje), 0); return C.ventana({ titulo: 'Agregar beneficiario', sub: `Asignado hasta ahora: ${r2(usado)} %`, valor: { porcentaje: r2(100 - usado) }, campos: [{ k: 'nombre', t: 'Nombre completo', req: true, ancho: 4 }, { k: 'parentesco', t: 'Parentesco', tipo: 'sel', op: B.nombres('PARENTESCO'), ancho: 2 }, { k: 'fecha_nacimiento', t: 'Fecha de nacimiento', tipo: 'fecha', ancho: 2 }, { k: 'telefono', t: 'Teléfono', ancho: 2 }, { k: 'porcentaje', t: 'Porcentaje', tipo: 'num', req: 'mayor', ancho: 2 }, { k: 'direccion', t: 'Dirección', ancho: 4 }],
        guardar: (d) => { if (r2(usado + d.porcentaje) > 100) throw new Error('Los beneficiarios no pueden sumar más de 100 %'); return nuevoHijo('cre_beneficiarios')(d); } }); }
      if (a === 'evento') return ventanaEvento(B, {}, nuevoHijo('cre_eventos'));
      if (a === 'ver') { const x = hijos.docs.find((y) => y.id === Number(el.dataset.i)), w = window.open('', '_blank'); const r = await sb.storage.from(BUCKET).createSignedUrl(x.ruta, 600); if (r.error) { w?.close(); throw r.error; } if (w) w.location = r.data.signedUrl; return; }
      if (a === 'quitar') {
        if (!confirm('¿Quitar el registro? No se puede deshacer.')) return; const i = Number(el.dataset.i), q = el.dataset.que;
        if (q === 'ref' || q === 'pat') { const k = q === 'ref' ? 'referencias' : 'patrimonio'; v.ficha = { ...v.ficha, [k]: v.ficha[k].filter((_, j) => j !== i) }; return guardar(ctx, true); }
        if (q === 'ben') await dato(sb.from('cre_beneficiarios').delete().eq('id', i));
        if (q === 'doc') { const x = hijos.docs.find((y) => y.id === i); await dato(sb.from('cre_documentos').delete().eq('id', i)); await sb.storage.from(BUCKET).remove([x.ruta]); }
        hijos = null; return ctx.pintar();
      }
    }
    C.pantalla(cont, op);
  };
  const ventanaEvento = (B, valor, guardar, titulo = 'Agregar evento', mas = []) => C.ventana({ titulo, valor: { fecha: hoy(), estado: 'CERRADO', ...valor }, campos: [...mas, { k: 'evento', t: 'Evento', tipo: 'sel', op: [...new Set([...B.nombres('EVENTO'), valor.evento].filter(Boolean))], req: true, ancho: 2 }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', req: true, ancho: 2 }, { k: 'descripcion', t: 'Descripción', tipo: 'area', filas: 3, req: true, ancho: 4 }, { k: 'seguimiento', t: 'Dar seguimiento el', tipo: 'fecha', ancho: 2 }, { k: 'estado', t: 'Estado', tipo: 'sel', op: ['PENDIENTE', 'CERRADO'], req: true, ancho: 2 }], cambio: (k, d) => { if (k === 'seguimiento' && d.seguimiento) { d.estado = 'PENDIENTE'; return true; } return false; }, guardar });
  C.ventanaEvento = ventanaEvento;

  // ---------------- Impresos ----------------
  const EST = '<style>.g{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #bbb;border-width:1px 0 0 1px;margin-bottom:10px}.g div{border:1px solid #bbb;border-width:0 1px 1px 0;padding:4px 6px;min-height:32px}.g .d2{grid-column:span 2}.g small{display:block;font-size:9px;color:#666;text-transform:uppercase}.ft{float:right;width:96px;height:112px;object-fit:cover;border:1px solid #999;margin:0 0 8px 12px}p.t{text-align:justify;font-size:11px}</style>';
  const G = (xs) => `<div class="g">${xs.map(([t, v, a]) => `<div class="${a ? 'd2' : ''}"><small>${t}</small>${v == null || v === '' ? '&nbsp;' : esc(String(v))}</div>`).join('')}</div>`;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), si = (b) => (b ? 'SÍ' : 'NO');
  const T = (cs, fs) => `<table><thead><tr>${cs.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${fs.map((f) => `<tr>${f.map((x) => `<td class="${typeof x === 'number' ? 'n' : ''}">${typeof x === 'number' ? fmt.monto(x) : esc(String(x ?? ''))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cs.length}">Sin registros</td></tr>`}</tbody></table>`;
  const personales = (v, B, geo) => [['Primer nombre', v.primer_nombre], ['Otros nombres', v.segundo_nombre], ['Apellidos', [v.primer_apellido, v.segundo_apellido].filter(Boolean).join(' ')], ['Apellido de casada', v.apellido_casada], [v.tipo_documento || 'Documento', v.documento], ['NIT', v.nit], ['Fecha de nacimiento', dia(v.fecha_nacimiento)], ['Sexo', v.sexo], ['Estado civil', v.estado_civil], ['Nacionalidad', v.nacionalidad], ['Etnia', v.etnia], ['Profesión u oficio', C.nombreDe(B.listas, v.profesion_id)],
    ['Dirección', v.direccion, 1], ['Departamento', C.nombreDe(geo.deptos, v.departamento_id)], ['Municipio', C.nombreDe(geo.munis, v.municipio_id)], ['Teléfonos', [v.telefono, v.telefono_2].filter(Boolean).join(' / ')], ['Correo', v.correo], ['Emergencia', [v.emergencia_nombre, v.emergencia_telefono].filter(Boolean).join(' · '), 1]];
  Object.assign(C, { impEST: EST, impG: G, impT: T, impPersonales: personales });
  function ficha(ctx, v, h, B, geo, foto) {
    const x = v.ficha || {}, e = x.empleo || {}, c = x.conyuge || {};
    C.imprimir('Ficha de ingreso', `${EST}<h1>Ficha de ingreso de asociado</h1><h2>Asociado: ${esc(v.codigo)} · Fecha de ingreso: ${dia(v.fecha_ingreso)}</h2>${foto ? `<img class="ft" src="${esc(foto)}" alt="">` : ''}<h3>Datos personales</h3>${G(personales(v, B, geo))}
      <h3>Trabajo e ingresos</h3>${G([['Empresa o negocio', e.empresa, 1], ['Puesto', e.puesto], ['Teléfono', e.telefono], ['Dirección', e.direccion, 1], ['Ingresos mensuales Q', fmt.monto(num(v.ingresos))], ['Egresos mensuales Q', fmt.monto(num(v.egresos))]])}<h3>Cónyuge</h3>${G([['Nombre', c.nombre, 1], ['Documento', c.documento], ['Teléfono', c.telefono]])}
      <h3>Referencias</h3>${T(['Clase', 'Nombre', 'Relación', 'Teléfono', 'Dirección'], (x.referencias || []).map((r) => [r.clase, r.nombre, r.relacion, r.telefono, r.direccion]))}<h3>Beneficiarios</h3>${T(['Nombre', 'Parentesco', 'Teléfono', 'Dirección', 'Porcentaje'], (h?.ben || []).map((b) => [b.nombre, b.parentesco, b.telefono, b.direccion, num(b.porcentaje)]))}
      <p class="t">Declaro que la información consignada es verídica y autorizo a la cooperativa para que la verifique. Me comprometo a cumplir sus estatutos y reglamentos.</p><div class="firmas"><div>Firma del asociado</div><div>Huella dactilar</div><div>Autorizado por</div></div>`, { locId: ctx.sel.loc, orgId: ctx.sel.org });
  }
  // Hoja con los datos en el orden de los numerales del formulario de inicio de relaciones: sirve para llenar el formulario oficial.
  function ive(ctx, v, B, geo) {
    const x = v.ficha || {}, e = x.empleo || {}, i = x.ive || {}, ref = (k) => (x.referencias || []).filter((r) => r.clase === k).map((r) => [r.nombre, r.telefono, r.direccion]);
    C.imprimir('Datos para el formulario IVE-IR-01', `${EST}<h1>Datos para el inicio de relaciones (IVE-IR-01)</h1><h2>Código de cliente: ${esc(v.codigo)} · Persona individual</h2><p class="t">Hoja de apoyo para llenar el formulario oficial de la Intendencia de Verificación Especial; no lo sustituye.</p>
      <h3>1 y 2. Lugar y fecha</h3>${G([['Lugar', C.nombreDe(geo.munis, v.municipio_id) || C.nombreDe(geo.deptos, v.departamento_id), 1], ['Fecha', dia(hoy())], ['Persona obligada', C.empresaDe(ctx)]])}<h3>4. Datos personales del solicitante</h3>${G(personales(v, B, geo))}
      ${G([['Actúa en nombre propio', si(i.nombre_propio)], ['En nombre de', i.representa], ['Persona expuesta políticamente (PEP)', si(i.pep)], ['Origen de la riqueza', i.riqueza], ['Pariente o asociado cercano de PEP', si(i.pariente_pep)], ['Contratista o proveedor del Estado', si(i.cpe)]])}
      <h3>5. Referencias laborales</h3>${T(['Nombre', 'Teléfono', 'Dirección'], ref('LABORAL'))}<h3>5. Referencias personales</h3>${T(['Nombre', 'Teléfono', 'Dirección'], ref('PERSONAL'))}
      <h3>6. Información económica y financiera</h3>${G([['Fuente de ingresos', v.trabaja ? 'RELACIÓN DE DEPENDENCIA O NEGOCIO' : ''], ['Otra fuente', e.otros], ['Empresa', e.empresa, 1], ['Puesto', e.puesto], ['Teléfono', e.telefono], ['Dirección', e.direccion, 1], ['Ingresos mensuales Q', fmt.monto(num(v.ingresos))], ['Egresos mensuales Q', fmt.monto(num(v.egresos))]])}
      <div class="firmas"><div>Firma del solicitante</div><div>Empleado que llenó los datos</div><div>Empleado que los verificó</div></div>`, { locId: ctx.sel.loc, orgId: ctx.sel.org });
  }

  // ---------------- Eventos y seguimiento ----------------
  window.PANTALLAS['cre-eventos'] = (cont) => {
    let xs = [], B, as, cr;
    C.pantalla(cont, {
      titulo: 'Eventos y seguimiento', icono: 'ti-calendar-event', grupo: 'Créditos Cooperativa', f: { desde: C.sumaMeses(hoy(), -1), hasta: hoy(), estado: '', auto: '' },
      filtros: (ctx) => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${C.fSel('estado', 'Estado', [['PENDIENTE', 'Con seguimiento pendiente'], ['CERRADO', 'Cerrados']], { todos: 'Todos' })}${C.fSel('auto', 'Origen', [['M', 'Anotados por el usuario'], ['A', 'Creados por el sistema']], { todos: 'Todos' })}${C.fBuscar('Asociado, evento o descripción')}`, `${ctx.ed ? boton('nuevo', 'Nuevo', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx, f) => {
        [B, as, cr, xs] = await Promise.all([C.base(ctx), C.asociados(ctx), C.deLoc(ctx, 'cre_creditos', 'codigo', 'id, codigo, asociado_id'), C.leerTodo(() => ctx.sb.from('cre_eventos').select('*').eq('localidad_id', ctx.sel.loc).or(`and(fecha.gte.${f.desde || '1900-01-01'},fecha.lte.${f.hasta || '2999-12-31'}),estado.eq.PENDIENTE`).order('fecha', { ascending: false }).order('id', { ascending: false }))]);
        const a = new Map(as.map((x) => [x.id, x])), c = new Map(cr.map((x) => [x.id, x])); xs.forEach((x) => { x.asociado = a.get(x.asociado_id)?.nombre || ''; x.credito = c.get(x.credito_id)?.codigo || ''; });
      },
      pintar: (ctx, f) => {
        const h = hoy(), ys = C.buscar(xs.filter((x) => (!f.estado || x.estado === f.estado) && (!f.auto || (f.auto === 'A') === x.automatico)), f.q, 'asociado', 'credito', 'evento', 'descripcion'), pend = xs.filter((x) => x.estado === 'PENDIENTE'), venc = pend.filter((x) => x.seguimiento && x.seguimiento <= h);
        ctx.vis = ys;
        ctx.pDet.innerHTML = `<div class="cre-panel"><div class="ec-kpis cre-k3">${C.kpi('Eventos', ys.length)}${C.kpi('Seguimientos pendientes', pend.length)}${C.kpi('Para hoy o atrasados', venc.length, venc.length ? 'negativo' : '')}</div><div class="cre-hueco"></div></div>`;
        C.tabla(ctx.pDet.querySelector('.cre-hueco'), [...cols(ctx), ...(ctx.ed ? [['', 'texto', () => '', (x) => (x.automatico && x.estado === 'CERRADO' ? '' : `<button type="button" class="icono-boton" data-a="editar" data-i="${x.id}" aria-label="Modificar" title="Modificar">${icono('ti-pencil')}</button>`)]] : [])], ys, { mantener: true, vacio: 'Sin eventos en el período.', clase: (x) => (venc.includes(x) ? 'cre-alerta' : '') });
      },
      accion: async (a, el, ctx, f) => {
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Eventos y seguimiento', total: false, cols: cols(ctx), filas: ctx.vis, parametros: [`Del ${dia(f.desde)} al ${dia(f.hasta)}`] });
        const x = xs.find((y) => y.id === Number(el.dataset.i)) || {};
        const mas = [{ k: 'asociado_id', t: 'Asociado', tipo: 'lista', op: C.opAsociados(as), req: true, ancho: 4 }];
        ventanaEvento(B, a === 'nuevo' ? {} : x, async (d) => {
          const y = { asociado_id: d.asociado_id, evento: d.evento, fecha: d.fecha, descripcion: d.descripcion, seguimiento: d.seguimiento, estado: d.estado };
          await dato(x.id ? ctx.sb.from('cre_eventos').update(y).eq('id', x.id) : ctx.sb.from('cre_eventos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, ...y })); await ctx.recargar();
        }, a === 'nuevo' ? 'Agregar evento' : 'Modificar evento', x.id ? [] : mas);
      }
    });
    const cols = () => [['Fecha', 'texto', (x) => dia(x.fecha)], ['Asociado', 'texto', (x) => x.asociado], ['Crédito', 'texto', (x) => x.credito], ['Evento', 'texto', (x) => x.evento], ['Descripción', 'texto', (x) => x.descripcion], ['Seguimiento', 'texto', (x) => dia(x.seguimiento)], ['Usuario', 'texto', (x) => x.creado_por_nombre], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)]];
  };
})();
