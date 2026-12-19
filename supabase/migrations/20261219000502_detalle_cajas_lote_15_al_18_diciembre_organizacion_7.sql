-- Lote del 15 al 18-12-2026 («Datos Tecnoalsa - AAPOS del 15-12-2026 al 18-12-2026»): mismo proceso del script 256, solo con los registros de este lote.
-- Script 502 · Detalle contable de las cajas chicas de las organizaciones 4 (Tecnoalsa) y 7 (AAPOS), de «CON_DETCON_CAJAS.xlsx» (42 líneas: 7-01: 42).
--   Se ejecuta después de los scripts 254 (cajas y subcajas) y 255 (documentos), en orden. Se puede ejecutar de nuevo: actualiza.
--   Misma lógica del script 184: cada línea (MOVIMIENTO y LINEA del sistema anterior) queda en su subcaja con un número correlativo, en el orden del
--   movimiento; la cuenta se busca en el catálogo de la localidad (VERSION). Al final cada línea se liga a su documento (mismo MOVIMIENTO) y su
--   concepto dice el documento y el proveedor, como en los scripts 123 y 188.
--   Columnas nuevas en caja_lineas (traen datos y no existían): centro_costo_id y centro_costo_anterior (CENTRO_COSTO, ligado al catálogo de centros,
--   script 224) y documento_id (el documento de la subcaja). Las demás son las de los scripts 121 y 184 (movimiento, línea, cuenta, versión, debe y haber en dólares).
--   0 líneas traían un monto negativo y pasan al lado contrario en positivo: .
-- Parte 1 de 1 · Organización 7 (AAPOS): 42 líneas.
set lock_timeout = '20s';
alter table public.caja_lineas add column if not exists movimiento_anterior integer;
alter table public.caja_lineas add column if not exists linea_anterior integer;
alter table public.caja_lineas add column if not exists cuenta_codigo_anterior text;
alter table public.caja_lineas add column if not exists version_cuenta_anterior integer;
alter table public.caja_lineas add column if not exists debe_mi numeric(18, 2);
alter table public.caja_lineas add column if not exists haber_mi numeric(18, 2);
alter table public.caja_lineas add column if not exists centro_costo_id bigint references public.centros_costo(id) on delete set null;
alter table public.caja_lineas add column if not exists centro_costo_anterior text;
alter table public.caja_lineas add column if not exists documento_id bigint references public.caja_documentos(id) on delete set null;
create index if not exists caja_lineas_documento_idx on public.caja_lineas (documento_id);

do $lineas$
declare
  v_org bigint; r record; v_loc bigint; v_per bigint; v_cta bigint; v_cc bigint; v_nuevo boolean; v_faltan text[] := '{}';
  l_n int := 0; l_a int := 0; l_s int := 0; l_c int := 0; l_doc int := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '7';
  if v_org is null then raise exception 'No existe la organización 7.'; end if;
  -- Como en el script 184: las líneas de subcajas liquidadas también se cargan.
  alter table public.caja_lineas disable trigger user;
  for r in select * from (values
    (1::integer, 8::integer, 4::integer, 1::integer, 1::integer, 1::integer, '11101001'::text, 1::integer, '1110100107'::text, 0::numeric, 275::numeric, null::numeric, 275::numeric),
    (1, 8, 4, 2, 1, 3, '5201', 1, '52010826', 275, 0, 275, null),
    (1, 8, 4, 3, 2, 1, '11101001', 1, '1110100107', 0, 98, null, 98),
    (1, 8, 4, 4, 2, 3, '5201', 1, '52010826', 98, 0, 98, null),
    (1, 8, 4, 5, 3, 1, '11101001', 1, '1110100107', 0, 90, null, 90),
    (1, 8, 4, 6, 3, 3, '5201', 1, '52010826', 90, 0, 90, null),
    (1, 8, 4, 7, 4, 1, '11101001', 1, '1110100107', 0, 94, null, 94),
    (1, 8, 4, 8, 4, 3, '5201', 1, '52010826', 94, 0, 94, null),
    (1, 8, 4, 9, 5, 1, '11101001', 1, '1110100107', 0, 95, null, 95),
    (1, 8, 4, 10, 5, 3, '5201', 1, '52010826', 95, 0, 95, null),
    (1, 8, 4, 11, 6, 1, '11101001', 1, '1110100107', 0, 31, null, 31),
    (1, 8, 4, 12, 6, 3, '5201', 1, '52010826', 31, 0, 31, null),
    (1, 8, 4, 13, 7, 1, '11101001', 1, '1110100107', 0, 45, null, 45),
    (1, 8, 4, 14, 7, 3, '5201', 1, '52010826', 45, 0, 45, null),
    (1, 8, 4, 15, 8, 1, '11101001', 1, '1110100107', 0, 220, null, 220),
    (1, 8, 4, 16, 8, 3, '5201', 1, '52010826', 220, 0, 220, null),
    (1, 8, 5, 1, 1, 1, '11101001', 1, '1110100107', 0, 299, null, 299),
    (1, 8, 5, 2, 1, 3, '5201', 1, '52010826', 299, 0, 299, null),
    (1, 8, 5, 3, 2, 1, '11101001', 1, '1110100107', 0, 228, null, 228),
    (1, 8, 5, 4, 2, 3, '5201', 1, '52010826', 228, 0, 228, null),
    (1, 8, 5, 5, 3, 1, '11101001', 1, '1110100107', 0, 110, null, 110),
    (1, 8, 5, 6, 3, 3, '5201', 1, '52010826', 110, 0, 110, null),
    (1, 8, 5, 7, 4, 1, '11101001', 1, '1110100107', 0, 875, null, 875),
    (1, 8, 5, 8, 4, 3, '5201', 1, '52010826', 875, 0, 875, null),
    (1, 8, 5, 9, 5, 1, '11101001', 1, '1110100107', 0, 75, null, 75),
    (1, 8, 5, 10, 5, 3, '5201', 1, '52010117', 75, 0, 75, null),
    (1, 8, 5, 11, 6, 1, '11101001', 1, '1110100107', 0, 60, null, 60),
    (1, 8, 5, 12, 6, 3, '5201', 1, '52010117', 60, 0, 60, null),
    (1, 8, 5, 13, 7, 1, '11101001', 1, '1110100107', 0, 101, null, 101),
    (1, 8, 5, 14, 7, 3, '5201', 1, '52010119', 101, 0, 101, null),
    (1, 8, 5, 15, 8, 1, '11101001', 1, '1110100107', 0, 200, null, 200),
    (1, 8, 5, 16, 8, 3, '5201', 1, '52010117', 200, 0, 200, null),
    (1, 8, 5, 17, 9, 1, '11101001', 1, '1110100107', 0, 250, null, 250),
    (1, 8, 5, 18, 9, 3, '5201', 1, '52010117', 250, 0, 250, null),
    (1, 8, 5, 19, 10, 1, '11101001', 1, '1110100107', 0, 200, null, 200),
    (1, 8, 5, 20, 10, 3, '5201', 1, '52010117', 200, 0, 200, null),
    (1, 8, 5, 21, 11, 1, '11101001', 1, '1110100107', 0, 250, null, 250),
    (1, 8, 5, 22, 11, 3, '5201', 1, '52010117', 250, 0, 250, null),
    (1, 8, 5, 23, 12, 1, '11101001', 1, '1110100107', 0, 200, null, 200),
    (1, 8, 5, 24, 12, 3, '5201', 1, '52010117', 200, 0, 200, null),
    (1, 8, 5, 25, 13, 1, '11101001', 1, '1110100107', 0, 150, null, 150),
    (1, 8, 5, 26, 13, 3, '5201', 1, '52010117', 150, 0, 150, null)) as x(loc, caja, numero, linea, movimiento, linea_ant, codigo, version, centro, debe, haber, debe_mi, haber_mi) loop
    select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc;
    v_per := null;
    select p.id into v_per from public.caja_periodos p join public.cajas_chicas c on c.id = p.caja_id where c.localidad_id = v_loc and c.codigo = r.caja and p.numero = r.numero;
    if v_per is null then l_s := l_s + 1; continue; end if;
    v_cta := null; v_cc := null;
    select k.id into v_cta from public.cuentas k join public.catalogos_cuentas g on g.id = k.catalogo_id
    where g.localidad_id = v_loc and k.codigo = r.codigo order by (g.version = r.version) desc, g.activo desc, g.version desc limit 1;
    if v_cta is null then l_c := l_c + 1; v_faltan := array_append(v_faltan, format('7-0%s %s', r.loc, r.codigo)); continue; end if;
    if r.centro is not null then
      select x.id into v_cc from public.centros_costo x join public.catalogos_centros k on k.id = x.catalogo_id
      where k.localidad_id = v_loc and x.codigo = r.centro order by (k.version = r.version) desc, k.version desc limit 1;
    end if;
    insert into public.caja_lineas (periodo_id, linea, cuenta_id, concepto, debe, haber, movimiento_anterior, linea_anterior, cuenta_codigo_anterior, version_cuenta_anterior,
      debe_mi, haber_mi, centro_costo_id, centro_costo_anterior)
    values (v_per, r.linea, v_cta, 'MOVIMIENTO ' || r.movimiento, r.debe, r.haber, r.movimiento, r.linea_ant, r.codigo, r.version, r.debe_mi, r.haber_mi, v_cc, r.centro)
    on conflict (periodo_id, linea) do update set cuenta_id = excluded.cuenta_id, concepto = excluded.concepto, debe = excluded.debe, haber = excluded.haber,
      movimiento_anterior = excluded.movimiento_anterior, linea_anterior = excluded.linea_anterior, cuenta_codigo_anterior = excluded.cuenta_codigo_anterior,
      version_cuenta_anterior = excluded.version_cuenta_anterior, debe_mi = excluded.debe_mi, haber_mi = excluded.haber_mi,
      centro_costo_id = excluded.centro_costo_id, centro_costo_anterior = excluded.centro_costo_anterior
    returning (xmax = 0) into v_nuevo;
    if v_nuevo then l_n := l_n + 1; else l_a := l_a + 1; end if;
  end loop;

  -- Cada línea queda ligada a su documento de la subcaja (mismo MOVIMIENTO, script 501) y su concepto dice el documento y el proveedor.
  update public.caja_lineas l set documento_id = d.id,
    concepto = left(format('MOV %s · %s %s · %s', d.movimiento_anterior,
      case d.tipo_documento when 'RECIBO' then 'REC' when 'FACTURA PEQUEÑO CONTRIBUYENTE' then 'FPC' when 'FACTURA ESPECIAL' then 'FESP' when 'OTRO' then 'DOC' else 'FACT' end,
      concat_ws('-', d.serie, d.documento), d.proveedor_nombre), 200)
  from public.caja_documentos d, public.caja_periodos p
  where p.id = l.periodo_id and p.organizacion_id = v_org and d.periodo_id = l.periodo_id and d.movimiento_anterior = l.movimiento_anterior
    and l.movimiento_anterior is not null and l.documento_id is distinct from d.id;
  get diagnostics l_doc = row_count;
  alter table public.caja_lineas enable trigger user;

  raise notice '%', format('Detalle contable de cajas de la organización 7: %s líneas nuevas, %s actualizadas, %s ligadas a su documento, %s sin subcaja (ejecuta antes el 254), %s sin cuenta.',
    l_n, l_a, l_doc, l_s, l_c);
  if l_c > 0 then raise notice 'Cuentas que no existen en el catálogo de la localidad (líneas omitidas): %.', (select string_agg(distinct x, ', ') from unnest(v_faltan) x); end if;
end;
$lineas$;

notify pgrst, 'reload schema';
