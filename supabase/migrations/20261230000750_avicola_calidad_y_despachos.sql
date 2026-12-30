-- 750 · Administración Avícola: documentos de calidad, empaque y despacho del huevo, requisitos por destino e inventario avícola. Necesita 733 y 745 a 749. Se puede repetir.
--   Formatos por etapa con sus puntos y límites · documentos numerados que se llenan con lo ya registrado, se evalúan solos y siguen su acción correctiva · copia firmada en un espacio privado ·
--   guía de despacho ligada a la venta, con cajas, pesos, transporte y papeles que pide cada destino.
--   Los límites son práctica recomendada: los confirma el veterinario o el responsable de calidad. Los papeles de cada destino se confirman con el MAGA y el comprador.
set lock_timeout = '20s';
do $$ begin if to_regprocedure('public.avi_ejemplo_naves(bigint,boolean)') is null or to_regprocedure('public.cul_calidad_puntos_int(text)') is null then raise exception 'Faltan los scripts 733 (calidad del cultivo) o 749 (naves avícolas).'; end if; end $$;

-- ---------- 1. Tablas ----------
alter table public.avi_parametros add column if not exists exige_calidad boolean not null default false, add column if not exists tara_caja_kg numeric(6,3) not null default 1, add column if not exists tara_carton_kg numeric(6,3) not null default 0.07;
alter table public.avi_parametros drop constraint if exists avi_parametros_tara_ck; alter table public.avi_parametros add constraint avi_parametros_tara_ck check (tara_caja_kg between 0 and 50 and tara_carton_kg between 0 and 5);
comment on column public.avi_parametros.exige_calidad is 'Si está activo, no se despacha huevo con documentos de calidad obligatorios pendientes.';

create table if not exists public.avi_requisitos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  destino text not null default 'MERCADO LOCAL', documento text not null, emite text, obligatorio boolean not null default true, notas text, activo boolean not null default true, unique (localidad_id, destino, documento));
comment on table public.avi_requisitos is 'Papeles que pide cada destino. Cada despacho guarda su propia copia para marcarlos.';
create table if not exists public.avi_despachos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, fecha date not null, venta_id bigint references public.avi_ventas(id), cliente text not null, cliente_id text, direccion text, contacto text, destino text not null default 'MERCADO LOCAL', pais text, transporte text, piloto text, placa text, marchamo text, temperatura numeric(5,2) check (temperatura between -10 and 45),
  salida text, llegada text, recibido_por text, entregado_en date, observaciones text, requisitos jsonb not null default '[]' check (jsonb_typeof(requisitos) = 'array'), estado text not null default 'PREPARACIÓN' check (estado in ('PREPARACIÓN', 'DESPACHADO', 'ENTREGADO', 'ANULADO')), motivo_anulacion text, unique (localidad_id, numero));
comment on table public.avi_despachos is 'Guía de despacho y lista de empaque del huevo. No mueve existencias: la salida la hace la venta.';
create table if not exists public.avi_despacho_lineas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  despacho_id bigint not null references public.avi_despachos(id) on delete cascade, tamano_id bigint not null references public.avi_tamanos(id), color text not null check (color in ('MARRÓN', 'BLANCO')), cajas integer not null default 0 check (cajas >= 0), cartones integer not null default 0 check (cartones >= 0), sueltos integer not null default 0 check (sueltos >= 0),
  huevos integer not null check (huevos > 0), kg_neto numeric(12,2) not null check (kg_neto >= 0), kg_bruto numeric(12,2) not null, empacado date, vence date, marca text, unique (despacho_id, tamano_id, color), check (kg_bruto >= kg_neto), check (vence is null or empacado is null or vence >= empacado));

create table if not exists public.avi_calidad_formatos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, etapa integer not null check (etapa between 0 and 6), nombre text not null, ambito text not null default 'NAVE' check (ambito in ('PARVADA', 'NAVE', 'EMPRESA', 'DESPACHO')), referencia text, frecuencia_dias integer not null default 0 check (frecuencia_dias between 0 and 1825),
  obligatorio boolean not null default true, instruccion text, puntos jsonb not null default '[]' check (jsonb_typeof(puntos) = 'array'), activo boolean not null default true, unique (localidad_id, codigo));
comment on table public.avi_calidad_formatos is 'Formatos de calidad. Etapas: 0 generales, 1 alimento, 2 cría y levante, 3 postura, 4 clasificación y empaque, 5 despacho, 6 descarte y limpieza. Puntos: igual que en cul_calidad_formatos.';
create table if not exists public.avi_calidad_documentos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, formato_id bigint not null references public.avi_calidad_formatos(id), etapa integer not null check (etapa between 0 and 6), nombre text not null, lote_id bigint references public.avi_lotes(id), galpon_id bigint references public.avi_galpones(id), despacho_id bigint references public.avi_despachos(id),
  fecha date not null, puntos jsonb not null, respuestas jsonb not null default '{}', resultado text check (resultado in ('CUMPLE', 'NO CUMPLE')), fallas text[] not null default '{}', responsable text, revisado text, observaciones text,
  accion text, accion_limite date, accion_cerrada date, accion_resultado text, estado text not null default 'BORRADOR' check (estado in ('BORRADOR', 'EMITIDO', 'ANULADO')), motivo_anulacion text, unique (localidad_id, numero));
comment on table public.avi_calidad_documentos is 'Documentos de calidad. Guardan una copia de los puntos con los límites del día en que se emitieron.';
create table if not exists public.avi_calidad_archivos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  control_id bigint not null references public.avi_calidad_documentos(id) on delete cascade, ruta text not null unique, nombre text not null, tipo text, tamano bigint, retirado boolean not null default false, motivo_retiro text);
comment on table public.avi_calidad_archivos is 'Copias firmadas, informes de laboratorio y constancias. Lo retirado se conserva.';

-- ---------- 2. Empresa, ejemplos y referencias (la misma función del 745 y el 749) ----------
create or replace function public.avi_preparar() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; v_e boolean; x record; j jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = new.localidad_id;
  if v_org is null then raise exception 'La empresa no existe.'; end if;
  if tg_op = 'UPDATE' and new.localidad_id <> old.localidad_id then raise exception 'El registro no se puede cambiar de empresa.'; end if;
  new.organizacion_id := v_org; if tg_op = 'UPDATE' then new.es_ejemplo := old.es_ejemplo; end if; j := to_jsonb(new);
  for x in select * from (values ('galpon_id', 'avi_galpones'), ('raza_id', 'avi_razas'), ('fase_id', 'avi_fases'), ('tamano_id', 'avi_tamanos'), ('insumo_id', 'avi_insumos'), ('alimento_id', 'avi_insumos'), ('formula_id', 'avi_formulas'), ('lote_id', 'avi_lotes'), ('documento_id', 'avi_documentos'), ('venta_id', 'avi_ventas'), ('equipo_id', 'avi_equipos'), ('plan_id', 'avi_plan'),
    ('granja_id', 'avi_granjas'), ('proceso_id', 'avi_procesos'), ('enfermedad_id', 'avi_enfermedades'), ('caso_id', 'avi_casos'), ('muestra_id', 'avi_muestras'), ('registro_id', 'avi_registros'), ('reparto_id', 'avi_nomina_repartos'), ('despacho_id', 'avi_despachos'), ('formato_id', 'avi_calidad_formatos'), ('control_id', 'avi_calidad_documentos')) as r(k, t) loop
    continue when j->>x.k is null;
    v_e := null; execute format('select es_ejemplo from public.%I where id = $1 and localidad_id = $2', x.t) into v_e using (j->>x.k)::bigint, new.localidad_id;
    if v_e is null then raise exception 'El registro elegido no es de la empresa (%).', x.k; end if;
    -- Lo que se anota sobre un ejemplo también es ejemplo: no llega a Contabilidad ni a Bancos.
    if v_e and x.t in ('avi_galpones', 'avi_insumos', 'avi_formulas', 'avi_lotes', 'avi_documentos', 'avi_ventas', 'avi_granjas', 'avi_casos', 'avi_muestras', 'avi_registros', 'avi_despachos', 'avi_calidad_documentos') then new.es_ejemplo := true; end if;
  end loop;
  return new;
end;
$f$;
revoke execute on function public.avi_preparar() from public, anon, authenticated;

do $$
declare t text; c text; v_libre text[] := array['avi_requisitos', 'avi_calidad_formatos'];
begin
  foreach t in array v_libre || array['avi_despachos', 'avi_despacho_lineas', 'avi_calidad_documentos', 'avi_calidad_archivos'] loop
    execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default (coalesce(current_setting(''avi.ejemplo'', true), '''') = ''si'')', t);
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.avi_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.avi_organizaciones())::bigint[]))', t || ': leer', t);
    if t = any (v_libre) then
      c := 'organizacion_id = any ((select public.avi_editables())::bigint[])'; execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, c); execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, c, c); execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, c);
    end if;
  end loop;
  for t, c in select k.table_name, k.column_name from information_schema.columns k where k.table_schema = 'public' and k.table_name = any (v_libre || array['avi_despachos', 'avi_despacho_lineas', 'avi_calidad_documentos', 'avi_calidad_archivos']) and k.column_name in ('organizacion_id', 'venta_id', 'despacho_id', 'tamano_id', 'formato_id', 'lote_id', 'galpon_id', 'control_id') loop
    execute format('create index if not exists %I on public.%I (%I)', t || '_' || replace(c, '_id', '') || '_idx', t, c);
  end loop;
  foreach t in array array['avi_despachos', 'avi_calidad_documentos'] loop execute format('create index if not exists %I on public.%I (localidad_id, fecha)', t || '_loc_fecha_idx', t); end loop;
  foreach t in array array['avi_despacho_lineas', 'avi_calidad_archivos'] loop execute format('create index if not exists %I on public.%I (localidad_id)', t || '_loc_idx', t); end loop;
end $$;

-- ---------- 3. Formatos y requisitos de partida ----------
-- Cada línea es un punto: texto | tipo | unidad | mínimo | máximo | dato que se llena solo | opciones. Un ? en el tipo lo hace opcional; @ toma el límite de la nave.
create or replace function public.avi_calidad_formatos_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer; k integer;
begin
  insert into public.avi_calidad_formatos (organizacion_id, localidad_id, codigo, etapa, nombre, ambito, referencia, frecuencia_dias, obligatorio, instruccion, puntos)
  select v_org, p_loc, x.cod, x.et, x.nom, x.am, x.ref, x.fr, x.ob, x.ins, public.cul_calidad_puntos_int(x.pu) from (values
    (1, 0, 'EXPEDIENTE SANITARIO DE LA GRANJA', 'EMPRESA', 'Requisitos vigentes del MAGA', 365, true, 'Reúne los papeles de la granja y adjunta la copia de cada uno.', E'Registro o licencia sanitaria vigente|S\nNúmero de licencia o registro|T?\nVencimiento de la licencia|F?\nMédico veterinario responsable nombrado|S\nPlano de la granja con sus naves|S\nPatente de comercio|S'),
    (2, 0, 'BIOSEGURIDAD DE LA GRANJA', 'EMPRESA', null, 30, true, 'Recorre el ingreso, las bodegas y el perímetro.', E'Cerco completo y portón cerrado|S\nLibro de visitas al día|S\nPediluvio o arco de desinfección funcionando|S\nRopa y botas de la granja para visitas|S\nSin otras aves ni mascotas dentro|S\nMallas contra aves silvestres sin agujeros|S'),
    (3, 0, 'CONTROL DE ROEDORES E INSECTOS', 'EMPRESA', null, 30, true, 'Anota las estaciones revisadas y lo encontrado.', E'Estaciones revisadas|N|ESTACIONES|1\nEstaciones con consumo|N?|ESTACIONES\nCebos cerrados y fuera del alcance de las aves|S\nMalezas recortadas alrededor de las naves|S\nBasura en depósito cerrado|S'),
    (4, 0, 'AGUA DE BEBIDA', 'EMPRESA', null, 180, true, 'Se llena con el informe del laboratorio; adjúntalo.', E'Fuente de agua|L|||||POZO, MUNICIPAL, NACIMIENTO, OTRA\npH|N||6|8\nCloro libre|N|PPM|0.5|3\nSin coliformes fecales|S\nTanque lavado y tapado|S\nLaboratorio|T?'),
    (5, 0, 'CAPACITACIÓN DEL PERSONAL', 'EMPRESA', null, 180, true, 'Adjunta la lista de asistencia firmada.', E'Tema|T\nPersonas capacitadas|N|PERSONAS|1\nIncluyó higiene y manejo del huevo|S\nIncluyó bienestar de las aves|S\nListado firmado|S'),
    (101, 1, 'RECEPCIÓN DE MATERIA PRIMA', 'EMPRESA', null, 0, false, 'Se llena al recibir maíz, soya o núcleo.', E'Producto y proveedor|T\nLote o factura|T\nHumedad del grano|N?|%||14\nAflatoxinas|N?|PPB||20\nSin hongos, insectos ni mal olor|S\nCamión limpio y tapado|S\nPeso recibido igual al facturado|S'),
    (102, 1, 'ELABORACIÓN DEL ALIMENTO', 'EMPRESA', null, 30, true, 'Revisa una mezcla del periodo.', E'Fórmula vigente a la vista|S\nIngredientes pesados según la fórmula|S\nTiempo de mezcla|N|MIN|3|15\nMezcladora limpia antes de cambiar de fórmula|S\nMedicados separados e identificados|S\nMuestra guardada con su fecha|S'),
    (103, 1, 'BODEGA DE ALIMENTO', 'EMPRESA', null, 30, true, 'Primero en entrar, primero en salir.', E'Sacos sobre tarimas y separados de la pared|S\nBodega seca y ventilada|S\nSin roedores ni aves|S\nLos lotes más antiguos salen primero|S\nProductos químicos en otro lugar|S'),
    (201, 2, 'RECEPCIÓN DE LAS AVES', 'PARVADA', null, 0, true, 'Se llena el día en que ingresan.', E'Aves recibidas|N|AVES|1||aves_ini\nMuertas al llegar|N|%||1\nPeso promedio|N?|G\nCertificado de vacunas del proveedor|S\nNave limpia, desinfectada y con su descanso|S\nTemperatura y agua listas antes de recibir|S'),
    (202, 2, 'PESO Y UNIFORMIDAD', 'PARVADA', null, 30, false, 'Pesa al menos cien aves escogidas al azar.', E'Edad|N|SEMANAS|||edad\nAves pesadas|N|AVES|30\nPeso promedio|N|G|1||peso_ave\nUniformidad (aves a 10 % del promedio)|N|%|80\nAves bajas de peso separadas|S'),
    (203, 2, 'PROGRAMA DE VACUNACIÓN', 'PARVADA', null, 60, true, 'Cuenta lo programado en Sanidad y vacunas.', E'Vacunas atrasadas|N|VACUNAS|0|0|vac_pend\nVacunas en refrigeración|N|°C|2|8\nProducto dentro de su vencimiento|S\nFrascos usados destruidos|S\nVeterinario que revisa|T'),
    (301, 3, 'AMBIENTE DE LA NAVE', 'NAVE', null, 7, true, 'Toma la última lectura de Ambiente y equipos.', E'Temperatura|N|°C|@|@|temp\nHumedad relativa|N|%|@|@|hum\nAmoníaco|N?|PPM||@|nh3\nDióxido de carbono|N?|PPM||@|co2\nVentiladores y cortinas funcionando|S\nLuz pareja en toda la nave|S'),
    (302, 3, 'COMEDEROS Y BEBEDEROS', 'NAVE', null, 7, true, 'Recorre todas las líneas.', E'Líneas sin fugas|S\nAgua limpia en el último bebedero|S\nComederos con alimento parejo|S\nSin alimento húmedo ni con hongos|S\nAgua por kilo de alimento|N?|LITROS|1.6|2.8|agua_rel'),
    (303, 3, 'DESEMPEÑO DE LA PARVADA', 'PARVADA', null, 7, true, 'Resume los últimos siete días del registro diario.', E'Aves|N|AVES|1||aves\nPostura|N|%|||postura\nMortalidad diaria|N|%||@|mort\nPeso promedio del huevo|N?|G|||peso\nAves con signos de enfermedad|N|AVES||0\nPlumaje y cáscara normales|S'),
    (304, 3, 'BIENESTAR DE LAS AVES', 'NAVE', null, 30, true, 'La densidad se calcula con el área de la nave.', E'Aves por metro cuadrado|N?|AVES/M²|||densidad\nTodas alcanzan agua y alimento|S\nSin aves atrapadas ni heridas|S\nJaulas, nidos o piso en buen estado|S\nAves muertas retiradas cada día|S'),
    (305, 3, 'GALLINAZA Y CAMA', 'NAVE', null, 30, true, 'Evita moscas y amoníaco.', E'Gallinaza seca y sin moscas|S\nCama suelta o fosa limpia|S\nRetiro hecho en vehículo tapado|S\nDepósito lejos de las naves|S'),
    (401, 4, 'RECOLECCIÓN DEL HUEVO', 'NAVE', 'Codex CXC 15-1976', 7, true, 'Los rotos salen del registro diario.', E'Recolecciones por día|N|VECES|2\nHuevo roto|N|%||2|rotos\nCartones limpios y secos|S\nManos lavadas antes de recolectar|S\nHuevo sucio separado|S'),
    (402, 4, 'CLASIFICACIÓN Y OVOSCOPIA', 'EMPRESA', 'Codex CXC 15-1976', 7, true, 'Revisa una muestra de cada tamaño.', E'Huevos revisados|N|HUEVOS|30\nFisurados o con sangre|N|%||3\nBalanza comprobada con peso conocido|S\nTamaño correcto según su peso|S\nMesa y equipo limpios|S'),
    (403, 4, 'LIMPIEZA DEL HUEVO', 'EMPRESA', null, 7, false, 'Solo si se lava: el agua debe estar más caliente que el huevo.', E'Método|L|||||EN SECO, LAVADO\nTemperatura del agua|N?|°C|32|50\nDesinfectante autorizado|S\nHuevo secado antes de empacar|S\nAgua cambiada a tiempo|S'),
    (404, 4, 'EMPAQUE Y ETIQUETA', 'EMPRESA', 'Codex CXC 15-1976', 7, true, 'Compara la etiqueta con lo empacado.', E'Cartón y caja nuevos o limpios|S\nTamaño, color y cantidad en la etiqueta|S\nFecha de empaque y de vencimiento|S\nNombre y dirección de la granja|S\nLote de origen escrito|S'),
    (405, 4, 'ALMACENAMIENTO DEL HUEVO', 'EMPRESA', 'Codex CXC 15-1976', 7, true, 'Mide a la hora más caliente.', E'Temperatura de la bodega|N|°C|4|20\nHumedad relativa|N|%|65|85\nDías del huevo más antiguo|N|DÍAS||@|dias_huevo\nSobre tarimas, sin sol ni olores|S\nEl más antiguo sale primero|S'),
    (406, 4, 'ANÁLISIS DE SALMONELA', 'EMPRESA', 'Codex CXC 15-1976', 180, true, 'Adjunta el informe del laboratorio.', E'Laboratorio|T\nNúmero de informe|T\nSalmonela ausente|S\nFecha de la muestra|F'),
    (501, 5, 'INSPECCIÓN DEL TRANSPORTE', 'DESPACHO', null, 0, true, 'Se llena con los datos del despacho.', E'Transporte|T||||desp_transporte\nPlaca|T||||desp_placa\nPiloto|T||||desp_piloto\nVehículo limpio, seco y sin olores|S\nCarga tapada y sujeta|S\nSin químicos, animales ni gallinaza|S\nTemperatura del vehículo|N?|°C||25|desp_temp'),
    (502, 5, 'LIBERACIÓN DEL DESPACHO', 'DESPACHO', null, 0, true, 'Última firma antes de salir.', E'Huevos|N|HUEVOS|1||desp_huevos\nCajas y cartones coinciden con la guía|S\nEtiquetas iguales a la guía|S\nPapeles del destino completos|S||||desp_req\nSin huevo de parvadas en retiro|S||||desp_retiro'),
    (601, 6, 'SALIDA DE GALLINAS', 'PARVADA', null, 0, false, 'Se llena antes de vender la parvada.', E'Edad|N|SEMANAS|||edad\nSin medicamentos en retiro|S||||retiro_ok\nAves sanas a la vista|S\nAyuno de alimento antes de cargar|N?|HORAS|4|12\nJaulas limpias y sin exceso de aves|S'),
    (602, 6, 'LIMPIEZA DE LA NAVE VACÍA', 'NAVE', null, 0, false, 'Antes de contar el descanso sanitario.', E'Gallinaza y cama retiradas|S\nLavado con agua a presión y detergente|S\nDesinfectante aplicado|T\nLíneas de agua lavadas|S\nEquipo desarmado y desinfectado|S\nFecha en que empieza el descanso|F'),
    (603, 6, 'DESTINO DE LAS AVES MUERTAS', 'EMPRESA', null, 30, true, 'Nunca se venden ni se dan a otros animales.', E'Método|L|||||COMPOSTA, FOSA TAPADA, INCINERACIÓN, RECOLECTOR AUTORIZADO\nRetiro diario de las naves|S\nLugar cerrado y lejos del agua|S\nHerramienta desinfectada|S')
  ) x(cod, et, nom, am, ref, fr, ob, ins, pu) on conflict (localidad_id, codigo) do nothing; get diagnostics n = row_count;
  insert into public.avi_requisitos (organizacion_id, localidad_id, destino, documento, emite, obligatorio, notas) select v_org, p_loc, x.* from (values
    ('MERCADO LOCAL', 'FACTURA', 'LA EMPRESA', true, null::text), ('MERCADO LOCAL', 'GUÍA DE DESPACHO', 'LA EMPRESA', true, 'SE IMPRIME DESDE EMPAQUE Y DESPACHO'), ('MERCADO LOCAL', 'AUTORIZACIÓN SANITARIA DEL TRANSPORTE', 'AUTORIDAD SANITARIA', false, 'CONFIRMAR SI APLICA'),
    ('CENTROAMÉRICA', 'FACTURA DE EXPORTACIÓN', 'LA EMPRESA', true, null), ('CENTROAMÉRICA', 'LISTA DE EMPAQUE', 'LA EMPRESA', true, 'SE IMPRIME DESDE EMPAQUE Y DESPACHO'), ('CENTROAMÉRICA', 'CERTIFICADO SANITARIO DE EXPORTACIÓN', 'MAGA', true, 'CONFIRMAR REQUISITOS VIGENTES'), ('CENTROAMÉRICA', 'PERMISO DE IMPORTACIÓN DEL PAÍS DE DESTINO', 'AUTORIDAD DEL PAÍS DE DESTINO', true, 'LO TRAMITA EL COMPRADOR'), ('CENTROAMÉRICA', 'DECLARACIÓN ADUANERA', 'AGENTE ADUANERO', true, null), ('CENTROAMÉRICA', 'ANÁLISIS DE SALMONELA', 'LABORATORIO', true, 'CONFIRMAR CON EL COMPRADOR'),
    ('OTRO PAÍS', 'FACTURA DE EXPORTACIÓN', 'LA EMPRESA', true, null), ('OTRO PAÍS', 'LISTA DE EMPAQUE', 'LA EMPRESA', true, 'SE IMPRIME DESDE EMPAQUE Y DESPACHO'), ('OTRO PAÍS', 'CERTIFICADO SANITARIO DE EXPORTACIÓN', 'MAGA', true, 'CONFIRMAR QUE EL PAÍS ACEPTE HUEVO DE GUATEMALA'), ('OTRO PAÍS', 'CERTIFICADO DE ORIGEN', 'ENTIDAD AUTORIZADA', true, null), ('OTRO PAÍS', 'DECLARACIÓN ADUANERA', 'AGENTE ADUANERO', true, null), ('OTRO PAÍS', 'DOCUMENTO DE TRANSPORTE', 'NAVIERA, AEROLÍNEA O TRANSPORTISTA', true, null), ('OTRO PAÍS', 'ANÁLISIS DE LABORATORIO', 'LABORATORIO', true, 'CONFIRMAR LOS QUE PIDE EL PAÍS')
  ) x(d, q, e, o, z) where not exists (select 1 from public.avi_requisitos where localidad_id = p_loc) on conflict (localidad_id, destino, documento) do nothing; get diagnostics k = row_count;
  return n + k;
end;
$f$;
create or replace function public.avi_calidad_alta_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin perform public.avi_calidad_formatos_int(new.localidad_id); return null; end;
$f$;
drop trigger if exists avi_parametros_calidad on public.avi_parametros;
create trigger avi_parametros_calidad after insert on public.avi_parametros for each row execute function public.avi_calidad_alta_int();
create or replace function public.avi_calidad_formatos_cargar(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
begin perform public.avi_loc_int(p_loc); return public.avi_calidad_formatos_int(p_loc); end;
$f$;
do $$ declare v bigint; begin for v in select localidad_id from public.avi_parametros loop perform public.avi_calidad_formatos_int(v); end loop; end $$;

-- ---------- 4. Lo que ya está registrado llena el documento ----------
create or replace function public.avi_calidad_datos_int(p_loc bigint, p_lote bigint, p_galpon bigint, p_despacho bigint, p_fecha date) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare r jsonb := '{}'; x jsonb; l public.avi_lotes; m public.avi_despachos;
begin
  if p_lote is not null then
    select * into l from public.avi_lotes where id = p_lote;
    r := jsonb_build_object('aves_ini', l.aves_iniciales, 'edad', (p_fecha - l.fecha_nacimiento) / 7 + 1, 'aves', (select sum(cantidad) from public.avi_aves where lote_id = l.id and fecha <= p_fecha), 'vac_pend', (select count(*) from public.avi_sanidad where lote_id = l.id and tipo = 'VACUNA' and estado = 'PENDIENTE' and fecha_plan < p_fecha),
      'retiro_ok', case when exists (select 1 from public.avi_sanidad where lote_id = l.id and estado = 'HECHO' and retiro_hasta >= p_fecha) then 'NO' else 'SÍ' end, 'peso_ave', (select peso_ave_g from public.avi_diario where lote_id = l.id and estado = 'VIGENTE' and fecha <= p_fecha and peso_ave_g is not null order by fecha desc limit 1));
  end if;
  if p_lote is not null or p_galpon is not null then
    select jsonb_build_object('postura', round(100.0 * sum(huevos) / nullif(sum(aves), 0), 1), 'mort', round(100.0 * sum(mortalidad) / nullif(sum(aves), 0), 3), 'peso', round(avg(peso_huevo_g), 1), 'rotos', round(100.0 * sum(rotos) / nullif(sum(huevos), 0), 2), 'agua_rel', round(sum(agua_l) filter (where alimento_lb > 0) / nullif(sum(alimento_lb) filter (where agua_l is not null) * 0.453592, 0), 2)) into x
      from public.avi_diario where localidad_id = p_loc and estado = 'VIGENTE' and fecha between p_fecha - 6 and p_fecha and (p_lote is null or lote_id = p_lote) and (p_galpon is null or galpon_id = p_galpon); r := r || x;
  end if;
  if p_galpon is not null then
    select jsonb_build_object('temp', temperatura, 'hum', humedad, 'nh3', amoniaco, 'co2', co2) into x from public.avi_lecturas where galpon_id = p_galpon and momento < (p_fecha + 1)::timestamp at time zone 'America/Guatemala' and momento >= (p_fecha - 2)::timestamp at time zone 'America/Guatemala' order by momento desc limit 1; r := r || coalesce(x, '{}');
    select jsonb_build_object('densidad', round((select sum(cantidad) from public.avi_aves where galpon_id = g.id and fecha <= p_fecha) / nullif(g.area_m2, 0), 1)) into x from public.avi_galpones g where g.id = p_galpon; r := r || x;
  end if;
  if p_despacho is not null then
    select * into m from public.avi_despachos where id = p_despacho;
    r := r || jsonb_build_object('desp_transporte', m.transporte, 'desp_placa', m.placa, 'desp_piloto', m.piloto, 'desp_temp', m.temperatura, 'desp_huevos', (select sum(huevos) from public.avi_despacho_lineas where despacho_id = m.id), 'desp_req', case when exists (select 1 from jsonb_array_elements(m.requisitos) q where (q->>'o')::boolean and not coalesce((q->>'ok')::boolean, false)) then 'NO' else 'SÍ' end,
      'desp_retiro', case when exists (select 1 from public.avi_sanidad s join public.avi_lotes y on y.id = s.lote_id where s.localidad_id = p_loc and y.estado = 'ACTIVO' and s.estado = 'HECHO' and s.retiro_hasta >= m.fecha) then 'NO' else 'SÍ' end);
  end if;
  -- Días del huevo más antiguo que queda: se descuenta lo que ya salió, primero lo más viejo.
  select jsonb_build_object('dias_huevo', max(p_fecha - e.fecha)) into x from (select h.fecha, sum(h.cantidad) over (partition by h.tamano_id, h.color order by h.fecha, h.id) ac, (select -coalesce(sum(s.cantidad), 0) from public.avi_huevos s where s.localidad_id = p_loc and s.tamano_id = h.tamano_id and s.color = h.color and s.cantidad < 0 and s.fecha <= p_fecha) sal
    from public.avi_huevos h where h.localidad_id = p_loc and h.cantidad > 0 and h.fecha <= p_fecha) e where e.ac > e.sal; r := r || x;
  return jsonb_strip_nulls(r);
end;
$f$;
-- Puntos con los límites de la nave o, si no tiene, los de Parámetros.
create or replace function public.avi_calidad_resueltos_int(p_formato bigint, p_galpon bigint) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(jsonb_strip_nulls(q.p || jsonb_build_object('mn', case when q.p->>'mn' = '@' then case q.p->>'au' when 'temp' then coalesce(g.temp_min, a.temp_min, 18) when 'hum' then coalesce(g.humedad_min, a.humedad_min, 40) end else (q.p->>'mn')::numeric end,
    'mx', case when q.p->>'mx' = '@' then case q.p->>'au' when 'temp' then coalesce(g.temp_max, a.temp_max, 27) when 'hum' then coalesce(g.humedad_max, a.humedad_max, 75) when 'nh3' then coalesce(a.amoniaco_max, 20) when 'co2' then coalesce(a.co2_max, 3000) when 'mort' then coalesce(a.mortalidad_aviso, 0.1) when 'dias_huevo' then coalesce(a.dias_huevo, 7) end else (q.p->>'mx')::numeric end)) order by q.o), '[]')
  from public.avi_calidad_formatos f cross join lateral jsonb_array_elements(f.puntos) with ordinality q(p, o) left join public.avi_parametros a on a.localidad_id = f.localidad_id left join public.avi_galpones g on g.id = p_galpon where f.id = p_formato;
$f$;
create or replace function public.avi_calidad_prellenar(p_formato bigint, p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare f public.avi_calidad_formatos; d jsonb; v jsonb; r jsonb; v_l bigint := (p->>'lote_id')::bigint; v_g bigint := (p->>'galpon_id')::bigint; v_d bigint := (p->>'despacho_id')::bigint;
begin
  select * into f from public.avi_calidad_formatos where id = p_formato;
  if not coalesce(f.organizacion_id = any (public.avi_organizaciones()), false) then raise exception 'No tienes permiso para ver ese formato.'; end if;
  if v_l is not null and not exists (select 1 from public.avi_lotes where id = v_l and localidad_id = f.localidad_id) or v_g is not null and not exists (select 1 from public.avi_galpones where id = v_g and localidad_id = f.localidad_id) or v_d is not null and not exists (select 1 from public.avi_despachos where id = v_d and localidad_id = f.localidad_id) then raise exception 'El registro elegido no es de la empresa.'; end if;
  d := public.avi_calidad_datos_int(f.localidad_id, v_l, v_g, v_d, coalesce((p->>'fecha')::date, public.avi_hoy())); v := public.avi_calidad_resueltos_int(f.id, v_g);
  select coalesce(jsonb_object_agg(q->>'c', d->(q->>'au')), '{}') into r from jsonb_array_elements(v) q where d ? (q->>'au');
  return jsonb_build_object('puntos', v, 'respuestas', r);
end;
$f$;

-- ---------- 5. Documentos de calidad ----------
create or replace function public.avi_calidad_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); f public.avi_calidad_formatos; d public.avi_calidad_documentos; l public.avi_lotes; q jsonb; v text; v_res jsonb := '{}'; v_pts jsonb; v_fa text[]; v_em boolean := coalesce((p->>'emitir')::boolean, false); v_f date := (p->>'fecha')::date;
  v_l bigint := (p->>'lote_id')::bigint; v_g bigint := (p->>'galpon_id')::bigint; v_d bigint := (p->>'despacho_id')::bigint; v_id bigint; v_lim date := (p->>'accion_limite')::date;
begin
  if v_f is null or v_f > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if;
  if p->>'id' is not null then
    select * into d from public.avi_calidad_documentos where id = (p->>'id')::bigint and localidad_id = p_loc for update; if d.id is null then raise exception 'El documento no existe.'; end if;
    if d.estado <> 'BORRADOR' then raise exception 'El documento % está %: ya no se cambia.', d.numero, lower(d.estado); end if; v_l := d.lote_id; v_g := d.galpon_id; v_d := d.despacho_id;
  end if;
  select * into f from public.avi_calidad_formatos where id = coalesce(d.formato_id, (p->>'formato_id')::bigint) and localidad_id = p_loc; if f.id is null then raise exception 'Elige el formato.'; end if;
  if f.ambito = 'PARVADA' then
    select * into l from public.avi_lotes where id = v_l and localidad_id = p_loc; if l.id is null then raise exception 'Elige la parvada.'; end if; if l.estado = 'ANULADO' then raise exception 'La parvada está anulada.'; end if;
    if v_f < l.fecha_ingreso then raise exception 'La fecha no puede ser anterior al ingreso de la parvada.'; end if; v_g := null; v_d := null;
  elsif f.ambito = 'NAVE' then if v_g is null then raise exception 'Elige la nave.'; end if; v_l := null; v_d := null;
  elsif f.ambito = 'DESPACHO' then if v_d is null then raise exception 'Elige el despacho.'; end if; v_l := null; v_g := null;
  else v_l := null; v_g := null; v_d := null; end if;
  v_pts := public.avi_calidad_resueltos_int(f.id, v_g); if jsonb_array_length(v_pts) = 0 then raise exception 'El formato no tiene puntos que revisar.'; end if;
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
    if public.avi_t_int(p->>'responsable') is null then raise exception 'Escribe quién hizo el control.'; end if;
    if cardinality(v_fa) > 0 and public.avi_t_int(p->>'accion') is null then raise exception 'No cumple (%): escribe la acción correctiva.', array_to_string(v_fa, '; '); end if;
    if cardinality(v_fa) > 0 and v_lim is null then raise exception 'Escribe la fecha límite de la acción correctiva.'; end if;
  end if;
  if cardinality(v_fa) = 0 then v_lim := null; elsif v_lim < v_f then raise exception 'La fecha límite no puede ser anterior al documento.'; end if;
  if d.id is null then
    perform pg_advisory_xact_lock(750, p_loc::integer);
    insert into public.avi_calidad_documentos (organizacion_id, localidad_id, numero, formato_id, etapa, nombre, lote_id, galpon_id, despacho_id, fecha, puntos) select v_org, p_loc, coalesce(max(numero), 0) + 1, f.id, f.etapa, f.nombre, v_l, v_g, v_d, v_f, v_pts from public.avi_calidad_documentos where localidad_id = p_loc returning id into v_id;
  else v_id := d.id; end if;
  update public.avi_calidad_documentos set fecha = v_f, puntos = v_pts, respuestas = v_res, resultado = case when v_em then case when cardinality(v_fa) = 0 then 'CUMPLE' else 'NO CUMPLE' end end, fallas = v_fa, responsable = public.avi_t_int(p->>'responsable'), revisado = public.avi_t_int(p->>'revisado'), observaciones = public.avi_t_int(p->>'observaciones'),
    accion = case when cardinality(v_fa) > 0 then public.avi_t_int(p->>'accion') end, accion_limite = v_lim, estado = case when v_em then 'EMITIDO' else 'BORRADOR' end where id = v_id;
  return v_id;
end;
$f$;
create or replace function public.avi_calidad_estado(p_id bigint, p_accion text, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $f$
declare d public.avi_calidad_documentos; f date := (p->>'fecha')::date;
begin
  select * into d from public.avi_calidad_documentos where id = p_id for update; perform public.avi_exige(d.organizacion_id);
  if p_accion = 'CERRAR' then
    if d.estado <> 'EMITIDO' or d.resultado <> 'NO CUMPLE' then raise exception 'Solo se cierra la acción de un documento emitido que no cumple.'; end if; if d.accion_cerrada is not null then raise exception 'La acción ya está cerrada.'; end if;
    if f is null or f > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if; if f < d.fecha then raise exception 'La fecha no puede ser anterior al documento.'; end if; if public.avi_t_int(p->>'resultado') is null then raise exception 'Escribe cómo se comprobó la corrección.'; end if;
    update public.avi_calidad_documentos set accion_cerrada = f, accion_resultado = public.avi_t_int(p->>'resultado') where id = d.id;
  elsif p_accion = 'ANULAR' then
    if d.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; update public.avi_calidad_documentos set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p->>'motivo') where id = d.id;
  else raise exception 'Acción no válida.'; end if;
end;
$f$;
create or replace function public.avi_calidad_archivo(p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare d public.avi_calidad_documentos; v_id bigint;
begin
  select * into d from public.avi_calidad_documentos where id = p_id; perform public.avi_exige(d.organizacion_id); if d.estado = 'ANULADO' then raise exception 'El documento está anulado.'; end if;
  if p->>'ruta' not like d.organizacion_id || '/' || d.localidad_id || '/' || d.id || '/%' or not exists (select 1 from storage.objects where bucket_id = 'avicola-calidad' and name = p->>'ruta') then raise exception 'El archivo no se subió.'; end if;
  insert into public.avi_calidad_archivos (organizacion_id, localidad_id, control_id, ruta, nombre, tipo, tamano) values (d.organizacion_id, d.localidad_id, d.id, p->>'ruta', left(coalesce(nullif(trim(p->>'nombre'), ''), 'ARCHIVO'), 200), p->>'tipo', (p->>'tamano')::bigint) returning id into v_id; return v_id;
end;
$f$;
create or replace function public.avi_calidad_archivo_retirar(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare a public.avi_calidad_archivos;
begin
  select * into a from public.avi_calidad_archivos where id = p_id for update; perform public.avi_exige(a.organizacion_id); if a.retirado then raise exception 'Ya está retirado.'; end if;
  update public.avi_calidad_archivos set retirado = true, motivo_retiro = public.avi_motivo_int(p_motivo) where id = a.id;
end;
$f$;
-- Lo obligatorio que falta para despachar: vale el último emitido, si cumple o su acción ya se cerró.
create or replace function public.avi_calidad_faltan_int(p_despacho bigint) returns text[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(f.nombre || coalesce(' · ' || o.t, '') order by f.codigo, o.t), '{}') from public.avi_despachos m join public.avi_calidad_formatos f on f.localidad_id = m.localidad_id and f.activo and f.obligatorio
  join lateral (select l.id lote, null::bigint nave, l.codigo t from public.avi_lotes l where f.ambito = 'PARVADA' and l.localidad_id = m.localidad_id and l.estado = 'ACTIVO'
    union all select null, g.id, g.nombre from public.avi_galpones g where f.ambito = 'NAVE' and g.localidad_id = m.localidad_id and g.activo and (select coalesce(sum(cantidad), 0) from public.avi_aves where galpon_id = g.id) > 0 union all select null, null, null where f.ambito in ('EMPRESA', 'DESPACHO')) o on true
  left join lateral (select d.resultado, d.accion_cerrada from public.avi_calidad_documentos d where d.formato_id = f.id and d.estado = 'EMITIDO' and (f.ambito <> 'PARVADA' or d.lote_id = o.lote) and (f.ambito <> 'NAVE' or d.galpon_id = o.nave) and (f.ambito <> 'DESPACHO' or d.despacho_id = m.id) and (f.frecuencia_dias = 0 or d.fecha + f.frecuencia_dias >= public.avi_hoy()) order by d.fecha desc, d.id desc limit 1) u on true
  where m.id = p_despacho and not coalesce(u.resultado = 'CUMPLE' or u.accion_cerrada is not null, false);
$f$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('avicola-calidad', 'avicola-calidad', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "avicola calidad: leer" on storage.objects;
create policy "avicola calidad: leer" on storage.objects for select to authenticated using (bucket_id = 'avicola-calidad' and (select public.usuario_activo()) and exists (select 1 from public.avi_calidad_documentos d where d.id::text = (storage.foldername(objects.name))[3] and d.organizacion_id::text = (storage.foldername(objects.name))[1]));
drop policy if exists "avicola calidad: subir" on storage.objects;
create policy "avicola calidad: subir" on storage.objects for insert to authenticated with check (bucket_id = 'avicola-calidad' and exists (select 1 from public.avi_calidad_documentos d where d.id::text = (storage.foldername(objects.name))[3] and d.organizacion_id::text = (storage.foldername(objects.name))[1] and d.localidad_id::text = (storage.foldername(objects.name))[2] and d.estado <> 'ANULADO' and d.organizacion_id = any ((select public.avi_editables())::bigint[])));
-- Solo se quita un archivo recién subido que no quedó registrado.
drop policy if exists "avicola calidad: quitar" on storage.objects;
create policy "avicola calidad: quitar" on storage.objects for delete to authenticated using (bucket_id = 'avicola-calidad' and owner = (select auth.uid()) and not exists (select 1 from public.avi_calidad_archivos a where a.ruta = objects.name));

-- ---------- 6. Empaque y despacho ----------
create or replace function public.avi_requisitos_int(p_loc bigint, p_destino text) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('t', documento, 'e', emite, 'o', obligatorio, 'ok', false) order by id), '[]') from public.avi_requisitos where localidad_id = p_loc and destino = p_destino and activo;
$f$;
-- Cajas y cartones llenos, huevo suelto, peso neto por el peso medio del tamaño y peso bruto con cajas y cartones.
create or replace function public.avi_despacho_linea_int(p_despacho bigint, p_tamano bigint, p_color text, p_huevos integer, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $f$
declare m public.avi_despachos; a public.avi_parametros; t public.avi_tamanos; v_ca integer; v_ct integer; v_su integer; v_g numeric; v_ne numeric; v_br numeric; v_h integer := p_huevos; v_cc integer; v_hc integer; v_v numeric; v_o numeric;
begin
  select * into m from public.avi_despachos where id = p_despacho; select * into a from public.avi_parametros where localidad_id = m.localidad_id; select * into t from public.avi_tamanos where id = p_tamano and localidad_id = m.localidad_id;
  if t.id is null then raise exception 'Elige el tamaño del huevo.'; end if; v_hc := coalesce(a.huevos_carton, 30); v_cc := coalesce(a.cartones_caja, 12);
  if v_h is null then v_ca := coalesce((p->>'cajas')::integer, 0); v_ct := coalesce((p->>'cartones')::integer, 0); v_su := coalesce((p->>'sueltos')::integer, 0); v_h := (v_ca * v_cc + v_ct) * v_hc + v_su;
  else v_ca := v_h / (v_cc * v_hc); v_ct := (v_h % (v_cc * v_hc)) / v_hc; v_su := v_h % v_hc; end if;
  if v_h <= 0 then raise exception 'Escribe cuántas cajas, cartones o huevos sueltos van.'; end if;
  if m.venta_id is not null then
    select coalesce(sum(unidades), 0) into v_v from public.avi_venta_lineas where venta_id = m.venta_id and clase = 'HUEVO' and tamano_id = t.id and color = p_color;
    select coalesce(sum(y.huevos), 0) into v_o from public.avi_despacho_lineas y join public.avi_despachos z on z.id = y.despacho_id where z.venta_id = m.venta_id and z.estado <> 'ANULADO' and y.tamano_id = t.id and y.color = p_color and z.id <> m.id;
    if v_h + v_o > v_v then raise exception 'La venta lleva % huevos % % y con este despacho serían %.', v_v::integer, lower(t.nombre), lower(p_color), (v_h + v_o)::integer; end if;
  end if;
  v_g := case when t.clase <> 'TAMAÑO' then 57 when t.peso_hasta is null then t.peso_desde + 4 when t.peso_desde = 0 then t.peso_hasta - 3 else (t.peso_desde + t.peso_hasta) / 2 end;
  v_ne := coalesce((p->>'kg_neto')::numeric, round(v_h * v_g / 1000, 2)); v_br := coalesce((p->>'kg_bruto')::numeric, round(v_ne + v_ca * coalesce(a.tara_caja_kg, 1) + (v_ca * v_cc + v_ct) * coalesce(a.tara_carton_kg, 0.07), 2)); if v_br < v_ne then raise exception 'El peso bruto no puede ser menor que el neto.'; end if;
  insert into public.avi_despacho_lineas (organizacion_id, localidad_id, despacho_id, tamano_id, color, cajas, cartones, sueltos, huevos, kg_neto, kg_bruto, empacado, vence, marca)
  values (m.organizacion_id, m.localidad_id, m.id, t.id, p_color, v_ca, v_ct, v_su, v_h, v_ne, v_br, coalesce((p->>'empacado')::date, m.fecha), (p->>'vence')::date, public.avi_t_int(p->>'marca'))
  on conflict (despacho_id, tamano_id, color) do update set cajas = excluded.cajas, cartones = excluded.cartones, sueltos = excluded.sueltos, huevos = excluded.huevos, kg_neto = excluded.kg_neto, kg_bruto = excluded.kg_bruto, empacado = excluded.empacado, vence = excluded.vence, marca = excluded.marca;
end;
$f$;
create or replace function public.avi_despacho_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); m public.avi_despachos; v public.avi_ventas; v_id bigint; v_f date := (p->>'fecha')::date; v_d text := coalesce(public.avi_t_int(p->>'destino'), 'MERCADO LOCAL'); x record; n integer := 0;
begin
  if v_f is null then raise exception 'Escribe la fecha.'; end if;
  if p_id is null then
    if p->>'venta_id' is not null then select * into v from public.avi_ventas where id = (p->>'venta_id')::bigint and localidad_id = p_loc and estado = 'VIGENTE' for update; if v.id is null then raise exception 'La venta no existe o está anulada.'; end if; if v_f < v.fecha then raise exception 'El despacho no puede ser anterior a la venta.'; end if; end if;
    if coalesce(public.avi_t_int(p->>'cliente'), v.cliente) is null then raise exception 'Escribe el cliente.'; end if;
    perform pg_advisory_xact_lock(7501, p_loc::integer);
    insert into public.avi_despachos (organizacion_id, localidad_id, numero, fecha, venta_id, cliente, cliente_id, destino, requisitos) select v_org, p_loc, coalesce(max(numero), 0) + 1, v_f, v.id, coalesce(public.avi_t_int(p->>'cliente'), v.cliente), coalesce(public.avi_t_int(p->>'cliente_id'), v.nit), v_d, public.avi_requisitos_int(p_loc, v_d) from public.avi_despachos where localidad_id = p_loc returning id into v_id;
    if v.id is not null then
      for x in select y.tamano_id, y.color, sum(y.unidades)::integer - coalesce((select sum(z.huevos) from public.avi_despacho_lineas z join public.avi_despachos w on w.id = z.despacho_id where w.venta_id = v.id and w.estado <> 'ANULADO' and z.tamano_id = y.tamano_id and z.color = y.color), 0)::integer q from public.avi_venta_lineas y where y.venta_id = v.id and y.clase = 'HUEVO' group by 1, 2 loop
        continue when x.q <= 0; perform public.avi_despacho_linea_int(v_id, x.tamano_id, x.color, x.q); n := n + 1; end loop;
      if n = 0 then raise exception 'Esa venta no tiene huevo pendiente de despachar.'; end if;
    end if;
  else
    select * into m from public.avi_despachos where id = p_id and localidad_id = p_loc for update; if m.id is null then raise exception 'El despacho no existe.'; end if; if m.estado <> 'PREPARACIÓN' then raise exception 'El despacho % está %: reábrelo para cambiarlo.', m.numero, lower(m.estado); end if;
    if public.avi_t_int(p->>'cliente') is null then raise exception 'Escribe el cliente.'; end if; if m.venta_id is not null and v_f < (select fecha from public.avi_ventas where id = m.venta_id) then raise exception 'El despacho no puede ser anterior a la venta.'; end if; v_id := m.id;
  end if;
  update public.avi_despachos set fecha = v_f, cliente = coalesce(public.avi_t_int(p->>'cliente'), cliente), cliente_id = coalesce(public.avi_t_int(p->>'cliente_id'), case when p_id is null then cliente_id end), direccion = public.avi_t_int(p->>'direccion'), contacto = nullif(trim(p->>'contacto'), ''), destino = v_d, pais = public.avi_t_int(p->>'pais'), transporte = public.avi_t_int(p->>'transporte'), piloto = public.avi_t_int(p->>'piloto'),
    placa = public.avi_t_int(p->>'placa'), marchamo = public.avi_t_int(p->>'marchamo'), temperatura = (p->>'temperatura')::numeric, salida = public.avi_t_int(p->>'salida'), llegada = public.avi_t_int(p->>'llegada'), observaciones = public.avi_t_int(p->>'observaciones'), requisitos = case when destino = v_d then requisitos else public.avi_requisitos_int(p_loc, v_d) end where id = v_id;
  return v_id;
end;
$f$;
create or replace function public.avi_despacho_linea(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare m public.avi_despachos;
begin
  select * into m from public.avi_despachos where id = p_id for update; perform public.avi_exige(m.organizacion_id); if m.estado <> 'PREPARACIÓN' then raise exception 'El despacho % está %: reábrelo para cambiarlo.', m.numero, lower(m.estado); end if;
  if p->>'quitar' is not null then delete from public.avi_despacho_lineas where despacho_id = m.id and id = (p->>'quitar')::bigint; return; end if;
  if p->>'color' is null or p->>'color' not in ('MARRÓN', 'BLANCO') then raise exception 'Elige el color del huevo.'; end if;
  perform public.avi_despacho_linea_int(m.id, (p->>'tamano_id')::bigint, p->>'color', null, p);
end;
$f$;
-- Papeles del despacho: se marca cada uno con su número y su vencimiento.
create or replace function public.avi_despacho_requisitos(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare m public.avi_despachos; v jsonb;
begin
  select * into m from public.avi_despachos where id = p_id for update; perform public.avi_exige(m.organizacion_id); if m.estado <> 'PREPARACIÓN' then raise exception 'El despacho % está %: reábrelo para cambiarlo.', m.numero, lower(m.estado); end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(q.x || jsonb_build_object('ok', coalesce((p->(q.o - 1)::integer->>'ok')::boolean, false), 'n', public.avi_t_int(p->(q.o - 1)::integer->>'n'), 'v', (p->(q.o - 1)::integer->>'v')::date)) order by q.o), '[]') into v from jsonb_array_elements(m.requisitos) with ordinality q(x, o);
  update public.avi_despachos set requisitos = v where id = m.id;
end;
$f$;
create or replace function public.avi_despacho_estado(p_id bigint, p_accion text, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $f$
declare m public.avi_despachos; v text[]; f date := (p->>'fecha')::date;
begin
  select * into m from public.avi_despachos where id = p_id for update; perform public.avi_exige(m.organizacion_id);
  if p_accion = 'DESPACHAR' then
    if m.estado <> 'PREPARACIÓN' then raise exception 'El despacho ya está %.', lower(m.estado); end if; if m.fecha > public.avi_hoy() then raise exception 'La fecha del despacho todavía no llega.'; end if; if not exists (select 1 from public.avi_despacho_lineas where despacho_id = m.id) then raise exception 'Agrega el huevo que va en el despacho.'; end if;
    if m.piloto is null or m.placa is null then raise exception 'Escribe el piloto y la placa del vehículo.'; end if;
    select array_agg(q->>'t') into v from jsonb_array_elements(m.requisitos) q where (q->>'o')::boolean and not coalesce((q->>'ok')::boolean, false); if cardinality(v) > 0 then raise exception 'Faltan papeles del destino: %.', lower(array_to_string(v, '; ')); end if;
    if not m.es_ejemplo and coalesce((select exige_calidad from public.avi_parametros where localidad_id = m.localidad_id), false) then v := public.avi_calidad_faltan_int(m.id); if cardinality(v) > 0 then raise exception 'Faltan % documentos de calidad: %', cardinality(v), array_to_string(v[1:5], '; ') || case when cardinality(v) > 5 then '…' else '.' end; end if; end if;
    update public.avi_despachos set estado = 'DESPACHADO' where id = m.id;
  elsif p_accion = 'ENTREGAR' then
    if m.estado <> 'DESPACHADO' then raise exception 'Primero marca el despacho como despachado.'; end if; if f is null or f > public.avi_hoy() or f < m.fecha then raise exception 'La entrega va entre la fecha del despacho y hoy.'; end if; if public.avi_t_int(p->>'recibido_por') is null then raise exception 'Escribe quién recibió.'; end if;
    update public.avi_despachos set estado = 'ENTREGADO', entregado_en = f, recibido_por = public.avi_t_int(p->>'recibido_por') where id = m.id;
  elsif p_accion = 'REABRIR' then
    if m.estado not in ('DESPACHADO', 'ENTREGADO') then raise exception 'Solo se reabre lo despachado.'; end if; update public.avi_despachos set estado = 'PREPARACIÓN', entregado_en = null, recibido_por = null where id = m.id;
  elsif p_accion = 'ANULAR' then
    if m.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; update public.avi_despachos set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p->>'motivo') where id = m.id;
  else raise exception 'Acción no válida.'; end if;
end;
$f$;
-- Una venta con despacho vigente no se anula: primero se anula la guía.
create or replace function public.avi_venta_despacho_int() returns trigger language plpgsql security definer set search_path = '' as $f$
declare n integer;
begin select numero into n from public.avi_despachos where venta_id = new.id and estado <> 'ANULADO' limit 1; if n is not null then raise exception 'La venta tiene la guía de despacho %: anúlala primero.', n; end if; return new; end;
$f$;
drop trigger if exists avi_ventas_despacho on public.avi_ventas;
create trigger avi_ventas_despacho before update on public.avi_ventas for each row when (new.estado = 'ANULADO' and old.estado <> 'ANULADO') execute function public.avi_venta_despacho_int();

-- ---------- 7. Empresas con granja (para el inventario avícola dentro de Inventarios) ----------
create or replace function public.avi_empresas() returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'organizacion_id', l.organizacion_id)), '[]') from public.avi_parametros a join public.localidades l on l.id = a.localidad_id where public.usuario_activo() and l.organizacion_id = any (public.avi_organizaciones());
$f$;

-- ---------- 8. Ejemplo (lo llama avi_ejemplo_naves del 749) ----------
create or replace function public.avi_ejemplo_calidad(p_loc bigint, p_quitar boolean) returns integer language plpgsql security definer set search_path = '' as $f$
declare h date := public.avi_hoy(); x record; v jsonb; r jsonb; q jsonb; n integer := 0; k integer; t text; v_id bigint; v_f date; v_bad boolean; i integer := 0;
begin
  perform public.avi_loc_int(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede usar los datos de ejemplo.'; end if;
  if p_quitar then
    if exists (select 1 from public.avi_calidad_archivos where localidad_id = p_loc and es_ejemplo and not retirado) then raise exception 'Retira primero las copias que adjuntaste a los documentos de calidad de ejemplo.'; end if;
    foreach t in array array['avi_calidad_archivos', 'avi_calidad_documentos', 'avi_despacho_lineas', 'avi_despachos'] loop execute format('delete from public.%I where localidad_id = $1 and es_ejemplo', t) using p_loc; get diagnostics k = row_count; n := n + k; end loop; return n;
  end if;
  perform public.avi_calidad_formatos_int(p_loc); perform set_config('avi.ejemplo', 'si', true);
  for x in select v.id, v.fecha, v.cliente, row_number() over (order by v.fecha desc, v.id desc) o from public.avi_ventas v where v.localidad_id = p_loc and v.es_ejemplo and v.estado = 'VIGENTE' and exists (select 1 from public.avi_venta_lineas y where y.venta_id = v.id and y.clase = 'HUEVO') order by v.fecha desc, v.id desc limit 6 loop
    v_id := public.avi_despacho_guardar(p_loc, null, jsonb_build_object('fecha', least(x.fecha + 1, h), 'venta_id', x.id, 'destino', 'MERCADO LOCAL', 'direccion', 'DIRECCIÓN DE EJEMPLO', 'transporte', 'TRANSPORTE DE EJEMPLO', 'piloto', 'PILOTO DE EJEMPLO', 'placa', 'C-000EJE', 'marchamo', 'EJ-' || x.o, 'temperatura', 21)); n := n + 1;
    if x.o > 1 then perform public.avi_despacho_requisitos(v_id, (select jsonb_agg(jsonb_build_object('ok', true, 'n', 'EJ-' || x.o)) from generate_series(1, (select jsonb_array_length(requisitos) from public.avi_despachos where id = v_id)))); perform public.avi_despacho_estado(v_id, 'DESPACHAR'); end if;
    if x.o > 2 then perform public.avi_despacho_estado(v_id, 'ENTREGAR', jsonb_build_object('fecha', least(x.fecha + 2, h), 'recibido_por', 'RECEPTOR DE EJEMPLO')); end if;
  end loop;
  for x in select f.id formato, f.ambito, f.frecuencia_dias, f.codigo, o.lote, o.nave, o.desp, o.f0 from public.avi_calidad_formatos f join lateral (select l.id lote, null::bigint nave, null::bigint desp, l.fecha_ingreso f0 from public.avi_lotes l where f.ambito = 'PARVADA' and l.localidad_id = p_loc and l.es_ejemplo
      union all select null, g.id, null, h from public.avi_galpones g where f.ambito = 'NAVE' and g.localidad_id = p_loc and g.es_ejemplo and exists (select 1 from public.avi_aves a where a.galpon_id = g.id) union all select null, null, d.id, d.fecha from public.avi_despachos d where f.ambito = 'DESPACHO' and d.localidad_id = p_loc and d.es_ejemplo and d.estado <> 'PREPARACIÓN' union all select null, null, null, h where f.ambito = 'EMPRESA') o on true
    where f.localidad_id = p_loc and f.activo and f.obligatorio order by f.codigo, 5, 6, 7 loop
    i := i + 1; continue when i % 6 = 0; v_f := case when x.ambito = 'DESPACHO' or x.codigo = 201 then x.f0 when i % 11 = 0 and x.frecuencia_dias > 0 then h - x.frecuencia_dias - 4 else h - (i % 5) end; v_bad := i % 9 = 4;
    v := public.avi_calidad_prellenar(x.formato, jsonb_build_object('lote_id', x.lote, 'galpon_id', x.nave, 'despacho_id', x.desp, 'fecha', v_f)); r := v->'respuestas';
    for q in select * from jsonb_array_elements(v->'puntos') loop
      continue when r ? (q->>'c') or not coalesce((q->>'o')::boolean, false);
      r := r || jsonb_build_object(q->>'c', case q->>'tp' when 'S' then to_jsonb(case when v_bad then 'NO' else 'SÍ' end::text) when 'F' then to_jsonb(v_f::text) when 'L' then q->'op'->0 when 'T' then to_jsonb('DATO DE EJEMPLO'::text) else to_jsonb(case when q ? 'mn' and q ? 'mx' then round(((q->>'mn')::numeric + (q->>'mx')::numeric) / 2, 2) when q ? 'mn' then (q->>'mn')::numeric else 0 end) end); if q->>'tp' = 'S' then v_bad := false; end if;
    end loop;
    v_id := public.avi_calidad_guardar(p_loc, jsonb_build_object('formato_id', x.formato, 'lote_id', x.lote, 'galpon_id', x.nave, 'despacho_id', x.desp, 'fecha', v_f, 'respuestas', r, 'responsable', case when i % 2 = 0 then 'OPERARIO UNO' else 'OPERARIO DOS' end, 'revisado', 'ENCARGADO DE EJEMPLO', 'accion', 'SE CORRIGIÓ EN LA NAVE Y SE REVISA DE NUEVO', 'accion_limite', v_f + 5, 'emitir', true)); n := n + 1;
    if i % 2 = 0 and (select resultado from public.avi_calidad_documentos where id = v_id) = 'NO CUMPLE' then perform public.avi_calidad_estado(v_id, 'CERRAR', jsonb_build_object('fecha', h, 'resultado', 'SEGUNDA REVISIÓN SIN FALLAS')); end if;
  end loop;
  return n;
end;
$f$;
-- El ejemplo de las naves carga y quita también estos registros. (El 749 ya trae la misma línea.)
do $$
declare v text := pg_get_functiondef('public.avi_ejemplo_naves(bigint,boolean)'::regprocedure);
begin
  if v like '%avi_ejemplo_calidad%' then return; end if;
  v := replace(v, E'  if p_quitar then\n', E'  if p_quitar then\n    if to_regprocedure(''public.avi_ejemplo_calidad(bigint,boolean)'') is not null then n := public.avi_ejemplo_calidad(p_loc, true); end if;\n');
  v := replace(v, E'  return n + 6;\n', E'  if to_regprocedure(''public.avi_ejemplo_calidad(bigint,boolean)'') is not null then n := n + public.avi_ejemplo_calidad(p_loc, false); end if;\n  return n + 6;\n');
  if v not like '%avi_ejemplo_calidad(p_loc, true)%' or v not like '%avi_ejemplo_calidad(p_loc, false)%' then raise exception 'No se pudo enlazar el ejemplo: ejecuta otra vez el script 749 y luego este.'; end if;
  execute v;
end $$;

-- ---------- 9. Permisos y menú ----------
do $$
declare f record; o record; v_orden integer; v_mod bigint;
begin
  for f in select p.oid::regprocedure::text n, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'avi\_calidad\_%' or p.proname like 'avi\_despacho\_%' or p.proname in ('avi_requisitos_int', 'avi_venta_despacho_int', 'avi_empresas', 'avi_ejemplo_calidad', 'avi_ejemplo_naves')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.n); if f.proname !~ '_int$' and f.proname not like 'avi\_ejemplo%' then execute format('grant execute on function %s to authenticated', f.n); end if;
  end loop;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values (1, 'AVI', 'catalogos', 'Alimento y sanidad', 'avi-formatos', 'Formatos de calidad avícola'), (2, 'AVI', 'catalogos', 'Venta y contabilidad', 'avi-requisitos', 'Requisitos por destino'), (3, 'AVI', 'mantenimientos', 'Naves avícolas', 'avi-ubicaciones', 'Ubicación y traslado de aves'), (4, 'AVI', 'mantenimientos', 'Naves avícolas', 'avi-calidad', 'Documentos de calidad avícola'),
    (5, 'AVI', 'servicios', 'Ventas', 'avi-despachos', 'Empaque y despacho'), (6, 'AVI', 'procesos', 'Costos y ganancia', 'avi-calculo', 'Cálculo de costos avícolas'), (7, 'AVI', 'procesos', 'Costos y ganancia', 'avi-finanzas', 'Finanzas por etapa'), (8, 'AVI', 'procesos', 'Costos y ganancia', 'avi-inversiones', 'Inversiones y depreciación'),
    (9, 'AVI', 'reportes', 'Reportes por tema', 'avi-rep-costos', 'Reportes de costos avícolas'), (10, 'AVI', 'reportes', 'Reportes por tema', 'avi-rep-materiales', 'Reportes de alimento y materiales'), (11, 'AVI', 'reportes', 'Reportes por tema', 'avi-rep-procesos', 'Reportes de producción y procesos'), (12, 'AVI', 'reportes', 'Reportes por tema', 'avi-rep-naves', 'Reportes de naves y aves'),
    (13, 'AVI', 'reportes', 'Reportes por tema', 'avi-rep-sanidad', 'Reportes de sanidad'), (14, 'AVI', 'reportes', 'Reportes por tema', 'avi-rep-ventas', 'Reportes de huevo y ventas'), (15, 'AVI', 'reportes', 'Reportes por tema', 'avi-rep-calidad', 'Reportes de calidad y despacho'),
    (16, 'INV', 'catalogos', 'Inventario avícola', 'catalogo-avicola', 'Catálogo de productos avícolas'), (17, 'INV', 'mantenimientos', 'Inventario avícola', 'inventario-avicola', 'Inventario avícola'), (18, 'INV', 'mantenimientos', 'Inventario avícola', 'kardex-avicola-con-costos', 'Kardex avícola con costos'), (19, 'INV', 'mantenimientos', 'Inventario avícola', 'kardex-avicola-sin-costos', 'Kardex avícola sin costos'), (20, 'INV', 'reportes', 'Inventario avícola', 'reportes-avicola', 'Reportes de inventario avícola')) as x(n, m, grupo, subgrupo, clave, nombre) loop
    select id into v_mod from public.modulos_sistema where siglas = o.m limit 1;
    if v_mod is not null and not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = o.clave) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Calidad, despachos e inventario avícola instalados. Confirma los límites en Catálogos › Formatos de calidad avícola.' resultado;
