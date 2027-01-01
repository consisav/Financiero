-- Ejemplos de Tareas y Actividades para los empleados de Cultivo (201 a 210) en 14-01 y de Avícola (211 a 220) en 14-02:
--   5 tareas por cada fase (8 del cultivo y 7 de la avícola) durante 3 días, del 29 al 31/12/2026, en el lote que está en esa fase.
--   Quedan planificadas y con su resultado: unas realizadas, otras no realizadas con su justificación y otras sin marcar.
--   Requiere los scripts 774 y 775. No genera nómina, costos ni pólizas. Si ya están, no hace nada. Se retiran con quitar_ejemplos_tareas_14.sql.
do $$
declare lc bigint; d0 constant date := '2026-12-29'; d1 constant date := '2026-12-31'; org bigint; x record; r record; t bigint; em bigint; lt bigint; iv bigint; gp bigint; lg text; n integer := 0; k integer; ini timestamptz; fin timestamptz; es text; mt bigint; ob text;
  u constant text := 'DATOS DE EJEMPLO';
begin
  if exists (select 1 from public.nom_tareas where localidad_id in (882, 883) and descripcion like 'EJEMPLO · %') then raise notice 'Las tareas de ejemplo ya están cargadas.'; return; end if;
  select min(organizacion_id) into org from public.localidades where (id, codigo) in ((882, '14-01'), (883, '14-02')) having count(*) = 2; if org is null then raise exception 'No están las empresas 14-01 y 14-02.'; end if;
  perform public.nom_tarea_motivos_int(882), public.nom_tarea_motivos_int(883);
  for x in select * from (values
    ('CUL', 1, 'BANDEJA', 1, '06:30', 60, 204, 'Preparar sustrato y llenar bandejas'),
    ('CUL', 1, 'BANDEJA', 2, '07:30', 45, 205, 'Revisar germinación y anotar fallas'),
    ('CUL', 1, 'BANDEJA', 3, '08:30', 40, 208, 'Riego ligero de bandejas'),
    ('CUL', 1, 'BANDEJA', 4, '10:00', 45, 207, 'Aplicación preventiva contra mal del talluelo'),
    ('CUL', 1, 'BANDEJA', 5, '14:00', 30, 204, 'Anotar temperatura y humedad del vivero'),
    ('CUL', 2, 'TERRENO', 1, '06:30', 120, 206, 'Limpiar rastrojos y emparejar camas'),
    ('CUL', 2, 'TERRENO', 2, '08:30', 90, 206, 'Incorporar abono orgánico'),
    ('CUL', 2, 'TERRENO', 3, '10:00', 60, 208, 'Probar goteros y presión de la línea'),
    ('CUL', 2, 'TERRENO', 4, '13:00', 60, 205, 'Tomar muestra de suelo y medir pH'),
    ('CUL', 2, 'TERRENO', 5, '14:30', 30, 202, 'Registrar insumos usados en el terreno'),
    ('CUL', 3, 'TRASPLANTE', 1, '06:30', 45, 205, 'Seleccionar plántulas sanas'),
    ('CUL', 3, 'TRASPLANTE', 2, '07:15', 120, 209, 'Trasplantar según el marco de siembra'),
    ('CUL', 3, 'TRASPLANTE', 3, '09:30', 40, 208, 'Riego de asiento'),
    ('CUL', 3, 'TRASPLANTE', 4, '11:00', 40, 207, 'Aplicar enraizador'),
    ('CUL', 3, 'TRASPLANTE', 5, '14:00', 40, 209, 'Reponer plantas perdidas'),
    ('CUL', 4, 'VEGETATIVO', 1, '06:30', 90, 209, 'Tutorar y guiar plantas'),
    ('CUL', 4, 'VEGETATIVO', 2, '08:00', 90, 209, 'Podar brotes laterales'),
    ('CUL', 4, 'VEGETATIVO', 3, '10:00', 45, 208, 'Fertirriego de crecimiento'),
    ('CUL', 4, 'VEGETATIVO', 4, '11:00', 45, 205, 'Monitorear mosca blanca y trips'),
    ('CUL', 4, 'VEGETATIVO', 5, '14:00', 30, 203, 'Pasar lista y horas del personal de campo'),
    ('CUL', 5, 'FLORACIÓN', 1, '07:00', 60, 209, 'Vibrar racimos para polinizar'),
    ('CUL', 5, 'FLORACIÓN', 2, '08:30', 45, 205, 'Contar flores y cuajado'),
    ('CUL', 5, 'FLORACIÓN', 3, '10:00', 45, 208, 'Fertirriego con calcio y boro'),
    ('CUL', 5, 'FLORACIÓN', 4, '11:00', 45, 207, 'Aplicación preventiva contra tizón'),
    ('CUL', 5, 'FLORACIÓN', 5, '14:00', 45, 206, 'Revisar ventilación del invernadero'),
    ('CUL', 6, 'FRUCTIFICACIÓN', 1, '06:30', 75, 209, 'Deshojar la parte baja'),
    ('CUL', 6, 'FRUCTIFICACIÓN', 2, '08:00', 60, 209, 'Ralear frutos deformes'),
    ('CUL', 6, 'FRUCTIFICACIÓN', 3, '09:30', 45, 208, 'Fertirriego alto en potasio'),
    ('CUL', 6, 'FRUCTIFICACIÓN', 4, '11:00', 45, 205, 'Medir calibre y firmeza del fruto'),
    ('CUL', 6, 'FRUCTIFICACIÓN', 5, '14:00', 40, 207, 'Revisar trampas y anotar plagas'),
    ('CUL', 7, 'COSECHA', 1, '06:00', 150, 210, 'Cosechar fruto en su punto'),
    ('CUL', 7, 'COSECHA', 2, '08:30', 60, 210, 'Clasificar por calibre y color'),
    ('CUL', 7, 'COSECHA', 3, '10:00', 40, 210, 'Pesar cajas y anotar el rendimiento'),
    ('CUL', 7, 'COSECHA', 4, '11:00', 40, 206, 'Desinfectar cajas y tijeras'),
    ('CUL', 7, 'COSECHA', 5, '14:00', 45, 201, 'Confirmar el pedido con el comprador'),
    ('CUL', 8, 'POSCOSECHA', 1, '07:00', 60, 210, 'Lavar y desinfectar el fruto'),
    ('CUL', 8, 'POSCOSECHA', 2, '08:30', 75, 210, 'Empacar y etiquetar por lote'),
    ('CUL', 8, 'POSCOSECHA', 3, '10:00', 40, 204, 'Ingresar el producto al cuarto frío'),
    ('CUL', 8, 'POSCOSECHA', 4, '11:00', 30, 201, 'Revisar la temperatura del despacho'),
    ('CUL', 8, 'POSCOSECHA', 5, '14:00', 40, 202, 'Completar documentos del envío'),
    ('AVI', 1, 'INICIACIÓN', 1, '06:00', 40, 216, 'Revisar temperatura de la criadora'),
    ('AVI', 1, 'INICIACIÓN', 2, '07:00', 45, 216, 'Servir alimento de iniciación'),
    ('AVI', 1, 'INICIACIÓN', 3, '08:00', 40, 216, 'Lavar y llenar bebederos'),
    ('AVI', 1, 'INICIACIÓN', 4, '09:30', 60, 214, 'Vacunar según el calendario'),
    ('AVI', 1, 'INICIACIÓN', 5, '14:00', 30, 216, 'Contar mortalidad y retirar aves muertas'),
    ('AVI', 2, 'CRECIMIENTO', 1, '06:00', 45, 216, 'Servir alimento de crecimiento'),
    ('AVI', 2, 'CRECIMIENTO', 2, '07:00', 45, 216, 'Pesar una muestra de aves'),
    ('AVI', 2, 'CRECIMIENTO', 3, '08:30', 60, 216, 'Mover y airear la cama'),
    ('AVI', 2, 'CRECIMIENTO', 4, '10:00', 45, 214, 'Revisar signos respiratorios'),
    ('AVI', 2, 'CRECIMIENTO', 5, '14:00', 30, 212, 'Registrar el consumo de alimento'),
    ('AVI', 3, 'DESARROLLO', 1, '06:00', 45, 216, 'Servir alimento de desarrollo'),
    ('AVI', 3, 'DESARROLLO', 2, '07:30', 60, 216, 'Medir uniformidad del lote'),
    ('AVI', 3, 'DESARROLLO', 3, '09:00', 45, 215, 'Revisar el programa de luz'),
    ('AVI', 3, 'DESARROLLO', 4, '10:00', 45, 220, 'Preparar la mezcla de desarrollo'),
    ('AVI', 3, 'DESARROLLO', 5, '14:00', 40, 216, 'Limpiar comederos'),
    ('AVI', 4, 'PREPOSTURA', 1, '06:00', 45, 217, 'Servir alimento de prepostura'),
    ('AVI', 4, 'PREPOSTURA', 2, '07:30', 60, 217, 'Preparar y revisar nidos'),
    ('AVI', 4, 'PREPOSTURA', 3, '09:00', 60, 214, 'Tomar muestra para laboratorio'),
    ('AVI', 4, 'PREPOSTURA', 4, '10:30', 45, 215, 'Ajustar horas de luz'),
    ('AVI', 4, 'PREPOSTURA', 5, '14:00', 40, 217, 'Revisar bebederos y caudal'),
    ('AVI', 5, 'POSTURA 1', 1, '06:00', 60, 217, 'Recolectar huevo de la mañana'),
    ('AVI', 5, 'POSTURA 1', 2, '07:30', 60, 219, 'Clasificar huevo por tamaño'),
    ('AVI', 5, 'POSTURA 1', 3, '09:00', 45, 220, 'Preparar la mezcla de postura'),
    ('AVI', 5, 'POSTURA 1', 4, '11:00', 60, 217, 'Recolectar huevo del mediodía'),
    ('AVI', 5, 'POSTURA 1', 5, '14:00', 40, 213, 'Preparar el despacho de huevo'),
    ('AVI', 6, 'POSTURA 2', 1, '06:00', 60, 218, 'Recolectar huevo de la mañana'),
    ('AVI', 6, 'POSTURA 2', 2, '07:30', 60, 219, 'Pesar y empacar cartones'),
    ('AVI', 6, 'POSTURA 2', 3, '09:00', 45, 218, 'Revisar ventilación y amoníaco'),
    ('AVI', 6, 'POSTURA 2', 4, '11:00', 45, 214, 'Revisar calidad de la cáscara'),
    ('AVI', 6, 'POSTURA 2', 5, '14:00', 40, 211, 'Comparar la postura con la curva esperada'),
    ('AVI', 7, 'POSTURA 3', 1, '06:00', 60, 218, 'Recolectar huevo de la mañana'),
    ('AVI', 7, 'POSTURA 3', 2, '07:30', 45, 218, 'Agregar calcio al alimento'),
    ('AVI', 7, 'POSTURA 3', 3, '09:00', 60, 218, 'Separar aves de baja postura'),
    ('AVI', 7, 'POSTURA 3', 4, '11:00', 40, 219, 'Separar huevo sucio o quebrado'),
    ('AVI', 7, 'POSTURA 3', 5, '14:00', 40, 211, 'Planificar el descarte del lote')
  ) v(sis, fase, fase_n, num, hora, minutos, cod, nombre) loop
    lc := case x.sis when 'CUL' then 882 else 883 end;
    select id into em from public.nom_empleados where localidad_id = lc and codigo = x.cod and estado <> 'BAJA'; if em is null then raise exception 'No está el empleado de ejemplo %.', x.cod; end if;
    lt := null; iv := null; gp := null;
    if x.sis = 'CUL' then
      select l.id into lt from public.cul_lotes l where l.localidad_id = lc and l.estado <> 'ANULADO' and l.codigo like 'PRUEBA-%' and public.cul_etapa_de(l.id, d0) = x.fase order by l.estado, l.codigo limit 1;
      select z.invernadero_id into iv from public.cul_ubicaciones z where z.lote_id = lt order by z.fecha_entrada desc, z.id desc limit 1;
      lg := concat_ws(' · ', (select 'Invernadero ' || codigo || ' · ' || nombre from public.cul_invernaderos where id = iv), (select 'Lote ' || codigo from public.cul_lotes where id = lt));
    else
      select l.id into lt from public.avi_lotes l join public.avi_fases f on f.localidad_id = lc and f.numero = x.fase and (d0 - l.fecha_nacimiento) / 7 + 1 between f.semana_desde and f.semana_hasta where l.localidad_id = lc and l.estado = 'ACTIVO' and l.es_ejemplo order by l.codigo limit 1;
      select a.galpon_id into gp from public.avi_aves a where a.lote_id = lt and a.galpon_id is not null group by 1 having sum(a.cantidad) > 0 order by sum(a.cantidad) desc limit 1;
      lg := concat_ws(' · ', (select 'Galpón ' || codigo || ' · ' || nombre from public.avi_galpones where id = gp), (select 'Lote ' || codigo from public.avi_lotes where id = lt));
    end if;
    -- Planificación
    insert into public.nom_tareas (organizacion_id, localidad_id, codigo, nombre, descripcion, modulo_id, prioridad, frecuencia, cada, hora_inicio, desde, hasta, dias_registro, duracion_min, generada_hasta, invernadero_id, cul_lote_id, galpon_id, avi_lote_id, lugar)
    values (org, lc, (select coalesce(max(codigo), 0) + 1 from public.nom_tareas where localidad_id = lc), x.nombre, 'EJEMPLO · FASE ' || x.fase || ' · ' || x.fase_n, (select id from public.modulos_sistema where siglas = x.sis), case x.num when 1 then 'ALTA' when 5 then 'BAJA' else 'NORMAL' end, 'DIARIA', 1, x.hora::time, d0, d1, 1, x.minutos, d1,
      iv, case when x.sis = 'CUL' then lt end, gp, case when x.sis = 'AVI' then lt end, nullif(lg, '')) returning id into t;
    insert into public.nom_tarea_alcances (organizacion_id, localidad_id, tarea_id, empleado_id) values (org, lc, t, em);
    -- Ejecución
    for r in select p.fecha, p.hora from public.nom_tareas_plan_int(lc, d0, d1, t) p order by 1 loop
      n := n + 1; k := (n * 7 + x.fase * 3 + x.num) % 20; ini := (r.fecha + r.hora) at time zone 'America/Guatemala'; fin := ini + make_interval(mins => x.minutos + (n % 4) * 5);
      es := case when k < 14 then 'REALIZADA' when k < 17 then 'NO REALIZADA' else 'PENDIENTE' end; mt := null; ob := null;
      if k = 13 then fin := fin + interval '1 day'; ob := 'Se terminó al día siguiente.'; end if;
      if fin > now() then es := 'PENDIENTE'; ob := null; end if;
      if es = 'NO REALIZADA' then select id into mt from public.nom_tarea_motivos where localidad_id = lc and codigo = 2 + n % 5;
        ob := (array['Se atendió una urgencia en otra área.', 'No llegó el insumo a tiempo.', 'Se reprogramó para el día siguiente.'])[1 + n % 3]; if mt is null then es := 'PENDIENTE'; ob := null; end if; end if;
      insert into public.nom_tarea_registros (organizacion_id, localidad_id, tarea_id, empleado_id, fecha, hora, limite, estado, motivo_id, observacion, marcado_en, origen, usuario, historia)
      values (org, lc, t, em, r.fecha, r.hora, r.fecha + 1, es, mt, ob, case when es <> 'PENDIENTE' then fin end, case when es <> 'PENDIENTE' then 'OFICINA' end, case when es <> 'PENDIENTE' then u end,
        case when es = 'PENDIENTE' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('en', fin, 'por', u, 'origen', 'OFICINA', 'estado', es, 'motivo', (select nombre from public.nom_tarea_motivos where id = mt), 'observacion', ob)) end)
      on conflict do nothing;
    end loop;
  end loop;
end $$;
-- Tipo de actividad de cada una (script 775).
update public.nom_tareas t set tipo_actividad_id = y.id from (values
    ('EJEMPLO · FASE 1 · BANDEJA', 'Preparar sustrato y llenar bandejas', 'CULTIVO', 'Plántula en bandeja o pilón'),
    ('EJEMPLO · FASE 1 · BANDEJA', 'Revisar germinación y anotar fallas', 'CULTIVO', 'Plántula en bandeja o pilón'),
    ('EJEMPLO · FASE 1 · BANDEJA', 'Riego ligero de bandejas', 'CULTIVO', 'Plántula en bandeja o pilón'),
    ('EJEMPLO · FASE 1 · BANDEJA', 'Aplicación preventiva contra mal del talluelo', 'CULTIVO', 'Plántula en bandeja o pilón'),
    ('EJEMPLO · FASE 1 · BANDEJA', 'Anotar temperatura y humedad del vivero', 'CULTIVO', 'Plántula en bandeja o pilón'),
    ('EJEMPLO · FASE 2 · TERRENO', 'Limpiar rastrojos y emparejar camas', 'CULTIVO', 'Labranza y encamado'),
    ('EJEMPLO · FASE 2 · TERRENO', 'Incorporar abono orgánico', 'CULTIVO', 'Análisis y corrección de suelo'),
    ('EJEMPLO · FASE 2 · TERRENO', 'Probar goteros y presión de la línea', 'CULTIVO', 'Riego'),
    ('EJEMPLO · FASE 2 · TERRENO', 'Tomar muestra de suelo y medir pH', 'CULTIVO', 'Análisis y corrección de suelo'),
    ('EJEMPLO · FASE 2 · TERRENO', 'Registrar insumos usados en el terreno', 'CULTIVO', 'Bitácora'),
    ('EJEMPLO · FASE 3 · TRASPLANTE', 'Seleccionar plántulas sanas', 'CULTIVO', 'Trasplante'),
    ('EJEMPLO · FASE 3 · TRASPLANTE', 'Trasplantar según el marco de siembra', 'CULTIVO', 'Trasplante'),
    ('EJEMPLO · FASE 3 · TRASPLANTE', 'Riego de asiento', 'CULTIVO', 'Riego'),
    ('EJEMPLO · FASE 3 · TRASPLANTE', 'Aplicar enraizador', 'CULTIVO', 'Fertilización y fertirriego'),
    ('EJEMPLO · FASE 3 · TRASPLANTE', 'Reponer plantas perdidas', 'CULTIVO', 'Trasplante'),
    ('EJEMPLO · FASE 4 · VEGETATIVO', 'Tutorar y guiar plantas', 'CULTIVO', 'Tutorado y amarre'),
    ('EJEMPLO · FASE 4 · VEGETATIVO', 'Podar brotes laterales', 'CULTIVO', 'Podas'),
    ('EJEMPLO · FASE 4 · VEGETATIVO', 'Fertirriego de crecimiento', 'CULTIVO', 'Fertilización y fertirriego'),
    ('EJEMPLO · FASE 4 · VEGETATIVO', 'Monitorear mosca blanca y trips', 'CULTIVO', 'Monitoreo de plagas y enfermedades'),
    ('EJEMPLO · FASE 4 · VEGETATIVO', 'Pasar lista y horas del personal de campo', 'CULTIVO', 'Bitácora'),
    ('EJEMPLO · FASE 5 · FLORACIÓN', 'Vibrar racimos para polinizar', 'CULTIVO', 'Manejo de racimos y flores'),
    ('EJEMPLO · FASE 5 · FLORACIÓN', 'Contar flores y cuajado', 'CULTIVO', 'Manejo de racimos y flores'),
    ('EJEMPLO · FASE 5 · FLORACIÓN', 'Fertirriego con calcio y boro', 'CULTIVO', 'Fertilización y fertirriego'),
    ('EJEMPLO · FASE 5 · FLORACIÓN', 'Aplicación preventiva contra tizón', 'CULTIVO', 'Prevención y control'),
    ('EJEMPLO · FASE 5 · FLORACIÓN', 'Revisar ventilación del invernadero', 'CULTIVO', 'Acondicionamiento de estructura'),
    ('EJEMPLO · FASE 6 · FRUCTIFICACIÓN', 'Deshojar la parte baja', 'CULTIVO', 'Podas'),
    ('EJEMPLO · FASE 6 · FRUCTIFICACIÓN', 'Ralear frutos deformes', 'CULTIVO', 'Manejo de racimos y flores'),
    ('EJEMPLO · FASE 6 · FRUCTIFICACIÓN', 'Fertirriego alto en potasio', 'CULTIVO', 'Fertilización y fertirriego'),
    ('EJEMPLO · FASE 6 · FRUCTIFICACIÓN', 'Medir calibre y firmeza del fruto', 'CULTIVO', 'Manejo de racimos y flores'),
    ('EJEMPLO · FASE 6 · FRUCTIFICACIÓN', 'Revisar trampas y anotar plagas', 'CULTIVO', 'Monitoreo de plagas y enfermedades'),
    ('EJEMPLO · FASE 7 · COSECHA', 'Cosechar fruto en su punto', 'CULTIVO', 'Corte'),
    ('EJEMPLO · FASE 7 · COSECHA', 'Clasificar por calibre y color', 'CULTIVO', 'Selección y empaque'),
    ('EJEMPLO · FASE 7 · COSECHA', 'Pesar cajas y anotar el rendimiento', 'CULTIVO', 'Bitácora'),
    ('EJEMPLO · FASE 7 · COSECHA', 'Desinfectar cajas y tijeras', 'CULTIVO', 'Prevención y control'),
    ('EJEMPLO · FASE 7 · COSECHA', 'Confirmar el pedido con el comprador', 'CULTIVO', 'Almacenamiento y transporte'),
    ('EJEMPLO · FASE 8 · POSCOSECHA', 'Lavar y desinfectar el fruto', 'CULTIVO', 'Selección y empaque'),
    ('EJEMPLO · FASE 8 · POSCOSECHA', 'Empacar y etiquetar por lote', 'CULTIVO', 'Selección y empaque'),
    ('EJEMPLO · FASE 8 · POSCOSECHA', 'Ingresar el producto al cuarto frío', 'CULTIVO', 'Almacenamiento y transporte'),
    ('EJEMPLO · FASE 8 · POSCOSECHA', 'Revisar la temperatura del despacho', 'CULTIVO', 'Almacenamiento y transporte'),
    ('EJEMPLO · FASE 8 · POSCOSECHA', 'Completar documentos del envío', 'CULTIVO', 'Bitácora'),
    ('EJEMPLO · FASE 1 · INICIACIÓN', 'Revisar temperatura de la criadora', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 1 · INICIACIÓN', 'Servir alimento de iniciación', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 1 · INICIACIÓN', 'Lavar y llenar bebederos', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 1 · INICIACIÓN', 'Vacunar según el calendario', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 1 · INICIACIÓN', 'Contar mortalidad y retirar aves muertas', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 2 · CRECIMIENTO', 'Servir alimento de crecimiento', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 2 · CRECIMIENTO', 'Pesar una muestra de aves', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 2 · CRECIMIENTO', 'Mover y airear la cama', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 2 · CRECIMIENTO', 'Revisar signos respiratorios', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 2 · CRECIMIENTO', 'Registrar el consumo de alimento', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 3 · DESARROLLO', 'Servir alimento de desarrollo', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 3 · DESARROLLO', 'Medir uniformidad del lote', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 3 · DESARROLLO', 'Revisar el programa de luz', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 3 · DESARROLLO', 'Preparar la mezcla de desarrollo', 'AVÍCOLA', 'Automezcla en granja'),
    ('EJEMPLO · FASE 3 · DESARROLLO', 'Limpiar comederos', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 4 · PREPOSTURA', 'Servir alimento de prepostura', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 4 · PREPOSTURA', 'Preparar y revisar nidos', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 4 · PREPOSTURA', 'Tomar muestra para laboratorio', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 4 · PREPOSTURA', 'Ajustar horas de luz', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 4 · PREPOSTURA', 'Revisar bebederos y caudal', 'AVÍCOLA', 'Cría y recría de ponedoras'),
    ('EJEMPLO · FASE 5 · POSTURA 1', 'Recolectar huevo de la mañana', 'AVÍCOLA', 'Postura en piso'),
    ('EJEMPLO · FASE 5 · POSTURA 1', 'Clasificar huevo por tamaño', 'AVÍCOLA', 'Clasificación y empaque de huevo'),
    ('EJEMPLO · FASE 5 · POSTURA 1', 'Preparar la mezcla de postura', 'AVÍCOLA', 'Automezcla en granja'),
    ('EJEMPLO · FASE 5 · POSTURA 1', 'Recolectar huevo del mediodía', 'AVÍCOLA', 'Postura en piso'),
    ('EJEMPLO · FASE 5 · POSTURA 1', 'Preparar el despacho de huevo', 'AVÍCOLA', 'Clasificación y empaque de huevo'),
    ('EJEMPLO · FASE 6 · POSTURA 2', 'Recolectar huevo de la mañana', 'AVÍCOLA', 'Postura en piso'),
    ('EJEMPLO · FASE 6 · POSTURA 2', 'Pesar y empacar cartones', 'AVÍCOLA', 'Clasificación y empaque de huevo'),
    ('EJEMPLO · FASE 6 · POSTURA 2', 'Revisar ventilación y amoníaco', 'AVÍCOLA', 'Postura en piso'),
    ('EJEMPLO · FASE 6 · POSTURA 2', 'Revisar calidad de la cáscara', 'AVÍCOLA', 'Clasificación y empaque de huevo'),
    ('EJEMPLO · FASE 6 · POSTURA 2', 'Comparar la postura con la curva esperada', 'AVÍCOLA', 'Postura en piso'),
    ('EJEMPLO · FASE 7 · POSTURA 3', 'Recolectar huevo de la mañana', 'AVÍCOLA', 'Postura en piso'),
    ('EJEMPLO · FASE 7 · POSTURA 3', 'Agregar calcio al alimento', 'AVÍCOLA', 'Formulación por etapa'),
    ('EJEMPLO · FASE 7 · POSTURA 3', 'Separar aves de baja postura', 'AVÍCOLA', 'Postura en piso'),
    ('EJEMPLO · FASE 7 · POSTURA 3', 'Separar huevo sucio o quebrado', 'AVÍCOLA', 'Clasificación y empaque de huevo'),
    ('EJEMPLO · FASE 7 · POSTURA 3', 'Planificar el descarte del lote', 'AVÍCOLA', 'Postura en piso')
) v(d, n, neg, tipo) join public.nom_tarea_tipos y on y.localidad_id in (882, 883) and y.negocio = v.neg and y.nombre = v.tipo
where t.localidad_id = y.localidad_id and t.descripcion = v.d and t.nombre = v.n and t.tipo_actividad_id is null;
select count(distinct t.id) tareas, count(*) actividades, count(*) filter (where r.estado = 'REALIZADA') realizadas, count(*) filter (where r.estado = 'NO REALIZADA') no_realizadas, count(*) filter (where r.estado = 'PENDIENTE') sin_marcar
from public.nom_tareas t join public.nom_tarea_registros r on r.tarea_id = t.id where t.localidad_id in (882, 883) and t.descripcion like 'EJEMPLO · %';
