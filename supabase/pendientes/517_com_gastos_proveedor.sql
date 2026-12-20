-- 517 · Importaciones: cada gasto de la póliza queda ligado a un proveedor real del catálogo.
-- Si el emisor de la factura no existe en Proveedores, se crea con su NIT validado: dígito verificador
-- (módulo 11, «K» cuando da 10) y, si el NIT aparece en las compras de la SAT de la empresa, con el nombre
-- que reporta la SAT. Requiere los scripts 514 y 515. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

alter table public.com_gastos add column if not exists proveedor_id bigint references public.proveedores (id) on delete set null;
create index if not exists com_gastos_proveedor_idx on public.com_gastos (proveedor_id);

-- NIT de Guatemala sin guiones ni espacios, en mayúsculas.
create or replace function public.nit_normal(p text) returns text language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(coalesce(p, ''), '[^0-9Kk]', '', 'g')), '');
$$;

-- Dígito verificador del NIT (módulo 11).
create or replace function public.nit_valido(p text) returns boolean language plpgsql immutable set search_path = '' as $$
declare s text := public.nit_normal(p); c text; v_suma integer := 0; r integer;
begin
  if s is null or length(s) < 2 or s = 'CF' then return false; end if;
  c := left(s, -1);
  if c !~ '^[0-9]+$' then return false; end if;
  for i in 1 .. length(c) loop v_suma := v_suma + substr(c, length(c) - i + 1, 1)::integer * (i + 1); end loop;
  r := (11 - (v_suma % 11)) % 11;
  return right(s, 1) = case when r = 10 then 'K' else r::text end;
end;
$$;

-- Busca el proveedor de la empresa por su NIT; si no existe, lo crea. Devuelve el proveedor y si es nuevo.
create or replace function public.com_proveedor_por_nit(p_loc bigint, p_nit text, p_nombre text)
returns table (id bigint, codigo integer, nombre_comercial text, nit text, nuevo boolean, nombre_sat boolean)
language plpgsql security definer set search_path = '' as $$
declare v_nit text := public.nit_normal(p_nit); v_org bigint; v_sat text; v_nombre text; v_id bigint; v_cod integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para crear proveedores.'; end if;
  if not public.nit_valido(v_nit) then raise exception 'El NIT % no es válido: revisa el dígito verificador.', coalesce(p_nit, '(vacío)'); end if;
  select l.organizacion_id into v_org from public.localidades l where l.id = p_loc;
  if v_org is null then raise exception 'La empresa no existe.'; end if;
  if not exists (select 1 from public.perfiles u where u.id = (select auth.uid()))
     then raise exception 'Sesión no válida.'; end if;

  select p.id into v_id from public.proveedores p
   where p.localidad_id = p_loc and public.nit_normal(p.nit) = v_nit order by (p.estado = 'ACTIVO') desc, p.id limit 1;
  if v_id is not null then
    return query select p.id, p.codigo::integer, p.nombre_comercial, p.nit, false, false from public.proveedores p where p.id = v_id;
    return;
  end if;

  select s.nombre_emisor into v_sat from public.carga_sat_lineas s
   where s.localidad_id = p_loc and public.nit_normal(s.nit_emisor) = v_nit and coalesce(s.nombre_emisor, '') <> '' order by s.id desc limit 1;
  v_nombre := upper(trim(coalesce(nullif(trim(v_sat), ''), nullif(trim(p_nombre), ''))));
  if v_nombre is null then raise exception 'Escribe el nombre del proveedor con NIT %.', v_nit; end if;

  perform pg_advisory_xact_lock(hashtext('proveedores-' || p_loc));
  select coalesce(max(p.codigo), 0)::integer + 1 into v_cod from public.proveedores p where p.localidad_id = p_loc and p.codigo < 999999;
  insert into public.proveedores (organizacion_id, localidad_id, codigo, nombre_comercial, nombre_fiscal, nit, concepto_gastos, nacional, estado, origen, pendiente_revisar)
  values (v_org, p_loc, v_cod, v_nombre, v_nombre, v_nit, 'GASTOS DE IMPORTACIÓN', true, 'ACTIVO', 'GASTOS PÓLIZA', true)
  returning proveedores.id into v_id;
  return query select v_id, v_cod, v_nombre, v_nit, true, v_sat is not null;
end;
$$;
revoke execute on function public.com_proveedor_por_nit(bigint, text, text) from public, anon;
grant execute on function public.com_proveedor_por_nit(bigint, text, text) to authenticated;

-- Gastos de la póliza: guarda también el proveedor del catálogo (igual que el script 515).
create or replace function public.com_gastos_actualizar(p_poliza bigint, p_nuevos jsonb, p_quitar bigint[], p_lineas jsonb, p_totales jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare p public.com_polizas; x jsonb; v_n integer := 0; v_q integer := 0;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cambiar los gastos de la póliza.'; end if;
  select * into p from public.com_polizas where id = p_poliza for update;
  if p.id is null then raise exception 'La póliza no existe.'; end if;
  if p.estado not in ('REGISTRADA', 'LIQUIDADA') then raise exception 'La póliza % está %: sus gastos ya no cambian.', p.numero, lower(p.estado); end if;
  if p.estado = 'LIQUIDADA' and exists (select 1 from public.partidas_generadas g join public.partidas t on t.id = g.partida_id and t.estado = 'VIGENTE'
      where g.localidad_id = p.localidad_id and g.origen = 'IMPORTACIÓN' and g.referencia_id = p.id) then
    raise exception 'La póliza % ya tiene partida contable: anúlala antes de cambiar sus gastos.', p.numero;
  end if;
  perform set_config('fin.comercio', 'si', true);
  if p_quitar is not null and array_length(p_quitar, 1) > 0 then
    delete from public.com_gastos where poliza_id = p.id and id = any (p_quitar);
    get diagnostics v_q = row_count;
  end if;
  for x in select * from jsonb_array_elements(coalesce(p_nuevos, '[]'::jsonb)) loop
    insert into public.com_gastos (poliza_id, tipo, proveedor, documento, fecha, monto_q, iva_q, al_costo, nit, autorizacion, serie, numero_factura, moneda,
      total_factura, origen, extras, xml_ruta, xml_nombre, pdf_ruta, pdf_nombre, registrado_por, proveedor_id)
    values (p.id, x->>'tipo', x->>'proveedor', x->>'documento', coalesce((x->>'fecha')::date, current_date), (x->>'monto_q')::numeric, coalesce((x->>'iva_q')::numeric, 0),
      coalesce((x->>'al_costo')::boolean, true), x->>'nit', x->>'autorizacion', x->>'serie', x->>'numero_factura', coalesce(x->>'moneda', 'GTQ'),
      (x->>'total_factura')::numeric, coalesce(x->>'origen', 'MANUAL'), coalesce(x->'extras', '{}'::jsonb), x->>'xml_ruta', x->>'xml_nombre', x->>'pdf_ruta', x->>'pdf_nombre', v_quien, (x->>'proveedor_id')::bigint);
    v_n := v_n + 1;
  end loop;
  if p.estado = 'LIQUIDADA' then
    for x in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
      update public.com_poliza_lineas set gastos_q = (x->>'gastos_q')::numeric, costo_total_q = (x->>'costo_total_q')::numeric, costo_unitario_q = (x->>'costo_unitario_q')::numeric
       where id = (x->>'id')::bigint and poliza_id = p.id;
    end loop;
    update public.com_polizas set gastos_q = (p_totales->>'gastos_q')::numeric, costo_total_q = (p_totales->>'costo_total_q')::numeric where id = p.id;
  end if;
  perform set_config('fin.comercio', '', true);
  return v_n + v_q;
end;
$$;
revoke execute on function public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb) from public, anon;
grant execute on function public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
select 'Importaciones · proveedor de los gastos de la póliza aplicado' as resultado;
