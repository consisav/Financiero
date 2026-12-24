// Encuentra el servidor «Session pooler» de un proyecto de Supabase a partir de su identificador.
// Solo envía el saludo inicial de Postgres (usuario, sin contraseña): el servidor correcto pide autenticación y los demás
// responden que no conocen el proyecto.
const net = require('net');
const tls = require('tls');
const REGIONES = ['us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'sa-east-1', 'ca-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'eu-central-1', 'eu-central-2', 'eu-north-1', 'ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1', 'ap-northeast-2'];

function probar(host, ref) {
  return new Promise((listo) => {
    const s = net.connect({ host, port: 5432 });
    const fin = (r) => { clearTimeout(t); s.destroy(); listo(r); };
    const t = setTimeout(() => fin(false), 8000);
    s.on('error', () => fin(false));
    s.on('connect', () => { const b = Buffer.alloc(8); b.writeInt32BE(8, 0); b.writeInt32BE(80877103, 4); s.write(b); });
    s.once('data', (d) => {
      if (d.toString('latin1')[0] !== 'S') return fin(false);
      const c = tls.connect({ socket: s, servername: host, rejectUnauthorized: false }, () => {
        const p = Buffer.from(`user\0postgres.${ref}\0database\0postgres\0\0`);
        const h = Buffer.alloc(8); h.writeInt32BE(8 + p.length, 0); h.writeInt32BE(196608, 4);
        c.write(Buffer.concat([h, p]));
      });
      c.on('error', () => fin(false));
      c.once('data', (x) => fin(x.toString('latin1')[0] === 'R'));
    });
  });
}

module.exports = async function buscarPooler(ref) {
  const hosts = REGIONES.flatMap((r) => [`aws-0-${r}.pooler.supabase.com`, `aws-1-${r}.pooler.supabase.com`]);
  const r = await Promise.all(hosts.map(async (h) => ((await probar(h, ref)) ? h : null)));
  return r.filter(Boolean);
};
