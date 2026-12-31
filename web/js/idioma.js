// Idioma del sistema: Español (bandera de Guatemala), English (bandera de Estados Unidos) o Deutsch (bandera de Alemania).
// El sistema está escrito en español; en los otros idiomas, esta capa reemplaza en pantalla cada texto, atributo
// (placeholder, title, aria-label) y mensaje (confirm/alert) con su traducción del diccionario
// js/i18n_en.js o js/i18n_de.js. Los datos que registran los usuarios (nombres, descripciones) no están en el diccionario
// y se quedan como se escribieron. Los textos con partes variables usan plantillas con {*}
// («{*} usuarios», «Se envió a {*} el enlace…»).
// El inicio de sesión siempre está en español y no tiene selector: el idioma se cambia dentro del sistema
// (barra superior; también en Canalización Clientes) y dura solo esa sesión de la pestaña (sessionStorage). Al volver a la pantalla de inicio de
// sesión (salir, sesión vencida o nueva conexión) regresa a español.
(function () {
  const CLAVE = 'fin-idioma';
  let idioma = 'es';
  try {
    localStorage.removeItem(CLAVE); // preferencia permanente de la versión anterior: ya no se usa
    const g = sessionStorage.getItem(CLAVE); idioma = g === 'en' || g === 'de' ? g : 'es';
  } catch { /* sin almacenamiento */ }
  const otro = idioma !== 'es', aleman = idioma === 'de';
  document.documentElement.lang = idioma;
  // El traductor del navegador (Edge, Chrome) no debe traducir encima de esta capa: los dos se peleaban el
  // mismo texto sin fin y la página dejaba de responder.
  document.documentElement.setAttribute('translate', 'no');
  document.documentElement.classList.add('notranslate');
  // El diccionario solo se descarga en el idioma elegido (este archivo se carga en <head>, antes del resto).
  // Misma carpeta y versión que este archivo («js/idioma.js?v=…» → «js/i18n_en.js?v=20261224zb…»).
  if (otro) document.write(`<script src="${(document.currentScript?.src || 'js/idioma.js').replace(/idioma\.js/, `i18n_${idioma}.js`)}"><\/script>`);

  const BANDERA_GT = '<svg viewBox="0 0 3 2" width="22" height="15" aria-hidden="true"><rect width="1" height="2" fill="#4997D0"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#4997D0"/><circle cx="1.5" cy="1" r=".2" fill="#6C9A3B"/></svg>';
  const BANDERA_US = '<svg viewBox="0 0 19 10" width="22" height="15" aria-hidden="true"><rect width="19" height="10" fill="#B22234"/><g fill="#fff"><rect y=".77" width="19" height=".77"/><rect y="2.31" width="19" height=".77"/><rect y="3.85" width="19" height=".77"/><rect y="5.39" width="19" height=".77"/><rect y="6.93" width="19" height=".77"/><rect y="8.47" width="19" height=".77"/></g><rect width="7.6" height="5.39" fill="#3C3B6E"/></svg>';
  const BANDERA_DE = '<svg viewBox="0 0 5 3" preserveAspectRatio="none" width="22" height="15" aria-hidden="true"><rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#DD0000"/><rect y="2" width="5" height="1" fill="#FFCC00"/></svg>';
  const boton = (id, nombre, titulo, bandera) => `<button type="button" data-idioma="${id}" class="${id === idioma ? 'actual' : ''}" aria-pressed="${id === idioma}" title="${titulo}">${bandera}<span>${nombre}</span></button>`;
  const selector = () => `<div class="idiomas notranslate" role="group" aria-label="Idioma / Language / Sprache">${boton('es', 'Español', 'Ver el sistema en español', BANDERA_GT)}${boton('en', 'English', 'View the system in English', BANDERA_US)}${boton('de', 'Deutsch', 'Das System auf Deutsch anzeigen', BANDERA_DE)}</div>`;
  function cambiar(nuevo) {
    if (nuevo === idioma) return;
    try { sessionStorage.setItem(CLAVE, nuevo); } catch { /* sin almacenamiento */ }
    location.reload();
  }

  // ---------- Traducción ----------
  const dic = () => (aleman ? window.I18N_DE : window.I18N_EN) || {};
  const tiene = (d, k) => Object.prototype.hasOwnProperty.call(d, k);
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const DIAS = aleman ? { lunes: 'Montag', martes: 'Dienstag', 'miércoles': 'Mittwoch', jueves: 'Donnerstag', viernes: 'Freitag', 'sábado': 'Samstag', domingo: 'Sonntag' }
    : { lunes: 'Monday', martes: 'Tuesday', 'miércoles': 'Wednesday', jueves: 'Thursday', viernes: 'Friday', 'sábado': 'Saturday', domingo: 'Sunday' };
  const MESES = aleman ? { enero: 'Januar', febrero: 'Februar', marzo: 'März', abril: 'April', mayo: 'Mai', junio: 'Juni', julio: 'Juli', agosto: 'August', septiembre: 'September', setiembre: 'September', octubre: 'Oktober', noviembre: 'November', diciembre: 'Dezember' }
    : { enero: 'January', febrero: 'February', marzo: 'March', abril: 'April', mayo: 'May', junio: 'June', julio: 'July', agosto: 'August', septiembre: 'September', setiembre: 'September', octubre: 'October', noviembre: 'November', diciembre: 'December' };
  // Abreviados: «26 dic 2026», «sáb 26 dic», «dic 2026».
  const CORTOS = Object.fromEntries('ene feb mar abr may jun jul ago sep oct nov dic'.split(' ').map((m, i) => [m, (aleman ? 'Jan Feb Mär Apr Mai Jun Jul Aug Sep Okt Nov Dez' : 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec').split(' ')[i]]));
  const DIA_CORTO = Object.fromEntries('lun mar mié jue vie sáb dom'.split(' ').map((d, i) => [d, (aleman ? 'Mo Di Mi Do Fr Sa So' : 'Mon Tue Wed Thu Fri Sat Sun').split(' ')[i]]));
  function fecha(k) {
    // «Martes, 10 de noviembre de 2026» · «10 de noviembre de 2026» · «noviembre 2026»
    let m = k.match(/^(?:([A-Za-zÁÉÍÓÚáéíóú]+),\s*)?(\d{1,2}) de ([a-záéíóú]+) de (\d{4})$/i);
    if (m && MESES[m[3].toLowerCase()]) {
      const d = m[1] ? DIAS[m[1].toLowerCase()] : null;
      if (m[1] && !d) return null;
      return aleman ? `${d ? `${d}, ` : ''}${m[2]}. ${MESES[m[3].toLowerCase()]} ${m[4]}` : `${d ? `${d}, ` : ''}${MESES[m[3].toLowerCase()]} ${m[2]}, ${m[4]}`;
    }
    m = k.match(/^(?:([a-záéíóú]{3})\.?,? )?(\d{1,2})(?: de |[ -])([a-z]{3,4})\.?(?:(?: de |[ -])(\d{4}))?$/i);
    if (m && CORTOS[m[3].toLowerCase().slice(0, 3)] && (m[3].length === 3 || /^sept$/i.test(m[3])) && (!m[1] || DIA_CORTO[m[1].toLowerCase()])) {
      const c = CORTOS[m[3].toLowerCase().slice(0, 3)], d = m[1] ? `${DIA_CORTO[m[1].toLowerCase()]}, ` : '';
      return aleman ? `${d}${m[2]}. ${c}${m[4] ? ` ${m[4]}` : ''}` : `${d}${c} ${m[2]}${m[4] ? `, ${m[4]}` : ''}`;
    }
    m = k.match(/^([a-z]{3})\.?[ -](\d{2}|\d{4})$/i);
    if (m && CORTOS[m[1].toLowerCase()]) return `${CORTOS[m[1].toLowerCase()]} ${m[2]}`;
    m = k.match(/^([a-záéíóú]+)(?: de)? (\d{4})$/i);
    if (m && MESES[m[1].toLowerCase()]) return `${MESES[m[1].toLowerCase()]} ${m[2]}`;
    return null;
  }

  // Plantillas con partes variables «{*}»: se indexan por su primera palabra fija (o la última, si empiezan con
  // «{*}») para no probarlas todas en cada texto.
  let indice = null;
  const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
  function prepararIndice() {
    indice = { ini: new Map(), fin: new Map(), libre: [] };
    const unir = (x) => x.split('{*}{*}{*}').join('{*}').split('{*}{*}').join('{*}').split('{*} {*} {*}').join('{*}').split('{*} {*}').join('{*}'); // comodines pegados: uno solo
    for (const [k0, v0] of Object.entries(dic())) {
      if (!k0.includes('{*}')) continue;
      const k = unir(k0), v = unir(v0);
      if (k.split('{*}').length !== v.split('{*}').length) continue;
      const partes = k.split('{*}');
      // Sin palabras propias («{*} del {*}») partiría los nombres de clientes y productos: no se usa.
      if (partes.length > 2 && !/[a-záéíóúñ]{2}/i.test(k.replace(/(^|[^a-záéíóúñ])(de|del|al|a|y|o|el|la|los|las|en|por|con)(?![a-záéíóúñ])/gi, '$1'))) continue;
      const ini = partes[0].trim(), fin = partes[partes.length - 1].trim();
      // Se busca por la primera o la última palabra completa; si el comodín va pegado a ellas («(3 de 7)», «5 días de mayo»), queda en «libre».
      const porIni = /^\s*\S+\s/.test(partes[0]), porFin = /\s\S+\s*$/.test(partes[partes.length - 1]);
      if (!ini && !fin && !/[a-záéíóúñ]{3}/i.test(partes.join(''))) continue;
      const x = { re: new RegExp(`^${partes.map(escRe).join('(.+?)')}$`), v, partes, fijo: partes.join('').length };
      if (!porIni && !porFin) { indice.libre.push(x); continue; }
      const mapa = porIni ? indice.ini : indice.fin;
      const w = porIni ? ini.split(' ')[0] : fin.split(' ').pop();
      if (!mapa.has(w)) mapa.set(w, []);
      mapa.get(w).push(x);
    }
    // La plantilla con más texto fijo (la más específica) se prueba primero.
    for (const m of [indice.ini, indice.fin]) for (const l of m.values()) l.sort((a, b) => b.fijo - a.fijo);
  }
  function plural(p) {
    const d = dic(), v = d[p.toLowerCase()] ?? d[p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()];
    return v && /^[A-Za-zÄÖÜäöüß]+$/.test(v) ? v : null;
  }
  function plantilla(k, conSeparador = false) {
    if (!indice) prepararIndice();
    const cand = [...(indice.ini.get(k.split(' ')[0]) || []), ...(indice.fin.get(k.split(' ').pop()) || []), ...(/^[(/+T]?\s?[\d−-]/.test(k) ? indice.libre : [])]
      .filter((x) => !conSeparador || x.partes.some((p) => / [·›] /.test(p))).sort((a, b) => b.fijo - a.fijo);
    // Primera vuelta: solo si se entienden todas las partes; segunda: se acepta una parte en minúsculas sin traducir.
    for (const estricta of [true, false]) siguiente: for (const { re, v, partes } of cand) {
      const m = k.match(re);
      if (!m) continue;
      // «Bodega Principal» o «Banco Industrial» son nombres propios escritos por el usuario, no «Bodega 5».
      if (partes.length === 2 && !partes[1] && /^(Bodega|Banco|Caja|Ruta|Sucursal|Zona|Sala|Cl[ií]nica|Farmacia|Centro|Cuenta|Tienda|Grupo|Regi[oó]n|Finca|Hotel) $/.test(partes[0]) && /^[A-Za-zÁÉÍÓÚÑáéíóúñ]{2}/.test(m[1]) && traducir(m[1]) == null) continue;
      const trozos = v.split('{*}');
      let r = trozos[0];
      for (let i = 1; i < trozos.length; i++) {
        const x = m[i] ?? '';
        // Plural armado con una letra («módulo{*}» + «s»): en alemán se busca la palabra en plural («Module»); si no está, queda en singular.
        const pal = aleman && /^e?s$/.test(x) ? partes[i - 1].match(/[a-záéíóúñ]+$/i)?.[0] : null;
        if (pal) { const p = plural(pal + x); if (p) r = r.replace(/[A-Za-zÄÖÜäöüß]+$/, () => p); }
        else {
          const t = traducir(x);
          // «Fecha de {*}» no debe partir una frase que no está en el diccionario («Fecha de la entrega» → «Date of la entrega»).
          if (t == null && /^(el|la|los|las|un|una|su|sus|al|del|de|con|sin|por|para|que|se|no|cada|este|esta|ese|esa) /i.test(x)) continue siguiente;
          if (t == null && estricta && /^[a-záéíóúñ]{3,}/.test(x)) continue siguiente;
          r += t ?? x;
        }
        r += trozos[i];
      }
      return r;
    }
    return null;
  }
  // La misma palabra según el módulo: «Créditos» es «Loans» en Créditos y «Credits» en contabilidad. El módulo es el del
  // menú donde está el texto o, si no, el de la pantalla abierta.
  const POR_MODULO = {
    creditos: { 'Créditos': ['Loans', 'Kredite'], 'Certificados': ['Certificates', 'Zertifikate'], 'Recibos de pago': ['Payment receipts', 'Zahlungsquittungen'] },
    crm: { Subir: ['Upload', 'Hochladen'], Marcar: ['Dial', 'Wählen'], Nosotros: ['We did', 'Wir'], Equipo: ['Team', 'Team'], Ventas: ['Sales', 'Vertrieb'], Ajustes: ['Settings', 'Einstellungen'], 'Etapas, permisos y API': ['Stages, permissions and API', 'Phasen, Berechtigungen und API'] },
    hospital: { Ingreso: ['Admission', 'Aufnahme'], Ingresos: ['Admissions', 'Aufnahmen'] },
    cultivo: { Clima: ['Climate', 'Klima'], Base: ['Basis', 'Grundlage'], Retirar: ['Remove', 'Entfernen'], Generales: ['General', 'Allgemein'], Nacimiento: ['Spring', 'Quelle'], Datos: ['Details', 'Daten'], Lote: ['Batch', 'Partie'], Lotes: ['Batches', 'Partien'], Local: ['Local', 'Inland'], Color: ['Color', 'Farbe'], Corte: ['Harvest', 'Ernte'], Finca: ['Farm', 'Farm'], Etapa: ['Stage', 'Phase'], Destino: ['Destination', 'Zielland'],
      'Nuevo lote': ['New batch', 'Neue Partie'], 'Lote guardado': ['Batch saved', 'Partie gespeichert'], Cajas: ['Boxes', 'Kisten'], Forma: ['Payment terms', 'Zahlungsart'], Medio: ['Method', 'Zahlungsmittel'], 'Crédito': ['Credit', 'Auf Ziel'], Diario: ['Daily', 'Täglich'], 'Por vencer': ['Due soon', 'Bald fällig'],
      'Revisión': ['Check', 'Kontrolle'], 'Envío': ['Shipping', 'Versand'], 'Nutrición': ['Nutrition', 'Düngung'], Enfermedad: ['Disease', 'Krankheit'], 'Aplicación': ['Application', 'Ausbringung'], Controles: ['Controls', 'Kontrollen'], Concepto: ['Item', 'Posten'], Notas: ['Notes', 'Notizen'], Documento: ['Document', 'Dokument'],
      'Fecha de salida': ['Departure date', 'Versanddatum'], 'Motivo del rechazo': ['Reject reason', 'Ausschussgrund'], 'Operación': ['Operation', 'Vorgang'], 'PERSONAL': ['STAFF', 'PERSONAL'], Personal: ['Staff', 'Personal'], Placa: ['License plate', 'Kennzeichen'], Consultas: ['Queries', 'Abfragen'] },
    lotificaciones: { Lote: ['Lot', 'Grundstück'], Lotes: ['Lots', 'Grundstücke'], LOTE: ['LOT', 'GRUNDSTÜCK'], LOTES: ['LOTS', 'GRUNDSTÜCKE'], CANCELADO: ['PAID OFF', 'ABBEZAHLT'] },
    distribucion: { TARDE: ['LATE', 'ZU SPÄT'], Tarde: ['Late', 'Zu spät'] }
  };
  let nodoActual = null, moduloMemo = '';
  const CRM = /\/(canalizacion)/.test(location.pathname);
  const moduloDe = () => CRM ? 'crm' : nodoActual?.closest?.('[data-modulo]')?.dataset.modulo || (location.hash.match(/^#\/([\w-]+)/) || [])[1] || '';
  const memo = new Map();
  function traducir(texto) {
    const k = norm(String(texto ?? ''));
    if (!k || !/[A-Za-zÁÉÍÓÚáéíóúÑñ]{2}/.test(k)) return null;
    const mod = moduloDe();
    if (mod !== moduloMemo) { memo.clear(); moduloMemo = mod; }
    const solo = k.replace(/:$/, ''), propio = POR_MODULO[mod]?.[solo] || (solo === 'Consultas' && !['clinicas', 'hospital'].includes(mod) ? ['Queries', 'Abfragen'] : null);
    if (propio) return propio[aleman ? 1 : 0] + (k.endsWith(':') ? ':' : '');
    // Palabra propia del módulo con su código: «Lote T26-01».
    const cod = POR_MODULO[mod] && k.match(/^(\S+) ([A-Z0-9-]*\d[A-Z0-9-]*)$/), pal = cod && POR_MODULO[mod][cod[1]];
    if (pal) return `${pal[aleman ? 1 : 0]} ${cod[2]}`;
    if (memo.has(k)) return memo.get(k);
    const r = buscar(k);
    if (memo.size > 20000) memo.clear();
    memo.set(k, r);
    return r;
  }
  function buscar(k) {
    const d = dic();
    if (tiene(d, k)) return d[k];
    // Puntuación final («Nombre:», «Organización *», «Guardando…»).
    let m = k.match(/^(.*?)(\s*[:*.…?!]+)$/);
    if (m && tiene(d, m[1])) return d[m[1]] + m[2];
    // «Enero a diciembre 2026».
    m = k.match(/^([A-Za-z]+) a ([A-Za-z]+ \d{4})$/);
    if (m && tiene(d, m[1])) { const h = fecha(m[2]) ?? traducir(m[2]); if (h) return `${d[m[1]]} ${aleman ? 'bis' : 'to'} ${h}`; }
    // Fechas largas.
    if (/\d/.test(k)) { const f = fecha(k); if (f) return f; }
    // Marca o número delante: «✓ Terminada», «● Etapa actual», «5. Floración».
    m = k.match(/^(✓|●|\d{1,2}\.) (.+)$/);
    if (m) { const t = traducir(m[2]); if (t != null) return `${m[1]} ${t}`; }
    // Lista de nombres con su referencia: «Análisis del agua (Finca 1); Pediluvio (Finca 2).».
    m = k.match(/^(.+?)([.…]?)$/);
    if (/; |\)[.…]$/.test(k)) {
      const tr = m[1].split('; ').map((p) => { const t = traducir(p); if (t != null) return t; const q = p.match(/^(.+) \((.+)\)$/), u = q && traducir(q[1]); return u == null ? null : `${u} (${traducir(q[2]) ?? q[2]})`; });
      if (tr.every((x) => x != null)) return tr.join('; ') + m[2];
    }
    let sep = k.match(/^· (.+)$/);
    if (sep) { const t = traducir(sep[1]); return t == null ? null : `· ${t}`; }
    sep = k.match(/^(.+) ·$/);
    if (sep) { const t = traducir(sep[1]); return t == null ? null : `${t} ·`; }
    // Continuación de una frase con parte en negrita («. Todos los módulos…», «: el detalle»).
    sep = k.match(/^([.,;:)]+) (.+)$/);
    if (sep) { const t = traducir(sep[2]); return t == null ? null : `${sep[1]} ${t}`; }
    // Una plantilla que ya incluye «·» o «›» va antes de partir el texto.
    const pro = k.match(/^(\S+) [A-Z0-9-]*\d[A-Z0-9-]* · /); // «Lote T26-01 · …» va por partes si el módulo tiene su propia palabra
    if (/ [·›] /.test(k) && !(pro && POR_MODULO[moduloMemo]?.[pro[1]])) { const t = plantilla(k, true); if (t != null) return t; }
    // Partes separadas por «·» («Panel · Administración»), cada una por su lado.
    if (k.includes(' · ')) {
      const partes = k.split(' · ');
      const tr = partes.map((p, i) => (i === 0 && p === 'PRUEBA' ? null : traducir(p))); // «PRUEBA · …» es el nombre de un registro de ejemplo
      if (tr.some((x) => x != null)) return partes.map((p, i) => tr[i] ?? p).join(' · ');
    }
    if (k.includes(' › ')) {
      const partes = k.split(' › '), tr = partes.map((p) => traducir(p));
      if (tr.some((x) => x != null)) return partes.map((p, i) => tr[i] ?? p).join(' › ');
    }
    m = k.match(/^([^:]{2,45}): ([\dQ−-].*)$/);
    if (m && tiene(d, m[1])) return `${d[m[1]]}: ${traducir(m[2]) ?? m[2]}`;
    // Avisos armados con varias oraciones: si todas están, cada una por su lado.
    if (/[.!?] [A-ZÁÉÍÓÚÑ¿¡0-9]/.test(k)) {
      const tr = k.replace(/([.!?]) (?=[A-ZÁÉÍÓÚÑ¿¡0-9])/g, '$1|~|').split('|~|').map((x) => traducir(x));
      if (tr.every((x) => x != null)) return tr.join(' ');
    }
    m = k.match(/^([\d,.]+) a ([\d,.]+) de ([\d,.]+)$/); // paginación: «1 a 8 de 20»
    if (m) return aleman ? `${m[1]} bis ${m[2]} von ${m[3]}` : `${m[1]} to ${m[2]} of ${m[3]}`;
    const t = plantilla(k);
    if (t != null) return t;
    // Rangos «01/01/2026 al 31/12/2026» y contadores «1–20 de 45».
    if (/\d (al|de) \d/.test(k)) {
      const x = k.replace(/(^| )(d)el (?=\d{2}\/\d{2}\/\d{4} al )/gi, (z, e, c) => { const w = aleman ? 'vom ' : 'from '; return e + (c === 'D' ? w[0].toUpperCase() + w.slice(1) : w); }).replace(/(\d{2}\/\d{2}\/\d{4}) al (?=\d{2}\/\d{2}\/\d{4})/g, `$1 ${aleman ? 'bis' : 'to'} `).replace(/^(\(?\d[\d,.]*(?:[–-]\d[\d,.]*)?) de (\d[\d,.]*\)?)$/, `$1 ${aleman ? 'von' : 'of'} $2`);
      if (x !== k) return traducir(x) ?? x;
    }
    // «Etiqueta: valor» (parámetros de los reportes): la etiqueta del diccionario y el valor, si también está.
    m = k.match(/^([^:]{2,45}): (.+)$/);
    if (m && tiene(d, m[1])) return `${d[m[1]]}: ${traducir(m[2]) ?? m[2]}`;
    return null;
  }
  const conEspacios = (orig, nuevo) => orig.match(/^\s*/)[0] + nuevo + orig.match(/\s*$/)[0];

  const SALTAR = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT']);
  const ATRIBUTOS = ['placeholder', 'title', 'aria-label', 'data-titulo'];
  const hechos = new WeakSet();
  // Freno contra ciclos: el texto que puso esta capa no se vuelve a procesar, y un nodo que otro programa
  // cambia una y otra vez se deja de traducir después de unas cuantas veces.
  const puesto = new WeakMap(), veces = new WeakMap();
  const MAX_VECES = 4;
  const excluido = (e) => SALTAR.has(e.tagName) || e.isContentEditable || e.classList?.contains('notranslate') || e.hasAttribute?.('data-no-traducir');
  function saltar(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement) if (excluido(e)) return true;
    return false;
  }
  function textoNodo(n, revisar = true) {
    if (hechos.has(n) || !n.nodeValue || !n.parentElement || n.parentElement.tagName === 'TEXTAREA' || (revisar && saltar(n.parentElement))) return;
    if (puesto.get(n) === n.nodeValue) return;
    const k = (veces.get(n) || 0) + 1;
    if (k > MAX_VECES) return;
    nodoActual = n.parentElement;
    const t = traducir(n.nodeValue);
    nodoActual = null;
    if (t != null && t !== norm(n.nodeValue)) {
      veces.set(n, k);
      // Una opción sin «value» vale lo que dice su texto: se fija el valor en español para que se guarde y se filtre igual.
      const o = n.parentElement; if (o.tagName === 'OPTION' && !o.hasAttribute('value')) o.setAttribute('value', norm(n.nodeValue));
      hechos.add(n);
      n.nodeValue = conEspacios(n.nodeValue, t);
      puesto.set(n, n.nodeValue);
    }
  }
  function atributos(el, revisar = true) {
    if (revisar && saltar(el)) return;
    for (const a of ATRIBUTOS) {
      const v = el.getAttribute(a);
      if (!v || el[`_tr_${a}`] === v) continue;
      const t = traducir(v);
      if (t != null) { el[`_tr_${a}`] = t; el.setAttribute(a, t); }
    }
    if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) && el.value) { const t = traducir(el.value); if (t != null) el.value = t; }
  }
  function recorrer(raiz) {
    if (raiz.nodeType === 3) return textoNodo(raiz);
    if (raiz.nodeType !== 1 || saltar(raiz)) return;
    atributos(raiz, false);
    // Los elementos que no se traducen se saltan con todo su contenido.
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeType === 1 && excluido(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) textoNodo(n, false); else atributos(n, false); }
  }
  function iniciar() {
    recorrer(document.body);
    if (document.title) { const t = traducir(document.title); if (t) document.title = t; }
    new MutationObserver((cambios) => {
      for (const c of cambios) {
        if (c.type === 'childList') c.addedNodes.forEach(recorrer);
        else if (c.type === 'characterData') { if (puesto.get(c.target) === c.target.nodeValue) continue; hechos.delete(c.target); textoNodo(c.target); }
        else if (c.type === 'attributes') atributos(c.target);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATRIBUTOS });
  }

  // Mensajes del navegador (confirmaciones y alertas): cada línea por separado.
  // Primero el mensaje completo (el diccionario guarda los mensajes de varias líneas unidos); si no, línea por línea.
  const lineas = (s) => traducir(s) ?? String(s ?? '').split('\n').map((l) => { const t = traducir(l); return t != null ? conEspacios(l, t) : l; }).join('\n');
  if (otro) {
    const c = window.confirm.bind(window), a = window.alert.bind(window), p = window.prompt.bind(window);
    window.confirm = (s) => c(lineas(s));
    window.alert = (s) => a(lineas(s));
    window.prompt = (s, v) => p(lineas(s), v);
    // Lectura en voz (reportes gerenciales, asistente): se traduce el texto y se lee con una voz del idioma elegido.
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      const hablar = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (u) => {
        try {
          const t = lineas(u.text);
          if (t) u.text = t;
          u.lang = aleman ? 'de-DE' : 'en-US';
          const voz = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(idioma));
          u.voice = voz || null;
        } catch { /* se lee como venga */ }
        return hablar(u);
      };
    }
  }

  // Botones de idioma: solo en la barra superior del sistema, a la par de la fecha.
  function ponerSelectores() {
    const f = document.getElementById('fecha');
    const propios = document.querySelectorAll('.idiomas-aqui'); // Canalización Clientes y páginas de marcaje
    propios.forEach((x) => { x.outerHTML = selector(); });
    if (f && !propios.length && !f.parentElement.querySelector('.idiomas')) f.insertAdjacentHTML('afterend', selector());
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-idioma]'); if (b) cambiar(b.dataset.idioma); });
  }
  // Cuando aparece el formulario de inicio de sesión (salir, sesión vencida, nueva conexión) el idioma vuelve a
  // español: en otro idioma se recarga la página en español.
  function vigilarAcceso() {
    const acceso = document.getElementById('acceso'), entrar = document.getElementById('f-entrar');
    if (!acceso || !entrar) return;
    const revisar = () => {
      if (acceso.hidden || entrar.hidden) return;
      try { sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
      if (otro) location.reload();
    };
    new MutationObserver(revisar).observe(acceso, { attributes: true, subtree: true, attributeFilter: ['hidden'] });
    revisar();
  }
  document.addEventListener('DOMContentLoaded', () => { ponerSelectores(); vigilarAcceso(); if (otro) iniciar(); });

  // Reportes. PDF: el documento que se va a imprimir (otro marco) se traduce completo antes de imprimirse.
  function documento(d) {
    if (!otro || !d?.body) return;
    d.documentElement.lang = idioma;
    if (d.title) d.title = traducir(d.title) ?? d.title;
    recorrerDoc(d.body);
  }
  function recorrerDoc(raiz) {
    const w = raiz.ownerDocument.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && excluido(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = traducir(n.nodeValue); if (t != null) n.nodeValue = conEspacios(n.nodeValue, t); }
  }
  // Excel: los textos de las celdas y el nombre de cada hoja, antes de descargar el libro. Las fórmulas y los números no se tocan.
  function libro(wb) {
    if (!otro) return;
    const usados = new Set();
    wb.eachSheet((h) => {
      h.eachRow((r) => r.eachCell((c) => {
        if (c.isMerged && c.master !== c) return;
        const v = c.value;
        if (typeof v === 'string') { const t = traducir(v); if (t != null) c.value = t; }
        else if (v && Array.isArray(v.richText)) c.value = { ...v, richText: v.richText.map((x) => { const t = traducir(x.text); return t != null ? { ...x, text: conEspacios(x.text, t) } : x; }) };
      }));
      let n = (traducir(h.name) ?? h.name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
      if (usados.has(n)) n = h.name;
      usados.add(n);
      try { h.name = n; } catch { /* se queda con su nombre */ }
    });
  }
  // Gráfica en texto SVG (la que se convierte en imagen para el Excel).
  const svg = (s) => (otro ? s.replace(/>([^<>]+)</g, (z, x) => { const t = traducir(x.replace(/&amp;/g, '&')); return t != null ? `>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}<` : z; }) : s);
  // Días abreviados: «Mar» es martes y también marzo, por eso no van en el diccionario. dia('MAR', 'Mar') → «Tue» / «Di».
  const dia = (k, es) => (otro && DIA_CORTO[({ MIE: 'mié', SAB: 'sáb' }[k] || k).toLowerCase()]) || es;

  window.IDIOMA = {
    actual: () => idioma, ingles: idioma === 'en', aleman, otro, cambiar, documento, libro, svg, dia,
    dic: () => (otro ? dic() : null), t: (s) => (otro ? (traducir(s) ?? s) : s),
    elegir: (es, en, de) => (aleman ? de : otro ? en : es)
  };
})();
