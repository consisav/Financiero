// Ingreso de compras: la factura del proveedor (PDF, foto, XML o ZIP de la FEL) se arrastra, se interpreta y se revisa
// junto a su imagen antes de pasar a la compra. Lee el maestro (proveedor, serie, número, fecha, moneda, total e IVA) y el
// detalle (cantidad, producto, costo, descuento, lote y vencimiento).
//   · El proveedor se busca por su NIT; si no existe, se agrega a la empresa en pantalla con los datos de la factura.
//   · Cada producto se busca por su código, su código de barras, el código del proveedor o su nombre; lo dudoso se confirma.
//   · Si la factura ya está en las compras descargadas de la SAT, sus datos oficiales corrigen lo leído de la imagen.
//   · Una factura que ya está registrada no se puede aplicar otra vez.
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS;
  const ACEPTA = '.pdf,.xml,.zip,image/jpeg,image/png,image/webp,application/pdf,text/xml';
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100, r6 = (n) => Math.round((Number(n) || 0) * 1e6) / 1e6;
  const sinAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const nitN = (n) => String(n || '').toUpperCase().replace(/[^0-9K]/g, '');
  const ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  // Dígito verificador del NIT (módulo 11, «K» cuando da 10): descubre una cifra mal leída.
  function nitValido(n) {
    const s = nitN(n), c = s.slice(0, -1); if (s.length < 2 || !/^\d+$/.test(c)) return false;
    let t = 0; for (let i = 0; i < c.length; i++) t += Number(c[c.length - 1 - i]) * (i + 2);
    const r = (11 - (t % 11)) % 11; return s.slice(-1) === (r === 10 ? 'K' : String(r));
  }
  const oficial = (R, n) => (R.sat || R.fuente?.includes('XML')) && nitN(n) === nitN(R.nit_emisor);
  const nitTxt = (n) => { const s = nitN(n); return s.length > 1 ? `${s.slice(0, -1)}-${s.slice(-1)}` : s; };

  // ---------- Parecido entre nombres ----------
  const VACIAS = /^(DE|LA|EL|LOS|LAS|CON|SIN|PARA|POR|Y|EN|X|A|DEL|SA|SOCIEDAD|ANONIMA|CIA|LTDA|LIMITADA|COMPANIA)$/;
  const palabras = (t) => sinAcento(t).replace(/(\d)\s+(MG|ML|G|GR|KG|LB|OZ|MM|CM|MCG|UI|L|W|V|GAL)\b/g, '$1$2').replace(/[^A-Z0-9%.]+/g, ' ').replace(/\.(?!\d)/g, ' ').split(' ').filter((x) => x && !VACIAS.test(x));
  const cerca = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b.slice(0, Math.max(4, b.length - 2))) || b.startsWith(a.slice(0, Math.max(4, a.length - 2)))));
  function parecido(pa, pb) {
    if (!pa.length || !pb.length) return 0;
    let n = 0; const usado = new Set();
    pa.forEach((a) => { const i = pb.findIndex((b, k) => !usado.has(k) && cerca(a, b)); if (i >= 0) { usado.add(i); n += Math.min(a.length, 6); } });
    const peso = (l) => l.reduce((t, x) => t + Math.min(x.length, 6), 0), s = 2 * n / (peso(pa) + peso(pb));
    // 500MG y 250MG no son el mismo producto aunque el resto del nombre sea igual.
    const nums = (l) => l.filter((x) => /\d/.test(x)), na = nums(pa), nb = nums(pb);
    return na.length && nb.length && !na.some((x) => nb.includes(x)) ? Math.min(s, 0.5) : s;
  }

  function abrir({ ctx, files, productos, proveedores, compra, bienes, conLote }) {
    const { sb } = ctx, loc = ctx.sel.loc, org = ctx.sel.org;
    const empresa = () => { const l = ctx.localidad?.(loc); return l?.nombre_comercial || l?.nombre || 'la empresa'; };
    const indice = productos.filter((p) => p.estado !== 'INACTIVO').map((p) => ({ p, w: palabras(p.nombre) }));
    const prodTxt = (p) => `${p.codigo_producto || p.codigo} · ${p.nombre}`, provTxt = (p) => `${p.codigo} · ${p.nombre_comercial}${p.nit ? ` · ${p.nit}` : ''}`;
    const conPermiso = !!ctx.admin;
    let R = null, prov = null, nuevoProv = null, avance = 'Preparando la lectura…', fallo = '', ocupado = true, hoja = 0, zoom = 1, mercaderia = bienes !== false, dup = null, avisos = [], codProv = [], propios = {}, verFoto = false;
    const dlg = document.createElement('dialog'); dlg.className = 'cfl'; dlg.setAttribute('aria-label', 'Factura de compra');
    document.body.appendChild(dlg); dlg.showModal();
    let fin; const promesa = new Promise((ok) => { fin = ok; });
    const cerrar = (v = null) => { if (!dlg.isConnected) return; (R?.urls || []).forEach((u) => URL.revokeObjectURL(u)); dlg.close(); dlg.remove(); fin(v); };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (!ocupado || fallo) cerrar(); });

    // ---------- Lectura ----------
    const paso = (t) => { avance = t; const b = dlg.querySelector('[data-avance]'); if (b) b.textContent = t; else pintar(); };
    async function leer() {
      const lista = [...files], xmls = lista.filter((f) => /\.(xml|zip)$/i.test(f.name)), hojas = lista.filter((f) => /\.(pdf|jpe?g|png|webp)$/i.test(f.name) || /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type));
      if (!xmls.length && !hojas.length) throw new Error('Solo se aceptan facturas en PDF, foto (JPG, PNG o WEBP), XML o ZIP.');
      const em = await sb.from('sat_emisores').select('nit, nombre_emisor').eq('localidad_id', loc).maybeSingle();
      const l = ctx.localidad?.(loc); propios = { nit: em.data?.nit || l?.nit || '', nombre: em.data?.nombre_emisor || l?.nombre_comercial || '' };
      let x = null;
      if (xmls.length) {
        if (!window.CARGA_XML_FEL) throw new Error('No se cargó el lector de XML FEL.');
        const leidos = await window.CARGA_XML_FEL.leerArchivos(xmls), ok = leidos.filter((y) => !y.error && !y.anulacion);
        if (!ok.length) throw new Error(leidos[0]?.anulacion ? 'El XML es una anulación, no una factura.' : leidos[0]?.error || 'El XML no trae una factura.');
        x = { ...ok[0], fuente: ['XML'], cuadra: true };
        if (ok.length > 1) avisos.push(['info', `El archivo trae ${ok.length} facturas: se tomó la primera. Registra las demás una por una.`]);
      }
      if (!x) x = await window.LECTOR_FACTURA.leerDetalle(hojas, paso, propios);
      else if (hojas.length) { paso('Abriendo la imagen de la factura…'); x.vistas = await window.LECTOR_FACTURA.vistas(hojas).catch(() => []); }
      paso('Buscando el proveedor y los productos…');
      // La SAT ya la descargó: sus datos mandan sobre lo leído de la imagen.
      if (x.numero_autorizacion || (x.nit_emisor && x.numero)) {
        let q = sb.from('carga_sat_lineas').select('fecha_emision, numero_autorizacion, tipo_dte, serie, numero, nit_emisor, nombre_emisor, nombre_establecimiento, moneda, gran_total, iva, extras, anulada').eq('localidad_id', loc);
        q = x.numero_autorizacion ? q.in('numero_autorizacion', [x.numero_autorizacion, x.numero_autorizacion.toLowerCase()]) : q.in('nit_emisor', [x.nit_emisor, nitTxt(x.nit_emisor)]).eq('numero', String(x.numero));
        const s = (await q.limit(1)).data?.[0];
        if (s) {
          const its = s.extras?.productos || [];
          ['numero_autorizacion', 'tipo_dte', 'serie', 'numero', 'nit_emisor', 'nombre_emisor', 'nombre_establecimiento', 'moneda', 'gran_total', 'iva'].forEach((k) => { if (s[k] != null && s[k] !== '') x[k] = s[k]; });
          if (s.fecha_emision) x.fecha_emision = String(s.fecha_emision).slice(0, 10);
          if (its.length) x.items = its; x.sat = true; x.totalSupuesto = false; x.ivaEstimado = false;
          if (s.anulada) avisos.push(['mal', 'La SAT reporta esta factura como anulada.']);
        }
      }
      R = { ...x, moneda: /USD|\$/.test(x.moneda || '') ? 'USD' : 'GTQ', fecha_emision: x.fecha_emision ? String(x.fecha_emision).slice(0, 10) : '', hojas };
      const its = x.items || []; if (bienes === undefined) mercaderia = !its.length || !its.every((i) => i.tipo === 'Servicio');
      if (x.id_receptor && nitN(propios.nit).length > 3 && nitN(x.id_receptor) !== nitN(propios.nit)) avisos.push(['mal', `La factura está a nombre de otro NIT (${x.id_receptor}${x.nombre_receptor ? ` · ${x.nombre_receptor}` : ''}).`]);
      else if (x.texto && nitN(propios.nit).length > 4 && !nitN(x.texto).includes(nitN(propios.nit))) avisos.push(['ojo', 'No se encontró el NIT de la empresa en la factura: confirma que esté a su nombre.']);
      if (x.ocr && !x.qr && !x.sat) { const st = (sinAcento(x.texto).match(/SERIE[:\s#]*([0-9A-F]{8})\b/) || [])[1]; avisos.push(st && x.serie && st !== x.serie ? ['ojo', `La serie se lee como ${st} y como ${x.serie}: escribe la correcta.`] : ['info', 'Se leyó de una imagen: compara la serie, el número y la fecha con la factura.']); }
      if (x.sinIva) avisos.push(['info', 'Los precios venían sin IVA: se les sumó el 12 % para que cuadren con el total.']);
      if (!its.length) avisos.push(['ojo', 'No se reconoció el detalle de productos: agrega las líneas o prueba con una foto más nítida.']);
      await buscarProveedor();
      R.lineas = its.map((i) => {
        const cant = Number(i.cantidad) || 1, tot = r2(i.total), des = r2(i.descuento), k = { factura: i.descripcion || '', codigos: i.codigos || [], cantidad: cant, costo: r6((tot + des) / cant), descuento: des, lote: i.lote || '', vence: i.vence || '', duda: !!i.duda };
        if (!i.codigos && i.descripcion) { // XML: «CÓDIGO|DESCRIPCIÓN», lote y vencimiento escritos en la descripción
          const p = i.descripcion.split('|').map((y) => y.trim()).filter(Boolean); if (p.length > 1 && /\d/.test(p[0]) && !/\s/.test(p[0])) { k.codigos = [p[0].toUpperCase()]; k.factura = p.slice(1).join(' '); }
          const d = window.LECTOR_FACTURA.loteDe(k.factura); k.factura = d.descripcion; k.lote = d.lote; k.vence = d.vence || '';
          const pri = k.factura.split(' ')[0]; if (/\d/.test(pri) && pri.length > 3 && k.factura.includes(' ')) k.codigos.push(pri.toUpperCase());
        }
        k.nombre = k.factura.slice(0, 150); return buscarProducto(k);
      });
      await buscarRepetida();
    }
    async function buscarProveedor() {
      const nit = nitN(R.nit_emisor), act = (l) => l.find((p) => p.estado === 'ACTIVO') || l[0];
      prov = (nit && act(proveedores.filter((p) => nitN(p.nit) === nit))) || null;
      // Sin NIT en el catálogo pero con el mismo nombre: es el mismo proveedor.
      if (!prov && R.nombre_emisor) { const w = palabras(R.nombre_emisor); const m = proveedores.filter((p) => !nitN(p.nit) || !nit).map((p) => ({ p, s: Math.max(parecido(w, palabras(p.nombre_comercial)), parecido(w, palabras(p.nombre_fiscal || ''))) })).sort((a, b) => b.s - a.s)[0]; if (m?.s >= 0.9) prov = m.p; }
      nuevoProv = { nit: nit ? nitTxt(nit) : '', nombre: (R.nombre_emisor || '').toUpperCase(), comercial: (R.nombre_establecimiento || R.nombre_emisor || '').toUpperCase(), direccion: R.direccion_emisor || '', telefono: R.telefono_emisor || '', correo: R.correo_emisor || '' };
      await cargarCodigos();
    }
    async function cargarCodigos() { codProv = []; if (!prov) return; const r = await sb.from('producto_proveedores').select('producto_id, codigo_proveedor').eq('proveedor_id', prov.id).not('codigo_proveedor', 'is', null); codProv = r.data || []; }
    // ok: encontrado por código o casi idéntico · ojo: parecido, hay que confirmarlo · falta: no está.
    function buscarProducto(l) {
      const cod = l.codigos.map((c) => c.toUpperCase());
      const cp = codProv.find((x) => cod.includes(String(x.codigo_proveedor).toUpperCase())), porProv = cp && productos.find((p) => p.id === cp.producto_id);
      const porCod = porProv || productos.find((p) => cod.some((c) => c.length > 2 && ((p.codigo_producto || '').toUpperCase() === c || (p.codigo_barras || '').toUpperCase() === c)));
      if (porCod) return { ...l, producto_id: porCod.id, estado: 'ok', nuevo: false };
      const w = palabras(l.factura), m = indice.map((x) => ({ p: x.p, s: parecido(w, x.w) })).sort((a, b) => b.s - a.s)[0];
      if (m && m.s >= 0.9) return { ...l, producto_id: m.p.id, estado: 'ok', nuevo: false };
      if (m && m.s >= 0.62) return { ...l, producto_id: m.p.id, estado: 'ojo', nuevo: false };
      return { ...l, producto_id: null, estado: 'falta', nuevo: false };
    }
    async function buscarRepetida() {
      dup = null; const num = String(R.numero || '').trim(); let d = [];
      if (R.numero_autorizacion) { const r = await sb.from('compras').select('id, numero, proveedor_nombre, fecha_documento').eq('localidad_id', loc).eq('estado', 'ACTIVA').eq('autorizacion', R.numero_autorizacion.toUpperCase()).limit(1); d = r.data || []; }
      if (!d.length && num) {
        const r = await sb.from('compras').select('id, numero, serie, nit, proveedor_id, proveedor_nombre, fecha_documento').eq('localidad_id', loc).eq('estado', 'ACTIVA').eq('documento', num).limit(20);
        const nit = nitN(prov?.nit || nuevoProv?.nit), serie = String(R.serie || '').toUpperCase();
        d = (r.data || []).filter((c) => (prov && c.proveedor_id === prov.id) || (nit && nitN(c.nit) === nit)).filter((c) => !c.serie || !serie || String(c.serie).toUpperCase() === serie);
      }
      dup = d.find((c) => c.id !== compra?.id) || null;
    }

    // ---------- Pantalla ----------
    const totLinea = (l) => r2(Number(l.cantidad || 0) * Number(l.costo || 0) - Number(l.descuento || 0));
    const suma = () => r2(R.lineas.reduce((t, l) => t + totLinea(l), 0));
    const sim = () => (R.moneda === 'USD' ? '$' : 'Q');
    const faltan = () => (mercaderia ? R.lineas.filter((l) => !l.producto_id && !l.nuevo) : []);
    const EST = { ok: ['ti-circle-check', 'Está en el catálogo'], ojo: ['ti-alert-triangle', 'Parecido: confirma que sea el mismo producto'], falta: ['ti-help-circle', 'No está en el catálogo: búscalo o créalo'], nuevo: ['ti-circle-plus', 'Se creará en el catálogo al aplicar'] };
    const campo = (k, t, v, extra = '', cls = '') => `<label class="campo ${cls}"><span>${t}</span><input data-c="${k}" value="${esc(String(v ?? ''))}" ${extra}></label>`;
    function pintar() {
      if (!dlg.isConnected) return;
      const cab = `<header>${ico('ti-file-search')}<div><b>Factura de compra</b><small>${esc([...files].map((f) => f.name).join(', '))}</small></div><button type="button" class="cam-x" data-x="cerrar" aria-label="Cerrar">${ico('ti-x')}</button></header>`;
      if (fallo) { dlg.innerHTML = `${cab}<div class="cfl-espera">${ico('ti-file-alert')}<b>No se pudo leer la factura</b><p>${esc(fallo)}</p></div><footer><button type="button" class="boton secundario" data-x="cerrar">Cerrar</button></footer>`; return; }
      if (!R?.lineas) { dlg.innerHTML = `${cab}<div class="cfl-espera" role="status">${ico('ti-loader-2')}<b>Interpretando la factura</b><p data-avance>${esc(avance)}</p></div>`; return; }
      const fotos = R.vistas || [], ls = R.lineas, nf = faltan().length, lot = conLote && mercaderia;
      const pv = dlg.querySelector('.cfl-datos')?.scrollTop || 0;
      dlg.innerHTML = `${cab}
        <div class="cfl-cuerpo${fotos.length ? '' : ' cfl-sin'}${verFoto ? ' cfl-foto' : ''}">
          ${fotos.length ? `<aside class="cfl-vista"><div class="cfl-lupa"><button type="button" class="icono-boton" data-x="menos" aria-label="Alejar">${ico('ti-zoom-out')}</button><button type="button" class="icono-boton" data-x="mas" aria-label="Acercar">${ico('ti-zoom-in')}</button>${fotos.length > 1 ? `<span class="cfl-hojas">${fotos.map((_, i) => `<button type="button" data-hoja="${i}" class="${i === hoja ? 'on' : ''}">${i + 1}</button>`).join('')}</span>` : ''}</div><div class="cfl-img"><img src="${fotos[hoja]}" alt="Factura" style="width:${zoom * 100}%"></div></aside>` : ''}
          <div class="cfl-datos">
            <div class="cfl-marcas">${R.sat ? `<span class="ok">${ico('ti-shield-check')} Verificada con la SAT</span>` : ''}<span>${ico(R.fuente?.includes('XML') ? 'ti-file-type-xml' : R.ocr ? 'ti-photo-scan' : 'ti-file-type-pdf')} ${R.fuente?.includes('XML') ? 'XML de la FEL' : R.ocr ? 'Leída de la imagen' : 'Leída del PDF'}</span>${fotos.length ? `<button type="button" class="boton secundario-sm cfl-ver" data-x="foto">${ico(verFoto ? 'ti-list-details' : 'ti-photo')} ${verFoto ? 'Ver los datos' : 'Ver la factura'}</button>` : ''}</div>
            ${dup ? `<p class="cfl-aviso mal">${ico('ti-copy-off')} <span>Esta factura ya está registrada en la compra <b>${dup.numero}</b> · ${esc(dup.proveedor_nombre || '')} · ${esc(fmt.fechaDia(dup.fecha_documento))}. No se puede registrar dos veces.</span></p>` : ''}
            ${avisos.map(([t, m]) => `<p class="cfl-aviso ${t}">${ico(t === 'mal' ? 'ti-alert-octagon' : t === 'ojo' ? 'ti-alert-triangle' : 'ti-info-circle')} <span>${esc(m)}</span></p>`).join('')}
            <section class="cfl-bloque"><h3>${ico('ti-id')} Datos de la factura</h3>
              <div class="cfl-prov ${prov ? 'ok' : 'nuevo'}">
                <label class="campo cfl-bus"><span>Proveedor del catálogo</span><input list="cfl-provs" data-prov value="${esc(prov ? provTxt(prov) : '')}" placeholder="No está en el catálogo: se agregará" autocomplete="off"></label>
                <em>${prov ? `${ico('ti-circle-check')} ${nitN(prov.nit) && nitN(prov.nit) === nitN(R.nit_emisor) ? 'Encontrado por su NIT' : 'Proveedor del catálogo'}` : `${ico('ti-building-store')} Proveedor nuevo: se agregará a ${esc(empresa())} con estos datos`}</em>
                ${prov ? '' : `<div class="cfl-g">${campo('p.nombre', 'Nombre fiscal *', nuevoProv.nombre, 'maxlength="150"', 'a3')}${campo('p.comercial', 'Nombre comercial', nuevoProv.comercial, 'maxlength="150"', 'a3')}${campo('p.nit', `NIT${nuevoProv.nit && !nitValido(nuevoProv.nit) && !oficial(R, nuevoProv.nit) ? ' <em class="pc-error">revisa el número</em>' : ''}`, nuevoProv.nit, 'maxlength="20"', 'a2')}${campo('p.telefono', 'Teléfono', nuevoProv.telefono, 'maxlength="40"', 'a2')}${campo('p.correo', 'Correo', nuevoProv.correo, 'maxlength="120"', 'a2')}${campo('p.direccion', 'Dirección', nuevoProv.direccion, 'maxlength="200"', 'a6')}</div>`}
              </div>
              <div class="cfl-g">${campo('serie', 'Serie', R.serie, 'maxlength="20"', 'a1')}${campo('numero', 'Número *', R.numero, 'maxlength="40"', 'a2')}${campo('fecha_emision', 'Fecha *', R.fecha_emision, 'type="date"', 'a1b')}
                <label class="campo a1"><span>Moneda</span><select data-c="moneda"><option value="GTQ" ${R.moneda === 'GTQ' ? 'selected' : ''}>Quetzales</option><option value="USD" ${R.moneda === 'USD' ? 'selected' : ''}>Dólares</option></select></label>
                ${campo('gran_total', `Total *${R.totalSupuesto ? ' <em class="pc-error">confírmalo</em>' : ''}`, R.gran_total ?? '', 'type="number" step="0.01" min="0"', 'a1')}
                ${R.numero_autorizacion ? `<div class="cfl-aut a6"><span>Autorización</span><b>${esc(R.numero_autorizacion)}</b></div>` : ''}</div>
            </section>
            <section class="cfl-bloque cfl-det"><h3>${ico('ti-list-details')} Detalle <b>${ls.length}</b>
              <span class="cfl-tipo" role="radiogroup" aria-label="Tipo de detalle"><label class="${mercaderia ? 'on' : ''}"><input type="radio" name="cfl-tipo" value="1" ${mercaderia ? 'checked' : ''}> Productos</label><label class="${mercaderia ? '' : 'on'}"><input type="radio" name="cfl-tipo" value="0" ${mercaderia ? '' : 'checked'}> Servicios o gastos</label></span>
              ${nf && conPermiso ? `<button type="button" class="boton secundario-sm" data-x="crear-todos">${ico('ti-circle-plus')} Crear los ${nf} que faltan</button>` : ''}<button type="button" class="boton secundario-sm" data-x="linea">${ico('ti-plus')} Línea</button></h3>
              <div class="cfl-tabla"><table class="${lot ? 'lot' : ''}"><thead><tr><th>${mercaderia ? 'Producto' : 'Descripción'}</th><th class="num">Cantidad</th><th class="num">Costo unitario</th><th class="num">Descuento</th><th class="num">Total</th>${lot ? '<th>Lote</th><th>Vence</th>' : ''}<th></th></tr></thead><tbody>
              ${ls.map((l, i) => { const e = l.nuevo ? 'nuevo' : l.estado, p = l.producto_id && productos.find((z) => z.id === l.producto_id); return `<tr data-k="${i}" class="${l.duda ? 'duda' : ''}"><td class="cfl-pr">${mercaderia ? `<small title="${esc(l.factura)}">${esc([l.codigos[0], l.factura].filter(Boolean).join(' · ') || 'Línea agregada')}</small><div class="${e}"><i class="ti ${EST[e][0]}" title="${EST[e][1]}" aria-label="${EST[e][1]}"></i>${l.nuevo ? `<input data-l="nombre" value="${esc(l.nombre)}" maxlength="150" aria-label="Nombre del producto nuevo">` : `<input list="cfl-prods" data-l="producto" value="${esc(p ? prodTxt(p) : '')}" placeholder="Busca por nombre o código…" autocomplete="off" aria-label="Producto del catálogo">`}${e === 'ojo' ? `<button type="button" class="icono-boton" data-x="confirmar" title="Es el mismo producto" aria-label="Es el mismo producto">${ico('ti-check')}</button>` : ''}${conPermiso ? `<button type="button" class="icono-boton" data-x="${l.nuevo ? 'buscar' : 'crear'}" title="${l.nuevo ? 'Buscarlo en el catálogo' : 'Crearlo como producto nuevo'}" aria-label="${l.nuevo ? 'Buscarlo en el catálogo' : 'Crearlo como producto nuevo'}">${ico(l.nuevo ? 'ti-search' : 'ti-circle-plus')}</button>` : ''}</div>` : `<input data-l="factura" value="${esc(l.factura)}" maxlength="200" aria-label="Descripción">`}</td>
                <td class="num" data-t="Cantidad"><input type="number" step="any" min="0" data-l="cantidad" value="${l.cantidad}" aria-label="Cantidad"></td><td class="num" data-t="Costo unitario"><input type="number" step="any" min="0" data-l="costo" value="${l.costo}" aria-label="Costo unitario"></td><td class="num" data-t="Descuento"><input type="number" step="any" min="0" data-l="descuento" value="${l.descuento || ''}" aria-label="Descuento"></td><td class="num fuerte" data-t="Total" data-tl>${fmt.monto(totLinea(l))}</td>
                ${lot ? `<td data-t="Lote"><input data-l="lote" value="${esc(l.lote)}" maxlength="40" aria-label="Lote"></td><td data-t="Vence"><input type="date" data-l="vence" value="${esc(l.vence)}" aria-label="Fecha de vencimiento"></td>` : ''}<td><button type="button" class="icono-boton" data-x="quitar" aria-label="Quitar">${ico('ti-x')}</button></td></tr>`; }).join('') || `<tr><td colspan="8" class="tk-vacio">Sin líneas: agrégalas con «Línea».</td></tr>`}</tbody></table></div>
            </section>
          </div></div>
        <datalist id="cfl-provs">${proveedores.map((p) => `<option value="${esc(provTxt(p))}"></option>`).join('')}</datalist>
        <datalist id="cfl-prods">${productos.filter((p) => p.estado !== 'INACTIVO').map((p) => `<option value="${esc(prodTxt(p))}"></option>`).join('')}</datalist>
        <footer><div class="cfl-pie" data-pie></div><p class="modal-error" role="alert"></p><button type="button" class="boton secundario" data-x="cerrar">Cancelar</button><button type="button" class="boton primario" data-x="aplicar" ${dup ? 'disabled' : ''}>${ico('ti-arrow-bar-to-down')} Pasar a la compra</button></footer>`;
      // El nombre que no cabe en su casilla se escribe completo debajo.
      dlg.querySelectorAll('.cfl-pr > div > input').forEach((i) => { if (i.value && i.scrollWidth > i.clientWidth + 1) { const n = document.createElement('small'); n.className = 'cfl-todo'; n.textContent = i.value; i.closest('td').appendChild(n); } });
      pie(); const d = dlg.querySelector('.cfl-datos'); if (d) d.scrollTop = pv;
    }
    function pie() {
      const b = dlg.querySelector('[data-pie]'); if (!b) return; const s = suma(), t = r2(R.gran_total), d = r2(s - t), cu = Math.abs(d) <= 0.05;
      b.innerHTML = `<span><small>Detalle</small><b>${sim()} ${fmt.monto(s)}</b></span><span><small>Factura</small><b>${sim()} ${fmt.monto(t)}</b></span><span class="${cu ? 'ok' : 'mal'}"><small>${cu ? 'Cuadra' : d > 0 ? 'Pasa a descuento general' : 'Falta en el detalle'}</small><b>${cu ? ico('ti-circle-check') : `${sim()} ${fmt.monto(Math.abs(d))}`}</b></span>`;
    }
    const error = (t) => { const e = dlg.querySelector('footer .modal-error'); if (e) e.textContent = t; };

    dlg.addEventListener('input', (e) => {
      const c = e.target.dataset.c, l = e.target.dataset.l;
      if (c) { if (c.startsWith('p.')) nuevoProv[c.slice(2)] = e.target.value; else { R[c] = c === 'gran_total' ? Number(e.target.value) || 0 : e.target.value; if (c === 'gran_total') R.totalSupuesto = false; pie(); } }
      if (l && l !== 'producto') { const tr = e.target.closest('tr'), x = R.lineas[Number(tr.dataset.k)]; x[l] = e.target.type === 'number' ? Number(e.target.value) || 0 : e.target.value; x.duda = false; tr.classList.remove('duda'); tr.querySelector('[data-tl]').textContent = fmt.monto(totLinea(x)); pie(); }
    });
    dlg.addEventListener('change', async (e) => {
      if (e.target.matches('[data-prov]')) {
        const t = e.target.value.trim().toUpperCase(); prov = t ? proveedores.find((p) => provTxt(p).toUpperCase() === t || String(p.codigo) === t || (nitN(p.nit) && nitN(p.nit) === nitN(t))) || null : null;
        if (t && !prov) return error('Ese proveedor no está en el catálogo: deja la casilla vacía para agregarlo con los datos de la factura.');
        await cargarCodigos(); R.lineas = R.lineas.map((l) => (l.producto_id || l.nuevo ? l : buscarProducto(l))); await buscarRepetida(); return pintar();
      }
      if (e.target.name === 'cfl-tipo') { mercaderia = e.target.value === '1'; return pintar(); }
      if (e.target.dataset.l === 'producto') {
        const l = R.lineas[Number(e.target.closest('tr').dataset.k)], t = e.target.value.trim().toUpperCase();
        const p = t && (productos.find((z) => prodTxt(z).toUpperCase() === t) || window.LECTOR.buscar(productos, t)); l.producto_id = p ? p.id : null; l.estado = p ? 'ok' : 'falta'; l.manual = !!p; return pintar();
      }
      if (['numero', 'serie', 'p.nit'].includes(e.target.dataset.c)) { if (e.target.dataset.c === 'p.nit') { const n = nitN(nuevoProv.nit), ya = n && proveedores.find((p) => nitN(p.nit) === n); if (ya) { prov = ya; await cargarCodigos(); } } await buscarRepetida(); pintar(); }
      if (e.target.dataset.c === 'moneda') pie();
    });
    dlg.addEventListener('click', (e) => {
      const h = e.target.closest('[data-hoja]'); if (h) { hoja = Number(h.dataset.hoja); return pintar(); }
      const b = e.target.closest('[data-x]'); if (!b) return; const a = b.dataset.x, l = R?.lineas?.[Number(b.closest('tr')?.dataset.k)];
      if (a === 'cerrar') return cerrar();
      if (a === 'mas' || a === 'menos') { zoom = Math.max(1, Math.min(4, zoom + (a === 'mas' ? 0.5 : -0.5))); dlg.querySelector('.cfl-img img').style.width = `${zoom * 100}%`; return; }
      if (a === 'foto') { verFoto = !verFoto; return pintar(); }
      if (a === 'linea') { R.lineas.push({ factura: '', codigos: [], nombre: '', cantidad: 1, costo: 0, descuento: 0, lote: '', vence: '', producto_id: null, estado: 'falta', nuevo: false }); pintar(); const i = dlg.querySelectorAll('.cfl-pr input'); return i[i.length - 1]?.focus(); }
      if (a === 'quitar') { R.lineas.splice(R.lineas.indexOf(l), 1); return pintar(); }
      if (a === 'confirmar') { l.estado = 'ok'; l.manual = true; return pintar(); }
      if (a === 'crear') { l.nuevo = true; l.producto_id = null; return pintar(); }
      if (a === 'buscar') { l.nuevo = false; l.estado = 'falta'; return pintar(); }
      if (a === 'crear-todos') { faltan().forEach((x) => { if (x.nombre) x.nuevo = true; }); return pintar(); }
      if (a === 'aplicar') aplicar(b);
    });

    // ---------- Pasar a la compra ----------
    // Proveedor nuevo de esta organización y localidad, con lo que dice la factura; queda marcado para completar su ficha.
    async function agregarProveedor() {
      const n = nuevoProv, nombre = n.nombre.trim();
      const r = await sb.from('proveedores').insert({ organizacion_id: org, localidad_id: loc, nit: n.nit.trim() || null, nombre_comercial: n.comercial.trim() || nombre, nombre_fiscal: nombre, direccion: n.direccion.trim() || null, telefonos: n.telefono.trim() || null, correo: n.correo.trim() || null, concepto_gastos: mercaderia ? 'COMPRAS DE PRODUCTOS' : 'SERVICIOS', pendiente_revisar: true }).select('*').single();
      if (!r.error) return r.data;
      if (/proveedores_nit_key/.test(r.error.message || '')) { const y = await sb.from('proveedores').select('*').eq('localidad_id', loc).in('nit', [n.nit.trim().toUpperCase(), nitN(n.nit)]).limit(1); if (y.data?.[0]) return y.data[0]; }
      throw r.error;
    }
    // La autorización empieza con la serie: si se corrigió la serie de una lectura por imagen, se corrige también.
    function autorizacion() { const a = String(R.numero_autorizacion || '').toUpperCase(), s = String(R.serie || '').trim().toUpperCase(); return !a ? null : /^[0-9A-F]{8}$/.test(s) && !R.sat && !R.fuente?.includes('XML') && !R.qr ? s + a.slice(8) : a; }
    async function aplicar(boton) {
      error('');
      if (dup) return error(`La factura ya está registrada en la compra ${dup.numero}.`);
      if (!prov && !nuevoProv.nombre.trim()) return error('Escribe el nombre del proveedor nuevo.');
      if (!prov && nuevoProv.nit.trim() && !nitValido(nuevoProv.nit) && !oficial(R, nuevoProv.nit) && !/^C\/?F$/i.test(nuevoProv.nit.trim())) return error('El NIT del proveedor no es válido: compáralo con la factura.');
      if (!prov && !conPermiso) return error('El proveedor no está en el catálogo y tu usuario no puede agregarlo.');
      if (!String(R.numero || '').trim()) return error('Escribe el número de la factura.');
      if (!R.fecha_emision) return error('Escribe la fecha de la factura.');
      if (!(R.gran_total > 0)) return error('Escribe el total de la factura.');
      if (!R.lineas.length) return error('Agrega el detalle de la factura.');
      if (mercaderia) {
        const f = faltan(); if (f.length) return error(`Hay ${f.length} producto(s) por elegir o crear.`);
        if (R.lineas.some((l) => l.nuevo && !l.nombre.trim())) return error('Escribe el nombre de cada producto nuevo.');
        const oj = R.lineas.filter((l) => !l.nuevo && l.estado === 'ojo'); if (oj.length) return error(`Confirma con ✓ ${oj.length} producto(s) parecido(s) o elige el correcto.`);
      } else if (R.lineas.some((l) => !l.factura.trim())) return error('Escribe la descripción de cada línea.');
      if (R.lineas.some((l) => !(l.cantidad > 0))) return error('Revisa la cantidad de cada línea.');
      boton.disabled = true; ocupado = true;
      let nuevo = false; const creados = [];
      try {
        if (!prov) { const antes = new Set(proveedores.map((p) => p.id)); prov = await agregarProveedor(); nuevo = !antes.has(prov.id); if (nuevo) proveedores.push(prov); }
        if (mercaderia) {
          for (const l of R.lineas.filter((x) => x.nuevo)) {
            const nom = l.nombre.trim().toUpperCase(), cod = l.codigos[0] || null, igual = creados.find((p) => p.nombre === nom);
            if (!igual) {
              const r = await sb.from('productos').insert({ codigo: 0, nombre: nom, codigo_producto: cod && !/^\d{8,14}$/.test(cod) ? cod : null, codigo_barras: cod && /^\d{8,14}$/.test(cod) ? cod : null, proveedor_id: prov.id, precio_costo: l.costo || null, organizacion_id: org, localidad_id: loc }).select('id, codigo, codigo_producto, codigo_barras, nombre, estado, precio_costo').single();
              if (r.error) throw r.error; productos.push(r.data); creados.push(r.data); l.producto_id = r.data.id;
            } else l.producto_id = igual.id;
            l.nuevo = false; l.estado = 'ok';
          }
          // El código con que factura el proveedor se recuerda: la próxima factura encuentra el producto sola.
          const ap = new Map(); R.lineas.forEach((l) => { const p = productos.find((z) => z.id === l.producto_id), c = l.codigos[0]; if (c && p && ![p.codigo_producto, p.codigo_barras].some((z) => String(z || '').toUpperCase() === c) && !codProv.some((z) => z.producto_id === p.id)) ap.set(p.id, c); });
          if (ap.size) await sb.from('producto_proveedores').upsert([...ap].map(([producto_id, codigo_proveedor]) => ({ producto_id, proveedor_id: prov.id, codigo_proveedor })), { onConflict: 'producto_id,proveedor_id', ignoreDuplicates: true });
        }
        const d = r2(suma() - R.gran_total);
        cerrar({ proveedor: prov, proveedorNuevo: nuevo, productosNuevos: creados.length, mercaderia, serie: String(R.serie || '').trim().toUpperCase() || null, documento: String(R.numero).trim().toUpperCase(), fecha: R.fecha_emision, moneda: R.moneda, total: r2(R.gran_total), descuento: d > 0.05 ? d : 0, autorizacion: autorizacion(), tipo_dte: R.tipo_dte || null, pequeno: !!R.pequeno || /^FPEQ|^FCAP/.test(R.tipo_dte || ''), archivos: [...files],
          lineas: R.lineas.map((l) => ({ producto_id: l.producto_id, descripcion: l.factura.trim().toUpperCase(), cantidad: l.cantidad, costo: l.costo, descuento: l.descuento, total: totLinea(l), lote: l.lote.trim().toUpperCase(), vence: l.vence || null })) });
      } catch (err) { boton.disabled = false; pintar(); error(window.UI.traducirError(err)); }
      ocupado = false;
    }
    pintar();
    leer().then(() => { ocupado = false; pintar(); }).catch((e) => { ocupado = false; fallo = window.UI.traducirError(e) || 'No se pudo leer el archivo.'; pintar(); });
    return promesa;
  }

  // Ver la factura guardada con la compra (imagen, PDF o XML).
  async function ver(sb, archivos, titulo) {
    const dlg = document.createElement('dialog'); dlg.className = 'cfl cfl-visor'; dlg.setAttribute('aria-label', 'Factura adjunta');
    const quitar = () => { dlg.close(); dlg.remove(); }; dlg.addEventListener('cancel', (e) => { e.preventDefault(); quitar(); });
    document.body.appendChild(dlg); let i = 0;
    const pintar = async () => {
      const a = archivos[i], r = await sb.storage.from('compras-facturas').createSignedUrl(a.ruta, 3600), u = r.data?.signedUrl;
      dlg.innerHTML = `<header>${ico('ti-file-invoice')}<div><b>${esc(titulo)}</b><small>${esc(a.nombre || '')}</small></div>${archivos.length > 1 ? `<span class="cfl-hojas">${archivos.map((_, k) => `<button type="button" data-v="${k}" class="${k === i ? 'on' : ''}">${k + 1}</button>`).join('')}</span>` : ''}${u ? `<a class="boton secundario-sm" href="${esc(u)}" target="_blank" rel="noopener">${ico('ti-external-link')} Abrir aparte</a>` : ''}<button type="button" class="cam-x" data-v="x" aria-label="Cerrar">${ico('ti-x')}</button></header>
        <div class="cfl-doc">${!u ? `<p class="vacio">No se pudo abrir la factura: ${esc(window.UI.traducirError(r.error) || '')}</p>` : /image\//.test(a.tipo || '') ? `<img src="${esc(u)}" alt="Factura">` : /pdf/.test(a.tipo || '') ? `<iframe src="${esc(u)}" title="Factura"></iframe>` : '<p class="vacio">Es el XML de la factura: ábrelo con «Abrir aparte».</p>'}</div>`;
    };
    dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; if (b.dataset.v === 'x') return quitar(); i = Number(b.dataset.v); pintar(); });
    await pintar(); dlg.showModal();
  }
  window.COMPRA_FACTURA = { abrir, ver, ACEPTA };
})();
