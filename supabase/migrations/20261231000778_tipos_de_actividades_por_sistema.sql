-- 778 · Tipos de actividades por sistema: cada módulo tiene los suyos en Catálogos, y en Nóminas van antes de «Tareas y Actividades».
--   Requiere el script 775. Se puede ejecutar varias veces: solo agrega lo que falte y no toca los tipos ya guardados.

-- ---------- Catálogo sugerido de todos los sistemas (igual al del script 775) ----------
create or replace function public.nom_tarea_tipos_base() returns table (orden integer, negocio text, grupo text, nombre text, descripcion text) language sql immutable set search_path = '' as $$
  values
    (1, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Cría y recría de ponedoras', 'Levante de la pollita desde el día 1 hasta la entrada a postura: peso uniforme, desarrollo óseo, vacunas e iluminación.'),
    (2, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Postura en jaula', 'Sistema intensivo: alta densidad, control del ambiente de la nave, conversión de alimento y recolección frecuente.'),
    (3, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Postura en piso', 'Aves sobre cama de viruta, aserrín o cascarilla con nidales, con su manejo sanitario propio.'),
    (4, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Pastoreo o semiintensivo', 'Refugio con salida a áreas verdes: menos aves por área y más cuidado del clima y la sanidad.'),
    (5, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Clasificación y empaque de huevo', 'Limpieza, ovoscopía, clasificación por peso, empaque y transporte higiénico.'),
    (6, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Reproducción e incubación', 'Manejo de reproductoras y planta incubadora para obtener pollitos de un día.'),
    (7, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Engorde o pollo de carne', 'Ciclos cortos orientados a ganar peso rápido y a su procesamiento.'),
    (8, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Doble propósito y traspatio', 'Producción familiar o comunitaria de carne y huevo con razas rústicas o criollas.'),
    (9, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Líneas alternativas u ornamentales', 'Razas de exhibición, ecológicas o de nicho, según la demanda.'),
    (10, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Formulación por etapa', 'Dietas de inicio, crecimiento, prepostura y postura: energía, proteína, aminoácidos y calcio.'),
    (11, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Materias primas del alimento', 'Recepción, secado, almacenamiento y análisis de granos y proteínas; control de humedad y micotoxinas.'),
    (12, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Molienda, mezclado y peletizado', 'Tamaño de partícula, mezcla homogénea con premezclas y peletizado o migajado.'),
    (13, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Integración vertical', 'La empresa produce el alimento de sus propias granjas.'),
    (14, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Planta comercial', 'Venta de alimento a terceros en sacos o a granel.'),
    (15, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Automezcla en granja', 'Preparación en la granja con bases o núcleos comerciales para bajar el costo de transporte.'),
    (16, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Selección de variedad y sistema', 'Variedades determinadas para campo abierto o indeterminadas para invernadero.'),
    (17, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Análisis y corrección de suelo', 'Textura, drenaje y pH; ajuste con cal, materia orgánica o fertilización de base.'),
    (18, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Labranza y encamado', 'Arado, formación de camas o surcos, cinta de goteo y acolchado.'),
    (19, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Acondicionamiento de estructura', 'Limpieza, desinfección y revisión de mallas y plásticos de invernaderos y macrotúneles.'),
    (20, 'CULTIVO', 'PLÁNTULA Y TRASPLANTE', 'Plántula en bandeja o pilón', 'Siembra en sustrato ligero, con humedad y luz controladas hasta el tamaño de trasplante.'),
    (21, 'CULTIVO', 'PLÁNTULA Y TRASPLANTE', 'Trasplante', 'Siembra definitiva en cama o surco con la distancia que pide la densidad y el riego.'),
    (22, 'CULTIVO', 'LABORES CULTURALES', 'Tutorado y amarre', 'Guiar la planta con estacas e hilaza, o con tutores y ganchos en invernadero.'),
    (23, 'CULTIVO', 'LABORES CULTURALES', 'Podas', 'Quitar brotes, formar a uno o dos ejes y deshojar para ventilar.'),
    (24, 'CULTIVO', 'LABORES CULTURALES', 'Control de malezas', 'Deshierbe manual o mecánico, además del acolchado.'),
    (25, 'CULTIVO', 'LABORES CULTURALES', 'Manejo de racimos y flores', 'Polinización, raleo y ajuste de flores y frutos para lograr un calibre uniforme.'),
    (26, 'CULTIVO', 'RIEGO Y NUTRICIÓN', 'Riego', 'Humedad constante sin encharcar, con láminas según la etapa y el clima.'),
    (27, 'CULTIVO', 'RIEGO Y NUTRICIÓN', 'Fertilización y fertirriego', 'Aporte fraccionado de nitrógeno, fósforo, potasio y micronutrientes como calcio y boro.'),
    (28, 'CULTIVO', 'MANEJO FITOSANITARIO', 'Monitoreo de plagas y enfermedades', 'Revisión periódica de hojas, envés, tallos, frutos y trampas.'),
    (29, 'CULTIVO', 'MANEJO FITOSANITARIO', 'Prevención y control', 'Medidas culturales, trampas, exclusión física y aplicaciones dirigidas.'),
    (30, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Corte', 'Recolección escalonada según la madurez que pide el mercado.'),
    (31, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Selección y empaque', 'Clasificación por calibre, sanidad y defectos; limpieza y empaque en cajas ventiladas.'),
    (32, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Almacenamiento y transporte', 'Traslado rápido con ventilación o cadena de frío.'),
    (33, 'CULTIVO', 'CIERRE DE CICLO Y REGISTROS', 'Limpieza de residuos', 'Retiro y manejo sanitario de rastrojos para cortar el ciclo de las plagas.'),
    (34, 'CULTIVO', 'CIERRE DE CICLO Y REGISTROS', 'Bitácora', 'Registro de fechas, insumos, jornales, rendimientos y costos para ajustar el siguiente ciclo.'),
    -- Los demás sistemas (script 778).
    (35, 'DISTRIBUCIÓN', 'PLANIFICACIÓN DE RUTAS', 'Programación de rutas', 'Orden de visitas, horarios y piloto de cada recorrido.'),
    (36, 'DISTRIBUCIÓN', 'PLANIFICACIÓN DE RUTAS', 'Preparación y carga del vehículo', 'Armado de pedidos, revisión contra documento y carga en orden de entrega.'),
    (37, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Visita y entrega', 'Entrega del producto, firma de recibido y geolocalización del cliente.'),
    (38, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Cobro en ruta', 'Efectivo, cheques y contraseñas de pago recibidos del cliente.'),
    (39, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Devoluciones y rechazos', 'Producto que regresa, su motivo y su reingreso a bodega.'),
    (40, 'DISTRIBUCIÓN', 'VEHÍCULOS', 'Revisión diaria del vehículo', 'Llantas, frenos, luces, niveles y papeles antes de salir.'),
    (41, 'DISTRIBUCIÓN', 'VEHÍCULOS', 'Combustible y mantenimiento', 'Cargas de combustible, servicios programados y reparaciones.'),
    (42, 'DISTRIBUCIÓN', 'CIERRE DE RUTA', 'Liquidación de ruta', 'Cuadre de entregas, cobros, gastos y kilómetros recorridos.'),
    (43, 'DISTRIBUCIÓN', 'CIERRE DE RUTA', 'Entrega de documentos', 'Facturas firmadas, contraseñas y boletas que recibe la oficina.'),
    (44, 'CRÉDITOS', 'ATENCIÓN AL ASOCIADO', 'Ingreso de asociados', 'Requisitos, expediente, aportación inicial y beneficiarios.'),
    (45, 'CRÉDITOS', 'ATENCIÓN AL ASOCIADO', 'Ahorros y aportaciones', 'Depósitos, retiros y actualización de libretas o estados de cuenta.'),
    (46, 'CRÉDITOS', 'OTORGAMIENTO', 'Recepción de solicitudes', 'Papelería, destino del crédito y garantías ofrecidas.'),
    (47, 'CRÉDITOS', 'OTORGAMIENTO', 'Análisis y visita', 'Capacidad de pago, referencias y verificación del domicilio o negocio.'),
    (48, 'CRÉDITOS', 'OTORGAMIENTO', 'Aprobación y desembolso', 'Resolución, contrato, pagaré y entrega de los fondos.'),
    (49, 'CRÉDITOS', 'RECUPERACIÓN', 'Recordatorio de cuotas', 'Llamadas y mensajes antes de la fecha de pago.'),
    (50, 'CRÉDITOS', 'RECUPERACIÓN', 'Gestión de mora', 'Visitas, convenios de pago y traslado a cobro legal.'),
    (51, 'CRÉDITOS', 'CONTROL DE CARTERA', 'Cuadre de caja y recibos', 'Recibos del día contra efectivo, cheques y depósitos.'),
    (52, 'CRÉDITOS', 'CONTROL DE CARTERA', 'Revisión de expedientes', 'Documentos vencidos, garantías y firmas pendientes.'),
    (53, 'LOTIFICACIONES', 'PROYECTO Y OBRA', 'Trazo y urbanización', 'Medición de lotes, calles, drenajes y servicios.'),
    (54, 'LOTIFICACIONES', 'PROYECTO Y OBRA', 'Mantenimiento de áreas comunes', 'Limpieza, jardines, garita y alumbrado.'),
    (55, 'LOTIFICACIONES', 'VENTA DE LOTES', 'Atención y visitas al proyecto', 'Interesados, recorrido por los lotes y propuesta de compra.'),
    (56, 'LOTIFICACIONES', 'VENTA DE LOTES', 'Contratos y expedientes', 'Papelería del cliente, contrato, plan de pagos y trámite del banco.'),
    (57, 'LOTIFICACIONES', 'COBROS', 'Cobro de cuotas', 'Recibos, depósitos y recordatorios de pago.'),
    (58, 'LOTIFICACIONES', 'COBROS', 'Gestión de mora', 'Avisos, convenios y seguimiento de cuotas atrasadas.'),
    (59, 'LOTIFICACIONES', 'SERVICIOS', 'Lectura de contadores', 'Toma de lecturas de agua y revisión de consumos fuera de lo normal.'),
    (60, 'LOTIFICACIONES', 'SERVICIOS', 'Corte y reconexión', 'Órdenes de corte, reconexión y reparación de fugas.'),
    (61, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Admisión y egreso', 'Registro, asignación de cama, documentos de ingreso y salida.'),
    (62, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Rondas de enfermería', 'Signos vitales, medicación y notas por turno.'),
    (63, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Alimentación de pacientes', 'Dietas indicadas, entrega y registro de lo consumido.'),
    (64, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Preparación de quirófano', 'Programación, insumos y lista de verificación antes de la cirugía.'),
    (65, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Esterilización de instrumental', 'Lavado, empaque, ciclo y control de vencimiento.'),
    (66, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Mantenimiento de equipo médico', 'Revisión, calibración y reporte de fallas.'),
    (67, 'HOSPITAL', 'LIMPIEZA Y BIOSEGURIDAD', 'Desinfección de áreas', 'Habitaciones, quirófanos y áreas comunes según su frecuencia.'),
    (68, 'HOSPITAL', 'LIMPIEZA Y BIOSEGURIDAD', 'Desechos hospitalarios', 'Separación, almacenaje y entrega al recolector autorizado.'),
    (69, 'HOSPITAL', 'FARMACIA Y APOYO', 'Despacho y control de medicamentos', 'Recetas, existencias, vencimientos y controlados.'),
    (70, 'HOSPITAL', 'FARMACIA Y APOYO', 'Muestras y resultados', 'Toma, identificación, traslado y entrega de resultados.'),
    (71, 'HOSPITAL', 'ADMINISTRACIÓN HOSPITALARIA', 'Cuentas y aseguradoras', 'Cargos del paciente, autorizaciones y reclamos.'),
    (72, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Agenda y confirmación de citas', 'Programación, recordatorio y lista de espera.'),
    (73, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Recepción y signos vitales', 'Ingreso del paciente, datos y toma de signos.'),
    (74, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Consulta y seguimiento', 'Expediente, receta, controles y próxima cita.'),
    (75, 'CLÍNICAS', 'APOYO CLÍNICO', 'Vacunación', 'Aplicación, registro del lote y cadena de frío.'),
    (76, 'CLÍNICAS', 'APOYO CLÍNICO', 'Insumos y medicamentos', 'Existencias, vencimientos y pedidos.'),
    (77, 'CLÍNICAS', 'LIMPIEZA Y EQUIPO', 'Limpieza de consultorios', 'Desinfección entre pacientes y al cierre del día.'),
    (78, 'CLÍNICAS', 'LIMPIEZA Y EQUIPO', 'Revisión de equipo', 'Funcionamiento, calibración y reporte de fallas.'),
    (79, 'CLÍNICAS', 'ADMINISTRACIÓN DE LA CLÍNICA', 'Cobros y cierre de caja', 'Pagos del día, documentos y cuadre.'),
    (80, 'ALMACENES', 'RECEPCIÓN Y UBICACIÓN', 'Recepción de mercadería', 'Descarga, conteo y revisión contra el documento.'),
    (81, 'ALMACENES', 'RECEPCIÓN Y UBICACIÓN', 'Ubicación en estantería', 'Traslado de la mercadería a su lugar y registro.'),
    (82, 'ALMACENES', 'PREPARACIÓN DE PEDIDOS', 'Recolección de pedidos', 'Recorrido por las ubicaciones y lectura de códigos.'),
    (83, 'ALMACENES', 'PREPARACIÓN DE PEDIDOS', 'Empaque y etiquetado', 'Caja, sello, etiqueta y peso del pedido.'),
    (84, 'ALMACENES', 'DESPACHO Y TRANSPORTE', 'Carga de vehículos', 'Acomodo, conteo y cierre del embarque.'),
    (85, 'ALMACENES', 'DESPACHO Y TRANSPORTE', 'Entrega y recolección', 'Ruta, firma de quien recibe y fotografías.'),
    (86, 'ALMACENES', 'CONTROL DE EXISTENCIAS', 'Conteo físico o cíclico', 'Conteo por ubicación y revisión de diferencias.'),
    (87, 'ALMACENES', 'CONTROL DE EXISTENCIAS', 'Reabastecimiento', 'Traslado de la reserva a la zona de recolección.'),
    (88, 'ALMACENES', 'ORDEN Y EQUIPO', 'Limpieza y orden del almacén', 'Pasillos, andenes y zona de despacho.'),
    (89, 'ALMACENES', 'ORDEN Y EQUIPO', 'Revisión de montacargas y equipo', 'Batería, llantas, frenos y reporte de fallas.')
$$;

-- ---------- Tipos iniciales de las empresas que ya usan cada sistema ----------
do $$
declare x record; r record;
begin
  for x in select * from (values ('DISTRIBUCIÓN', 'dr_rutas'), ('CRÉDITOS', 'cre_creditos'), ('LOTIFICACIONES', 'lot_contratos'), ('HOSPITAL', 'hos_admisiones'), ('CLÍNICAS', 'cli_citas')) v(negocio, tabla) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = x.tabla and column_name = 'localidad_id') then continue; end if;
    for r in execute format('select l.id from public.localidades l where exists (select 1 from public.%I t where t.localidad_id = l.id) and not exists (select 1 from public.nom_tarea_tipos n where n.localidad_id = l.id and n.negocio = %L)', x.tabla, x.negocio) loop
      perform public.nom_tarea_tipos_cargar_int(r.id, x.negocio);
    end loop;
  end loop;
end $$;

-- ---------- Menú y permisos por rol ----------
do $$
declare a integer; b integer;
begin
  -- En Nóminas, los tipos van primero.
  select orden into a from public.opciones_sistema where clave = 'nom-tareas' limit 1;
  select orden into b from public.opciones_sistema where clave = 'nom-tareas-tipos' limit 1;
  if a < b then update public.opciones_sistema set orden = case clave when 'nom-tareas' then b else a end where clave in ('nom-tareas', 'nom-tareas-tipos'); end if;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
  select v.modulo, 'catalogos', 'Tareas y actividades', v.clave, v.nombre, (select max(orden) from public.opciones_sistema) + row_number() over (order by v.modulo)
  from (values (33, 'cul-tipos-actividades', 'Tipos de actividades del cultivo'), (46, 'avi-tipos-actividades', 'Tipos de actividades avícolas'), (24, 'dr-tipos-actividades', 'Tipos de actividades de rutas'), (25, 'cre-tipos-actividades', 'Tipos de actividades de créditos'),
    (27, 'lot-tipos-actividades', 'Tipos de actividades de lotificaciones'), (22, 'hos-tipos-actividades', 'Tipos de actividades del hospital'), (23, 'cli-tipos-actividades', 'Tipos de actividades de clínicas')) v(modulo, clave, nombre)
  where exists (select 1 from public.modulos_sistema where id = v.modulo) and not exists (select 1 from public.opciones_sistema o where o.clave = v.clave);
end $$;
notify pgrst, 'reload schema';
select 'Tipos de actividades por sistema instalados.' as resultado;
