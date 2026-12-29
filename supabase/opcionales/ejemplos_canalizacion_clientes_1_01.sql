-- =============================================================================
-- EJEMPLOS · Canalización Clientes en la empresa de prueba 1-01 (organización 1, localidad 1)
--   Un proyecto ficticio («PRUEBA · Remodelación de oficinas») y, sobre él, 5 registros en cada elemento.
--   Todo es inventado y empieza con «PRUEBA · »; los teléfonos y enlaces no existen.
--   Las facturas no se crean: se ligan 5 que ya tiene la empresa, sin modificarlas.
--   Si los ejemplos ya están, no hace nada. Para quitarlos: quitar_ejemplos_canalizacion_clientes_1_01.sql
-- =============================================================================
do $$
declare
  L constant bigint := 1; H timestamptz := now(); P constant text := 'PRUEBA · '; u uuid; pr bigint; i integer; v bigint; e record; q bigint;
  com bigint[] := '{}'; con bigint[] := '{}'; pros bigint[] := '{}'; neg bigint[] := '{}'; sec bigint[] := '{}'; reg bigint[] := '{}'; cam bigint[] := '{}'; r public.can_reglas; fin timestamptz;
  empresas text[] := array['Constructora El Pinar', 'Clínica Los Olivos', 'Hotel Mirador', 'Colegio Valle Verde', 'Distribuidora La Unión'];
  giros text[] := array['Construcción', 'Salud', 'Hotelería', 'Educación', 'Comercio'];
  personas text[] := array['Andrea Muestra', 'Bruno Ejemplo', 'Carla Modelo', 'Diego Ficticio', 'Elena Demostración'];
  puestos text[] := array['Gerente general', 'Administración', 'Compras', 'Dirección', 'Operaciones'];
  origenes text[] := array['REFERIDO', 'SITIO WEB', 'FACEBOOK', 'EVENTO', 'WHATSAPP'];
  tpros text[] := array['Diseño de recepción', 'Cambio de iluminación', 'Mobiliario para sala de juntas', 'Remodelación de oficinas, planta 1', 'Pintura de fachada'];
  tneg text[] := array['Cableado y red de datos', 'Mobiliario ejecutivo', 'Aire acondicionado', 'Divisiones de vidrio', 'Remodelación de oficinas, planta 1', 'Piso y alfombra'];
  vneg numeric[] := array[38500, 96000, 124000, 71500, 185000, 42000];
begin
  if (select codigo from public.localidades where id = L and organizacion_id = 1) is distinct from '1-01' then raise exception 'La localidad 1 no es la empresa de prueba 1-01.'; end if;
  if exists (select 1 from public.proyectos where localidad_id = L and codigo = 'PRUEBA-CRM') then raise notice 'Los ejemplos ya están cargados.'; return; end if;
  if not exists (select 1 from public.can_etapas where localidad_id = L) then raise exception 'Primero presiona «Preparar la empresa» en Canalización Clientes.'; end if;
  u := coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1));
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('can.regla', 'si', true);  -- las reglas de la empresa no actúan durante la carga

  -- Proyecto y sus 5 fases
  insert into public.proyectos (organizacion_id, localidad_id, codigo, nombre, cliente, responsable, estado, inicio, fin, contrato, observaciones)
  values (1, L, 'PRUEBA-CRM', P || 'Remodelación de oficinas', P || empresas[1], 'Ejemplo', 'ACTIVO', (H - interval '45 days')::date, (H + interval '120 days')::date, 557000, 'Proyecto ficticio: une los ejemplos de Canalización Clientes.') returning id into pr;
  insert into public.proyecto_fases (proyecto_id, codigo, nombre, mano, materiales, subcontratos, otros, avance) values
    (pr, '01', 'Diseño y permisos', 18000, 2000, 0, 3000, 100), (pr, '02', 'Demolición y obra gris', 42000, 65000, 0, 5000, 60), (pr, '03', 'Instalaciones y red', 28000, 54000, 35000, 0, 25), (pr, '04', 'Acabados y mobiliario', 36000, 128000, 20000, 0, 0), (pr, '05', 'Entrega y garantía', 9000, 4000, 0, 2500, 0);

  for i in 1..5 loop
    insert into public.can_companias (localidad_id, nombre, nit, giro, telefono, correo, direccion, notas) values (L, P || empresas[i], 'CF', giros[i], '0000 020' || i, 'empresa' || i || '@ejemplo.test', 'Dirección de ejemplo, zona ' || i, 'Registro ficticio') returning id into v; com := com || v;
    insert into public.can_contactos (localidad_id, compania_id, nombre, puesto, telefono, correo, origen, notas, acepta_marketing) values (L, com[i], P || personas[i], puestos[i], '0000 010' || i, 'contacto' || i || '@ejemplo.test', origenes[i], 'Registro ficticio', true) returning id into v; con := con || v;
  end loop;

  -- 5 prospectos (uno por etapa) y una negociación por etapa; cada uno recorre las etapas anteriores para que tenga historial
  for i in 1..5 loop
    insert into public.can_tratos (localidad_id, tipo, titulo, compania_id, contacto_id, valor, origen, prioridad, responsable_id, cierre_previsto, notas)
    values (L, 'PROSPECTO', P || tpros[i], com[i], con[i], (array[22000, 31500, 48000, 185000, 27000])[i], origenes[i], (array['MEDIA', 'ALTA', 'MEDIA', 'ALTA', 'BAJA'])[i], case when i <> 3 then u end, (H + make_interval(days => 20 + i * 5))::date, 'Ejemplo del proyecto PRUEBA-CRM') returning id into v; pros := pros || v;
  end loop;
  for i in 1..6 loop
    insert into public.can_tratos (localidad_id, tipo, titulo, compania_id, contacto_id, valor, origen, prioridad, responsable_id, cierre_previsto, notas, prospecto_id)
    values (L, 'NEGOCIO', P || tneg[i], com[(array[2, 3, 5, 1, 4, 2])[i]], con[(array[2, 3, 5, 1, 4, 2])[i]], vneg[i], origenes[(array[2, 3, 5, 1, 4, 2])[i]], (array['MEDIA', 'ALTA', 'ALTA', 'MEDIA', 'ALTA', 'BAJA'])[i], case when i <> 4 then u end, (H + make_interval(days => 10 + i * 6))::date, 'Ejemplo del proyecto PRUEBA-CRM', case when i = 5 then pros[4] end) returning id into v; neg := neg || v;
  end loop;
  for i in 1..5 loop
    for e in select * from public.can_etapas where localidad_id = L and tipo = 'PROSPECTO' and activo and nombre in ('Contactado', 'Calificado', 'Convertido', 'Descartado') order by orden loop
      continue when (e.nombre = 'Contactado' and i < 2) or (e.nombre = 'Calificado' and i not in (3, 4)) or (e.nombre = 'Convertido' and i <> 4) or (e.nombre = 'Descartado' and i <> 5);
      update public.can_tratos set etapa_id = e.id, motivo_perdida = case when e.cierre = 'PERDIDA' then 'Sin presupuesto' end where id = pros[i];
    end loop;
  end loop;
  for i in 2..6 loop
    for e in select *, row_number() over (order by orden) n from public.can_etapas where localidad_id = L and tipo = 'NEGOCIO' and activo and nombre in ('Necesidad identificada', 'Cotización enviada', 'Negociación', 'Cierre en trámite', 'Ganada', 'Perdida') order by orden loop
      continue when e.n = 1 or (i <= 5 and e.n > i) or (i = 6 and e.n not in (2, 3, 6));
      update public.can_tratos set etapa_id = e.id, motivo_perdida = case when e.cierre = 'PERDIDA' then 'Eligió a la competencia' end where id = neg[i];
    end loop;
  end loop;

  -- 5 cotizaciones y 5 facturas ligadas
  for i in 2..6 loop
    q := public.can_cotizar(neg[i], jsonb_build_object('fecha', (H - make_interval(days => 12 - i))::date, 'vence', (H + interval '15 days')::date, 'nombre', (select nombre from public.can_companias c join public.can_tratos t on t.compania_id = c.id where t.id = neg[i]), 'nit', 'CF', 'contacto', (select k.nombre from public.can_contactos k join public.can_tratos t on t.contacto_id = k.id where t.id = neg[i]),
      'condiciones', 'Precios en quetzales, IVA incluido. Cotización ficticia de ejemplo.', 'lineas', jsonb_build_array(jsonb_build_object('descripcion', 'PRUEBA · ' || tneg[i] || ': materiales', 'cantidad', 1, 'precio', round(vneg[i] * 0.6, 2)), jsonb_build_object('descripcion', 'PRUEBA · ' || tneg[i] || ': instalación', 'cantidad', 1, 'precio', round(vneg[i] * 0.4, 2)))));
    if i <> 3 then perform public.cotizacion_estado(q, 'ENVIADA', null); end if;
    if i in (4, 5) then perform public.cotizacion_estado(q, 'ACEPTADA', null); end if;
    if i = 6 then perform public.cotizacion_estado(q, 'RECHAZADA', 'Eligió a la competencia (ejemplo)'); end if;
  end loop;
  i := 0;
  for e in select f.id from public.facturas_venta f where f.localidad_id = L and f.estado <> 'ANULADA' and f.fecha_emision <= H and not exists (select 1 from public.can_documentos d where d.factura_id = f.id) order by f.fecha_emision desc, f.id desc limit 5 loop
    i := i + 1; perform public.can_factura_ligar(neg[(array[5, 5, 5, 4, 4])[i]], e.id);
  end loop;

  -- 5 cobros
  insert into public.can_cobros (localidad_id, trato_id, contacto_id, concepto, monto, enlace, vence, estado, pagado_en, medio, referencia) values
    (L, neg[5], con[4], P || 'Anticipo de la planta 1', 92500, 'https://pagos.ejemplo.test/1', (H - interval '8 days')::date, 'PAGADO', (H - interval '9 days')::date, 'Transferencia', 'EJEMPLO-001'),
    (L, neg[5], con[4], P || 'Segundo pago de la planta 1', 46250, 'https://pagos.ejemplo.test/2', (H + interval '10 days')::date, 'ENVIADO', null, null, null),
    (L, neg[4], con[1], P || 'Anticipo de divisiones de vidrio', 21450, 'https://pagos.ejemplo.test/3', (H + interval '5 days')::date, 'PENDIENTE', null, null, null),
    (L, neg[3], con[5], P || 'Reserva de equipos de aire', 12400, 'https://pagos.ejemplo.test/4', (H - interval '3 days')::date, 'PENDIENTE', null, null, null),
    (L, neg[6], con[2], P || 'Visita técnica de piso', 750, null, (H - interval '15 days')::date, 'ANULADO', null, null, null);

  -- 5 actividades, una de cada tipo
  insert into public.can_actividades (localidad_id, trato_id, contacto_id, tipo, asunto, detalle, vence, responsable_id) values
    (L, pros[2], con[2], 'LLAMADA', P || 'Confirmar medidas del local', 'Actividad vencida de ejemplo', H - interval '1 day', u),
    (L, neg[3], con[5], 'REUNIÓN', P || 'Presentar propuesta de aire acondicionado', null, date_trunc('day', H at time zone 'America/Guatemala') at time zone 'America/Guatemala' + interval '17 hours', u),
    (L, neg[4], con[1], 'TAREA', P || 'Preparar el contrato', null, H + interval '1 day', u),
    (L, neg[2], con[3], 'CORREO', P || 'Enviar catálogo de mobiliario', null, H + interval '2 days', u),
    (L, pros[1], con[1], 'WHATSAPP', P || 'Enviar fotos de proyectos anteriores', null, H + interval '3 days', u);

  -- 5 conversaciones, una por canal
  insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, canal, direccion, texto, atendida) values
    (L, con[1], pros[1], 'FORMULARIO', 'ENTRANTE', 'Ejemplo: quisiera una propuesta para renovar la recepción.', false),
    (L, con[2], pros[2], 'WHATSAPP', 'ENTRANTE', 'Ejemplo: ¿pueden visitarnos el jueves?', false),
    (L, con[3], neg[2], 'CORREO', 'SALIENTE', 'Ejemplo: le comparto la cotización del mobiliario ejecutivo.', true),
    (L, con[4], neg[5], 'LLAMADA', 'SALIENTE', 'Ejemplo: confirmó el inicio de los trabajos de la planta 1.', true),
    (L, con[5], neg[3], 'NOTA', 'SALIENTE', 'Ejemplo: prefiere entregas por la tarde.', true);

  -- 5 secuencias
  for i in 1..5 loop
    insert into public.can_secuencias (localidad_id, nombre, descripcion, pasos) values (L, P || (array['Bienvenida al prospecto', 'Seguimiento de cotización', 'Cierre de negociación', 'Entrega del proyecto', 'Recuperar cliente'])[i], (array['Primer contacto en una semana.', 'Después de enviar la cotización.', 'Últimos pasos antes de firmar.', 'Al ganar la negociación.', 'Tres meses después de perderla.'])[i],
      (array['[{"dias":0,"tipo":"LLAMADA","asunto":"PRUEBA · Llamar para presentarse"},{"dias":3,"tipo":"CORREO","asunto":"PRUEBA · Enviar presentación"}]', '[{"dias":2,"tipo":"WHATSAPP","asunto":"PRUEBA · Preguntar si recibió la cotización"},{"dias":5,"tipo":"LLAMADA","asunto":"PRUEBA · Resolver dudas"}]', '[{"dias":0,"tipo":"TAREA","asunto":"PRUEBA · Preparar contrato"},{"dias":1,"tipo":"REUNIÓN","asunto":"PRUEBA · Firmar contrato"}]', '[{"dias":0,"tipo":"REUNIÓN","asunto":"PRUEBA · Reunión de inicio"},{"dias":30,"tipo":"LLAMADA","asunto":"PRUEBA · Confirmar satisfacción"}]', '[{"dias":90,"tipo":"LLAMADA","asunto":"PRUEBA · Ofrecer nueva propuesta"},{"dias":97,"tipo":"CORREO","asunto":"PRUEBA · Enviar promoción"}]'])[i]::jsonb) returning id into v; sec := sec || v;
  end loop;

  -- 5 reglas (la última, inactiva) y 5 ejecuciones reales de ellas
  insert into public.can_reglas (localidad_id, nombre, disparador, tipo, etapa_id, dias, accion, datos, activo) values
    (L, P || 'Bienvenida a prospectos nuevos', 'CREA', 'PROSPECTO', null, 0, 'SECUENCIA', jsonb_build_object('secuencia_id', sec[1]), true),
    (L, P || 'Dar seguimiento a la cotización', 'ETAPA', 'NEGOCIO', (select id from public.can_etapas where localidad_id = L and tipo = 'NEGOCIO' and nombre = 'Cotización enviada' limit 1), 0, 'ACTIVIDAD', '{"tipo":"LLAMADA","dias":2,"asunto":"PRUEBA · Llamar por la cotización"}', true),
    (L, P || 'Asignar prospecto calificado', 'ETAPA', 'PROSPECTO', (select id from public.can_etapas where localidad_id = L and tipo = 'PROSPECTO' and nombre = 'Calificado' limit 1), 0, 'RESPONSABLE', jsonb_build_object('responsable_id', u), true),
    (L, P || 'Prioridad alta si hay atraso', 'VENCIDA', null, null, 1, 'PRIORIDAD', '{"prioridad":"ALTA"}', true),
    (L, P || 'Descartar prospecto sin respuesta', 'SIN_ACTIVIDAD', 'PROSPECTO', (select id from public.can_etapas where localidad_id = L and tipo = 'PROSPECTO' and nombre = 'Nuevo' limit 1), 60, 'ETAPA', jsonb_build_object('etapa_id', (select id from public.can_etapas where localidad_id = L and tipo = 'PROSPECTO' and cierre = 'PERDIDA' limit 1)), false);
  select array_agg(id order by id) into reg from public.can_reglas where localidad_id = L and nombre like P || '%';
  for i in 1..5 loop select * into r from public.can_reglas where id = reg[(array[1, 1, 2, 3, 4])[i]]; perform public.can_regla_aplicar(r, (array[pros[1], pros[2], neg[2], pros[3], pros[2]])[i]); end loop;

  -- 5 formularios (solo el primero activo) y 5 plantillas
  insert into public.can_formularios (localidad_id, nombre, titulo, texto, responsable_id, activo) values
    (L, P || 'Sitio web', 'Solicita información (ejemplo)', 'Formulario de prueba.', u, true), (L, P || 'Campaña de Facebook', 'Agenda una visita (ejemplo)', 'Formulario de prueba.', u, false), (L, P || 'Evento de construcción', 'Regístrate en el evento (ejemplo)', 'Formulario de prueba.', u, false), (L, P || 'Cotización rápida', 'Pide tu cotización (ejemplo)', 'Formulario de prueba.', u, false), (L, P || 'Referidos', 'Recomienda a un amigo (ejemplo)', 'Formulario de prueba.', u, false);
  insert into public.can_plantillas (localidad_id, nombre, canal, asunto, texto) values
    (L, P || 'Bienvenida', 'WHATSAPP', null, 'Hola {nombre}, gracias por escribirnos. Le atiende {usuario} de {empresa}.'), (L, P || 'Envío de cotización', 'CORREO', 'Cotización para {compania}', 'Estimado(a) {nombre}: le compartimos la cotización solicitada. Quedamos a la orden. {usuario}, {empresa}'), (L, P || 'Recordatorio de reunión', 'WHATSAPP', null, 'Hola {nombre}, le recordamos nuestra reunión de mañana.'), (L, P || 'Agradecimiento', 'CORREO', 'Gracias por su confianza', 'Estimado(a) {nombre}: gracias por confiar en {empresa}.'), (L, P || 'Encuesta de servicio', 'WHATSAPP', null, 'Hola {nombre}, ¿cómo califica nuestro servicio del 1 al 5?');

  -- 5 campañas
  for i in 1..5 loop
    insert into public.can_campanas (localidad_id, nombre, canal, segmento, asunto, texto, costo) values (L, P || (array['Renueva tu oficina', 'Mobiliario de temporada', 'Clientes satisfechos', 'Vuelve con nosotros', 'Feria de construcción'])[i], (array['WHATSAPP', 'CORREO', 'CORREO', 'WHATSAPP', 'WHATSAPP'])[i], 'TODOS', case when i in (2, 3) then 'Ejemplo de campaña' end, 'Hola {nombre}, este es un mensaje de ejemplo de {empresa}.', (array[500, 850, 300, 250, 1200])[i]) returning id into v; cam := cam || v;
    if i < 5 then perform public.can_campana_preparar(v); end if;
    update public.can_envios set estado = 'ENVIADO', enviado_en = H - make_interval(days => 40 - i * 5) where campana_id = v and (i in (1, 3) or contacto_id = any (con[1:2]));
    if i in (1, 3) then update public.can_campanas set estado = 'TERMINADA' where id = v; end if;
  end loop;

  -- Fechas repartidas, para que se vean el historial, el ciclo de venta y los meses. Solo en estos ejemplos.
  alter table public.can_tratos disable trigger user; alter table public.can_conversaciones disable trigger user;
  for i in 1..11 loop
    v := (pros || neg)[i];
    update public.can_tratos set creado_en = H - make_interval(days => (array[1, 6, 12, 70, 30, 9, 16, 24, 32, 28, 45])[i]), etapa_desde = H - make_interval(days => (array[1, 3, 5, 28, 14, 9, 8, 6, 2, 10, 18])[i]), cerrado_en = case when estado <> 'ABIERTO' then H - make_interval(days => (array[1, 3, 5, 28, 14, 9, 8, 6, 2, 10, 18])[i]) end where id = v returning etapa_desde into fin;
    update public.can_historial h set fecha = x.f from (select z.id, t.creado_en + (fin - t.creado_en) * (row_number() over (order by z.id) - 1) / greatest(count(*) over () - 1, 1) f from public.can_historial z join public.can_tratos t on t.id = z.trato_id where z.trato_id = v and z.evento in ('CREACIÓN', 'ETAPA')) x where x.id = h.id;
  end loop;
  update public.can_conversaciones set creado_en = H - make_interval(hours => 5 * (con[5] - contacto_id)::integer + 2) where localidad_id = L and contacto_id = any (con) and texto like 'Ejemplo:%';
  alter table public.can_tratos enable trigger user; alter table public.can_conversaciones enable trigger user;
  perform set_config('can.regla', '', true); perform set_config('request.jwt.claims', '', true);
end $$;
select 'Ejemplos de Canalización Clientes en 1-01' as resultado, (select count(*) from public.can_tratos where localidad_id = 1 and titulo like 'PRUEBA · %') as prospectos_y_negociaciones;
