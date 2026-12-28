-- 696 · Boletas de pago: la factura se liquida en el momento en que se registra en compras.
--   · Al registrar una factura (a mano, por lote del SAT o por un proceso) que una boleta ya pagó, se liquida con esa boleta sin
--     abrir la pantalla de boletas ni cruzar el estado de cuenta.
--   · Si la boleta esperaba esa factura para contabilizarse, se contabiliza según la regla de la empresa. Una boleta cuya
--     contabilización se reversó no se vuelve a contabilizar sola.
--   · Si algo no se puede aplicar, la compra se registra igual y la boleta queda «por liquidar», como hasta ahora.
-- Se puede ejecutar varias veces: no borra ni cambia lo registrado. Requiere 694 y 695.
begin;

create or replace function public.banco_boleta_compra_tg() returns trigger
language plpgsql security definer set search_path = '' as $f$
declare x record; b public.banco_boletas; r public.banco_boleta_reglas; v_r jsonb;
begin
  -- Las cargas de migración traen sus propios abonos.
  if current_setting('fin.migracion', true) = 'si' then return null; end if;
  for x in select distinct bb.id from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id join public.banco_boletas bb on bb.id = l.boleta_id
           where bb.localidad_id = new.localidad_id and bb.estado = 'REGISTRADA' and l.operada and f.compra_id is null
             and new.documento = any (regexp_split_to_array(trim(f.numero), '\s*,\s*')) order by bb.id loop
    begin
      v_r := public.banco_boleta_vincular_int(x.id, true);
      select * into b from public.banco_boletas where id = x.id;
      if (v_r ->> 'facturas')::integer > 0 and b.movimiento_id is null
         and not exists (select 1 from public.movimientos_bancarios m where m.cuenta_bancaria_id = b.cuenta_bancaria_id and m.tipo = 'NOTA_DEBITO' and m.estado <> 'ACTIVO' and public.banco_doc_norm(m.numero_documento) = public.banco_doc_norm(b.lote)) then
        r := public.banco_boleta_regla(b.localidad_id, (select c.catalogo_id from public.cuentas c join public.cuentas_bancarias k on k.cuenta_id = c.id where k.id = b.cuenta_bancaria_id));
        if (r.momento = 'REGISTRAR' or (r.momento = 'CUADRAR' and exists (select 1 from public.banco_ec_lineas e where e.boleta_id = b.id))) and public.banco_boleta_falta(b.id) is null then
          perform public.banco_boleta_contabilizar(b.id);
        end if;
      end if;
    exception when others then
      -- La compra no se detiene por la boleta: queda por liquidar y se ve en su pantalla.
      raise warning 'Boleta % sin liquidar al registrar la compra %: %', x.id, new.numero, sqlerrm;
    end;
  end loop;
  return null;
end $f$;
revoke all on function public.banco_boleta_compra_tg() from public, anon, authenticated;

-- Al terminar la operación, cuando la compra ya tiene su partida y su cuenta por pagar.
drop trigger if exists compras_liquidar_boleta on public.compras;
create constraint trigger compras_liquidar_boleta after insert or update of documento, proveedor_id, proveedor_codigo, cuenta_pagar_id, partida_id on public.compras
  deferrable initially deferred for each row when (new.estado = 'ACTIVA' and new.documento is not null) execute function public.banco_boleta_compra_tg();

commit;
select 'Script 696 aplicado: las facturas se liquidan con su boleta al registrarlas' as resultado;
