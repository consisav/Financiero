// Administración · Procesos · Backup: respaldo de la información en un archivo JSON (comprimido
// si el navegador lo permite), por organización y localidad.
//   Parámetros: organización y localidad (empresa); «Todas» solo para administradores (y es lo que
//   trae por defecto el superadministrador), los demás respaldan únicamente su organización y su
//   localidad. Usuario y fecha (hora, minuto, segundo) automáticos. Destino: la carpeta de la
//   computadora o del servidor que corresponde a la ruta; en Chrome y Edge los archivos se guardan
//   ahí (la carpeta se recuerda y el navegador solo pide permiso), no en Descargas. En otros
//   navegadores, que no permiten escribir en carpetas, se descargan.
//   «Generar backup» lee cada tabla en páginas (respaldo_tablas / respaldo_datos), arma el archivo,
//   lo guarda y registra el respaldo en el historial.
//   Contenido: Base de datos (respaldo SQL leído de Supabase: un INSERT por tabla que se restaura en
//   el SQL Editor), Aplicativo (los archivos de la página: index.html, estilos y programas, en JSON
//   comprimido) o Todo (los dos archivos).
//   Diseño A: alcance y contenido, programación automática y destino en tres columnas; el historial
//   (manuales y automáticos, con su resultado) abajo.
//   Backup por organización y módulo (script 822): el Super Administrador Global lo guarda en
//   un backup por organización, BK_BDD_NOMBRE_DDMMAAAA, con un archivo por módulo, instrucciones, índice y ajuste de numeración;
//   BK_BDD_GENERAL_DDMMAAAA lleva lo compartido por todas.
//   Cada módulo es un archivo que se restaura solo; si algo falla, al continuar no se repiten los módulos terminados.
//   Backup automático (script 109): frecuencia diaria, semanal o mensual, día de la semana (semanal y
//   mensual; en la mensual, la semana del mes) y hora. Lo genera el servidor (pg_cron de Supabase) a esa hora
//   aunque nadie esté conectado; su resultado (exitoso, o el error con su detalle) queda en el historial, y el
//   archivo se copia comprimido a la carpeta de destino cuando se abre la app en esta computadora (Chrome y
//   Edge con la carpeta elegida y permiso; si falta el permiso, el botón «Copiar a la carpeta»).
(function () {
  const { esc } = window.UI;
  const POR_PAGINA = 1000;
  const fechaHora = (f) => new Date(f).toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(',', '');
  const sello = (f) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guatemala', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(f); const v = (t) => p.find((x) => x.type === t).value; return `${v('year')}${v('month')}${v('day')}_${v('hour')}${v('minute')}${v('second')}`; };
  const tamano = (n) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;
  const leerLocal = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const guardarLocal = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
  // La carpeta de destino se recuerda en IndexedDB (un FileSystemDirectoryHandle no cabe en localStorage).
  const almacen = (modo, fn) => new Promise((ok) => {
    try {
      const r = indexedDB.open('fin-backup', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('carpeta');
      r.onsuccess = () => {
        // Si no se puede guardar o leer (por ejemplo, el navegador no deja guardar la carpeta), se sigue sin recordarla.
        try {
          const t = r.result.transaction('carpeta', modo);
          const q = fn(t.objectStore('carpeta'));
          t.oncomplete = () => { r.result.close(); ok(q.result ?? null); };
          t.onerror = () => { r.result.close(); ok(null); };
          t.onabort = () => { r.result.close(); ok(null); };
        } catch { r.result.close(); ok(null); }
      };
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
  const leerCarpeta = (clave = 'destino') => almacen('readonly', (st) => st.get(clave));
  const guardarCarpeta = (h, clave = 'destino') => almacen('readwrite', (st) => st.put(h, clave));
  // Los backups de toda la base y todo el aplicativo que genera el Super Administrador (manuales y automáticos) van
  // siempre a esta carpeta. El navegador no deja escribir en una ruta escrita: la carpeta se elige una vez y se recuerda
  // (clave «total»); se comprueba que se llame FINANCIERO.
  const RUTA_TOTAL = 'D:\\BACKUP CLOUDE\\TOTAL\\FINANCIERO';
  const NOMBRE_TOTAL = 'FINANCIERO';
  const diaCarpeta = (f) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guatemala', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(f)); const v = (t) => p.find((x) => x.type === t).value; return `${v('day')}${v('month')}${v('year')}`; };
  const carpetaDia = (tipo, f) => `BK_${tipo}_${diaCarpeta(f)}`;   // tipo: BDD (Supabase) o APL (GitHub)
  const esSuper = () => { const p = window.FIN.perfil?.(); return !!(window.FIN.esAdmin?.() && p?.rol_id === 'superadministrador'); };
  const ultimaCarpeta = (ruta) => (ruta || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop().replace(/:$/, '');

  // ---------- Organización › módulo (script 822) ----------
  const MODULOS = { '01': 'Administración', '02': 'Contabilidad', '03': 'Caja y Bancos', '04': 'Facturación/Ventas', '05': 'Compras', '06': 'Integraciones SAT', '07': 'Activos Fijos', '08': 'Nóminas, Planillas y RRHH', '09': 'Presupuesto y Flujo', 10: 'Importaciones y exportaciones', 11: 'Inventarios', 12: 'Almacenes y Logística', 13: 'Distribución y Rutas', 14: 'Administración de Cultivos', 15: 'Administración Avícola', 16: 'Administración de Concentrados', 17: 'Créditos Cooperativa', 18: 'Lotificaciones', 19: 'Hospital', 20: 'Clínicas Médicas', 21: 'Canalización Clientes' };
  const deCarpeta = (c) => { const [o, m = ''] = String(c || '').split('/'); return { o, m, no: o.slice(0, 2), nombre: o.startsWith('00 ') ? 'General' : o.slice(3), modulo: (o === 'APL' ? SISTEMAS : MODULOS)[m.slice(0, 2)] || m.slice(3) }; };
  const PARTE_GRUPO = 100 * 1048576;   // un módulo muy grande se divide en archivos de hasta 100 MB (sin comprimir)
  const INICIO_SQL = 'begin;\nset session_replication_role = replica;\n', FIN_SQL = '\nset session_replication_role = origin;\ncommit;\n';
  const cabeceraGrupo = (c, cuando, quien, n) => { const d = deCarpeta(c); return ['-- Backup de la base de datos · Financiero CONSISAV (Supabase)', `-- Generado: ${fechaHora(cuando)} (hora de Guatemala) · ${quien}`, `-- Organización: ${d.o} · Módulo: ${d.m}${n ? ` · Parte ${n}` : ''}`,
    '-- Restaurar: primero BK_BDD_GENERAL, después la organización y al final 99_AJUSTAR_NUMERACION.sql. No duplica lo que ya existe.', '', INICIO_SQL].join('\n'); };
  // Backup de cada organización: BK_BDD_NOMBRE_DDMMAAAA. Si dos organizaciones se llaman igual, se agrega su código para no mezclarlas.
  const limpio = (t) => t.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').toUpperCase();
  let repetidas = new Set();
  const marcarRepetidas = (cs) => { const v = new Map(); [...new Set(cs.map((c) => deCarpeta(c).o))].forEach((o) => { const k = limpio(deCarpeta(o).nombre); v.set(k, (v.get(k) || 0) + 1); }); repetidas = new Set([...v].filter(([, n]) => n > 1).map(([k]) => k)); };
  const carpetaOrg = (c, cuando) => { const d = deCarpeta(c), k = limpio(d.nombre); return `BK_BDD_${k}${repetidas.has(k) ? `_${d.no}` : ''}_${diaCarpeta(cuando)}`; };
  const nombreGrupo = (c, cuando, n) => { const d = deCarpeta(c); return `${carpetaOrg(c, cuando)}_${d.m.slice(0, 2)}_${limpio(d.m.slice(3))}_${sello(cuando).slice(-6)}${n ? `_parte${String(n).padStart(2, '0')}` : ''}.sql`; };
  const gzip = (blob) => new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  // Escribe en carpeta › sub › sub… (las crea si no existen).
  async function escribirEn(raiz, subs, nombre, blob) {
    let dir = raiz; for (const x of subs) dir = await dir.getDirectoryHandle(x, { create: true });
    const h = await dir.getFileHandle(nombre, { create: true }), w = await h.createWritable(); await w.write(blob); await w.close();
  }
  // Arma los archivos de un módulo: junta los textos y guarda una parte cada vez que se llena.
  function escritor(carpetaM, cuando, quien, comprimir, guardar) {
    let buf = [], largo = 0, n = 0; const hechos = [];
    const cerrar = async (ultimo) => {
      const num = ultimo && !n ? 0 : n + 1, nombre = nombreGrupo(carpetaM, cuando, num) + (comprimir ? '.gz' : '');
      const b0 = new Blob([cabeceraGrupo(carpetaM, cuando, quien, num), ...buf, FIN_SQL], { type: 'application/sql' }), blob = comprimir ? await gzip(b0) : b0;
      await guardar(nombre, blob); hechos.push({ nombre, bytes: blob.size }); n += 1; buf = []; largo = 0;
    };
    return { hechos, agregar: async (t) => { if (!t) return; if (largo && largo + t.length > PARTE_GRUPO) await cerrar(false); buf.push(new Blob([t])); largo += t.length; }, fin: () => (buf.length ? cerrar(true) : null) };
  }
  const nombreHechos = (xs) => (xs.length > 1 ? `${xs[0].nombre} … parte${String(xs.length).padStart(2, '0')}` : xs[0]?.nombre || '');
  // Varias tareas a la vez, sin pasar de n; si una falla, las demás terminan la que tienen y se detienen.
  async function aLaVez(xs, n, fn) { let i = 0, mal = null; await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (i < xs.length && !mal) { const x = xs[i++]; try { await fn(x, () => !!mal); } catch (e) { mal ||= e; } } })); if (mal) throw mal; }
  const LEEME = (cuando, ms) => { const d = deCarpeta(ms[0].carpeta), g = d.no === '00'; return `\ufeff${[g ? 'BACKUP DE LO COMPARTIDO POR TODAS LAS ORGANIZACIONES' : `BACKUP DE LA ORGANIZACIÓN ${Number(d.no)} · ${d.nombre}`, carpetaOrg(ms[0].carpeta, cuando), `Generado: ${fechaHora(cuando)} (hora de Guatemala)`, '', `Módulos: ${ms.length}   Registros: ${ms.reduce((t, m) => t + m.registros, 0).toLocaleString('en-US')}`, '',
    ...(g ? ['Lleva las tablas generales del sistema y los registros que no pertenecen a ninguna organización.'] : ['Lleva todos los registros de la organización, con todas sus localidades, en un archivo por módulo.', 'Solo aparecen los módulos que tienen registros.']), 'El número al final de cada archivo es la hora del backup: si hay varios del mismo día, usa los de una misma hora.', '',
    'PARA RESTAURAR, con psql (o en el SQL Editor de Supabase si el archivo es pequeño):', '1. Crea la estructura con los scripts de supabase/migrations, si la base está vacía.', '2. Ejecuta los archivos de BK_BDD_GENERAL del mismo día.', '3. Ejecuta los archivos de la organización (o solo el módulo que necesites).', '   Si un módulo tiene varias partes, en orden: parte01, parte02…', '4. Ejecuta 99_AJUSTAR_NUMERACION.sql para que los registros nuevos sigan la numeración.', '', 'Lo que ya existe en la base no se duplica ni se cambia.'].join('\r\n')}\r\n`; };
  const INDICE = (ms) => `\ufeff${[['Organización', 'Módulo', 'Archivo', 'Tablas', 'Registros', 'Bytes'], ...ms.flatMap((m) => m.hechos.map((h, i) => [m.carpeta.split('/')[0], m.carpeta.split('/')[1], h.nombre, i ? '' : m.tablas, i ? '' : m.registros, h.bytes]))].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n')}\r\n`;
  const NUMERACION = `-- Después de restaurar: deja la numeración interna de cada tabla en el último registro, para que los nuevos no choquen.\ndo $$ declare r record; m bigint; begin\n  for r in select c.relname as t, a.attname as c, pg_get_serial_sequence(format('public.%I', c.relname), a.attname) as s from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped\n    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and pg_get_serial_sequence(format('public.%I', c.relname), a.attname) is not null loop\n    execute format('select max(%I) from public.%I', r.c, r.t) into m;\n    if m is not null then perform setval(r.s, greatest(m, (select coalesce(last_value, 1) from pg_sequences where format('%I.%I', schemaname, sequencename) = r.s))); end if;\n  end loop;\nend $$;\n`;
  // Instrucciones, índice y numeración de una organización, cuando ya están todos sus módulos.
  async function guias(raiz, cuando, ms) {
    const xs = [...ms].sort((a, b) => a.carpeta.localeCompare(b.carpeta)), subs = [carpetaOrg(xs[0].carpeta, cuando)];
    await escribirEn(raiz, subs, '00_LEEME.txt', new Blob([LEEME(cuando, xs)])); await escribirEn(raiz, subs, `00_INDICE_${sello(cuando).slice(-6)}.csv`, new Blob([INDICE(xs)])); await escribirEn(raiz, subs, '99_AJUSTAR_NUMERACION.sql', new Blob([NUMERACION]));
  }
  // Automático generado por organización y módulo: un archivo por módulo, leyendo varias partes a la vez.
  async function copiarGrupos(sb, x, indice, raiz, comprimir, avance) {
    marcarRepetidas(indice.map((g) => g.carpeta));
    const cuando = new Date(x.inicio || Date.now()), ms = []; let listos = 0;
    await aLaVez(indice, 2, async (g, parar) => {
      const sub = [carpetaOrg(g.carpeta, cuando)], w = escritor(g.carpeta, cuando, 'proceso programado', comprimir, (nombre, blob) => escribirEn(raiz, sub, nombre, blob));
      for (let i = g.desde; i <= g.hasta; i += 4) {
        if (parar()) return;
        const ts = await Promise.all([0, 1, 2, 3].filter((k) => i + k <= g.hasta).map(async (k) => { for (let v = 1; ; v++) { const { data, error } = await sb.rpc('backup_automatico_trozo', { p_id: x.id, p_orden: i + k }); if (!error && data != null) return data; if (v >= 3) throw new Error(error?.message || `Falta la parte ${i + k} del backup.`); await new Promise((ok) => setTimeout(ok, 900 * v)); } }));
        for (const t of ts) await w.agregar(t);
      }
      await w.fin(); ms.push({ carpeta: g.carpeta, tablas: Number(g.tablas), registros: Number(g.registros), hechos: w.hechos }); listos += 1; avance?.(listos, indice.length, g.carpeta);
    });
    for (const o of new Set(ms.map((m) => deCarpeta(m.carpeta).o))) await guias(raiz, cuando, ms.filter((m) => deCarpeta(m.carpeta).o === o));
  }

  // ---------- Aplicativo por sistema: BK_APL_SISTEMA_DDMMAAAA ----------
  const SISTEMAS = { ...MODULOS, '00': 'General', 99: 'Base de datos (scripts)' };
  const POR_ID = { administracion: '01', contabilidad: '02', 'caja-bancos': '03', facturacion: '04', compras: '05', sat: '06', 'activos-fijos': '07', nominas: '08', 'presupuesto-flujo': '09', comercio: '10', inventarios: '11', almacenes: '12', distribucion: '13', cultivo: '14', avicola: '15', concentrados: '16', creditos: '17', lotificaciones: '18', hospital: '19', clinicas: '20', odontologia: '20', canalizacion: '21' };
  // Programas, estilos y páginas por el inicio de su nombre; gana la primera regla que coincide.
  const POR_NOMBRE = [['14', /^(cultivo|catalogo_cultivo|inventario_cultivo|kardex_cultivo)/], ['01', /^(acceso_sistemas|administracion|backup|datos_personas|depuracion_empresas|generar_usuario|geografia|modulos|organizaciones|permisos_rol|roles_modulos|tickets|usuarios|control_interno|parametros|monedas|replicacion)/],
    ['02', /^(contabilidad|cuentas|partidas|tipos_cuenta|tipos_partida|cierre_mes|cierre_preliminar|sintesis_cierres|integraciones_cierre|objetos_contables|lineas_contables|gestion_contable|corporativo)/], ['03', /^(bancos|cajas|cheques|disponibilidad)/],
    ['04', /^(ventas|analisis_ventas|ganancia_neta|factura_fel|gestion_comercial|reportes_comerciales)/], ['05', /^(compras|analisis_compras|filtro_proveedor)/], ['06', /^(sat_|fel_|carga_xml_fel|lector_factura)/], ['07', /^activos_fijos/], ['08', /^(nominas|marcaje|mis_tareas|registrar_actividades|salarios)/],
    ['09', /^(presupuesto|rubros_presupuesto)/], ['10', /^comercio/], ['11', /^(inventario|etiquetas)/], ['12', /^almacen/], ['13', /^(distribucion|mensajes_piloto|redactar_piloto|avisar_pilotos|geolocalizar|tiempos_ruta)/], ['15', /^avicola/], ['16', /^concentrados/], ['17', /^creditos/], ['18', /^lotificaciones/], ['19', /^hospital/], ['20', /^(clinicas|salud)/], ['21', /^canalizacion/]];
  // Sistema de cada archivo del repositorio. Lo que usan varios sistemas (inicio, menú, estilos, idiomas…) va en General: ningún archivo se queda fuera.
  function sistemaDe(ruta) {
    let m = ruta.match(/^web\/(?:manuales|img\/portadas)\/(?:.*\/)?([^/.]+)\.\w+$/); if (m) return POR_ID[m[1]] || '00';
    m = ruta.match(/^supabase\/functions\/([^/]+)\//); if (!m && ruta.startsWith('supabase/')) return '99';
    m ||= ruta.match(/^web\/(?:js\/|css\/)?([^/]+)$/); if (!m) return '00';
    const n = m[1].replace(/-/g, '_'); return POR_NOMBRE.find(([, r]) => r.test(n))?.[0] || '00';
  }
  const carpetaSistema = (no, cuando) => `BK_APL_${limpio(SISTEMAS[no].normalize('NFD').replace(/[\u0300-\u036f]/g, ''))}_${diaCarpeta(cuando)}`;

  // Copia a la carpeta (o descarga) los backups automáticos exitosos que aún no se copiaron. Con pedir=false
  // solo copia si el navegador ya tiene permiso (al entrar a la app); con pedir=true lo solicita (botón).
  // Contenido de un backup automático: por partes (script 513), para no traer cientos de MB en una sola
  // respuesta (eso congelaba la pestaña). Sin el script 513 solo se copian los pequeños.
  const PARTE = 4 * 1048576;
  const AUTO_MAX = 25 * 1048576;
  async function contenidoAutomatico(sb, x) {
    const partes = [];
    if (Number(x.partes) > 0) {
      // Backup generado por partes en el servidor (script 529): cada parte se lee y se guarda aparte.
      for (let i = 0; i <= Number(x.partes); i++) {
        const { data, error } = await sb.rpc('backup_automatico_trozo', { p_id: x.id, p_orden: i });
        if (error) return null;
        if (data) partes.push(new Blob([data]));
      }
      return partes.length ? new Blob(partes, { type: 'application/sql' }) : null;
    }
    for (let desde = 0; ; desde += PARTE) {
      const { data, error } = await sb.rpc('backup_automatico_parte', { p_id: x.id, p_desde: desde, p_largo: PARTE });
      if (error) {
        if (desde === 0 && Number(x.bytes || 0) <= AUTO_MAX) {
          const r = await sb.rpc('backup_automatico_contenido', { p_id: x.id });
          return r.error || !r.data ? null : new Blob([r.data], { type: 'application/sql' });
        }
        return null;
      }
      if (data) partes.push(new Blob([data]));
      if (!data || data.length < PARTE) break;
    }
    return partes.length ? new Blob(partes, { type: 'application/sql' }) : null;
  }
  async function pendientesAuto(sb, campos) {
    const base = () => sb.from('respaldos_automaticos').select(campos + ', partes').eq('estado', 'EXITOSO').is('copiado_en', null).or('contenido.not.is.null,partes.gt.0').order('inicio');
    const r = await base();
    if (!r.error) return r;
    return sb.from('respaldos_automaticos').select(campos).eq('estado', 'EXITOSO').is('copiado_en', null).not('contenido', 'is', null).order('inicio');
  }
  async function copiarPendientes({ pedir = false, soloPequenos = false, carpetaDada = null, avance = null } = {}) {
    const sb = window.FIN.sb;
    const { data: lista0, error } = await pendientesAuto(sb, 'id, archivo, bytes, inicio');
    const lista = (lista0 || []).filter((x) => !soloPequenos || Number(x.bytes || 0) <= AUTO_MAX);
    if (error || !lista.length) return 0;
    // Super Administrador: a la carpeta fija de los backups totales (D:\BACKUP CLOUDE\TOTAL\FINANCIERO).
    const sup = esSuper();
    const carpeta = carpetaDada || (typeof window.showDirectoryPicker === 'function' ? (sup ? await leerCarpeta('total') : await leerCarpeta()) : null);
    if (sup && !carpeta && !pedir) return 0;
    if (carpeta) {
      let p = await carpeta.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted' && pedir) p = await carpeta.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') return 0;
    } else if (!pedir) return 0;
    const comprimir = typeof window.CompressionStream === 'function';
    const ruta = sup && carpeta ? RUTA_TOTAL : leerLocal('fin.backup.ruta') || carpeta?.name || 'Descargas';
    let n = 0;
    for (const x of lista) {
      if (carpeta) {
        const { data: indice } = await sb.rpc('backup_automatico_indice', { p_id: x.id });
        if (indice?.length) {
          const base = sup && carpeta.name.toLowerCase() === NOMBRE_TOTAL.toLowerCase() ? RUTA_TOTAL : ruta;
          await copiarGrupos(sb, x, indice, carpeta, comprimir, avance);
          await sb.rpc('backup_copiado', { p_id: x.id, p_ruta: base }); n += 1; continue;
        }
      }
      const blob0 = await contenidoAutomatico(sb, x);
      if (!blob0) continue;
      const nombre = x.archivo + (comprimir ? '.gz' : '');
      const blob = comprimir ? await new Response(blob0.stream().pipeThrough(new CompressionStream('gzip'))).blob() : blob0;
      let rutaX = ruta;
      if (carpeta) {
        // Super Administrador: en la carpeta del día del backup (BK_BDD_DDMMAAAA) dentro de FINANCIERO.
        let dir = carpeta;
        if (sup && carpeta.name.toLowerCase() === NOMBRE_TOTAL.toLowerCase()) { const sub = carpetaDia('BDD', x.inicio || Date.now()); dir = await carpeta.getDirectoryHandle(sub, { create: true }); rutaX = `${RUTA_TOTAL}\\${sub}`; }
        const h = await dir.getFileHandle(nombre, { create: true });
        const w = await h.createWritable(); await w.write(blob); await w.close();
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
      await sb.rpc('backup_copiado', { p_id: x.id, p_ruta: carpeta ? rutaX : 'Descargas' });
      n += 1;
    }
    return n;
  }
  window.BACKUP_AUTO = { copiarPendientes, pendientesAuto };

  // ---------- Aplicativo: el repositorio completo de GitHub en un .zip ----------
  // Lista los archivos de la rama main (una consulta a la API) y descarga cada uno de raw.githubusercontent.com
  // (ambos permiten leerse desde la app). El .zip se arma en el navegador, comprimido archivo por archivo.
  const REPO = 'consisav/Financiero', RAMA = 'main';
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  async function desinflar(b) {
    if (typeof window.CompressionStream !== 'function') return null;
    try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; }
  }
  // archivos: [{ ruta, datos: Uint8Array }] → Blob .zip (UTF-8, deflate cuando reduce el tamaño).
  async function armarZip(archivos, fecha = new Date()) {
    const enc = new TextEncoder(), partes = [], central = [];
    const hora = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | Math.floor(fecha.getSeconds() / 2);
    const dia = ((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate();
    let pos = 0;
    for (const a of archivos) {
      const nombre = enc.encode(a.ruta), crc = crc32(a.datos);
      const comp = await desinflar(a.datos);
      const usar = comp && comp.length < a.datos.length ? comp : a.datos, metodo = usar === a.datos ? 0 : 8;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, metodo, true);
      h.setUint16(10, hora, true); h.setUint16(12, dia, true); h.setUint32(14, crc, true); h.setUint32(18, usar.length, true);
      h.setUint32(22, a.datos.length, true); h.setUint16(26, nombre.length, true); h.setUint16(28, 0, true);
      partes.push(h.buffer, nombre, usar);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, metodo, true);
      c.setUint16(12, hora, true); c.setUint16(14, dia, true); c.setUint32(16, crc, true); c.setUint32(20, usar.length, true); c.setUint32(24, a.datos.length, true);
      c.setUint16(28, nombre.length, true); c.setUint32(42, pos, true);
      central.push(c.buffer, nombre);
      pos += 30 + nombre.length + usar.length;
    }
    const tamCentral = central.reduce((t, x) => t + x.byteLength, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true);
    fin.setUint32(12, tamCentral, true); fin.setUint32(16, pos, true);
    return new Blob([...partes, ...central, fin.buffer], { type: 'application/zip' });
  }
  // Lee el repositorio: { commit, archivos }. avance(n, total, ruta) informa el progreso.
  async function leerRepositorio(avance) {
    const r = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${RAMA}?recursive=1`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(r.status === 403 ? 'GitHub limitó las consultas por ahora (403): intenta de nuevo en unos minutos.' : `No se pudo leer el repositorio de GitHub (HTTP ${r.status}).`);
    const arbol = await r.json();
    const commit = arbol.sha || '';
    const lista = (arbol.tree || []).filter((x) => x.type === 'blob');
    const archivos = new Array(lista.length);
    let n = 0;
    const bajar = async (i) => {
      const x = lista[i];
      for (let intento = 1; ; intento++) {
        try {
          const q = await fetch(`https://raw.githubusercontent.com/${REPO}/${commit || RAMA}/${x.path.split('/').map(encodeURIComponent).join('/')}`, { cache: 'no-store' });
          if (!q.ok) throw new Error(`HTTP ${q.status}`);
          archivos[i] = { ruta: x.path, datos: new Uint8Array(await q.arrayBuffer()) };
          break;
        } catch (e) { if (intento >= 3) throw new Error(`No se pudo descargar ${x.path} de GitHub: ${e.message}`); await new Promise((ok) => setTimeout(ok, 800 * intento)); }
      }
      n += 1; avance?.(n, lista.length, x.path);
    };
    // 6 descargas a la vez.
    let sig = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (sig < lista.length) await bajar(sig++); }));
    return { commit, archivos };
  }

  window.PANTALLAS = window.PANTALLAS || {};
  window.PANTALLAS.backup = function (cont) {
    const sb = window.FIN.sb;
    const yo = window.FIN.perfil();
    const admin = window.FIN.esAdmin();
    const superadmin = admin && yo.rol_id === 'superadministrador';
    let organizaciones = [];
    let localidades = [];
    let historial = [];        // un elemento por backup, con sus archivos (organización › módulo)
    let verH = null, verO = null;   // backup y organización elegidos en el historial
    let programacion = null;   // backup_programacion (undefined = falta el script 109)
    let pendientes = [];       // backups automáticos por copiar a la carpeta
    let permiso = 'prompt';    // permiso del navegador sobre la carpeta
    const prog = {};           // cambios de la programación aún sin guardar
    let carpeta = null;      // carpeta en uso (File System Access): la normal o la fija del backup total
    let carpetaNormal = null, carpetaTotal = null;
    // Backup total: Super Administrador con todas las organizaciones y todas las localidades.
    const esTotal = () => superadmin && !sel.org && !sel.loc;
    const rutaActual = () => esTotal() ? RUTA_TOTAL : leerLocal('fin.backup.ruta');
    const usarCarpeta = async () => {
      carpeta = esTotal() ? carpetaTotal : carpetaNormal;
      permiso = 'prompt';
      if (carpeta) { try { permiso = await carpeta.queryPermission({ mode: 'readwrite' }); } catch { permiso = 'prompt'; } }
    };
    let trabajando = false;
    let comprimirArchivo = true;
    // Tarjetas de configuración: resumidas; se abren con «Editar» para cambiarlas.
    const abierta = { alcance: false, prog: false, destino: !superadmin && !leerLocal('fin.backup.ruta') };
    const guardado = leerLocal('fin.backup.contenido');
    const contenido = { app: guardado === 'app' || guardado === 'todo', bd: guardado !== 'app' };
    const CONTENIDOS = [
      { k: 'app', icono: 'ti-brand-github', nombre: 'Aplicativo', nota: 'Repositorio de GitHub (.zip)' },
      { k: 'bd', icono: 'ti-database', nombre: 'Base de datos', nota: 'Tablas y registros' },
      { k: 'todo', icono: 'ti-stack-2', nombre: 'Todo', nota: 'Aplicativo y base de datos' }
    ];
    const marcado = (k) => k === 'todo' ? contenido.app && contenido.bd : contenido[k];
    const tipoArchivo = (n) => /^(backup_aplicativo_|BK_APL_)/.test(n) ? 'Aplicativo' : /^backup_todo_/.test(n) ? 'Todo' : 'Base de datos';
    // Página de respaldos del proyecto en el panel de Supabase.
    const proyecto = (window.FIN_CONFIG?.supabaseUrl || window.CONFIG?.supabaseUrl || '').match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] || '';
    const panelBackups = proyecto ? `https://supabase.com/dashboard/project/${proyecto}/database/backups/scheduled` : 'https://supabase.com/dashboard/projects';
    // El superadministrador respalda por defecto todas las organizaciones y todas las localidades.
    const sel = superadmin ? { org: '', loc: '' } : { org: yo.organizacion_id ? String(yo.organizacion_id) : '', loc: yo.localidad_id ? String(yo.localidad_id) : '' };
    const puedeCarpeta = typeof window.showDirectoryPicker === 'function';
    const puedeComprimir = typeof window.CompressionStream === 'function';

    const org = (id) => organizaciones.find((o) => String(o.id) === String(id));
    const loc = (id) => localidades.find((l) => String(l.id) === String(id));
    const coincide = () => { const r = ultimaCarpeta(rutaActual()); return !r || !carpeta || r.toLowerCase() === carpeta.name.toLowerCase(); };
    const elegirCarpeta = async () => {
      const total = esTotal();
      const h = await window.showDirectoryPicker({ id: total ? 'fin-backup-total' : 'fin-backup', mode: 'readwrite', ...(carpeta ? { startIn: carpeta } : {}) });
      if (total && h.name.toLowerCase() !== NOMBRE_TOTAL.toLowerCase()) {
        const e = new Error(`El backup total del Super Administrador va siempre a ${RUTA_TOTAL}: elegiste la carpeta «${h.name}». Elige la carpeta ${NOMBRE_TOTAL} dentro de D:\\BACKUP CLOUDE\\TOTAL.`);
        e.name = 'CarpetaIncorrecta'; throw e;
      }
      if (total) { carpetaTotal = h; await guardarCarpeta(h, 'total'); } else { carpetaNormal = h; await guardarCarpeta(h); }
      carpeta = h;
    };

    async function iniciar() {
      const [o, l] = await Promise.all([
        sb.from('organizaciones').select('id, codigo, nombre').order('codigo'),
        sb.from('localidades').select('id, codigo, nombre_comercial, organizacion_id').order('organizacion_id').order('correlativo')
      ]);
      organizaciones = o.data || [];
      if (puedeCarpeta) { carpetaNormal = await leerCarpeta(); carpetaTotal = await leerCarpeta('total'); }
      await usarCarpeta();
      localidades = l.data || [];
      if (!admin && (!yo.organizacion_id || !yo.localidad_id)) {
        cont.innerHTML = '<section class="panel"><p class="vacio">Tu usuario no tiene organización y localidad asignadas: pide a un administrador que las asigne para poder generar un backup.</p></section>';
        return;
      }
      await cargarHistorial();
      pintar();
    }

    async function cargarHistorial() {
      const [h, p, a] = await Promise.all([
        sb.from('respaldos').select('id, fecha, origen, usuario, archivo, ruta, tablas, registros, bytes, estado, detalle, organizacion_id, localidad_id, automatico_id, lote, carpeta').order('fecha', { ascending: false }).limit(1000),
        sb.from('backup_programacion').select('*').eq('id', 1).maybeSingle(),
        pendientesAuto(sb, 'id, inicio, estado, archivo, bytes, detalle')
      ]);
      const filas = h.error ? null : h.data || [], autos = [...new Set((filas || []).map((r) => r.automatico_id).filter(Boolean))].slice(0, 30);
      const { data: res } = autos.length ? await sb.from('respaldos_automaticos').select('id, inicio, resumen').in('id', autos).not('resumen', 'is', null) : { data: [] };
      historial = filas && agrupar(filas, new Map((res || []).map((x) => [x.id, x])));
      programacion = p.error ? undefined : p.data || null;
      pendientes = a.error ? [] : a.data || [];
    }

    // Un backup puede tener muchos archivos: se juntan por su lote (o, en los anteriores, por el sello de fecha y hora del nombre).
    function agrupar(filas, resumenes) {
      const g = new Map(); filas.forEach((r) => { const k = r.automatico_id ? `a${r.automatico_id}` : r.lote || r.archivo.match(/\d{8}_\d{6}/)?.[0] || `r${r.id}`; if (!g.has(k)) g.set(k, []); g.get(k).push(r); });
      if (filas.length === 1000 && g.size > 1) g.delete([...g.keys()].pop());   // el más antiguo podría venir incompleto
      return [...g].map(([id, xs]) => {
        const a = xs[0], au = resumenes.get(a.automatico_id), rs = au?.resumen, dia = new Date(au?.inicio || a.fecha), ok = xs.filter((r) => r.estado !== 'ERROR'), mal = xs.find((r) => r.estado === 'ERROR');
        if (rs) marcarRepetidas(Object.keys(rs));
        const archivos = rs ? Object.entries(rs).map(([c, v]) => ({ carpeta: c, archivo: nombreGrupo(c, dia, 0), ruta: /^SERVIDOR/.test(a.ruta || '') ? '' : `${a.ruta}\\${carpetaOrg(c, dia)}`, tablas: v.t, registros: v.r, bytes: v.b, estado: 'EXITOSO', servidor: true })) : xs;
        const s1 = (k) => ok.reduce((t, r) => t + Number(r[k] || 0), 0), cs = archivos.map((r) => r.carpeta).filter((c) => c && !c.startsWith('APL/')), terminado = !mal || (ok.length && ok[0].fecha > mal.fecha);
        return { ...a, id, archivos: [...archivos].sort((p, q) => String(p.carpeta || 'zz').localeCompare(String(q.carpeta || 'zz')) || p.archivo.localeCompare(q.archivo)), estado: terminado ? a.estado === 'ERROR' ? 'EXITOSO' : a.estado : 'ERROR', detalle: terminado ? '' : mal.detalle,
          contenidos: [...new Set(ok.length ? ok.map((r) => tipoArchivo(r.archivo)) : [tipoArchivo(a.archivo)])], orgs: new Set(cs.filter((c) => !c.startsWith('00 ')).map((c) => c.split('/')[0])).size, mods: cs.length,
          registros: s1('registros'), bytes: s1('bytes'), ruta: ok.find((r) => /BK_BDD/.test(r.ruta || ''))?.ruta.replace(/(BK_BDD_\d{8})(\\.*)?$/, '$1').replace(/\\BK_BDD_(?!\d{8}$)[^\\]*$/, '') || (a.ruta || '').replace(/\\BK_APL_(?!\d{8}$)[^\\]*$/, '') };
      }).sort((p, q) => (p.fecha < q.fecha ? 1 : -1)).slice(0, 60);
    }

    const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const SEMANAS = [[1, 'Primer'], [2, 'Segundo'], [3, 'Tercer'], [4, 'Cuarto'], [5, 'Último']];
    const resultado = (r) => r.estado === 'EN PROCESO'
      ? `<span class="pc-marca pendiente" title="${esc(r.detalle || '')}">En proceso</span>${r.detalle ? ` <small class="bu-proceso">${esc(r.detalle)}</small>` : ''}`
      : r.estado === 'ERROR'
      ? (r.detalle ? `<details class="bu-det"><summary><span class="pc-marca anulada">Error</span> <small class="bu-error">ver detalle</small></summary><pre>${esc(r.detalle)}</pre></details>` : '<span class="pc-marca anulada">Error</span>')
      : `<span class="pc-marca aprobada">Exitoso</span>`;

    function bloqueProgramacion() {
      if (programacion === undefined) return '<p class="vacio">Falta instalar en Supabase el script <b>20261106000109_backup_programado.sql</b> (backup automático).</p>';
      const p = { activo: false, frecuencia: 'DIARIA', dia_semana: 5, semana_mes: 1, hora: '22:00', ...(programacion || {}), ...prog };
      const dis = superadmin ? '' : 'disabled';
      const alcance = `${programacion?.organizacion_id ? `${org(programacion.organizacion_id)?.codigo ?? ''} · ${org(programacion.organizacion_id)?.nombre || ''}` : 'Todas las organizaciones'} · ${programacion?.localidad_id ? `${loc(programacion.localidad_id)?.codigo || ''} · ${loc(programacion.localidad_id)?.nombre_comercial || ''}` : 'todas las localidades'}`;
      return `
        <div class="bu-prog-cab">
          <label class="pc-check bu-activo"><input type="checkbox" name="p_activo" ${p.activo ? 'checked' : ''} ${dis}> Backup automático ${p.activo ? 'activo' : 'inactivo'}</label>
          <span class="pc-marca ${programacion?.activo ? 'aprobada' : 'pendiente'}">${programacion?.activo ? 'Programado' : 'Sin programar'}</span>
        </div>
        <div class="bu-frecuencia" role="radiogroup" aria-label="Frecuencia">${['DIARIA', 'SEMANAL', 'MENSUAL'].map((f) => `<label class="${p.frecuencia === f ? 'marcada' : ''}"><input type="radio" name="p_frecuencia" value="${f}" ${p.frecuencia === f ? 'checked' : ''} ${dis}> ${f.charAt(0) + f.slice(1).toLowerCase()}</label>`).join('')}</div>
        <div class="bu-prog-campos">
          ${p.frecuencia === 'MENSUAL' ? `<label class="campo"><span>Semana del mes</span><select name="p_semana" ${dis}>${SEMANAS.map(([v, t]) => `<option value="${v}" ${Number(p.semana_mes) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
          ${p.frecuencia !== 'DIARIA' ? `<label class="campo"><span>Día de la semana</span><select name="p_dia" ${dis}>${DIAS.map((d, i) => `<option value="${i + 1}" ${Number(p.dia_semana) === i + 1 ? 'selected' : ''}>${d}</option>`).join('')}</select></label>` : ''}
          <label class="campo"><span>Hora de ejecución</span><input type="time" name="p_hora" value="${esc(String(p.hora || '22:00').slice(0, 5))}" ${dis}></label>
        </div>
        <dl class="bu-prog-datos">
          <div class="bm-dato"><dt>Próximo backup</dt><dd><b>${programacion?.activo && programacion?.proximo ? esc(fechaHora(programacion.proximo)) : '—'}</b></dd></div>
          <div class="bm-dato"><dt>Último backup</dt><dd>${programacion?.ultimo ? `<b>${esc(fechaHora(programacion.ultimo))}</b> ${resultado({ estado: programacion.ultimo_estado, detalle: ['ERROR', 'EN PROCESO'].includes(programacion.ultimo_estado) ? programacion.ultimo_detalle : '' })}` : '<b>—</b>'}</dd></div>
          <div class="bm-dato bu-c2"><dt>Qué respalda</dt><dd><small>Base de datos · ${esc(alcance)}. Lo genera el servidor (Supabase) a la hora indicada, aunque nadie esté conectado, y se copia a la carpeta al abrir la app en esta computadora.</small></dd></div>
        </dl>
        ${superadmin ? `<div class="bu-prog-acc"><button type="button" class="boton primario-sm" data-guardar-prog><i class="ti ti-calendar-check" aria-hidden="true"></i> Guardar programación</button>
          <button type="button" class="boton secundario-sm" data-probar title="Genera ahora el backup automático en el servidor para comprobar que funciona"><i class="ti ti-player-play" aria-hidden="true"></i> Probar ahora</button></div>
          <p class="bu-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Al guardar se toma el alcance elegido a la izquierda.</p>` : '<p class="bu-nota">Solo el Super Administrador cambia la programación.</p>'}`;
    }

    const chipB = (t, cls = '') => `<span class="bu-chip ${cls}">${t}</span>`;
    const botonAbrir = (k) => `<button type="button" class="bu-abrir" data-bu-abrir="${k}" aria-expanded="${abierta[k]}">${abierta[k] ? '<i class="ti ti-chevron-up" aria-hidden="true"></i> Cerrar' : `<i class="ti ti-pencil" aria-hidden="true"></i> ${k === 'destino' ? 'Cambiar' : 'Editar'}`}</button>`;
    function frecuenciaTxt(p) {
      if (!p) return '';
      const dia = DIAS[Number(p.dia_semana) - 1] || '';
      return p.frecuencia === 'SEMANAL' ? `Semanal · ${dia}` : p.frecuencia === 'MENSUAL' ? `Mensual · ${(SEMANAS.find(([v]) => v === Number(p.semana_mes)) || [0, ''])[1]} ${dia.toLowerCase()}` : 'Diaria';
    }
    function resumenAlcance() {
      const o = sel.org ? org(sel.org) : null, l = sel.loc ? loc(sel.loc) : null;
      const que = CONTENIDOS.filter((c) => c.k !== 'todo' && contenido[c.k]).map((c) => chipB(`<i class="ti ${c.icono}" aria-hidden="true"></i> ${c.nombre}`, 'az'));
      return `<div class="bu-res">${chipB(esc(o ? `${o.codigo ?? ''} · ${o.nombre}` : 'Todas las organizaciones'))}${chipB(esc(l ? `${l.codigo || ''} · ${l.nombre_comercial || ''}` : sel.org ? 'Todas sus localidades' : 'Todas las localidades'))}
        ${que.join('') || chipB('Nada marcado', 'ma')}${puedeComprimir && comprimirArchivo ? chipB('<i class="ti ti-file-zip" aria-hidden="true"></i> Comprimido') : ''}</div>`;
    }
    function resumenProg() {
      if (programacion === undefined) return '<div class="bu-res"><span class="bu-nota bu-aviso">Falta instalar el script 109 (backup automático).</span></div>';
      const p = programacion;
      return `<div class="bu-res">${p?.activo ? chipB(`<i class="ti ti-circle-check" aria-hidden="true"></i> Activo · ${frecuenciaTxt(p)} · ${esc(String(p.hora || '').slice(0, 5))}`, 'ok') : chipB('Sin programar', 'ma')}
        <span class="bu-dato">Próximo <b>${p?.activo && p?.proximo ? esc(fechaHora(p.proximo)) : '—'}</b></span>
        <span class="bu-dato">Último <b>${p?.ultimo ? esc(fechaHora(p.ultimo)) : '—'}</b> ${p?.ultimo ? resultado({ estado: p.ultimo_estado, detalle: p.ultimo_detalle }) : ''}</span></div>`;
    }
    function resumenDestino() {
      const ruta = rutaActual();
      return `<div class="bu-res"><b class="bu-ruta" title="${esc(ruta)}">${ruta ? esc(ruta) : 'Sin ruta: el archivo se descarga'}</b>
        <span class="bu-dato">${puedeCarpeta ? (carpeta ? `<i class="ti ti-folder-check" aria-hidden="true"></i> Carpeta <b>${esc(carpeta.name)}</b> · ${permiso === 'granted' ? 'permiso concedido' : 'pedirá permiso'}${!coincide() ? ' · <span class="bu-aviso">no coincide con la ruta</span>' : ''}` : 'Sin carpeta elegida') : 'El navegador descarga el archivo'}</span></div>`;
    }
    function indicadores() {
      if (!historial || !historial.length) return '';
      const ok = historial.filter((r) => r.estado !== 'ERROR').length, u = historial[0];
      const k = (t, v, cls = '') => `<div class="bu-kpi ${cls}"><span>${t}</span><b>${v}</b></div>`;
      return `<div class="bu-kpis">${k('Backups en el historial', historial.length)}${k('Exitosos', ok, 'ok')}${k('Con error', historial.length - ok, historial.length - ok ? 'ro' : '')}
        ${k('Último', esc(fechaHora(u.fecha)))}${k('Tamaño del último', tamano(Number(u.bytes)))}${k('Registros del último', Number(u.registros || 0).toLocaleString('es-GT'))}</div>`;
    }
    // El historial usa todo el alto que queda en la pantalla.
    function ajustarHistorial() {
      const t = cont.querySelector('.bu-h'); if (!t || !t.isConnected) return;
      if (window.innerWidth <= 900) { t.style.height = ''; return; }
      const libre = window.innerHeight - t.getBoundingClientRect().top - window.scrollY - 24;
      t.style.height = `${Math.max(300, libre)}px`;
      const sobra = document.documentElement.scrollHeight - window.innerHeight;
      if (sobra > 0) t.style.height = `${Math.max(300, libre - sobra)}px`;
    }
    const nro = (v) => Number(v || 0).toLocaleString('es-GT');
    // Maestro: un renglón por backup. Detalle: sus organizaciones y, de la elegida, sus módulos.
    function bloqueHistorial() {
      if (historial === null) return '<p class="vacio">Falta instalar el script 49 (backup) en Supabase.</p>';
      if (!historial.length) return '<p class="tk-vacio"><i class="ti ti-database" aria-hidden="true"></i>Todavía no se ha generado ningún backup.</p>';
      const h = historial.find((x) => x.id === verH) || historial[0]; verH = h.id;
      const alcance = (r) => (r.localidad_id ? `${loc(r.localidad_id)?.codigo || ''} · ${loc(r.localidad_id)?.nombre_comercial || ''}` : r.organizacion_id && !r.carpeta ? `${org(r.organizacion_id)?.codigo ?? ''} · ${org(r.organizacion_id)?.nombre || ''}` : 'Todas las organizaciones');
      const gs = new Map(); h.archivos.forEach((r) => { const k = r.carpeta?.startsWith('APL/') ? 'zz Aplicativo' : r.carpeta ? r.carpeta.split('/')[0] : tipoArchivo(r.archivo) === 'Aplicativo' ? 'zz Aplicativo' : `zy ${alcance(r)}`; if (!gs.has(k)) gs.set(k, []); gs.get(k).push(r); });
      const os = [...gs].map(([k, xs]) => ({ k, xs, nombre: k.startsWith('00 ') ? 'General' : /^z/.test(k) ? k.slice(3) : `${Number(k.slice(0, 2))} · ${k.slice(3)}`, icono: k.startsWith('00 ') ? 'ti-world' : k === 'zz Aplicativo' ? 'ti-brand-github' : 'ti-building' })), o = os.find((x) => x.k === verO) || os[0]; verO = o?.k;
      const t = (xs, c) => xs.reduce((n, r) => n + Number(r[c] || 0), 0), porMod = o?.xs.some((r) => r.carpeta), apl = porMod && o.k === 'zz Aplicativo';
      return `<div class="pc-lineas bu-maestro"><table><thead><tr><th>Fecha y hora</th><th>Origen</th><th>Contenido</th><th>Alcance</th><th>Usuario</th><th>Carpeta</th><th class="num">Organizaciones</th><th class="num">Módulos</th><th class="num">Registros</th><th class="num">Tamaño</th><th>Resultado</th></tr></thead>
          <tbody>${historial.map((r) => `<tr data-bh="${esc(r.id)}" class="${r.id === h.id ? 'actual' : ''}${r.estado === 'ERROR' ? ' bu-fila-error' : ''}"><td class="fuerte">${esc(fechaHora(r.fecha))}</td><td>${r.origen === 'AUTOMÁTICO' ? '<span class="pc-tipo">Automático</span>' : 'Manual'}</td><td>${r.contenidos.length > 1 ? 'Base de datos y aplicativo' : r.contenidos[0]}</td><td>${esc(alcance(r.archivos.find((y) => !y.carpeta && y.organizacion_id) || { carpeta: r.orgs ? 1 : 0 }))}</td><td>${esc(r.usuario || '')}</td><td>${esc(r.ruta || '')}</td><td class="num">${r.orgs || '—'}</td><td class="num">${r.mods || '—'}</td><td class="num">${nro(r.registros)}</td><td class="num">${tamano(r.bytes)}</td><td>${resultado(r)}</td></tr>`).join('')}</tbody></table></div>
        <div class="bu-hd"><div class="bu-orgs" role="listbox" aria-label="Organizaciones">${os.map((x) => `<button type="button" role="option" aria-selected="${x === o}" data-bo="${esc(x.k)}" class="${x === o ? 'on' : ''}"><i class="ti ${x.icono}" aria-hidden="true"></i><span><b>${esc(x.nombre)}</b><small>${x.xs.some((r) => r.carpeta) ? `${x.xs.length} ${x.k === 'zz Aplicativo' ? 'sistemas' : x.xs.length === 1 ? 'módulo' : 'módulos'}` : `${x.xs.length} archivos`} · ${x.k === 'zz Aplicativo' ? `${nro(t(x.xs, 'tablas'))} archivos` : `${nro(t(x.xs, 'registros'))} registros`}</small></span><em>${tamano(t(x.xs, 'bytes'))}</em></button>`).join('')}</div>
          <div class="bu-det">${porMod && !apl && o.xs[0].ruta ? `<p class="bu-nom"><i class="ti ti-folder" aria-hidden="true"></i><b>${esc(o.xs[0].ruta.split('\\').find((x) => x.startsWith('BK_BDD_')) || '')}</b></p>` : ''}<div class="pc-lineas bu-mods"><table><thead><tr>${porMod ? (apl ? '<th>Sistema</th>' : '<th>Módulo</th>') : ''}<th>Archivo</th><th class="num">${apl ? 'Archivos' : 'Tablas'}</th>${apl ? '' : '<th class="num">Registros</th>'}<th class="num">Tamaño</th><th>Resultado</th></tr></thead>
            <tbody>${(o?.xs || []).map((r) => `<tr class="${r.estado === 'ERROR' ? 'bu-fila-error' : ''}">${porMod ? `<td class="fuerte">${esc(deCarpeta(r.carpeta).modulo)}</td>` : ''}<td>${esc(r.archivo)}</td><td class="num">${nro(r.tablas)}</td>${apl ? '' : `<td class="num">${nro(r.registros)}</td>`}<td class="num">${tamano(Number(r.bytes))}</td><td>${resultado(r)}</td></tr>`).join('')}</tbody></table></div></div></div>`;
    }
    function repintarHistorial() { const c = cont.querySelector('.bu-h'); if (!c) return; const y = c.querySelector('.bu-maestro')?.scrollTop || 0, z = c.querySelector('.bu-orgs')?.scrollTop || 0; c.innerHTML = bloqueHistorial(); if (c.querySelector('.bu-maestro')) { c.querySelector('.bu-maestro').scrollTop = y; c.querySelector('.bu-orgs').scrollTop = z; } }
    window.addEventListener('resize', () => ajustarHistorial());

    function pintar() {
      const locs = localidades.filter((l) => !sel.org || String(l.organizacion_id) === sel.org);
      if (sel.loc && !locs.some((l) => String(l.id) === sel.loc)) sel.loc = admin ? '' : sel.loc;
      cont.innerHTML = `
        <div class="bu-espacio bu-a">
          <form class="tk-form ta-form bm-form bu-form" novalidate>
            <header class="tk-titulo bm-titulo">
              <span class="tk-icono"><i class="ti ti-database-export" aria-hidden="true"></i></span>
              <div class="tk-titulo-texto"><small>Administración · Procesos</small><h2>Backup de la información</h2></div>
              <div class="tk-marcas">${superadmin ? '<span class="pc-marca definitiva"><i class="ti ti-shield-check" aria-hidden="true"></i> Super administrador: todas las organizaciones y localidades</span>' : admin ? '<span class="pc-marca definitiva"><i class="ti ti-shield-check" aria-hidden="true"></i> Administrador: puede respaldar todas</span>' : '<span class="pc-marca pendiente">Solo tu organización y localidad</span>'}
                <span class="bu-usuario"><i class="ti ti-user" aria-hidden="true"></i> ${esc((yo.usuario || '').toUpperCase())} · <b data-reloj>${esc(fechaHora(new Date()))}</b></span></div>
              <div class="tk-titulo-acciones">${contenido.bd ? `<a class="boton secundario-sm" href="${panelBackups}" target="_blank" rel="noopener" title="Respaldos del proyecto en el panel de Supabase"><i class="ti ti-external-link" aria-hidden="true"></i> Backups en Supabase</a>` : ''}
                ${superadmin ? '<button type="button" class="boton primario-sm" data-total title="Un backup por organización con todos sus módulos, y todo el aplicativo (GitHub), a D:\\BACKUP CLOUDE\\TOTAL\\FINANCIERO"><i class="ti ti-stack-2" aria-hidden="true"></i> Generar backup total</button>' : ''}
                <button type="submit" class="${superadmin ? 'boton secundario-sm' : 'boton primario-sm'}" data-generar><i class="ti ti-database-export" aria-hidden="true"></i> Generar backup ahora</button></div>
            </header>
            <p class="modal-error tk-error" role="alert"></p>
            ${panelFallo()}
            ${pendientes.length ? `<p class="tk-aviso bu-pendientes"><i class="ti ti-cloud-download" aria-hidden="true"></i> ${pendientes.length === 1 ? 'Hay 1 backup automático' : `Hay ${pendientes.length} backups automáticos`} del servidor por copiar a la carpeta${carpeta ? ` <b>${esc(carpeta.name)}</b>` : ''}.
              ${puedeCarpeta ? '<button type="button" class="boton primario-sm" data-copiar><i class="ti ti-copy" aria-hidden="true"></i> Copiar a la carpeta</button>' : '<button type="button" class="boton primario-sm" data-copiar><i class="ti ti-download" aria-hidden="true"></i> Descargar</button>'}</p>` : ''}

            <div class="bu-tarjetas">
              <section class="bm-bloque">
                <h3 class="ta-col-titulo"><i class="ti ti-building" aria-hidden="true"></i> Alcance y contenido ${botonAbrir('alcance')}</h3>
                ${resumenAlcance()}<div class="bu-edit" ${abierta.alcance ? '' : 'hidden'}>
                <label class="campo"><span>Organización</span><select name="org" ${admin && contenido.bd ? '' : 'disabled'}>
                  ${admin ? `<option value="" ${sel.org ? '' : 'selected'}>Todas las organizaciones</option>` : ''}
                  ${organizaciones.filter((o) => admin || String(o.id) === sel.org).map((o) => `<option value="${o.id}" ${String(o.id) === sel.org ? 'selected' : ''}>${o.codigo} · ${esc(o.nombre)}</option>`).join('')}</select></label>
                <label class="campo"><span>Localidad (empresa)</span><select name="loc" ${admin && contenido.bd ? '' : 'disabled'}>
                  ${admin ? `<option value="" ${sel.loc ? '' : 'selected'}>${sel.org ? 'Todas las localidades de la organización' : 'Todas las localidades'}</option>` : ''}
                  ${locs.filter((l) => admin || String(l.id) === sel.loc).map((l) => `<option value="${l.id}" ${String(l.id) === sel.loc ? 'selected' : ''}>${esc(l.codigo)} · ${esc(l.nombre_comercial)}</option>`).join('')}</select></label>
                <fieldset class="bu-contenido"><legend>Respaldar</legend>
                  ${CONTENIDOS.map((c) => `<label class="bu-opcion${marcado(c.k) ? ' marcada' : ''}"><input type="checkbox" name="contenido" value="${c.k}" ${marcado(c.k) ? 'checked' : ''}><i class="ti ${c.icono}" aria-hidden="true"></i><span><b>${c.nombre}</b><small>${c.nota}</small></span></label>`).join('')}
                </fieldset>
                <div class="bu-formato">${puedeComprimir ? `<label class="pc-check"><input type="checkbox" name="comprimir" ${comprimirArchivo ? 'checked' : ''}> Comprimir</label>` : ''}
                  <small>${contenido.bd ? `Base de datos: SQL${puedeComprimir && comprimirArchivo ? ' (.sql.gz)' : ' (.sql)'}` : ''}${contenido.app && contenido.bd ? ' · ' : ''}${contenido.app ? `Aplicativo: JSON${puedeComprimir && comprimirArchivo ? ' (.json.gz)' : ''}` : ''}</small></div>
                <p class="bu-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> ${!contenido.bd ? 'El aplicativo es el mismo para todas las organizaciones.' : admin ? 'Las tablas generales (monedas, bancos, países, roles…) se incluyen siempre.' : 'Solo los administradores respaldan otras organizaciones.'}</p>
              </div></section>

              <section class="bm-bloque bu-prog">
                <h3 class="ta-col-titulo"><i class="ti ti-calendar-time" aria-hidden="true"></i> Programación automática ${botonAbrir('prog')}</h3>
                ${resumenProg()}<div class="bu-edit" ${abierta.prog ? '' : 'hidden'}>${bloqueProgramacion()}</div>
              </section>

              <section class="bm-bloque">
                <h3 class="ta-col-titulo"><i class="ti ti-folder" aria-hidden="true"></i> Destino ${botonAbrir('destino')}</h3>
                ${resumenDestino()}<div class="bu-edit" ${abierta.destino ? '' : 'hidden'}>
                <label class="campo"><span>Directorio o ruta (computadora o servidor)</span>${esTotal() ? '<p class="bu-nota bu-fija"><i class="ti ti-lock" aria-hidden="true"></i><span>Backup total (toda la base y todo el aplicativo): se guarda siempre en <b>' + esc(RUTA_TOTAL) + '</b>, también los automáticos: un backup por organización, <b>BK_BDD_NOMBRE_' + diaCarpeta(Date.now()) + '</b>, con todos sus módulos, y <b>BK_APL_NOMBRE_' + diaCarpeta(Date.now()) + '</b> por cada sistema del aplicativo.</span></p>' : ''}<input name="ruta" ${esTotal() ? 'readonly' : ''} value="${esc(rutaActual())}" placeholder="Ej. D:\\Respaldos\\Financiero o \\\\SERVIDOR\\Respaldos" maxlength="300"></label>
                ${puedeCarpeta ? `<div class="bu-carpeta">
                    <button type="button" class="boton secundario-sm" data-carpeta><i class="ti ti-folder-open" aria-hidden="true"></i> ${carpeta ? 'Cambiar carpeta' : 'Elegir carpeta…'}</button>
                    <span>${carpeta ? `<i class="ti ti-folder-check" aria-hidden="true"></i> Se guarda en la carpeta <b>${esc(carpeta.name)}</b>${permiso === 'granted' ? ' · permiso concedido' : ' · el navegador pedirá permiso'}.` : 'Elige la carpeta de la ruta (también una carpeta compartida del servidor).'}</span></div>
                  ${carpeta && !coincide() ? `<p class="bu-nota bu-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> La carpeta elegida (<b>${esc(carpeta.name)}</b>) no coincide con la ruta: pulsa «Cambiar carpeta» y busca ${esc(rutaActual())}.</p>` : ''}`
                  : '<p class="bu-nota"><i class="ti ti-download" aria-hidden="true"></i> Este navegador no permite elegir la carpeta: el archivo se descarga. En Chrome o Edge se guarda directo en la carpeta.</p>'}
                <p class="bu-nota"><i class="ti ti-refresh" aria-hidden="true"></i> Los backups automáticos se copian aquí al abrir la app en esta computadora.</p>
              </div></section>
            </div>

            <section class="bu-progreso" data-progreso hidden>
              <div class="bu-barra"><i data-barra style="width:0%"></i></div>
              <span data-estado></span>
              <div class="bu-avance" data-avance></div>
            </section>

            ${indicadores()}
            <section class="bm-bloque bu-historial">
              <h3 class="ta-col-titulo"><i class="ti ti-history" aria-hidden="true"></i> Historial de backups <small>cada backup con sus organizaciones y módulos</small></h3>
              <div class="bu-h">${bloqueHistorial()}</div>
            </section>
          </form>
        </div>`;
      setTimeout(ajustarHistorial, 0);
    }

    const progreso = (pct, txt) => {
      const p = cont.querySelector('[data-progreso]');
      p.hidden = false;
      p.querySelector('[data-barra]').style.width = `${Math.min(100, pct)}%`;
      p.querySelector('[data-estado]').innerHTML = txt;
    };

    // Archivos del aplicativo: index.html y los estilos y programas propios que carga (los del
    // mismo sitio); las librerías externas (CDN) se anotan con su dirección.
    async function leerAplicativo(desde, hasta) {
      progreso(desde + 1, 'Leyendo el aplicativo…');
      const raiz = new URL('./', location.href);
      const leer = async (ruta) => {
        const r = await fetch(new URL(ruta, raiz), { cache: 'no-store' });
        if (!r.ok) throw new Error(`No se pudo leer ${ruta} del aplicativo (${r.status}).`);
        return r.text();
      };
      const indice = await leer('index.html');
      const doc = new DOMParser().parseFromString(indice, 'text/html');
      const propias = [];
      const librerias = [];
      doc.querySelectorAll('script[src], link[rel=stylesheet][href]').forEach((n) => {
        const url = new URL(n.getAttribute('src') || n.getAttribute('href'), raiz);
        if (url.origin === raiz.origin && url.pathname.startsWith(raiz.pathname)) propias.push(url.pathname.slice(raiz.pathname.length));
        else librerias.push(url.href);
      });
      const unicas = [...new Set(propias)];
      const archivos = { 'index.html': indice };
      let n = 0;
      for (const ruta of unicas) {
        archivos[ruta] = await leer(ruta);
        n += 1;
        progreso(desde + 1 + n / unicas.length * (hasta - desde - 1), `Leyendo el aplicativo · <b>${esc(ruta)}</b> · ${n} de ${unicas.length} archivos`);
      }
      return { origen: raiz.href, archivos, librerias };
    }

    // Acepta texto o una lista de partes (Blob o texto): las partes quedan en el almacén del navegador, no en la memoria del programa.
    const empacar = async (texto, tipo, comprimir) => {
      const blob = new Blob(Array.isArray(texto) ? texto : [texto], { type: tipo });
      return comprimir ? new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob() : blob;
    };
    // Respaldo SQL: se restaura pegándolo en el SQL Editor de Supabase. Sin disparadores mientras se
    // carga (session_replication_role) y sin duplicar lo que ya exista (on conflict do nothing).
    function cabeceraSql(inicio, o, l, tablas, ruta) {
      return [
        '-- Backup de la base de datos · Financiero CONSISAV (Supabase)',
        `-- Generado: ${fechaHora(inicio)} (hora de Guatemala) · usuario ${(yo.usuario || '').toUpperCase()}`,
        `-- Organización: ${o ? `${o.codigo} · ${o.nombre}` : 'TODAS'} · Localidad: ${l ? `${l.codigo} · ${l.nombre_comercial}` : 'TODAS'}`,
        `-- Tablas: ${tablas.length}${ruta ? ` · ruta ${ruta}` : ''}`,
        '-- Restaurar: abrir el SQL Editor del proyecto en Supabase, pegar este archivo y ejecutarlo.',
        '-- La estructura (tablas y funciones) se crea con los scripts de supabase/migrations.',
        '',
        'begin;',
        'set session_replication_role = replica;',
        ''
      ].join('\n');
    }
    // Sentencias insert de un grupo de registros (de 500 en 500).
    function insertLineas(tabla, filas, columnas) {
      const cols = columnas?.length ? columnas.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ') : null;
      const out = [];
      for (let i = 0; i < filas.length; i += 500) {
        const json = JSON.stringify(filas.slice(i, i + 500)).replace(/'/g, "''");
        out.push(cols
          ? `insert into public."${tabla}" (${cols}) overriding system value select ${cols} from jsonb_populate_recordset(null::public."${tabla}", '${json}'::jsonb) on conflict do nothing;`
          : `insert into public."${tabla}" overriding system value select * from jsonb_populate_recordset(null::public."${tabla}", '${json}'::jsonb) on conflict do nothing;`);
      }
      return out.length ? out.join('\n') + '\n' : '';
    }
    function insertSql(tabla, filas, general, columnas) {
      if (!filas.length) return `\n-- ${tabla}: sin registros\n`;
      const lineas = [`\n-- ${tabla}: ${filas.length} registros${general ? ' (tabla general)' : ''}`];
      // Sin las columnas calculadas (por ejemplo costo_total): la base las recalcula al restaurar.
      const cols = columnas?.length ? columnas.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ') : null;
      for (let i = 0; i < filas.length; i += 500) {
        const json = JSON.stringify(filas.slice(i, i + 500)).replace(/'/g, "''");
        lineas.push(cols
          ? `insert into public."${tabla}" (${cols}) overriding system value select ${cols} from jsonb_populate_recordset(null::public."${tabla}", '${json}'::jsonb) on conflict do nothing;`
          : `insert into public."${tabla}" overriding system value select * from jsonb_populate_recordset(null::public."${tabla}", '${json}'::jsonb) on conflict do nothing;`);
      }
      return `${lineas.join('\n')}\n`;
    }

    // Backup manual por partes: la base se guarda en varios archivos .sql de hasta PARTE_MAX (cada uno se restaura solo,
    // en orden: parte01, parte02…). Cada parte se escribe en cuanto se llena, así el navegador nunca acumula toda la base.
    // Si algo falla, el avance queda guardado (reanudar) y «Continuar backup» sigue desde donde se detuvo sin repetir las
    // partes ya guardadas; el aviso dice la causa y qué hacer.
    const PARTE_MAX = 25 * 1048576;
    let reanudar = null;   // avance del último backup que no terminó
    let fallo = null;      // { tabla, mensaje, causa, pasos }

    // Causa del error y cómo proceder, en palabras del usuario.
    function explicar(err, tabla) {
      const m = String(err?.message || err || '');
      const t = tabla ? ` en la tabla «${tabla}»` : '';
      const seguir = 'Pulsa «Continuar backup»: sigue desde donde se detuvo, sin repetir lo que ya se guardó.';
      if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return { causa: 'El navegador quitó el permiso para escribir en la carpeta de destino.', pasos: ['Pulsa «Continuar backup» y acepta el permiso de la carpeta cuando el navegador lo pida.', 'Si no lo pide, abre «Destino», pulsa «Cambiar carpeta», elige la misma carpeta y vuelve a pulsar «Continuar backup».'] };
      if (err?.name === 'QuotaExceededError' || /quota|no space|espacio/i.test(m)) return { causa: 'No hay espacio suficiente en el disco de la carpeta de destino.', pasos: ['Libera espacio en ese disco o elige otra carpeta en «Destino › Cambiar carpeta».', seguir] };
      if (err?.name === 'NotFoundError' || err?.name === 'InvalidStateError') return { causa: 'La carpeta de destino ya no está disponible (se movió, se desconectó la unidad o la red).', pasos: ['Revisa que la unidad o la carpeta compartida esté conectada, o elige otra en «Destino › Cambiar carpeta».', seguir] };
      if (/failed to fetch|networkerror|network|load failed|err_/i.test(m)) return { causa: `Se perdió la conexión con Supabase${t}.`, pasos: ['Revisa la conexión a internet.', seguir] };
      if (/jwt|token|401|not authenticated|sesi[oó]n/i.test(m)) return { causa: 'La sesión expiró mientras se generaba el backup.', pasos: ['Inicia sesión de nuevo en otra pestaña sin cerrar esta.', seguir] };
      if (/statement timeout|canceling statement|tiempo de espera/i.test(m)) return { causa: `La base de datos tardó demasiado en responder${t}, aun leyendo pocos registros a la vez (puede estar ocupada).`, pasos: ['Espera unos minutos.', seguir, 'Si se repite, revisa que el script 528 esté aplicado o genera el backup por organización.'] };
      if (/exceeds the maximum|out of memory|too large|memory/i.test(m)) return { causa: `Hay registros demasiado grandes${t} para leerlos juntos.`, pasos: [seguir + ' Leerá de menos en menos registros.', 'Si se repite, envía este detalle a soporte.'] };
      if (/administrador|permitido/i.test(m)) return { causa: 'Tu usuario no puede respaldar ese alcance.', pasos: ['Elige tu organización y localidad en «Alcance y contenido», o pide el backup a un administrador.'] };
      return { causa: `Ocurrió un error inesperado${t}.`, pasos: [seguir, 'Si se repite, envía este detalle a soporte.'] };
    }

    function panelFallo() {
      if (!fallo) return '';
      const r = reanudar;
      return `<section class="bu-fallo" role="alert">
        <h4><i class="ti ti-alert-triangle" aria-hidden="true"></i> El backup no terminó</h4>
        <p><b>Causa:</b> ${esc(fallo.causa)}</p>
        ${r?.plan ? `<p><b>Avance:</b> ${r.plan.filter((m) => m.estado === 'ok').length} de ${r.plan.length} módulos guardados${r.moduloActual ? ` · se detuvo en <b>${esc(deCarpeta(r.moduloActual).nombre)} › ${esc(deCarpeta(r.moduloActual).modulo)}</b>` : ''}. Al continuar no se repiten.</p>` : r ? `<p><b>Avance:</b> ${r.hechos.length} parte(s) guardada(s) · ${r.leidas.toLocaleString('es-GT')} de ${r.total.toLocaleString('es-GT')} registros · se detuvo en la tabla <b>${esc(fallo.tabla || '—')}</b> (${r.idx + 1} de ${r.tablas.length}).</p>` : ''}
        <p><b>Cómo proceder:</b></p><ol>${fallo.pasos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
        <details><summary>Detalle técnico</summary><pre>${esc(fallo.mensaje)}</pre></details>
        <div class="bu-fallo-acc">${r ? '<button type="button" class="boton primario-sm" data-continuar><i class="ti ti-player-play" aria-hidden="true"></i> Continuar backup</button>' : ''}
          <button type="button" class="boton secundario-sm" data-descartar><i class="ti ti-x" aria-hidden="true"></i> ${r ? 'Descartar y empezar de nuevo' : 'Cerrar'}</button></div>
      </section>`;
    }

    async function guardarArchivo(nombre, blob, tipo, fecha, propia) {
      if (carpeta) {
        // Backup total del Super Administrador: carpeta del día BK_BDD_DDMMAAAA o BK_APL_DDMMAAAA dentro de FINANCIERO.
        let dir = carpeta, sub = '';
        if (propia) { sub = propia; dir = await carpeta.getDirectoryHandle(sub, { create: true }); }
        else if (esTotal() && tipo && carpeta.name.toLowerCase() === NOMBRE_TOTAL.toLowerCase()) { sub = carpetaDia(tipo, fecha || Date.now()); dir = await carpeta.getDirectoryHandle(sub, { create: true }); }
        const h = await dir.getFileHandle(nombre, { create: true });
        const w = await h.createWritable();
        await w.write(blob);
        await w.close();
        const base = coincide() ? rutaActual() || carpeta.name : carpeta.name;
        return sub ? `${base}\\${sub}` : base;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      await new Promise((r) => setTimeout(r, 700));
      return rutaActual() || 'Descargas';
    }

    // Base de datos por organización y módulo: tres módulos a la vez, cada uno en su carpeta. Lo terminado no se repite al continuar.
    const deIndice = (m) => ({ carpeta: m.carpeta, tablas: m.tablas.length, registros: m.leidas, hechos: m.hechos });
    async function basePorGrupos(R, tope) {
      const llamar = async (fn, args, limite) => { for (let v = 1; ; v++) { const { data, error } = await sb.rpc(fn, args); if (!error) return data; if (v < 4 && /failed to fetch|networkerror|load failed|err_|502|503|504/i.test(error.message || '')) { await new Promise((ok) => setTimeout(ok, 1500 * v)); continue; } if (limite && (await limite(error))) continue; throw error; } };
      if (!R.plan) {
        progreso(1, 'Revisando las organizaciones y sus módulos…');
        const cat = await sb.rpc('respaldo_catalogo'); if (cat.error) { if (/respaldo_catalogo|Super Administrador Global/.test(cat.error.message || '')) return false; throw cat.error; }
        const carpetas = new Map((await llamar('respaldo_carpetas')).map((x) => [Number(x.grupo), x.carpeta])), mod = new Map(cat.data.map((x) => [x.tabla, x.modulo]));
        const tandas = []; let t = [], n = 0; cat.data.forEach((x) => { const a = Number(x.aprox); if (t.length && (n + a > 250000 || t.length >= 40)) { tandas.push(t); t = []; n = 0; } t.push(x.tabla); n += a; }); if (t.length) tandas.push(t);
        const cuenta = []; let v = 0; await aLaVez(tandas, 3, async (ts) => { cuenta.push(...await llamar('respaldo_grupos', { p_tablas: ts })); v += 1; progreso(1 + v / tandas.length, `Contando los registros de cada organización · ${v} de ${tandas.length}`); });
        const P = new Map(); cuenta.forEach((x) => { const g = Number(x.grupo); if (R.pOrg && g && g !== R.pOrg) return; const c = `${carpetas.get(g)}/${mod.get(x.tabla)}`; if (!P.has(c)) P.set(c, { carpeta: c, grupo: g, tablas: [], filas: 0, leidas: 0, estado: '' }); const m = P.get(c); m.tablas.push({ tabla: x.tabla, filas: Number(x.filas) }); m.filas += Number(x.filas); });
        R.plan = [...P.values()].sort((a, b) => a.carpeta.localeCompare(b.carpeta)); R.plan.forEach((m) => m.tablas.sort((a, b) => a.tabla.localeCompare(b.tabla)));
        R.total = R.plan.reduce((x, m) => x + m.filas, 0) || 1; R.cols = new Map();
      }
      marcarRepetidas(R.plan.map((m) => m.carpeta)); R.guias ||= new Set(); const base = coincide() ? rutaActual() || carpeta?.name : carpeta?.name; let pinto = 0;
      const pinta = (ya) => { if (!ya && Date.now() - pinto < 300) return; pinto = Date.now(); R.leidas = R.plan.reduce((x, m) => x + m.leidas, 0); const l = R.plan.filter((m) => m.estado === 'ok').length;
        progreso(2 + Math.min(1, R.leidas / R.total) * (tope - 2), `<b>${l} de ${R.plan.length}</b> módulos guardados · ${nro(R.leidas)} de ${nro(R.total)} registros`);
        const c = cont.querySelector('[data-avance]'); if (!c) return; const g = new Map(); R.plan.forEach((m) => { const k = m.carpeta.split('/')[0]; if (!g.has(k)) g.set(k, []); g.get(k).push(m); });
        c.innerHTML = [...g].map(([k, ms]) => { const d = deCarpeta(k), f = ms.reduce((x, m) => x + m.filas, 0), le = ms.reduce((x, m) => x + m.leidas, 0), ok = ms.filter((m) => m.estado === 'ok').length, en = ms.filter((m) => m.estado === 'en').map((m) => deCarpeta(m.carpeta).modulo);
          return `<div class="bu-av ${ok === ms.length ? 'ok' : en.length ? 'en' : ''}"><b title="${esc(d.nombre)}">${d.no === '00' ? '' : `${Number(d.no)} · `}${esc(d.nombre)}</b><span class="bu-barra"><i style="width:${ok === ms.length ? 100 : Math.min(99, (le / (f || 1)) * 100)}%"></i></span><small>${ok === ms.length ? `<i class="ti ti-circle-check" aria-hidden="true"></i> ${ms.length} ${ms.length === 1 ? 'módulo' : 'módulos'}` : en.length ? en.map((x) => `<span>${esc(x)}</span>`).join(', ') : `${ok} de ${ms.length} módulos`}</small></div>`; }).join(''); };
      pinta(true);
      const quien = `usuario ${(yo.usuario || '').toUpperCase()}`, faltan = R.plan.filter((m) => m.estado !== 'ok');
      try {
        await aLaVez(faltan, 3, async (m, parar) => {
          m.estado = 'en'; m.leidas = 0; pinta();
          const w = escritor(m.carpeta, R.inicio, quien, R.comprimir, async (nombre, blob) => { if (carpeta) await escribirEn(carpeta, [carpetaOrg(m.carpeta, R.inicio)], nombre, blob); else await guardarArchivo(nombre, blob); });
          try {
            for (const t of m.tablas) {
              R.ultima = { t: t.tabla, m: m.carpeta };
              if (!R.cols.has(t.tabla)) R.cols.set(t.tabla, await llamar('respaldo_columnas', { p_tabla: t.tabla }));
              await w.agregar(`\n-- ${t.tabla}\n`); let despues = null, desde = 0, tam = 2000, techo = 5000;
              for (;;) {
                if (parar()) { m.estado = ''; m.leidas = 0; return; }
                const d = await llamar('respaldo_grupo_pagina', { p_tabla: t.tabla, p_grupo: m.grupo, p_despues: despues, p_desde: desde, p_cantidad: tam }, async () => false).catch((e) => { if (tam <= 20) throw e; return e; });
                if (!d?.filas) { techo = tam - 1; tam = Math.max(20, Math.floor(tam / 5)); continue; }   // muy lenta o muy grande: menos registros
                await w.agregar(insertLineas(t.tabla, d.filas, R.cols.get(t.tabla))); m.leidas += d.filas.length; pinta();
                if (d.llave) despues = d.ultimo; else desde += d.filas.length;
                if (d.filas.length < tam) break; if (tam < techo) tam = Math.min(techo, tam * 2);
              }
            }
            await w.fin();
          } catch (e) { m.estado = ''; m.leidas = 0; if (!R.fallada) R.fallada = { tabla: R.ultima?.t, modulo: m.carpeta }; throw e; }
          const bytes = w.hechos.reduce((x, h) => x + h.bytes, 0);
          const { error: e3 } = await sb.from('respaldos').insert({ organizacion_id: m.grupo || null, localidad_id: null, archivo: nombreHechos(w.hechos), ruta: carpeta ? [base, carpetaOrg(m.carpeta, R.inicio)].join('\\') : 'Descargas', tablas: m.tablas.length, registros: m.leidas, bytes, lote: R.lote, carpeta: m.carpeta });
          m.estado = 'ok'; m.hechos = w.hechos; m.bytes = bytes; if (e3) R.sinHistorial = true; pinta();
          // La organización quedó completa: se escriben sus instrucciones, su índice y el ajuste de numeración.
          const suyos = R.plan.filter((x) => x.grupo === m.grupo);
          if (carpeta && !R.guias.has(m.grupo) && suyos.every((x) => x.estado === 'ok')) { R.guias.add(m.grupo); try { await guias(carpeta, R.inicio, suyos.map(deIndice)); } catch (e) { R.guias.delete(m.grupo); throw e; } }
        });
      } catch (e) { R.tablaActual = R.fallada?.tabla || null; R.moduloActual = R.fallada?.modulo || null; R.fallada = null; throw e; }
      pinta(true); R.tablaActual = null;
      const ms = R.plan.map(deIndice);
      if (carpeta) for (const g of new Set(R.plan.map((m) => m.grupo))) if (!R.guias.has(g)) { await guias(carpeta, R.inicio, R.plan.filter((m) => m.grupo === g).map(deIndice)); R.guias.add(g); }
      R.hechos.push(`<b>Base de datos</b> · ${new Set(R.plan.filter((m) => m.grupo).map((m) => m.grupo)).size} organizaciones · ${R.plan.length} módulos · ${nro(ms.reduce((x, m) => x + m.registros, 0))} registros · ${tamano(R.plan.reduce((x, m) => x + m.bytes, 0))} · ${esc(`${base || 'Descargas'}${carpeta ? `\\BK_BDD_…_${diaCarpeta(R.inicio)}` : ''}`)}${R.sinHistorial ? ' · <span class="pc-rojo">algunos módulos no se registraron en el historial</span>' : ''}`);
      return true;
    }

    async function generar(form, continuar = false) {
      if (trabajando) return;
      const error = form.querySelector('.modal-error');
      error.textContent = '';
      if (!continuar) { reanudar = null; fallo = null; cont.querySelector('.bu-fallo')?.remove(); }
      const R0 = continuar ? reanudar : null;
      const pOrg = R0 ? R0.pOrg : sel.org ? Number(sel.org) : null;
      const pLoc = R0 ? R0.pLoc : sel.loc ? Number(sel.loc) : null;
      if (!admin && (pOrg !== yo.organizacion_id || pLoc !== yo.localidad_id)) { error.textContent = 'Solo puedes respaldar tu organización y tu localidad.'; return; }
      if (!R0 && !contenido.app && !contenido.bd) { error.textContent = 'Marca qué deseas respaldar: aplicativo, base de datos o todo.'; return; }
      const ruta = esTotal() ? RUTA_TOTAL : form.elements.ruta.value.trim();
      if (!ruta && !carpeta) { error.textContent = 'Escribe el directorio o la ruta donde se alojará el backup.'; return; }
      if (!esTotal()) guardarLocal('fin.backup.ruta', ruta);
      if (puedeCarpeta && esTotal() && carpeta && carpeta.name.toLowerCase() !== NOMBRE_TOTAL.toLowerCase()) { carpetaTotal = null; carpeta = null; }
      if (puedeCarpeta) {
        // Con el clic todavía vigente: elegir la carpeta o renovar el permiso antes de leer datos.
        try {
          if (!carpeta) await elegirCarpeta();
          else if (await carpeta.queryPermission({ mode: 'readwrite' }) !== 'granted' && await carpeta.requestPermission({ mode: 'readwrite' }) !== 'granted') {
            error.textContent = 'El navegador no dio permiso para escribir en la carpeta de destino.';
            return;
          }
        } catch (err) {
          if (err?.name !== 'AbortError' && err?.name !== 'CarpetaIncorrecta') { carpeta = null; pintar(); }
          cont.querySelector('.modal-error').textContent = err?.name === 'CarpetaIncorrecta' ? err.message
            : err?.name === 'AbortError' ? (esTotal() ? `Elige la carpeta ${RUTA_TOTAL}: ahí se guarda el backup total.` : 'Elige la carpeta de destino: ahí se guardará el backup.') : 'No se pudo abrir la carpeta de destino: elígela de nuevo.';
          return;
        }
      }
      trabajando = true;
      cont.querySelectorAll('[data-generar], [data-continuar], [data-total]').forEach((b) => { b.disabled = true; });
      cont.querySelector('.bu-fallo')?.remove();
      let R = R0;
      if (R) { R.tam = POR_PAGINA; R.techo = POR_PAGINA; }   // al continuar se vuelve a intentar con páginas normales
      try {
        if (!R) {
          const inicio = new Date();
          const o = pOrg ? org(pOrg) : null;
          const l = pLoc ? loc(pLoc) : null;
          R = reanudar = {
            pOrg, pLoc, inicio, o, l, ruta, comprimir: !!form.elements.comprimir?.checked, bd: contenido.bd, conBd: contenido.bd, app: contenido.app,
            alcance: `${o ? `org${o.codigo}` : 'TODAS'}_${l ? `loc${l.codigo}` : 'TODAS'}`,
            tablas: null, total: 1, idx: 0, desde: 0, despues: null, tam: POR_PAGINA, techo: POR_PAGINA, deTabla: 0,
            leidas: 0, porLlave: true, parte: 0, buffer: [], bytes: 0, regParte: 0, tablasParte: new Set(), hechos: [], appHecho: false
          };
        }
        R.lote ||= sello(R.inicio);
        const gz = R.comprimir ? '.gz' : '';
        const tope = R.app ? 80 : 92;   // la base llega hasta aquí; el aplicativo, de ahí a 92
        // Cierra la parte actual: cabecera + contenido + cierre, se escribe y queda en el historial.
        const cerrarParte = async () => {
          if (!R.buffer.length) return;
          const num = R.parte + 1;   // el número se confirma solo cuando la parte quedó escrita
          const nombre = `backup_bd_${R.alcance}_${sello(R.inicio)}_parte${String(num).padStart(2, '0')}.sql${gz}`;
          const cab = cabeceraSql(R.inicio, R.o, R.l, R.tablas, R.ruta).replace('\nbegin;', `\n-- Parte ${num}: restaurar las partes en orden (parte01, parte02…).\nbegin;`);
          progreso(2 + R.leidas / R.total * (tope - 2), `Guardando <b>${esc(nombre)}</b>…`);
          const blob = await empacar([cab, ...R.buffer, '\nset session_replication_role = origin;\ncommit;\n'], 'application/sql', R.comprimir);
          const destino = await guardarArchivo(nombre, blob, 'BDD', R.inicio);
          R.parte = num;
          const { error: e3 } = await sb.from('respaldos').insert({ organizacion_id: R.pOrg, localidad_id: R.pLoc, archivo: nombre, ruta: destino || null, tablas: R.tablasParte.size, registros: R.regParte, bytes: blob.size, lote: R.lote });
          R.hechos.push(`<b>${esc(nombre)}</b> · ${R.tablasParte.size} tablas · ${R.regParte.toLocaleString('es-GT')} registros · ${tamano(blob.size)}${e3 ? ' · <span class="pc-rojo">no se pudo registrar en el historial</span>' : ''}`);
          R.buffer = []; R.bytes = 0; R.regParte = 0; R.tablasParte = new Set();
        };
        const agregar = (txt, tabla) => {
          if (!txt) return;
          if (R.bytes + txt.length > PARTE_MAX && R.buffer.length) return true;   // hay que cerrar la parte antes
          R.buffer.push(new Blob([txt])); R.bytes += txt.length; if (tabla) R.tablasParte.add(tabla);
          return false;
        };
        // a) Base de datos. Super Administrador Global: por organización y módulo. Los demás (o una sola localidad): respaldo SQL por partes.
        if (R.bd && superadmin && !R.pLoc && !R.tablas && await basePorGrupos(R, tope)) R.bd = false;
        if (R.bd) {
          if (!R.tablas) {
            progreso(1, 'Conectando con Supabase: revisando las tablas…');
            const r1 = await sb.rpc('respaldo_tablas', { p_org: R.pOrg, p_loc: R.pLoc });
            if (r1.error) throw r1.error;
            // respaldos_automaticos guarda dentro los backups automáticos (cientos de MB por fila): leerla cortaba el backup.
            R.tablas = (r1.data || []).filter((t) => t.tabla !== 'respaldos_automaticos' && t.tabla !== 'respaldos_automaticos_partes');
            R.total = R.tablas.reduce((t, x) => t + Number(x.filas), 0) || 1;
          }
          while (R.idx < R.tablas.length) {
            const t = R.tablas[R.idx];
            R.tablaActual = t.tabla;
            if (!R.columnas || R.columnas.tabla !== t.tabla) {
              const rc = Number(t.filas) ? await sb.rpc('respaldo_columnas', { p_tabla: t.tabla }) : { data: null };
              R.columnas = { tabla: t.tabla, cols: rc.error ? null : rc.data };
            }
            if (R.deTabla === 0 && R.desde === 0 && R.despues === null) {
              const enc = `\n-- ${t.tabla}: ${Number(t.filas).toLocaleString('en-US')} registros${t.general ? ' (tabla general)' : ''}\n`;
              if (agregar(enc, t.tabla)) { await cerrarParte(); agregar(enc, t.tabla); }
            }
            let fin = !Number(t.filas);
            while (!fin && R.deTabla < Number(t.filas)) {
              let data;
              // Por la llave primaria (script 528); si una página falla (tiempo o tamaño), se reintenta con menos registros.
              const { data: d, error: e2 } = R.porLlave
                ? await sb.rpc('respaldo_pagina', { p_tabla: t.tabla, p_org: R.pOrg, p_loc: R.pLoc, p_despues: R.despues, p_desde: R.desde, p_cantidad: R.tam })
                : await sb.rpc('respaldo_datos', { p_tabla: t.tabla, p_org: R.pOrg, p_loc: R.pLoc, p_desde: R.desde, p_cantidad: R.tam });
              if (e2 && R.porLlave && /respaldo_pagina/.test(e2.message || '') && /function|schema cache/i.test(e2.message || '')) { R.porLlave = false; continue; }
              if (e2) { if (R.tam > 20) { R.techo = R.tam - 1; R.tam = Math.max(20, Math.floor(R.tam / 5)); continue; } throw e2; }
              // La posición siguiente se guarda solo después de agregar la página (si falla al guardar, se vuelve a leer).
              let sigDespues = R.despues, sigDesde = R.desde;
              if (R.porLlave) { data = d.filas || []; if (d.llave) sigDespues = d.ultimo; else sigDesde += data.length; } else { data = d || []; sigDesde += data.length; }
              const sqlPag = insertLineas(t.tabla, data, R.columnas.cols);
              if (agregar(sqlPag, t.tabla)) { await cerrarParte(); agregar(`\n-- ${t.tabla} (continuación)\n` + sqlPag, t.tabla); }
              R.despues = sigDespues; R.desde = sigDesde;
              R.deTabla += data.length; R.leidas += data.length; R.regParte += data.length;
              progreso(2 + R.leidas / R.total * (tope - 2), `Supabase · leyendo <b>${esc(t.tabla)}</b> · ${R.leidas.toLocaleString('es-GT')} de ${R.total.toLocaleString('es-GT')} registros · parte ${R.parte + 1}`);
              if (data.length < R.tam) fin = true;
              else if (R.tam < R.techo) R.tam = Math.min(R.techo, R.tam * 2);
            }
            if (!R.deTabla) agregar(`-- ${t.tabla}: sin registros\n`, t.tabla);
            R.idx += 1; R.desde = 0; R.despues = null; R.deTabla = 0; R.tam = POR_PAGINA; R.techo = POR_PAGINA;
          }
          R.tablaActual = null;
          await cerrarParte();
          R.bd = false;
        }
        let avisoRepo = '';
        // b) Aplicativo: el repositorio completo de GitHub en .zip (páginas, programas, scripts de Supabase, manuales…).
        if (R.app && !R.appHecho) {
          R.tablaActual = null;
          const desde = R.conBd ? 80 : 0;
          let repo = null;
          try {
            repo = await leerRepositorio((n, total, ruta) => progreso(desde + n / total * (92 - desde), `GitHub · descargando <b>${esc(ruta)}</b> · ${n} de ${total} archivos`));
          } catch (e) { avisoRepo = e.message; }
          if (!repo && carpeta) {   // sin GitHub: los archivos que publica la página, con el mismo orden por sistema
            const ap = await leerAplicativo(desde, 92);
            repo = { commit: '', archivos: Object.entries(ap.archivos).map(([ruta, t]) => ({ ruta: `web/${ruta}`, datos: new TextEncoder().encode(t) })) };
          }
          if (repo && carpeta) {
            const g = new Map(); repo.archivos.forEach((a) => { const k = sistemaDe(a.ruta); if (!g.has(k)) g.set(k, []); g.get(k).push(a); });
            const ks = [...g.keys()].sort(), hora = sello(R.inicio).slice(-6), base = coincide() ? rutaActual() || carpeta.name : carpeta.name; R.apl ||= new Map(); let mal = false;
            for (const [i, k] of ks.entries()) {
              if (R.apl.has(k)) continue;
              const dir = carpetaSistema(k, R.inicio), nombre = `${dir}_${hora}.zip`, xs = g.get(k);
              progreso(92 + i / ks.length * 7, `Aplicativo · guardando <b>${esc(SISTEMAS[k])}</b> · ${i + 1} de ${ks.length} sistemas`);
              const info = ['Backup del aplicativo · Financiero CONSISAV', `Sistema: ${SISTEMAS[k]}`, repo.commit ? `Repositorio: https://github.com/${REPO} (rama ${RAMA}) · commit ${repo.commit}` : 'Origen: archivos publicados de la página (GitHub no respondió)', `Generado: ${fechaHora(R.inicio)} (hora de Guatemala) · usuario ${(yo.usuario || '').toUpperCase()}`, `Archivos: ${xs.length}`, '',
                'Restaurar todo: descomprimir los .zip BK_APL_ de la misma fecha y hora en una sola carpeta y subir su contenido al repositorio.', 'Restaurar un sistema: descomprimir el suyo sobre el repositorio. Para funcionar necesita también BK_APL_GENERAL.'].join('\r\n');
              const blob = await armarZip([{ ruta: `BACKUP_INFO_${dir}.txt`, datos: new TextEncoder().encode(info) }, ...xs], R.inicio);
              const destino = await guardarArchivo(nombre, blob, 'APL', R.inicio, dir);
              const { error: e3 } = await sb.from('respaldos').insert({ organizacion_id: R.pOrg, localidad_id: R.pLoc, archivo: nombre, ruta: destino, tablas: xs.length, registros: 0, bytes: blob.size, lote: R.lote, carpeta: `APL/${k} ${SISTEMAS[k]}` });
              if (e3) mal = true; R.apl.set(k, blob.size);
            }
            R.hechos.push(`<b>Aplicativo</b> · ${ks.length} sistemas · ${nro(repo.archivos.length)} archivos · ${tamano([...R.apl.values()].reduce((a, b) => a + b, 0))} · ${esc(`${base}\\BK_APL_…_${diaCarpeta(R.inicio)}`)}${avisoRepo ? ` · GitHub no respondió: ${esc(avisoRepo)}` : ''}${mal ? ' · <span class="pc-rojo">algunos sistemas no se registraron en el historial</span>' : ''}`);
            R.appHecho = true;
          } else if (repo) {
            const info = [`Backup del aplicativo · Financiero CONSISAV`, `Repositorio: https://github.com/${REPO} (rama ${RAMA})`, `Commit: ${repo.commit}`,
              `Generado: ${fechaHora(R.inicio)} (hora de Guatemala) · usuario ${(yo.usuario || '').toUpperCase()}`, `Archivos: ${repo.archivos.length}`,
              'Restaurar: descomprimir y subir el contenido al repositorio (o publicar la carpeta web en GitHub Pages).'].join('\r\n');
            const archivos = [{ ruta: 'BACKUP_INFO.txt', datos: new TextEncoder().encode(info) }, ...repo.archivos];
            const nombre = `backup_aplicativo_github_${sello(R.inicio)}_${repo.commit.slice(0, 7)}.zip`;
            progreso(93, `Armando <b>${esc(nombre)}</b>…`);
            const blob = await armarZip(archivos, R.inicio);
            progreso(95, `Guardando <b>${esc(nombre)}</b>…`);
            const destino = await guardarArchivo(nombre, blob, 'APL', R.inicio);
            const { error: e3 } = await sb.from('respaldos').insert({ organizacion_id: R.pOrg, localidad_id: R.pLoc, archivo: nombre, ruta: destino || null, tablas: 0, registros: 0, bytes: blob.size, lote: R.lote });
            R.hechos.push(`<b>${esc(nombre)}</b> · repositorio de GitHub · ${repo.archivos.length} archivos · commit ${esc(repo.commit.slice(0, 7))} · ${tamano(blob.size)}${e3 ? ' · <span class="pc-rojo">no se pudo registrar en el historial</span>' : ''}`);
            R.appHecho = true;
          }
        }
        if (R.app && !R.appHecho) {
          // Sin GitHub: los archivos que publica la página (JSON), para no quedar sin respaldo del aplicativo.
          const desde = R.conBd ? 80 : 0;
          const aplicativo = await leerAplicativo(desde, 92);
          const respaldo = {
            sistema: 'Financiero CONSISAV', formato: 1, contenido: 'APLICATIVO', generado: R.inicio.toISOString(), generado_local: fechaHora(R.inicio),
            usuario: (yo.usuario || '').toUpperCase(), ruta: R.ruta || null, aplicativo
          };
          const n = Object.keys(aplicativo.archivos).length;
          const nombre = `backup_aplicativo_${sello(R.inicio)}.json${gz}`;
          progreso(95, `Guardando <b>${esc(nombre)}</b>…`);
          const blob = await empacar(JSON.stringify(respaldo), 'application/json', R.comprimir);
          const destino = await guardarArchivo(nombre, blob, 'APL', R.inicio);
          const { error: e3 } = await sb.from('respaldos').insert({ organizacion_id: R.pOrg, localidad_id: R.pLoc, archivo: nombre, ruta: destino || null, tablas: 0, registros: 0, bytes: blob.size, lote: R.lote });
          R.hechos.push(`<b>${esc(nombre)}</b> · ${n} archivos publicados de la página (GitHub no respondió${avisoRepo ? ': ' + esc(avisoRepo) : ''}) · ${tamano(blob.size)}${e3 ? ' · <span class="pc-rojo">no se pudo registrar en el historial</span>' : ''}`);
          R.appHecho = true;
        }
        reanudar = null; fallo = null; abierta.destino = false; verH = null; verO = null;
        await cargarHistorial();
        pintar();
        progreso(100, `<i class="ti ti-circle-check" aria-hidden="true"></i> Backup completo${carpeta ? ` en la carpeta ${esc(carpeta.name)}` : ' (descargado)'}${R.plan || R.apl ? '' : ` · ${R.hechos.length} archivo(s)`}${R.parte > 1 ? ` · la base quedó en ${R.parte} partes: restaurarlas en orden` : ''}:<br>${R.hechos.join('<br>')}`);
        window.FIN.aviso(R.plan || R.apl ? 'Backup completo' : `Backup completo · ${R.hechos.length} archivo(s)`);
      } catch (err) {
        const tabla = R?.tablaActual || null;
        const mensaje = `${tabla ? `Tabla ${tabla}: ` : ''}${err?.message || err}${err?.details ? ` · ${err.details}` : ''}${err?.hint ? ` · ${err.hint}` : ''}`;
        fallo = { tabla, mensaje, ...explicar(err, tabla) };
        // Queda en el historial como ERROR, con la causa y el avance.
        await sb.from('respaldos').insert({ organizacion_id: pOrg, localidad_id: pLoc, lote: R?.lote || null, archivo: `backup_bd_${R?.alcance || 'TODAS_TODAS'}_${sello(R?.inicio || new Date())} (incompleto)`,
          ruta: R?.ruta || null, tablas: R?.plan ? R.plan.filter((m) => m.estado === 'ok').reduce((t, m) => t + m.tablas.length, 0) : R?.idx || 0, registros: R?.leidas || 0, bytes: 0, estado: 'ERROR',
          detalle: `${fallo.causa}\n${R ? `Avance: ${R.plan ? `${R.plan.filter((m) => m.estado === 'ok').length} de ${R.plan.length} módulos guardados` : `${R.hechos.length} parte(s) guardada(s)`}, ${R.leidas} registros.\n` : ''}Cómo proceder: ${fallo.pasos.join(' ')}\nDetalle: ${mensaje}` });
        await cargarHistorial();
        pintar();
        window.FIN.aviso('El backup no terminó: revisa la causa y cómo continuar');
        cont.querySelector('.bu-fallo')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } finally {
        trabajando = false;
        cont.querySelectorAll('[data-generar], [data-continuar], [data-total]').forEach((b) => { b.disabled = false; });
      }
    }

    cont.addEventListener('change', (e) => {
      if (e.target.name === 'org') { sel.org = e.target.value; sel.loc = ''; return usarCarpeta().then(pintar); }
      if (e.target.name === 'loc') { sel.loc = e.target.value; return usarCarpeta().then(pintar); }
      if (e.target.name === 'comprimir') { comprimirArchivo = e.target.checked; return pintar(); }
      if (e.target.name === 'p_activo') { prog.activo = e.target.checked; return pintar(); }
      if (e.target.name === 'p_frecuencia') { prog.frecuencia = e.target.value; return pintar(); }
      if (e.target.name === 'p_dia') { prog.dia_semana = Number(e.target.value); return; }
      if (e.target.name === 'p_semana') { prog.semana_mes = Number(e.target.value); return; }
      if (e.target.name === 'p_hora') { prog.hora = e.target.value; return; }
      if (e.target.name === 'contenido') {
        const k = e.target.value;
        if (k === 'todo') { contenido.app = e.target.checked; contenido.bd = e.target.checked; } else contenido[k] = e.target.checked;
        guardarLocal('fin.backup.contenido', contenido.app && contenido.bd ? 'todo' : contenido.app ? 'app' : contenido.bd ? 'bd' : 'ninguno');
        pintar();
      }
    });
    // La ruta escrita se recuerda (también al repintar el formulario).
    cont.addEventListener('input', (e) => { if (e.target.name === 'ruta') guardarLocal('fin.backup.ruta', e.target.value.trim()); });
    cont.addEventListener('click', async (e) => {
      const error = () => cont.querySelector('.modal-error');
      if (e.target.closest('[data-continuar]')) return generar(cont.querySelector('.bu-form'), true);
      if (e.target.closest('[data-total]')) {
        // Backup total: todas las organizaciones y localidades, base de datos y aplicativo, a la carpeta fija.
        sel.org = ''; sel.loc = ''; contenido.app = true; contenido.bd = true; guardarLocal('fin.backup.contenido', 'todo');
        await usarCarpeta(); pintar();
        return generar(cont.querySelector('.bu-form'));
      }
      if (e.target.closest('[data-descartar]')) { reanudar = null; fallo = null; return pintar(); }
      const bh = e.target.closest('[data-bh]'); if (bh && !e.target.closest('summary, a')) { verH = bh.dataset.bh; verO = null; return repintarHistorial(); }
      const bo = e.target.closest('[data-bo]'); if (bo) { verO = bo.dataset.bo; return repintarHistorial(); }
      const ab = e.target.closest('[data-bu-abrir]');
      if (ab) { const k = ab.dataset.buAbrir; abierta[k] = !abierta[k]; return pintar(); }
      if (e.target.closest('[data-guardar-prog]')) {
        const p = { activo: false, frecuencia: 'DIARIA', dia_semana: 5, semana_mes: 1, hora: '22:00', ...(programacion || {}), ...prog };
        if (!p.hora) { error().textContent = 'Indica la hora de ejecución del backup automático.'; return; }
        if (p.frecuencia !== 'DIARIA' && !p.dia_semana) { error().textContent = 'Indica el día de la semana.'; return; }
        const { error: e1 } = await sb.from('backup_programacion').update({ activo: !!p.activo, frecuencia: p.frecuencia, dia_semana: p.frecuencia === 'DIARIA' ? null : Number(p.dia_semana),
          semana_mes: p.frecuencia === 'MENSUAL' ? Number(p.semana_mes || 1) : null, hora: p.hora, organizacion_id: sel.org ? Number(sel.org) : null, localidad_id: sel.loc ? Number(sel.loc) : null }).eq('id', 1);
        if (e1) { error().textContent = window.UI.traducirError(e1); return; }
        Object.keys(prog).forEach((k) => delete prog[k]); abierta.prog = false;
        await cargarHistorial(); pintar();
        window.FIN.aviso(programacion?.activo ? `Backup automático programado · próximo ${fechaHora(programacion.proximo)}` : 'Backup automático desactivado');
        return;
      }
      if (e.target.closest('[data-probar]')) {
        const b = e.target.closest('[data-probar]'); b.disabled = true;
        progreso(30, 'Iniciando el backup automático en el servidor…');
        const { data, error: e2 } = await sb.rpc('probar_backup_programado');
        cont.querySelector('[data-progreso]').hidden = true;
        if (e2) { b.disabled = false; error().textContent = window.UI.traducirError(e2); return; }
        await cargarHistorial(); pintar();
        window.FIN.aviso(data === 'EN PROCESO' ? 'Backup automático iniciado: el servidor lo genera por partes en unos minutos y aparecerá en el historial' : data === 'EXITOSO' ? 'Backup automático de prueba: exitoso' : 'El backup automático de prueba tuvo un error: mira el detalle en el historial');
        return;
      }
      const bc = e.target.closest('[data-copiar]');
      if (bc) {
        if (bc.disabled) return;
        bc.disabled = true; bc.innerHTML = '<i class="ti ti-loader-2" aria-hidden="true"></i> Copiando…';
        try {
          if (superadmin && puedeCarpeta && !carpetaTotal) {
            const antes = { ...sel }; sel.org = ''; sel.loc = '';
            try { await elegirCarpeta(); } finally { Object.assign(sel, antes); await usarCarpeta(); }
          }
          const n = await copiarPendientes({ pedir: true, carpetaDada: superadmin ? carpetaTotal : null, avance: (v, de) => { bc.innerHTML = `<i class="ti ti-loader-2" aria-hidden="true"></i> Copiando… ${v} de ${de} módulos`; } });
          if (carpeta) { try { permiso = await carpeta.queryPermission({ mode: 'readwrite' }); } catch { /* sin permiso */ } }
          await cargarHistorial(); pintar();
          window.FIN.aviso(n ? (n === 1 ? 'Se copió 1 backup automático' : `Se copiaron ${n} backups automáticos`) : 'No se copió ningún backup: revisa el permiso de la carpeta');
        } catch (err) { error().textContent = err?.name === 'CarpetaIncorrecta' ? err.message : err?.name === 'AbortError' ? `Elige la carpeta ${RUTA_TOTAL} para copiar los backups.` : err?.name === 'NotAllowedError' ? 'El navegador no dio permiso para escribir en la carpeta.' : window.UI.traducirError(err); }
        return;
      }
      if (!e.target.closest('[data-carpeta]')) return;
      try {
        await elegirCarpeta();
        permiso = 'granted';
        const ruta = cont.querySelector('[name=ruta]');
        if (!esTotal() && ruta && !ruta.value.trim()) guardarLocal('fin.backup.ruta', carpeta.name);
        pintar();
      } catch (err) {
        if (err?.name === 'CarpetaIncorrecta') { pintar(); cont.querySelector('.modal-error').textContent = err.message; return; }
        if (err?.name !== 'AbortError') window.FIN.aviso('No se pudo abrir la carpeta');
      }
    });
    cont.addEventListener('submit', (e) => { if (e.target.matches('.bu-form')) { e.preventDefault(); generar(e.target); } });

    const reloj = setInterval(() => {
      if (!cont.isConnected) return clearInterval(reloj);
      const r = cont.querySelector('[data-reloj]');
      if (r) r.textContent = fechaHora(new Date());
    }, 1000);

    iniciar();
  };
})();
