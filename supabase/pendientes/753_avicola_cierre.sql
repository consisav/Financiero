-- 753 · Administración Avícola: cierre del día o periodo. Va después del 752 y se puede repetir.
--   Guarda la producción, los gastos, las ventas, los cobros y el resultado entre dos fechas, cuadra el efectivo, contabiliza lo pendiente y protege los días cerrados.
do $$ begin if to_regclass('public.avi_concentrado_tipos') is null then raise exception 'Aplica primero el script 752.'; end if; end $$;

-- ---------- 1. Tabla ----------
create table if not exists public.avi_cierres (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id), numero bigint not null,
  desde date not null, hasta date not null, naves bigint[], tipos text[], completo boolean not null default true, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'REABIERTO')),
  ventas numeric(14, 2) not null default 0, gastos numeric(14, 2) not null default 0, resultado numeric(14, 2) not null default 0, cobrado numeric(14, 2) not null default 0, credito numeric(14, 2) not null default 0, pagado numeric(14, 2) not null default 0,
  efectivo_esperado numeric(14, 2), efectivo_contado numeric(14, 2), polizas integer not null default 0, resumen jsonb not null default '{}', observaciones text, motivo_anulacion text,
  check (hasta >= desde), unique (localidad_id, numero));
do $$
declare t text := 'avi_cierres'; c text;
begin
  execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default (coalesce(current_setting(''avi.ejemplo'', true), '''') = ''si'')', t);
  foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
  execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
  execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.avi_preparar()', t || '_a_preparar', t);
  execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
  execute format('drop policy if exists %I on public.%I', t || ': leer', t);
  execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.avi_organizaciones())::bigint[]))', t || ': leer', t);
end $$;
create index if not exists avi_cierres_organizacion_idx on public.avi_cierres (organizacion_id);
create index if not exists avi_cierres_fecha_idx on public.avi_cierres (localidad_id, desde, hasta);

-- ---------- 2. Los días cerrados no se cambian ----------
create or replace function public.avi_fecha_int(p_loc bigint, p date) returns date language plpgsql stable security definer set search_path = '' as $f$
declare v_n bigint;
begin
  if p is null then raise exception 'Escribe la fecha.'; end if;
  if p > public.avi_hoy() then raise exception 'La fecha no puede ser posterior a hoy.'; end if;
  if not public.avi_ej_int() and public.salud_partida_vigente(p_loc, 'MES AVÍCOLA', to_char(p, 'YYYYMM')::bigint) is not null then raise exception 'El mes %/% ya tiene su póliza de costos: quítala en Contabilización avícola para cambiarlo.', extract(month from p), extract(year from p); end if;
  -- Un día con cierre completo no admite cambios (script 753).
  if not public.avi_ej_int() and to_regclass('public.avi_cierres') is not null then
    select numero into v_n from public.avi_cierres where localidad_id = p_loc and estado = 'VIGENTE' and completo and p between desde and hasta limit 1;
    if v_n is not null then raise exception 'El % está en el cierre avícola %: reábrelo en Cierre del día o periodo para cambiarlo.', to_char(p, 'DD/MM/YYYY'), v_n; end if;
  end if;
  return p;
end;
$f$;
create or replace function public.avi_pago_cierre_int() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_n bigint;
begin
  if public.avi_ej_int() then return new; end if;
  select numero into v_n from public.avi_cierres where localidad_id = new.localidad_id and estado = 'VIGENTE' and completo and (new.fecha between desde and hasta or (tg_op = 'UPDATE' and old.fecha between desde and hasta)) limit 1;
  if v_n is not null then raise exception 'El % está en el cierre avícola %: reábrelo en Cierre del día o periodo para cambiarlo.', to_char(new.fecha, 'DD/MM/YYYY'), v_n; end if;
  return new;
end;
$f$;
drop trigger if exists avi_pagos_b_cierre on public.avi_pagos;
create trigger avi_pagos_b_cierre before insert or update of fecha, valor, estado on public.avi_pagos for each row execute function public.avi_pago_cierre_int();

-- Formas de cobro y de pago: efectivo, transferencia, depósito, cheque, tarjeta y pago en línea.
create or replace function public.avi_banco_int(p_loc bigint, p jsonb, p_fecha date, p_valor numeric, p_desc text, p_nombre text, p_entra boolean, p_ejemplo boolean) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_m text := coalesce(p->>'medio', ''); v_b bigint := (p->>'cuenta_bancaria_id')::bigint;
begin
  if v_m not in ('EFECTIVO', 'TRANSFERENCIA', 'DEPÓSITO', 'CHEQUE', 'TARJETA DE CRÉDITO', 'TARJETA DE DÉBITO', 'PAGO EN LÍNEA') then raise exception 'Elige cómo se %.', case when p_entra then 'cobró' else 'pagó' end; end if;
  if p_ejemplo or v_m = 'EFECTIVO' then return null; end if;
  if v_b is null or not exists (select 1 from public.cuentas_bancarias where id = v_b and localidad_id = p_loc) then raise exception 'Elige la cuenta bancaria de la empresa.'; end if;
  return public.lot_movimiento_int(p_loc, v_b, case when p_entra then case when v_m in ('DEPÓSITO', 'CHEQUE') then 'DEPOSITO' else 'NOTA_CREDITO' end when v_m = 'CHEQUE' then 'CHEQUE' else 'NOTA_DEBITO' end, p->>'referencia', p_fecha, p_valor, p_desc, null, coalesce(nullif(trim(p_nombre), ''), 'GRANJA AVÍCOLA'));
end;
$f$;

-- ---------- 3. Totales del periodo ----------
-- Mismas reglas que la póliza de costos del mes, entre dos fechas y para toda la granja.
create or replace function public.avi_cierre_totales_int(p_loc bigint, a date, b date) returns jsonb language sql stable security definer set search_path = '' as $f$
  with v as (select * from public.avi_ventas where localidad_id = p_loc and estado = 'VIGENTE' and fecha between a and b),
  n as (select x.clase, x.valor, x.costo from public.avi_venta_lineas x join v on v.id = x.venta_id),
  d as (select * from public.avi_documentos where localidad_id = p_loc and estado = 'VIGENTE' and fecha between a and b),
  g as (select * from public.avi_pagos where localidad_id = p_loc and estado = 'VIGENTE' and fecha between a and b),
  c as (select case tipo when 'CONSUMO' then 'alimento' when 'SANIDAD' then 'sanidad' when 'USO' then 'empaque' else 'mermas' end k, -sum(valor) s from public.avi_movs where localidad_id = p_loc and fecha between a and b and tipo in ('CONSUMO', 'SANIDAD', 'USO', 'AJUSTE') group by 1
    union all select case rubro when 'MANO DE OBRA' then 'mano' else 'gastos' end, sum(base) from d where tipo = 'GASTO' group by 1
    union all select 'aves', sum(public.avi_aves_acum_int(id, b) - public.avi_aves_acum_int(id, a - 1)) from public.avi_lotes where localidad_id = p_loc and estado <> 'ANULADO' and fecha_ingreso <= b
    union all select 'depre', sum(public.avi_inversion_acum_int(q, b) - public.avi_inversion_acum_int(q, a - 1)) from public.avi_documentos q where q.localidad_id = p_loc and q.tipo = 'INVERSIÓN' and q.estado = 'VIGENTE' and q.fecha <= b
    union all select 'vendido', sum(costo) from n where clase in ('MATERIA PRIMA', 'CONCENTRADO')),
  i as (select coalesce(sum(huevos), 0) h, coalesce(sum(rotos), 0) r, coalesce(sum(mortalidad), 0) m, coalesce(sum(alimento_lb), 0) l from public.avi_diario where localidad_id = p_loc and estado = 'VIGENTE' and fecha between a and b),
  t as (select coalesce((select sum(valor) from n), 0) ventas, coalesce((select sum(round(s, 2)) from c), 0) gastos, coalesce((select sum(total) from v where forma <> 'CRÉDITO'), 0) + coalesce((select sum(valor) from g where venta_id is not null), 0) cobrado,
    coalesce((select sum(total) from v where forma = 'CRÉDITO'), 0) credito, coalesce((select sum(total) from d where forma = 'CONTADO'), 0) + coalesce((select sum(valor) from g where documento_id is not null), 0) pagado,
    coalesce((select sum(total) from v where forma = 'CONTADO' and medio = 'EFECTIVO'), 0) + coalesce((select sum(case when venta_id is not null then valor else -valor end) from g where medio = 'EFECTIVO'), 0) - coalesce((select sum(total) from d where forma = 'CONTADO' and medio = 'EFECTIVO'), 0) efectivo)
  select jsonb_build_object('ventas', round(t.ventas, 2), 'iva', coalesce((select sum(iva) from v), 0), 'gastos', round(t.gastos, 2), 'resultado', round(t.ventas - t.gastos, 2), 'cobrado', t.cobrado, 'credito', t.credito, 'pagado', t.pagado, 'efectivo', t.efectivo,
    'ventas_tipo', coalesce((select jsonb_object_agg(clase, s) from (select clase, sum(valor) s from n group by 1) q), '{}'), 'gastos_tipo', coalesce((select jsonb_object_agg(k, round(s, 2)) from c where round(coalesce(s, 0), 2) <> 0), '{}'), 'huevos', i.h, 'rotos', i.r, 'mortalidad', i.m, 'alimento_lb', i.l) from t, i;
$f$;
-- Asiento del periodo por cuenta. Es de consulta: las pólizas salen de cada operación y, los costos, al terminar el mes.
create or replace function public.avi_cierre_asiento(p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v jsonb;
begin
  if not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.avi_organizaciones())) then raise exception 'No tienes permiso para ver esa empresa.'; end if;
  if p_hasta < p_desde or p_hasta - p_desde > 400 then raise exception 'Elige un periodo de hasta un año.'; end if;
  with d as (select * from public.avi_documentos where localidad_id = p_loc and estado = 'VIGENTE' and forma <> 'TRASLADO' and fecha between p_desde and p_hasta), ve as (select * from public.avi_ventas where localidad_id = p_loc and estado = 'VIGENTE' and fecha between p_desde and p_hasta),
  g as (select * from public.avi_pagos where localidad_id = p_loc and estado = 'VIGENTE' and fecha between p_desde and p_hasta), m as (select x.*, i.tipo it from public.avi_movs x join public.avi_insumos i on i.id = x.insumo_id where x.localidad_id = p_loc and x.fecha between p_desde and p_hasta),
  l(n, grupo, concepto, banco, valor) as (
    select 1, 'COMPRAS Y GASTOS', public.avi_inv_int(m.it), null::bigint, m.valor from m join d on d.id = m.documento_id where d.tipo = 'COMPRA'
    union all select 1, 'COMPRAS Y GASTOS', case tipo when 'AVES' then 'AVES EN PRODUCCIÓN' when 'INVERSIÓN' then 'NAVES Y EQUIPO' else case when rubro = 'MANO DE OBRA' then 'MANO DE OBRA' else 'GASTOS DE GRANJA' end end, null, base from d where tipo <> 'COMPRA'
    union all select 1, 'COMPRAS Y GASTOS', 'IVA POR COBRAR', null, iva from d union all select 1, 'COMPRAS Y GASTOS', case when forma = 'CRÉDITO' then 'CUENTAS POR PAGAR' when coalesce(medio, 'EFECTIVO') = 'EFECTIVO' then 'CAJA' else 'BANCO' end, cuenta_bancaria_id, -total from d
    union all select 2, 'VENTAS', case when forma = 'CRÉDITO' then 'CUENTAS POR COBRAR' when coalesce(medio, 'EFECTIVO') = 'EFECTIVO' then 'CAJA' else 'BANCO' end, cuenta_bancaria_id, total from ve where forma <> 'FACTURADA'
    union all select 2, 'VENTAS', 'VENTA DE ' || x.clase, null, -x.valor from public.avi_venta_lineas x join ve on ve.id = x.venta_id where ve.forma <> 'FACTURADA' union all select 2, 'VENTAS', 'IVA POR PAGAR', null, -iva from ve where forma <> 'FACTURADA'
    union all select 2, 'VENTAS', q.c, null, q.s * x.costo from public.avi_venta_lineas x join ve on ve.id = x.venta_id join public.avi_insumos i on i.id = x.insumo_id cross join lateral (values (case i.tipo when 'ALIMENTO' then 'COSTO DE CONCENTRADO VENDIDO' else 'COSTO DE MATERIA PRIMA VENDIDA' end, 1), (public.avi_inv_int(i.tipo), -1)) q(c, s)
    union all select 3, 'COBROS Y PAGOS', case when coalesce(medio, 'EFECTIVO') = 'EFECTIVO' then 'CAJA' else 'BANCO' end, cuenta_bancaria_id, case when venta_id is not null then valor else -valor end from g union all select 3, 'COBROS Y PAGOS', case when venta_id is not null then 'CUENTAS POR COBRAR' else 'CUENTAS POR PAGAR' end, null, case when venta_id is not null then -valor else valor end from g
    union all select 4, 'COSTOS DEL PERIODO', public.avi_inv_int(it), null, valor from m where tipo in ('MEZCLA', 'CONSUMO', 'SANIDAD', 'AJUSTE', 'USO')
    union all select 4, 'COSTOS DEL PERIODO', case tipo when 'CONSUMO' then 'COSTO DE ALIMENTO' when 'SANIDAD' then 'COSTO DE SANIDAD' when 'USO' then 'EMPAQUE Y LIMPIEZA' else 'MERMAS Y AJUSTES' end, null, -valor from m where tipo in ('CONSUMO', 'SANIDAD', 'AJUSTE', 'USO')
    union all select 4, 'COSTOS DEL PERIODO', q.c, null, q.s * (public.avi_aves_acum_int(x.id, p_hasta) - public.avi_aves_acum_int(x.id, p_desde - 1)) from public.avi_lotes x cross join (values ('COSTO DE AVES', 1), ('AVES EN PRODUCCIÓN', -1)) q(c, s) where x.localidad_id = p_loc and x.estado <> 'ANULADO' and x.fecha_ingreso <= p_hasta
    union all select 4, 'COSTOS DEL PERIODO', q.c, null, q.s * (public.avi_inversion_acum_int(x, p_hasta) - public.avi_inversion_acum_int(x, p_desde - 1)) from public.avi_documentos x cross join (values ('DEPRECIACIÓN', 1), ('DEPRECIACIÓN ACUMULADA', -1)) q(c, s) where x.localidad_id = p_loc and x.tipo = 'INVERSIÓN' and x.estado = 'VIGENTE' and x.fecha <= p_hasta),
  z as (select l.n, l.grupo, l.concepto, l.banco, round(sum(l.valor), 2) s from l group by 1, 2, 3, 4 having round(sum(l.valor), 2) <> 0)
  select coalesce(jsonb_agg(jsonb_build_object('id', z.grupo || '|' || z.concepto || '|' || coalesce(z.banco, 0), 'n', z.n, 'grupo', z.grupo, 'concepto', z.concepto, 'cuenta', case when z.banco is not null then coalesce(nullif(trim(k.cuenta_codigo), ''), cb.codigo) else nullif(trim(a.cuenta_codigo), '') end, 'debe', greatest(z.s, 0), 'haber', greatest(-z.s, 0)) order by z.n, z.s < 0, z.concepto), '[]') into v
    from z left join public.cuentas_bancarias k on k.id = z.banco left join public.cuentas cb on cb.id = k.cuenta_id left join public.avi_cuentas a on a.localidad_id = p_loc and a.concepto = z.concepto and z.banco is null;
  return v;
end;
$f$;

-- ---------- 4. Cerrar y reabrir ----------
-- p: { desde, hasta, naves, tipos, ventas, gastos, cobrado, credito, efectivo_contado, contabilizar, observaciones, resumen }
create or replace function public.avi_cierre_guardar(p_loc bigint, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); a date := (p->>'desde')::date; b date := (p->>'hasta')::date; v_n bigint[]; v_t text[]; v_todo boolean; t jsonb; v_id bigint; v_num bigint; r record; k integer := 0; v bigint; err jsonb := '[]'; v_o bigint; v_ej boolean;
begin
  if a is null or b is null or b < a then raise exception 'Revisa las fechas del cierre.'; end if; if b > public.avi_hoy() then raise exception 'El cierre llega como máximo hasta hoy.'; end if; if b - a > 366 then raise exception 'Elige un periodo de hasta un año.'; end if;
  select array_agg(distinct x::bigint order by x::bigint) into v_n from jsonb_array_elements_text(case when jsonb_typeof(p->'naves') = 'array' then p->'naves' else '[]' end) x;
  select array_agg(distinct x order by x) into v_t from jsonb_array_elements_text(case when jsonb_typeof(p->'tipos') = 'array' then p->'tipos' else '[]' end) x;
  if exists (select 1 from unnest(v_n) x where not exists (select 1 from public.avi_galpones where id = x and localidad_id = p_loc)) then raise exception 'La nave elegida no es de la empresa.'; end if;
  if exists (select 1 from unnest(v_t) x where x not in ('HUEVO', 'GALLINA', 'CONCENTRADO', 'MATERIA PRIMA', 'GALLINAZA')) then raise exception 'Revisa los tipos de venta.'; end if;
  v_todo := v_n is null and v_t is null; perform pg_advisory_xact_lock(4909, p_loc::integer); t := public.avi_cierre_totales_int(p_loc, a, b);
  if v_todo then
    select numero into v_o from public.avi_cierres where localidad_id = p_loc and estado = 'VIGENTE' and completo and desde <= b and hasta >= a order by desde limit 1; if v_o is not null then raise exception 'Hay días de ese periodo en el cierre %: elige otras fechas o reábrelo.', v_o; end if;
    if not public.avi_ej_int() and (abs((t->>'ventas')::numeric - coalesce((p->>'ventas')::numeric, 0)) > 1 or abs((t->>'gastos')::numeric - coalesce((p->>'gastos')::numeric, 0)) > 1) then raise exception 'Hubo registros nuevos mientras revisabas: actualiza la pantalla y vuelve a cerrar.'; end if;
  else t := t || jsonb_build_object('ventas', round(coalesce((p->>'ventas')::numeric, 0), 2), 'gastos', round(coalesce((p->>'gastos')::numeric, 0), 2), 'cobrado', round(coalesce((p->>'cobrado')::numeric, 0), 2), 'credito', round(coalesce((p->>'credito')::numeric, 0), 2), 'resultado', round(coalesce((p->>'ventas')::numeric, 0) - coalesce((p->>'gastos')::numeric, 0), 2)) - array['ventas_tipo', 'gastos_tipo', 'huevos', 'rotos', 'mortalidad', 'alimento_lb', 'iva']; end if;
  v_ej := public.avi_ej_int() or exists (select 1 from public.avi_lotes where localidad_id = p_loc and es_ejemplo); select coalesce(max(numero), 0) + 1 into v_num from public.avi_cierres where localidad_id = p_loc;
  insert into public.avi_cierres (organizacion_id, localidad_id, numero, desde, hasta, naves, tipos, completo, ventas, gastos, resultado, cobrado, credito, pagado, efectivo_esperado, efectivo_contado, resumen, observaciones, es_ejemplo)
    values (v_org, p_loc, v_num, a, b, v_n, v_t, v_todo, (t->>'ventas')::numeric, (t->>'gastos')::numeric, (t->>'resultado')::numeric, (t->>'cobrado')::numeric, (t->>'credito')::numeric, (t->>'pagado')::numeric, case when v_todo then (t->>'efectivo')::numeric end, case when v_todo then round((p->>'efectivo_contado')::numeric, 2) end, case when jsonb_typeof(p->'resumen') = 'object' then p->'resumen' else '{}'::jsonb end || t, public.avi_t_int(p->>'observaciones'), v_ej) returning id into v_id;
  -- La póliza de costos sale completa al terminar el mes: un día o una semana no la generan.
  if coalesce((p->>'contabilizar')::boolean, true) then
    for r in select o.*, public.salud_partida_vigente(p_loc, o.origen, o.ref) ya from public.avi_ops_int(p_loc, a, b) o where o.origen <> 'MES AVÍCOLA' or (o.fecha <= b and o.fecha < public.avi_hoy()) order by o.origen = 'MES AVÍCOLA', o.fecha, o.origen, o.ref loop
      begin v := public.avi_sincronizar_int(p_loc, r.origen, r.ref); if v is distinct from r.ya then k := k + 1; end if; exception when others then err := err || jsonb_build_array(((public.avi_asiento_int(p_loc, r.origen, r.ref))->>'desc') || ': ' || sqlerrm); end;
    end loop; update public.avi_cierres set polizas = k where id = v_id;
  end if;
  return jsonb_build_object('id', v_id, 'numero', v_num, 'polizas', k, 'errores', err);
end;
$f$;
create or replace function public.avi_cierre_reabrir(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.avi_cierres;
begin
  select * into c from public.avi_cierres where id = p_id for update; perform public.avi_exige(c.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede reabrir un cierre.'; end if;
  if c.estado <> 'VIGENTE' then raise exception 'El cierre ya está reabierto.'; end if; update public.avi_cierres set estado = 'REABIERTO', motivo_anulacion = public.avi_motivo_int(p_motivo) where id = c.id;
end;
$f$;
do $$
declare f text; v text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('avi_cierre_totales_int', 'avi_pago_cierre_int', 'avi_cierre_asiento', 'avi_cierre_guardar', 'avi_cierre_reabrir', 'avi_fecha_int') loop execute format('revoke execute on function %s from public, anon, authenticated', f); if f !~ '_int\(' then execute format('grant execute on function %s to authenticated', f); end if; end loop;
  -- Al quitar los ejemplos se quitan también sus cierres.
  v := pg_get_functiondef('public.avi_ejemplo(bigint,boolean)'::regprocedure);
  if v not like '%public.avi_cierres%' then v := replace(v, '    foreach t in array array[''avi_atendidos'',', '    if to_regclass(''public.avi_jornadas'') is not null then delete from public.avi_jornadas where localidad_id = p_loc and reparto_id in (select id from public.avi_nomina_repartos where localidad_id = p_loc and es_ejemplo); end if;' || chr(10) || '    if to_regclass(''public.avi_cierres'') is not null then delete from public.avi_cierres where localidad_id = p_loc and es_ejemplo; end if;' || chr(10) || '    foreach t in array array[''avi_atendidos'','); if v not like '%public.avi_cierres%' then raise exception 'No se pudo actualizar la función de ejemplos: ejecuta otra vez el 747 y luego este.'; end if; execute v; end if;
end $$;

-- ---------- 5. Menú y permisos ----------
do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'AVI' limit 1; select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  if v_mod is not null and not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'avi-cierre') then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'procesos', 'Cierre', 'avi-cierre', 'Cierre del día o periodo', v_orden + 1); end if;
end $$;
notify pgrst, 'reload schema';
select (select count(*) from public.avi_cierres) cierres, (select count(*) from public.opciones_sistema where clave = 'avi-cierre') en_menu;
