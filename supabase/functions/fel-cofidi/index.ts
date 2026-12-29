// Edge Function «fel-cofidi»: certifica, anula y consulta DTE en línea con el certificador COFIDI.
// Es la versión en la nube de PK_FEL_DTE.p_crearDocEnvio + p_sendRequest (UTL_HTTP) del sistema anterior:
//   1. Con la sesión del usuario llama a sat_fel_preparar (valida permisos y el documento, y arma el XML del DTE).
//   2. Arma el sobre SOAP RequestTransaction (xmlns http://www.fact.com.mx/schema/ws) con el Requestor y el usuario
//      de COFIDI, el NIT emisor y el XML en Base64, y lo envía al web service configurado en sat_fel_conexiones.
//   3. Con la llave de servicio registra la respuesta (sat_fel_registrar_respuesta): autorización, serie, número,
//      fecha de certificación y XML certificado, y actualiza la factura o nota.
// Credenciales: nunca en el repositorio ni de vuelta al navegador. Primero las registradas por empresa o sucursal en
//   Integraciones SAT › Conexión del certificador (cifradas en Vault, script 715). Si no hay, las de Edge Functions › Secrets:
//   uno por localidad/empresa y ambiente, p. ej. para la empresa 3-01: COFIDI_REQUESTOR_PRUEBAS_3_01, COFIDI_USUARIO_PRUEBAS_3_01,
//   COFIDI_REQUESTOR_PRODUCCION_3_01 y COFIDI_USUARIO_PRODUCCION_3_01 (el guion del código de la empresa va como _).
//   El ambiente sale de sat_fel_conexiones.ambiente y el prefijo de sat_fel_conexiones.secreto (COFIDI si está vacío).
// Instalación: Edge Functions › Deploy a new function › nombre «fel-cofidi» › pegar este archivo › Deploy.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const x = (t: unknown) =>
  String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

function base64Utf8(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Secretos por localidad/empresa y ambiente (PRUEBAS / PRODUCCION), independientes entre sí:
//   <prefijo>_<nombre>_<AMBIENTE>_<empresa>, p. ej. COFIDI_REQUESTOR_PRODUCCION_3_02 (empresa 3-02).
// Nunca se usan los de PRODUCCION en PRUEBAS ni al revés.
function nombreSecreto(prefijo: string, nombre: string, ambiente: string, empresa: string): string {
  return `${prefijo}_${nombre}_${String(ambiente || "PRODUCCION").toUpperCase()}_${String(empresa).replace(/-/g, "_")}`;
}
// Nombre normalizado: mayúsculas, cualquier separador como «_», PRUEBA = PRUEBAS (al escribirlo en Secrets se cuelan
// guiones, espacios o minúsculas).
function normalizar(n: string): string {
  return n.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/_PRUEBA_/g, "_PRUEBAS_").replace(/^_+|_+$/g, "");
}
function secreto(nombre: string): string | undefined {
  // Primero el nombre exacto; si no, uno que solo difiera en mayúsculas o separadores.
  let v = Deno.env.get(nombre);
  if (!v) {
    const buscado = normalizar(nombre);
    const k = Object.keys(Deno.env.toObject()).find((n) => normalizar(n) === buscado);
    if (k) v = Deno.env.get(k);
  }
  // Sin espacios ni saltos de línea al inicio o al final (se cuelan al pegar el valor en Secrets).
  return (v || "").trim() || undefined;
}
// La respuesta de COFIDI repite el requestor y el usuario: se guarda sin ellos (solo los últimos 4 caracteres del requestor).
function ocultar(texto: string, requestor: string): string {
  const re = new RegExp(requestor.replace(/[^0-9A-Za-z-]/g, "."), "gi");
  return texto.replace(re, "****" + requestor.slice(-4)).replace(/(<(?:w+:)?UserName>)[^<]*(<)/gi, "$1****$2");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let procesoId: number | null = null;
  try {
    const { origen, id, proceso = "CERTIFICAR", motivo = null } = await req.json();
    if (!["FACTURA", "NOTA"].includes(origen) || !Number(id)) return responder({ error: "Indica el documento (FACTURA o NOTA) y su id." }, 400);

    // 1. Preparar con la sesión del usuario (permisos y validaciones en la base de datos).
    const usuario = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: prep, error: e1 } = await usuario.rpc("sat_fel_preparar", { p_origen: origen, p_id: Number(id), p_proceso: proceso, p_motivo: motivo });
    if (e1) return responder({ error: e1.message }, 400);
    procesoId = prep.id;

    // 2. Conexión y credenciales.
    const { data: cx } = await admin.from("sat_fel_conexiones").select("*").eq("localidad_id", prep.localidad_id).maybeSingle();
    const falla = async (msg: string) => {
      const { data } = await admin.rpc("sat_fel_registrar_respuesta", { p_id: procesoId, p_http: null, p_respuesta: null, p_error: msg });
      return responder({ ...(data ?? {}), ok: false, error: msg }, 200);
    };
    if (!cx || !cx.activo || !cx.url) return await falla("La conexión con COFIDI de este establecimiento no está configurada o activa (Integraciones SAT › Conexión FEL).");
    const { data: loc } = await admin.from("localidades").select("codigo").eq("id", prep.localidad_id).maybeSingle();
    if (!loc?.codigo) return await falla("No se encontró la empresa del documento.");
    const pref = cx.secreto || "COFIDI";
    let nReq = nombreSecreto(pref, "REQUESTOR", cx.ambiente, loc.codigo);
    let nUsr = nombreSecreto(pref, "USUARIO", cx.ambiente, loc.codigo);
    // Registradas en el sistema para la sucursal del documento o para su empresa; si no hay, los secretos del servidor.
    const amb = String(cx.ambiente || "PRODUCCION").toUpperCase();
    const { data: reg, error: eReg } = await admin.rpc("sat_fel_credencial_leer", { p_origen: origen, p_doc: Number(id), p_ambiente: amb });
    if (eReg) return await falla("No se pudieron leer las credenciales registradas de la empresa. No se envió nada: vuelve a intentar.");
    const registrada = Boolean(reg?.requestor && reg?.usuario);
    let requestor: string | undefined = registrada ? reg.requestor : secreto(nReq);
    let user: string | undefined = registrada ? reg.usuario : secreto(nUsr);
    // Solo en PRUEBAS: si la empresa no tiene los suyos, se usan los generales <prefijo>_REQUESTOR_PRUEBAS o <prefijo>_REQUESTOR
    // (y _USUARIO). En PRODUCCION cada empresa usa siempre los suyos.
    if ((!requestor || !user) && amb === "PRUEBAS") {
      for (const suf of ["_PRUEBAS", ""]) {
        const r2 = secreto(`${pref}_REQUESTOR${suf}`), u2 = secreto(`${pref}_USUARIO${suf}`);
        if (r2 && u2) { requestor = r2; user = u2; nReq = `${pref}_REQUESTOR${suf}`; nUsr = `${pref}_USUARIO${suf}`; break; }
      }
    }
    if (!requestor || !user) {
      return await falla(`La empresa ${loc.codigo} no tiene credenciales de COFIDI para ${amb}. Regístralas en Integraciones SAT › Conexión del certificador › Credenciales por empresa.`);
    }

    // Datos según el tipo de conexión del sistema anterior: 1 certificar (Data1 identificador, Data2 XML, Data3 no. interno),
    // 2 anular (Data1 identificador, Data2 XML), 3 consultar (Data1 no. interno).
    let data1 = "", data2 = "", data3 = "", transaccion = cx.transaccion;
    if (proceso === "CERTIFICAR") { data1 = cx.dato_certificar; data2 = base64Utf8(prep.xml); data3 = prep.no_interno; }
    else if (proceso === "ANULAR") { data1 = cx.dato_anular; data2 = base64Utf8(prep.xml); }
    else { data1 = prep.no_interno; transaccion = cx.transaccion_consulta || cx.transaccion; }

    const sobre = `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><RequestTransaction xmlns="http://www.fact.com.mx/schema/ws">`
      + `<Requestor>${x(requestor)}</Requestor><Transaction>${x(transaccion)}</Transaction><Country>GT</Country><Entity>${x(prep.nit_emisor)}</Entity>`
      + `<User>${x(requestor)}</User><UserName>${x(user)}</UserName><Data1>${x(data1)}</Data1><Data2>${x(data2)}</Data2><Data3>${x(data3)}</Data3>`
      + `</RequestTransaction></soap:Body></soap:Envelope>`;

    // 3. Enviar (60 s como el sistema anterior) y registrar la respuesta.
    await admin.rpc("sat_fel_marcar_enviado", { p_id: procesoId });
    const headers: Record<string, string> = { "Content-Type": "text/xml; charset=utf-8" };
    if (cx.soap_action) headers["SOAPAction"] = cx.soap_action;
    let status = 0, texto = "";
    try {
      const r = await fetch(cx.url, { method: "POST", headers, body: sobre, signal: AbortSignal.timeout(60000) });
      status = r.status; texto = ocultar(await r.text(), requestor);
    } catch (e) {
      return await falla(`No hubo respuesta de COFIDI (${(e as Error).message}). Usa «Consultar en COFIDI» antes de volver a certificar.`);
    }
    const { data: res, error: e2 } = await admin.rpc("sat_fel_registrar_respuesta", { p_id: procesoId, p_http: status, p_respuesta: texto, p_error: status === 200 ? null : `COFIDI respondió HTTP ${status}.` });
    if (e2) return responder({ ok: false, error: e2.message, proceso: procesoId }, 500);
    // Si COFIDI no reconoce el Requestor, se informa qué se envió (nunca el valor completo) para revisarlo.
    if (res && res.ok === false && /requestor/i.test(JSON.stringify(res))) {
      let host = ""; try { host = new URL(cx.url).host; } catch { host = cx.url; }
      // COFIDI asigna un requestor a cada NIT: si con ese ya se certificó otro NIT, se dice de cuál es.
      const fin = requestor.slice(-4).replace(/[^0-9A-Za-z]/g, "");
      const { data: otro } = await admin.from("sat_fel_procesos").select("nit_emisor").eq("estado", "CERTIFICADO").neq("nit_emisor", prep.nit_emisor)
        .ilike("respuesta", `%${fin}</Requestor>%`).order("id", { ascending: false }).limit(1).maybeSingle();
      const cual = registrada ? `la credencial registrada de la ${reg.de === "SUCURSAL" ? "sucursal" : "empresa"}` : `el secreto ${nReq}`;
      const diag = `Se envió ${cual} (requestor terminado en «${fin}»), ambiente ${amb}, servidor ${host}, NIT emisor ${prep.nit_emisor}. `
        + (otro ? `Ese requestor es del NIT ${otro.nit_emisor}: con él ya se certificó. ` : "")
        + `${registrada ? "Corrige" : "Registra"} la de la empresa ${loc.codigo} en Integraciones SAT › Conexión del certificador › Credenciales por empresa.`;
      if (res.mensaje) res.mensaje = `${res.mensaje} · ${diag}`; else res.error = `${res.error || "COFIDI no reconoció el Requestor."} · ${diag}`;
    }
    return responder(res);
  } catch (e) {
    if (procesoId) await admin.rpc("sat_fel_registrar_respuesta", { p_id: procesoId, p_http: null, p_respuesta: null, p_error: (e as Error).message });
    return responder({ ok: false, error: (e as Error).message }, 500);
  }
});
