-- 808 · Planificación y asignación de actividades en Administración de Concentrados, y «Asignación por persona» en Cultivos, Avícola y Concentrados.
--   · En Concentrados el lugar es la línea de producción y el lote es la orden de producción (opcional). Los materiales salen del inventario de la planta.
--   · Por persona: primero el personal (todos o uno), después una o varias actividades y al final el lugar con sus áreas. Todo se guarda junto o no se guarda nada.
--   · Las funciones existentes se ajustan sobre su versión vigente. Repetible. Si se repite un script 775 a 785 o 754 a 756, repetir este y después el 806.

-- ---------- 1. Columnas ----------
alter table public.nom_asignaciones add column if not exists con_linea_id bigint references public.con_lineas(id) on delete set null;
alter table public.nom_asignaciones add column if not exists con_orden_id bigint references public.con_ordenes(id) on delete set null;
create index if not exists nom_asignaciones_con_linea_idx on public.nom_asignaciones (con_linea_id) where con_linea_id is not null;
create index if not exists nom_asignaciones_con_orden_idx on public.nom_asignaciones (con_orden_id) where con_orden_id is not null;
alter table public.avi_planificacion_lineas add column if not exists linea_id bigint references public.con_lineas(id);
create index if not exists avi_planificacion_lineas_linea_idx on public.avi_planificacion_lineas (linea_id) where linea_id is not null;

-- ---------- 2. Ajustes a las funciones vigentes ----------
create or replace function pg_temp.parche(p_fn text, p_de text, p_a text) returns void language plpgsql as $f$
-- Hay funciones guardadas con saltos de línea de Windows: se comparan sin ellos.
declare d text := replace(pg_get_functiondef(p_fn::regproc), chr(13), '');
begin
  p_de := replace(p_de, chr(13), ''); p_a := replace(p_a, chr(13), '');
  if position(p_a in d) > 0 then return; end if;
  if position(p_de in d) = 0 then raise exception 'No se encontró en % el texto: %', p_fn, left(p_de, 120); end if;
  execute replace(d, p_de, p_a);
end $f$;

do $p$
declare f text;
begin
  -- Permiso
  perform pg_temp.parche('public.nom_asig_puede', $a$(p_negocio = 'CULTIVO' and p_org = any (public.cul_editables()))$a$, $a$(p_negocio = 'CULTIVO' and p_org = any (public.cul_editables())) or (p_negocio = 'CONCENTRADOS' and p_org = any (public.con_editables()))$a$);
  -- Catálogos: líneas con sus lotes y productos de la planta
  f := 'public.nom_asig_catalogos';
  perform pg_temp.parche(f, $a$    'areas', coalesce((select jsonb_agg(jsonb_build_object('negocio'$a$, $a$    'lineas', case when p_negocio is null or p_negocio = 'CONCENTRADOS' then coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'codigo', n.codigo, 'nombre', n.nombre, 'ejemplo', n.es_ejemplo, 'lotes', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'codigo', o.lote, 'n', round(o.libras / 100, 1)) order by o.fecha desc, o.id desc) from public.con_ordenes o where o.linea_id = n.id and o.estado <> 'ANULADA' and (o.estado <> 'TERMINADA' or o.fecha >= (now() at time zone 'America/Guatemala')::date - 15)), '[]')) order by n.codigo) from public.con_lineas n where n.localidad_id = p_loc and n.activo), '[]') else '[]'::jsonb end,
    'areas', coalesce((select jsonb_agg(jsonb_build_object('negocio'$a$);
  perform pg_temp.parche(f, $a$'avi_insumos', case when p_negocio is null or p_negocio = 'AVÍCOLA' then$a$, $a$'avi_insumos', case when p_negocio is null or p_negocio in ('AVÍCOLA', 'CONCENTRADOS') then$a$);
  -- Guardar una asignación
  f := 'public.nom_asig_guardar';
  perform pg_temp.parche(f, $a$  if t.negocio in ('AVÍCOLA', 'CULTIVO') and a.area_trabajo is null then raise exception 'Indica el área de trabajo dentro %.', case t.negocio when 'AVÍCOLA' then 'del galpón' else 'del invernadero' end; end if;$a$,
    $a$  if t.negocio = 'CONCENTRADOS' then
    a.con_linea_id := nullif(p->>'con_linea_id', '')::bigint; a.con_orden_id := nullif(p->>'con_orden_id', '')::bigint;
    if not exists (select 1 from public.con_lineas where id = a.con_linea_id and localidad_id = p_loc) then raise exception 'Elige la línea de producción.'; end if;
    if a.con_orden_id is not null and not exists (select 1 from public.con_ordenes where id = a.con_orden_id and localidad_id = p_loc and linea_id = a.con_linea_id and estado <> 'ANULADA') then raise exception 'Ese lote no es de la línea elegida.'; end if;
  end if;
  if t.negocio in ('AVÍCOLA', 'CULTIVO', 'CONCENTRADOS') and a.area_trabajo is null then raise exception 'Indica el área de trabajo dentro %.', case t.negocio when 'AVÍCOLA' then 'del galpón' when 'CULTIVO' then 'del invernadero' else 'de la línea' end; end if;$a$);
  perform pg_temp.parche(f, $a$invernadero_id, cul_lote_id, area_trabajo, hora_plan, instrucciones)$a$, $a$invernadero_id, cul_lote_id, con_linea_id, con_orden_id, area_trabajo, hora_plan, instrucciones)$a$);
  perform pg_temp.parche(f, $a$a.invernadero_id, a.cul_lote_id, a.area_trabajo, a.hora_plan, a.instrucciones)$a$, $a$a.invernadero_id, a.cul_lote_id, a.con_linea_id, a.con_orden_id, a.area_trabajo, a.hora_plan, a.instrucciones)$a$);
  perform pg_temp.parche(f, $a$(o.fecha, o.tipo_id, o.galpon_id, o.avi_lote_id, o.invernadero_id, o.cul_lote_id) is distinct from (a.fecha, t.id, a.galpon_id, a.avi_lote_id, a.invernadero_id, a.cul_lote_id)$a$, $a$(o.fecha, o.tipo_id, o.galpon_id, o.avi_lote_id, o.invernadero_id, o.cul_lote_id, o.con_linea_id, o.con_orden_id) is distinct from (a.fecha, t.id, a.galpon_id, a.avi_lote_id, a.invernadero_id, a.cul_lote_id, a.con_linea_id, a.con_orden_id)$a$);
  perform pg_temp.parche(f, $a$cul_lote_id = a.cul_lote_id, area_trabajo = a.area_trabajo$a$, $a$cul_lote_id = a.cul_lote_id, con_linea_id = a.con_linea_id, con_orden_id = a.con_orden_id, area_trabajo = a.area_trabajo$a$);
  -- Asignar en bloque
  f := 'public.nom_asig_planificar';
  perform pg_temp.parche(f, 'Marca al menos un galpón o un invernadero.', 'Marca al menos un lugar de trabajo.');
  perform pg_temp.parche(f, $a$and cul_lote_id is not distinct from nullif(l->>'cul_lote_id', '')::bigint and area_trabajo$a$, $a$and cul_lote_id is not distinct from nullif(l->>'cul_lote_id', '')::bigint and con_linea_id is not distinct from nullif(l->>'con_linea_id', '')::bigint and con_orden_id is not distinct from nullif(l->>'con_orden_id', '')::bigint and area_trabajo$a$);
  perform pg_temp.parche(f, $a$'cul_lote_id', l->>'cul_lote_id', 'area_trabajo'$a$, $a$'cul_lote_id', l->>'cul_lote_id', 'con_linea_id', l->>'con_linea_id', 'con_orden_id', l->>'con_orden_id', 'area_trabajo'$a$);
  -- Kardex y lista de cada persona
  f := 'public.nom_asig_kardex';
  perform pg_temp.parche(f, $a$'cul_lote_id', a.cul_lote_id,
$a$, $a$'cul_lote_id', a.cul_lote_id, 'con_linea_id', a.con_linea_id, 'con_orden_id', a.con_orden_id,
$a$);
  perform pg_temp.parche(f, $a$'Invernadero ' || i.codigo || ' · ' || i.nombre), 'lote', coalesce(al.codigo, cl.codigo)$a$, $a$'Invernadero ' || i.codigo || ' · ' || i.nombre, 'Línea ' || nl.codigo || ' · ' || nl.nombre), 'lote', coalesce(al.codigo, cl.codigo, oc.lote)$a$);
  perform pg_temp.parche(f, $a$cl.es_ejemplo, false), 'creado'$a$, $a$cl.es_ejemplo, oc.es_ejemplo, false), 'creado'$a$);
  perform pg_temp.parche(f, $a$left join public.cul_lotes cl on cl.id = a.cul_lote_id
$a$, $a$left join public.cul_lotes cl on cl.id = a.cul_lote_id left join public.con_lineas nl on nl.id = a.con_linea_id left join public.con_ordenes oc on oc.id = a.con_orden_id
$a$);
  f := 'public.nom_asig_lista_int';
  -- Es una función SQL: primero las tablas y después los campos que las usan.
  perform pg_temp.parche(f, $a$left join public.cul_lotes cl on cl.id = a.cul_lote_id
$a$, $a$left join public.cul_lotes cl on cl.id = a.cul_lote_id left join public.con_lineas nl on nl.id = a.con_linea_id left join public.con_ordenes oc on oc.id = a.con_orden_id
$a$);
  perform pg_temp.parche(f, $a$'Invernadero ' || i.codigo), 'lote', coalesce(al.codigo, cl.codigo)$a$, $a$'Invernadero ' || i.codigo, 'Línea ' || nl.codigo), 'lote', coalesce(al.codigo, cl.codigo, oc.lote)$a$);
  -- Recursos: la planta usa el mismo inventario de productos de la bodega de alimento
  perform pg_temp.parche('public.nom_asig_recurso', $a$r.clase = 'MATERIAL' and a.negocio = 'AVÍCOLA' then$a$, $a$r.clase = 'MATERIAL' and a.negocio in ('AVÍCOLA', 'CONCENTRADOS') then$a$);
  perform pg_temp.parche('public.nom_asig_recurso_aplicar', $a$    if v_ej <> (select es_ejemplo$a$, $a$    if a.negocio = 'CONCENTRADOS' then
      v_ej := (select es_ejemplo from public.con_ordenes where id = a.con_orden_id);
      if v_ej <> (select es_ejemplo from public.avi_insumos where id = r.avi_insumo_id) then raise exception '%', case when v_ej then 'El lote es de ejemplo: usa los productos de ejemplo para no tocar tu inventario.' else 'Ese producto es de ejemplo: elige uno de tu inventario.' end; end if; v_ej := null;
    end if;
    if v_ej <> (select es_ejemplo$a$);
  -- Contabilización
  f := 'public.nom_asig_contable';
  perform pg_temp.parche(f, $a$coalesce(g.es_ejemplo or l.es_ejemplo, c.es_ejemplo, false) ej$a$, $a$coalesce(g.es_ejemplo or l.es_ejemplo, c.es_ejemplo, (select z.es_ejemplo from public.con_ordenes z where z.id = q.con_orden_id), false) ej$a$);
  perform pg_temp.parche(f, $a$case negocio when 'AVÍCOLA' then$a$, $a$case when negocio in ('AVÍCOLA', 'CONCENTRADOS') then$a$);
  -- Tipos de actividades
  perform pg_temp.parche('public.nom_tarea_tipos_cargar', $a$(p_negocio = 'ALMACENES' and not public.modulo_en_org(v_org, 'almacenes'))$a$, $a$(p_negocio = 'ALMACENES' and not public.modulo_en_org(v_org, 'almacenes')) or (p_negocio = 'CONCENTRADOS' and not public.modulo_en_org(v_org, 'concentrados'))$a$);
  perform pg_temp.parche('public.nom_act_campos_alta', $a$new.negocio = 'CULTIVO' then$a$, $a$new.negocio in ('CULTIVO', 'CONCENTRADOS') then$a$);
  perform pg_temp.parche('public.nom_tarea_tipos_base', $a$'Batería, llantas, frenos y reporte de fallas.')$a$, $a$'Batería, llantas, frenos y reporte de fallas.'),
    (90, 'CONCENTRADOS', 'RECEPCIÓN Y ALMACENAMIENTO', 'Recepción y muestreo', 'Peso del camión, toma de muestra y revisión de humedad, olor e impurezas.'),
    (91, 'CONCENTRADOS', 'RECEPCIÓN Y ALMACENAMIENTO', 'Limpieza y secado de granos', 'Criba, imán y secador hasta la humedad de almacenamiento.'),
    (92, 'CONCENTRADOS', 'RECEPCIÓN Y ALMACENAMIENTO', 'Revisión de silos y bodegas', 'Temperatura, humedad, ventilación y señales de plaga.'),
    (93, 'CONCENTRADOS', 'PRODUCCIÓN', 'Pesaje y dosificación', 'Peso de cada ingrediente según la fórmula, con premezclas aparte.'),
    (94, 'CONCENTRADOS', 'PRODUCCIÓN', 'Molienda', 'Molino, criba y tamaño de partícula según la especie.'),
    (95, 'CONCENTRADOS', 'PRODUCCIÓN', 'Mezclado', 'Orden de carga, tiempo de mezcla y líquidos.'),
    (96, 'CONCENTRADOS', 'PRODUCCIÓN', 'Peletizado y enfriado', 'Vapor, dado, temperatura y enfriado antes del empaque.'),
    (97, 'CONCENTRADOS', 'PRODUCCIÓN', 'Extrusión y recubrimiento', 'Croqueta, secado y aplicación de grasa y sabor.'),
    (98, 'CONCENTRADOS', 'PRODUCCIÓN', 'Melazado de texturizados', 'Mezcla de granos enteros con melaza y líquidos.'),
    (99, 'CONCENTRADOS', 'CALIDAD E INOCUIDAD', 'Purga y limpieza de línea', 'Purga o limpieza al cambiar de especie o de alimento medicado.'),
    (100, 'CONCENTRADOS', 'CALIDAD E INOCUIDAD', 'Toma de muestras y análisis', 'Muestra por lote, prueba rápida y envío al laboratorio.'),
    (101, 'CONCENTRADOS', 'CALIDAD E INOCUIDAD', 'Control de plagas', 'Trampas, cebos y orden en silos, bodegas y alrededores.'),
    (102, 'CONCENTRADOS', 'EMPAQUE Y DESPACHO', 'Ensacado y sellado', 'Llenado, peso, costura o sello de cada saco.'),
    (103, 'CONCENTRADOS', 'EMPAQUE Y DESPACHO', 'Etiquetado y estiba', 'Etiqueta por especie, lote, vencimiento y tarima.'),
    (104, 'CONCENTRADOS', 'EMPAQUE Y DESPACHO', 'Carga y despacho', 'Revisión del vehículo, conteo de sacos y salida.'),
    (105, 'CONCENTRADOS', 'MANTENIMIENTO', 'Mantenimiento de equipos', 'Molinos, mezcladoras, elevadores y peletizadora.'),
    (106, 'CONCENTRADOS', 'MANTENIMIENTO', 'Calibración de básculas', 'Pesas patrón, ajuste y registro de la diferencia.')$a$);
  perform pg_temp.parche('public.nom_act_campos_base', $a$  ) as v(negocio, nombre, campos)$a$, $a$    ,('CONCENTRADOS', 'Recepción y muestreo', 'producto|Materia prima|txt;humedad|Humedad|num|%|100;impureza|Impureza|num|%|100;decision|Resultado|op||Aceptada,Aceptada con descuento,Rechazada;camiones|Camiones recibidos|ent|camiones||p;quintales|Quintales descargados|num|qq||p'),
    ('CONCENTRADOS', 'Limpieza y secado de granos', 'entrada|Humedad de entrada|num|%|100;salida|Humedad de salida|num|%|100;temperatura|Temperatura del secador|num|°C|200;quintales|Quintales procesados|num|qq||p'),
    ('CONCENTRADOS', 'Revisión de silos y bodegas', 'temperatura|Temperatura más alta|num|°C|100;humedad|Humedad|num|%|100;plagas|Señales de plaga|si;ventilacion|Ventilación funcionando|si;revisados|Silos revisados|ent|silos||p'),
    ('CONCENTRADOS', 'Pesaje y dosificación', 'bascula|Báscula verificada|si;diferencia|Diferencia contra la fórmula|num|%|100;premezcla|Premezcla pesada aparte|si;quintales|Quintales pesados|num|qq||p'),
    ('CONCENTRADOS', 'Molienda', 'criba|Criba usada|num|mm|50;particula|Tamaño de partícula|num|micras|5000;amperaje|Amperaje del molino|num|A;quintales|Quintales molidos|num|qq||p'),
    ('CONCENTRADOS', 'Mezclado', 'minutos|Tiempo de mezcla|num|min|240;liquidos|Líquidos agregados|num|kg;uniforme|Mezcla uniforme|si;tandas|Tandas mezcladas|ent|tandas||p;quintales|Quintales mezclados|num|qq||p'),
    ('CONCENTRADOS', 'Peletizado y enfriado', 'temperatura|Temperatura de acondicionado|num|°C|200;dado|Dado usado|num|mm|50;finos|Finos|num|%|100;salida|Temperatura al salir del enfriador|num|°C|100;quintales|Quintales peletizados|num|qq||p'),
    ('CONCENTRADOS', 'Purga y limpieza de línea', 'tipo|Tipo|op||Purga,Limpieza en seco,Limpieza húmeda;material|Material de purga|txt;destino|Destino de la purga|txt;verificada|Línea verificada|si;minutos|Duración|num|min|1440'),
    ('CONCENTRADOS', 'Toma de muestras y análisis', 'prueba|Prueba realizada|txt;resultado|Resultado|op||Conforme,Fuera de límite,En laboratorio;muestras|Muestras tomadas|ent|muestras||p'),
    ('CONCENTRADOS', 'Ensacado y sellado', 'peso|Peso por saco|num|lb|2500;sello|Sello o costura conforme|si;sacos|Sacos llenados|ent|sacos||p;rotos|Sacos rotos|ent|sacos||p'),
    ('CONCENTRADOS', 'Etiquetado y estiba', 'etiqueta|Etiqueta revisada|si;tarimas|Tarimas armadas|ent|tarimas||p;sacos|Sacos etiquetados|ent|sacos||p'),
    ('CONCENTRADOS', 'Carga y despacho', 'vehiculo|Vehículo limpio y seco|si;destino|Destino|txt;sacos|Sacos cargados|ent|sacos||p'),
    ('CONCENTRADOS', 'Mantenimiento de equipos', 'equipo|Equipo|txt;tipo|Tipo|op||Preventivo,Correctivo,Lubricación;repuesto|Repuesto usado|txt;operando|Equipo operando|si'),
    ('CONCENTRADOS', 'Calibración de básculas', 'bascula|Báscula|txt;patron|Peso patrón|num|lb;leido|Peso leído|num|lb;ajustada|Báscula ajustada|si')
  ) as v(negocio, nombre, campos)$a$);
  -- Planificación de producción y venta: línea de producción
  f := 'public.avi_planificar_linea';
  perform pg_temp.parche(f, $a$r.insumo_id := nullif(p->>'insumo_id', '')::bigint;$a$, $a$r.insumo_id := nullif(p->>'insumo_id', '')::bigint; r.linea_id := case when p->>'tipo' = 'PRODUCCIÓN' and p->>'clase' = 'CONCENTRADO' then nullif(p->>'linea_id', '')::bigint end;
  if r.linea_id is not null and not exists (select 1 from public.con_lineas where id = r.linea_id and localidad_id = v.localidad_id) then raise exception 'La línea de producción elegida no es de la empresa.'; end if;$a$);
  perform pg_temp.parche(f, $a$x.insumo_id is not distinct from r.insumo_id and x.cliente$a$, $a$x.insumo_id is not distinct from r.insumo_id and x.linea_id is not distinct from r.linea_id and x.cliente$a$);
  perform pg_temp.parche(f, $a$clase, galpon_id, tamano_id, insumo_id, cliente, cantidad, precio, desde, hasta) values$a$, $a$clase, galpon_id, tamano_id, insumo_id, linea_id, cliente, cantidad, precio, desde, hasta) values$a$);
  perform pg_temp.parche(f, $a$r.tamano_id, r.insumo_id, r.cliente, r.cantidad$a$, $a$r.tamano_id, r.insumo_id, r.linea_id, r.cliente, r.cantidad$a$);
  perform pg_temp.parche(f, $a$insumo_id = r.insumo_id, cliente = r.cliente$a$, $a$insumo_id = r.insumo_id, linea_id = r.linea_id, cliente = r.cliente$a$);
end $p$;

-- ---------- 3. Por persona: una o varias actividades a la vez ----------
create or replace function public.nom_asig_planificar_varias(p_loc bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_tipos bigint[]; t bigint; r jsonb; v_asig integer := 0; v_ids jsonb := '[]'; d jsonb;
begin
  perform public.exigir_empresa(p_loc);
  select array_agg(distinct x::bigint) into v_tipos from jsonb_array_elements_text(case when jsonb_typeof(p->'tipos') = 'array' then p->'tipos' else '[]' end) x;
  if v_tipos is null then raise exception 'Elige al menos una actividad.'; end if;
  if cardinality(v_tipos) > 50 then raise exception 'Son demasiadas actividades: elige hasta 50 a la vez.'; end if;
  if jsonb_typeof(p->'lugares') = 'array' and cardinality(v_tipos) * jsonb_array_length(p->'lugares') > 200 then raise exception 'Son demasiadas asignaciones a la vez: elige menos actividades o menos lugares.'; end if;
  d := p - 'tipos';
  if cardinality(v_tipos) > 1 then
    -- Las horas, la cantidad y el valor son de una sola actividad: repetirlos las contaría varias veces.
    if exists (select 1 from jsonb_array_elements(coalesce(p->'lugares', '[]')) l, jsonb_array_elements(coalesce(l->'empleados', '[]')) e where coalesce(e->>'inicio', e->>'fin', e->>'cantidad', e->>'valor', '') <> '') then raise exception 'Con varias actividades, las horas, la cantidad y el valor se escriben después en cada asignación.'; end if;
    d := d - 'actividad';
  end if;
  foreach t in array v_tipos loop
    r := public.nom_asig_planificar(p_loc, d || jsonb_build_object('tipo_id', t)); v_asig := v_asig + (r->>'asignaciones')::integer; v_ids := v_ids || coalesce(r->'ids', '[]');
  end loop;
  return jsonb_build_object('asignaciones', v_asig, 'empleados', r->'empleados', 'actividades', cardinality(v_tipos), 'ids', v_ids);
end $$;
revoke all on function public.nom_asig_planificar_varias(bigint, jsonb) from public, anon; grant execute on function public.nom_asig_planificar_varias(bigint, jsonb) to authenticated;

-- ---------- 4. Tipos iniciales de las plantas que ya están en uso ----------
select public.nom_tarea_tipos_cargar_int(x.localidad_id, 'CONCENTRADOS') from (select distinct localidad_id from public.con_parametros) x;

-- ---------- 5. Pantallas ----------
do $$
declare r record; v public.opciones_sistema; n bigint;
begin
  for r in select * from (values
    ('cul-asignacion-persona', 'Asignación por persona', 'cul-asignacion-invernadero', null, null), ('avi-asignacion-persona', 'Asignación por persona', 'avi-asignacion-nave', null, null),
    ('con-tipos-actividades', 'Tipos de actividades de la planta', 'con-reglas', null, null),
    ('con-planificacion', 'Planificación de producción y venta', 'con-limpiezas', null, 'Planificación'), ('con-kardex-actividades', 'Asignación por actividad', 'con-planificacion', null, null),
    ('con-asignacion-linea', 'Asignación por línea', 'con-kardex-actividades', null, null), ('con-asignacion-persona', 'Asignación por persona', 'con-asignacion-linea', null, null),
    ('con-registrar-actividades', 'Registrar actividades', 'con-asignacion-persona', null, null), ('con-plan-ejecutado', 'Planificado contra ejecutado', 'con-registrar-actividades', null, null)
  ) as x(clave, nombre, tras, grupo, subgrupo) loop
    if exists (select 1 from public.opciones_sistema where clave = r.clave) then continue; end if;
    select * into v from public.opciones_sistema where clave = r.tras limit 1; if v.id is null then continue; end if;
    update public.opciones_sistema set orden = orden + 1 where orden > v.orden;
    insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v.modulo_id, coalesce(r.grupo, v.grupo), coalesce(r.subgrupo, v.subgrupo), r.clave, r.nombre, v.orden + 1) returning id into n;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Planificación de Concentrados y asignación por persona instaladas.' as resultado;
