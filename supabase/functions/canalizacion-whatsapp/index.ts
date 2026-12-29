// Edge Function «canalizacion-whatsapp»: une la central telefónica con la API de llamadas de WhatsApp (Meta).
// - Meta avisa aquí lo que pasa con cada llamada (firma X-Hub-Signature-256 obligatoria).
// - La pantalla pide permiso, marca y cuelga con la sesión de la persona; el script 722 decide si puede.
// Se publica con --no-verify-jwt porque Meta no envía sesión: cada petición se valida aquí.
// Secretos de Supabase: WHATSAPP_TOKEN, WHATSAPP_APP_SECRET y WHATSAPP_VERIFY_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const secreto = (n: string) => (Deno.env.get(n) ?? "").trim();
const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Aviso extends Error {}

// Lo que responde Meta, dicho para quien está llamando.
const ERRORES: Record<number, string> = {
  100: "Meta no aceptó los datos de la llamada.",
  190: "La clave de Meta venció o no es válida. Un administrador debe renovar WHATSAPP_TOKEN.",
  10: "La clave de Meta no tiene permiso para llamadas de WhatsApp.",
  200: "La clave de Meta no tiene permiso para llamadas de WhatsApp.",
  131026: "Ese número no puede recibir mensajes de WhatsApp de la empresa.",
  131030: "Con el número de prueba solo se puede llamar a los teléfonos agregados como destinatarios en el panel de Meta.",
  131042: "Falta un método de pago válido en la cuenta de Meta.",
  131044: "Falta un método de pago válido en la cuenta de Meta.",
  131047: "Para pedirle permiso, la persona debe escribir primero al WhatsApp de la empresa. Después tienes 24 horas para pedirlo.",
  131055: "El número tiene activado SIP. Desactívalo en Meta para llamar desde aquí.",
  138000: "Las llamadas no están activadas en el número. Usa «Activar llamadas en Meta».",
  138001: "Ese número no puede recibir llamadas de WhatsApp de la empresa.",
  138002: "Meta llegó al límite de llamadas al mismo tiempo.",
  138003: "Ya hay una llamada con ese número.",
  138005: "Se hicieron demasiadas llamadas seguidas. Espera unos minutos.",
  138006: "La persona todavía no ha dado permiso para que la llames.",
  138009: "Ya se le pidió permiso hace poco. Meta limita cuántas veces se puede pedir.",
  138012: "Se llegó al límite de llamadas a esta persona por hoy.",
  138013: "Meta no permite que ese número de empresa haga llamadas. No están disponibles, por ejemplo, para números de Estados Unidos.",
  138014: "Meta pausó las llamadas de este número por baja calidad.",
  138015: "El número todavía no llega al límite de 2,000 personas al día que Meta exige para llamadas.",
  138017: "La persona ya dio permiso permanente.",
  138018: "Falta suscribir la aplicación de Meta al evento «calls» y a la cuenta de WhatsApp.",
};

async function meta(ruta: string, cuerpo?: unknown) {
  const token = secreto("WHATSAPP_TOKEN");
  if (!token) throw new Aviso("Falta conectar WhatsApp con Meta: no está el secreto WHATSAPP_TOKEN en Supabase.");
  const r = await fetch(`https://graph.facebook.com/${secreto("WHATSAPP_API_VERSION") || "v24.0"}/${ruta}`, {
    method: cuerpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) {
    const c = Number(d.error?.code ?? 0);
    console.error("Meta", r.status, c, d.error?.error_subcode ?? "");
    throw new Aviso(ERRORES[c] ?? `Meta no aceptó la solicitud (código ${c || r.status}).`);
  }
  return d;
}
const colgar = (numero: string, llamada: string) =>
  meta(`${numero}/calls`, { messaging_product: "whatsapp", call_id: llamada, action: "terminate" });

const servidor = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function firmaValida(cuerpo: Uint8Array, firma: string) {
  const clave = secreto("WHATSAPP_APP_SECRET"), hex = firma.replace(/^sha256=/, "");
  if (!clave || !/^[0-9a-f]{64}$/i.test(hex)) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(clave), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", k, Uint8Array.from(hex.match(/../g)!, (x) => parseInt(x, 16)), cuerpo);
}

// Avisos de Meta. Si algo falla se responde 500 para que Meta lo vuelva a enviar.
async function avisos(req: Request) {
  const cuerpo = new Uint8Array(await req.arrayBuffer());
  if (!(await firmaValida(cuerpo, req.headers.get("x-hub-signature-256") ?? ""))) return new Response("Firma no válida", { status: 401 });
  const sb = servidor(), datos = JSON.parse(new TextDecoder().decode(cuerpo));
  for (const e of datos.entry ?? []) {
    for (const c of e.changes ?? []) {
      const v = c.value ?? {}, numero = String(v.metadata?.phone_number_id ?? "");
      const xs = [
        ...(v.calls ?? []).filter((x: any) => x.direction !== "USER_INITIATED").map((x: any) => ({ id: x.id, tel: x.to, evento: x.event, sdp: x.session?.sdp ?? null, s: x.duration ?? null })),
        ...(v.statuses ?? []).filter((x: any) => x.type === "call").map((x: any) => ({ id: x.id, tel: x.recipient_id, evento: x.status, sdp: null, s: null })),
      ];
      for (const x of xs) {
        if (!x.id || !x.evento) continue;
        const { data, error } = await sb.rpc("can_wa_evento", {
          p_numero_id: numero, p_llamada: String(x.id), p_telefono: String(x.tel ?? ""), p_evento: String(x.evento), p_sdp: x.sdp, p_segundos: x.s === null ? null : Math.round(Number(x.s) || 0),
        });
        if (error) { console.error("aviso", error.message); return new Response("Error", { status: 500 }); }
        // La persona del equipo ya había colgado: se cuelga también en Meta.
        if (data === true) await colgar(numero, String(x.id)).catch(() => {});
      }
    }
  }
  return new Response("ok");
}

async function pantalla(req: Request) {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const rpc = async (f: string, p: Record<string, unknown>) => { const { data, error } = await sb.rpc(f, p); if (error) throw new Aviso(error.message); return data; };
  const b = await req.json(), loc = Number(b.localidad);

  if (b.accion === "permiso" || b.accion === "pedir") {
    const d = await rpc("can_wa_destino", { p_loc: loc, p: b.destino ?? {} });
    if (b.accion === "pedir") {
      await meta(`${d.numero_id}/messages`, {
        messaging_product: "whatsapp", recipient_type: "individual", to: d.telefono, type: "interactive",
        interactive: { type: "call_permission_request", action: { name: "call_permission_request" }, body: { text: "¿Nos permites llamarte por WhatsApp?" } },
      });
      return { pedido: true };
    }
    const r = await meta(`${d.numero_id}/call_permissions?user_wa_id=${d.telefono}`);
    const puede = (n: string) => (r.actions ?? []).find((x: any) => x.action_name === n)?.can_perform_action === true;
    return { puede: puede("start_call"), pedir: puede("send_call_permission_request"), estado: r.permission?.status ?? "no_permission", numero: d.numero };
  }

  if (b.accion === "llamar") {
    if (typeof b.sdp !== "string" || b.sdp.length < 20 || b.sdp.length > 30000) throw new Aviso("Los datos de la conexión no son válidos.");
    const l = await rpc("can_wa_llamada", { p_id: Number(b.id), p_disp: b.disp });
    if (!l || l.estado !== "TIMBRANDO" || l.llamada) throw new Aviso("La llamada ya no está disponible.");
    const r = await meta(`${l.numero_id}/calls`, { messaging_product: "whatsapp", to: l.telefono, action: "connect", session: { sdp_type: "offer", sdp: b.sdp } });
    const id = r.calls?.[0]?.id;
    if (!id) throw new Aviso("Meta no devolvió la llamada.");
    const { data, error } = await servidor().rpc("can_wa_marcada", { p_id: Number(b.id), p_llamada: id });
    // Sin registro no habría cómo colgarla después; y si ya colgaron aquí, tampoco debe seguir timbrando.
    if (error || data !== "TIMBRANDO" && data !== "EN_CURSO") { await colgar(l.numero_id, id).catch(() => {}); throw new Aviso("La llamada terminó antes de conectarse."); }
    return { ok: true };
  }

  if (b.accion === "colgar") {
    const l = await rpc("can_wa_llamada", { p_id: Number(b.id), p_disp: b.disp });
    if (l?.llamada && !l.cerrada && l.estado === "TERMINADA") await colgar(l.numero_id, l.llamada).catch(() => {});
    return { ok: true };
  }

  if (b.accion === "revisar" || b.accion === "activar") {
    const [w, admin] = await Promise.all([rpc("can_wa_ver", { p_loc: loc }), rpc("puede_editar_catalogos", {})]);
    if (!admin) throw new Aviso("Solo un administrador puede configurar WhatsApp.");
    if (!w) throw new Aviso("Primero guarda el identificador del número.");
    if (b.accion === "activar") { await meta(`${w.numero_id}/settings`, { calling: { status: "ENABLED", callback_permission_status: "ENABLED" } }); return { ok: true }; }
    const faltan = ["WHATSAPP_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"].filter((n) => !secreto(n));
    if (faltan.length) return { faltan };
    const n = await meta(`${w.numero_id}?fields=display_phone_number,verified_name`);
    const s = await meta(`${w.numero_id}/settings`).catch((e) => ({ aviso: e.message }));
    return { faltan, numero: n.display_phone_number ?? "", nombre: n.verified_name ?? "", llamadas: s.calling?.status ?? null, aviso: s.aviso ?? null };
  }
  throw new Aviso("Acción no válida.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method === "GET") {
      const q = new URL(req.url).searchParams, t = secreto("WHATSAPP_VERIFY_TOKEN");
      return t && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === t
        ? new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } }) : new Response("No autorizado", { status: 403 });
    }
    if (req.method !== "POST") return responder({ error: "Método no permitido" }, 405);
    if (!req.headers.get("Authorization")) return await avisos(req);
    return responder(await pantalla(req));
  } catch (e) {
    if (e instanceof Aviso) return responder({ error: e.message });
    console.error(e);
    return responder({ error: "No se pudo comunicar con WhatsApp. Inténtalo de nuevo." }, 500);
  }
});
