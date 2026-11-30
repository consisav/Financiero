// Ejecuta uno o varios scripts SQL de supabase/pendientes directo en la base (sin límite de tiempo) y muestra su resultado.
// Uso (PowerShell): $env:SUPABASE_DB_URL = "postgresql://..."; node ejecutar.js 334 335
// La cadena de conexión NO se guarda en ningún archivo ni se muestra.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const PEND = path.resolve(__dirname, '../../supabase/pendientes');

(async () => {
  const nums = process.argv.slice(2);
  if (!nums.length) { console.log('Uso: node ejecutar.js 334 [335 ...]'); process.exit(1); }
  if (!process.env.SUPABASE_DB_URL) { console.log('Falta la variable SUPABASE_DB_URL.'); process.exit(1); }
  const db = new Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, statement_timeout: 0 });
  await db.connect();
  for (const num of nums) {
    const f = fs.readdirSync(PEND).find((x) => x.startsWith(num + '_') && x.endsWith('.sql'));
    if (!f) { console.log('No encuentro el script ' + num); process.exit(1); }
    const t0 = Date.now();
    console.log(`Ejecutando ${f} ...`);
    try {
      const r = [].concat(await db.query(fs.readFileSync(path.join(PEND, f), 'utf8')));
      console.log(`OK ${f} (${Math.round((Date.now() - t0) / 1000)} s)`);
      const ult = r.filter((x) => x && x.rows && x.rows.length).pop();
      if (ult) console.table(ult.rows);
    } catch (e) {
      console.log(`ERROR en ${f}: ${e.message}${e.detail ? ' · ' + e.detail : ''}${e.where ? ' · ' + e.where : ''}`);
      await db.end(); process.exit(1);
    }
  }
  await db.end();
})().catch((e) => { console.log('ERROR: ' + e.message); process.exit(1); });
