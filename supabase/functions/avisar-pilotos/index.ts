// Edge Function «avisar-pilotos» (script 646): notificación en el celular del piloto aunque esté bloqueado o en otra aplicación.
//   accion «preparar»: crea, una sola vez, las claves del servidor. accion «avisar»: envía los mensajes pendientes de una empresa.
// La llama la oficina o un piloto con sesión. El texto viaja cifrado de extremo a extremo (RFC 8291): Google, Mozilla o Apple solo lo transportan.
// Instalación (panel de Supabase): Edge Functions › Deploy a new function › Via editor › nombre «avisar-pilotos» › pegar este archivo › Deploy.
//   No necesita secretos.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// cifrado:inicio
type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (t: string) => new TextEncoder().encode(t) as Bytes;
const aB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = (t: string) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)) as Bytes;
const unir = (...p: Uint8Array[]) => { const r = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r as Bytes; };
async function hkdf(sal: Bytes, material: Bytes, info: Bytes, largo: number) {
  const k = await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, largo * 8)) as Bytes;
}
// Cuerpo aes128gcm de un solo bloque.
async function cifrar(texto: string, p256dh: string, auth: string, par: CryptoKeyPair, sal: Bytes) {
  const suya = deB64(p256dh), mia = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey)) as Bytes;
  const publica = await crypto.subtle.importKey("raw", suya, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: publica }, par.privateKey, 256)) as Bytes;
  const ikm = await hkdf(deB64(auth), comun, unir(utf8("WebPush: info\0"), suya, mia), 32);
  const clave = await crypto.subtle.importKey("raw", await hkdf(sal, ikm, utf8("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(sal, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const datos = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, unir(utf8(texto), new Uint8Array([2]))));
  return unir(sal, new Uint8Array([0, 0, 16, 0, mia.length]), mia, datos);
}
// Firma que identifica a este servidor ante el servicio de notificaciones (VAPID, RFC 8292).
async function firma(endpoint: string, publica: string, privada: JsonWebKey, ahora = Date.now()) {
  const k = await crypto.subtle.importKey("jwk", privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const cuerpo = [{ typ: "JWT", alg: "ES256" }, { aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: "https://consisav.github.io/Financiero/" }].map((x) => aB64(utf8(JSON.stringify(x)))).join(".");
  const f = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, utf8(cuerpo)));
  return `vapid t=${cuerpo}.${aB64(f)}, k=${publica}`;
}
// cifrado:fin

type Envio = { mensaje: number; texto: string; prioridad: string; en: string; de?: string | null; suscripcion: number; endpoint: string; p256dh: string; auth: string };
type Claves = { publica: string; privada: JsonWebKey };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!, opciones = { auth: { persistSession: false } };
    const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { ...opciones, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { accion, localidad, mensaje } = await req.json().catch(() => ({}));
    // La oficina, o un piloto de esa empresa (script 648; sin él, solo la oficina).
    let permiso = await usuario.rpc("dr_puede_avisar", { p_localidad: Number.isSafeInteger(localidad) ? localidad : null });
    if (permiso.error) permiso = await usuario.rpc("puede_editar_catalogos");
    if (permiso.error || permiso.data !== true) return responder({ error: "No tienes permiso para avisar a los pilotos." }, 403);
    const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, opciones);
    const leer = async () => { const { data, error } = await sb.from("dr_push_claves").select("publica, privada").maybeSingle(); if (error) throw error; return data as Claves | null; };
    let claves = await leer();
    if (!claves) {
      const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
      const { kty, crv, x, y, d } = await crypto.subtle.exportKey("jwk", par.privateKey);
      const { error } = await sb.from("dr_push_claves").insert({ id: 1, publica: aB64(new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey))), privada: { kty, crv, x, y, d } });
      if (error && error.code !== "23505") throw error; // 23505: otra llamada las creó al mismo tiempo
      claves = (await leer())!;
    }
    if (accion === "preparar") return responder({ ok: true });
    if (accion !== "avisar" || !Number.isSafeInteger(localidad) || (mensaje != null && !Number.isSafeInteger(mensaje))) return responder({ error: "Faltan datos." }, 400);

    const { data, error } = await sb.rpc("dr_push_tomar", { p_localidad: localidad, p_mensaje: mensaje ?? null });
    if (error) throw error;
    const envios = data as Envio[], avisados = new Set<number>(), vencidas: number[] = [];
    await Promise.all(envios.map(async (e) => {
      try {
        const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
        const cuerpo = await cifrar(JSON.stringify({ id: e.mensaje, texto: e.texto, prioridad: e.prioridad, en: e.en, de: e.de ?? undefined }), e.p256dh, e.auth, par, crypto.getRandomValues(new Uint8Array(16)));
        const ttl = Math.max(60, Math.floor((new Date(e.en).getTime() + 86400000 - Date.now()) / 1000));
        const r = await fetch(e.endpoint, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000), body: cuerpo,
          headers: { Authorization: await firma(e.endpoint, claves!.publica, claves!.privada), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(ttl), Urgency: "high" } });
        if (r.status >= 200 && r.status < 300) avisados.add(e.mensaje);
        else if (r.status === 404 || r.status === 410) vencidas.push(e.suscripcion);
        else console.error("Aviso rechazado", new URL(e.endpoint).host, r.status, (await r.text()).slice(0, 200));
      } catch (x) { console.error("Aviso no enviado", x instanceof Error ? x.message : x); }
    }));
    const cierre = await sb.rpc("dr_push_cerrar", { p_avisados: [...avisados], p_vencidas: vencidas });
    if (cierre.error) throw cierre.error;
    return responder({ ok: true, avisados: [...avisados], sin_avisar: [...new Set(envios.map((e) => e.mensaje))].filter((id) => !avisados.has(id)) });
  } catch (e) {
    console.error(e);
    return responder({ error: "No se pudo avisar a los celulares. Revisa que el script 646 esté instalado." }, 500);
  }
});
