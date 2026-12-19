-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 228, solo con los registros de este lote.
-- Script 475 · Productos y precios de la organización 4 (Tecnoalsa), de «ACT_PRODUCTOS.xlsx» (23 productos: 23 de la 4-01)
--   y «ACT_PRECIOS.xlsx» (0 precios). Lógica de los scripts 195 (productos) y 103 (precios).
--   1. Cada producto conserva su código del sistema anterior (también en codigo_anterior). Los productos que ya hubiera en la
--      empresa y no vienen del sistema anterior pasan a números después del último código del archivo.
--   2. Se crean (parte 1) las bodegas 4-01 1 si no existen y 0 tipo(s) de producto que usan los
--      productos y no vienen en ACT_TIPOS_PRODUCTOS (), en la clasificación del producto.
--   3. Columnas de productos del sistema anterior (las del script 195 y, nuevas, es_generico_anterior y nombre_foto_anterior):
--      codigo_anterior: PRODUCTO (el producto conserva ese mismo código)
--      clasificacion_anterior: CLASIFICACION
--      tipo_producto_anterior: TIPO_PRODUCTO
--      tipo_medida_anterior: TIPO_MEDIDA
--      presentacion_anterior: PRESENTACION
--      bodega_codigo_anterior: BODEGA
--      proveedor_codigo_anterior: PROVEEDOR
--      estado_original: ESTADO (A o I)
--      codigo_producto_anterior: CODIGO_PRODUCTO tal como venía
--      origen_anterior: MIGRADO
--      codigo_proveedor_anterior: CODIGO_PROVEEDOR
--      codigo_visual: CODIGO_VISUAL
--      administracion_pm: ADMINISTRACION_PM (S/N)
--      correlativo_bodega: CORRELATIVO_BODEGA
--      covid: COVID (S/N)
--      clasificacion_lab: CLASIFICACION_LAB
--      revisado: REVISADO (S/N)
--      generico_anterior: GENERICO (texto del sistema anterior)
--      codigo_barras_anterior: CODIGO_BARRAS tal como venía
--      minimo_anterior: CANTIDAD_MINIMA
--      maximo_anterior: CANTIDAD_MAXIMA
--      es_generico_anterior: ES_GENERICO (SI/NO; nuevo)
--      nombre_foto_anterior: NOMBRE_FOTO (nuevo; la imagen no viene en los archivos)
--   Equivalencias: ESTADO A = ACTIVO, I = INACTIVO; ES_GENERICO SI = genérico; ADMINISTRACION_PM S = punto mínimo con CANTIDAD_MINIMA y
--   CANTIDAD_MAXIMA; TIPO_MEDIDA, PRESENTACION, CLASIFICACION y TIPO_PRODUCTO por su código anterior (script 227); PROVEEDOR por su código
--   en la empresa (script 476); código 0 = sin dato. 0 productos traen un tipo de otra clasificación y quedan sin tipo.
--   Código de producto repetido (lo conserva el primero; el otro queda en codigo_producto_anterior): ninguno.
--   Código de barras repetido: ninguno. Punto mínimo con mínimo mayor que el máximo: ninguno.
--   Partes: la 1 (catálogos) y de la 2 a la 2 (productos; la última también los precios), en orden. Se ejecutan después de los scripts
--   225 y 227. Se pueden ejecutar de nuevo: la segunda vez solo actualizan.
-- Parte 1 de 2: columnas nuevas, productos que no vienen del sistema anterior renumerados y catálogos que faltaban.
set lock_timeout = '20s';
alter table public.productos add column if not exists codigo_anterior integer;
alter table public.productos add column if not exists clasificacion_anterior integer;
alter table public.productos add column if not exists tipo_producto_anterior integer;
alter table public.productos add column if not exists tipo_medida_anterior integer;
alter table public.productos add column if not exists presentacion_anterior integer;
alter table public.productos add column if not exists bodega_codigo_anterior integer;
alter table public.productos add column if not exists proveedor_codigo_anterior integer;
alter table public.productos add column if not exists estado_original text;
alter table public.productos add column if not exists codigo_producto_anterior text;
alter table public.productos add column if not exists origen_anterior text;
alter table public.productos add column if not exists codigo_proveedor_anterior text;
alter table public.productos add column if not exists codigo_visual integer;
alter table public.productos add column if not exists administracion_pm text;
alter table public.productos add column if not exists correlativo_bodega integer;
alter table public.productos add column if not exists covid boolean;
alter table public.productos add column if not exists clasificacion_lab text;
alter table public.productos add column if not exists revisado boolean;
alter table public.productos add column if not exists generico_anterior text;
alter table public.productos add column if not exists codigo_barras_anterior text;
alter table public.productos add column if not exists minimo_anterior numeric(14, 3);
alter table public.productos add column if not exists maximo_anterior numeric(14, 3);
alter table public.productos add column if not exists es_generico_anterior text;
alter table public.productos add column if not exists nombre_foto_anterior text;
create index if not exists productos_codigo_anterior_idx on public.productos (localidad_id, codigo_anterior);
alter table public.bodegas add column if not exists codigo_anterior integer;

do $cat$
declare
  v_org bigint; v_loc bigint; v_cla bigint; v_cod int; r record; v_l record;
  p_n int := 0; b_n int := 0; t_n int := 0; t_a int := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '4';
  if v_org is null then raise exception 'No existe la organización 4: ejecuta antes el script 221.'; end if;

  -- a) Productos que no vienen del sistema anterior (creados a mano o de muestra) pasan a números después del último código del
  --    archivo (4-01 hasta 1341), para que cada producto migrado conserve su código.
  alter table public.productos disable trigger user;
  for v_l in select l.id, x.maximo from (values (1, 1341)) as x(loc, maximo)
             join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc loop
    update public.productos p set codigo = v_l.maximo + q.fila
    from (select id, row_number() over (order by codigo) as fila from public.productos
          where localidad_id = v_l.id and codigo_anterior is null and codigo <= v_l.maximo) q
    where p.id = q.id;
    get diagnostics v_cod = row_count; p_n := p_n + v_cod;
  end loop;
  alter table public.productos enable trigger user;

  -- b) Bodegas que usan los productos: se ligan por su código; si no existe, se crea.
  for r in select * from (values (1, 1)) as x(loc, codigo) loop
    select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc;
    if v_loc is null then continue; end if;
    if exists (select 1 from public.bodegas where localidad_id = v_loc and (codigo_anterior = r.codigo or (codigo_anterior is null and codigo = r.codigo))) then continue; end if;
    v_cod := case when exists (select 1 from public.bodegas where localidad_id = v_loc and codigo = r.codigo) then (select max(codigo) + 1 from public.bodegas where localidad_id = v_loc) else r.codigo end;
    insert into public.bodegas (organizacion_id, localidad_id, codigo, nombre, codigo_anterior)
    values (v_org, v_loc, v_cod, 'BODEGA ' || r.codigo || ' (CREADA AL MIGRAR PRODUCTOS)', r.codigo);
    b_n := b_n + 1;
  end loop;

  -- c) Tipos de producto que usan los productos y no vienen en ACT_TIPOS_PRODUCTOS: se crean en la clasificación del producto,
  --    con el nombre del primer producto que lo usa.

  raise notice '%', format('Productos que no venían del sistema anterior renumerados: %s. Creados: %s bodegas y %s tipos de producto (%s ya existían). Sigue con la parte 2.',
    p_n, b_n, t_n, t_a);
end;
$cat$;

notify pgrst, 'reload schema';

-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 228, solo con los registros de este lote.
-- Script 475 · parte 2 de 2: productos de la organización 4 (23, del 4-01 1319 al 4-01 1341) y sus precios.
--   Se ejecuta después de la parte 1. Se puede ejecutar de nuevo: la segunda vez solo actualiza.
set lock_timeout = '20s';
alter table public.productos add column if not exists codigo_anterior integer;
alter table public.productos add column if not exists clasificacion_anterior integer;
alter table public.productos add column if not exists tipo_producto_anterior integer;
alter table public.productos add column if not exists tipo_medida_anterior integer;
alter table public.productos add column if not exists presentacion_anterior integer;
alter table public.productos add column if not exists bodega_codigo_anterior integer;
alter table public.productos add column if not exists proveedor_codigo_anterior integer;
alter table public.productos add column if not exists estado_original text;
alter table public.productos add column if not exists codigo_producto_anterior text;
alter table public.productos add column if not exists origen_anterior text;
alter table public.productos add column if not exists codigo_proveedor_anterior text;
alter table public.productos add column if not exists codigo_visual integer;
alter table public.productos add column if not exists administracion_pm text;
alter table public.productos add column if not exists correlativo_bodega integer;
alter table public.productos add column if not exists covid boolean;
alter table public.productos add column if not exists clasificacion_lab text;
alter table public.productos add column if not exists revisado boolean;
alter table public.productos add column if not exists generico_anterior text;
alter table public.productos add column if not exists codigo_barras_anterior text;
alter table public.productos add column if not exists minimo_anterior numeric(14, 3);
alter table public.productos add column if not exists maximo_anterior numeric(14, 3);
alter table public.productos add column if not exists es_generico_anterior text;
alter table public.productos add column if not exists nombre_foto_anterior text;
create index if not exists productos_codigo_anterior_idx on public.productos (localidad_id, codigo_anterior);
alter table public.bodegas add column if not exists codigo_anterior integer;

do $migra$
declare
  v_org bigint; v_loc bigint; v_locn int := 0; r record; v_id bigint;
  v_cla bigint; v_tp bigint; v_tpcla bigint; v_med bigint; v_pre bigint; v_prov bigint; v_bod bigint; v_cp text; v_cb text; v_pm boolean;
  v_n int := 0; v_a int := 0; v_sintipo int := 0; v_otra int := 0; v_sinprov int := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '4';
  if v_org is null then raise exception 'No existe la organización 4: ejecuta antes el script 221.'; end if;
  for r in select * from (values
    (1::int, 1319::int, 'CAMARA DE FERMENTACION DE LUEDO INOX, DE 40 BANDEJAS 46X66, ELECTRICA 5KW, DIGITAL DE 220V NO INCLUYE CARRO'::text, 1::int, 1::int, 'ACTIVO'::text, 'A'::text, 0::numeric, 1::numeric, 'S'::text, null::text, null::text, null::text, 558::int, 1::int, 2::int, 4::int, null::text, null::text, null::text, null::int, 'L20-A2/1'::text, 'L20-A2/1'::text, null::text, null::text, 1318::int, false::boolean, null::text, false::boolean, 0::numeric, 'NO'::text, null::text),
    (1, 1320, 'PALANCA EXPULSORA IZQUIERDA - LADO TRASERO', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 624, 1, 2, 1, null, null, null, null, 'F25721', 'F25721', null, null, 1319, false, null, false, 0, 'NO', null),
    (1, 1321, 'PALANCA EXPULSORA DERECHA', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 624, 1, 2, 1, null, null, null, null, 'F09928', 'F09928', null, null, 1320, false, null, false, 0, 'NO', null),
    (1, 1322, 'CINTA TRANSPORTADORA PARA MA/MAS', 3, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1349, 1, 2, 1, null, null, null, null, '102-111326', '102-111326', null, null, 1321, false, null, false, 0, 'NO', null),
    (1, 1323, 'TOPE DE RESISTENCIA PARA HORNO COOK-MATIC', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 617, 1, 2, 1, null, null, null, null, '07.R.116', '07.R.116', null, null, 1322, false, null, false, 0, 'NO', null),
    (1, 1324, 'PANEL DE CONTROL PARA HORNO COOK-MATIC', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 617, 1, 2, 1, null, null, null, null, '07.R.112', '07.R.112', null, null, 1323, false, null, false, 0, 'NO', null),
    (1, 1325, 'RESORTE PROTECTOR DE CABLES PARA HORNO COOK-MATIC', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 617, 1, 2, 1, null, null, null, null, '07.R.125', '07.R.125', null, null, 1324, false, null, false, 0, 'NO', null),
    (1, 1326, 'TARJETA ELECTRÓNICA (CIRCUIT BOARD)', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1315, 1, 2, 1, null, null, null, null, 'ZB1S/C', 'ZB1S/C', null, null, 1325, false, null, false, 0, 'NO', null),
    (1, 1327, 'CILINDRO DE DEDO', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1315, 1, 2, 1, null, null, null, null, 'ZB2S/C', 'ZB2S/C', null, null, 1326, false, null, false, 0, 'NO', null),
    (1, 1328, 'INTERRUPTOR MAGNÉTICO', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1315, 1, 2, 1, null, null, null, null, 'ZB3S/C', 'ZB3S/C', null, null, 1327, false, null, false, 0, 'NO', null),
    (1, 1329, 'RESISTENCIA EN FORMA DE U, 1500 W, 220 V', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1783, 1, 2, 1, null, null, null, null, '40101830', '40101830', null, null, 1328, false, null, false, 0, 'NO', null),
    (1, 1330, 'TROQUEL DE CORTEZA SUPERIOR DE 12", SIN ORIFICIO DE VENTILACION, PARA FORMAR DISCO DE MASA PLANO DE 30 CM (11.8") Y 3 MM DE GROSOR', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1296, 1, 2, 1, null, null, null, null, '020C1200', '020C1200', null, null, 1329, false, null, false, 0, 'NO', null),
    (1, 1331, 'DISPENSADOR DE POLIFILM PARA MESA FORMADORA DE CORTEZA SUPERIOR', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1296, 1, 2, 1, null, null, null, null, '00802700', '00802700', null, null, 1330, false, null, false, 0, 'NO', null),
    (1, 1332, 'JUNTAS DE PISTÓN Ø80 (25-300 G)', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'P-125-80', 'P-125-80', null, null, 1331, false, null, false, 0, 'NO', null),
    (1, 1333, 'BRAZO DE REACCIÓN DEL FRENO CON DOS DISCOS DE FRENO 80X42X52 ACOPLADOS', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'P-F-F17-M-P-FER', 'P-F-F17-M-P-FER', null, null, 1332, false, null, false, 0, 'NO', null),
    (1, 1334, 'DISCO DE FRENO 80X42X5L', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'P-FER-80', 'P-FER-80', null, null, 1333, false, null, false, 0, 'NO', null),
    (1, 1335, 'PLETINA DE FRICCIÓN DEL FRENO I1,5', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'P-F-F25', 'P-F-F25', null, null, 1334, false, null, false, 0, 'NO', null),
    (1, 1336, 'TUBO DE SILICONA FDA 13X7 MM (METROS)', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'SIL13X7', 'SIL13X7', null, null, 1335, false, null, false, 0, 'NO', null),
    (1, 1337, 'RASCADOR PLÁSTICO TEJA HEÑIDORA (PARA MÁQUINAS DE 2 PISTONES)', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'P-056-H', 'P-056-H', null, null, 1336, false, null, false, 0, 'NO', null),
    (1, 1338, 'PIÑÓN DE NYLON CON CHAVETERO', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'P-065', 'P-065', null, null, 1337, false, null, false, 0, 'NO', null),
    (1, 1339, 'APOYO CORONA RODILLO PLÁSTICO (INCLUYE RODAMIENTOS YA MONTADOS)', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 611, 1, 2, 1, null, null, null, null, 'P-084-E+ROD', 'P-084-E+ROD', null, null, 1338, false, null, false, 0, 'NO', null),
    (1, 1340, 'MOTOREDUCTOR 220 V - 400 W', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1284, 1, 2, 1, null, null, null, null, 'ELE-ACTU-0199', 'ELE-ACTU-0199', null, null, 1339, false, null, false, 0, 'NO', null),
    (1, 1341, 'CIERRE DE ACCIÓN SENCILLA - MODELO SL60', 2, 1, 'ACTIVO', 'A', 0, 1, 'S', null, null, null, 1284, 1, 2, 1, null, null, null, null, 'COM-MAN-0002', 'COM-MAN-0002', null, null, 1340, false, null, false, 0, 'NO', null)) as x(loc, codigo, nombre, tipo, clasificacion, estado, estado_orig, minimo, maximo, adm_pm, estante, fila, bloque, proveedor, bodega,
      medida, presentacion, generico, descripcion, cod_prov, visual, codigo_producto, codigo_producto_ant, barras, barras_ant, correlativo, covid, clas_lab, revisado,
      costo, es_generico, foto) loop
    if r.loc <> v_locn then
      select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc; v_locn := r.loc;
    end if;
    if v_loc is null then continue; end if;
    v_cla := null; v_tp := null; v_tpcla := null; v_med := null; v_pre := null; v_prov := null; v_bod := null;
    select id into v_cla from public.clasificaciones_producto where localidad_id = v_loc and codigo_anterior = r.clasificacion;
    select id, clasificacion_id into v_tp, v_tpcla from public.tipos_producto where localidad_id = v_loc and codigo_anterior = r.tipo;
    if v_tp is null then
      if coalesce(r.tipo, 0) <> 0 then v_sintipo := v_sintipo + 1; end if;
    elsif v_cla is null or v_tpcla <> v_cla then
      v_tp := null; v_otra := v_otra + 1;   -- el tipo es de otra clasificación: el producto conserva la suya
    end if;
    select id into v_med from public.tipos_medida where localidad_id = v_loc and codigo_anterior = r.medida;
    select id into v_pre from public.presentaciones_producto where localidad_id = v_loc and codigo_anterior = r.presentacion;
    select id into v_bod from public.bodegas where localidad_id = v_loc and (codigo_anterior = r.bodega or (codigo_anterior is null and codigo = r.bodega)) order by (codigo_anterior = r.bodega) desc nulls last limit 1;
    select id into v_prov from public.proveedores where localidad_id = v_loc and codigo = r.proveedor;
    if v_prov is null and r.proveedor is not null then v_sinprov := v_sinprov + 1; end if;
    v_pm := upper(coalesce(r.adm_pm, '')) = 'S' and coalesce(r.maximo, 0) >= coalesce(r.minimo, 0);

    v_id := null;
    select id into v_id from public.productos where localidad_id = v_loc and codigo_anterior = r.codigo;
    v_cp := r.codigo_producto; v_cb := r.barras;
    if v_cp is not null and exists (select 1 from public.productos where localidad_id = v_loc and upper(codigo_producto) = upper(v_cp) and id is distinct from v_id) then v_cp := null; end if;
    if v_cb is not null and exists (select 1 from public.productos where localidad_id = v_loc and codigo_barras = v_cb and id is distinct from v_id) then v_cb := null; end if;
    if v_id is null then
      if exists (select 1 from public.productos where localidad_id = v_loc and codigo = r.codigo) then
        raise exception 'El código % de la 4-0% lo tiene otro producto: ejecuta primero la parte 1 del script 475.', r.codigo, r.loc;
      end if;
      insert into public.productos (organizacion_id, localidad_id, codigo, nombre, codigo_producto, clasificacion_id, tipo_producto_id, estado, proveedor_id,
        codigo_barras, presentacion_id, tipo_medida_id, generico, punto_minimo, minimo, maximo, precio_costo, estante, fila, bloque, bodega_id, descripcion,
        codigo_anterior, origen_anterior)
      values (v_org, v_loc, r.codigo, r.nombre, v_cp, v_cla, v_tp, r.estado, v_prov,
        v_cb, v_pre, v_med, upper(coalesce(r.es_generico, '')) in ('SI', 'S', 'SÍ'), v_pm, coalesce(r.minimo, 0), coalesce(r.maximo, 0), r.costo, r.estante, r.fila, r.bloque, v_bod, r.descripcion,
        r.codigo, 'MIGRADO')
      returning id into v_id;
      v_n := v_n + 1;
    else
      v_a := v_a + 1;
    end if;
    update public.productos set nombre = r.nombre, codigo_producto = v_cp, clasificacion_id = v_cla, tipo_producto_id = v_tp, estado = r.estado,
      proveedor_id = coalesce(v_prov, proveedor_id), codigo_barras = v_cb, presentacion_id = v_pre, tipo_medida_id = v_med, generico = upper(coalesce(r.es_generico, '')) in ('SI', 'S', 'SÍ'),
      punto_minimo = v_pm, minimo = coalesce(r.minimo, 0), maximo = coalesce(r.maximo, 0), precio_costo = r.costo, estante = r.estante, fila = r.fila,
      bloque = r.bloque, bodega_id = v_bod, descripcion = r.descripcion,
      codigo_anterior = r.codigo, clasificacion_anterior = r.clasificacion, tipo_producto_anterior = r.tipo, tipo_medida_anterior = r.medida, presentacion_anterior = r.presentacion,
      bodega_codigo_anterior = r.bodega, proveedor_codigo_anterior = r.proveedor, estado_original = r.estado_orig, codigo_producto_anterior = r.codigo_producto_ant,
      origen_anterior = 'MIGRADO', codigo_proveedor_anterior = r.cod_prov, codigo_visual = r.visual, administracion_pm = r.adm_pm, correlativo_bodega = r.correlativo,
      covid = r.covid, clasificacion_lab = r.clas_lab, revisado = r.revisado, generico_anterior = r.generico, codigo_barras_anterior = r.barras_ant,
      minimo_anterior = r.minimo, maximo_anterior = r.maximo, es_generico_anterior = r.es_generico, nombre_foto_anterior = r.foto
    where id = v_id;
  end loop;
  raise notice '%', format('Parte 2 de 2: %s productos nuevos, %s actualizados. Sin tipo de producto: %s; con tipo de otra clasificación (se deja sin tipo): %s; con proveedor que no existe: %s.',
    v_n, v_a, v_sintipo, v_otra, v_sinprov);
end;
$migra$;

-- ---------- Precios (ACT_PRECIOS.xlsx, 0): por localidad, producto y tipo de precio (código anterior del tipo de precio). ----------
alter table public.tipos_precio add column if not exists codigo_anterior integer;
alter table public.producto_precios alter column producto_id drop not null;
alter table public.producto_precios add column if not exists localidad_id bigint references public.localidades (id);
alter table public.producto_precios add column if not exists producto_codigo integer;
alter table public.producto_precios add column if not exists fecha timestamptz;
alter table public.producto_precios add column if not exists precio_alterno numeric(18, 4);
alter table public.producto_precios add column if not exists pct_descuento numeric(7, 2);
alter table public.producto_precios add column if not exists estado text not null default 'ACTIVO';
alter table public.producto_precios add column if not exists usuario_ingresa text;
alter table public.producto_precios add column if not exists fecha_ingresa timestamptz;
alter table public.producto_precios add column if not exists usuario_modifica text;
alter table public.producto_precios add column if not exists fecha_modifica timestamptz;
alter table public.producto_precios add column if not exists descuento_aplicado numeric(18, 4);
alter table public.producto_precios add column if not exists pct_utilidad numeric(7, 2);
alter table public.producto_precios add column if not exists precio_base numeric(18, 4);
create unique index if not exists producto_precios_codigo_tipo on public.producto_precios (localidad_id, producto_codigo, tipo_precio_id) where producto_codigo is not null;

do $precios$
declare v_org bigint; v_loc bigint; v_tp bigint; v_prod bigint; v_nuevo boolean; r record; c_n int := 0; c_a int := 0; c_s int := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '4';
  raise notice '%', format('Precios de la organización 4: %s nuevos, %s actualizados, %s sin tipo de precio (ejecuta antes el script 227).', c_n, c_a, c_s);
end;
$precios$;

notify pgrst, 'reload schema';
