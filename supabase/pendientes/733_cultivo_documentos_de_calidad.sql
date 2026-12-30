-- 733 · Cultivo de Tomate: documentos de control de calidad de cada etapa. Necesita el 732. Se puede repetir.
--   Formatos por etapa con sus puntos y límites · documentos numerados que se llenan con lo ya registrado, se evalúan solos y siguen su acción correctiva ·
--   copia firmada en un espacio privado · revisión opcional antes de despachar.
--   Fuentes: Acuerdo Gubernativo 72-2003 (MAGA), norma del Codex para el tomate (CXS 293), manual de poscosecha de tomate del ICTA (2023).
--   Lo que no sale de esas fuentes queda marcado como PRÁCTICA RECOMENDADA: lo confirma el agrónomo o el responsable de inocuidad.
set lock_timeout = '20s';

-- ---------- 1. Tablas ----------
alter table public.cul_parametros add column if not exists exige_calidad boolean not null default false;
comment on column public.cul_parametros.exige_calidad is 'Si está activo, una exportación no se despacha con documentos de calidad obligatorios pendientes.';

create table if not exists public.cul_calidad_formatos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, etapa integer not null check (etapa between 0 and 8), nombre text not null, ambito text not null default 'LOTE' check (ambito in ('LOTE', 'FINCA', 'EMPRESA', 'EMBARQUE')),
  fuente text not null default 'PRÁCTICA RECOMENDADA' check (fuente in ('LEY DE GUATEMALA', 'NORMA CODEX', 'GUÍA DEL ICTA', 'PRÁCTICA RECOMENDADA')), referencia text, frecuencia_dias integer not null default 0 check (frecuencia_dias between 0 and 1825),
  obligatorio boolean not null default true, instruccion text, puntos jsonb not null default '[]' check (jsonb_typeof(puntos) = 'array'), activo boolean not null default true, unique (localidad_id, codigo));
comment on table public.cul_calidad_formatos is 'Formatos de control de calidad. Etapa 0: generales. Puntos: c clave, t texto, tp tipo (S, N, T, F, L), u unidad, mn y mx límites (@ los toma de la etapa), au dato que se llena solo, op opciones, cx límite según otra respuesta, o obligatorio.';
create table if not exists public.cul_calidad_documentos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, formato_id bigint not null references public.cul_calidad_formatos(id), etapa integer not null check (etapa between 0 and 8), nombre text not null, lote_id bigint references public.cul_lotes(id) on delete cascade, finca_id bigint references public.cul_fincas(id) on delete cascade, embarque_id bigint references public.cul_embarques(id) on delete cascade,
  fecha date not null, puntos jsonb not null, respuestas jsonb not null default '{}', resultado text check (resultado in ('CUMPLE', 'NO CUMPLE')), fallas text[] not null default '{}', responsable text, revisado text, observaciones text,
  accion text, accion_limite date, accion_cerrada date, accion_resultado text, estado text not null default 'BORRADOR' check (estado in ('BORRADOR', 'EMITIDO', 'ANULADO')), motivo_anulacion text, unique (localidad_id, numero));
comment on table public.cul_calidad_documentos is 'Documentos de control de calidad. Guardan una copia de los puntos con los límites del día en que se emitieron.';
create table if not exists public.cul_calidad_archivos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  documento_id bigint not null references public.cul_calidad_documentos(id) on delete cascade, ruta text not null unique, nombre text not null, tipo text, tamano bigint, retirado boolean not null default false, motivo_retiro text);
comment on table public.cul_calidad_archivos is 'Copias firmadas, informes de laboratorio y constancias. Lo retirado se conserva.';

do $$
declare t text; c text;
begin
  foreach t in array array['cul_calidad_formatos', 'cul_calidad_documentos', 'cul_calidad_archivos'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
    if t = 'cul_calidad_formatos' then
      c := 'organizacion_id = any ((select public.cul_editables())::bigint[])'; execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, c); execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, c, c); execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, c);
    end if;
  end loop;
end $$;
create index if not exists cul_calidad_documentos_loc_idx on public.cul_calidad_documentos (localidad_id, fecha);
create index if not exists cul_calidad_documentos_formato_idx on public.cul_calidad_documentos (formato_id, fecha desc);
create index if not exists cul_calidad_documentos_lote_idx on public.cul_calidad_documentos (lote_id, etapa);
create index if not exists cul_calidad_documentos_finca_idx on public.cul_calidad_documentos (finca_id);
create index if not exists cul_calidad_documentos_emb_idx on public.cul_calidad_documentos (embarque_id);
create index if not exists cul_calidad_archivos_doc_idx on public.cul_calidad_archivos (documento_id);
create index if not exists cul_calidad_archivos_loc_idx on public.cul_calidad_archivos (localidad_id);

-- ---------- 2. Formatos de partida ----------
-- Cada línea es un punto: texto | tipo | unidad | mínimo | máximo | dato que se llena solo | opciones | límite según otra respuesta. Un ? en el tipo lo hace opcional.
create or replace function public.cul_calidad_puntos_int(p text) returns jsonb language sql immutable set search_path = '' as $f$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('c', 'p' || x.n, 't', trim(split_part(x.l, '|', 1)), 'tp', left(trim(split_part(x.l, '|', 2)), 1), 'o', case when split_part(x.l, '|', 2) not like '%?%' then true end, 'u', nullif(trim(split_part(x.l, '|', 3)), ''),
    'mn', nullif(trim(split_part(x.l, '|', 4)), ''), 'mx', nullif(trim(split_part(x.l, '|', 5)), ''), 'au', nullif(trim(split_part(x.l, '|', 6)), ''), 'op', case when trim(split_part(x.l, '|', 7)) <> '' then to_jsonb(regexp_split_to_array(trim(split_part(x.l, '|', 7)), '\s*,\s*')) end, 'cx', nullif(trim(split_part(x.l, '|', 8)), ''))) order by x.n), '[]')
  from (select row_number() over (order by o) n, l from regexp_split_to_table(p, E'\n') with ordinality z(l, o) where trim(l) <> '') x;
$f$;
create or replace function public.cul_calidad_formatos_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer; k integer; i integer; v_et text[] := array['ALMÁCIGO', 'TERRENO', 'TRASPLANTE', 'CRECIMIENTO VEGETATIVO', 'FLORACIÓN', 'FRUCTIFICACIÓN', 'COSECHA', 'POSCOSECHA'];
  v_clima text := E'Días con medición en la etapa|N|DÍAS|1||med_n\nTemperatura mínima registrada|N|°C|@||tmin\nTemperatura máxima registrada|N|°C||@|tmax\nHumedad relativa promedio|N|%|@|@|hum\npH promedio del riego|N||@|@|ph\nConductividad promedio|N?|DS/M|||ce\nAgua de riego aplicada|N?|LITROS|||riego\nLluvia acumulada|N?|MM|||lluvia\nAplicaciones de fertilizante|N?||||fert_n\nFertilizante aplicado|N?|KG|||fert_kg\nNitrógeno aplicado contra la meta|N?|%|||n_pct\nPotasio aplicado contra la meta|N?|%|||k_pct\nSe corrigió lo que salió del rango|S';
  v_plaga text := E'Plantas revisadas|N|PLANTAS|1\nMonitoreos registrados en la etapa|N?||||mon_n\nPlagas o enfermedades sobre el umbral|N||0|0|mon_sobre\nPlagas encontradas|T?||||mon_txt\nTrampas revisadas y limpias|S\nPlantas enfermas retiradas del lote|S\nMalezas controladas dentro y alrededor|S';
begin
  insert into public.cul_calidad_formatos (organizacion_id, localidad_id, codigo, etapa, nombre, ambito, fuente, referencia, frecuencia_dias, obligatorio, instruccion, puntos)
  select v_org, p_loc, x.cod, x.et, x.nom, x.am, x.fu, x.ref, x.fr, x.ob, x.ins, public.cul_calidad_puntos_int(x.pu) from (values
    -- Generales
    (1, 0, 'EXPEDIENTE DE LA LICENCIA SANITARIA DE FUNCIONAMIENTO', 'EMPRESA', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 8 y 9', 365, true, 'Reúne lo que el MAGA pide para la licencia. Adjunta la copia de cada documento.',
      E'Escritura de constitución de la sociedad|S\nPatente de sociedad|S\nPatente de empresa|S\nNombramiento del representante legal vigente|S\nIdentificación de quien firma la solicitud|S\nNúmero de licencia sanitaria|T?\nVencimiento de la licencia|F?'),
    (2, 0, 'PLANO E HISTORIAL DE LA FINCA', 'FINCA', 'PRÁCTICA RECOMENDADA', 'Codex CXC 53-2003', 365, true, 'Describe el uso anterior del terreno y los riesgos de los vecinos.',
      E'Plano con sectores, fuentes de agua y bodegas|S\nCultivo anterior|T\nSin uso previo como basurero, establo o depósito de químicos|S\nSin riesgo de escorrentía o deriva de vecinos|S\nCerco que impide la entrada de animales|S\nDistancia al foco de contaminación más cercano|N?|M'),
    (3, 0, 'CAPACITACIÓN DEL PERSONAL', 'FINCA', 'PRÁCTICA RECOMENDADA', 'Codex CXC 53-2003', 180, true, 'Adjunta la lista de asistencia firmada.',
      E'Tema|L|||||HIGIENE PERSONAL, MANEJO SEGURO DE PLAGUICIDAS, COSECHA Y EMPAQUE, TRAZABILIDAD, PRIMEROS AUXILIOS, OTRO\nInstructor|T\nAsistentes|N|PERSONAS|1\nDuración|N|HORAS|0.5\nSe comprobó lo aprendido|S\nLista de asistencia firmada|S'),
    (4, 0, 'CALIBRACIÓN DE EQUIPOS DE MEDICIÓN', 'FINCA', 'PRÁCTICA RECOMENDADA', null, 180, true, 'Balanzas, termómetros, medidores de pH y conductividad y bombas de aspersión.',
      E'Equipo|T\nPatrón usado|T\nLectura del patrón|N\nLectura del equipo|N\nError encontrado|N|%||2\nEquipo identificado con etiqueta de calibración|S'),
    (5, 0, 'PRUEBA DE TRAZABILIDAD', 'EMPRESA', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 11', 180, true, 'Elige una caja al azar y reconstruye su origen hasta la finca y el corte.',
      E'Tarima o caja elegida|T\nLa etiqueta lleva el número de licencia sanitaria y su correlativo|S\nSe identificó la finca y el lote|S\nSe identificó la fecha de corte y la cuadrilla|S\nSe identificaron los plaguicidas y fertilizantes aplicados|S\nTiempo que tomó la prueba|N|HORAS||4'),
    (6, 0, 'INFORME DE LABORATORIO DEL PRODUCTO', 'FINCA', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 13 y 14', 180, true, 'Transcribe el informe y adjúntalo. Los límites los fija el laboratorio según el RTCA 67.04.50 y el país de destino.',
      E'Laboratorio|T\nNúmero de informe|T\nMuestra tomada del lote|T\nSalmonella ausente|S\nEscherichia coli dentro del límite del informe|S\nSin huevos o larvas de parásitos|S\nResiduos de plaguicidas dentro del límite del destino|S\nSin contaminantes físicos|S'),
    (7, 0, 'REVISIÓN INTERNA DE BUENAS PRÁCTICAS AGRÍCOLAS', 'FINCA', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 9 y 10', 180, true, 'Prepara la visita de inspección. Lo diario se registra en Sanitización e inocuidad.',
      E'Licencias sanitarias vigentes y a la vista|S\nTarjetas de salud y pulmones del personal vigentes|S\nAgua, sanitarios y lavamanos en buen estado|S\nPlaguicidas bajo llave y separados de fertilizantes|S\nRegistros de aplicaciones al día|S\nBasura y envases vacíos bien dispuestos|S\nPuntos corregidos de la revisión anterior|S'),
    (8, 0, 'NO CONFORMIDAD Y ACCIÓN CORRECTIVA', 'EMPRESA', 'PRÁCTICA RECOMENDADA', null, 0, false, 'Para lo que se encuentra fuera de un documento de etapa.',
      E'Qué se encontró|T\nDónde se encontró|T\nCausa|T\nEl producto afectado quedó separado|S\nSe avisó al responsable|S'),
    (9, 0, 'RECLAMO DEL CLIENTE O RETIRO DE PRODUCTO', 'EMBARQUE', 'PRÁCTICA RECOMENDADA', null, 0, false, 'Une el reclamo con las tarimas del embarque.',
      E'Motivo|L|||||CALIDAD, TEMPERATURA, PESO, RESIDUOS, MICROBIOLOGÍA, DOCUMENTOS, OTRO\nCantidad afectada|N|KG|0\nTarimas afectadas|T\nSe ubicó todo el producto afectado|S\nSe avisó a los demás clientes del lote|S\nRespuesta enviada al cliente|S'),
    -- 1 Almácigo
    (101, 1, 'RECEPCIÓN DE SEMILLA O MATERIAL DE PROPAGACIÓN', 'LOTE', 'PRÁCTICA RECOMENDADA', null, 0, true, 'Adjunta la factura y la etiqueta del envase.',
      E'Variedad|T||||variedad\nRuta de propagación|T||||ruta\nProveedor|T\nLote del proveedor|T\nVencimiento de la semilla|F?\nGerminación declarada o de prueba|N?|%|85\nEnvase íntegro y etiquetado|S\nMaterial con aspecto sano, sin plagas|S'),
    (102, 1, 'SUSTRATO, BANDEJAS Y ÁREA DEL ALMÁCIGO', 'LOTE', 'PRÁCTICA RECOMENDADA', null, 0, true, null,
      E'Sustrato limpio y de origen conocido|S\npH del sustrato|N||5.5|6.5\nBandejas lavadas y desinfectadas|S\nDesinfectante y dosis|T\nMalla y doble puerta del vivero en buen estado|S\nAgua de riego limpia|S'),
    (103, 1, 'CLIMA, RIEGO Y NUTRICIÓN: ALMÁCIGO', 'LOTE', 'PRÁCTICA RECOMENDADA', 'Rangos de la etapa', 0, true, 'Se llena con lo registrado en clima y fertilización.', v_clima),
    (104, 1, 'LIBERACIÓN DE PLÁNTULAS PARA TRASPLANTE', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 0, true, 'Nadie lleva plántulas al campo sin este documento.',
      E'Edad de la plántula|N|DÍAS|25|40|edad\nAltura promedio|N|CM|10|15\nPlántulas descartadas|N|%||10\nHojas erectas, sin encrespamiento|S\nRaíz blanca que llena el pilón|S\nLibre de plagas, manchas y virus|S\nPlántulas endurecidas|S'),
    -- 2 Terreno
    (201, 2, 'ANÁLISIS DE SUELO Y ENMIENDA', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 0, true, 'Adjunta el informe del laboratorio.',
      E'Laboratorio y número de informe|T\npH del suelo|N||6.0|6.8\nMateria orgánica|N?|%\nConductividad eléctrica|N?|DS/M\nFósforo|N?|PPM\nPotasio|N?|PPM\nCalcio|N?|PPM\nEnmienda aplicada según el informe|S'),
    (202, 2, 'PREPARACIÓN DEL TERRENO Y CAMELLONES', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 0, true, null,
      E'Área preparada|N|M²|1||area\nRastrojo del cultivo anterior retirado|S\nAltura del camellón|N|CM|20\nDistancia entre surcos|N|M|0.8|1.2\nDrenaje sin encharcamiento|S\nEstiércol fresco no utilizado|S\nHerramienta y maquinaria limpias|S'),
    (203, 2, 'AGUA Y SISTEMA DE RIEGO', 'LOTE', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 13 y 15', 0, true, 'Los límites del análisis los fija el laboratorio. Adjunta el informe.',
      E'Fuente del agua|L|||||POZO, NACIMIENTO, RÍO, RED MUNICIPAL, RESERVORIO\nLaboratorio y número de informe|T\nEscherichia coli dentro del límite del informe|S\npH del agua|N||5.5|7.5\nConductividad del agua|N?|DS/M||2\nUniformidad del goteo|N|%|85\nFiltros limpios y tubería desinfectada|S\nFuente protegida de animales y químicos|S'),
    (204, 2, 'ESTRUCTURA Y BARRERAS DE PROTECCIÓN', 'LOTE', 'PRÁCTICA RECOMENDADA', null, 0, true, 'En campo abierto marca NO APLICA en malla, techo y doble puerta.',
      E'Sistema de producción|T||||sistema\nMalla sin roturas|S\nTecho sin goteras|S\nDoble puerta funcionando|S\nAcolchado bien colocado|S\nRodapié o cerco contra animales|S'),
    -- 3 Trasplante
    (301, 3, 'INSPECCIÓN DEL TRASPLANTE', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 0, true, null,
      E'Fecha del trasplante|F||||trasplante\nPlantas sembradas|N|PLANTAS|1||plantas\nDensidad|N?|PLANTAS/M²|||densidad\nDistancia entre plantas|N|M|0.35|0.5\nTrasplante en horas frescas|S\nRiego de asiento aplicado|S\nPlantas vivas a los 7 días|N|%|95\nPlantas perdidas repuestas|S'),
    (302, 3, 'CLIMA, RIEGO Y FERTILIZACIÓN: TRASPLANTE', 'LOTE', 'PRÁCTICA RECOMENDADA', 'Rangos de la etapa', 0, true, 'Se llena con lo registrado en clima y fertilización.', v_clima),
    -- 4 Vegetativo
    (401, 4, 'PODA, TUTORADO Y SANIDAD DE HERRAMIENTAS', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 14, true, null,
      E'Tallos por planta|N|TALLOS|1|2\nBrotes laterales retirados a tiempo|S\nPlantas amarradas sin estrangular el tallo|S\nTijeras desinfectadas entre surcos|S\nDesinfectante usado|T\nRestos de poda fuera del lote|S\nPersonal con manos y ropa limpias|S'),
    (402, 4, 'CLIMA, RIEGO Y FERTILIZACIÓN: CRECIMIENTO VEGETATIVO', 'LOTE', 'PRÁCTICA RECOMENDADA', 'Rangos de la etapa', 0, true, 'Se llena con lo registrado en clima y fertilización.', v_clima),
    (403, 4, 'MONITOREO DE PLAGAS: CRECIMIENTO VEGETATIVO', 'LOTE', 'PRÁCTICA RECOMENDADA', null, 7, true, 'Se llena con los monitoreos de la etapa.', v_plaga),
    (404, 4, 'APLICACIÓN DE PLAGUICIDAS', 'LOTE', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 13 (residuos)', 0, false, 'Uno por cada aplicación, en cualquier etapa. Se llena con la última aplicación registrada del lote.',
      E'Producto|T||||apl_producto\nNúmero de registro en el MAGA|T||||apl_registro\nPlaga o enfermedad|T?||||apl_plaga\nDosis|T||||apl_dosis\nPersona que aplicó|T||||apl_aplicador\nReingreso permitido después de|N|HORAS|0||apl_reingreso\nDías de carencia|N|DÍAS|0||apl_carencia\nCosecha libre desde|F||||apl_libre\nProducto autorizado para tomate en la etiqueta|S\nEquipo de protección completo|S\nEquipo de aspersión calibrado y sin fugas|S\nSin viento fuerte ni lluvia|S\nRótulo de no entrar colocado|S\nTriple lavado y envase perforado|S'),
    -- 5 Floración
    (501, 5, 'INSPECCIÓN DE FLORACIÓN Y CUAJADO', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 7, true, 'El cuajado pide noches de 15 a 24 °C y días de 15 a 32 °C.',
      E'Plantas revisadas|N|PLANTAS|1\nTemperatura mínima de la etapa|N|°C|15|24|tmin\nTemperatura máxima de la etapa|N|°C|15|32|tmax\nRacimos por planta|N|RACIMOS|1\nFrutos por racimo en los primeros racimos|N|FRUTOS|5|7\nFlores que cuajaron|N|%|70\nPolinización favorecida|S\nCalcio y boro aplicados|S'),
    (502, 5, 'CLIMA, RIEGO Y FERTILIZACIÓN: FLORACIÓN', 'LOTE', 'PRÁCTICA RECOMENDADA', 'Rangos de la etapa', 0, true, 'Se llena con lo registrado en clima y fertilización.', v_clima),
    (503, 5, 'MONITOREO DE PLAGAS: FLORACIÓN', 'LOTE', 'PRÁCTICA RECOMENDADA', null, 7, true, 'Se llena con los monitoreos de la etapa.', v_plaga),
    -- 6 Fructificación
    (601, 6, 'DESARROLLO DEL FRUTO Y DEFECTOS FISIOLÓGICOS', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 14, true, 'Revisa frutos de varios puntos del lote.',
      E'Frutos revisados|N|FRUTOS|50\nPudrición apical|N|%||3\nFruto rajado|N|%||3\nQuemadura de sol|N|%||3\nCremallera o deformación|N|%||5\nDaño de gusano o trips|N|%||3\nDespunte entre 10 y 12 racimos|S\nCalcio aplicado según el plan|S'),
    (602, 6, 'CLIMA, RIEGO Y FERTILIZACIÓN: FRUCTIFICACIÓN', 'LOTE', 'PRÁCTICA RECOMENDADA', 'Rangos de la etapa', 0, true, 'Se llena con lo registrado en clima y fertilización.', v_clima),
    (603, 6, 'MONITOREO DE PLAGAS: FRUCTIFICACIÓN', 'LOTE', 'PRÁCTICA RECOMENDADA', null, 7, true, 'Se llena con los monitoreos de la etapa.', v_plaga),
    (604, 6, 'MUESTREO ANTES DE LA COSECHA Y LIBERACIÓN DEL LOTE', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 0, true, 'Autoriza el primer corte.',
      E'Grado de madurez de la muestra|L|||||1 VERDE, 2 HASTA 10 % DE COLOR, 3 DE 10 A 30 %, 4 DE 30 A 60 %, 5 DE 60 A 90 %, 6 MÁS DE 90 %\nSólidos solubles|N|°BRIX|4|7\nFirmeza adecuada para el destino|S\nLibre de carencia desde|F?||||libre\nPeríodo de carencia cumplido|S||||carencia_ok\nAnálisis de residuos dentro del límite|S\nComprador avisado de la fecha y el volumen|S'),
    -- 7 Cosecha
    (701, 7, 'REGISTRO Y CONTROL DE LA COSECHA', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 7, true, 'Se llena con los cortes de la etapa.',
      E'Cortes registrados|N||1||corte_n\nCosechado en la etapa|N|KG|1||corte_kg\nRechazo|N|%||10|rechazo\nColor de corte|T||||color\nPeríodo de carencia cumplido|S||||carencia_ok\nCorte en horas frescas|S\nTijeras desinfectadas|S\nCapas de fruto por caja|N|CAPAS|1|5\nCajas plásticas limpias, no de madera|S\nCajas identificadas con lote y fecha|S'),
    (702, 7, 'HIGIENE DE LA CUADRILLA DE COSECHA', 'LOTE', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 15', 7, true, null,
      E'Personas en la cuadrilla|N|PERSONAS|1\nTarjetas de salud y pulmones vigentes|S\nManos lavadas, uñas cortas y sin joyas|S\nRopa limpia y cabello cubierto|S\nNadie con heridas abiertas o enfermedad|S\nSanitario y lavamanos a menos de 400 m|S\nSin comer, fumar ni escupir en el lote|S'),
    (703, 7, 'CLIMA, RIEGO Y FERTILIZACIÓN: COSECHA', 'LOTE', 'PRÁCTICA RECOMENDADA', 'Rangos de la etapa', 0, true, 'Se llena con lo registrado en clima y fertilización.', v_clima),
    (704, 7, 'TRASLADO DEL CAMPO AL EMPAQUE', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 7, true, null,
      E'Temperatura de la pulpa al salir del campo|N|°C||30\nTiempo entre el corte y el preenfriado|N|HORAS||4\nProducto bajo sombra mientras espera|S\nVehículo limpio y cubierto|S\nSin plaguicidas, fertilizantes, animales ni estiércol en el vehículo|S\nCajas estibadas sin aplastar el fruto|S'),
    -- 8 Poscosecha
    (801, 8, 'LAVADO Y DESINFECCIÓN DEL FRUTO', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 1, true, 'Mide el cloro y el pH al inicio y cada vez que cambies el agua.',
      E'Agua potable en el lavado|S\nTemperatura del agua|N|°C|5|10\nCloro en el agua|N|PPM|100|200\npH del agua de lavado|N\nTiempo de contacto|N?|MINUTOS\nEnjuague y secado del fruto|S\nAgua cambiada cuando se ensucia|S'),
    (802, 8, 'CLASIFICACIÓN POR CATEGORÍA Y CALIBRE', 'LOTE', 'NORMA CODEX', 'CXS 293, secciones 2, 3 y 4', 1, true, 'La tolerancia de calidad es de 5 % en Extra y 10 % en I y II. La de calibre es de 10 %.',
      E'Categoría|L|||||EXTRA, I, II\nCódigo de calibre|L?|||||0 HASTA 20 MM, 1 DE 20 A 25 MM, 2 DE 25 A 30 MM, 3 DE 30 A 35 MM, 4 DE 35 A 40 MM, 5 DE 40 A 47 MM, 6 DE 47 A 57 MM, 7 DE 57 A 67 MM, 8 DE 67 A 82 MM, 9 DE 82 A 102 MM, 10 MÁS DE 102 MM\nFrutos revisados|N|FRUTOS|50\nFuera de la categoría|N|%||10|||p1:EXTRA:5\nFuera del calibre|N|%||10\nFrutos con podredumbre|N|%||0\nEnteros, sanos, limpios y de aspecto fresco|S\nSin humedad externa, olor ni sabor extraños|S\nSin grietas abiertas|S\nPersonal con guantes y área entre 8 y 12 °C|S'),
    (803, 8, 'EMPAQUE, ETIQUETA Y TRAZABILIDAD', 'LOTE', 'NORMA CODEX', 'CXS 293, secciones 5 y 6; A. G. 72-2003, art. 11', 1, true, 'Adjunta una foto de la etiqueta.',
      E'Material de empaque nuevo y limpio|S\nMismo origen, variedad, categoría y calibre por caja|S\nLo visible representa todo el contenido|S\nNombre y dirección del exportador o empacador|S\nNombre del producto y país de origen|S\nCategoría y calibre en la etiqueta|S\nNúmero de licencia sanitaria y correlativo|S\nLote y fecha de empaque|S\nTarimas armadas|N?||||tar_n\nPeso empacado|N?|KG|||tar_kg'),
    (804, 8, 'PREENFRIADO Y ALMACENAMIENTO EN FRÍO', 'LOTE', 'GUÍA DEL ICTA', 'Manual de poscosecha de tomate, 2023', 1, true, 'Madurez 2 a 4: de 12.5 a 15 °C. Madurez 5: de 10 a 12.5 °C. Madurez 6: de 7 a 10 °C.',
      E'Grado de madurez almacenado|L|||||2 A 4, 5, 6\nTemperatura de la pulpa al terminar el preenfriado|N|°C|7|15\nTemperatura del cuarto|N|°C|7|15\nHumedad relativa del cuarto|N|%|85|95\nEspacio ocupado|N|%||70\nSeparación entre tarimas y paredes|N|CM|20\nPérdida de peso|N?|%||8\nSin producto que despida etileno u olor|S\nPrimero en entrar, primero en salir|S'),
    (805, 8, 'INSPECCIÓN DEL TRANSPORTE Y LA CARGA', 'EMBARQUE', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 12 y 18', 0, true, 'Se llena con los datos del embarque.',
      E'Transporte|T||||emb_transporte\nPlaca|T||||emb_placa\nLicencia sanitaria de transporte vigente|S\nPiloto y ayudante con tarjetas de salud y pulmones|S\nPiloto y ayudante con ropa limpia|S\nContenedor lavado y desinfectado|S\nEquipo de frío funcionando|S\nTemperatura del contenedor|N|°C|12|15|emb_temp\nUso exclusivo: sin plaguicidas, fertilizantes, animales ni estiércol|S\nMarchamo colocado|T?||||emb_marchamo'),
    (806, 8, 'LIBERACIÓN DEL EMBARQUE', 'EMBARQUE', 'LEY DE GUATEMALA', 'A. G. 72-2003, art. 14', 0, true, 'Última firma antes de despachar.',
      E'Tarimas|N|TARIMAS|1||emb_tarimas\nPeso neto|N|KG|1||emb_kg\nPacking list emitido y vigente|S||||emb_packing\nLicencias sanitarias vigentes|S\nConstancia de inspección del embarque|S\nCertificado fitosanitario emitido|S\nAnálisis pedidos por el destino|S\nEtiquetas iguales al packing list|S'),
    (807, 8, 'CIERRE SANITARIO DEL LOTE', 'LOTE', 'PRÁCTICA RECOMENDADA', null, 0, false, 'Se emite al retirar el cultivo. Los registros se guardan al menos dos años.',
      E'Rastrojo retirado y destruido|S\nEnvases de plaguicidas entregados|S\nCintas y plásticos recogidos|S\nEstructura y equipo desinfectados|S\nLabores pendientes del lote|N||0|0|lab_pend\nRegistros completos y archivados|S')
  ) x(cod, et, nom, am, fu, ref, fr, ob, ins, pu) on conflict (localidad_id, codigo) do nothing;
  get diagnostics n = row_count; return n;
end;
$f$;
-- Las empresas nuevas reciben los formatos al cargar los catálogos del cultivo.
create or replace function public.cul_calidad_alta_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin perform public.cul_calidad_formatos_int(new.localidad_id); return null; end;
$f$;
drop trigger if exists cul_parametros_calidad on public.cul_parametros;
create trigger cul_parametros_calidad after insert on public.cul_parametros for each row execute function public.cul_calidad_alta_int();
create or replace function public.cul_calidad_formatos_cargar(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
begin perform public.cul_exige((select organizacion_id from public.localidades where id = p_loc)); return public.cul_calidad_formatos_int(p_loc); end;
$f$;
do $$
declare v bigint;
begin
  for v in select localidad_id from public.cul_parametros loop perform public.cul_calidad_formatos_int(v); end loop;
end $$;

-- ---------- 3. Lo que ya está registrado llena el documento ----------
create or replace function public.cul_calidad_datos_int(p_etapa integer, p_lote bigint, p_embarque bigint, p_fecha date) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare l public.cul_lotes; r jsonb := '{}'; x jsonb; b date;
begin
  if p_lote is not null then
    select * into l from public.cul_lotes where id = p_lote; b := coalesce(l.trasplante_real, l.fecha_trasplante);
    r := jsonb_build_object('variedad', (select nombre from public.cul_variedades where id = l.variedad_id), 'ruta', l.ruta, 'sistema', l.sistema, 'area', l.area_m2, 'plantas', l.plantas, 'trasplante', l.trasplante_real, 'densidad', round(l.plantas / l.area_m2, 2),
      'edad', least(coalesce(l.trasplante_real, p_fecha), p_fecha) - l.fecha_siembra, 'lab_pend', (select count(*) from public.cul_labores where lote_id = l.id and estado = 'PENDIENTE' and fecha_plan <= p_fecha));
    select jsonb_build_object('med_n', count(*), 'tmin', min(temp_min), 'tmax', max(temp_max), 'hum', round(avg(humedad), 1), 'ph', round(avg(ph), 2), 'ce', round(avg(ce), 2), 'riego', sum(riego_l), 'lluvia', sum(lluvia_mm)) into x
      from public.cul_mediciones m where m.lote_id = l.id and m.fecha <= p_fecha and public.cul_etapa_de(l.id, m.fecha) = p_etapa; r := r || x;
    select jsonb_build_object('fert_n', count(*), 'fert_kg', round(sum(f.cantidad_kg), 2), 'n_pct', round(100 * sum(f.n) / nullif(max(y.n) * l.area_m2 / 10000, 0)), 'k_pct', round(100 * sum(f.k) / nullif(max(y.k) * l.area_m2 / 10000, 0))) into x
      from public.cul_fertilizaciones f left join public.cul_plan_nutricion y on y.localidad_id = f.localidad_id and y.etapa = p_etapa where f.lote_id = l.id and f.etapa = p_etapa and f.estado = 'VIGENTE' and f.fecha <= p_fecha; r := r || x;
    select jsonb_build_object('mon_n', count(*), 'mon_sobre', count(*) filter (where u.pos = 1 and u.conteo > u.umbral), 'mon_txt', string_agg(u.nombre || ' ' || trim(to_char(u.conteo, 'FM999990.##'), '.'), ', ' order by u.nombre) filter (where u.pos = 1 and u.conteo > 0)) into x
      from (select g.nombre, g.umbral, m.conteo, row_number() over (partition by m.plaga_id order by m.fecha desc, m.id desc) pos from public.cul_monitoreos m join public.cul_plagas g on g.id = m.plaga_id where m.lote_id = l.id and m.fecha <= p_fecha and public.cul_etapa_de(l.id, m.fecha) = p_etapa) u; r := r || x;
    select jsonb_build_object('apl_producto', z.nombre, 'apl_registro', z.registro_maga, 'apl_plaga', g.nombre, 'apl_dosis', a.dosis, 'apl_aplicador', a.aplicador, 'apl_reingreso', a.reingreso_horas, 'apl_carencia', a.carencia_dias, 'apl_libre', a.libre_desde) into x
      from public.cul_aplicaciones a join public.cul_fitosanitarios z on z.id = a.fitosanitario_id left join public.cul_plagas g on g.id = a.plaga_id where a.lote_id = l.id and a.estado = 'VIGENTE' and a.fecha <= p_fecha order by a.fecha desc, a.id desc limit 1; r := r || coalesce(x, '{}');
    select jsonb_build_object('libre', max(libre_desde), 'carencia_ok', case when coalesce(max(libre_desde), p_fecha) <= p_fecha then 'SÍ' else 'NO' end) into x from public.cul_aplicaciones where lote_id = l.id and estado = 'VIGENTE' and fecha <= p_fecha; r := r || x;
    select jsonb_build_object('corte_n', count(*), 'corte_kg', sum(kg_total), 'rechazo', round(100 * sum(kg_rechazo) / nullif(sum(kg_total), 0), 1), 'color', (array_agg(color order by fecha desc, id desc))[1]) into x from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE' and fecha <= p_fecha; r := r || x;
    select jsonb_build_object('tar_n', count(*), 'tar_kg', sum(kg)) into x from public.cul_tarimas where lote_id = l.id and fecha <= p_fecha; r := r || x;
  end if;
  if p_embarque is not null then
    select jsonb_build_object('emb_transporte', m.transporte, 'emb_placa', m.placa, 'emb_marchamo', m.marchamo, 'emb_packing', case when m.pl_vigente then 'SÍ' else 'NO' end, 'emb_tarimas', (select count(*) from public.cul_tarimas where embarque_id = m.id), 'emb_kg', (select sum(kg) from public.cul_tarimas where embarque_id = m.id),
      'emb_temp', (select temperatura from public.cul_temperaturas where embarque_id = m.id order by momento desc limit 1)) into x from public.cul_embarques m where m.id = p_embarque; r := r || x;
  end if;
  return jsonb_strip_nulls(r);
end;
$f$;
-- Puntos con los límites resueltos para la etapa.
create or replace function public.cul_calidad_resueltos_int(p_formato bigint) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(jsonb_strip_nulls(q.p || jsonb_build_object('mn', case when q.p->>'mn' = '@' then case q.p->>'au' when 'tmin' then e.temp_min when 'hum' then e.hum_min when 'ph' then e.ph_min end else (q.p->>'mn')::numeric end,
    'mx', case when q.p->>'mx' = '@' then case q.p->>'au' when 'tmax' then e.temp_max when 'hum' then e.hum_max when 'ph' then e.ph_max end else (q.p->>'mx')::numeric end)) order by q.o), '[]')
  from public.cul_calidad_formatos f cross join lateral jsonb_array_elements(f.puntos) with ordinality q(p, o) left join public.cul_etapas e on e.localidad_id = f.localidad_id and e.numero = f.etapa where f.id = p_formato;
$f$;
create or replace function public.cul_calidad_prellenar(p_formato bigint, p_lote bigint default null, p_embarque bigint default null, p_fecha date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare f public.cul_calidad_formatos; d jsonb; v jsonb; r jsonb;
begin
  select * into f from public.cul_calidad_formatos where id = p_formato;
  if not coalesce(f.organizacion_id = any (public.cul_organizaciones()), false) then raise exception 'No tienes permiso para ver ese formato.'; end if;
  if p_lote is not null and not exists (select 1 from public.cul_lotes where id = p_lote and localidad_id = f.localidad_id) or p_embarque is not null and not exists (select 1 from public.cul_embarques where id = p_embarque and localidad_id = f.localidad_id) then raise exception 'El registro elegido no es de la empresa.'; end if;
  d := public.cul_calidad_datos_int(f.etapa, p_lote, p_embarque, coalesce(p_fecha, public.cul_hoy())); v := public.cul_calidad_resueltos_int(f.id);
  select coalesce(jsonb_object_agg(q->>'c', d->(q->>'au')), '{}') into r from jsonb_array_elements(v) q where d ? (q->>'au');
  return jsonb_build_object('puntos', v, 'respuestas', r);
end;
$f$;

-- ---------- 4. Documentos ----------
-- Lo medido manda: cada punto se compara con su límite y el documento sale CUMPLE o NO CUMPLE sin que nadie lo marque.
create or replace function public.cul_calidad_fallas_int(p_puntos jsonb, p_resp jsonb) returns text[] language plpgsql immutable set search_path = '' as $f$
declare q jsonb; v text; n numeric; mx numeric; r text[] := '{}';
begin
  for q in select * from jsonb_array_elements(p_puntos) loop
    v := nullif(trim(p_resp->>(q->>'c')), ''); continue when v is null;
    if q->>'tp' = 'S' then if v = 'NO' then r := r || (q->>'t'); end if;
    elsif q->>'tp' = 'N' then
      n := v::numeric; mx := (q->>'mx')::numeric;
      if q ? 'cx' and p_resp->>split_part(q->>'cx', ':', 1) = split_part(q->>'cx', ':', 2) then mx := split_part(q->>'cx', ':', 3)::numeric; end if;
      if n < (q->>'mn')::numeric or n > mx then r := r || (q->>'t'); end if;
    end if;
  end loop;
  return r;
end;
$f$;
create or replace function public.cul_calidad_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); f public.cul_calidad_formatos; d public.cul_calidad_documentos; q jsonb; v text; v_res jsonb := '{}'; v_pts jsonb; v_fa text[]; v_em boolean := coalesce((p->>'emitir')::boolean, false); v_f date := public.cul_fecha((p->>'fecha')::date);
  v_lote bigint := (p->>'lote_id')::bigint; v_fin bigint := (p->>'finca_id')::bigint; v_emb bigint := (p->>'embarque_id')::bigint; v_id bigint; l public.cul_lotes; v_lim date := (p->>'accion_limite')::date;
begin
  perform public.cul_exige(v_org);
  if p->>'id' is not null then
    select * into d from public.cul_calidad_documentos where id = (p->>'id')::bigint and localidad_id = p_loc for update; if d.id is null then raise exception 'El documento no existe.'; end if;
    if d.estado <> 'BORRADOR' then raise exception 'El documento % está %: ya no se cambia.', d.numero, lower(d.estado); end if;
    v_lote := d.lote_id; v_fin := d.finca_id; v_emb := d.embarque_id;
  end if;
  select * into f from public.cul_calidad_formatos where id = coalesce(d.formato_id, (p->>'formato_id')::bigint) and localidad_id = p_loc; if f.id is null then raise exception 'Elige el formato.'; end if;
  if f.ambito = 'LOTE' then
    select * into l from public.cul_lotes where id = v_lote and localidad_id = p_loc; if l.id is null then raise exception 'Elige el lote.'; end if; if l.estado = 'ANULADO' then raise exception 'El lote está anulado.'; end if;
    if v_f < l.fecha_siembra then raise exception 'La fecha no puede ser anterior a la siembra del lote.'; end if;
    v_fin := l.finca_id; v_emb := null;
  elsif f.ambito = 'FINCA' then if v_fin is null then raise exception 'Elige la finca.'; end if; v_lote := null; v_emb := null;
  elsif f.ambito = 'EMBARQUE' then if v_emb is null then raise exception 'Elige el embarque.'; end if; v_lote := null; v_fin := null;
  else v_lote := null; v_fin := null; v_emb := null; end if;
  v_pts := public.cul_calidad_resueltos_int(f.id); if jsonb_array_length(v_pts) = 0 then raise exception 'El formato no tiene puntos que revisar.'; end if;
  for q in select * from jsonb_array_elements(v_pts) loop
    v := nullif(trim(p->'respuestas'->>(q->>'c')), '');
    if v is null then if v_em and coalesce((q->>'o')::boolean, false) then raise exception 'Falta responder: %.', q->>'t'; end if; continue; end if;
    case q->>'tp'
      when 'S' then v := upper(v); if v not in ('SÍ', 'NO', 'NO APLICA') then raise exception 'Responde sí, no o no aplica en: %.', q->>'t'; end if;
      when 'N' then if v !~ '^-?\d+(\.\d+)?$' then raise exception 'Escribe un número en: %.', q->>'t'; end if;
      when 'F' then begin v := (v::date)::text; exception when others then raise exception 'La fecha no es válida en: %.', q->>'t'; end;
      when 'L' then if not (q->'op' ? v) then raise exception 'Elige una opción de la lista en: %.', q->>'t'; end if;
      else v := upper(v); end case;
    v_res := v_res || jsonb_build_object(q->>'c', case when q->>'tp' = 'N' then to_jsonb(v::numeric) else to_jsonb(v) end);
  end loop;
  v_fa := public.cul_calidad_fallas_int(v_pts, v_res);
  if v_em then
    if nullif(trim(p->>'responsable'), '') is null then raise exception 'Escribe quién hizo el control.'; end if;
    if cardinality(v_fa) > 0 and nullif(trim(p->>'accion'), '') is null then raise exception 'No cumple (%): escribe la acción correctiva.', array_to_string(v_fa, '; '); end if;
    if cardinality(v_fa) > 0 and v_lim is null then raise exception 'Escribe la fecha límite de la acción correctiva.'; end if;
  end if;
  if cardinality(v_fa) = 0 then v_lim := null; elsif v_lim < v_f then raise exception 'La fecha límite no puede ser anterior al documento.'; end if;
  if d.id is null then
    perform pg_advisory_xact_lock(733, p_loc::integer);
    insert into public.cul_calidad_documentos (organizacion_id, localidad_id, numero, formato_id, etapa, nombre, lote_id, finca_id, embarque_id, fecha, puntos) select v_org, p_loc, coalesce(max(numero), 0) + 1, f.id, f.etapa, f.nombre, v_lote, v_fin, v_emb, v_f, v_pts from public.cul_calidad_documentos where localidad_id = p_loc returning id into v_id;
  else v_id := d.id; end if;
  update public.cul_calidad_documentos set fecha = v_f, puntos = v_pts, respuestas = v_res, resultado = case when v_em then case when cardinality(v_fa) = 0 then 'CUMPLE' else 'NO CUMPLE' end end, fallas = v_fa, responsable = nullif(upper(trim(p->>'responsable')), ''), revisado = nullif(upper(trim(p->>'revisado')), ''),
    observaciones = nullif(upper(trim(p->>'observaciones')), ''), accion = case when cardinality(v_fa) > 0 then nullif(upper(trim(p->>'accion')), '') end, accion_limite = v_lim, estado = case when v_em then 'EMITIDO' else 'BORRADOR' end where id = v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_calidad_cerrar(p_id bigint, p_fecha date, p_resultado text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.cul_calidad_documentos; f date := public.cul_fecha(p_fecha);
begin
  select * into d from public.cul_calidad_documentos where id = p_id for update; perform public.cul_exige(d.organizacion_id);
  if d.estado <> 'EMITIDO' or d.resultado <> 'NO CUMPLE' then raise exception 'Solo se cierra la acción de un documento emitido que no cumple.'; end if;
  if d.accion_cerrada is not null then raise exception 'La acción ya está cerrada.'; end if; if f < d.fecha then raise exception 'La fecha no puede ser anterior al documento.'; end if;
  if nullif(trim(p_resultado), '') is null then raise exception 'Escribe cómo se comprobó la corrección.'; end if;
  update public.cul_calidad_documentos set accion_cerrada = f, accion_resultado = upper(trim(p_resultado)) where id = d.id;
end;
$f$;
create or replace function public.cul_calidad_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.cul_calidad_documentos;
begin
  select * into d from public.cul_calidad_documentos where id = p_id for update; perform public.cul_exige(d.organizacion_id);
  if d.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  update public.cul_calidad_documentos set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = d.id;
end;
$f$;
create or replace function public.cul_calidad_archivo(p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare d public.cul_calidad_documentos; v_id bigint;
begin
  select * into d from public.cul_calidad_documentos where id = p_id; perform public.cul_exige(d.organizacion_id); if d.estado = 'ANULADO' then raise exception 'El documento está anulado.'; end if;
  if p->>'ruta' not like d.organizacion_id || '/' || d.localidad_id || '/' || d.id || '/%' or not exists (select 1 from storage.objects where bucket_id = 'cultivo-calidad' and name = p->>'ruta') then raise exception 'El archivo no se subió.'; end if;
  insert into public.cul_calidad_archivos (organizacion_id, localidad_id, documento_id, ruta, nombre, tipo, tamano) values (d.organizacion_id, d.localidad_id, d.id, p->>'ruta', left(coalesce(nullif(trim(p->>'nombre'), ''), 'ARCHIVO'), 200), p->>'tipo', (p->>'tamano')::bigint) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_calidad_archivo_retirar(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare a public.cul_calidad_archivos;
begin
  select * into a from public.cul_calidad_archivos where id = p_id for update; perform public.cul_exige(a.organizacion_id);
  if a.retirado then raise exception 'Ya está retirado.'; end if; if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  update public.cul_calidad_archivos set retirado = true, motivo_retiro = upper(trim(p_motivo)) where id = a.id;
end;
$f$;

-- ---------- 5. Antes de despachar ----------
-- Un documento vale si su último emitido cumple o si su acción correctiva ya se cerró.
create or replace function public.cul_calidad_faltan(p_embarque bigint) returns text[] language plpgsql stable security definer set search_path = '' as $f$
declare m public.cul_embarques; r text[];
begin
  select * into m from public.cul_embarques where id = p_embarque; if not coalesce(m.organizacion_id = any (public.cul_organizaciones()), false) then raise exception 'No tienes permiso para ver ese embarque.'; end if;
  select array_agg(x.t order by x.o, x.t) into r from (
    select f.nombre || coalesce(' · ' || o.cod, '') t, f.codigo o from public.cul_calidad_formatos f
    join lateral (select distinct l.id lote, l.finca_id finca, l.codigo cod from public.cul_tarimas t join public.cul_lotes l on l.id = t.lote_id where f.ambito = 'LOTE' and t.embarque_id = m.id
      union select distinct null::bigint, g.id, g.nombre from public.cul_tarimas t join public.cul_lotes l on l.id = t.lote_id join public.cul_fincas g on g.id = l.finca_id where f.ambito = 'FINCA' and t.embarque_id = m.id
      union select null, null, null where f.ambito in ('EMPRESA', 'EMBARQUE')) o on true
    left join lateral (select d.resultado, d.accion_cerrada from public.cul_calidad_documentos d where d.formato_id = f.id and d.estado = 'EMITIDO' and (f.ambito <> 'LOTE' or d.lote_id = o.lote) and (f.ambito <> 'FINCA' or d.finca_id = o.finca) and (f.ambito <> 'EMBARQUE' or d.embarque_id = m.id)
      and (f.ambito not in ('FINCA', 'EMPRESA') or f.frecuencia_dias = 0 or d.fecha + f.frecuencia_dias >= public.cul_hoy()) order by d.fecha desc, d.id desc limit 1) u on true
    where f.localidad_id = m.localidad_id and f.activo and f.obligatorio and not coalesce(u.resultado = 'CUMPLE' or u.accion_cerrada is not null, false)) x;
  return coalesce(r, '{}');
end;
$f$;
create or replace function public.cul_embarque_calidad_int() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v text[];
begin
  if new.es_ejemplo or new.destino = 'MERCADO LOCAL' or not coalesce((select exige_calidad from public.cul_parametros where localidad_id = new.localidad_id), false) then return new; end if;
  v := public.cul_calidad_faltan(new.id);
  if cardinality(v) > 0 then raise exception 'Faltan % documentos de calidad: %.', cardinality(v), array_to_string(v[1:6], '; ') || case when cardinality(v) > 6 then '…' else '' end; end if;
  return new;
end;
$f$;
drop trigger if exists cul_embarques_calidad on public.cul_embarques;
create trigger cul_embarques_calidad before update on public.cul_embarques for each row when (new.estado = 'DESPACHADO' and old.estado <> 'DESPACHADO') execute function public.cul_embarque_calidad_int();

-- ---------- 6. Archivos (espacio privado: organización/empresa/documento) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('cultivo-calidad', 'cultivo-calidad', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "cultivo calidad: leer" on storage.objects;
create policy "cultivo calidad: leer" on storage.objects for select to authenticated using (bucket_id = 'cultivo-calidad' and (select public.usuario_activo())
  and exists (select 1 from public.cul_calidad_documentos d where d.id::text = (storage.foldername(objects.name))[3] and d.organizacion_id::text = (storage.foldername(objects.name))[1]));
drop policy if exists "cultivo calidad: subir" on storage.objects;
create policy "cultivo calidad: subir" on storage.objects for insert to authenticated with check (bucket_id = 'cultivo-calidad'
  and exists (select 1 from public.cul_calidad_documentos d where d.id::text = (storage.foldername(objects.name))[3] and d.organizacion_id::text = (storage.foldername(objects.name))[1] and d.localidad_id::text = (storage.foldername(objects.name))[2] and d.estado <> 'ANULADO' and d.organizacion_id = any ((select public.cul_editables())::bigint[])));
-- Solo se quita un archivo recién subido que no quedó registrado.
drop policy if exists "cultivo calidad: quitar" on storage.objects;
create policy "cultivo calidad: quitar" on storage.objects for delete to authenticated using (bucket_id = 'cultivo-calidad' and owner = (select auth.uid()) and not exists (select 1 from public.cul_calidad_archivos a where a.ruta = objects.name));

-- ---------- 7. Ejemplo ----------
create or replace function public.cul_ejemplo_calidad(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare h date := public.cul_hoy(); x record; v jsonb; r jsonb; q jsonb; n integer := 0; v_f date; v_id bigint;
begin
  perform public.cul_exige((select organizacion_id from public.localidades where id = p_loc)); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar el ejemplo.'; end if;
  perform public.cul_calidad_formatos_int(p_loc);
  if exists (select 1 from public.cul_calidad_documentos d join public.cul_lotes l on l.id = d.lote_id where l.localidad_id = p_loc and l.es_ejemplo) then return 0; end if;
  for x in select f.id formato, f.codigo, f.etapa, l.id lote, l.fecha_siembra, coalesce(l.trasplante_real, l.fecha_trasplante) + e.dia_fin - 1 fin, row_number() over (partition by l.id order by f.codigo) o from public.cul_lotes l join public.cul_calidad_formatos f on f.localidad_id = l.localidad_id and f.ambito = 'LOTE' and f.obligatorio and f.activo
    join public.cul_etapas e on e.localidad_id = l.localidad_id and e.numero = f.etapa where l.localidad_id = p_loc and l.es_ejemplo and l.estado <> 'ANULADO' and coalesce(l.trasplante_real, l.fecha_trasplante) + e.dia_inicio <= h order by l.id, f.codigo loop
    -- Algunos quedan pendientes para que se vea el avance.
    continue when x.fin > h and x.o % 3 = 0;
    v_f := greatest(least(x.fin, h), x.fecha_siembra); v := public.cul_calidad_prellenar(x.formato, x.lote, null, v_f); r := v->'respuestas';
    for q in select * from jsonb_array_elements(v->'puntos') loop
      continue when r ? (q->>'c') or not coalesce((q->>'o')::boolean, false);
      r := r || jsonb_build_object(q->>'c', case q->>'tp' when 'S' then to_jsonb('SÍ'::text) when 'F' then to_jsonb(v_f::text) when 'L' then q->'op'->(case when x.codigo = 802 then 1 else 0 end) when 'T' then to_jsonb('DATO DE EJEMPLO'::text)
        else to_jsonb(case when q ? 'mn' and q ? 'mx' then round(((q->>'mn')::numeric + (q->>'mx')::numeric) / 2, 2) when q ? 'mn' then (q->>'mn')::numeric else round(coalesce((q->>'mx')::numeric, 6.5) / 2, 1) end) end);
    end loop;
    v_id := public.cul_calidad_guardar(p_loc, jsonb_build_object('formato_id', x.formato, 'lote_id', x.lote, 'fecha', v_f, 'respuestas', r, 'responsable', 'ENCARGADO DE EJEMPLO', 'revisado', 'RESPONSABLE DE EJEMPLO', 'observaciones', 'EJEMPLO', 'accion', 'CORREGIR Y VOLVER A MEDIR', 'accion_limite', v_f + 7, 'emitir', true)); n := n + 1;
    if n % 4 > 0 and exists (select 1 from public.cul_calidad_documentos where id = v_id and resultado = 'NO CUMPLE') then perform public.cul_calidad_cerrar(v_id, h, 'EJEMPLO: SE CORRIGIÓ Y SE VOLVIÓ A MEDIR'); end if;
  end loop;
  return n;
end;
$f$;

-- ---------- 8. Menú y permisos ----------
do $$
declare v_mod bigint := (select id from public.modulos_sistema where siglas = 'CUL' limit 1); o record; f record;
begin
  for o in select * from (values ('mantenimientos', 'Controles', 'cul-calidad', 'Documentos de calidad'), ('catalogos', 'Nutrición e inocuidad', 'cul-formatos-calidad', 'Formatos de calidad')) as x(grupo, subgrupo, clave, nombre) loop
    if v_mod is not null and not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = o.clave) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) select v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, coalesce(max(orden), 0) + 1 from public.opciones_sistema; end if;
  end loop;
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'cul\_calidad\_%' or p.proname in ('cul_embarque_calidad_int', 'cul_ejemplo_calidad')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma); if f.proname !~ '_int$' then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Cultivo de Tomate: documentos de calidad instalados. Confirma los límites en Catálogos › Formatos de calidad.' resultado;
