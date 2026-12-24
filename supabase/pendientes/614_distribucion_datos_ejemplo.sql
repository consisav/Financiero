-- 614 · Distribución y Rutas: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1).
-- Todo queda marcado con DEMO y se quita con el script 615.
--   Catálogos: 5 zonas, 5 vehículos (con su bodega móvil), 5 pilotos y 25 puntos de entrega con su ubicación (5 por ruta).
--   Registros: 5 rutas con su recorrido; 5 viajes planificados (pasado mañana), 5 en carga (mañana) y 5 en ruta (hoy).
--   Procesos: 5 viajes cerrados (los 5 días anteriores, uno por ruta) y los 5 en ruta de hoy listos para cerrar.
--   GPS: el recorrido por calles de cada piloto desde el despacho en la bodega, en los 10 viajes despachados.
--   Inventario: 5 productos DEMO con existencia en la bodega «DEMO · BODEGA DE RUTAS»; no usa productos, clientes ni bodegas reales.
-- Se puede ejecutar de nuevo: borra lo DEMO y lo vuelve a crear con las fechas del día (los viajes en ruta quedan «en vivo»).
set lock_timeout = '20s';

-- Opción del reporte nuevo (igual que el script 613).
do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'DYR' limit 1;
  if v_mod is null or exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'dr-rep-gps') then return; end if;
  select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'reportes', 'Reportes', 'dr-rep-gps', 'Recorrido GPS por rutero', v_orden);
end $$;

-- Documento de inventario ya operado, con su movimiento en el kardex. Solo existe durante esta ejecución.
create or replace function pg_temp.demo_doc(p_loc bigint, p_tipo text, p_bod bigint, p_dest bigint, p_mot bigint, p_dir text, p_desc text, p_fecha timestamptz, p_lineas jsonb) returns bigint
language plpgsql as $f$
declare v_doc bigint; v_org bigint; v_dia date;
begin
  if coalesce(jsonb_array_length(p_lineas), 0) = 0 then return null; end if;
  perform set_config('fin.docinv', '', true);
  insert into public.documentos_inventario (localidad_id, tipo, numero, bodega_id, bodega_destino_id, motivo_id, direccion, descripcion, fecha, valor_total)
  values (p_loc, p_tipo, 0, p_bod, p_dest, p_mot, p_dir, p_desc, p_fecha, (select round(sum((x->>'c')::numeric * (x->>'q')::numeric), 2) from jsonb_array_elements(p_lineas) x))
  returning id, organizacion_id into v_doc, v_org;
  insert into public.documento_inventario_lineas (documento_id, linea, producto_id, cantidad, costo_unitario)
  select v_doc, n, (x->>'p')::bigint, (x->>'q')::numeric, (x->>'c')::numeric from jsonb_array_elements(p_lineas) with ordinality as t(x, n);
  -- Si el inventario ya está cerrado a esa fecha, el movimiento va al día siguiente del cierre.
  v_dia := greatest((p_fecha at time zone 'America/Guatemala')::date, (select max(fecha_cierre) + 1 from public.cierres_inventario where localidad_id = p_loc and estado = 'CERRADO'));
  insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, usuario, documento_linea_id)
  select v_org, p_loc, l.producto_id, b.bod, v_dia, b.signo * l.cantidad, l.costo_unitario, case when p_tipo = 'TRASLADO' then 'TRASLADO' else 'AJUSTE' end, 'SISTEMA', l.id
  from public.documento_inventario_lineas l
  cross join lateral (select p_bod as bod, case when p_tipo = 'TRASLADO' or p_dir = 'DISMINUIR' then -1 else 1 end as signo union all select p_dest, 1 where p_tipo = 'TRASLADO') b
  where l.documento_id = v_doc;
  perform set_config('fin.docinv', 'si', true);
  update public.documentos_inventario set estado = 'OPERADO', operado_por = 'SISTEMA', operado_en = p_fecha where id = v_doc;
  perform set_config('fin.docinv', '', true);
  return v_doc;
end;
$f$;

do $demo$
declare
  v_loc bigint; v_org bigint; v_docs bigint[]; v_bods bigint[]; v_dep bigint; v_mun bigint; v_bod bigint; v_mot bigint; v_ent bigint; v_zona bigint; v_veh bigint; v_bveh bigint; v_pil bigint; v_ruta bigint; v_viaje bigint; v_par bigint;
  v_prod bigint[] := '{}'; v_id bigint; v_hoy date := (now() at time zone 'America/Guatemala')::date; v_fecha date; v_salida timestamptz; v_hasta numeric; v_lleg numeric; v_est text; v_mtv text; v_pago text; v_cobro numeric; v_efe numeric; v_dif numeric; v_km numeric; v_gal numeric;
  r jsonb; p jsonb; g jsonb; i integer; k integer; n integer; m integer; v_cant numeric; v_entr numeric; v_tipo text; v_lin jsonb; v_doc bigint; v_dev bigint; v_sal bigint;
  -- Productos: código, nombre, costo, precio.
  c_prod constant jsonb := '[["DEMO-P1","AGUA PURA 500 ML X 24",28,36],["DEMO-P2","JUGO DE NARANJA 1 L X 12",96,120],["DEMO-P3","GALLETA SURTIDA CAJA X 12",45,60],["DEMO-P4","CAFÉ MOLIDO 400 G",32,42.5],["DEMO-P5","PAPEL HIGIÉNICO X 12 ROLLOS",38,49]]';
  c_veh constant jsonb := '[["C101DMO","CAMIÓN","HINO","300","DIÉSEL",3500,18,24],["C102DMO","PANEL","HYUNDAI","H100","DIÉSEL",1200,7,38],["C103DMO","CAMIÓN","ISUZU","NPR","DIÉSEL",4500,22,22],["C104DMO","PICKUP","TOYOTA","HILUX","DIÉSEL",1000,3,42],["C105DMO","FURGÓN","MITSUBISHI","CANTER","DIÉSEL",3800,20,23]]';
  -- Resultado de las 5 paradas de cada viaje cerrado y diferencia de caja del rutero.
  c_res constant jsonb := '[["E","E","P","E","E"],["E","R","E","E","E"],["E","E","E","E","E"],["E","N","E","P","E"],["E","E","E","R","E"]]';
  c_dif constant numeric[] := array[0, -25, 0, 5, 0];
  -- Minutos que lleva cada viaje en ruta de hoy: cada piloto va en un punto distinto de su recorrido.
  c_avance constant numeric[] := array[58, 95, 70, 84, 128];
  c_rutas constant jsonb := '
[
{"n":1,"zona":"CENTRO HISTÓRICO","zonas":"1, 2, 3","muni":"Guatemala","color":"#2f6fd6","piloto":"CARLOS PÉREZ","km":23.9,"min":108,"paradas":[{"nombre":"FARMACIA SAN JOSÉ","zona":"1","lat":14.629076,"lng":-90.509489,"min":21},{"nombre":"TIENDA EL PARQUE","zona":"1","lat":14.640951,"lng":-90.513136,"min":36.2},{"nombre":"MINISÚPER LA AMISTAD","zona":"1","lat":14.645824,"lng":-90.506028,"min":50},{"nombre":"ABARROTERÍA EL HIPÓDROMO","zona":"2","lat":14.65292,"lng":-90.513502,"min":63.7},{"nombre":"CAFETERÍA LA ESQUINA","zona":"1","lat":14.633499,"lng":-90.5185,"min":80.6}],"gps":[[0,14.58492,-90.54803,0],[1.3,14.58397,-90.54608,29],[2.6,14.58802,-90.54522,32],[3.9,14.5925,-90.54467,26],[5.3,14.59708,-90.5432,21],[6.6,14.60159,-90.54044,30],[7.9,14.6037,-90.53723,32],[9.2,14.60602,-90.53177,23],[10.5,14.60845,-90.52892,24],[11.8,14.61267,-90.52595,32],[13.2,14.61393,-90.52161,30],[14.5,14.61304,-90.51707,20],[15.8,14.61506,-90.51375,27],[17.1,14.61922,-90.51269,32],[18.4,14.62442,-90.51156,28],[19.7,14.62839,-90.51037,18],[21,14.62908,-90.50949,0],[30,14.62908,-90.50949,0],[32.3,14.63281,-90.50937,16],[33.6,14.63665,-90.51005,25],[34.9,14.63791,-90.51303,27],[36.2,14.64095,-90.51314,0],[45.2,14.64095,-90.51314,0],[47.5,14.64434,-90.51214,22],[48.7,14.64518,-90.50904,18],[50,14.64582,-90.50603,0],[59,14.64582,-90.50603,0],[61.2,14.64651,-90.51088,32],[62.5,14.65096,-90.51118,24],[63.7,14.65292,-90.5135,0],[72.7,14.65292,-90.5135,0],[74.9,14.65101,-90.51675,28],[76,14.64788,-90.51743,28],[77.2,14.64405,-90.51798,20],[78.3,14.6397,-90.51861,22],[79.4,14.63563,-90.51919,29],[80.6,14.6335,-90.5185,0],[89.6,14.6335,-90.5185,0],[91.8,14.63103,-90.51722,26],[93.1,14.6292,-90.52148,35],[94.3,14.62447,-90.5223,34],[95.5,14.62065,-90.5264,23],[96.8,14.61699,-90.52991,29],[98,14.61414,-90.53401,36],[99.3,14.611,-90.53352,31],[100.5,14.60768,-90.53482,19],[101.7,14.60361,-90.53858,32],[103,14.60026,-90.54172,36],[104.2,14.59599,-90.54388,29],[105.4,14.59052,-90.54502,23],[106.7,14.58646,-90.54553,34],[107.9,14.58492,-90.54803,0]]},
{"n":2,"zona":"ZONAS 10, 14 Y 15","zonas":"10, 13, 14, 15","muni":"Guatemala","color":"#1f9d74","piloto":"LUIS HERNÁNDEZ","km":32.7,"min":129,"paradas":[{"nombre":"MINISÚPER VISTA HERMOSA","zona":"15","lat":14.607016,"lng":-90.489748,"min":25.8},{"nombre":"RESTAURANTE LA TERRAZA","zona":"10","lat":14.60098,"lng":-90.513379,"min":52.1},{"nombre":"HOTEL LOS ALMENDROS","zona":"10","lat":14.595345,"lng":-90.506622,"min":64.9},{"nombre":"OFICINAS EL OBELISCO","zona":"14","lat":14.578836,"lng":-90.512113,"min":82.3},{"nombre":"CAFÉ LAS AMÉRICAS","zona":"13","lat":14.586116,"lng":-90.516694,"min":103.1}],"gps":[[0,14.58492,-90.54803,0],[1.6,14.58434,-90.5457,21],[3.2,14.59033,-90.54493,28],[4.8,14.59674,-90.54334,34],[6.4,14.6021,-90.53998,29],[8.1,14.60495,-90.53589,19],[9.7,14.60712,-90.52988,30],[11.3,14.61267,-90.52595,33],[12.9,14.61375,-90.52065,26],[14.5,14.61264,-90.51454,23],[16.1,14.61187,-90.50821,32],[17.7,14.60881,-90.50278,32],[19.3,14.6029,-90.5007,23],[20.9,14.59797,-90.49735,26],[22.6,14.6028,-90.49597,33],[24.2,14.60867,-90.49442,31],[25.8,14.60702,-90.48975,0],[34.8,14.60702,-90.48975,0],[36.9,14.60929,-90.49242,30],[38.1,14.60661,-90.49536,19],[39.3,14.60245,-90.49661,30],[40.5,14.59804,-90.49618,34],[41.6,14.60098,-90.4991,28],[42.8,14.60539,-90.50123,21],[44,14.60932,-90.50302,32],[45.1,14.61224,-90.50612,33],[46.3,14.61505,-90.50559,25],[47.5,14.61449,-90.50925,25],[48.6,14.61193,-90.51034,33],[49.8,14.60745,-90.51035,32],[51,14.60337,-90.51139,21],[52.1,14.60098,-90.51338,0],[61.1,14.60098,-90.51338,0],[63.1,14.60007,-90.51029,31],[64,14.59817,-90.50788,26],[64.9,14.59535,-90.50662,0],[73.9,14.59535,-90.50662,0],[76.2,14.59138,-90.50836,23],[77.4,14.5891,-90.50784,26],[78.6,14.58631,-90.50748,21],[79.9,14.58317,-90.5085,16],[81.1,14.57985,-90.50977,24],[82.3,14.57884,-90.51211,0],[91.3,14.57884,-90.51211,0],[93.5,14.57982,-90.50988,15],[94.7,14.58312,-90.50853,23],[95.9,14.58631,-90.50748,25],[97.1,14.58972,-90.50707,19],[98.3,14.59077,-90.50964,17],[99.5,14.59021,-90.51221,24],[100.7,14.58761,-90.51415,24],[101.9,14.5849,-90.51584,17],[103.1,14.58612,-90.51669,0],[112.1,14.58612,-90.51669,0],[114.3,14.58817,-90.5198,29],[115.6,14.5933,-90.51778,24],[116.8,14.59584,-90.52045,34],[118.1,14.59898,-90.52432,35],[119.3,14.60287,-90.52781,26],[120.6,14.59911,-90.53072,27],[121.8,14.60317,-90.53384,36],[123,14.6043,-90.53793,34],[124.3,14.60056,-90.54143,22],[125.5,14.59686,-90.54344,30],[126.8,14.59052,-90.54502,36],[128,14.58646,-90.54553,31],[129.3,14.58492,-90.54803,0]]},
{"n":3,"zona":"MIXCO Y CALZADA ROOSEVELT","zonas":"7, 11, MIXCO","muni":"Mixco","color":"#e07b39","piloto":"MARIO LÓPEZ","km":34.1,"min":129,"paradas":[{"nombre":"CLÍNICA LAS MAJADAS","zona":"11","lat":14.621171,"lng":-90.55252,"min":14.7},{"nombre":"SUPERMERCADO KAMINAL","zona":"7","lat":14.633011,"lng":-90.547634,"min":31.7},{"nombre":"PANADERÍA EL NARANJO","zona":"4","lat":14.644119,"lng":-90.579902,"min":53.3},{"nombre":"TIENDA EL CALVARIO","zona":"1","lat":14.632959,"lng":-90.606566,"min":75.1},{"nombre":"ABARROTERÍA SAN CRISTÓBAL","zona":"8","lat":14.600231,"lng":-90.589752,"min":97.8}],"gps":[[0,14.58492,-90.54803,0],[1.2,14.58416,-90.5474,30],[2.4,14.58689,-90.54537,22],[3.7,14.5913,-90.54482,24],[4.9,14.5955,-90.54408,31],[6.1,14.60038,-90.54152,29],[7.3,14.60363,-90.53995,18],[8.6,14.60633,-90.54333,27],[9.8,14.60829,-90.54739,32],[11,14.61061,-90.55132,27],[12.2,14.61332,-90.55423,19],[13.5,14.61815,-90.55463,29],[14.7,14.62117,-90.55252,0],[23.7,14.62117,-90.55252,0],[25.8,14.62239,-90.55034,37],[27,14.6249,-90.55501,35],[28.2,14.6281,-90.55582,23],[29.3,14.63578,-90.55194,31],[30.5,14.63612,-90.55073,37],[31.7,14.63301,-90.54763,0],[40.7,14.63301,-90.54763,0],[42.8,14.63258,-90.55084,27],[44,14.62892,-90.55314,34],[45.1,14.62963,-90.55609,31],[46.3,14.63341,-90.55922,20],[47.5,14.63656,-90.56233,30],[48.6,14.63975,-90.56579,34],[49.8,14.64209,-90.57045,29],[50.9,14.64409,-90.57427,21],[52.1,14.64619,-90.57841,32],[53.3,14.64412,-90.5799,0],[62.3,14.64412,-90.5799,0],[64.4,14.64443,-90.58111,21],[65.6,14.64108,-90.58387,28],[66.8,14.63742,-90.58689,34],[68,14.63508,-90.5906,29],[69.2,14.63506,-90.59519,19],[70.4,14.63385,-90.59935,30],[71.6,14.63127,-90.60076,33],[72.7,14.62898,-90.60057,26],[73.9,14.62993,-90.60586,22],[75.1,14.63296,-90.60657,0],[84.1,14.63296,-90.60657,0],[86.3,14.63009,-90.60662,29],[87.4,14.62604,-90.60713,18],[88.6,14.62284,-90.60464,29],[89.7,14.61865,-90.60566,33],[90.9,14.6147,-90.60545,27],[92,14.61366,-90.60155,20],[93.2,14.61191,-90.59724,31],[94.3,14.60813,-90.59697,32],[95.5,14.60478,-90.59469,24],[96.7,14.60109,-90.59177,24],[97.8,14.60023,-90.58975,0],[106.8,14.60023,-90.58975,0],[109.1,14.59708,-90.58728,35],[110.4,14.59255,-90.58629,30],[111.7,14.59327,-90.58194,20],[113.1,14.59594,-90.5788,31],[114.4,14.59089,-90.5767,34],[115.7,14.59208,-90.57411,27],[117,14.59506,-90.57011,23],[118.3,14.59293,-90.56549,33],[119.6,14.59675,-90.56267,33],[120.9,14.59948,-90.5594,24],[122.2,14.59669,-90.55476,27],[123.5,14.59323,-90.55065,34],[124.8,14.59612,-90.54683,31],[126.2,14.59198,-90.54483,20],[127.5,14.58646,-90.54553,30],[128.8,14.58492,-90.54803,0]]},
{"n":4,"zona":"VILLA NUEVA Y PETAPA","zonas":"VILLA NUEVA, PETAPA","muni":"Villa Nueva","color":"#8e44ad","piloto":"JORGE RAMÍREZ","km":38.6,"min":133,"paradas":[{"nombre":"COLEGIO LOS ÁLAMOS","zona":"12","lat":14.554086,"lng":-90.555922,"min":9.6},{"nombre":"ABARROTERÍA PETAPA","zona":"1","lat":14.501519,"lng":-90.559985,"min":32.7},{"nombre":"TIENDA CENTRAL VILLA NUEVA","zona":"1","lat":14.526889,"lng":-90.587582,"min":50},{"nombre":"MINISÚPER SANTA CLARA","zona":"3","lat":14.512958,"lng":-90.599102,"min":71.3},{"nombre":"FERRETERÍA EL FRUTAL","zona":"5","lat":14.542945,"lng":-90.570063,"min":99.8}],"gps":[[0,14.58492,-90.54803,0],[1.2,14.58397,-90.54608,33],[2.4,14.58021,-90.54624,35],[3.6,14.57515,-90.54674,27],[4.8,14.57037,-90.54846,25],[6,14.56588,-90.54962,35],[7.2,14.56098,-90.55063,34],[8.4,14.5565,-90.55221,23],[9.6,14.55409,-90.55592,0],[18.6,14.55409,-90.55592,0],[20.8,14.54854,-90.55584,29],[21.9,14.54328,-90.55755,42],[23.1,14.53755,-90.55644,43],[24.3,14.53257,-90.55929,31],[25.5,14.52576,-90.56035,34],[26.7,14.52161,-90.56365,44],[27.9,14.51548,-90.56388,41],[29.1,14.51276,-90.56788,27],[30.3,14.50723,-90.56893,38],[31.5,14.50333,-90.56437,45],[32.7,14.50152,-90.55998,0],[41.7,14.50152,-90.55998,0],[43.9,14.50426,-90.56585,36],[45.1,14.50941,-90.57055,35],[46.4,14.51431,-90.57504,47],[47.6,14.51852,-90.58062,46],[48.8,14.52262,-90.58486,31],[50,14.52689,-90.58758,0],[59,14.52689,-90.58758,0],[61.3,14.52677,-90.58979,33],[62.5,14.52795,-90.59414,23],[63.8,14.52924,-90.59638,26],[65,14.52551,-90.59655,34],[66.3,14.52094,-90.59847,31],[67.6,14.51793,-90.60216,20],[68.8,14.51264,-90.6027,29],[70.1,14.51241,-90.6007,34],[71.3,14.51296,-90.5991,0],[80.3,14.51296,-90.5991,0],[82.6,14.51549,-90.6004,28],[83.8,14.51871,-90.60083,26],[85,14.52147,-90.59789,18],[86.3,14.52542,-90.59644,23],[87.5,14.52965,-90.59611,28],[88.7,14.53334,-90.59475,25],[89.9,14.53554,-90.59213,16],[91.2,14.5344,-90.58834,25],[92.4,14.5371,-90.58564,28],[93.6,14.54115,-90.58406,22],[94.9,14.54541,-90.58127,18],[96.1,14.54629,-90.57928,27],[97.3,14.5441,-90.57603,27],[98.6,14.54207,-90.57282,20],[99.8,14.54294,-90.57006,0],[108.8,14.54294,-90.57006,0],[111.3,14.53945,-90.56787,27],[112.7,14.53503,-90.56452,35],[114.2,14.5299,-90.56268,32],[115.7,14.52468,-90.56159,20],[117.2,14.52752,-90.56033,30],[118.6,14.5322,-90.55935,35],[120.1,14.53732,-90.55685,29],[121.6,14.54238,-90.55777,21],[123,14.54781,-90.55557,33],[124.5,14.55309,-90.55582,35],[126,14.55751,-90.55153,26],[127.4,14.56405,-90.5499,25],[128.9,14.56932,-90.54868,34],[130.4,14.57514,-90.54662,33],[131.8,14.58085,-90.54603,23],[133.3,14.58492,-90.54803,0]]},
{"n":5,"zona":"CARRETERA A EL SALVADOR","zonas":"PINULA, FRAIJANES","muni":"Santa Catarina Pinula","color":"#c92a2a","piloto":"PEDRO CASTILLO","km":62.6,"min":175,"paradas":[{"nombre":"TIENDA PINULA","zona":"1","lat":14.569228,"lng":-90.495836,"min":24.7},{"nombre":"CAFÉ PUERTA PARADA","zona":"5","lat":14.559126,"lng":-90.464131,"min":52.1},{"nombre":"ABARROTERÍA FRAIJANES","zona":"1","lat":14.46516,"lng":-90.440766,"min":87.5},{"nombre":"RESTAURANTE EL MIRADOR","zona":"6","lat":14.543998,"lng":-90.454,"min":118.5},{"nombre":"FARMACIA MUXBAL","zona":"8","lat":14.581018,"lng":-90.477955,"min":138.9}],"gps":[[0,14.58492,-90.54803,0],[1.5,14.58434,-90.5457,20],[3.1,14.5908,-90.54487,32],[4.6,14.59674,-90.54334,36],[6.2,14.60224,-90.53986,29],[7.7,14.60699,-90.53542,23],[9.3,14.60756,-90.53156,34],[10.8,14.6023,-90.52733,35],[12.4,14.59737,-90.52317,26],[13.9,14.59453,-90.51712,26],[15.5,14.59098,-90.51198,35],[17,14.58824,-90.50573,34],[18.6,14.58552,-90.50072,22],[20.1,14.58027,-90.49684,30],[21.6,14.57654,-90.49327,36],[23.2,14.57351,-90.49524,31],[24.7,14.56923,-90.49584,0],[33.7,14.56923,-90.49584,0],[36,14.56803,-90.49253,28],[37.2,14.56486,-90.48922,19],[38.5,14.56592,-90.48714,30],[39.7,14.5697,-90.48853,32],[41,14.5716,-90.48776,25],[42.2,14.56829,-90.48463,23],[43.4,14.56573,-90.48106,32],[44.7,14.56293,-90.47841,31],[45.9,14.56135,-90.47752,22],[47.2,14.5597,-90.47374,26],[48.4,14.56339,-90.47218,33],[49.6,14.56507,-90.46773,29],[50.9,14.56286,-90.46366,19],[52.1,14.55913,-90.46413,0],[61.1,14.55913,-90.46413,0],[63.7,14.5577,-90.45762,41],[65.3,14.55109,-90.4551,33],[66.9,14.54374,-90.45419,26],[68.5,14.53849,-90.45816,39],[70.1,14.53421,-90.46312,40],[71.7,14.52755,-90.4664,29],[73.2,14.52057,-90.46652,30],[74.8,14.51298,-90.46557,40],[76.4,14.50615,-90.46447,38],[78,14.50135,-90.45974,25],[79.6,14.49433,-90.45751,34],[81.2,14.48725,-90.45605,41],[82.8,14.48042,-90.45416,35],[84.4,14.47446,-90.45068,23],[85.9,14.46948,-90.44604,37],[87.5,14.46516,-90.44077,0],[96.5,14.46516,-90.44077,0],[98.8,14.46895,-90.44556,37],[100.2,14.47357,-90.44928,40],[101.5,14.47707,-90.45374,31],[102.8,14.48301,-90.45467,28],[104.1,14.48862,-90.45652,39],[105.4,14.49433,-90.45751,39],[106.7,14.50025,-90.45891,27],[108,14.50464,-90.46249,32],[109.3,14.50939,-90.46511,40],[110.6,14.51511,-90.46599,36],[111.9,14.52146,-90.46615,22],[113.3,14.52665,-90.46635,35],[114.6,14.53153,-90.46259,41],[115.9,14.53624,-90.45788,33],[117.2,14.54067,-90.45428,25],[118.5,14.544,-90.454,0],[127.5,14.544,-90.454,0],[129.7,14.55,-90.45485,29],[130.8,14.55565,-90.45571,42],[132,14.55887,-90.46059,43],[133.1,14.56357,-90.46401,31],[134.3,14.56665,-90.47049,33],[135.4,14.57132,-90.47165,44],[136.6,14.57675,-90.4715,41],[137.7,14.58199,-90.47293,27],[138.9,14.58102,-90.47795,0],[147.9,14.58102,-90.47795,0],[150.5,14.57492,-90.48088,31],[152.1,14.57213,-90.48637,30],[153.7,14.57773,-90.48252,41],[155.4,14.57807,-90.48631,39],[157,14.57861,-90.4924,27],[158.6,14.58434,-90.49799,33],[160.2,14.58907,-90.50325,42],[161.8,14.59225,-90.5109,37],[163.4,14.5948,-90.51818,23],[165.1,14.59949,-90.52474,37],[166.7,14.60046,-90.52947,42],[168.3,14.60335,-90.53402,34],[169.9,14.6023,-90.53979,27],[171.5,14.5967,-90.54345,39],[173.1,14.58893,-90.54522,41],[174.7,14.58492,-90.54803,0]]}
]';
begin
  select l.id, l.organizacion_id into v_loc, v_org from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
  where o.codigo = 1 and l.codigo = '1-01';
  if v_loc is null then raise exception 'No existe la empresa 1-01.'; end if;
  select d.id into v_dep from public.departamentos d where upper(d.nombre) = 'GUATEMALA' order by d.id limit 1;

  -- Quita los datos de ejemplo de una ejecución anterior (solo lo marcado DEMO).
  perform set_config('fin.docinv', 'si', true); perform set_config('fin.migracion', 'si', true); perform set_config('fin.drviaje', 'si', true);
  delete from public.dr_viajes where localidad_id = v_loc and vehiculo_id in (select id from public.dr_vehiculos where localidad_id = v_loc and codigo like 'DEMO-%');
  select coalesce(array_agg(distinct l.documento_id), '{}') into v_docs from public.documento_inventario_lineas l join public.productos p on p.id = l.producto_id where p.localidad_id = v_loc and p.codigo_producto like 'DEMO-%';
  delete from public.inventario_movimientos where documento_linea_id in (select id from public.documento_inventario_lineas where documento_id = any(v_docs));
  delete from public.documento_inventario_lineas where documento_id = any(v_docs);
  delete from public.documentos_inventario where id = any(v_docs);
  delete from public.dr_rutas where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.dr_puntos where localidad_id = v_loc and nombre like '% (DEMO)';
  delete from public.dr_ruteros where localidad_id = v_loc and codigo like 'DEMO-%';
  select coalesce(array_agg(bodega_id), '{}') into v_bods from public.dr_vehiculos where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.dr_vehiculos where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.dr_zonas where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.productos where localidad_id = v_loc and codigo_producto like 'DEMO-%';
  delete from public.bodegas where localidad_id = v_loc and (nombre = 'DEMO · BODEGA DE RUTAS' or (id = any(v_bods) and nombre like 'VEHÍCULO %DMO'));
  perform set_config('fin.docinv', '', true); perform set_config('fin.migracion', '', true); perform set_config('fin.drviaje', '', true);

  -- ---------- Bodega y productos ----------
  insert into public.bodegas (organizacion_id, localidad_id, codigo, nombre, tipo, direccion, permite_ventas, latitud, longitud)
  values (v_org, v_loc, (select coalesce(max(codigo), 0) + 1 from public.bodegas where localidad_id = v_loc), 'DEMO · BODEGA DE RUTAS', 'GENERAL', 'AVENIDA PETAPA, ZONA 12 (EJEMPLO)', true, 14.58492, -90.54803) returning id into v_bod;
  for p in select x from jsonb_array_elements(c_prod) x loop
    insert into public.productos (organizacion_id, localidad_id, codigo, codigo_producto, nombre, precio_costo, bodega_id)
    values (v_org, v_loc, (select coalesce(max(codigo), 0) + 1 from public.productos where localidad_id = v_loc), p->>0, 'DEMO · ' || (p->>1), (p->>2)::numeric, v_bod) returning id into v_id;
    v_prod := v_prod || v_id;
  end loop;
  -- Motivos de ajuste: los mismos nombres que usa el sistema.
  select id into v_mot from public.motivos_ajuste where organizacion_id = v_org and upper(nombre) = 'DATOS DE EJEMPLO' limit 1;
  if v_mot is null then insert into public.motivos_ajuste (organizacion_id, codigo, nombre) values (v_org, (select coalesce(max(codigo), 0) + 1 from public.motivos_ajuste where organizacion_id = v_org), 'DATOS DE EJEMPLO') returning id into v_mot; end if;
  select id into v_ent from public.motivos_ajuste where organizacion_id = v_org and upper(nombre) = 'ENTREGA EN RUTA' limit 1;
  if v_ent is null then insert into public.motivos_ajuste (organizacion_id, codigo, nombre) values (v_org, (select coalesce(max(codigo), 0) + 1 from public.motivos_ajuste where organizacion_id = v_org), 'ENTREGA EN RUTA') returning id into v_ent; end if;
  perform pg_temp.demo_doc(v_loc, 'AJUSTE PRODUCTO', v_bod, null, v_mot, 'AÑADIR', 'EXISTENCIA INICIAL DE LOS DATOS DE EJEMPLO', (v_hoy - 6) + time '08:00' at time zone 'America/Guatemala',
    (select jsonb_agg(jsonb_build_object('p', v_prod[o], 'q', 110, 'c', (x->>2)::numeric)) from jsonb_array_elements(c_prod) with ordinality t(x, o)));

  for r in select x from jsonb_array_elements(c_rutas) x order by (x->>'n')::integer loop
    i := (r->>'n')::integer; v_km := (r->>'km')::numeric;
    select x.id into v_mun from public.municipios x where x.departamento_id = v_dep and upper(x.nombre) = upper(r->>'muni') limit 1;
    -- ---------- Catálogos ----------
    insert into public.dr_zonas (organizacion_id, localidad_id, codigo, nombre, departamento_id, municipio_id, zonas, color, observaciones)
    values (v_org, v_loc, 'DEMO-' || i, r->>'zona', v_dep, v_mun, r->>'zonas', r->>'color', 'DATOS DE EJEMPLO') returning id into v_zona;
    p := c_veh->(i - 1);
    insert into public.dr_vehiculos (organizacion_id, localidad_id, codigo, placa, tipo, marca, modelo, anio, color, combustible, capacidad_kg, capacidad_m3, rendimiento_km_galon, km_actual, seguro_aseguradora, seguro_poliza, seguro_vence, circulacion_vence, proximo_servicio_km, gps_dispositivo, observaciones)
    values (v_org, v_loc, 'DEMO-' || i, p->>0, p->>1, p->>2, p->>3, 2019 + i, 'BLANCO', p->>4, (p->>5)::numeric, (p->>6)::numeric, (p->>7)::numeric, 40000 + i * 1500 + v_km, 'ASEGURADORA DE EJEMPLO', 'POL-DEMO-' || i, v_hoy + 60 * i, v_hoy + 45 * i, 45000 + i * 1500, 'CELULAR DEL PILOTO', 'DATOS DE EJEMPLO')
    returning id, bodega_id into v_veh, v_bveh;
    insert into public.dr_ruteros (organizacion_id, localidad_id, codigo, nombre, rol, telefono, licencia_tipo, licencia_numero, licencia_vence, vehiculo_id, comision_pct)
    values (v_org, v_loc, 'DEMO-' || i, (r->>'piloto') || ' (DEMO)', 'PILOTO', '5555-010' || i, case when i in (1, 3, 5) then 'A' else 'B' end, 'LIC-DEMO-' || i, v_hoy + 90 * i, v_veh, 1.5) returning id into v_pil;
    -- ---------- Ruta y sus puntos de entrega ----------
    insert into public.dr_rutas (organizacion_id, localidad_id, codigo, nombre, zona_id, bodega_id, vehiculo_id, piloto_id, dias, hora_salida, distancia_km, tiempo_min, optimizada_en, color)
    values (v_org, v_loc, 'DEMO-' || i, 'DEMO · ' || (r->>'zona'), v_zona, v_bod, v_veh, v_pil, array['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'], '07:00', v_km, (r->>'min')::integer, now(), r->>'color') returning id into v_ruta;
    k := 0;
    for p in select x from jsonb_array_elements(r->'paradas') x loop
      k := k + 1;
      insert into public.dr_puntos (organizacion_id, localidad_id, nombre, direccion, referencia, departamento_id, municipio_id, zona, zona_id, latitud, longitud, precision_m, georef_en, georef_por, contacto, telefono, horario_desde, horario_hasta, servicio_min)
      values (v_org, v_loc, (p->>'nombre') || ' (DEMO)', 'DIRECCIÓN DE EJEMPLO, ZONA ' || (p->>'zona'), 'UBICACIÓN APROXIMADA', v_dep, v_mun, p->>'zona', v_zona, (p->>'lat')::numeric, (p->>'lng')::numeric, 8 + k, now(), 'SISTEMA', 'ENCARGADO DE COMPRAS', '5555-02' || i || k, '07:00', '17:00', 10) returning id into v_id;
      insert into public.dr_ruta_puntos (ruta_id, punto_id, orden) values (v_ruta, v_id, k);
    end loop;

    -- ---------- Viajes: cerrado, en ruta, en carga y planificado ----------
    foreach v_tipo in array array['CERRADO', 'EN RUTA', 'CARGANDO', 'PLANIFICADO'] loop
      v_fecha := case v_tipo when 'CERRADO' then v_hoy - (6 - i) when 'EN RUTA' then v_hoy when 'CARGANDO' then v_hoy + 1 else v_hoy + 2 end;
      v_salida := case v_tipo when 'CERRADO' then (v_fecha + time '07:00' + i * interval '4 minutes') at time zone 'America/Guatemala' when 'EN RUTA' then now() - c_avance[i] * interval '1 minute' end;
      v_hasta := case v_tipo when 'CERRADO' then 100000 when 'EN RUTA' then c_avance[i] else -1 end;
      insert into public.dr_viajes (organizacion_id, localidad_id, fecha, ruta_id, vehiculo_id, bodega_id, piloto_id, estado, km_inicial, salida_en, despachado_por, despachado_en, observaciones)
      values (v_org, v_loc, v_fecha, v_ruta, v_veh, v_bod, v_pil, case when v_tipo = 'CERRADO' then 'EN RUTA' else v_tipo end, case v_tipo when 'CERRADO' then 40000 + i * 1500 when 'EN RUTA' then 40000 + i * 1500 + v_km end,
              v_salida, case when v_salida is not null then 'SISTEMA' end, v_salida, 'DATOS DE EJEMPLO') returning id into v_viaje;
      -- Paradas y productos de cada una.
      k := 0; v_efe := 0;
      for p in select x from jsonb_array_elements(r->'paradas') x loop
        k := k + 1; v_lleg := (p->>'min')::numeric;
        v_est := case when v_lleg + 9 > v_hasta then 'PENDIENTE' when v_tipo = 'EN RUTA' then 'ENTREGADA' else case c_res->(i - 1)->>(k - 1) when 'E' then 'ENTREGADA' when 'P' then 'PARCIAL' when 'R' then 'RECHAZADA' else 'NO VISITADA' end end;
        v_mtv := case v_est when 'PARCIAL' then case when i = 1 then 'PRODUCTO DAÑADO' else 'PRODUCTO EQUIVOCADO' end when 'RECHAZADA' then case when i = 2 then 'CLIENTE CERRADO' else 'NO TIENE DINERO' end when 'NO VISITADA' then 'FUERA DE HORARIO' end;
        v_pago := (array['EFECTIVO', 'CRÉDITO', 'EFECTIVO', 'TRANSFERENCIA', 'EFECTIVO'])[k];
        insert into public.dr_viaje_paradas (viaje_id, punto_id, orden, documento, estado, motivo, llegada_en, latitud, longitud, precision_m, distancia_m, forma_pago, recibio_nombre)
        select v_viaje, rp.punto_id, k, 'PED-DEMO-' || i || k, v_est, v_mtv,
               case when v_est not in ('PENDIENTE', 'NO VISITADA') then v_salida + v_lleg * interval '1 minute' end,
               case when v_est not in ('PENDIENTE', 'NO VISITADA') then (p->>'lat')::numeric + 0.0001 end, case when v_est not in ('PENDIENTE', 'NO VISITADA') then (p->>'lng')::numeric - 0.0001 end,
               case when v_est not in ('PENDIENTE', 'NO VISITADA') then 6 + k end, case when v_est not in ('PENDIENTE', 'NO VISITADA') then 15.5 end, v_pago,
               case when v_est in ('ENTREGADA', 'PARCIAL') then 'ENCARGADO DE COMPRAS' end
        from public.dr_ruta_puntos rp where rp.ruta_id = v_ruta and rp.orden = k returning id into v_par;
        v_cobro := 0;
        for n in 0..1 loop
          m := (i + k + n * 2) % 5 + 1; v_cant := 1 + (i * 2 + k + n) % 4;
          v_entr := case v_est when 'ENTREGADA' then v_cant when 'PARCIAL' then case when n = 0 then v_cant else 0 end else 0 end;
          insert into public.dr_parada_productos (parada_id, producto_id, cantidad, entregada, precio) values (v_par, v_prod[m], v_cant, v_entr, (c_prod->(m - 1)->>3)::numeric);
          v_cobro := v_cobro + (c_prod->(m - 1)->>3)::numeric * case when v_est = 'PENDIENTE' then v_cant else v_entr end;
        end loop;
        update public.dr_viaje_paradas set cobro_valor = case when v_pago = 'CRÉDITO' then 0 else v_cobro end where id = v_par;
        if v_pago = 'EFECTIVO' and v_est in ('ENTREGADA', 'PARCIAL') then v_efe := v_efe + v_cobro; end if;
      end loop;
      -- Carga del vehículo: lo pedido por las paradas (en los viajes en carga faltan dos productos por escanear).
      insert into public.dr_viaje_productos (viaje_id, producto_id, pedido, cargado, costo_unitario)
      select v_viaje, x.producto_id, x.q, case when v_tipo = 'PLANIFICADO' or (v_tipo = 'CARGANDO' and x.producto_id in (v_prod[4], v_prod[5])) then 0 else x.q end, pr.precio_costo
      from (select pp.producto_id, sum(pp.cantidad) as q from public.dr_parada_productos pp join public.dr_viaje_paradas vp on vp.id = pp.parada_id where vp.viaje_id = v_viaje group by 1) x join public.productos pr on pr.id = x.producto_id order by x.producto_id;
      continue when v_salida is null;

      -- ---------- Despacho: traslado de la bodega al vehículo ----------
      select jsonb_agg(jsonb_build_object('p', producto_id, 'q', cargado, 'c', costo_unitario) order by id) into v_lin from public.dr_viaje_productos where viaje_id = v_viaje;
      v_doc := pg_temp.demo_doc(v_loc, 'TRASLADO', v_bod, v_bveh, null, null, 'DESPACHO VIAJE DE EJEMPLO · RUTA DEMO-' || i, v_salida, v_lin);
      update public.dr_viajes set doc_despacho_id = v_doc where id = v_viaje;
      -- ---------- GPS del piloto desde el despacho: [minuto, latitud, longitud, km/h] ----------
      insert into public.dr_posiciones (localidad_id, viaje_id, vehiculo_id, perfil_id, latitud, longitud, precision_m, velocidad_kmh, registrado_en)
      select v_loc, v_viaje, v_veh, null, (x->>1)::numeric, (x->>2)::numeric, 5 + o % 9, (x->>3)::numeric, v_salida + (x->>0)::numeric * interval '1 minute'
      from jsonb_array_elements(r->'gps') with ordinality t(x, o) where (x->>0)::numeric <= v_hasta;
      if v_tipo = 'EN RUTA' then
        -- Señal al momento de ejecutar el script, donde va el vehículo.
        insert into public.dr_posiciones (localidad_id, viaje_id, vehiculo_id, perfil_id, latitud, longitud, precision_m, velocidad_kmh, registrado_en)
        select localidad_id, viaje_id, vehiculo_id, null, latitud, longitud, 6, velocidad_kmh, now() from public.dr_posiciones where viaje_id = v_viaje order by registrado_en desc limit 1;
        continue;
      end if;

      -- ---------- Cierre: devolución a la bodega, salida de lo entregado y liquidación ----------
      update public.dr_viaje_productos vp set entregado = x.e, devuelto = vp.cargado - x.e, descargado = x.e
      from (select pp.producto_id, sum(pp.entregada) as e from public.dr_parada_productos pp join public.dr_viaje_paradas q on q.id = pp.parada_id where q.viaje_id = v_viaje group by 1) x where vp.viaje_id = v_viaje and vp.producto_id = x.producto_id;
      select jsonb_agg(jsonb_build_object('p', producto_id, 'q', devuelto, 'c', costo_unitario) order by id) into v_lin from public.dr_viaje_productos where viaje_id = v_viaje and devuelto > 0;
      v_salida := v_salida + ((r->>'min')::integer + 15) * interval '1 minute';
      v_dev := pg_temp.demo_doc(v_loc, 'TRASLADO', v_bveh, v_bod, null, null, 'REGRESO VIAJE DE EJEMPLO · RUTA DEMO-' || i, v_salida, v_lin);
      select jsonb_agg(jsonb_build_object('p', producto_id, 'q', descargado, 'c', costo_unitario) order by id) into v_lin from public.dr_viaje_productos where viaje_id = v_viaje and descargado > 0;
      v_sal := pg_temp.demo_doc(v_loc, 'AJUSTE PRODUCTO', v_bveh, null, v_ent, 'DISMINUIR', 'ENTREGAS SIN FACTURA VIAJE DE EJEMPLO · RUTA DEMO-' || i, v_salida, v_lin);
      v_dif := c_dif[i]; v_gal := round(v_km / ((c_veh->(i - 1)->>7)::numeric * (0.86 + i * 0.03)), 2);
      update public.dr_viajes set estado = 'CERRADO', km_final = km_inicial + v_km, regreso_en = v_salida - interval '15 minutes', doc_devolucion_id = v_dev, doc_entrega_id = v_sal,
        efectivo_esperado = v_efe, efectivo_recibido = v_efe + v_dif, diferencia = v_dif, combustible_galones = v_gal, combustible_valor = round(v_gal * 30, 2), viaticos = 50, cerrado_por = 'SISTEMA', cerrado_en = v_salida
      where id = v_viaje;
    end loop;
  end loop;
end
$demo$;
drop function if exists pg_temp.demo_doc(bigint, text, bigint, bigint, bigint, text, text, timestamptz, jsonb);

-- Lo que quedó: viajes por fecha con sus paradas y puntos GPS.
select v.fecha, v.estado, count(*) as viajes, min(v.numero) || ' a ' || max(v.numero) as numeros,
  sum((select count(*) from public.dr_viaje_paradas p where p.viaje_id = v.id)) as paradas, sum((select count(*) from public.dr_posiciones g where g.viaje_id = v.id)) as puntos_gps
from public.dr_viajes v join public.dr_vehiculos ve on ve.id = v.vehiculo_id join public.localidades l on l.id = v.localidad_id
where l.codigo = '1-01' and ve.codigo like 'DEMO-%' group by 1, 2 order by 1;
