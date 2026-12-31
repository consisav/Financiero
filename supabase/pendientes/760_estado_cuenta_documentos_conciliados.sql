-- 760 · Estado de cuenta bancario: enlazar documentos que ya estaban conciliados.
--   Los documentos traídos del sistema anterior vienen conciliados y el cruce los descartaba: su línea quedaba por revisar para
--   siempre. Ahora se enlazan cuando el número y el valor son exactamente los de la línea. La línea recuerda que el documento ya
--   estaba conciliado (ya_conciliado) para que al revertir la aplicación o reversar la carga conserve esa marca.
-- Se puede volver a ejecutar; no borra nada. Requiere 759. Si se repiten 460, 694 o 698, ejecutar este después.
begin;
alter table public.banco_ec_lineas add column if not exists ya_conciliado boolean not null default false;

create or replace function public.banco_ec_linea_conciliada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.movimiento_id is distinct from old.movimiento_id then
    new.ya_conciliado := coalesce((select m.conciliado from public.movimientos_bancarios m where m.id = new.movimiento_id), false);
  end if;
  return new;
end $$;
drop trigger if exists banco_ec_lineas_ya_conciliado on public.banco_ec_lineas;
create trigger banco_ec_lineas_ya_conciliado before insert or update of movimiento_id on public.banco_ec_lineas for each row execute function public.banco_ec_linea_conciliada();

CREATE OR REPLACE FUNCTION public.banco_ec_cruzar(p_estado bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.banco_estados_cuenta; l public.banco_ec_lineas; v_mov bigint; v_n integer := 0; v_ini date; v_fin date; v_bol bigint; v_nb integer := 0; r public.banco_boleta_reglas; v_cat bigint;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cruzar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  v_ini := make_date(e.anio, e.mes, 1); v_fin := (v_ini + interval '1 month - 1 day')::date;
  select c.catalogo_id into v_cat from public.cuentas_bancarias b join public.cuentas c on c.id = b.cuenta_id where b.id = e.cuenta_bancaria_id;
  r := public.banco_boleta_regla(e.localidad_id, v_cat);
  for l in select * from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE' order by linea loop
    select m.id into v_mov from public.movimientos_bancarios m
    where m.cuenta_bancaria_id = e.cuenta_bancaria_id and m.estado = 'ACTIVO'
      -- La boleta aplicada en banco antes de cargar el estado de cuenta también se enlaza con su línea.
      -- Un documento ya conciliado solo se enlaza si es exactamente el de la línea: mismo número, valor y fecha cercana.
      and (not m.conciliado or exists (select 1 from public.banco_boletas b where b.movimiento_id = m.id and b.estado = 'REGISTRADA')
           or (public.banco_doc_norm(m.numero_documento) = public.banco_doc_norm(l.documento) and abs(m.fecha - l.fecha) <= 45))
      and m.valor_cuenta = case when l.debito > 0 then l.debito else l.credito end
      and (case when l.debito > 0 then m.tipo in ('CHEQUE', 'NOTA_DEBITO') else m.tipo in ('DEPOSITO', 'NOTA_CREDITO') end)
      and m.fecha <= v_fin + 5
      and not exists (select 1 from public.banco_ec_lineas x join public.banco_estados_cuenta y on y.id = x.estado_cuenta_id
                      where x.movimiento_id = m.id and y.cuenta_bancaria_id = e.cuenta_bancaria_id)
      and (public.banco_doc_norm(m.numero_documento) = public.banco_doc_norm(l.documento)
           or (m.tipo = 'CHEQUE' and m.fecha <= l.fecha + 3)
           or (m.tipo <> 'CHEQUE' and abs(m.fecha - l.fecha) <= 7))
    order by (public.banco_doc_norm(m.numero_documento) is not distinct from public.banco_doc_norm(l.documento)) desc, abs(m.fecha - l.fecha), m.id
    limit 1;
    if v_mov is not null then
      update public.banco_ec_lineas set movimiento_id = v_mov, estado = 'ENLAZADA', automatica = true,
        boleta_id = coalesce((select b.id from public.banco_boletas b where b.movimiento_id = v_mov and b.estado = 'REGISTRADA' limit 1), boleta_id) where id = l.id;
      v_n := v_n + 1;
      continue;
    end if;
    -- Débito sin documento en el sistema: la boleta de pago del mismo valor todavía sin contabilizar.
    if l.debito > 0 then
      select b.id into v_bol from public.banco_boletas b
      where b.cuenta_bancaria_id = e.cuenta_bancaria_id and b.estado = 'REGISTRADA' and b.valor = l.debito and abs(b.fecha - l.fecha) <= 7
        and not exists (select 1 from public.movimientos_bancarios m where m.id = b.movimiento_id and m.estado = 'ACTIVO')
        and not exists (select 1 from public.banco_ec_lineas x where x.boleta_id = b.id and x.id <> l.id)
      order by (b.id is not distinct from l.boleta_id) desc, abs(b.fecha - l.fecha), b.id limit 1;
      if v_bol is not null then
        update public.banco_ec_lineas set boleta_id = v_bol, tercero_tipo = 'PROVEEDOR' where id = l.id;
        v_nb := v_nb + 1;
        if r.momento <> 'MANUAL' and public.banco_boleta_falta(v_bol) is null then
          begin
            perform public.banco_boleta_contabilizar(v_bol);
            if exists (select 1 from public.banco_ec_lineas where id = l.id and estado = 'ENLAZADA') then v_n := v_n + 1; end if;
          exception when others then null; -- la línea queda por revisar con su boleta señalada
          end;
        end if;
      end if;
    end if;
  end loop;
  return jsonb_build_object('enlazadas', v_n, 'boletas', v_nb,
    'pendientes', (select count(*) from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE'));
end $function$;

CREATE OR REPLACE FUNCTION public.banco_ec_reversar(p_estado bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.banco_estados_cuenta; v_n integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede revertir estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado <> 'APLICADO' then raise exception 'El estado de cuenta no se ha aplicado.'; end if;
  if exists (select 1 from public.conciliaciones where cuenta_bancaria_id = e.cuenta_bancaria_id and anio = e.anio and mes = e.mes and estado = 'CERRADA') then
    raise exception 'La conciliación de %/% está cerrada: reversa su cierre primero.', e.mes, e.anio;
  end if;
  perform set_config('fin.banco', 'si', true);
  update public.movimientos_bancarios m set conciliado = false, fecha_conciliado = null
  from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and l.estado = 'ENLAZADA' and not l.ya_conciliado and l.movimiento_id = m.id;
  get diagnostics v_n = row_count;
  perform set_config('fin.banco', '', true);
  perform set_config('fin.banco_ec', 'si', true);
  update public.banco_estados_cuenta set estado = 'CARGADO', aplicado_por = null, aplicado_en = null where id = e.id;
  perform set_config('fin.banco_ec', '', true);
  return jsonb_build_object('desconciliados', v_n);
end;
$function$;

CREATE OR REPLACE FUNCTION public.banco_ec_aplicar(p_estado bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e public.banco_estados_cuenta; cb public.cuentas_bancarias; c public.conciliaciones; v_n integer; v_tc numeric := 1; v_fin date;
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede aplicar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  select count(*) into v_n from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE';
  if v_n > 0 then
    raise exception 'Quedan % línea(s) por liquidar: cada línea debe quedar enlazada, liquidada o ignorada antes de conciliar con el banco.', v_n;
  end if;
  select * into cb from public.cuentas_bancarias where id = e.cuenta_bancaria_id;
  select * into c from public.conciliaciones where cuenta_bancaria_id = e.cuenta_bancaria_id and anio = e.anio and mes = e.mes;
  if c.estado = 'CERRADA' then raise exception 'La conciliación de %/% ya está cerrada: reversa su cierre para aplicar el estado de cuenta.', e.mes, e.anio; end if;
  v_fin := (make_date(e.anio, e.mes, 1) + interval '1 month - 1 day')::date;
  if (select iso from public.monedas where id = cb.moneda_id) <> 'GTQ' then
    v_tc := coalesce((select t.valor_venta from public.tipos_cambio t where t.moneda_id = cb.moneda_id and t.fecha <= v_fin order by t.fecha desc limit 1), 1);
  end if;
  perform set_config('fin.banco', 'si', true);
  update public.movimientos_bancarios m set conciliado = true, fecha_conciliado = case when m.conciliado then coalesce(m.fecha_conciliado, least(l.fecha, v_fin)) else least(l.fecha, v_fin) end
  from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and l.estado = 'ENLAZADA' and l.movimiento_id = m.id and m.estado = 'ACTIVO';
  get diagnostics v_n = row_count;
  if c.id is null then
    insert into public.conciliaciones (organizacion_id, localidad_id, cuenta_bancaria_id, anio, mes, saldo_banco, saldo_banco_ml, observaciones)
    values (e.organizacion_id, e.localidad_id, e.cuenta_bancaria_id, e.anio, e.mes, e.saldo_final, round(e.saldo_final * v_tc, 2), 'Saldo del estado de cuenta cargado (' || coalesce(e.archivo, 'archivo') || ').');
  else
    update public.conciliaciones set saldo_banco = e.saldo_final, saldo_banco_ml = round(e.saldo_final * v_tc, 2) where id = c.id;
  end if;
  perform set_config('fin.banco', '', true);
  perform set_config('fin.banco_ec', 'si', true);
  update public.banco_estados_cuenta set estado = 'APLICADO', aplicado_por = v_quien, aplicado_en = now() where id = e.id;
  perform set_config('fin.banco_ec', '', true);
  return jsonb_build_object('conciliados', v_n, 'saldo_banco', e.saldo_final);
end;
$function$;
notify pgrst, 'reload schema';
commit;
