// Crear, modificar, anular e imprimir de Roles módulos (script 787). «Ver» lo resuelve app.js (script 770).
// 1) Los botones de lo que el rol no tiene marcado no aparecen en la pantalla ni en sus ventanas.
// 2) Lo que se intente guardar por otro camino (una celda que se edita sola, un botón de proceso) se detiene antes de enviarse.
// Quien no tiene rol asignado en Roles módulos, y el Super Administrador Global, trabajan igual que antes.
// Es un control de la pantalla: las reglas de seguridad por empresa siguen en la base de datos.
(function () {
  let quita = ''; // letras de lo que el rol NO puede en la pantalla abierta: c, m, a, i
  let aviso = () => {};
  const puede = (...xs) => xs.some((x) => !quita.includes(x));

  // ---------- Botones ----------
  const CREA = /\bti-(plus|circle-plus|square-plus|user-plus|file-plus|clipboard-plus|map-pin-plus|folder-plus)\b/;
  const CAMBIA = /\bti-(pencil|edit|eraser)\b/, GUARDA = /\bti-device-floppy\b/;
  const ANULA = /\bti-(trash|ban|credit-card-off|cash-off|circle-minus|user-off)\b/;
  const IMPRIME = /\bti-(printer|file-type-pdf|file-spreadsheet|file-type-xls|barcode)\b/;
  const ENTRA = /cargar|importar|subir|plantilla|upload|import|load |template|laden|vorlage/i; // un Excel que entra no es imprimir
  // Los botones sin ícono se reconocen por su texto, en los tres idiomas.
  const TEXTO = [[/^(\+|agregar|nuev[oa]s?|crear|add|new|create|hinzufügen|neue?r?s?|erstellen)(\s|$)/i, 'ti-plus'], [/^(modificar|editar|edit|modify|bearbeiten|ändern)(\s|$)/i, 'ti-pencil'], [/^(guardar|registrar|save|speichern)(\s|$)/i, 'ti-device-floppy'], [/^(anular|eliminar|quitar|void|delete|remove|stornieren|löschen|entfernen)(\s|$)/i, 'ti-trash']];
  const VENTANA = '.modal, [class*="modal"], [role="dialog"], form, dialog';
  function oculto(b, c) {
    if (/filtro|filter/i.test(b.textContent)) return false; // «Quitar filtros»
    const en = b.closest(VENTANA);
    if (CREA.test(c)) return en ? !puede('c', 'm') : !puede('c'); // dentro de una ventana es «agregar línea»
    if (CAMBIA.test(c)) return !puede('m');
    if (GUARDA.test(c)) return !puede('c', 'm');
    if (ANULA.test(c)) return en ? !puede('a', 'm', 'c') : !puede('a');
    if (IMPRIME.test(c)) return ENTRA.test(b.textContent + (b.title || '')) ? !puede('c', 'm') : !puede('i');
    return false;
  }
  function revisar(raiz) {
    const B = 'button, a.boton, label.boton', uno = raiz.closest?.(B), xs = uno ? [uno] : raiz.querySelectorAll?.(B) || [];
    for (const b of xs) {
      if (b.closest('#lateral, header.superior, .fin-version')) continue;
      if (!b.closest('#pantalla') && b.closest('#vista')) continue; // el menú del módulo
      const ic = b.querySelector('i.ti'), c = ic ? ic.className : (TEXTO.find(([re]) => re.test(b.textContent.trim())) || [])[1];
      b.classList.toggle('rol-no', !!c && oculto(b, c));
    }
  }
  const ojo = new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'attributes') revisar(m.target); else m.addedNodes.forEach((n) => n.nodeType === 1 && revisar(n)); } });
  let mirando = false;
  function pantalla(falta) {
    quita = falta || '';
    if (quita && !mirando) {
      if (!document.getElementById('rol-no-css')) { const s = document.createElement('style'); s.id = 'rol-no-css'; s.textContent = '.rol-no{display:none!important}'; document.head.append(s); }
      ojo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); mirando = true;
    } else if (!quita && mirando) { ojo.disconnect(); mirando = false; document.querySelectorAll('.rol-no').forEach((b) => b.classList.remove('rol-no')); }
    if (quita) revisar(document.body);
  }

  // ---------- Lo que se guarda ----------
  // Lo propio de cada persona y lo que el sistema prepara solo al abrir no depende del rol.
  const LIBRE = /^(can_|mis_|cambiar_empresa_activa|renovar_vencimiento|backup_copiado|probar_)|_yo(_|$)|asegurar|_al_dia$|_ahora$|_preparar$|_ver$|_datos$|^chequeras_localidad$|^cargas?_sat_caja|_saldo$|_proveedor_por_nit$|_celular_demo$/;
  const ANULAR = /anular|reversar|revertir|eliminar|quitar|retirar|deshacer|desistir|desenlazar|desaplicar|cierre_reabrir|omitir/;
  const ESCRIBE = /abonar|_fel$|ejemplo|catalogos_base|guardar|registrar|crear|aplicar|generar|contabilizar|procesar|autorizar|finalizar|cerrar|cierre|reabrir|abrir|pagar|cobrar|facturar|factura|liquidar|cargar|actualizar|agregar|ajustar|ajuste|estado|mover|vincular|cruzar|completar|informar|nota|reglas|accion|asignar|modificar|devolver|penalizar|proyectar|movimiento|clasificar|mezclar|linea|editar|calcular|copiar|operar|desembols|recibo|renegociar|solicitud|costear|ingres|preparar|salida|convertir|depreciar|entrada|traslado|hacer|supervisar|principal|emitir|pesos|embarque|repartir|ubicar|fertilizar|labor|requisito|despach|traer|validar|mensaje|optimiz|programar|revisar|traspasar|recalcular|acceso|entregar|paquete|kit|egresar|renovar|mora|armar|recibir|lectura|boleta|proponer|propuesta|depositar|vender|marcar|horas|monto|planificar|recurso|cambiar|enlace|manual|corregir|provisionar|replicar|adjuntar|enlazar|documentos|retencion|credencial|conexion|comision|clave|mayorizar|consumo|archivo|reoptimizar|regularizar|exportacion|restaurar|condicion|fotos|foto|plantilla|inventario|partida/;
  // Las consultas (funciones de solo lectura) cuyo nombre lleva una de esas palabras.
  const LEE = /^(banco_boleta_(asiento|reglas_ver|pistas|sugerir|cambio|lote_buscar|ingresada|aplicaciones|igss|rastro|creditos|notas)|banco_boletas_repetidas|banco_ec_registros|banco_documentos_poliza|bancos_cierre_revision|nom_pagos_pendientes|nom_destajo_periodo|nom_asig_(catalogos|kardex|contable)|nom_marcaje_reporte|nom_vac_vista_poliza|nom_vista_poliza|nom_tareas_(usuarios|lugares|calendario|reporte|tablero)|nom_act_lista|avi_(personal|calidad_prellenar|cierre_asiento|operaciones|empresas)|cul_(operaciones|calidad_prellenar|calidad_faltan|embarque_faltan|kardex|inventario|inventario_plantas|inventario_empresas)|diagnostico_inventario|inventario_valuacion|anticipos_disponibles|carga_sat_detalle_propuesto|corp_.*|granja_.*|ganancia_.*|auditoria_revision|consolidacion_saldos|flujo_compromisos|com_nc_tablero|com_rec_(ordenes|historial|orden)|con_preliminar_resumen|con_integracion_movimientos|dr_mensaje_piloto_voz|conta_lineas_sucursal|banco_chequera_cheques|caja_resumen_contable|cre_(partida_vista|libro|plan_cuotas)|lot_partida_vista|dr_(puntos_entregas|push_estado|trafico)|ent_(ventas|detalle|personas)|producto_codigo_barras_interno|sat_fel_xml_dte|sat_fel_credenciales_lista|pedidos_pendientes|referencias_catalogo|articulos_costos|lineas_contables|retenciones_contables|recursos_(ticket|localidad)|respaldo_.*|backup_automatico_.*|salud_operaciones|saldo_.*|ven_comision_calculo|ventas_documentos_liquidacion|usuarios_resumen|usuario_activo|modulos_permitidos|parametros_carga_de|correo_para_ingresar|compras_analisis_datos|persona_referencias)$/;
  // Guardan aunque su nombre no lo diga.
  const GUARDAN = /^(com_orden_saldo|com_proveedor_por_nit|cul_packing_datos|cul_cuentas_confirmar|dr_marcaje_punto_prueba)$/;
  const pide = (f) => (GUARDAN.test(f) ? 'cm' : LIBRE.test(f) || LEE.test(f) ? '' : ANULAR.test(f) ? 'a' : ESCRIBE.test(f) ? 'cm' : '');
  const TABLA = { insert: 'cm', upsert: 'cm', update: 'cma', delete: 'am' };
  const FUNCION = { 'fel-cofidi': 'cma', 'avisar-pilotos': 'cm', 'geolocalizar-clientes': 'cm', 'salarios-minimos-gt': 'cm' };
  const deja = (letras) => !quita || !letras || puede(...letras);
  function negar(letras) {
    const t = letras === 'a' ? 'Tu rol no permite anular en esta pantalla.' : 'Tu rol no permite guardar cambios en esta pantalla.';
    aviso(t); return { data: null, error: { message: t, code: 'ROL', details: '', hint: '' }, count: null, status: 403, statusText: 'ROL' };
  }
  // Se comporta como la consulta que no se envió: admite los mismos encadenados y responde con el motivo.
  function nula(r) { const p = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok, mal) => Promise.resolve(r).then(ok, mal) : k === 'catch' || k === 'finally' ? (f) => Promise.resolve(r)[k](f) : () => p) }); return p; }
  function vigilar(sb, avisar) {
    aviso = avisar || aviso; const from = sb.from.bind(sb), rpc = sb.rpc.bind(sb);
    sb.from = (t) => { const q = from(t); if (quita) for (const k of Object.keys(TABLA)) { const f = q[k]; if (f) q[k] = (...a) => (deja(TABLA[k]) ? f.apply(q, a) : nula(negar(k === 'delete' ? 'a' : 'cm'))); } return q; };
    sb.rpc = (f, ...a) => { const l = quita && pide(f); return deja(l) ? rpc(f, ...a) : nula(negar(l)); };
    try { const fn = sb.functions, inv = fn.invoke.bind(fn); fn.invoke = (n, ...a) => (deja(FUNCION[n]) ? inv(n, ...a) : Promise.resolve(negar('cm'))); Object.defineProperty(sb, 'functions', { get: () => fn, configurable: true }); } catch { /* otra versión de la librería */ }
  }
  window.PERMISOS = { vigilar, pantalla, puede: (x) => puede(x), pide };
})();
