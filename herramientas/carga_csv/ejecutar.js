// Ejecuta scripts SQL de supabase/pendientes directo en la base (sin límite de tiempo) y muestra su resultado.
// Si un script tiene varias partes (NNN_..._parte_K_de_M.sql), las ejecuta todas en orden dentro de UNA sola transacción:
// si alguna falla, no queda nada aplicado de ese script.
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
  // La cadena «Direct connection» solo funciona con IPv6: se cambia por el Session pooler del mismo proyecto.
  let cadena = process.env.SUPABASE_DB_URL;
  const u = new URL(cadena);
  const directa = u.hostname.match(/^db.([a-z0-9]{20}).supabase.co$/);
  if (directa) {
    console.log('Buscando el Session pooler del proyecto...');
    const hosts = await require('./pooler')(directa[1]);
    if (hosts.length !== 1) { console.log('No se encontro el Session pooler: copie esa cadena desde Connect.'); process.exit(1); }
    u.hostname = hosts[0]; u.port = '5432'; u.username = 'postgres.' + directa[1];
    cadena = u.toString();
    console.log('Se usa el Session pooler: ' + hosts[0]);
  }
  const db = new Client({ connectionString: cadena, ssl: { rejectUnauthorized: false }, statement_timeout: 0 });
  await db.connect();
  // El pooler de Supabase no aplica statement_timeout de la conexión: se fija en la sesión (los scripts grandes tardan varios minutos).
  await db.query('set statement_timeout = 0');
  db.on('notice', (n) => console.log('   · ' + n.message));
  const parte = (f) => { const m = f.match(/_parte_(\d+)_de_/); return m ? Number(m[1]) : 0; };
  for (const num of nums) {
    const archivos = fs.readdirSync(PEND).filter((x) => x.startsWith(num + '_') && x.endsWith('.sql')).sort((a, b) => parte(a) - parte(b));
    if (!archivos.length) { console.log('No encuentro el script ' + num); await db.end(); process.exit(1); }
    console.log(`Script ${num}: ${archivos.length} archivo(s), en una sola transacción.`);
    await db.query('begin');
    for (const f of archivos) {
      const t0 = Date.now();
      try {
        const r = [].concat(await db.query(fs.readFileSync(path.join(PEND, f), 'utf8')));
        console.log(`OK ${f} (${Math.round((Date.now() - t0) / 1000)} s)`);
        const ult = r.filter((x) => x && x.rows && x.rows.length).pop();
        if (ult) console.table(ult.rows);
      } catch (e) {
        console.log(`ERROR en ${f}: ${e.message}${e.detail ? ' · ' + e.detail : ''}${e.where ? ' · ' + e.where : ''}`);
        await db.query('rollback').catch(() => {});
        console.log(`Script ${num}: NO se aplicó nada (se deshizo la transacción).`);
        await db.end(); process.exit(1);
      }
    }
    await db.query('commit');
    console.log(`Script ${num}: aplicado completo.`);
  }
  await db.end();
})().catch((e) => { console.log('ERROR: ' + e.message); process.exit(1); });
