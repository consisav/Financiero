-- 738 · Cultivo de Tomate: procesos del área externa (piloneo, agua, barreras, desechos y acopio) y del área interna (etapas A a D), con su registro y supervisión, piloneras y ciclo largo.
--   Se puede repetir sin perder datos. Requiere 728 a 737.
do $$ begin if to_regclass('public.cul_invernaderos') is null then raise exception 'Ejecuta antes el script 737.'; end if; end $$;

-- ---------- 1. Tablas ----------
create table if not exists public.cul_viveros (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, registro text, certificado boolean not null default false, vence date, ubicacion text, telefono text, activo boolean not null default true, unique (localidad_id, codigo), unique (localidad_id, nombre));
-- De dónde vienen los pilones de cada lote y cuánto dura su ciclo. Sin fila, el lote usa los días de las etapas.
create table if not exists public.cul_lote_ciclo (
  lote_id bigint primary key references public.cul_lotes(id) on delete cascade, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  procedencia text not null default 'PROPIA' check (procedencia in ('PROPIA', 'COMPRADA')), vivero_id bigint references public.cul_viveros(id), ciclo_meses numeric(4,1) check (ciclo_meses between 3 and 14), dias_extra integer not null default 0 check (dias_extra >= 0));
-- Qué se hace en cada área, cada cuánto y qué se anota. Los días se cuentan desde el trasplante.
create table if not exists public.cul_procesos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, zona text not null check (zona in ('INTERNA', 'EXTERNA')), bloque text not null check (bloque in ('EXTERNA', 'A', 'B', 'C', 'D')), ambito text not null check (ambito in ('LOTE', 'FINCA')), nombre text not null, descripcion text,
  dia_desde integer, dia_hasta integer, cada_dias integer not null default 0 check (cada_dias >= 0), sistemas text[] not null default '{}', campos jsonb not null default '[]', suma jsonb, fuente text check (fuente in ('CORTES')), activo boolean not null default true,
  unique (localidad_id, codigo), unique (localidad_id, nombre), check ((zona = 'EXTERNA') = (bloque = 'EXTERNA')), check (dia_hasta is null or dia_hasta >= dia_desde));
comment on column public.cul_procesos.campos is 'Lo que se anota: k clave, t título, tipo (num, sel, si, txt, vivero), u unidad, min, max, op opciones, malo opciones que no cumplen, bien respuesta correcta, req obligatorio.';
create table if not exists public.cul_registros (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, proceso_id bigint not null references public.cul_procesos(id), lote_id bigint references public.cul_lotes(id) on delete cascade, finca_id bigint references public.cul_fincas(id), invernadero_id bigint references public.cul_invernaderos(id) on delete set null,
  fecha date not null, hora time, etapa integer check (etapa between 1 and 8), datos jsonb not null default '{}', fuera text[] not null default '{}', responsable text, observaciones text,
  supervision text not null default 'PENDIENTE' check (supervision in ('PENDIENTE', 'CONFORME', 'POR CORREGIR', 'CORREGIDO')), supervisor text, fecha_supervision timestamptz, nota_supervision text,
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, unique (localidad_id, numero), check (num_nonnulls(lote_id, finca_id) = 1));
create index if not exists cul_viveros_org_idx on public.cul_viveros (organizacion_id);
create index if not exists cul_lote_ciclo_org_idx on public.cul_lote_ciclo (organizacion_id);
create index if not exists cul_lote_ciclo_loc_idx on public.cul_lote_ciclo (localidad_id);
create index if not exists cul_lote_ciclo_vivero_idx on public.cul_lote_ciclo (vivero_id);
create index if not exists cul_procesos_org_idx on public.cul_procesos (organizacion_id);
create index if not exists cul_registros_org_idx on public.cul_registros (organizacion_id);
create index if not exists cul_registros_loc_idx on public.cul_registros (localidad_id, fecha);
create index if not exists cul_registros_proceso_idx on public.cul_registros (proceso_id);
create index if not exists cul_registros_lote_idx on public.cul_registros (lote_id);
create index if not exists cul_registros_finca_idx on public.cul_registros (finca_id);
create index if not exists cul_registros_invernadero_idx on public.cul_registros (invernadero_id);

do $$
declare t text; c text; v_ed constant text := 'organizacion_id = any ((select public.cul_editables())::bigint[])';
begin
  foreach t in array array['cul_viveros', 'cul_lote_ciclo', 'cul_procesos', 'cul_registros'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
    if t = 'cul_viveros' then
      execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, v_ed);
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, v_ed, v_ed);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, v_ed);
    end if;
  end loop;
end $$;

-- ---------- 2. Ciclo largo y procedencia de los pilones ----------
-- En un ciclo largo la cosecha se alarga y la poscosecha empieza después.
create or replace function public.cul_etapa_de(p_lote bigint, p_fecha date) returns integer language sql stable security definer set search_path = '' as $f$
  select case when l.trasplante_real is null then least(e.n, 3) else e.n end from public.cul_lotes l left join public.cul_lote_ciclo c on c.lote_id = l.id,
    lateral (select coalesce(max(x.numero), 1) n from public.cul_etapas x where x.localidad_id = l.localidad_id and x.numero > 1 and x.dia_inicio + case when x.numero = 8 then coalesce(c.dias_extra, 0) else 0 end <= p_fecha - coalesce(l.trasplante_real, l.fecha_trasplante)) e where l.id = p_lote;
$f$;
-- Guarda el lote con la procedencia de sus pilones y su ciclo, en un solo paso.
create or replace function public.cul_lote_guardar_ciclo(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_id bigint := public.cul_lote_guardar(p_loc, p_id, p); v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_antes integer; v_ex integer; v_m numeric := nullif(p->>'ciclo_meses', '')::numeric; v_v bigint := nullif(p->>'vivero_id', '')::bigint; v_p text := coalesce(nullif(p->>'procedencia', ''), 'PROPIA');
begin
  if v_p <> 'COMPRADA' then v_v := null; elsif v_v is null or not exists (select 1 from public.cul_viveros where id = v_v and localidad_id = p_loc) then raise exception 'Elige la pilonera que vendió los pilones.'; end if;
  if v_m is not null and v_m not between 3 and 14 then raise exception 'El ciclo va de 3 a 14 meses desde el trasplante.'; end if;
  v_ex := coalesce(greatest(0, round(v_m * 30.4)::integer - (select dia_fin from public.cul_etapas where localidad_id = p_loc and numero = 7)), 0);
  v_antes := coalesce((select dias_extra from public.cul_lote_ciclo where lote_id = v_id), 0);
  insert into public.cul_lote_ciclo (lote_id, organizacion_id, localidad_id, procedencia, vivero_id, ciclo_meses, dias_extra) values (v_id, v_org, p_loc, v_p, v_v, v_m, v_ex)
  on conflict (lote_id) do update set procedencia = excluded.procedencia, vivero_id = excluded.vivero_id, ciclo_meses = excluded.ciclo_meses, dias_extra = excluded.dias_extra;
  if v_ex <> v_antes then update public.cul_labores set dia = dia + v_ex - v_antes where lote_id = v_id and etapa = 8 and estado = 'PENDIENTE'; perform public.cul_fechas_int(v_id); end if;
  return v_id;
end;
$f$;

-- ---------- 3. Procesos: catálogo, registro y supervisión ----------
create or replace function public.cul_proceso_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); x public.cul_procesos; c jsonb; k text; v_ks text[] := '{}'; v_id bigint; v_b text := p->>'bloque'; v_n text := upper(nullif(trim(p->>'nombre'), '')); d1 integer := nullif(p->>'dia_desde', '')::integer; d2 integer := nullif(p->>'dia_hasta', '')::integer;
begin
  perform public.cul_exige(v_org);
  if (p->>'id') is not null then select * into x from public.cul_procesos where id = (p->>'id')::bigint and localidad_id = p_loc; if x.id is null then raise exception 'El proceso no existe.'; end if; end if;
  if v_n is null then raise exception 'Escribe el nombre del proceso.'; end if; if exists (select 1 from public.cul_procesos where localidad_id = p_loc and nombre = v_n and id is distinct from x.id) then raise exception 'Ya existe un proceso con ese nombre.'; end if;
  if v_b is null or v_b not in ('EXTERNA', 'A', 'B', 'C', 'D') then raise exception 'Elige el área o la etapa.'; end if;
  if d1 is not null and d2 is not null and d2 < d1 then raise exception 'El día final no puede ser anterior al inicial.'; end if;
  if x.fuente is null then
    if jsonb_typeof(p->'campos') is distinct from 'array' or jsonb_array_length(p->'campos') = 0 then raise exception 'Agrega al menos un dato para anotar.'; end if;
    for c in select * from jsonb_array_elements(p->'campos') loop
      k := c->>'k'; if k is null or k !~ '^[a-z][a-z0-9_]*$' or k = any (v_ks) then raise exception 'Hay un dato repetido o sin nombre.'; end if; v_ks := v_ks || k;
      if nullif(trim(c->>'t'), '') is null or coalesce(c->>'tipo', '') not in ('num', 'sel', 'si', 'txt', 'vivero') then raise exception 'Cada dato lleva nombre y tipo.'; end if;
      if c->>'tipo' = 'sel' and jsonb_array_length(coalesce(c->'op', '[]')) < 2 then raise exception '%: escribe al menos dos opciones.', c->>'t'; end if;
      if (c->>'min')::numeric > (c->>'max')::numeric then raise exception '%: el mínimo es mayor que el máximo.', c->>'t'; end if;
    end loop;
  end if;
  if x.id is null then
    perform pg_advisory_xact_lock(hashtextextended('cul_procesos' || p_loc, 0));
    insert into public.cul_procesos (organizacion_id, localidad_id, codigo, zona, bloque, ambito, nombre) values (v_org, p_loc, (select coalesce(max(codigo), 0) + 1 from public.cul_procesos where localidad_id = p_loc), case when v_b = 'EXTERNA' then 'EXTERNA' else 'INTERNA' end, v_b, coalesce(nullif(p->>'ambito', ''), 'LOTE'), v_n) returning * into x;
  elsif coalesce(p->>'ambito', x.ambito) <> x.ambito and exists (select 1 from public.cul_registros where proceso_id = x.id) then raise exception 'El proceso ya tiene registros: no cambia entre lote y finca.'; end if;
  update public.cul_procesos set zona = case when v_b = 'EXTERNA' then 'EXTERNA' else 'INTERNA' end, bloque = v_b, ambito = coalesce(nullif(p->>'ambito', ''), ambito), nombre = v_n, descripcion = nullif(trim(p->>'descripcion'), ''), dia_desde = d1, dia_hasta = d2, cada_dias = coalesce(nullif(p->>'cada_dias', '')::integer, 0),
    sistemas = coalesce((select array_agg(y) from jsonb_array_elements_text(coalesce(p->'sistemas', '[]')) y), '{}'), campos = case when x.fuente is null then p->'campos' else campos end, suma = case when suma is not null and x.fuente is null and exists (select 1 from jsonb_array_elements_text(suma->'partes' || jsonb_build_array(suma->'total')) y where not (y = any (v_ks))) then null else suma end, activo = coalesce((p->>'activo')::boolean, activo) where id = x.id;
  return x.id;
end;
$f$;
create or replace function public.cul_registro_guardar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare r public.cul_registros; x public.cul_procesos; l public.cul_lotes; f date := public.cul_fecha((p->>'fecha')::date); c jsonb; v text; n numeric; v_f text[] := '{}'; v_d jsonb := '{}'; v_id bigint; v_finca bigint; t numeric; v_inv bigint := nullif(p->>'invernadero_id', '')::bigint; v_don bigint[];
begin
  if (p->>'id') is not null then select * into r from public.cul_registros where id = (p->>'id')::bigint for update; perform public.cul_exige(r.organizacion_id); if r.estado <> 'VIGENTE' then raise exception 'El registro está anulado.'; end if; if r.supervision = 'CONFORME' then raise exception 'El registro ya fue aprobado por la supervisión: no se cambia.'; end if; end if;
  select * into x from public.cul_procesos where id = coalesce(r.proceso_id, (p->>'proceso_id')::bigint); if x.id is null then raise exception 'Elige el proceso.'; end if; perform public.cul_exige(x.organizacion_id);
  if x.fuente = 'CORTES' then raise exception 'Este proceso se registra en Cosecha y clasificación.'; end if;
  if x.ambito = 'LOTE' then l := public.cul_lote_activo_int(coalesce(r.lote_id, (p->>'lote_id')::bigint)); if l.localidad_id <> x.localidad_id then raise exception 'Elige el lote.'; end if;
  else v_finca := coalesce(r.finca_id, (p->>'finca_id')::bigint); if not exists (select 1 from public.cul_fincas where id = v_finca and localidad_id = x.localidad_id) then raise exception 'Elige la finca.'; end if; end if;
  -- Un proceso de lote se hace en el invernadero donde estaban sus plantas ese día; uno de finca, en un invernadero de esa finca.
  if x.ambito = 'LOTE' then
    select coalesce(array_agg(distinct u.invernadero_id), '{}') into v_don from public.cul_ubicaciones u where u.lote_id = l.id and u.estado = 'VIGENTE' and u.fecha_entrada <= f and (u.fecha_salida is null or u.fecha_salida >= f);
    if v_inv is null and cardinality(v_don) = 1 then v_inv := v_don[1]; end if;
    if v_inv is null and cardinality(v_don) > 1 then raise exception 'Elige el invernadero: las plantas del lote % están en varios.', l.codigo; end if;
    if v_inv is not null and not (v_inv = any (v_don)) then raise exception 'El lote % no tenía plantas en ese invernadero el %.', l.codigo, to_char(f, 'DD/MM/YYYY'); end if;
  elsif v_inv is not null and not exists (select 1 from public.cul_invernaderos where id = v_inv and finca_id = v_finca) then raise exception 'Ese invernadero no es de la finca.'; end if;
  -- Se revisa cada dato contra lo que pide el proceso y se anota lo que quedó fuera.
  for c in select * from jsonb_array_elements(x.campos) loop
    v := nullif(trim(p->'datos'->>(c->>'k')), '');
    if v is null then if coalesce((c->>'req')::boolean, false) then raise exception 'Falta: %.', c->>'t'; end if; continue; end if;
    if c->>'tipo' = 'num' then
      begin n := v::numeric; exception when others then raise exception '%: escribe un número.', c->>'t'; end;
      if n < (c->>'min')::numeric or n > (c->>'max')::numeric then v_f := v_f || (c->>'t'); end if; v_d := v_d || jsonb_build_object(c->>'k', n);
    elsif c->>'tipo' = 'si' then
      if v not in ('true', 'false') then raise exception '%: responde sí o no.', c->>'t'; end if; if c ? 'bien' and (c->>'bien')::boolean <> v::boolean then v_f := v_f || (c->>'t'); end if; v_d := v_d || jsonb_build_object(c->>'k', v::boolean);
    elsif c->>'tipo' = 'sel' then
      if not (c->'op') ? v then raise exception '%: elige una opción de la lista.', c->>'t'; end if; if coalesce(c->'malo', '[]') ? v then v_f := v_f || (c->>'t'); end if; v_d := v_d || jsonb_build_object(c->>'k', v);
    elsif c->>'tipo' = 'vivero' then
      if not exists (select 1 from public.cul_viveros where id = v::bigint and localidad_id = x.localidad_id) then raise exception 'La pilonera no existe.'; end if; if exists (select 1 from public.cul_viveros where id = v::bigint and (not certificado or vence < f)) then v_f := v_f || (c->>'t'); end if; v_d := v_d || jsonb_build_object(c->>'k', v::bigint);
    else v_d := v_d || jsonb_build_object(c->>'k', upper(v)); end if;
  end loop;
  if x.suma is not null and v_d ? (x.suma->>'total') then
    select coalesce(sum((v_d->>y)::numeric), 0) into t from jsonb_array_elements_text(x.suma->'partes') y;
    if t > (v_d->>(x.suma->>'total'))::numeric then raise exception 'Lo clasificado (%) es más que lo recibido (%).', trim_scale(t), trim_scale((v_d->>(x.suma->>'total'))::numeric); end if;
  end if;
  if r.id is null then
    perform pg_advisory_xact_lock(hashtextextended('cul_registros' || x.localidad_id, 0));
    insert into public.cul_registros (organizacion_id, localidad_id, numero, proceso_id, lote_id, finca_id, fecha) values (x.organizacion_id, x.localidad_id, (select coalesce(max(numero), 0) + 1 from public.cul_registros where localidad_id = x.localidad_id), x.id, l.id, v_finca, f) returning id into v_id;
  else v_id := r.id; end if;
  update public.cul_registros set fecha = f, hora = nullif(p->>'hora', '')::time, etapa = case when l.id is not null then public.cul_etapa_de(l.id, f) end, invernadero_id = v_inv, datos = v_d, fuera = v_f, responsable = upper(nullif(trim(p->>'responsable'), '')), observaciones = nullif(trim(p->>'observaciones'), ''),
    supervision = case when r.supervision = 'POR CORREGIR' then 'CORREGIDO' else supervision end where id = v_id;
  return v_id;
end;
$f$;
-- Plantas por invernadero para el inventario y el Kardex: dónde está y dónde estuvo cada lote. Las lee también quien solo tiene Inventarios.
create or replace function public.cul_inventario_plantas(p_loc bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc);
begin
  if v_org is null or not (v_org = any (public.cul_inventario_orgs())) then raise exception 'No tienes permiso para ver el inventario de esta empresa.'; end if;
  return jsonb_build_object(
    'invernaderos', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'nombre', i.nombre, 'tipo', i.tipo, 'finca', f.nombre, 'estado', i.estado, 'capacidad', i.capacidad, 'camas', i.camas, 'area_m2', i.area_m2, 'etapas', i.etapas) order by i.codigo), '[]') from public.cul_invernaderos i join public.cul_fincas f on f.id = i.finca_id where i.localidad_id = p_loc),
    'ubicaciones', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'lote_id', u.lote_id, 'lote', l.codigo, 'lote_plantas', l.plantas, 'invernadero_id', u.invernadero_id, 'etapa', u.etapa, 'plantas', u.plantas, 'camas', u.camas, 'entra', u.fecha_entrada, 'sale', u.fecha_salida, 'motivo', u.motivo_salida, 'origen_id', u.origen_id) order by u.fecha_entrada, u.id), '[]') from public.cul_ubicaciones u join public.cul_lotes l on l.id = u.lote_id where u.localidad_id = p_loc and u.estado = 'VIGENTE' and l.estado <> 'ANULADO'),
    'editar', (select organizacion_id from public.localidades where id = p_loc) = any (public.cul_editables()),
    'lugares', (select coalesce(jsonb_agg(jsonb_build_object('etapa', etapa, 'invernadero_id', invernadero_id, 'bodega_id', bodega_id, 'bodega_fruta_id', bodega_fruta_id)), '[]') from public.cul_etapa_lugares where localidad_id = p_loc),
    'ciclos', (select coalesce(jsonb_agg(jsonb_build_object('lote_id', lote_id, 'dias_extra', dias_extra)), '[]') from public.cul_lote_ciclo where localidad_id = p_loc));
end;
$f$;
-- El supervisor aprueba el registro o pide corregirlo. Queda su nombre y la hora.
create or replace function public.cul_registro_supervisar(p_id bigint, p_resultado text, p_nota text default null) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.cul_registros;
begin
  select * into r from public.cul_registros where id = p_id for update; perform public.cul_exige(r.organizacion_id); if r.estado <> 'VIGENTE' then raise exception 'El registro está anulado.'; end if;
  if p_resultado not in ('CONFORME', 'POR CORREGIR') then raise exception 'Elige el resultado de la supervisión.'; end if;
  if nullif(trim(p_nota), '') is null and (p_resultado = 'POR CORREGIR' or cardinality(r.fuera) > 0) then raise exception 'Escribe qué se debe corregir o por qué se acepta fuera de rango.'; end if;
  update public.cul_registros set supervision = p_resultado, nota_supervision = nullif(trim(p_nota), ''), supervisor = (select nombre from public.perfiles where id = auth.uid()), fecha_supervision = now() where id = r.id;
end;
$f$;
create or replace function public.cul_registro_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.cul_registros;
begin
  select * into r from public.cul_registros where id = p_id for update; perform public.cul_exige(r.organizacion_id); if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if; if r.estado <> 'VIGENTE' then raise exception 'Ya está anulado.'; end if;
  update public.cul_registros set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = r.id;
end;
$f$;

-- ---------- 4. Procesos de partida ----------
create or replace function public.cul_procesos_base_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer;
begin
  insert into public.cul_procesos (organizacion_id, localidad_id, codigo, zona, bloque, ambito, nombre, descripcion, dia_desde, dia_hasta, cada_dias, sistemas, suma, fuente, campos)
  select v_org, p_loc, x.* from (values
    (1, 'EXTERNA', 'EXTERNA', 'LOTE', 'PROPAGACIÓN Y PILONEO', 'Pilones comprados a una pilonera certificada o hechos en un vivero exclusivo, para no traer virus desde el inicio.', -40::integer, 0::integer, 0, '{}'::text[], null::jsonb, null::text, '[{"k":"procedencia","t":"Procedencia","tipo":"sel","op":["COMPRADO A PILONERA","PRODUCIDO EN VIVERO PROPIO"],"req":true},{"k":"vivero_id","t":"Pilonera","tipo":"vivero"},{"k":"cantidad","t":"Pilones","tipo":"num","u":"PILONES","min":1,"req":true},{"k":"altura","t":"Altura","tipo":"num","u":"CM","min":12,"max":15},{"k":"hojas","t":"Hojas verdaderas","tipo":"num","u":"HOJAS","min":3,"max":4},{"k":"sanos","t":"Pilones sanos","tipo":"num","u":"%","min":95,"req":true},{"k":"certificado","t":"Con certificado sanitario","tipo":"si","bien":true}]'::jsonb),
    (2, 'EXTERNA', 'EXTERNA', 'FINCA', 'CAPTACIÓN Y RESERVORIO DE AGUA', 'Agua almacenada para el riego: nivel, limpieza y fuente.', null, null, 7, '{}'::text[], null::jsonb, null::text, '[{"k":"fuente","t":"Fuente","tipo":"sel","op":["POZO","LLUVIA","RÍO O NACIMIENTO","MUNICIPAL"],"req":true},{"k":"nivel","t":"Nivel del reservorio","tipo":"num","u":"%","min":30,"max":100,"req":true},{"k":"limpio","t":"Tapado y sin algas","tipo":"si","bien":true},{"k":"volumen","t":"Volumen usado","tipo":"num","u":"M3","min":0}]'::jsonb),
    (3, 'EXTERNA', 'EXTERNA', 'FINCA', 'CABEZAL DE RIEGO: BOMBAS Y FILTROS', 'Bombas, presión y lavado de los filtros antes de regar.', null, null, 1, '{}'::text[], null::jsonb, null::text, '[{"k":"presion_ent","t":"Presión de entrada","tipo":"num","u":"PSI","min":0,"req":true},{"k":"presion_sal","t":"Presión de salida","tipo":"num","u":"PSI","min":0,"req":true},{"k":"filtros","t":"Filtros de anillos o arena lavados","tipo":"si","bien":true},{"k":"fugas","t":"Hay fugas","tipo":"si","bien":false}]'::jsonb),
    (4, 'EXTERNA', 'EXTERNA', 'FINCA', 'SOLUCIÓN MADRE', 'Preparación de los tanques de fertilizante concentrado.', null, null, 7, '{}'::text[], null::jsonb, null::text, '[{"k":"tanque","t":"Tanque","tipo":"sel","op":["A · CALCIO Y MICROELEMENTOS","B · FOSFATOS Y SULFATOS","C · ÁCIDO"],"req":true},{"k":"mezcla","t":"Fertilizantes y kilos","tipo":"txt","req":true},{"k":"volumen","t":"Volumen","tipo":"num","u":"LITROS","min":1,"req":true},{"k":"ph","t":"pH del riego","tipo":"num","min":5.5,"max":6.5},{"k":"ce","t":"CE del riego","tipo":"num","u":"DS/M","min":1,"max":3.5}]'::jsonb),
    (5, 'EXTERNA', 'EXTERNA', 'FINCA', 'BARRERAS SANITARIAS Y ESCLUSA', 'Cuarto de desinfección, pediluvio, lavado de manos y doble puerta contra la mosca blanca y la paratrioza.', null, null, 1, '{}'::text[], null::jsonb, null::text, '[{"k":"desinfectante","t":"Pediluvio","tipo":"sel","op":["CAL","AMONIO CUATERNARIO","HIPOCLORITO","YODO","SIN DESINFECTANTE"],"malo":["SIN DESINFECTANTE"],"req":true},{"k":"lavamanos","t":"Lavamanos con agua y jabón","tipo":"si","bien":true},{"k":"puerta","t":"Doble puerta cerrada","tipo":"si","bien":true},{"k":"malla","t":"Malla sin roturas","tipo":"si","bien":true}]'::jsonb),
    (6, 'EXTERNA', 'EXTERNA', 'FINCA', 'INGRESO DE PERSONAS Y VISITAS', 'Bitácora de quién entra a la nave y si cumplió la desinfección.', null, null, 0, '{}'::text[], null::jsonb, null::text, '[{"k":"persona","t":"Persona","tipo":"txt","req":true},{"k":"procedencia","t":"De dónde viene","tipo":"txt","req":true},{"k":"otro_cultivo","t":"Estuvo hoy en otro cultivo","tipo":"si","bien":false},{"k":"desinfeccion","t":"Pasó por pediluvio y lavado de manos","tipo":"si","bien":true},{"k":"ropa","t":"Usó bata o ropa limpia","tipo":"si","bien":true}]'::jsonb),
    (7, 'EXTERNA', 'EXTERNA', 'FINCA', 'MANEJO DE DESECHOS VEGETALES', 'Compost o entierro de podas y plantas enfermas en una zona alejada.', null, null, 7, '{}'::text[], null::jsonb, null::text, '[{"k":"material","t":"Material","tipo":"sel","op":["PODA Y DESHOJE","PLANTAS ENFERMAS","FRUTA DE RECHAZO","RASTROJO"],"req":true},{"k":"kg","t":"Peso","tipo":"num","u":"KG","min":0,"req":true},{"k":"metodo","t":"Manejo","tipo":"sel","op":["COMPOSTAJE","ENTIERRO EN FOSA","SOLARIZADO EN BOLSA","ENTREGA A RECOLECTOR","A LA INTEMPERIE"],"malo":["A LA INTEMPERIE"],"req":true},{"k":"viento","t":"Lejos de la nave y a favor del viento","tipo":"si","bien":true}]'::jsonb),
    (8, 'EXTERNA', 'EXTERNA', 'LOTE', 'CENTRO DE ACOPIO Y CLASIFICACIÓN', 'Recepción, limpieza, clasificación en primera, segunda y tercera, encajado y enfriamiento.', 75, null, 3, '{}'::text[], '{"total":"recibido","partes":["primera","segunda","tercera","descarte"]}'::jsonb, null::text, '[{"k":"recibido","t":"Recibido","tipo":"num","u":"KG","min":1,"req":true},{"k":"primera","t":"Primera","tipo":"num","u":"KG","min":0},{"k":"segunda","t":"Segunda","tipo":"num","u":"KG","min":0},{"k":"tercera","t":"Tercera","tipo":"num","u":"KG","min":0},{"k":"descarte","t":"Descarte","tipo":"num","u":"KG","min":0},{"k":"color","t":"Color","tipo":"sel","op":["VERDE MADURO","PINTÓN","ROJO"],"req":true},{"k":"temperatura","t":"Temperatura al enfriar","tipo":"num","u":"°C","min":10,"max":13},{"k":"destino","t":"Destino","tipo":"sel","op":["LA TERMINAL","CENMA","SUPERMERCADO","PLANTA EXPORTADORA","OTRO MERCADO"],"req":true},{"k":"limpieza","t":"Fruta y cajas limpias","tipo":"si","bien":true}]'::jsonb),
    (9, 'INTERNA', 'A', 'LOTE', 'DESINFECCIÓN DEL SUELO O SUSTRATO', 'Solarización, producto biológico o químico antes de sembrar.', -45, 5, 0, '{}'::text[], null::jsonb, null::text, '[{"k":"metodo","t":"Método","tipo":"sel","op":["SOLARIZACIÓN","PRODUCTO BIOLÓGICO","PRODUCTO QUÍMICO","VAPOR"],"req":true},{"k":"producto","t":"Producto y dosis","tipo":"txt"},{"k":"dias","t":"Duración","tipo":"num","u":"DÍAS","min":1,"req":true},{"k":"temperatura","t":"Temperatura del suelo","tipo":"num","u":"°C"}]'::jsonb),
    (10, 'INTERNA', 'A', 'LOTE', 'CAMELLONES, CINTA DE RIEGO Y ACOLCHADO', 'Levantar camellones, colocar el goteo y cubrir con plástico para conservar humedad y evitar malezas.', -20, 5, 0, '{}'::text[], null::jsonb, null::text, '[{"k":"alto","t":"Alto del camellón","tipo":"num","u":"CM","min":20,"max":40,"req":true},{"k":"cinta","t":"Cinta probada y sin fugas","tipo":"si","bien":true},{"k":"mulch","t":"Acolchado","tipo":"sel","op":["PLATA Y NEGRO","NEGRO","BLANCO Y NEGRO","SIN ACOLCHADO"],"malo":["SIN ACOLCHADO"],"req":true}]'::jsonb),
    (11, 'INTERNA', 'A', 'LOTE', 'TRASPLANTE, ENRAIZADOR Y PREVENTIVOS', 'Pilón de 3 a 4 hojas y de 12 a 15 cm, con enraizador y preventivo contra el mal del talluelo.', 0, 15, 0, '{}'::text[], null::jsonb, null::text, '[{"k":"hojas","t":"Hojas verdaderas","tipo":"num","u":"HOJAS","min":3,"max":4,"req":true},{"k":"altura","t":"Altura del pilón","tipo":"num","u":"CM","min":12,"max":15,"req":true},{"k":"enraizador","t":"Enraizador","tipo":"txt","req":true},{"k":"preventivo","t":"Preventivo contra mal del talluelo","tipo":"txt","req":true},{"k":"prendimiento","t":"Plantas prendidas","tipo":"num","u":"%","min":95,"max":100}]'::jsonb),
    (12, 'INTERNA', 'B', 'LOTE', 'TUTOREO CON RAFIA', 'Guiar la planta en vertical con rafia desde el emparrillado.', 15, null, 14, '{}'::text[], null::jsonb, null::text, '[{"k":"sistema","t":"Sistema","tipo":"sel","op":["RAFIA AL EMPARRILLADO","ESTACA Y PITA","MALLA"],"req":true},{"k":"plantas","t":"Plantas guiadas","tipo":"num","u":"%","min":90,"max":100,"req":true},{"k":"firme","t":"Emparrillado firme","tipo":"si","bien":true}]'::jsonb),
    (13, 'INTERNA', 'B', 'LOTE', 'PODA DE FORMACIÓN Y DESBROTE', 'Quitar cada semana los brotes axilares y dejar uno o dos tallos.', 15, null, 7, '{}'::text[], null::jsonb, null::text, '[{"k":"tallos","t":"Tallos por planta","tipo":"num","u":"TALLOS","min":1,"max":2,"req":true},{"k":"brotes","t":"Brotes por planta","tipo":"num","u":"BROTES","min":0},{"k":"herramienta","t":"Herramienta desinfectada","tipo":"si","bien":true}]'::jsonb),
    (14, 'INTERNA', 'B', 'LOTE', 'VENTILACIÓN Y MANEJO DE CORTINAS', 'Abrir y cerrar cortinas y ventanas cenitales para evitar la condensación que favorece tizón tardío y cenicilla.', 0, null, 1, array['INVERNADERO','MACROTÚNEL']::text[], null::jsonb, null::text, '[{"k":"modo","t":"Manejo","tipo":"sel","op":["MANUAL","AUTOMÁTICO"],"req":true},{"k":"cortinas","t":"Cortinas laterales","tipo":"sel","op":["ABIERTAS","A MEDIAS","CERRADAS"],"req":true},{"k":"cenital","t":"Ventana cenital","tipo":"sel","op":["ABIERTA","CERRADA","NO TIENE"],"req":true},{"k":"temperatura","t":"Temperatura","tipo":"num","u":"°C","min":15,"max":30,"req":true},{"k":"humedad","t":"Humedad","tipo":"num","u":"%","min":60,"max":70,"req":true},{"k":"condensacion","t":"Hay condensación","tipo":"si","bien":false}]'::jsonb),
    (15, 'INTERNA', 'C', 'LOTE', 'POLINIZACIÓN', 'Vibrar los tutores, usar soplador o abejorros, con la humedad controlada para que el polen no se apelmace.', 45, null, 3, '{}'::text[], null::jsonb, null::text, '[{"k":"metodo","t":"Método","tipo":"sel","op":["VIBRACIÓN DE TUTORES","SOPLADOR","ABEJORROS","VIENTO NATURAL"],"req":true},{"k":"humedad","t":"Humedad","tipo":"num","u":"%","min":50,"max":75,"req":true},{"k":"cuajado","t":"Cuajado","tipo":"num","u":"%","min":70,"max":100}]'::jsonb),
    (16, 'INTERNA', 'C', 'LOTE', 'RALEO DE FRUTOS', 'Elegir los frutos de cada racimo para tener calibres parejos.', 45, null, 14, '{}'::text[], null::jsonb, null::text, '[{"k":"frutos","t":"Frutos por racimo","tipo":"num","u":"FRUTOS","min":3,"max":6,"req":true},{"k":"quitados","t":"Frutos retirados por planta","tipo":"num","u":"FRUTOS","min":0}]'::jsonb),
    (17, 'INTERNA', 'C', 'LOTE', 'DESHOJE SANITARIO', 'Quitar las hojas viejas de abajo para que circule el aire.', 45, null, 14, '{}'::text[], null::jsonb, null::text, '[{"k":"hojas","t":"Hojas bajeras por planta","tipo":"num","u":"HOJAS","min":0,"max":3,"req":true},{"k":"herramienta","t":"Herramienta desinfectada","tipo":"si","bien":true},{"k":"retirado","t":"Hojas fuera de la nave","tipo":"si","bien":true}]'::jsonb),
    (18, 'INTERNA', 'D', 'LOTE', 'CORTE ESCALONADO', 'Dos o tres cortes por semana. El punto de corte depende de la distancia al mercado. Se registra en Cosecha y clasificación.', 85, null, 3, '{}'::text[], null::jsonb, 'CORTES'::text, '[]'::jsonb),
    (19, 'INTERNA', 'D', 'LOTE', 'BAJADA DE PLANTA (DESCUELGUE)', 'Soltar rafia y acostar el tallo para mantener la fruta a una altura cómoda.', 75, null, 14, array['INVERNADERO','MACROTÚNEL']::text[], null::jsonb, null::text, '[{"k":"bajada","t":"Rafia soltada","tipo":"num","u":"CM","min":10,"max":60,"req":true},{"k":"altura","t":"Altura de la zona de corte","tipo":"num","u":"M","min":1,"max":2},{"k":"tallo","t":"Tallo acostado sobre el camellón","tipo":"si","bien":true}]'::jsonb)) x(codigo, zona, bloque, ambito, nombre, descripcion, d1, d2, cada, sistemas, suma, fuente, campos)
  where not exists (select 1 from public.cul_procesos y where y.localidad_id = p_loc and (y.codigo = x.codigo or y.nombre = x.nombre)); get diagnostics n = row_count;
  -- Labores que faltaban en la plantilla del calendario: valen para los lotes nuevos.
  insert into public.cul_labores_base (organizacion_id, localidad_id, etapa, ruta, dia, nombre, tipo)
  select v_org, p_loc, x.* from (values (2, 'AMBAS', -15, 'DESINFECTAR EL SUELO: SOLARIZACIÓN O PRODUCTO', 'LABOR'), (3, 'AMBAS', 0, 'APLICAR ENRAIZADOR Y PREVENTIVO CONTRA MAL DEL TALLUELO', 'NUTRICIÓN'), (5, 'AMBAS', 45, 'DESHOJE SANITARIO DE HOJAS BAJERAS', 'LABOR'), (7, 'AMBAS', 90, 'BAJAR LA PLANTA: DESCUELGUE', 'LABOR')) x(e, r, d, n, t)
  where exists (select 1 from public.cul_labores_base y where y.localidad_id = p_loc) and not exists (select 1 from public.cul_labores_base y where y.localidad_id = p_loc and y.nombre = x.n);
  return n;
end;
$f$;
do $$ declare r record; begin for r in select localidad_id from public.cul_parametros p where exists (select 1 from public.cul_etapas e where e.localidad_id = p.localidad_id) loop perform public.cul_procesos_base_int(r.localidad_id); end loop; end $$;

-- Datos ficticios de los lotes de ejemplo.
create or replace function public.cul_ejemplo_procesos_int(p_loc bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare h date := public.cul_hoy(); v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_f bigint := (select id from public.cul_fincas where localidad_id = p_loc and es_ejemplo order by id desc limit 1); x public.cul_procesos; l record; c jsonb; d jsonb; v_id bigint; k integer; v numeric; t integer; v_v bigint; m integer := 0;
begin
  insert into public.cul_viveros (organizacion_id, localidad_id, codigo, nombre, registro, certificado, vence, ubicacion) select v_org, p_loc, coalesce(max(codigo), 0) + 1, 'PILONERA DE EJEMPLO', 'EJ-0001', true, h + 200, 'DATOS FICTICIOS' from public.cul_viveros where localidad_id = p_loc
  on conflict (localidad_id, nombre) do update set certificado = true, vence = excluded.vence returning id into v_v;
  insert into public.cul_lote_ciclo (lote_id, organizacion_id, localidad_id, procedencia, vivero_id) select id, v_org, p_loc, case when ruta = 'SEMILLA' then 'COMPRADA' else 'PROPIA' end, case when ruta = 'SEMILLA' then v_v end from public.cul_lotes where localidad_id = p_loc and es_ejemplo on conflict do nothing;
  for x in select * from public.cul_procesos where localidad_id = p_loc and activo and fuente is null order by codigo loop
    for l in select z.id, z.codigo, z.plantas, h - coalesce(z.trasplante_real, z.fecha_trasplante) ddt, z.fecha_siembra from public.cul_lotes z where x.ambito = 'LOTE' and z.localidad_id = p_loc and z.es_ejemplo and (x.sistemas = '{}' or z.sistema = any (x.sistemas)) union all select null, 'FINCA', 0, 0, h - 60 where x.ambito = 'FINCA' loop
      continue when l.ddt < coalesce(x.dia_desde, -999) or (x.cada_dias > 0 and l.ddt > coalesce(x.dia_hasta, 9999));
      for k in 0..case when x.cada_dias = 0 then 0 when x.ambito = 'FINCA' then 3 else 1 end loop
        t := case when x.cada_dias = 0 and x.ambito = 'LOTE' then greatest(0, l.ddt - least(coalesce(x.dia_hasta, 0), l.ddt)) else k * greatest(x.cada_dias, 1) + case when l.codigo = 'EJ-04' and x.cada_dias > 1 then x.cada_dias + 2 else 0 end end;
        continue when h - t < l.fecha_siembra; m := m + 1; d := '{}';
        for c in select * from jsonb_array_elements(x.campos) loop
          if c->>'tipo' = 'num' then v := case when c ? 'min' and c ? 'max' then round(((c->>'min')::numeric + (c->>'max')::numeric) / 2, 1) when c ? 'min' then (c->>'min')::numeric + 4 else 40 end; v := coalesce(case c->>'k' when 'cantidad' then l.plantas when 'hojas' then 4 when 'presion_ent' then 28 when 'presion_sal' then 22 end, v); if c->>'k' = 'humedad' and l.codigo = 'EJ-04' then v := 84; end if;
            d := d || jsonb_build_object(c->>'k', case when x.suma is null then v when c->>'k' = 'recibido' then 1000 when c->>'k' = 'primera' then 620 when c->>'k' = 'segunda' then 240 when c->>'k' = 'tercera' then 90 when c->>'k' = 'descarte' then 50 else v end);
          elsif c->>'tipo' = 'si' then d := d || jsonb_build_object(c->>'k', coalesce((c->>'bien')::boolean, true)); elsif c->>'tipo' = 'sel' then d := d || jsonb_build_object(c->>'k', c->'op'->>0); elsif c->>'tipo' = 'vivero' then d := d || jsonb_build_object(c->>'k', v_v); else d := d || jsonb_build_object(c->>'k', 'DATO DE EJEMPLO'); end if;
        end loop;
        v_id := public.cul_registro_guardar(jsonb_build_object('proceso_id', x.id, 'lote_id', l.id, 'finca_id', case when l.id is null then v_f end, 'fecha', h - t, 'datos', d, 'responsable', 'ENCARGADO DE EJEMPLO'));
        if t > 1 and (select cardinality(fuera) from public.cul_registros where id = v_id) = 0 then perform public.cul_registro_supervisar(v_id, 'CONFORME', null); elsif m % 9 = 0 then perform public.cul_registro_supervisar(v_id, 'POR CORREGIR', 'Dato de ejemplo por corregir.'); end if;
      end loop;
    end loop;
  end loop;
end;
$f$;
do $$
declare v_def text; x record;
begin
  for x in select * from (values ('    delete from public.cul_invernaderos where localidad_id = p_loc and es_ejemplo;', '    delete from public.cul_registros r using public.cul_fincas f where f.id = r.finca_id and f.localidad_id = p_loc and f.es_ejemplo;
    delete from public.cul_invernaderos where localidad_id = p_loc and es_ejemplo;'), ('  perform public.cul_ejemplo_apoyo_int(p_loc);', '  perform public.cul_ejemplo_apoyo_int(p_loc);
  perform public.cul_ejemplo_procesos_int(p_loc);')) r(viejo, nuevo) loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into v_def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cul_ejemplo'; x.viejo := replace(x.viejo, chr(13), ''); x.nuevo := replace(x.nuevo, chr(13), ''); continue when position(x.nuevo in v_def) > 0;
    if v_def is null or (length(v_def) - length(replace(v_def, x.viejo, ''))) <> length(x.viejo) then raise exception 'No se pudo actualizar cul_ejemplo: su texto no es el esperado.'; end if;
    execute replace(v_def, x.viejo, x.nuevo);
  end loop;
  -- Las empresas que carguen después los catálogos base también reciben los procesos.
  select replace(pg_get_functiondef(p.oid), chr(13), '') into v_def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cul_catalogos_base';
  if position('cul_procesos_base_int' in v_def) = 0 then
    if (length(v_def) - length(replace(v_def, '  return n;', ''))) <> length('  return n;') then raise exception 'No se pudo actualizar cul_catalogos_base: su texto no es el esperado.'; end if;
    execute replace(v_def, '  return n;', '  perform public.cul_procesos_base_int(p_loc);' || chr(10) || '  return n;');
  end if;
end $$;

-- ---------- 5. Permisos y menú ----------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cul_etapa_de', 'cul_lote_guardar_ciclo', 'cul_proceso_guardar', 'cul_inventario_plantas', 'cul_registro_guardar', 'cul_registro_supervisar', 'cul_registro_anular', 'cul_procesos_base_int', 'cul_ejemplo_procesos_int') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.firma);
    if f.proname not like '%\_int' and f.proname <> 'cul_etapa_de' then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, x.g, x.s, x.c, x.n, (select coalesce(max(orden), 0) from public.opciones_sistema) + x.o from public.modulos_sistema m, (values ('catalogos', 'Plantilla del cultivo', 'cul-procesos', 'Procesos internos y externos', 1), ('catalogos', 'Fincas y variedades', 'cul-viveros', 'Piloneras', 2), ('mantenimientos', 'Controles', 'cul-bitacora', 'Procesos por área', 3)) as x(g, s, c, n, o)
where m.siglas = 'CUL' and not exists (select 1 from public.opciones_sistema y where y.modulo_id = m.id and y.clave = x.c);

notify pgrst, 'reload schema';
select 'Cultivo: procesos internos y externos, piloneras, supervisión y ciclo largo instalados.' resultado;
