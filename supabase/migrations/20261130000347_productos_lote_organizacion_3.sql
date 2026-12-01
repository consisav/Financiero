-- Lote del 18-11 al 30-11-2026 de la organización 3 («Informacion Futura del 18-11-2026 al 30-11-2026»): mismo proceso del script 105, solo con los registros de este lote.
-- Productos de la organización 3 (Futura Farma - Mavisa), del archivo «ACT_PRODUCTOS.xls»
-- (21 productos: 21 de la 3-02; la fila de la localidad 0 solo repite los nombres de las columnas y no se carga).
--   1. Si el producto ya existe en la localidad (mismo código) NO se crea: se actualiza.
--   2. Columnas nuevas (vienen en el archivo y no estaban en la base de datos):
--      critico: CRITICO (C = crítico)
--      valor_medida: VALOR_MEDIDA
--      codigo_proveedor_anterior: CODIGO_PROVEEDOR
--      pct_utilidad: PCT_UTILIDAD
--      pct_utilidad2: PCT_UTILIDAD2
--      codigo_visual: CODIGO_VISUAL
--      administracion_pm: ADMINISTRACION_PM (S/N: administra punto mínimo)
--      correlativo_bodega: CORRELATIVO_BODEGA
--      fecha_vigencia: FECHA_VIGENCIA
--      estado_anterior: ESTADO_ANTERIOR
--      covid: COVID (S/N)
--      clasificacion_lab: CLASIFICACION_LAB
--      revisado: REVISADO (S/N)
--      nombre_foto: NOMBRE_FOTO
--      lote: LOTE
--      precio_costo_dolar: PRECIO_COSTO_DOLAR
--      generico_anterior: GENERICO
--      proveedor_codigo_anterior: PROVEEDOR (código; se liga si existe en la localidad)
--      codigo_barras_anterior: CODIGO_BARRAS tal como venía
--      minimo_anterior: CANTIDAD_MINIMA
--      maximo_anterior: CANTIDAD_MAXIMA
--   Equivalencias: ESTADO A/I/E = ACTIVO/INACTIVO/DESCONTINUADO; ES_GENERICO SI/NO; ADMINISTRACION_PM S = punto
--   mínimo (con CANTIDAD_MINIMA y CANTIDAD_MAXIMA); la localidad 1 y 2 del archivo son la 3-01 y la 3-02; tipo de
--   producto, clasificación, tipo de medida, presentación, proveedor y bodega se ligan por su código en la
--   localidad (si un código no existe queda vacío y el código se conserva en la columna «anterior»).
--   Código de barras: se quitan los asteriscos y espacios (*7401168500013* = 7401168500013). Repetido en la
--   localidad (la base no lo permite): lo conserva el primero y el otro queda en codigo_barras_anterior: ninguno.
--   Punto mínimo con el mínimo mayor que el máximo (la base no lo permite): se carga sin punto mínimo y las
--   cantidades quedan en minimo_anterior y maximo_anterior: ninguno.
--   Los precios migrados en el script 103 (ACT_PRECIOS) se ligan solos al crear cada producto.
--   Puede ejecutarse de nuevo: la segunda vez solo actualiza.
-- Se ejecuta después del script 104.

alter table public.productos add column if not exists critico boolean;
alter table public.productos add column if not exists valor_medida numeric(14, 4);
alter table public.productos add column if not exists codigo_proveedor_anterior text;
alter table public.productos add column if not exists pct_utilidad numeric(7, 2);
alter table public.productos add column if not exists pct_utilidad2 numeric(7, 2);
alter table public.productos add column if not exists codigo_visual integer;
alter table public.productos add column if not exists administracion_pm text;
alter table public.productos add column if not exists correlativo_bodega integer;
alter table public.productos add column if not exists fecha_vigencia date;
alter table public.productos add column if not exists estado_anterior text;
alter table public.productos add column if not exists covid boolean;
alter table public.productos add column if not exists clasificacion_lab text;
alter table public.productos add column if not exists revisado boolean;
alter table public.productos add column if not exists nombre_foto text;
alter table public.productos add column if not exists lote text;
alter table public.productos add column if not exists precio_costo_dolar numeric(18, 4);
alter table public.productos add column if not exists generico_anterior text;
alter table public.productos add column if not exists proveedor_codigo_anterior integer;
alter table public.productos add column if not exists codigo_barras_anterior text;
alter table public.productos add column if not exists minimo_anterior numeric(14, 3);
alter table public.productos add column if not exists maximo_anterior numeric(14, 3);

do $migra$
declare
  v_org bigint;
  r record;
  v_loc bigint;
  v_tp bigint; v_cla bigint; v_med bigint; v_pre bigint; v_prov bigint; v_bod bigint;
  v_pm boolean;
  v_nuevo boolean;
  v_n int := 0; v_a int := 0; v_sinprov int := 0; v_ligados int;
begin
  select id into v_org from public.organizaciones where codigo = '3';
  if v_org is null then raise notice 'No existe la organización 3.'; return; end if;
  for r in select * from (values
    (2, 236, 'TRIMETOPRIM 80 MG + SULFAMETOXAZOL 400 MG / 5ML, RYAN SOLUCION INYECTABLE', 89, 1, 'ACTIVO', 5, 300, null, null, null, 3109, 14, 39, 22, 'ASMOH', 'ASM 0001', null, null, true, null, null, null, null, null, null, null, 'S', 1, null, null, false, null, false, null, null, 65, null, null),
    (2, 237, 'AMBROXOL', 66, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 42, 19, null, '0JV001', null, null, true, null, null, null, null, null, null, null, 'S', 1, null, null, false, null, false, null, null, 0, null, null),
    (2, 238, 'BACTRIZOLE BALSAMICO FORTE', 89, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 42, 19, null, '0JV002', null, null, false, null, null, null, null, null, null, null, 'S', 2, null, null, false, null, false, null, null, 0, null, null),
    (2, 239, 'BEBETINA GOTAS PEDIATRICAS', 49, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 43, 19, null, '0JV003', null, null, false, null, null, null, null, null, null, null, 'S', 3, null, null, false, null, false, null, null, 0, null, null),
    (2, 240, 'BEBETINA TABLETAS', 49, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 50, 19, null, '0JV004', null, null, false, null, null, null, null, null, null, null, 'S', 4, null, null, false, null, false, null, null, 0, null, null),
    (2, 241, 'BEBETINA JARABE', 49, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 44, 19, null, '0JV005', null, null, false, null, null, null, null, null, null, null, 'S', 5, null, null, false, null, false, null, null, 0, null, null),
    (2, 242, 'BRONCOTUSSIN PLUS JARABE', 47, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 42, 19, null, '0JV006', null, null, false, null, null, null, null, null, null, null, 'S', 6, null, null, false, null, false, null, null, 0, null, null),
    (2, 243, 'FERROPRIN TONICO MULTIVITAMINADO', 90, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 31, 29, null, '0JV007', null, null, false, null, null, null, null, null, null, null, 'S', 7, null, null, false, null, false, null, null, 0, null, null),
    (2, 244, 'FERROPRIN ANTIANEMICO 15 VIALES', 91, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 31, 40, null, '0JV008', null, null, false, null, null, null, null, null, null, null, 'S', 8, null, null, false, null, false, null, null, 0, null, null),
    (2, 245, 'FERROPRIN CON GINSENG', 90, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 31, 40, null, '0JV009', null, null, false, null, null, null, null, null, null, null, 'S', 9, null, null, false, null, false, null, null, 0, null, null),
    (2, 246, 'FERROPRIN GOLD 15 VIALES', 90, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 31, 40, null, '0JV010', null, null, false, null, null, null, null, null, null, null, 'S', 10, null, null, false, null, false, null, null, 0, null, null),
    (2, 247, 'FERROPRIN TONICO NEUROCEREBRAL', 90, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 45, 19, null, '0JV011', null, null, false, null, null, null, null, null, null, null, 'S', 11, null, null, false, null, false, null, null, 0, null, null),
    (2, 248, 'FERROPRIN VIGOR', 90, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 31, 40, null, '0JV012', null, null, false, null, null, null, null, null, null, null, 'S', 12, null, null, false, null, false, null, null, 0, null, null),
    (2, 249, 'GANOL 500', 49, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 46, 25, null, '0JV013', null, null, false, null, null, null, null, null, null, null, 'S', 13, null, null, false, null, false, null, null, 0, null, null),
    (2, 250, 'GANOLITO', 49, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 46, 25, null, '0JV014', null, null, false, null, null, null, null, null, null, null, 'S', 14, null, null, false, null, false, null, null, 0, null, null),
    (2, 251, 'VIDEMEB', 72, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 15, 53, null, '0JV015', null, null, false, null, null, null, null, null, null, null, 'S', 15, null, null, false, null, false, null, null, 0, null, null),
    (2, 252, 'VIDEZOL', 58, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 47, 19, null, '0JV016', null, null, false, null, null, null, null, null, null, null, 'S', 16, null, null, false, null, false, null, null, 0, null, null),
    (2, 253, 'VITAMINA C', 92, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 31, 40, null, '0JV017', null, null, false, null, null, null, null, null, null, null, 'S', 17, null, null, false, null, false, null, null, 0, null, null),
    (2, 254, 'VITAMINA C', 92, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 48, 19, null, '0JV018', null, null, false, null, null, null, null, null, null, null, 'S', 18, null, null, false, null, false, null, null, 0, null, null),
    (2, 255, 'TIALGENOL', 83, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 15, 29, null, '0JV019', null, null, false, null, null, null, null, null, null, null, 'S', 19, null, null, false, null, false, null, null, 0, null, null),
    (2, 256, 'VIDEFENAC SPRAY', 13, 1, 'ACTIVO', 1, 10, null, null, null, 0, 15, 49, 36, null, '0JV020', null, null, false, null, null, null, null, null, null, null, 'S', 20, null, null, false, null, false, null, null, 0, null, null)) as x(loc, codigo, nombre, tipo, clasificacion, estado, minimo, maximo, estante, fila, bloque, proveedor, bodega, medida, presentacion,
      descripcion, codigo_producto, barras, barras_ant, generico, generico_ant, critico, valor_medida, cod_prov, pct1, pct2, visual, adm_pm, correlativo,
      vigencia, estado_ant, covid, clas_lab, revisado, foto, lote, costo, costo_dolar, marca) loop
    select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc;
    if v_loc is null then raise notice 'No existe la localidad 3-0%.', r.loc; continue; end if;
    select id into v_cla from public.clasificaciones_producto where localidad_id = v_loc and codigo = r.clasificacion;
    select id into v_tp from public.tipos_producto where localidad_id = v_loc and codigo = r.tipo and clasificacion_id = v_cla;
    select id into v_med from public.tipos_medida where localidad_id = v_loc and codigo = r.medida;
    select id into v_pre from public.presentaciones_producto where localidad_id = v_loc and codigo = r.presentacion;
    select id into v_prov from public.proveedores where localidad_id = v_loc and codigo = r.proveedor;
    select id into v_bod from public.bodegas where localidad_id = v_loc and codigo = r.bodega;
    if v_prov is null and coalesce(r.proveedor, 0) <> 0 then v_sinprov := v_sinprov + 1; end if;
    v_pm := upper(coalesce(r.adm_pm::text, '')) = 'S' and r.maximo >= r.minimo;
    insert into public.productos (organizacion_id, localidad_id, codigo, nombre, codigo_producto, clasificacion_id, tipo_producto_id, estado, marca,
      proveedor_id, codigo_barras, presentacion_id, tipo_medida_id, generico, punto_minimo, minimo, maximo, precio_costo, estante, fila, bloque,
      bodega_id, descripcion, critico, valor_medida, codigo_proveedor_anterior, pct_utilidad, pct_utilidad2, codigo_visual, administracion_pm,
      correlativo_bodega, fecha_vigencia, estado_anterior, covid, clasificacion_lab, revisado, nombre_foto, lote, precio_costo_dolar, generico_anterior,
      proveedor_codigo_anterior, codigo_barras_anterior, minimo_anterior, maximo_anterior)
    values (v_org, v_loc, r.codigo, r.nombre, r.codigo_producto, v_cla, v_tp, r.estado, r.marca::text,
      v_prov, r.barras, v_pre, v_med, coalesce(r.generico::boolean, false), v_pm, r.minimo, r.maximo, r.costo, r.estante::text, r.fila::text, r.bloque::text,
      v_bod, r.descripcion, r.critico::boolean, r.valor_medida::numeric, r.cod_prov::text, r.pct1::numeric, r.pct2::numeric, r.visual::integer, r.adm_pm,
      r.correlativo::integer, r.vigencia::date, r.estado_ant::text, r.covid::boolean, r.clas_lab::text, r.revisado::boolean, r.foto::text, r.lote::text,
      r.costo_dolar::numeric, r.generico_ant::text, nullif(r.proveedor, 0), r.barras_ant, r.minimo, r.maximo)
    on conflict (localidad_id, codigo) do update set
      nombre = excluded.nombre, codigo_producto = excluded.codigo_producto, clasificacion_id = excluded.clasificacion_id,
      tipo_producto_id = excluded.tipo_producto_id, estado = excluded.estado, marca = coalesce(excluded.marca, public.productos.marca),
      proveedor_id = excluded.proveedor_id, codigo_barras = excluded.codigo_barras, presentacion_id = excluded.presentacion_id,
      tipo_medida_id = excluded.tipo_medida_id, generico = excluded.generico, punto_minimo = excluded.punto_minimo, minimo = excluded.minimo,
      maximo = excluded.maximo, precio_costo = excluded.precio_costo, estante = excluded.estante, fila = excluded.fila, bloque = excluded.bloque,
      bodega_id = excluded.bodega_id, descripcion = excluded.descripcion, critico = excluded.critico, valor_medida = excluded.valor_medida,
      codigo_proveedor_anterior = excluded.codigo_proveedor_anterior, pct_utilidad = excluded.pct_utilidad, pct_utilidad2 = excluded.pct_utilidad2,
      codigo_visual = excluded.codigo_visual, administracion_pm = excluded.administracion_pm, correlativo_bodega = excluded.correlativo_bodega,
      fecha_vigencia = excluded.fecha_vigencia, estado_anterior = excluded.estado_anterior, covid = excluded.covid,
      clasificacion_lab = excluded.clasificacion_lab, revisado = excluded.revisado, nombre_foto = excluded.nombre_foto, lote = excluded.lote,
      precio_costo_dolar = excluded.precio_costo_dolar, generico_anterior = excluded.generico_anterior,
      proveedor_codigo_anterior = excluded.proveedor_codigo_anterior, codigo_barras_anterior = excluded.codigo_barras_anterior,
      minimo_anterior = excluded.minimo_anterior, maximo_anterior = excluded.maximo_anterior
    returning (xmax = 0) into v_nuevo;
    if v_nuevo then v_n := v_n + 1; else v_a := v_a + 1; end if;
  end loop;
  -- Precios migrados (script 103) de productos que ya existían o se crearon: se ligan por código.
  update public.producto_precios pp set producto_id = p.id
  from public.productos p
  where pp.producto_id is null and p.localidad_id = pp.localidad_id and p.codigo = pp.producto_codigo and p.organizacion_id = v_org;
  get diagnostics v_ligados = row_count;
  raise notice '%', format('Productos: %s nuevos, %s actualizados, %s con proveedor que no existe en la localidad. Precios ligados ahora: %s.', v_n, v_a, v_sinprov, v_ligados);
end;
$migra$;

notify pgrst, 'reload schema';
