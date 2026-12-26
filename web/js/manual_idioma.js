// Manuales en el idioma activo. Los manuales están escritos en español (web/manuales y web/manuales/guias); la versión en
// inglés o alemán es un diccionario por módulo (web/manuales/en|de/<módulo>.json: { texto en español: traducción }). Lo que no
// esté traducido se muestra en español. Los comodines ({empresa}, {cliente}…) se conservan y los llena el visor.
(function () {
  const en = () => !!window.IDIOMA?.otro; // el manual se muestra en un idioma distinto del español
  const elegir = (es, ingles, aleman) => (window.IDIOMA ? window.IDIOMA.elegir(es, ingles, aleman) : es);
  const norma = (s) => String(s).replace(/\s+/g, ' ').trim();
  const NO = new Set(['id', 'tipo', 'pantalla', 'version', 'vista', 'icono', 'unidad']); // claves que usa el programa
  const guardado = {};
  async function diccionario(id, ver = '') {
    if (!en()) return null;
    // Textos que comparten varios módulos (comun.json) más los del módulo.
    const leer = (x) => fetch(`manuales/${window.IDIOMA.actual()}/${x}.json?v=${ver}`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    if (!guardado[id]) guardado[id] = Promise.all([leer('comun'), leer(id)]).then(([a, b]) => ({ ...a, ...b }));
    return guardado[id];
  }
  // Títulos que arma el visor con el nombre de la opción o del módulo.
  const ARMADOS = window.IDIOMA?.aleman ? [[/^Manual del módulo (.+)$/, (a) => `Handbuch zum Modul ${a}`], [/^Módulo (.+)$/, (a) => `Modul ${a}`], [/^Cómo operar (.+)$/, (a) => `So arbeiten Sie mit ${a}`],
    [/^(.+): opciones en desarrollo$/, (a) => `${a}: Optionen in Entwicklung`], [/^Vista general de (.+)$/, (a) => `${a}: Überblick`], [/^Preguntas \((\d+)\)$/, (a) => `Fragen (${a})`], [/^Página (\d+)$/, (a) => `Seite ${a}`], [/^(.+) (\(?\d+\/\d+\)?)$/, (a, b) => `${a} ${b}`],
    [/^(\d+) registro\(s\) en el sistema$/, (a) => `${a} Datensätze im System`]] : [[/^Manual del módulo (.+)$/, (a) => `${a} module manual`], [/^Módulo (.+)$/, (a) => `${a} module`], [/^Cómo operar (.+)$/, (a) => `How to use ${a}`],
    [/^(.+): opciones en desarrollo$/, (a) => `${a}: options in development`], [/^Vista general de (.+)$/, (a) => `${a}: overview`], [/^Preguntas \((\d+)\)$/, (a) => `Questions (${a})`], [/^Página (\d+)$/, (a) => `Page ${a}`], [/^(.+) (\(?\d+\/\d+\)?)$/, (a, b) => `${a} ${b}`],
    [/^(\d+) registro\(s\) en el sistema$/, (a) => `${a} record(s) in the system`]];
  // Texto suelto: el diccionario del manual, el del sistema o, si es una ruta («A › B · C»), cada parte por su lado.
  function texto(s, d) {
    if (!en() || typeof s !== 'string' || !s) return s;
    const k = norma(s);
    if (d && Object.prototype.hasOwnProperty.call(d, k)) return d[k];
    const ui = window.IDIOMA.dic(); // textos exactos del sistema antes que sus plantillas, que solo traducen una parte
    if (ui && Object.prototype.hasOwnProperty.call(ui, k)) return ui[k];
    if (k.includes(' › ')) return k.split(' › ').map((x) => texto(x, d)).join(' › ');
    if (k.includes(' · ')) return k.split(' · ').map((x) => texto(x, d)).join(' · ');
    if (d) for (const [re, f] of ARMADOS) { const m = k.match(re); if (m) return f(texto(m[1], d), m[2]); }
    if (!/\{\w+\}/.test(k)) { const t = window.IDIOMA.t(s); if (t !== s) return t; }
    if (d) {
      // «Grupo: opción, opción»: cada nombre por su lado.
      const p = k.indexOf(': ');
      if (p > 0 && p < 60) { const izq = texto(k.slice(0, p), d), res = k.slice(p + 2), der = texto(res, d); return `${izq}: ${der !== res ? der : res.split(', ').map((x) => texto(x, d)).join(', ')}`; }
    }
    return s;
  }
  // Todo el contenido de una guía o manual, sin tocar las claves del programa.
  function contenido(o, d) {
    if (!d) return o;
    if (typeof o === 'string') return texto(o, d);
    if (Array.isArray(o)) return o.map((x) => contenido(x, d));
    if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, NO.has(k) && typeof v === 'string' ? v : contenido(v, d)]));
    return o;
  }
  window.MANUAL_IDIOMA = { en, elegir, diccionario, texto, contenido };
})();
