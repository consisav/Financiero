-- Toma física de inventario en Avícola, Cultivos y Concentrados (Procesos): se abre la toma a una fecha, se escribe lo contado,
-- se ven las diferencias con su valor y, al aplicarla, la existencia del sistema queda igual a lo contado. Se puede repetir.
create table if not exists public.agro_tomas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  numero integer not null, negocio text not null check (negocio in ('AVÍCOLA', 'CULTIVO', 'CONCENTRADOS')),
  fecha date not null, grupo text, lugar text, ceros boolean not null default false, ciego boolean not null default false, responsable text, observaciones text,
  estado text not null default 'EN CONTEO' check (estado in ('EN CONTEO', 'APLICADA', 'ANULADA')), resumen jsonb not null default '{}', motivo_anulacion text,
  aplicado_por text, aplicado_en timestamptz,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, negocio, numero)
);
create table if not exists public.agro_toma_lineas (
  id bigint generated always as identity primary key, toma_id bigint not null references public.agro_tomas (id) on delete cascade,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  tipo text not null check (tipo in ('INSUMO', 'HUEVO', 'AVE')), ref_id bigint not null, lugar_id bigint not null default 0, sub text not null default '',
  codigo text, nombre text not null, grupo text not null, lugar text not null, unidad text not null,
  sistema_inicial numeric not null default 0, sistema numeric, contado numeric check (contado >= 0), diferencia numeric, costo numeric, valor numeric, nota text, contado_por text, contado_en timestamptz,
  unique (toma_id, tipo, ref_id, lugar_id, sub)
);
create index if not exists agro_tomas_organizacion_idx on public.agro_tomas (organizacion_id);
create index if not exists agro_toma_lineas_organizacion_idx on public.agro_toma_lineas (organizacion_id);
create index if not exists agro_toma_lineas_localidad_idx on public.agro_toma_lineas (localidad_id);
-- Las tablas solo se leen por sus procesos: así el conteo ciego no deja ver la existencia a quien cuenta.
do $$ declare t text; begin
  foreach t in array array['agro_tomas', 'agro_toma_lineas'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('drop policy if exists "solo mis localidades" on public.%I', t);
    execute format('create policy "solo mis localidades" on public.%I as restrictive for all to authenticated using ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[])) with check ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[]))', t);
    execute format('drop trigger if exists zz_limitar_empresa on public.%I', t); execute format('create trigger zz_limitar_empresa before insert or delete or update on public.%I for each row execute function public.limitar_empresa()', t);
  end loop;
end $$;
drop trigger if exists agro_tomas_auditar on public.agro_tomas;
create trigger agro_tomas_auditar before insert or update on public.agro_tomas for each row execute function public.auditar();

-- Existencia de cada producto en su lugar a una fecha. En Concentrados lo que está en silos y bodegas va aparte de lo que no tiene ubicación, y juntos suman la existencia.
create or replace function public.agro_existencias_int(p_loc bigint, p_negocio text, p_fecha date)
returns table (tipo text, ref_id bigint, lugar_id bigint, sub text, codigo text, nombre text, grupo text, lugar text, unidad text, sistema numeric, costo numeric) language sql stable security definer set search_path to '' as $$
  with ins as (select i.id, i.codigo, i.nombre, i.tipo, i.unidad, coalesce(m.c, 0) c, case when m.ct > 0.0005 then m.vt / m.ct else coalesce(u.p, 0) end costo
      from public.avi_insumos i
      left join lateral (select sum(cantidad) filter (where fecha <= p_fecha) c, sum(cantidad) ct, sum(valor) vt from public.avi_movs where insumo_id = i.id) m on true
      left join lateral (select valor / cantidad p from public.avi_movs where insumo_id = i.id and avi_movs.tipo = 'COMPRA' and cantidad > 0 order by fecha desc, id desc limit 1) u on true
      where p_negocio in ('AVÍCOLA', 'CONCENTRADOS') and i.localidad_id = p_loc and (i.activo or abs(coalesce(m.c, 0)) > 0.0005)),
    si as (select m.insumo_id, m.silo_id, sum(m.libras) c from public.con_silo_movs m where p_negocio = 'CONCENTRADOS' and m.localidad_id = p_loc and m.fecha <= p_fecha group by 1, 2 having abs(sum(m.libras)) > 0.005),
    su as (select insumo_id, sum(c) c from si group by 1)
  select 'INSUMO', i.id, 0::bigint, '', i.codigo, i.nombre, case i.tipo when 'ALIMENTO' then 'CONCENTRADO' else i.tipo end, case p_negocio when 'AVÍCOLA' then 'BODEGA DE LA GRANJA' else 'SIN UBICACIÓN' end, i.unidad, round(i.c - coalesce(su.c, 0), 3), i.costo
    from ins i left join su on su.insumo_id = i.id where su.insumo_id is null or abs(i.c - su.c) > 0.01
  union all select 'INSUMO', i.id, si.silo_id, '', i.codigo, i.nombre, case i.tipo when 'ALIMENTO' then 'CONCENTRADO' else i.tipo end, s.codigo || ' · ' || s.nombre, i.unidad, round(si.c, 3), i.costo from si join ins i on i.id = si.insumo_id join public.con_silos s on s.id = si.silo_id
  union all select 'HUEVO', t.id, 0, k.c, null, 'HUEVO ' || t.nombre || ' ' || k.c, 'HUEVO', 'BODEGA DE HUEVO', 'UNIDAD', coalesce((select sum(h.cantidad) from public.avi_huevos h where h.tamano_id = t.id and h.color = k.c and h.fecha <= p_fecha), 0), null
    from public.avi_tamanos t cross join (values ('MARRÓN'), ('BLANCO')) k(c) where p_negocio = 'AVÍCOLA' and t.localidad_id = p_loc
  union all select 'AVE', l.id, g.id, '', l.codigo, 'PARVADA ' || l.codigo, 'AVES', g.nombre, 'AVE', a.c, null
    from (select lote_id, galpon_id, sum(cantidad) c from public.avi_aves where p_negocio = 'AVÍCOLA' and localidad_id = p_loc and fecha <= p_fecha group by 1, 2 having sum(cantidad) <> 0) a join public.avi_lotes l on l.id = a.lote_id join public.avi_galpones g on g.id = a.galpon_id where l.estado <> 'ANULADO'
  union all select 'INSUMO', i.id, b.id, '', i.codigo::text, i.nombre, i.rubro, b.codigo || ' · ' || b.nombre, i.unidad, round(coalesce(m.c, 0), 3), i.costo
    from public.cul_insumos i join public.cul_bodegas b on b.localidad_id = i.localidad_id
    left join lateral (select sum(cantidad) c, count(*) n from public.cul_inventario_mov where insumo_id = i.id and bodega_id = b.id and estado = 'VIGENTE' and fecha <= p_fecha) m on true
    where p_negocio = 'CULTIVO' and i.localidad_id = p_loc and (coalesce(m.c, 0) <> 0 or (i.activo and b.activo and b.rubro = i.rubro));
$$;

create or replace function public.agro_toma_aplica_int() returns boolean language sql stable security definer set search_path to '' as $$ select public.puede_editar_catalogos(); $$;

-- Tomas de la empresa, lo que se puede contar y, de la toma pedida, su hoja de conteo.
create or replace function public.agro_tomas_base(p_loc bigint, p_negocio text, p_id bigint default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); v_ap boolean := public.agro_toma_aplica_int(); h date := (now() at time zone 'America/Guatemala')::date; v_id bigint; t public.agro_tomas; v_ver boolean; v_l jsonb;
begin
  perform public.exigir_empresa(p_loc);
  select * into t from public.agro_tomas where localidad_id = p_loc and negocio = p_negocio order by (id = p_id) desc nulls last, (estado = 'EN CONTEO') desc, numero desc limit 1;
  v_id := t.id; v_ver := not coalesce(t.ciego, false) or t.estado <> 'EN CONTEO' or v_ap;
  if t.estado = 'EN CONTEO' then
    select jsonb_agg(jsonb_build_object('id', l.id, 'tipo', l.tipo, 'codigo', l.codigo, 'nombre', l.nombre, 'grupo', l.grupo, 'lugar', l.lugar, 'unidad', l.unidad, 'contado', l.contado, 'nota', l.nota, 'por', l.contado_por, 'en', l.contado_en,
        'sistema', case when v_ver then coalesce(e.sistema, 0) end, 'cambio', v_ver and abs(coalesce(e.sistema, 0) - l.sistema_inicial) > 0.005, 'costo', case when v_ver then e.costo end) order by l.grupo, l.lugar, l.nombre, l.id) into v_l
      from public.agro_toma_lineas l left join public.agro_existencias_int(p_loc, p_negocio, t.fecha) e on e.tipo = l.tipo and e.ref_id = l.ref_id and e.lugar_id = l.lugar_id and e.sub = l.sub where l.toma_id = v_id;
  elsif v_id is not null then
    select jsonb_agg(jsonb_build_object('id', l.id, 'tipo', l.tipo, 'codigo', l.codigo, 'nombre', l.nombre, 'grupo', l.grupo, 'lugar', l.lugar, 'unidad', l.unidad, 'contado', l.contado, 'nota', l.nota, 'por', l.contado_por, 'en', l.contado_en, 'sistema', coalesce(l.sistema, l.sistema_inicial), 'costo', l.costo, 'valor', l.valor) order by l.grupo, l.lugar, l.nombre, l.id) into v_l from public.agro_toma_lineas l where l.toma_id = v_id;
  end if;
  return jsonb_build_object('hoy', h, 'puede', public.nom_asig_puede(v_org, p_negocio), 'aplica', v_ap and public.nom_asig_puede(v_org, p_negocio), 'id', v_id, 'ver', v_ver, 'lineas', coalesce(v_l, '[]'),
    'lugares', coalesce((select jsonb_agg(jsonb_build_object('grupo', q.grupo, 'lugar', q.lugar, 'n', q.n, 'todos', q.m) order by q.grupo, q.lugar) from (select e.grupo, e.lugar, count(*) filter (where e.sistema <> 0) n, count(*) m from public.agro_existencias_int(p_loc, p_negocio, h) e group by 1, 2) q), '[]'),
    'tomas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'fecha', x.fecha, 'grupo', x.grupo, 'lugar', x.lugar, 'ceros', x.ceros, 'ciego', x.ciego, 'responsable', x.responsable, 'observaciones', x.observaciones, 'estado', x.estado, 'resumen', x.resumen, 'motivo', x.motivo_anulacion, 'por', x.creado_por_nombre, 'en', x.creado_en, 'aplico', x.aplicado_por, 'aplicado', x.aplicado_en, 'n', x.n, 'contados', x.c) order by x.numero desc)
      from (select a.*, (select count(*) from public.agro_toma_lineas l where l.toma_id = a.id) n, (select count(*) from public.agro_toma_lineas l where l.toma_id = a.id and l.contado is not null) c from public.agro_tomas a where a.localidad_id = p_loc and a.negocio = p_negocio order by a.numero desc limit 200) x), '[]'));
end $$;

create or replace function public.agro_toma_int(p_id bigint, p_aplica boolean default false) returns public.agro_tomas language plpgsql security definer set search_path to '' as $$
declare t public.agro_tomas;
begin
  select * into t from public.agro_tomas where id = p_id for update; if t.id is null then raise exception 'La toma física no existe.'; end if;
  perform public.exigir_empresa(t.localidad_id);
  if not public.nom_asig_puede(t.organizacion_id, t.negocio) then raise exception 'No tienes permiso para contar el inventario de esta empresa.'; end if;
  if p_aplica and not public.agro_toma_aplica_int() then raise exception 'Solo un administrador o un rol superior puede aplicar o anular la toma física.'; end if;
  if t.estado <> 'EN CONTEO' then raise exception 'La toma física No. % ya está %.', t.numero, lower(t.estado); end if;
  return t;
end $$;

create or replace function public.agro_toma_crear(p_loc bigint, p_negocio text, p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); f date := (p->>'fecha')::date; v_g text := nullif(p->>'grupo', ''); v_l text := nullif(p->>'lugar', ''); v_0 boolean := coalesce((p->>'ceros')::boolean, false); v_id bigint; v_n integer; v_x record;
begin
  perform public.exigir_empresa(p_loc);
  if p_negocio is null or p_negocio not in ('AVÍCOLA', 'CULTIVO', 'CONCENTRADOS') then raise exception 'Elige el sistema.'; end if;
  if not public.nom_asig_puede(v_org, p_negocio) then raise exception 'No tienes permiso para contar el inventario de esta empresa.'; end if;
  if p_negocio = 'CULTIVO' then f := public.cul_fecha(f); else f := public.avi_fecha_int(p_loc, f); end if;
  perform pg_advisory_xact_lock(8190, p_loc::integer);
  insert into public.agro_tomas (organizacion_id, localidad_id, numero, negocio, fecha, grupo, lugar, ceros, ciego, responsable, observaciones)
  values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.agro_tomas where localidad_id = p_loc and negocio = p_negocio), p_negocio, f, v_g, v_l, v_0, coalesce((p->>'ciego')::boolean, false), nullif(left(upper(btrim(p->>'responsable')), 120), ''), nullif(left(btrim(p->>'observaciones'), 300), '')) returning id into v_id;
  insert into public.agro_toma_lineas (toma_id, organizacion_id, localidad_id, tipo, ref_id, lugar_id, sub, codigo, nombre, grupo, lugar, unidad, sistema_inicial)
  select v_id, v_org, p_loc, e.tipo, e.ref_id, e.lugar_id, e.sub, e.codigo, e.nombre, e.grupo, e.lugar, e.unidad, e.sistema from public.agro_existencias_int(p_loc, p_negocio, f) e where (v_g is null or e.grupo = v_g) and (v_l is null or e.lugar = v_l) and (v_0 or e.sistema <> 0);
  get diagnostics v_n = row_count; if v_n = 0 then raise exception 'No hay productos con existencia para contar. Marca «Incluir productos sin existencia» o cambia el grupo o el lugar.'; end if;
  -- El mismo producto no se cuenta en dos tomas abiertas.
  select a.numero, l.nombre into v_x from public.agro_toma_lineas l join public.agro_tomas a on a.id = l.toma_id and a.estado = 'EN CONTEO' and a.id <> v_id and a.localidad_id = p_loc and a.negocio = p_negocio join public.agro_toma_lineas n on n.toma_id = v_id and (n.tipo, n.ref_id, n.lugar_id, n.sub) = (l.tipo, l.ref_id, l.lugar_id, l.sub) limit 1;
  if v_x.numero is not null then raise exception '% ya se está contando en la toma física No. %: aplícala o anúlala antes de abrir otra.', v_x.nombre, v_x.numero; end if;
  return v_id;
end $$;

create or replace function public.agro_toma_contar(p_id bigint, p jsonb) returns integer language plpgsql security definer set search_path to '' as $$
declare t public.agro_tomas := public.agro_toma_int(p_id); v_n integer;
begin
  if exists (select 1 from jsonb_array_elements(p) x where (x->>'contado')::numeric < 0) then raise exception 'Lo contado no puede ser menor de cero.'; end if;
  if exists (select 1 from jsonb_array_elements(p) x join public.agro_toma_lineas l on l.id = (x->>'id')::bigint and l.toma_id = t.id where l.tipo <> 'INSUMO' and (x->>'contado')::numeric <> trunc((x->>'contado')::numeric)) then raise exception 'El huevo y las aves se cuentan en unidades enteras.'; end if;
  update public.agro_toma_lineas l set contado = round((x->>'contado')::numeric, 3), nota = nullif(left(btrim(x->>'nota'), 200), ''), contado_por = case when x->>'contado' is null then null else public.dr_geo_usuario() end, contado_en = case when x->>'contado' is null then null else now() end
  from jsonb_array_elements(p) x where l.id = (x->>'id')::bigint and l.toma_id = t.id; get diagnostics v_n = row_count; return v_n;
end $$;

-- Aplica la toma: cada diferencia entra o sale del inventario a la fecha del conteo. Lo que no se contó no cambia.
create or replace function public.agro_toma_aplicar(p_id bigint) returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.agro_tomas := public.agro_toma_int(p_id, true); x record; d numeric; v numeric; v_m text; v_r jsonb; v_s text := '';
begin
  if not exists (select 1 from public.agro_toma_lineas where toma_id = t.id and contado is not null) then raise exception 'Escribe y guarda lo contado antes de aplicar la toma.'; end if;
  if t.negocio = 'CULTIVO' then perform public.cul_fecha(t.fecha); else perform public.avi_fecha_int(t.localidad_id, t.fecha); end if;
  update public.agro_toma_lineas l set sistema = coalesce(e.sistema, 0), costo = round(e.costo, 6), diferencia = l.contado - coalesce(e.sistema, 0), valor = 0
  from public.agro_toma_lineas l2 left join public.agro_existencias_int(t.localidad_id, t.negocio, t.fecha) e on (e.tipo, e.ref_id, e.lugar_id, e.sub) = (l2.tipo, l2.ref_id, l2.lugar_id, l2.sub) where l2.id = l.id and l.toma_id = t.id;
  -- Primero los sobrantes, para que un faltante del mismo producto en otro lugar tenga de dónde salir.
  for x in select * from public.agro_toma_lineas where toma_id = t.id and contado is not null and abs(diferencia) > 0.0005 order by diferencia desc, id loop
    d := x.diferencia; v := null; v_m := left('TOMA FÍSICA No. ' || t.numero || coalesce(' · ' || upper(x.nota), ''), 240);
    if x.tipo = 'HUEVO' then perform public.avi_huevo_ajustar(t.localidad_id, jsonb_build_object('tipo', 'AJUSTE', 'cantidad', d::integer, 'fecha', t.fecha, 'tamano_id', x.ref_id, 'color', x.sub, 'motivo', v_m));
    elsif x.tipo = 'AVE' then perform public.avi_aves_mover(t.localidad_id, x.ref_id, jsonb_build_object('tipo', 'AJUSTE', 'cantidad', d::integer, 'fecha', t.fecha, 'galpon_id', x.lugar_id, 'motivo', v_m));
    elsif t.negocio = 'CULTIVO' then
      v := public.cul_insumo_existencia_int(x.ref_id, x.lugar_id) + d; if v < 0 then raise exception 'No alcanza % en %: después del % ya se usó más de lo que se contó.', x.nombre, x.lugar, to_char(t.fecha, 'DD/MM/YYYY'); end if;
      perform public.cul_insumo_ajuste(t.localidad_id, jsonb_build_object('fecha', t.fecha, 'producto_id', x.ref_id, 'bodega_id', x.lugar_id, 'contado', v, 'motivo', v_m)); v := round(d * coalesce(x.costo, 0), 2);
    else
      if x.lugar_id > 0 then if d > 0 then perform public.con_silo_entrar_int(x.lugar_id, x.ref_id, d, t.fecha, 'AJUSTE', null, null, null, v_m); else perform public.con_silo_sacar_int(x.lugar_id, x.ref_id, -d, t.fecha, 'AJUSTE', null, v_m); end if; end if;
      v := public.avi_mov_int(t.localidad_id, x.ref_id, t.fecha, 'AJUSTE', d, case when d > 0 then round(d * coalesce(x.costo, 0), 2) end, jsonb_build_object('nota', v_m));
    end if;
    update public.agro_toma_lineas set valor = v where id = x.id;
  end loop;
  select jsonb_build_object('contados', count(*) filter (where contado is not null), 'sin_contar', count(*) filter (where contado is null), 'iguales', count(*) filter (where contado is not null and abs(diferencia) <= 0.0005), 'sobrantes', count(*) filter (where diferencia > 0.0005), 'faltantes', count(*) filter (where diferencia < -0.0005),
    'valor_sobrante', coalesce(sum(valor) filter (where valor > 0), 0), 'valor_faltante', coalesce(-sum(valor) filter (where valor < 0), 0)) into v_r from public.agro_toma_lineas where toma_id = t.id;
  update public.agro_tomas set estado = 'APLICADA', resumen = v_r, aplicado_por = public.dr_geo_usuario(), aplicado_en = now() where id = t.id;
  return v_r || jsonb_build_object('numero', t.numero);
end $$;

create or replace function public.agro_toma_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.agro_tomas := public.agro_toma_int(p_id, true);
begin
  if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  update public.agro_tomas set estado = 'ANULADA', motivo_anulacion = left(upper(btrim(p_motivo)), 300) where id = t.id;
end $$;
revoke all on function public.agro_existencias_int(bigint, text, date), public.agro_toma_aplica_int(), public.agro_toma_int(bigint, boolean), public.agro_tomas_base(bigint, text, bigint), public.agro_toma_crear(bigint, text, jsonb), public.agro_toma_contar(bigint, jsonb), public.agro_toma_aplicar(bigint), public.agro_toma_anular(bigint, text) from public, anon, authenticated;
grant execute on function public.agro_tomas_base(bigint, text, bigint), public.agro_toma_crear(bigint, text, jsonb), public.agro_toma_contar(bigint, jsonb), public.agro_toma_aplicar(bigint), public.agro_toma_anular(bigint, text) to authenticated;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select x.m, 'procesos', 'Inventario', x.c, 'Toma Física de Inventario', x.o from (values (46, 'avi-toma-fisica', 1094), (33, 'cul-toma-fisica', 980), (55, 'con-toma-fisica', 1183)) x(m, c, o)
where exists (select 1 from public.modulos_sistema where id = x.m) and not exists (select 1 from public.opciones_sistema s where s.modulo_id = x.m and s.clave = x.c);
notify pgrst, 'reload schema';
