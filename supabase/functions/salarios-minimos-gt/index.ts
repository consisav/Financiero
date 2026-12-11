// Edge Function «salarios-minimos-gt»: lee la tabla oficial de salarios mínimos que publica el Ministerio de
// Trabajo y Previsión Social (https://mintrabajo.gob.gt/salario-minimo/) y la devuelve ordenada por
// circunscripción y actividad. No guarda nada: la pantalla Nóminas › Mantenimientos › Salarios mínimos muestra
// los cambios y el usuario decide si los aplica. Solo la llama un usuario con sesión (verify_jwt).
// No usa secretos.
// Instalación (panel de Supabase): Edge Functions › Deploy a new function › nombre «salarios-minimos-gt» ›
// pegar este archivo › Deploy.
const FUENTE = "https://mintrabajo.gob.gt/salario-minimo/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const limpiar = (s: string) =>
  s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const monto = (s: string) => {
  // «Q. 3,791.20» → 3791.2 (el punto de «Q.» no es decimal).
  const m = /\d[\d,]*(?:\.\d+)?/.exec(String(s));
  const n = m ? Number(m[0].replace(/,/g, "")) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
const actividad = (s: string) => {
  const t = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (t.includes("MAQUILA") || t.includes("EXPORTADORA")) return "EXPORTADORA Y DE MAQUILA";
  if (t.includes("NO AGRICOLA")) return "NO AGRÍCOLA";
  if (t.includes("AGRICOLA")) return "AGRÍCOLA";
  return null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const r = await fetch(FUENTE, { headers: { "User-Agent": "Mozilla/5.0 (CONSISAV Financiero)" } });
    if (!r.ok) return responder({ error: `El sitio del Ministerio de Trabajo respondió ${r.status}.` }, 502);
    const html = (await r.text()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "");
    const texto = limpiar(html);
    const anio = Number(/Salario M[ií]nimo\s+(20\d{2})/i.exec(texto)?.[1] || 0);
    const tablas = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)];
    const filas: Record<string, unknown>[] = [];
    tablas.forEach((t, i) => {
      // La página trae dos tablas en pestañas: CE1 (departamento de Guatemala) y CE2 (resto del país).
      if (i > 1) return;
      const ce = i + 1;
      for (const tr of t[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
        const c = [...tr[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((x) => limpiar(x[1]));
        const act = c.length >= 6 ? actividad(c[0]) : null;
        if (!act) continue;
        filas.push({
          actividad: act, circunscripcion: `CIRCUNSCRIPCIÓN ${ce}`, incremento: c[1],
          salario_diario: monto(c[2]), salario_mensual: monto(c[3]), bonificacion: monto(c[4]), total: monto(c[5]),
        });
      }
    });
    const malas = filas.filter((f) => [f.salario_diario, f.salario_mensual, f.bonificacion].some((v) => !Number.isFinite(v as number) || (v as number) <= 0));
    if (!anio || filas.length < 3 || malas.length) {
      return responder({ error: "No se pudo leer la tabla de salarios mínimos: el sitio del Ministerio de Trabajo cambió su formato. Ingrésalos a mano." }, 422);
    }
    return responder({ anio, fuente: FUENTE, consultado: new Date().toISOString(), filas });
  } catch (e) {
    return responder({ error: `No se pudo consultar el sitio del Ministerio de Trabajo: ${(e as Error).message}` }, 502);
  }
});
