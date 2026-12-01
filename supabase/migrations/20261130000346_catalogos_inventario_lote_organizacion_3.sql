-- Lote del 18-11 al 30-11-2026 de la organización 3 («Informacion Futura del 18-11-2026 al 30-11-2026»): mismo proceso del script 102, solo con los registros de este lote.
-- Tipos de medida y clasificaciones de productos de la organización 3 (Futura Farma - Mavisa), de los
-- archivos «ACT_TIPOS_MEDIDAS.xls» (9: 9 de la 3-02) y «ACT_CLASIFICACION_PRODUCTOS.xls»
-- (0: ).
--   1. Si ya existe en la localidad (mismo código) NO se crea: se actualiza.
--   2. Columnas nuevas (vienen en el archivo y no estaban en la base de datos):
--      clasificaciones_producto: utilizar_lote (UTILIZAR_LOTE, S/N; se ve en la pantalla como «Lote»),
--      cuenta_codigo_anterior y version_cuenta_anterior (CUENTA y VERSION; la cuenta se liga si existe en
--      el catálogo de la localidad), clasificacion_mayor (CLASIFICACION_MAYOR) y cuenta_directo_anterior
--      (CUENTA_DIRECTO).
--      tipos_medida: acepta el código 0 (SIN UNIDAD).
--   Equivalencias: TIPO P/S = PRODUCTO/SERVICIO; TIPO_SERVICIO I/E = INTERNO/EXTERNO; APLICA_INVENTARIO y
--   LABORATORIO S/N = sí/no. La localidad 1 y 2 del archivo son la 3-01 y la 3-02.
--   Descripciones repetidas en la misma localidad (la base exige que no se repitan): la segunda lleva
--   « (2)»: .
--   Puede ejecutarse de nuevo: la segunda vez solo actualiza.
-- Se ejecuta después del script 101.

alter table public.tipos_medida drop constraint if exists tipos_medida_codigo_check;
alter table public.tipos_medida add constraint tipos_medida_codigo_check check (codigo >= 0);
alter table public.clasificaciones_producto add column if not exists utilizar_lote boolean not null default false;
alter table public.clasificaciones_producto add column if not exists cuenta_codigo_anterior text;
alter table public.clasificaciones_producto add column if not exists version_cuenta_anterior integer;
alter table public.clasificaciones_producto add column if not exists clasificacion_mayor integer;
alter table public.clasificaciones_producto add column if not exists cuenta_directo_anterior text;

do $migra$
declare
  v_org bigint;
  r record;
  v_loc bigint;
  v_cta bigint;
  v_nuevo boolean;
  m_n int := 0; m_a int := 0; c_n int := 0; c_a int := 0;
begin
  select id into v_org from public.organizaciones where codigo = '3';
  if v_org is null then raise notice 'No existe la organización 3.'; return; end if;

  for r in select * from (values
    (2, 42, 'FRASCO 120 ML'),
    (2, 43, 'FRASCO 15 ML'),
    (2, 44, 'FRASCO 60 ML'),
    (2, 45, 'FRASCO 480 ML'),
    (2, 46, 'SOBRE 2 TABLETAS C/U'),
    (2, 47, 'FRASCO 10 ML'),
    (2, 48, 'FRASCO 220 ML'),
    (2, 49, 'ATOMIZADOR 100 ML'),
    (2, 50, 'CAJA X 100')) as x(loc, codigo, nombre) loop
    select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc;
    if v_loc is null then raise notice 'No existe la localidad 3-0%.', r.loc; continue; end if;
    insert into public.tipos_medida (organizacion_id, localidad_id, codigo, nombre)
    values (v_org, v_loc, r.codigo, case when exists (select 1 from public.tipos_medida z where z.localidad_id = v_loc and upper(z.nombre) = upper(r.nombre) and z.codigo <> r.codigo)
      then r.nombre || ' (' || r.codigo || ')' else r.nombre end)
    on conflict (localidad_id, codigo) do update set nombre = excluded.nombre
    returning (xmax = 0) into v_nuevo;
    if v_nuevo then m_n := m_n + 1; else m_a := m_a + 1; end if;
  end loop;

  raise notice '%', format('Tipos de medida: %s nuevos, %s actualizados. Clasificaciones: %s nuevas, %s actualizadas.', m_n, m_a, c_n, c_a);
end;
$migra$;

notify pgrst, 'reload schema';

-- Lote del 18-11 al 30-11-2026 de la organización 3 («Informacion Futura del 18-11-2026 al 30-11-2026»): mismo proceso del script 103, solo con los registros de este lote.
-- Tipos de precios, tipos de productos y precios de la organización 3 (Futura Farma - Mavisa), de los
-- archivos «ACT_TIPOS_PRECIOS.xls» (0: ), «ACT_TIPOS_PRODUCTOS.xls» (4: 4 de la 3-02)
-- y «ACT_PRECIOS.xls» (0 precios de 0 productos: ).
--   1. Si ya existe en la localidad (mismo código) NO se crea: se actualiza.
--   2. Columnas nuevas (vienen en el archivo y no estaban en la base de datos):
--      tipos_precio: factor_valor (FACTOR numérico; 1 = Normal).
--      tipos_producto: las 12 cuentas y versiones del sistema anterior (cuenta_inventarios_anterior,
--      cuenta_facturacion_anterior, version_anterior, cuenta_contable_anterior, cuenta_gasto_anterior,
--      version_gasto_anterior, cuenta_fac_anterior, version_fac_anterior, cuenta_traslado_anterior,
--      version_traslado_anterior, cuenta_maquila_anterior y version_maquila_anterior); las de inventarios y
--      facturación se ligan si existen en el catálogo de la localidad.
--      producto_precios: localidad_id, producto_codigo, fecha, precio_alterno, pct_descuento, estado,
--      usuario_ingresa, fecha_ingresa, usuario_modifica, fecha_modifica, descuento_aplicado, pct_utilidad
--      y precio_base.
--   Precios: los productos aún no están migrados, así que cada precio se guarda con el código del producto
--   (producto_codigo) y sin producto_id; al crear el producto (o al migrar ACT_PRODUCTOS) sus precios se
--   ligan solos, por localidad y código. Un precio se identifica por localidad, producto y tipo de precio.
--   Equivalencias: ESTADO A/I = activo/inactivo; las fechas vienen como número de Excel. La localidad 1 y 2
--   del archivo son la 3-01 y la 3-02; el tipo de producto va en su clasificación (por código).
--   Tipos de precio con la descripción repetida en la localidad (la base exige que no se repita): la segunda
--   lleva « (2)»: ninguno.
--   Puede ejecutarse de nuevo: la segunda vez solo actualiza.
-- Se ejecuta después del script 102.

alter table public.tipos_precio add column if not exists factor_valor numeric(12, 4);
alter table public.tipos_producto add column if not exists cuenta_inventarios_anterior text;
alter table public.tipos_producto add column if not exists cuenta_facturacion_anterior text;
alter table public.tipos_producto add column if not exists version_anterior integer;
alter table public.tipos_producto add column if not exists cuenta_contable_anterior text;
alter table public.tipos_producto add column if not exists cuenta_gasto_anterior text;
alter table public.tipos_producto add column if not exists version_gasto_anterior integer;
alter table public.tipos_producto add column if not exists cuenta_fac_anterior text;
alter table public.tipos_producto add column if not exists version_fac_anterior integer;
alter table public.tipos_producto add column if not exists cuenta_traslado_anterior text;
alter table public.tipos_producto add column if not exists version_traslado_anterior integer;
alter table public.tipos_producto add column if not exists cuenta_maquila_anterior text;
alter table public.tipos_producto add column if not exists version_maquila_anterior integer;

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
alter table public.producto_precios drop constraint if exists producto_precios_estado_check;
alter table public.producto_precios add constraint producto_precios_estado_check check (estado in ('ACTIVO', 'INACTIVO'));
alter table public.producto_precios drop constraint if exists producto_precios_producto_o_codigo;
alter table public.producto_precios add constraint producto_precios_producto_o_codigo check (producto_id is not null or (producto_codigo is not null and localidad_id is not null));
create unique index if not exists producto_precios_codigo_tipo on public.producto_precios (localidad_id, producto_codigo, tipo_precio_id) where producto_codigo is not null;
-- Precios existentes: su localidad y código salen del producto.
update public.producto_precios pp set localidad_id = p.localidad_id, producto_codigo = p.codigo
from public.productos p where p.id = pp.producto_id and (pp.localidad_id is null or pp.producto_codigo is null);

-- Detalle de productos (script 59): el precio sin producto (migrado) usa su propia localidad; con producto,
-- la localidad y el código salen del producto.
create or replace function public.validar_producto_detalle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_loc bigint;
begin
  if new.producto_id is not null then
    select localidad_id into v_loc from public.productos where id = new.producto_id;
  end if;
  if tg_table_name = 'producto_proveedores' then
    if not exists (select 1 from public.proveedores p where p.id = new.proveedor_id and p.localidad_id = v_loc) then raise exception 'El proveedor no es de la localidad del producto.'; end if;
    new.codigo_proveedor := nullif(upper(trim(new.codigo_proveedor)), '');
  else
    if new.producto_id is not null then
      new.localidad_id := v_loc;
      select codigo into new.producto_codigo from public.productos where id = new.producto_id;
    end if;
    if not exists (select 1 from public.tipos_precio t where t.id = new.tipo_precio_id and t.localidad_id = new.localidad_id) then raise exception 'El tipo de precio no es de la localidad del producto.'; end if;
  end if;
  return new;
end;
$$;

-- Al crear un producto se le ligan los precios migrados con su código en la misma localidad.
create or replace function public.ligar_precios_migrados() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.producto_precios set producto_id = new.id
  where producto_id is null and localidad_id = new.localidad_id and producto_codigo = new.codigo;
  return null;
end;
$$;
drop trigger if exists productos_ligar_precios on public.productos;
create trigger productos_ligar_precios after insert on public.productos for each row execute function public.ligar_precios_migrados();

do $migra$
declare
  v_org bigint;
  r record;
  v_loc bigint;
  v_cla bigint;
  v_tp bigint;
  v_prod bigint;
  v_ci bigint; v_cf bigint;
  v_nuevo boolean;
  a_n int := 0; a_a int := 0; b_n int := 0; b_a int := 0; b_s int := 0; c_n int := 0; c_a int := 0; c_s int := 0; c_l int := 0;
begin
  select id into v_org from public.organizaciones where codigo = '3';
  if v_org is null then raise notice 'No existe la organización 3.'; return; end if;

  -- Tipos de precio.

  -- Tipos de producto (en su clasificación, por código).
  for r in select * from (values
    (2, 89, 'TRIMETOPRIM + SULFAMETOXAZOL', 1, 'TRIS', null, null, null, null, null, null, null, null, null, null, null, null),
    (2, 90, 'ACIDO GLUTAMICO', 1, 'AGA', null, null, null, null, null, null, null, null, null, null, null, null),
    (2, 91, 'CITRATO DE HIERRO', 1, null, null, null, null, null, null, null, null, null, null, null, null, null),
    (2, 92, 'ACIDO ASCORBICO', 1, null, null, null, null, null, null, null, null, null, null, null, null, null)) as x(loc, codigo, nombre, clasificacion, siglas, c_inv, c_fac, ver, c_cont, c_gas, ver_gas, c_fac2, ver_fac, c_tras, ver_tras, c_maq, ver_maq) loop
    select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc;
    select id into v_cla from public.clasificaciones_producto where localidad_id = v_loc and codigo = r.clasificacion;
    if v_cla is null then b_s := b_s + 1; raise notice 'Tipo de producto % (3-0%): no existe la clasificación %.', r.codigo, r.loc, r.clasificacion; continue; end if;
    v_ci := null; v_cf := null;
    if r.c_inv is not null then select c.id into v_ci from public.cuentas c where c.codigo = r.c_inv::text and public.cuenta_de_localidad(c.id, v_loc) limit 1; end if;
    if r.c_fac is not null then select c.id into v_cf from public.cuentas c where c.codigo = r.c_fac::text and public.cuenta_de_localidad(c.id, v_loc) limit 1; end if;
    insert into public.tipos_producto (clasificacion_id, organizacion_id, localidad_id, codigo, siglas, nombre, cuenta_inventario_id, cuenta_facturacion_id,
      cuenta_inventarios_anterior, cuenta_facturacion_anterior, version_anterior, cuenta_contable_anterior, cuenta_gasto_anterior, version_gasto_anterior,
      cuenta_fac_anterior, version_fac_anterior, cuenta_traslado_anterior, version_traslado_anterior, cuenta_maquila_anterior, version_maquila_anterior)
    values (v_cla, v_org, v_loc, r.codigo, r.siglas, r.nombre, v_ci, v_cf,
      r.c_inv::text, r.c_fac::text, r.ver::integer, r.c_cont::text, r.c_gas::text, r.ver_gas::integer,
      r.c_fac2::text, r.ver_fac::integer, r.c_tras::text, r.ver_tras::integer, r.c_maq::text, r.ver_maq::integer)
    on conflict (localidad_id, codigo) do update set clasificacion_id = excluded.clasificacion_id, siglas = excluded.siglas, nombre = excluded.nombre,
      cuenta_inventario_id = coalesce(excluded.cuenta_inventario_id, public.tipos_producto.cuenta_inventario_id),
      cuenta_facturacion_id = coalesce(excluded.cuenta_facturacion_id, public.tipos_producto.cuenta_facturacion_id),
      cuenta_inventarios_anterior = excluded.cuenta_inventarios_anterior, cuenta_facturacion_anterior = excluded.cuenta_facturacion_anterior,
      version_anterior = excluded.version_anterior, cuenta_contable_anterior = excluded.cuenta_contable_anterior,
      cuenta_gasto_anterior = excluded.cuenta_gasto_anterior, version_gasto_anterior = excluded.version_gasto_anterior,
      cuenta_fac_anterior = excluded.cuenta_fac_anterior, version_fac_anterior = excluded.version_fac_anterior,
      cuenta_traslado_anterior = excluded.cuenta_traslado_anterior, version_traslado_anterior = excluded.version_traslado_anterior,
      cuenta_maquila_anterior = excluded.cuenta_maquila_anterior, version_maquila_anterior = excluded.version_maquila_anterior
    returning (xmax = 0) into v_nuevo;
    if v_nuevo then b_n := b_n + 1; else b_a := b_a + 1; end if;
  end loop;

  -- Precios (por localidad, código de producto y tipo de precio).
  raise notice '%', format('Tipos de precio: %s nuevos, %s actualizados. Tipos de producto: %s nuevos, %s actualizados, %s sin clasificación. Precios: %s nuevos, %s actualizados (%s ya con su producto, el resto se liga al migrar los productos), %s sin tipo de precio.',
    a_n, a_a, b_n, b_a, b_s, c_n, c_a, c_l, c_s);
end;
$migra$;

notify pgrst, 'reload schema';

-- Lote del 18-11 al 30-11-2026 de la organización 3 («Informacion Futura del 18-11-2026 al 30-11-2026»): mismo proceso del script 104, solo con los registros de este lote.
-- Presentaciones de productos de la organización 3 (Futura Farma - Mavisa), del archivo
-- «ACT_PRESENTACIONES.xls» (1 presentaciones, código 53).
--   El archivo no trae organización ni localidad (es una sola lista): las mismas presentaciones se cargan
--   en TODAS las empresas (localidades) de la organización 3.
--   1. Si ya existe en la localidad (mismo código) NO se crea: se actualiza.
--   2. El archivo no trae columnas que no estén en la base de datos (PRESENTACION = código, DESCRIPCION).
--   Descripciones repetidas (la base exige que no se repitan en la localidad): se conserva cada código y la
--   repetición lleva « (2)», « (3)»…: .
--   Puede ejecutarse de nuevo: la segunda vez solo actualiza.
-- Se ejecuta después del script 103.

do $migra$
declare
  v_org bigint;
  v_loc record;
  r record;
  v_nuevo boolean;
  v_n int := 0; v_a int := 0; v_emp text := '';
begin
  select id into v_org from public.organizaciones where codigo = '3';
  if v_org is null then raise notice 'No existe la organización 3.'; return; end if;
  for v_loc in select id, codigo from public.localidades where organizacion_id = v_org order by correlativo loop
    for r in select * from (values
    (53, 'CAJA X 4')) as x(codigo, nombre) loop
      insert into public.presentaciones_producto (organizacion_id, localidad_id, codigo, nombre)
      values (v_org, v_loc.id, r.codigo, case when exists (select 1 from public.presentaciones_producto z where z.localidad_id = v_loc.id and upper(z.nombre) = upper(r.nombre) and z.codigo <> r.codigo)
        then r.nombre || ' (' || r.codigo || ')' else r.nombre end)
      on conflict (localidad_id, codigo) do update set nombre = excluded.nombre
      returning (xmax = 0) into v_nuevo;
      if v_nuevo then v_n := v_n + 1; else v_a := v_a + 1; end if;
    end loop;
    v_emp := v_emp || case when v_emp = '' then '' else ', ' end || v_loc.codigo;
  end loop;
  raise notice '%', format('Presentaciones: %s nuevas, %s actualizadas (en %s).', v_n, v_a, v_emp);
end;
$migra$;

notify pgrst, 'reload schema';
