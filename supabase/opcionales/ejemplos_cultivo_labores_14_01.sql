-- Diez labores de campo de EJEMPLO para la empresa 14-01, en los lotes «PRUEBA» del Administración de Cultivos:
-- 5 hechas (con horas, costo e insumos que salen de bodega), 1 omitida y 4 por hacer (atrasada, de hoy y próximas).
-- Las fechas se calculan con el día en que se ejecuta. Si ya están cargadas, no hace nada.
-- Se retiran con quitar_ejemplos_cultivo_tomate_14_01.sql (junto con los demás ejemplos).
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
do $$
declare
  h date := (now() at time zone 'America/Guatemala')::date;
  datos jsonb := '[
    {"l":"PRUEBA-05","t":"LABOR","n":"PONER TUTORES DE REFUERZO EN LOS SURCOS 1 A 4","d":-2,"e":"HECHA","h":6,"i":[["TUTOR",40],["RAFIA",1]],"o":"SE REFORZARON 40 PLANTAS INCLINADAS."},
    {"l":"PRUEBA-04","t":"RIEGO","n":"LAVAR CINTILLAS Y MEDIR LA PRESIÓN DEL RIEGO","d":-1,"e":"HECHA","h":3,"i":[["CONECTOR DE CINTILLA",10]],"o":"PRESIÓN PAREJA EN LOS DOS SECTORES; SE CAMBIARON 10 CONECTORES."},
    {"l":"PRUEBA-03","t":"NUTRICIÓN","n":"REFUERZO DE CALCIO POR EL RIEGO","d":-1,"e":"HECHA","h":2,"i":[["NITRATO DE CALCIO 15.5-0-0 + 26 CAO",8]],"o":"PREVENTIVO CONTRA PUDRICIÓN APICAL."},
    {"l":"PRUEBA-04","t":"REVISIÓN","n":"CAMBIAR TRAMPAS Y CONTAR PLAGAS","d":0,"e":"HECHA","h":2.5,"i":[["TRAMPA AMARILLA",10],["TRAMPA AZUL",10]],"o":"POCA MOSCA BLANCA; SIN TRIPS EN LAS TRAMPAS AZULES."},
    {"l":"PRUEBA-02","t":"COSECHA","n":"CORTE DE REPASO DE FRUTO MADURO","d":-1,"e":"HECHA","h":8,"i":[["CAJA PLÁSTICA DE COSECHA",5]],"o":"REPASO DE LAS CAMAS 1 A 6."},
    {"l":"PRUEBA-06","t":"RIEGO","n":"RIEGO DE AUXILIO POR CALOR","d":-1,"e":"OMITIDA","o":"LLOVIÓ: EL SUELO TENÍA HUMEDAD SUFICIENTE."},
    {"l":"PRUEBA-06","t":"LABOR","n":"REPARAR EL ACOLCHADO QUE LEVANTÓ EL VIENTO","d":-2,"e":"PENDIENTE"},
    {"l":"PRUEBA-03","t":"REVISIÓN","n":"MEDIR PH Y CONDUCTIVIDAD DEL DRENAJE","d":0,"e":"PENDIENTE"},
    {"l":"PRUEBA-02","t":"ENVÍO","n":"PREPARAR TARIMAS PARA EL PRÓXIMO ENVÍO","d":2,"e":"PENDIENTE"},
    {"l":"PRUEBA-08","t":"NUTRICIÓN","n":"FERTILIZACIÓN FOLIAR DE LAS BANDEJAS","d":4,"e":"PENDIENTE"}]';
  x jsonb; y jsonb; lt public.cul_lotes; v bigint; ins jsonb; p bigint; b bigint; n integer := 0;
begin
  if (select count(*) from public.cul_lotes where localidad_id = 882 and codigo in ('PRUEBA-02','PRUEBA-03','PRUEBA-04','PRUEBA-05','PRUEBA-06','PRUEBA-08') and estado = 'ACTIVO') < 6 then
    raise exception 'Faltan los lotes de ejemplo activos: ejecuta antes ejemplos_cultivo_tomate_14_01.sql.'; end if;
  if exists (select 1 from public.cul_labores b join public.cul_lotes l on l.id = b.lote_id where l.localidad_id = 882 and l.codigo like 'PRUEBA-%' and b.nombre in (select z->>'n' from jsonb_array_elements(datos) z)) then
    raise notice 'Las labores de ejemplo ya están cargadas.'; return; end if;
  for x in select * from jsonb_array_elements(datos) loop
    select * into lt from public.cul_lotes where localidad_id = 882 and codigo = x->>'l';
    perform public.cul_labor_agregar(lt.id, jsonb_build_object('nombre', x->>'n', 'tipo', x->>'t', 'etapa', public.cul_etapa_de(lt.id, h), 'fecha', h + (x->>'d')::int, 'responsable', 'CUADRILLA DE PRUEBA'));
    select max(id) into v from public.cul_labores where lote_id = lt.id and nombre = x->>'n';
    if x->>'e' = 'HECHA' then
      ins := '[]';
      for y in select * from jsonb_array_elements(x->'i') loop
        -- La bodega con más existencia de ese producto.
        select i.id, m.bodega_id into p, b from public.cul_insumos i join public.cul_inventario_mov m on m.insumo_id = i.id and m.estado = 'VIGENTE'
          where i.localidad_id = 882 and i.nombre = y->>0 group by 1, 2 order by sum(m.cantidad) desc limit 1;
        if p is null then raise exception 'No hay existencia de %.', y->>0; end if;
        ins := ins || jsonb_build_object('producto_id', p, 'bodega_id', b, 'cantidad', y->1);
      end loop;
      perform public.cul_labor_hacer(v, jsonb_build_object('fecha', h + (x->>'d')::int, 'responsable', 'CUADRILLA DE PRUEBA', 'horas', x->'h', 'costo_hora', 14, 'observaciones', 'DATO DE EJEMPLO. ' || (x->>'o'), 'insumos', ins));
    elsif x->>'e' = 'OMITIDA' then perform public.cul_labor_omitir(v, 'DATO DE EJEMPLO. ' || (x->>'o'));
    end if;
    n := n + 1;
  end loop;
  raise notice 'Se cargaron % labores de ejemplo.', n;
end $$;
commit;
