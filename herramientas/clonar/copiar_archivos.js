// Copia todos los archivos de Storage de un proyecto de Supabase a otro (lo llama clonar.ps1).
// Lee ORIGEN_URL, ORIGEN_KEY, DESTINO_URL y DESTINO_KEY del entorno (llaves secretas / service_role).
// En el origen solo lee. En el destino crea los buckets que falten (con la misma configuración) y sube cada archivo;
// si ya existe se reemplaza, así que se puede volver a correr sin duplicar nada.
const O = { url: (process.env.ORIGEN_URL || '').replace(/\/+$/, ''), key: process.env.ORIGEN_KEY || '' };
const D = { url: (process.env.DESTINO_URL || '').replace(/\/+$/, ''), key: process.env.DESTINO_KEY || '' };
if (!O.url || !O.key || !D.url || !D.key) { console.error('Faltan la URL o la llave de algún proyecto.'); process.exit(1); }
if (O.url === D.url) { console.error('Origen y destino son el mismo proyecto. No se hizo nada.'); process.exit(1); }

const enc = (ruta) => ruta.split('/').map(encodeURIComponent).join('/');
const cab = (p, extra = {}) => ({ apikey: p.key, Authorization: `Bearer ${p.key}`, ...extra });
async function api(p, metodo, ruta, cuerpo, extra) {
  const r = await fetch(p.url + '/storage/v1' + ruta, {
    method: metodo,
    headers: cab(p, cuerpo && !(cuerpo instanceof Uint8Array) ? { 'Content-Type': 'application/json', ...extra } : extra),
    body: cuerpo === undefined ? undefined : cuerpo instanceof Uint8Array ? cuerpo : JSON.stringify(cuerpo),
  });
  if (!r.ok) throw new Error(`${metodo} ${ruta}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}

// Lista recursiva: las carpetas vienen con id null.
async function listar(bucket, prefijo = '') {
  const res = [];
  for (let off = 0; ; off += 1000) {
    const r = await api(O, 'POST', `/object/list/${encodeURIComponent(bucket)}`, { prefix: prefijo, limit: 1000, offset: off, sortBy: { column: 'name', order: 'asc' } });
    const filas = await r.json();
    for (const f of filas) {
      const ruta = prefijo ? `${prefijo}/${f.name}` : f.name;
      if (f.id === null) res.push(...(await listar(bucket, ruta)));
      else if (f.name !== '.emptyFolderPlaceholder') res.push({ ruta, tipo: f.metadata?.mimetype || 'application/octet-stream' });
    }
    if (filas.length < 1000) break;
  }
  return res;
}

(async () => {
  const bO = await (await api(O, 'GET', '/bucket')).json();
  const bD = new Set((await (await api(D, 'GET', '/bucket')).json()).map((b) => b.id));
  let total = 0, fallos = 0;
  console.log(`Buckets en el origen: ${bO.length}`);
  for (const b of bO) {
    if (!bD.has(b.id)) {
      await api(D, 'POST', '/bucket', { id: b.id, name: b.name, public: b.public, file_size_limit: b.file_size_limit, allowed_mime_types: b.allowed_mime_types });
      console.log(`  Bucket ${b.id}: creado en el destino`);
    }
    const archivos = await listar(b.id);
    let ok = 0;
    for (const a of archivos) {
      try {
        const datos = new Uint8Array(await (await api(O, 'GET', `/object/${encodeURIComponent(b.id)}/${enc(a.ruta)}`)).arrayBuffer());
        await api(D, 'POST', `/object/${encodeURIComponent(b.id)}/${enc(a.ruta)}`, datos, { 'Content-Type': a.tipo, 'x-upsert': 'true' });
        ok++;
      } catch (e) { fallos++; console.log(`    FALLO ${b.id}/${a.ruta}: ${e.message}`); }
    }
    total += ok;
    console.log(`  Bucket ${b.id}: ${ok} de ${archivos.length} archivos copiados`);
  }
  console.log(`Archivos copiados: ${total}. Fallos: ${fallos}.`);
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
