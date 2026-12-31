-- 784. Registrar actividades (Cultivo › Cosecha y finanzas › Cosecha y envío).
--   · Muestra las actividades asignadas entre una fecha inicial y una final, para registrar lo que se hizo con los valores que pide cada una.
--   · Unos valores son de la actividad completa (riego: agua, pH) y otros de cada persona (podas: plantas podadas), además de su horario.
--   · Las horas usan el mismo registro del Kardex de actividades (779): pasan solas a la nómina de producción y no se duplican.
-- Necesita el 779 y el 783. Se puede ejecutar varias veces: no borra datos ni cambia los valores que ya tenga un tipo de actividad.

-- ---------- 1. Columnas ----------
alter table public.nom_tarea_tipos add column if not exists campos jsonb;
alter table public.nom_asignaciones add column if not exists valores jsonb not null default '{}', add column if not exists valores_por text, add column if not exists valores_en timestamptz;
alter table public.nom_asignacion_empleados add column if not exists valores jsonb not null default '{}';
comment on column public.nom_tarea_tipos.campos is 'Valores que se registran al hacer la actividad: c código, n nombre, t tipo (num, ent, txt, op, si), u unidad, max máximo, o opciones, p de cada persona.';

-- ---------- 2. Valores de cada actividad ----------
create or replace function public.nom_act_campos_base(p_negocio text, p_nombre text) returns jsonb language sql immutable set search_path to '' as $$
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('c', x[1], 'n', x[2], 't', x[3], 'u', nullif(x[4], ''), 'max', case when x[3] in ('num', 'ent') then nullif(x[5], '')::numeric end, 'o', case when x[3] = 'op' then to_jsonb(string_to_array(x[5], ',')) end, 'p', case when x[6] = 'p' then true end)) order by n)
  from (select string_to_array(z, '|') x, n from regexp_split_to_table(coalesce((select v.campos from (values
    ('CULTIVO', 'Selección de variedad y sistema', 'variedad|Variedad elegida|txt;sistema|Sistema de cultivo|op||Campo abierto,Macrotúnel,Invernadero;densidad|Densidad|num|plantas/m²|50;germinacion|Germinación esperada|num|%|100'),
    ('CULTIVO', 'Análisis y corrección de suelo', 'ph|pH del suelo|num||14;ce|Conductividad eléctrica|num|dS/m|50;textura|Textura|op||Arenosa,Franca,Limosa,Arcillosa;enmienda|Enmienda aplicada|txt;dosis|Cantidad de enmienda|num|kg;muestras|Muestras tomadas|ent|muestras||p'),
    ('CULTIVO', 'Labranza y encamado', 'acolchado|Acolchado colocado|si;cinta|Cinta de goteo colocada|num|m;camas|Camas formadas|ent|camas||p;metros|Metros trabajados|num|m||p'),
    ('CULTIVO', 'Acondicionamiento de estructura', 'producto|Desinfectante usado|txt;plastico|Plástico revisado|si;mallas|Mallas reparadas|ent|mallas||p;area|Área trabajada|num|m²||p'),
    ('CULTIVO', 'Plántula en bandeja o pilón', 'sustrato|Sustrato|txt;germinacion|Germinación|num|%|100;bandejas|Bandejas sembradas|ent|bandejas||p;semillas|Semillas sembradas|ent|semillas||p'),
    ('CULTIVO', 'Trasplante', 'distancia|Distancia entre plantas|num|cm|500;riego|Riego después del trasplante|si;plantas|Plantas trasplantadas|ent|plantas||p;repuestas|Plantas repuestas|ent|plantas||p'),
    ('CULTIVO', 'Tutorado y amarre', 'material|Material usado|op||Estaca,Hilaza,Tutor,Gancho,Anillo;altura|Altura del amarre|num|cm|1000;plantas|Plantas amarradas|ent|plantas||p;camas|Camas terminadas|ent|camas||p'),
    ('CULTIVO', 'Podas', 'poda|Tipo de poda|op||Brotes,Formación,Deshoje,Despunte,Raleo;ejes|Ejes por planta|ent|ejes|10;desinfeccion|Herramienta desinfectada|si;plantas|Plantas podadas|ent|plantas||p;residuo|Residuo retirado|num|kg||p'),
    ('CULTIVO', 'Control de malezas', 'metodo|Método|op||Manual,Mecánico,Herbicida;nivel|Maleza encontrada|op||Baja,Media,Alta;area|Área limpia|num|m²||p'),
    ('CULTIVO', 'Manejo de racimos y flores', 'polinizacion|Polinización|op||Vibrador,Abejorros,Manual,Ninguna;frutos|Frutos por racimo|ent|frutos|100;plantas|Plantas trabajadas|ent|plantas||p;racimos|Racimos raleados|ent|racimos||p'),
    ('CULTIVO', 'Riego', 'minutos|Duración del riego|num|min|1440;litros|Agua aplicada|num|L;ph|pH del agua|num||14;ce|Conductividad eléctrica|num|dS/m|50;drenaje|Drenaje|num|%|100;humedad|Humedad del suelo|num|%|100'),
    ('CULTIVO', 'Fertilización y fertirriego', 'producto|Fertilizante aplicado|txt;dosis|Cantidad aplicada|num|kg;litros|Agua de la mezcla|num|L;ph|pH de la solución|num||14;ce|Conductividad eléctrica|num|dS/m|50;etapa|Forma de aplicación|op||Fertirriego,Al suelo,Foliar'),
    ('CULTIVO', 'Monitoreo de plagas y enfermedades', 'plaga|Plaga o enfermedad|txt;nivel|Nivel encontrado|op||Sin presencia,Bajo,Medio,Alto;trampas|Trampas revisadas|ent|trampas;revisadas|Plantas revisadas|ent|plantas||p;afectadas|Plantas afectadas|ent|plantas||p'),
    ('CULTIVO', 'Prevención y control', 'medida|Medida aplicada|op||Cultural,Trampas,Exclusión,Biológica,Química;producto|Producto aplicado|txt;dosis|Dosis|txt;litros|Mezcla aplicada|num|L;carencia|Días de carencia|ent|días|365;proteccion|Equipo de protección usado|si;area|Área tratada|num|m²||p'),
    ('CULTIVO', 'Corte', 'madurez|Madurez del fruto|op||Verde,Pintón,Rosado,Rojo;temperatura|Temperatura al corte|num|°C|60;cajas|Cajas cortadas|ent|cajas||p;kilos|Fruta cortada|num|kg||p;rechazo|Fruta rechazada|num|kg||p'),
    ('CULTIVO', 'Selección y empaque', 'calibre|Calibre principal|op||Grande,Mediano,Pequeño,Mixto;limpieza|Mesa y cajas desinfectadas|si;cajas|Cajas empacadas|ent|cajas||p;kilos|Fruta empacada|num|kg||p;rechazo|Fruta rechazada|num|kg||p'),
    ('CULTIVO', 'Almacenamiento y transporte', 'destino|Destino|txt;temperatura|Temperatura|num|°C|60;humedad|Humedad relativa|num|%|100;salida|Hora de salida del envío|txt;cajas|Cajas trasladadas|ent|cajas||p'),
    ('CULTIVO', 'Limpieza de residuos', 'destino|Destino del residuo|op||Compost,Fosa,Entierro,Retiro externo;desinfeccion|Área desinfectada|si;sacos|Sacos retirados|ent|sacos||p;kilos|Residuo retirado|num|kg||p'),
    ('CULTIVO', 'Bitácora', 'registros|Registros revisados|ent|registros;hallazgo|Resultado de la revisión|txt;accion|Acción para el próximo ciclo|txt')
  ) as v(negocio, nombre, campos) where v.negocio = upper(p_negocio) and upper(v.nombre) = upper(btrim(p_nombre))),
    'avance|Avance de la actividad|num|%|100;resultado|Resultado|txt;cantidad|Cantidad realizada|num|||p'), ';') with ordinality as s(z, n)) y;
$$;
create or replace function public.nom_act_campos_alta() returns trigger language plpgsql set search_path to '' as $$
begin if new.campos is null and new.negocio = 'CULTIVO' then new.campos := public.nom_act_campos_base(new.negocio, new.nombre); end if; return new; end $$;
drop trigger if exists nom_tarea_tipos_campos on public.nom_tarea_tipos;
create trigger nom_tarea_tipos_campos before insert on public.nom_tarea_tipos for each row execute function public.nom_act_campos_alta();
update public.nom_tarea_tipos set campos = public.nom_act_campos_base(negocio, nombre) where campos is null and negocio = 'CULTIVO';

-- Revisa los valores que llegan contra los que pide la actividad y devuelve solo los que traen dato.
create or replace function public.nom_act_valores_int(p_campos jsonb, p_persona boolean, p jsonb) returns jsonb language plpgsql immutable set search_path to '' as $$
declare c jsonb; r jsonb := '{}'; v text; n numeric;
begin
  for c in select x from jsonb_array_elements(p_campos) x where coalesce((x->>'p')::boolean, false) = p_persona loop
    v := nullif(btrim(coalesce(p->>(c->>'c'), '')), ''); if v is null then continue; end if;
    if c->>'t' in ('num', 'ent') then
      if v !~ '^\d{1,9}(\.\d{1,4})?$' then raise exception 'Revisa «%»: debe ser un número, sin signo negativo.', c->>'n'; end if; n := v::numeric;
      if c->>'t' = 'ent' and n <> trunc(n) then raise exception 'Revisa «%»: debe ser un número entero.', c->>'n'; end if;
      if n > (c->>'max')::numeric then raise exception 'Revisa «%»: el máximo es %.', c->>'n', c->>'max'; end if;
      r := r || jsonb_build_object(c->>'c', n);
    elsif c->>'t' = 'si' then if v not in ('SI', 'NO') then raise exception 'Revisa «%».', c->>'n'; end if; r := r || jsonb_build_object(c->>'c', v);
    elsif c->>'t' = 'op' then if not (c->'o') ? v then raise exception 'Elige una opción de la lista en «%».', c->>'n'; end if; r := r || jsonb_build_object(c->>'c', v);
    else r := r || jsonb_build_object(c->>'c', left(v, 200)); end if;
  end loop; return r;
end $$;

-- ---------- 3. Leer y registrar ----------
create or replace function public.nom_act_lista(p_loc bigint, p_desde date, p_hasta date, p_negocio text default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r jsonb := public.nom_asig_kardex(p_loc, p_desde, p_hasta, p_negocio);
begin
  return r || jsonb_build_object(
    'campos', coalesce((select jsonb_object_agg(id, coalesce(campos, public.nom_act_campos_base(negocio, nombre))) from public.nom_tarea_tipos where localidad_id = p_loc and (p_negocio is null or negocio = p_negocio)), '{}'),
    'val', coalesce((select jsonb_object_agg(id, jsonb_build_object('v', valores, 'por', valores_por, 'en', valores_en)) from public.nom_asignaciones where localidad_id = p_loc and fecha between p_desde and p_hasta and valores_en is not null), '{}'),
    'val_emp', coalesce((select jsonb_object_agg(id, valores) from public.nom_asignacion_empleados where localidad_id = p_loc and fecha between p_desde and p_hasta and valores <> '{}'), '{}'),
    'mios', coalesce((select jsonb_agg(y.id) from public.nom_asignacion_empleados y join public.nom_empleados e on e.id = y.empleado_id where y.localidad_id = p_loc and y.fecha between p_desde and p_hasta and e.perfil_id = (select auth.uid())), '[]'));
end $$;

-- p: { valores: {…}, empleados: [{ id, inicio, fin, no, observacion, valores: {…} }] }. Todo o nada.
-- Quien administra la producción registra a todos; cada persona, con su usuario, solo los valores de lo suyo (sus horas las marca en «Mis actividades»).
create or replace function public.nom_act_registrar(p_id bigint, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a public.nom_asignaciones; x public.nom_asignacion_empleados; e jsonb; v_c jsonb; v jsonb; v_puede boolean; v_ini time; v_fin time; v_obs text; v_no boolean; v_mio boolean; n integer := 0; v_quien text := public.dr_geo_usuario();
begin
  select * into a from public.nom_asignaciones where id = p_id for update; if a.id is null then raise exception 'La actividad ya no está en la lista. Actualiza la pantalla.'; end if;
  perform public.nom_asig_lee_int(a.localidad_id); v_puede := public.nom_asig_puede(a.organizacion_id, a.negocio);
  if not v_puede and not exists (select 1 from public.nom_asignacion_empleados y join public.nom_empleados m on m.id = y.empleado_id where y.asignacion_id = a.id and m.perfil_id = (select auth.uid())) then raise exception 'No tienes permiso para registrar esta actividad.'; end if;
  if a.estado <> 'VIGENTE' then raise exception 'La asignación % está anulada.', a.numero; end if;
  if a.fecha > (now() at time zone 'America/Guatemala')::date then raise exception 'La actividad es para el %: todavía no se puede registrar.', to_char(a.fecha, 'DD/MM/YYYY'); end if;
  select coalesce(campos, public.nom_act_campos_base(negocio, nombre)) into v_c from public.nom_tarea_tipos where id = a.tipo_id;
  if p ? 'valores' then
    v := public.nom_act_valores_int(v_c, false, p->'valores');
    if v is distinct from a.valores then update public.nom_asignaciones set valores = v, valores_por = v_quien, valores_en = now() where id = a.id; end if;
  end if;
  for e in select z from jsonb_array_elements(coalesce(p->'empleados', '[]')) z order by (z->>'inicio') nulls last loop
    select * into x from public.nom_asignacion_empleados where id = (e->>'id')::bigint and asignacion_id = a.id for update; if x.id is null then raise exception 'Una persona ya no está en la actividad. Actualiza la pantalla.'; end if;
    v_mio := exists (select 1 from public.nom_empleados m where m.id = x.empleado_id and m.perfil_id = (select auth.uid())); if not v_puede and not v_mio then raise exception 'Solo puedes registrar tus propias actividades.'; end if;
    if v_puede then
      v_ini := nullif(e->>'inicio', '')::time; v_fin := nullif(e->>'fin', '')::time; v_no := coalesce((e->>'no')::boolean, false); v_obs := coalesce(e->>'observacion', x.observacion, '');
      if v_no then
        if x.estado <> 'NO REALIZADA' or btrim(v_obs) <> coalesce(x.observacion, '') then perform public.nom_asig_marcar_int(x.id, 'NO REALIZADA', null, null, v_obs, 'REGISTRO', v_quien); end if;
      elsif v_ini is null then
        if v_fin is not null or x.estado in ('EN PROCESO', 'TERMINADA') then raise exception 'Escribe la hora de inicio de cada persona.'; end if;
        if x.estado = 'NO REALIZADA' then perform public.nom_asig_marcar_int(x.id, 'DESHACER', null, null, v_obs, 'REGISTRO', v_quien);
        elsif btrim(v_obs) <> coalesce(x.observacion, '') then perform public.nom_asig_marcar_int(x.id, 'NOTA', null, null, v_obs, 'REGISTRO', v_quien); end if;
      elsif x.estado = 'NO REALIZADA' or v_ini is distinct from date_trunc('minute', x.hora_inicio::interval)::time or v_fin is distinct from date_trunc('minute', x.hora_fin::interval)::time then perform public.nom_asig_marcar_int(x.id, 'EDITAR', v_ini, v_fin, v_obs, 'REGISTRO', v_quien);
      elsif btrim(v_obs) <> coalesce(x.observacion, '') then perform public.nom_asig_marcar_int(x.id, 'NOTA', null, null, v_obs, 'REGISTRO', v_quien); end if;
    else v_no := x.estado = 'NO REALIZADA'; end if;
    v := case when v_no then '{}'::jsonb else public.nom_act_valores_int(v_c, true, e->'valores') end;
    if v is distinct from x.valores then
      update public.nom_asignacion_empleados set valores = v, historia = case when jsonb_array_length(historia) >= 60 then historia - 0 else historia end || jsonb_build_object('en', clock_timestamp(), 'por', v_quien, 'origen', 'REGISTRO', 'accion', 'VALORES', 'valores', v) where id = x.id;
    end if; n := n + 1;
  end loop;
  return jsonb_build_object('empleados', n, 'notas', coalesce((select jsonb_agg(distinct nota_jornada) from public.nom_asignacion_empleados where asignacion_id = a.id and nota_jornada is not null), '[]'));
end $$;

do $$
declare f text;
begin
  foreach f in array array['nom_act_campos_base(text,text)', 'nom_act_campos_alta()', 'nom_act_valores_int(jsonb,boolean,jsonb)', 'nom_act_lista(bigint,date,date,text)', 'nom_act_registrar(bigint,jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if f like 'nom_act_lista%' or f like 'nom_act_registrar%' or f like 'nom_act_campos_%' then execute format('grant execute on function public.%s to authenticated', f); end if;
  end loop;
end $$;

-- ---------- 4. Menú y permisos ----------
do $$
declare v public.opciones_sistema; v_id bigint;
begin
  if exists (select 1 from public.opciones_sistema where clave = 'cul-registrar-actividades') then return; end if;
  select * into v from public.opciones_sistema where clave = 'cul-cosecha' limit 1; if v.id is null then return; end if;
  update public.opciones_sistema set orden = orden + 1 where orden >= v.orden;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v.modulo_id, v.grupo, v.subgrupo, 'cul-registrar-actividades', 'Registrar actividades', v.orden) returning id into v_id;
  insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir) select r.rol_id, v_id, r.ver, r.crear, r.modificar, r.anular, r.imprimir from public.rol_accesos r where r.opcion_id = v.id
    on conflict (rol_id, opcion_id) do update set ver = excluded.ver, crear = excluded.crear, modificar = excluded.modificar, anular = excluded.anular, imprimir = excluded.imprimir;
  insert into public.usuario_accesos (rol_usuario_id, opcion_id, ver, crear, modificar, anular, imprimir) select r.rol_usuario_id, v_id, r.ver, r.crear, r.modificar, r.anular, r.imprimir from public.usuario_accesos r where r.opcion_id = v.id
    on conflict (rol_usuario_id, opcion_id) do update set ver = excluded.ver, crear = excluded.crear, modificar = excluded.modificar, anular = excluded.anular, imprimir = excluded.imprimir;
end $$;
notify pgrst, 'reload schema';
select 'Registrar actividades instalado: ' || count(*) || ' tipos de actividad con sus valores.' as resultado from public.nom_tarea_tipos where campos is not null;
