// Créditos Cooperativa: expediente de la solicitud y del crédito (script 660).
//   C.expediente: documentos guardados y, debajo, los tipos de papelería que faltan.
//   C.accionDocumento: agregar, abrir, quitar y generar documentos para firmar a partir de las plantillas de la empresa.
//   Plantilla: «# Título», párrafos, **negrita**, [FIRMAS: A | B] y {{CAMPO}}. Los campos sin dato se piden antes de generar.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, icono, boton, dato, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), BUCKET = 'creditos', MB = 50;
  const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', zip: 'application/zip', mp4: 'video/mp4' };
  const CARPETAS = ['COOPERATIVA', 'FINANCIERA', 'CONFIDENCIAL'];
  const carpetaDe = (p) => (/MUTUO|INFORNET/.test(p || '') ? 'FINANCIERA' : /PRIVADO|MANDATO|COMPRA ?VENTA|CARTA DE|ARRENDAMIENTO/.test(p || '') ? 'CONFIDENCIAL' : 'COOPERATIVA');

  // ---------------- Lista ----------------
  // s: { docs, ed, codigos: Map(credito_id → código), propio(x): es de esta solicitud o crédito }
  C.expediente = (caja, B, s) => {
    const docs = [...s.docs].sort((a, b) => s.propio(b) - s.propio(a) || a.id - b.id), hay = new Set(docs.filter((x) => s.propio(x) || !x.credito_id).map((x) => x.papeleria));
    const faltan = B.nombres('PAPELERÍA').filter((p) => p !== 'OTROS' && !hay.has(p)).map((p) => ({ id: `f-${p}`, falta: true, papeleria: p, carpeta: carpetaDe(p) }));
    C.tabla(caja, [['Papelería', 'texto', (x) => x.papeleria], ['Documento', 'texto', (x) => x.nombre, (x) => (x.falta ? C.marca('PENDIENTE') : esc(x.nombre))], ['Crédito', 'texto', (x) => (x.falta ? '' : s.codigos?.get(x.credito_id) || (x.solicitud_id ? 'ESTA SOLICITUD' : 'EXPEDIENTE'))], ['Carpeta', 'texto', (x) => x.carpeta], ['Agregado', 'texto', (x) => (x.falta ? '' : dia(String(x.creado_en).slice(0, 10)))], ['Por', 'texto', (x) => x.creado_por_nombre],
      ['', 'texto', () => '', (x) => (x.falta ? (s.ed ? `<button type="button" class="icono-boton" data-a="doc_subir" data-p="${esc(x.papeleria)}" aria-label="Agregar ${esc(x.papeleria)}" title="Agregar">${icono('ti-upload')}</button>` : '')
        : `<button type="button" class="icono-boton" data-a="doc_ver" data-i="${x.id}" aria-label="Abrir" title="Abrir">${icono('ti-eye')}</button>${s.ed && /^image\//.test(x.tipo || '') ? `<button type="button" class="icono-boton" data-a="doc_foto" data-i="${x.id}" aria-label="Usar como fotografía del asociado" title="Usar como fotografía del asociado">${icono('ti-user-square')}</button>` : ''}${s.ed ? `<button type="button" class="icono-boton rp-peligro" data-a="doc_quitar" data-i="${x.id}" aria-label="Quitar" title="Quitar">${icono('ti-trash')}</button>` : ''}`)]],
    [...docs, ...faltan], { vacio: 'Sin documentos.' });
  };
  C.botonesDocumento = (ed) => `${ed ? boton('doc_subir', 'Agregar documento', 'ti-upload') : ''}${boton('doc_generar', 'Generar documento', 'ti-file-text')}${ed ? boton('doc_plantillas', 'Plantillas', 'ti-template') : ''}`;
  // Los respaldos de exoneraciones se ven en los eventos del crédito.
  C.leerDocumentos = (ctx, asociado) => C.leerTodo(() => ctx.sb.from('cre_documentos').select('*').eq('asociado_id', asociado).order('id'));

  // ---------------- Agregar ----------------
  function elegir(ctx, B, s, papeleria, listo) {
    const el = document.createElement('input'); el.type = 'file'; el.multiple = true; el.accept = Object.keys(MIME).map((x) => `.${x}`).join(',');
    el.onchange = () => {
      const fs = [...el.files]; if (!fs.length) return;
      const ext = (f) => f.name.split('.').pop().toLowerCase(), mal = fs.find((f) => !MIME[ext(f)] || f.size > MB * 1048576);
      if (mal) return aviso(MIME[ext(mal)] ? `«${mal.name}» pasa de ${MB} MB` : `«${mal.name}»: solo se aceptan PDF, imágenes, Word, Excel, ZIP y MP4`);
      const uno = fs.length === 1;
      C.ventana({ titulo: uno ? 'Agregar documento' : `Agregar ${fs.length} documentos`, sub: uno ? fs[0].name : s.codigo, valor: { papeleria: papeleria || null, carpeta: carpetaDe(papeleria), nombre: uno ? fs[0].name.replace(/\.[^.]+$/, '') : '' }, cambio: (k, v) => { if (k === 'papeleria') { v.carpeta = carpetaDe(v.papeleria); return true; } return false; },
        campos: [{ k: 'papeleria', t: 'Tipo de papelería', tipo: 'sel', op: B.nombres('PAPELERÍA'), req: true, ancho: 2 }, { k: 'carpeta', t: 'Carpeta', tipo: 'sel', op: CARPETAS, req: true, ancho: 2 }, ...(uno ? [{ k: 'nombre', t: 'Nombre del documento', req: true, ancho: 4 }] : [])],
        guardar: async (d) => {
          const al = ctx.sb.storage.from(BUCKET);
          while (fs.length) {
            const f = fs[0], tipo = MIME[ext(f)], ruta = `${s.organizacion_id}/${s.localidad_id}/${s.asociado_id}/${crypto.randomUUID()}.${ext(f).replace('jpeg', 'jpg')}`;
            const u = await al.upload(ruta, f, { contentType: tipo }); if (u.error) throw u.error;
            try { await dato(ctx.sb.from('cre_documentos').insert({ organizacion_id: s.organizacion_id, localidad_id: s.localidad_id, asociado_id: s.asociado_id, solicitud_id: s.solicitud_id || null, credito_id: s.credito_id || null, ...(s.recibo_id ? { recibo_id: s.recibo_id } : {}), carpeta: d.carpeta, papeleria: d.papeleria, nombre: uno ? d.nombre : f.name.replace(/\.[^.]+$/, '').toUpperCase(), ruta, tipo })); } catch (e) { await al.remove([ruta]); throw e; }
            fs.shift(); // lo ya guardado no se repite si otro falla
          }
          aviso(uno ? 'Documento agregado' : 'Documentos agregados'); await listo();
        } });
    };
    el.click();
  }

  // ---------------- Valores de los campos ----------------
  const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
  const letras = (n) => window.BANCOS.enLetras(Math.floor(n), '').replace(/\s+CON 00\/100$/, '').trim();
  const cardinal = (n) => letras(n).replace(/UN$/, 'UNO').replace(/ÚN$/, 'UNO');
  const dinero = (n) => window.BANCOS.enLetras(num(n), 'QUETZALES').replace(/ CON 00\/100$/, '');
  const pct = (n) => { const [e, d] = String(r2(n)).split('.'); return `${cardinal(Number(e))}${d ? ` PUNTO ${/^0/.test(d) ? 'CERO ' : ''}${cardinal(Number(d))}` : ''} POR CIENTO`; };
  const fechaLetras = (f) => { if (!f) return ''; const [a, m, d] = f.split('-').map(Number); return `${cardinal(d)} (${d}) DE ${MESES[m - 1]} DEL AÑO ${cardinal(a)} (${a})`; };
  const edad = (f, a = hoy()) => (f ? Number(a.slice(0, 4)) - Number(f.slice(0, 4)) - (a.slice(5) < f.slice(5) ? 1 : 0) : null);
  // CUI de 13 dígitos en letras, por grupos: 2227 89948 0101.
  const cui = (d) => { const x = String(d || '').replace(/\D/g, ''); if (x.length !== 13) return ''; const g = [x.slice(0, 4), x.slice(4, 9), x.slice(9)], l = (s) => `${'CERO '.repeat(s.match(/^0*/)[0].length === s.length ? s.length - 1 : s.match(/^0*/)[0].length)}${cardinal(Number(s))}`; return `${g.map(l).join(', ')} (${g.join(' ')})`; };
  const finca = (g) => { const d = g.datos || {}; return g.clase === 'INMUEBLE' ? [d.finca && `FINCA ${d.finca}`, d.folio && `FOLIO ${d.folio}`, d.libro && `DEL LIBRO ${d.libro}`, d.catastro && `CATASTRO ${d.catastro}`, d.direccion && `UBICADA EN ${d.direccion}`].filter(Boolean).join(', ') || g.descripcion : [g.descripcion, d.marca && `MARCA ${d.marca}`, d.modelo && `MODELO ${d.modelo}`, d.placa && `PLACA ${d.placa}`].filter(Boolean).join(', '); };
  // x: datos del crédito o la solicitud (codigo, fecha, monto, tasa, tasa_mora, plan, garantias, liquido, meses_interes…); a: asociado; l: empresa.
  function valores(ctx, B, x, a, l) {
    const p = x.plan || [], vence = p.at(-1)?.fecha_pago, gs = x.garantias || [], fi = gs.find((g) => g.clase === 'FIADOR'), c1 = p[0], par = B.par || {};
    const f = l?.fecha_nacimiento_representante;
    return {
      EMPRESA: l?.razon_social || C.empresaDe(ctx), 'EMPRESA NIT': l?.nit, 'EMPRESA DIRECCIÓN': l?.direccion, 'EMPRESA TELÉFONO': l?.telefonos,
      'ACREEDOR NOMBRE': l?.representante_legal, 'ACREEDOR DPI': l?.documento_representante, 'ACREEDOR DPI EN LETRAS': cui(l?.documento_representante), 'ACREEDOR EDAD': f ? cardinal(edad(f)) : '', 'ACREEDOR ESTADO CIVIL': l?.estado_civil_representante,
      ASOCIADO: a.nombre, 'ASOCIADO CÓDIGO': a.codigo, 'ASOCIADO DPI': a.documento, 'ASOCIADO DPI EN LETRAS': cui(a.documento), 'ASOCIADO NIT': a.nit, 'ASOCIADO EDAD': a.fecha_nacimiento ? cardinal(edad(a.fecha_nacimiento)) : '', 'ASOCIADO ESTADO CIVIL': a.estado_civil, 'ASOCIADO PROFESIÓN': C.nombreDe(B.listas, a.profesion_id), 'ASOCIADO NACIONALIDAD': a.nacionalidad, 'ASOCIADO DIRECCIÓN': a.direccion, 'ASOCIADO TELÉFONO': [a.telefono, a.telefono_2].filter(Boolean).join(' / '), 'ASOCIADO CORREO': a.correo,
      CÓDIGO: x.codigo, 'TIPO DE CRÉDITO': C.nombreDe(B.tipos, x.tipo_id), DESTINO: B.n(x.destino_id), AMORTIZACIÓN: C.nombreDe(B.amort, x.amortizacion_id), NOTARIO: C.nombreDe(B.terceros, x.notario_id), ASESOR: C.nombreDe(B.terceros, x.colaborador_id),
      MONTO: fmt.monto(num(x.monto)), 'MONTO EN LETRAS': dinero(x.monto), 'LÍQUIDO': x.liquido == null ? '' : fmt.monto(x.liquido), CUOTAS: p.length || '', 'CUOTAS EN LETRAS': p.length ? cardinal(p.length) : '',
      'INTERÉS ANUAL': num(x.tasa) ? `${r2(x.tasa)}%` : '', 'INTERÉS MENSUAL': num(x.tasa) ? `${r2(num(x.tasa) / 12)}%` : '', 'INTERÉS MENSUAL EN LETRAS': num(x.tasa) ? pct(num(x.tasa) / 12) : '', 'MORA MENSUAL': num(x.tasa_mora) ? `${r2(num(x.tasa_mora) / 12)}%` : '', 'MORA MENSUAL EN LETRAS': num(x.tasa_mora) ? pct(num(x.tasa_mora) / 12) : '',
      'MESES ANTICIPADOS': x.meses_interes == null ? '' : String(num(x.meses_interes)), 'MESES ANTICIPADOS EN LETRAS': x.meses_interes == null ? '' : cardinal(num(x.meses_interes)), 'GASTO DIARIO': num(par.gasto_diario) ? fmt.monto(num(par.gasto_diario)) : '', 'GASTO DIARIO EN LETRAS': num(par.gasto_diario) ? dinero(par.gasto_diario) : '',
      'CUOTA MENSUAL': c1 ? fmt.monto(r2(num(c1.interes) + num(c1.capital) + num(c1.otros))) : '', 'PRIMERA CUOTA': dia(x.primera_cuota), 'DÍA DE PAGO': x.primera_cuota ? String(Number(x.primera_cuota.slice(8))) : '', FECHA: dia(x.fecha), 'FECHA EN LETRAS': fechaLetras(x.fecha), VENCIMIENTO: dia(vence), 'VENCIMIENTO EN LETRAS': fechaLetras(vence), HOY: dia(hoy()), 'HOY EN LETRAS': fechaLetras(hoy()),
      GARANTÍA: gs.filter((g) => g.clase !== 'FIADOR').map(finca).filter(Boolean).join('; Y, '), 'TIPO DE GARANTÍA': B.n(x.garantia_id), FIADOR: fi?.descripcion, 'FIADOR DPI': fi?.datos?.documento, 'FIADOR DPI EN LETRAS': cui(fi?.datos?.documento)
    };
  }
  const sinLetras = (k) => k.replace(/ EN LETRAS$/, '');
  const CLAVES = (t) => [...new Set([...t.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1].toUpperCase()))];
  const NOTA = 'Marcas: # título · **negrita** · [FIRMAS: A | B] · {{CAMPO}}. Los campos que el sistema no conoce se piden al generar.';
  const FIJOS = /^(ACREEDOR (?!EDAD)|EMPRESA|NOTARIO|CUENTAS|BURÓ|LUGAR$|PENALIZACIÓN|PLAZO FORZOSO|CARTA DE PAGO)/; // se recuerdan por empresa

  // ---------------- Generar ----------------
  function cuerpo(texto, v) {
    const pon = (s) => esc(s).replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, k) => { const x = v[k.toUpperCase()]; return x == null || x === '' ? '______________________' : esc(String(x)); }).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    return texto.split(/\r?\n/).map((l) => {
      const t = l.trim(); if (!t) return '';
      if (/^#\s*/.test(t)) return `<h1>${pon(t.replace(/^#\s*/, ''))}</h1>`;
      const f = t.match(/^\[FIRMAS:\s*(.+)\]$/i); if (f) return `<div class="firmas">${f[1].split('|').map((x) => `<div>${pon(x.trim())}</div>`).join('')}</div>`;
      return `<p class="t">${pon(t)}</p>`;
    }).join('');
  }
  const EST = '<style>p.t{text-align:justify;font-size:12.5px;line-height:1.55;margin:0 0 9px}.firmas{break-inside:avoid}</style>';
  function word(titulo, html) {
    const h = html.replace(/<style>.*?<\/style>/s, '').replace(/<h1>/g, '<h1 style="text-align:center;font-size:14pt">').replace(/<div class="firmas">(.*?)<\/div><\/div>|<div class="firmas">((?:<div>.*?<\/div>)+)<\/div>/gs, (m) => `<br><br><br><table width="100%"><tr>${[...m.matchAll(/<div>(.*?)<\/div>/g)].map((x) => `<td align="center" style="border-top:1px solid #000">${x[1]}</td>`).join('')}</tr></table>`);
    const u = URL.createObjectURL(new Blob([`﻿<html xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>@page{size:21.59cm 27.94cm;margin:2.5cm}body{font:12pt Arial}p{text-align:justify;line-height:1.5}</style></head><body>${h}</body></html>`], { type: 'application/msword' })), a = document.createElement('a');
    a.href = u; a.download = `${titulo}.doc`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  async function generar(ctx, B, s) {
    const [ps, x, a, l, par] = await Promise.all([C.leerTodo(() => ctx.sb.from('cre_plantillas').select('*').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('codigo').order('id')), s.datos(), dato(ctx.sb.from('cre_asociados').select('*').eq('id', s.asociado_id).single()), dato(ctx.sb.from('localidades').select('*').eq('id', ctx.sel.loc).maybeSingle()), dato(ctx.sb.from('cre_parametros').select('id, datos_documentos').eq('localidad_id', ctx.sel.loc).maybeSingle())]);
    const V = valores(ctx, B, x, a, l), fijos = par?.datos_documentos || {}, IVE = { id: 0, nombre: 'DATOS PARA EL IVE SIMPLIFICADO' }, todas = [...ps, IVE];
    const pide = (p) => { if (!p?.texto) return []; return [...new Set(CLAVES(p.texto).filter((k) => !V[k]).map(sinLetras))].filter((k) => !V[k]); }; // «X EN LETRAS» se pide como X y se convierte
    C.ventana({ titulo: 'Generar documento', sub: `${x.codigo} · ${a.nombre}`, ancho: 'cre-ancho', textoBoton: 'Generar', valor: { p: todas[0].id, formato: 'IMPRIMIR', ...Object.fromEntries(Object.entries(fijos).map(([k, y]) => [`c_${k}`, y])) }, cambio: (k) => k === 'p', nota: 'Lo que quede vacío sale con línea para llenarlo a mano.',
      campos: (v) => { const p = todas.find((y) => y.id === v.p), ks = pide(p); return [{ k: 'p', t: 'Documento', tipo: 'sel', op: todas.map((y) => [y.id, y.nombre]), req: true, ancho: 3 }, ...(p?.id ? [{ k: 'formato', t: 'Formato', tipo: 'sel', op: [['IMPRIMIR', 'Imprimir o PDF'], ['WORD', 'Word']], req: true }] : []), ...(ks.length ? [{ tipo: 'seccion', t: 'Datos que faltan' }, ...ks.map((k) => ({ k: `c_${k}`, t: (k.charAt(0) + k.slice(1).toLowerCase()).replace(/\bdpi\b/, 'DPI'), ancho: ks.length > 12 ? 1 : 2, max: 500 }))] : [])]; },
      guardar: async (v) => {
        const p = todas.find((y) => y.id === v.p); if (!p.id) { ive(ctx, B, x, a, l); return true; }
        const w = { ...V }; for (const k of pide(p)) w[k] = v[`c_${k}`] || '';
        for (const k of CLAVES(p.texto)) if (!w[k] && / EN LETRAS$/.test(k)) { const b = String(w[sinLetras(k)] || ''), n = Number(b.replace(/[Q,\s]/g, '')); w[k] = /DPI/.test(k) ? cui(b) : b && Number.isFinite(n) ? (/PENALIZACIÓN|MONTO|VALOR|CARTA DE PAGO/.test(k) ? dinero(n) : cardinal(n)) : ''; }
        for (const k of pide(p)) { const n = Number(String(w[k]).replace(/[Q,\s]/g, '')); if (/PENALIZACIÓN|CARTA DE PAGO/.test(k) && w[k] && Number.isFinite(n)) w[k] = fmt.monto(n); }
        const guarda = Object.fromEntries(pide(p).filter((k) => FIJOS.test(k) && w[k]).map((k) => [k, w[k]]));
        if (ctx.ed && par && Object.keys(guarda).some((k) => fijos[k] !== guarda[k])) await dato(ctx.sb.from('cre_parametros').update({ datos_documentos: { ...fijos, ...guarda } }).eq('id', par.id));
        const h = cuerpo(p.texto, w), t = `${p.nombre} ${x.codigo}`;
        if (v.formato === 'WORD') word(t, h); else C.imprimir(p.nombre, `${EST}${h}`, { locId: ctx.sel.loc, orgId: ctx.sel.org, original: true });
        return true;
      } });
  }
  // Datos en el orden de los numerales del formulario simplificado: hoja de apoyo, no sustituye al oficial.
  function ive(ctx, B, x, a, l) {
    const G = C.impG, e = a.ficha?.empleo || {}, i = a.ficha?.ive || {}, si = (v) => (v == null || v === '' ? '' : v === true || v === 'SÍ' ? 'SÍ' : 'NO');
    C.imprimir('Datos para el formulario IVE simplificado', `${C.impEST}<h1>Datos para el inicio de relaciones simplificado</h1><h2>${esc(x.codigo)} · Asociado: ${esc(a.codigo)} · Persona individual</h2><p class="t">Hoja de apoyo para llenar el formulario oficial de la Intendencia de Verificación Especial; no lo sustituye.</p>
      <h3>1 a 3. Lugar, fecha y persona obligada</h3>${G([['Fecha', dia(hoy())], ['3.1 Razón social y nombre comercial', [l?.razon_social, l?.nombre_comercial].filter(Boolean).join(' · '), 1], ['3.2 Agencia', l?.codigo]])}
      <h3>4. Datos del solicitante</h3>${G([['4.1 Primer apellido', a.primer_apellido], ['Segundo apellido', a.segundo_apellido], ['Apellido de casada', a.apellido_casada], ['Primer nombre', a.primer_nombre], ['Otros nombres', a.segundo_nombre], ['4.2 Tipo de documento', a.tipo_documento], ['Número', a.documento], ['4.2.2 Lugar de emisión', ''], ['4.3 Fecha de nacimiento', dia(a.fecha_nacimiento)], ['4.4 Nacionalidad', a.nacionalidad], ['4.6 Estado civil', a.estado_civil], ['4.7 Profesión u oficio', C.nombreDe(B.listas, a.profesion_id)], ['NIT', a.nit], ['Teléfonos', [a.telefono, a.telefono_2].filter(Boolean).join(' / ')], ['4.8 Dirección particular', a.direccion, 1], ['4.9 Persona expuesta políticamente', si(i.pep)], ['4.10 Actúa en nombre propio', si(i.nombre_propio)]])}
      <h3>5. Información económica</h3>${G([['5.1 Actividad económica', a.trabaja ? 'RELACIÓN DE DEPENDENCIA O NEGOCIO' : ''], ['Puesto', e.puesto], ['5.2 Empresa o negocio', e.empresa, 1], ['5.3 Dirección', e.direccion, 1], ['5.4 Ingresos mensuales Q', num(a.ingresos) ? fmt.monto(num(a.ingresos)) : ''], ['5.5 Egresos mensuales Q', num(a.egresos) ? fmt.monto(num(a.egresos)) : '']])}
      <h3>6. Producto o servicio</h3>${G([['6.1 Producto', `CRÉDITO · ${C.nombreDe(B.tipos, x.tipo_id)}`, 1], ['Monto Q', fmt.monto(num(x.monto))], ['Destino', B.n(x.destino_id)], ['6.2 Firmantes adicionales', ''], ['6.3 Más de cinco operaciones al mes', ''], ['6.3.1 Actividad que las justifica', '', 1]])}
      <div class="firmas"><div>Firma del solicitante</div><div>Empleado que llenó los datos</div><div>Empleado que los verificó</div></div>`, { locId: ctx.sel.loc, orgId: ctx.sel.org, original: true });
  }

  // ---------------- Plantillas ----------------
  async function plantillas(ctx, B) {
    const ps = await C.leerTodo(() => ctx.sb.from('cre_plantillas').select('*').eq('localidad_id', ctx.sel.loc).order('codigo').order('id')), de = (id) => ps.find((p) => p.id === id) || { id: 0, nombre: '', carpeta: 'COOPERATIVA', papeleria: null, texto: '', activo: true };
    const pon = (v, id) => { const p = de(id); Object.assign(v, { sel: p.id, nombre: p.nombre, papeleria: p.papeleria, carpeta: p.carpeta, texto: p.texto, activo: p.activo }); return v; };
    C.ventana({ titulo: 'Plantillas de documentos', sub: C.empresaDe(ctx), ancho: 'cre-ancho', textoBoton: 'Guardar plantilla', nota: NOTA, valor: pon({}, ps[0]?.id || 0), cambio: (k, v) => { if (k === 'papeleria') { v.carpeta = carpetaDe(v.papeleria); return true; } if (k !== 'sel') return false; pon(v, v.sel); return true; },
      campos: [{ k: 'sel', t: 'Plantilla', tipo: 'sel', op: [...ps.map((p) => [p.id, `${p.codigo} · ${p.nombre}${p.activo ? '' : ' (inactiva)'}`]), [0, 'Nueva plantilla']], req: true, ancho: 2 }, { k: 'nombre', t: 'Nombre', req: true, ancho: 2 }, { k: 'papeleria', t: 'Tipo de papelería', tipo: 'sel', op: B.nombres('PAPELERÍA'), ancho: 2 }, { k: 'carpeta', t: 'Carpeta', tipo: 'sel', op: CARPETAS, req: true }, { k: 'activo', t: 'Activa', tipo: 'check' }, { k: 'texto', t: 'Texto', tipo: 'area', filas: 14, max: 60000, min: true, req: true, ancho: 4 }],
      guardar: async (v) => {
        const d = { nombre: v.nombre, papeleria: v.papeleria, carpeta: v.carpeta, texto: v.texto, activo: !!v.activo };
        await dato(v.sel ? ctx.sb.from('cre_plantillas').update(d).eq('id', v.sel) : ctx.sb.from('cre_plantillas').insert({ ...d, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: Math.max(0, ...ps.map((p) => p.codigo)) + 1 }));
        aviso('Plantilla guardada'); return true;
      } });
  }

  // s: { organizacion_id, localidad_id, asociado_id, solicitud_id, credito_id, codigo, docs, datos() }; listo(): vuelve a leer.
  C.accionDocumento = async (a, el, ctx, B, s, listo) => {
    if (!a.startsWith('doc_')) return false;
    const x = s.docs?.find((y) => y.id === Number(el.dataset.i));
    if (a === 'doc_ver') await C.abrirDocumento(ctx.sb, x);
    if (a === 'doc_foto' && s.asociado && confirm(`¿Usar «${x.nombre}» como fotografía de ${s.asociado.nombre}?`)) {
      const { data, error } = await ctx.sb.storage.from(BUCKET).download(x.ruta); if (error) throw error;
      const b = await C.reducir(data); if (!b) throw new Error('No se pudo leer la imagen'); await C.guardarFoto(ctx, s.asociado, b); aviso('Fotografía guardada'); await listo();
    }
    if (a === 'doc_subir') elegir(ctx, B, s, el.dataset.p, listo);
    if (a === 'doc_generar') await generar(ctx, B, s);
    if (a === 'doc_plantillas') await plantillas(ctx, B);
    if (a === 'doc_quitar' && confirm(`¿Quitar «${x.nombre}»? No se puede deshacer.`)) { await dato(ctx.sb.from('cre_documentos').delete().eq('id', x.id)); await C.quitarArchivo(ctx.sb, x.ruta); aviso('Documento quitado'); await listo(); }
    return true;
  };
})();
