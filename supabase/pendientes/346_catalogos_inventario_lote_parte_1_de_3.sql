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
