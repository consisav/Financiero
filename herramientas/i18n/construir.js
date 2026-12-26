// Une los diccionarios web/i18n/<idioma>_*.json en web/js/i18n_<idioma>.js (window.I18N_EN, window.I18N_DE), que carga
// js/idioma.js cuando se elige ese idioma. El último archivo (en orden alfabético) manda.
// Uso: node herramientas/i18n/construir.js
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../../web/i18n');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
for (const idioma of ['en', 'de']) {
  const dic = {};
  for (const f of fs.readdirSync(dir).filter((x) => x.startsWith(`${idioma}_`) && x.endsWith('.json')).sort()) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))) dic[norm(k)] = v;
  const limpio = Object.fromEntries(Object.entries(dic).filter(([k, v]) => typeof v === 'string' && v && k !== v));
  fs.writeFileSync(path.join(dir, `../js/i18n_${idioma}.js`), `// Generado por herramientas/i18n/construir.js desde web/i18n/${idioma}_*.json: no editar a mano.\nwindow.I18N_${idioma.toUpperCase()} = ${JSON.stringify(limpio)};\n`);
  console.log(idioma, 'textos', Object.keys(limpio).length);
}
