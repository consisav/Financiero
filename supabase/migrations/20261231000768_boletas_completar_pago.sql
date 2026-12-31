-- 768 · Boletas de pago · completar una boleta «Pendiente de aplicar» en un solo paso.
--   Con el proveedor y su cuenta bancaria, en una sola operación (se guarda todo o no se guarda nada):
--     1. registra el proveedor si es nuevo y su cuenta bancaria (la principal u otra adicional),
--     2. guarda en la boleta el proveedor, las facturas que paga y la cuenta contable de lo que no es de facturas,
--     3. crea la nota de débito y su partida, y rebaja la cuenta por pagar.
--   Usa las funciones que ya existen (694 a 764): no las cambia. Se puede ejecutar las veces que haga falta.

-- La cuenta sin guiones, espacios ni ceros a la izquierda: así se compara con las ya registradas.
create or replace function public.banco_cuenta_norm(p text) returns text language sql immutable set search_path = ''
as $$ select nullif(ltrim(upper(regexp_replace(coalesce(p, ''), '[^0-9A-Za-z]', '', 'g')), '0'), '') $$;

create or replace function public.banco_boleta_completar(p jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_id bigint := nullif(p -> 'boleta' ->> 'id', '')::bigint; b public.banco_boletas; v_bol jsonb := p -> 'boleta'; x jsonb; n jsonb; pr public.proveedores; v_i integer; v_cta text; v_banco bigint; v_dueno text; v_g jsonb; v_c jsonb;
  v_sal jsonb := '[]'::jsonb; v_que text; v_nuevo boolean; v_vieja text; v_fac integer; v_val numeric;
begin
  select * into b from public.banco_boletas where id = v_id for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.estado <> 'REGISTRADA' then raise exception 'La boleta del lote % está anulada.', b.lote; end if;
  if exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO') then raise exception 'La boleta del lote % ya está contabilizada.', b.lote; end if;

  for x in select e from jsonb_array_elements(coalesce(p -> 'proveedores', '[]'::jsonb)) e loop
    v_i := (x ->> 'linea')::integer - 1; v_nuevo := false; v_que := null; v_cta := nullif(trim(x ->> 'cuenta'), ''); v_banco := nullif(x ->> 'banco_id', '')::bigint; pr := null;
    if v_i < 0 or v_bol -> 'lineas' -> v_i is null then raise exception 'La boleta no tiene la línea %.', v_i + 1; end if;
    if nullif(x ->> 'tipo_cuenta', '') is not null and x ->> 'tipo_cuenta' not in ('MONETARIA', 'AHORRO') then raise exception 'El tipo de cuenta debe ser monetaria o de ahorro.'; end if;
    if v_banco is not null and not exists (select 1 from public.bancos where id = v_banco and localidad_id = b.localidad_id) then raise exception 'El banco no es del catálogo de la empresa.'; end if;
    -- 1. El proveedor: el del catálogo o uno nuevo, que queda señalado para terminar su ficha.
    n := x -> 'nuevo';
    if jsonb_typeof(n) = 'object' then
      if nullif(trim(n ->> 'nombre'), '') is null then raise exception 'Escribe el nombre del proveedor nuevo.'; end if;
      select q.* into pr from public.proveedores q where q.localidad_id = b.localidad_id and ((nullif(trim(n ->> 'nit'), '') is not null and public.banco_cuenta_norm(q.nit) = public.banco_cuenta_norm(n ->> 'nit') and public.banco_cuenta_norm(q.nit) <> 'CF') or upper(trim(q.nombre_comercial)) = upper(trim(n ->> 'nombre'))) order by (q.estado = 'ACTIVO') desc, q.id limit 1;
      if pr.id is not null then raise exception 'Ese proveedor ya existe: % — %. Elígelo en la lista.', pr.nombre_comercial, pr.codigo; end if;
      insert into public.proveedores (organizacion_id, localidad_id, codigo, nit, nombre_comercial, concepto_gastos, forma_pago, pendiente_revisar)
      values (b.organizacion_id, b.localidad_id, null, nullif(trim(n ->> 'nit'), ''), trim(n ->> 'nombre'), coalesce(nullif(trim(n ->> 'concepto'), ''), 'COMPRAS Y SERVICIOS'), case when v_cta is null then 'CHEQUE' else 'TRANSFERENCIA' end, true) returning * into pr;
      v_nuevo := true;
    else
      select q.* into pr from public.proveedores q where q.id = nullif(x ->> 'proveedor_id', '')::bigint and q.localidad_id = b.localidad_id for update;
      if pr.id is null then raise exception 'Elige el proveedor de la línea %.', v_i + 1; end if;
      if pr.estado = 'BLOQUEADO' then raise exception 'El proveedor % está bloqueado.', pr.nombre_comercial; end if;
    end if;
    -- 2. Su cuenta bancaria. Si ya tenía otra, la nueva la reemplaza solo cuando se pide; si no, queda como adicional.
    if v_cta is not null then
      if length(coalesce(public.banco_cuenta_norm(v_cta), '')) < 4 then raise exception 'Revisa el número de la cuenta bancaria de %.', pr.nombre_comercial; end if;
      if v_banco is null then raise exception 'Elige el banco de la cuenta de %.', pr.nombre_comercial; end if;
      if not coalesce((p ->> 'confirmar_cuenta')::boolean, false) then
        select string_agg(distinct z.nom, ', ') into v_dueno from (
          select q.nombre_comercial || ' — ' || q.codigo nom from public.proveedores q where q.localidad_id = b.localidad_id and q.id <> pr.id and q.estado <> 'INACTIVO' and public.banco_cuenta_norm(q.cuenta_bancaria) = public.banco_cuenta_norm(v_cta)
          union select q.nombre_comercial || ' — ' || q.codigo from public.banco_boleta_cuentas k join public.proveedores q on q.id = k.proveedor_id where k.localidad_id = b.localidad_id and q.id <> pr.id and public.banco_cuenta_norm(k.cuenta) = public.banco_cuenta_norm(v_cta)) z;
        if v_dueno is not null then raise exception 'La cuenta bancaria % ya está registrada a otro proveedor: %.', v_cta, v_dueno; end if;
      end if;
      v_vieja := pr.cuenta_bancaria;
      if v_vieja is null or public.banco_cuenta_norm(v_vieja) = public.banco_cuenta_norm(v_cta) or coalesce((x ->> 'principal')::boolean, false) then
        v_que := case when v_nuevo or v_vieja is null then 'REGISTRADA' when public.banco_cuenta_norm(v_vieja) = public.banco_cuenta_norm(v_cta) then 'IGUAL' else 'REEMPLAZADA' end;
        update public.proveedores set cuenta_bancaria = v_cta, banco_id = v_banco, tipo_cuenta = coalesce(nullif(x ->> 'tipo_cuenta', ''), tipo_cuenta), titular_cuenta = coalesce(nullif(trim(x ->> 'titular'), ''), titular_cuenta, nombre_comercial), moneda_id = coalesce(nullif(x ->> 'moneda_id', '')::bigint, moneda_id)
          where id = pr.id and (cuenta_bancaria, banco_id, tipo_cuenta, titular_cuenta, moneda_id) is distinct from (v_cta, v_banco, coalesce(nullif(x ->> 'tipo_cuenta', ''), tipo_cuenta), upper(coalesce(nullif(trim(x ->> 'titular'), ''), titular_cuenta, nombre_comercial)), coalesce(nullif(x ->> 'moneda_id', '')::bigint, moneda_id));
      else v_que := 'ADICIONAL'; end if;
      -- Las próximas boletas a esta cuenta reconocen solas a su proveedor.
      insert into public.banco_boleta_cuentas (localidad_id, cuenta, proveedor_id, nombre) values (b.localidad_id, v_cta, pr.id, coalesce(nullif(trim(x ->> 'titular'), ''), pr.nombre_comercial))
        on conflict (localidad_id, cuenta) do update set proveedor_id = excluded.proveedor_id, nombre = excluded.nombre, modificado_en = now();
    end if;
    -- 3. Los datos del proveedor en la boleta: lo que dijo el banco se conserva.
    v_bol := jsonb_set(v_bol, array['lineas', v_i::text], (v_bol -> 'lineas' -> v_i) || jsonb_build_object('proveedor_id', pr.id, 'nombre', coalesce(nullif(trim(v_bol -> 'lineas' -> v_i ->> 'nombre'), ''), pr.nombre_comercial), 'cuenta', coalesce(nullif(trim(v_bol -> 'lineas' -> v_i ->> 'cuenta'), ''), v_cta)));
    v_sal := v_sal || jsonb_build_object('id', pr.id, 'codigo', pr.codigo, 'nombre', pr.nombre_comercial, 'nuevo', v_nuevo, 'cuenta', v_que);
  end loop;

  -- 4. Boleta, facturas, nota del banco, partida y rebaja de la cuenta por pagar. Si algo falla, nada queda a medias.
  v_g := public.banco_boleta_guardar(v_bol); v_c := v_g -> 'contable';
  if v_c is null or jsonb_typeof(v_c) <> 'object' then v_c := public.banco_boleta_contabilizar(b.id, true); end if;
  select count(*), coalesce(sum(f.abono), 0) into v_fac, v_val from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = b.id and l.operada and f.compra_id is not null;
  return jsonb_build_object('id', b.id, 'numero', b.numero, 'contable', v_c, 'proveedores', v_sal, 'facturas', v_fac, 'rebajado', v_val);
end $function$;

revoke all on function public.banco_cuenta_norm(text), public.banco_boleta_completar(jsonb) from public, anon;
grant execute on function public.banco_cuenta_norm(text), public.banco_boleta_completar(jsonb) to authenticated;
notify pgrst, 'reload schema';
