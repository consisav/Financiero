-- 596 · Recibos y documentos ligados a su cuenta bancaria.
--   Los recibos guardaban la cuenta bancaria solo como texto, y los pagos de compras hechos con notas de débito no estaban ligados a su nota en
--   Bancos. Este script crea esos vínculos con llave foránea. No cambia valores, saldos, estados ni partidas.
-- Parte 1: estructura. Parte 2: recibos existentes. Parte 3: documentos de compras y de caja chica. Parte 4: resultado.
-- Se ejecuta después del script 593. Cada parte se puede ejecutar más de una vez.

-- Parte 1 · recibos_venta.cuenta_bancaria_id: se llena sola con la cuenta de la misma localidad que tenga ese número (sin contar guiones,
-- espacios ni puntos). Si el número no es de una cuenta de la empresa (por ejemplo, la del cliente) o hay más de una, queda vacía.
alter table public.recibos_venta add column if not exists cuenta_bancaria_id bigint references public.cuentas_bancarias(id) on delete set null;
create index if not exists recibos_venta_cuenta_bancaria on public.recibos_venta (cuenta_bancaria_id) where cuenta_bancaria_id is not null;

create or replace function public.recibo_cuenta_bancaria() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_num text := upper(regexp_replace(coalesce(new.cuenta_bancaria, ''), '[^0-9A-Za-z]', '', 'g'));
begin
  new.cuenta_bancaria_id := null;
  if v_num <> '' then
    select case when count(*) = 1 then min(b.id) end into new.cuenta_bancaria_id from public.cuentas_bancarias b
    where b.localidad_id = new.localidad_id and upper(regexp_replace(b.numero, '[^0-9A-Za-z]', '', 'g')) = v_num;
  end if;
  return new;
end;
$$;
revoke all on function public.recibo_cuenta_bancaria() from public, anon, authenticated;
drop trigger if exists recibos_venta_cuenta_bancaria on public.recibos_venta;
create trigger recibos_venta_cuenta_bancaria before insert or update of cuenta_bancaria, localidad_id on public.recibos_venta for each row execute function public.recibo_cuenta_bancaria();

-- Parte 2 · Recibos que ya existen.
with c as (
  select localidad_id, upper(regexp_replace(numero, '[^0-9A-Za-z]', '', 'g')) num, min(id) id from public.cuentas_bancarias group by 1, 2 having count(*) = 1
)
update public.recibos_venta r set cuenta_bancaria_id = c.id from c
where r.cuenta_bancaria_id is null and c.num <> '' and c.localidad_id = r.localidad_id and upper(regexp_replace(r.cuenta_bancaria, '[^0-9A-Za-z]', '', 'g')) = c.num;

-- Parte 3 · Compras pagadas y cajas chicas liquidadas con una nota de débito: se ligan a su nota (misma cuenta bancaria y mismo número interno),
-- solo si la nota es única.
with n as (
  select cuenta_bancaria_id, nota_anterior, min(id) id from public.movimientos_bancarios where tipo = 'NOTA_DEBITO' and nota_anterior > 0 group by 1, 2 having count(*) = 1
)
update public.compra_documentos_banco d set movimiento_id = n.id from n
where d.movimiento_id is null and d.tipo = 'NOTA' and d.cuenta_bancaria_id = n.cuenta_bancaria_id and d.numero = n.nota_anterior;

with n as (
  select cuenta_bancaria_id, nota_anterior, min(id) id from public.movimientos_bancarios where tipo = 'NOTA_DEBITO' and nota_anterior > 0 group by 1, 2 having count(*) = 1
)
update public.caja_liquidacion_documentos d set movimiento_id = n.id from n
where d.movimiento_id is null and d.tipo_documento = 'NOD' and d.cuenta_bancaria_id = n.cuenta_bancaria_id and d.documento = n.nota_anterior;

notify pgrst, 'reload schema';

-- Parte 4 · Resultado por empresa (solo consulta).
--   con_cuenta: recibos ligados a una cuenta bancaria. cuenta_ajena: traen un número que no es de ninguna cuenta de la empresa.
--   sin_recibo: depósitos y notas de crédito cuyo recibo no está en la base (falta migrarlo); del_recibo y al_recibo son sus números internos.
--   notas_compras y sin_nota: pagos de compras con nota de débito, y los que no la encontraron.
select o.codigo || '-' || lpad(l.correlativo::text, 2, '0') as empresa, r.recibos, r.con_cuenta, r.cuenta_ajena, r.ultimo_recibo, s.sin_recibo, s.del_recibo, s.al_recibo, c.notas_compras, c.sin_nota
from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
join lateral (select count(*) recibos, count(x.cuenta_bancaria_id) con_cuenta, count(*) filter (where x.cuenta_bancaria_id is null and x.cuenta_bancaria ~ '[0-9]') cuenta_ajena, max(x.fecha) ultimo_recibo
              from public.recibos_venta x where x.localidad_id = l.id) r on r.recibos > 0
left join lateral (select count(*) sin_recibo, min(m.recibo_anterior::bigint) del_recibo, max(m.recibo_anterior::bigint) al_recibo from public.movimientos_bancarios m
              where m.localidad_id = l.id and m.tipo in ('DEPOSITO', 'NOTA_CREDITO') and m.estado = 'ACTIVO' and m.recibo_anterior ~ '^[0-9]{1,15}$'
                and not exists (select 1 from public.recibos_venta x where x.localidad_id = l.id and x.recibo_anterior::text = m.recibo_anterior)) s on true
left join lateral (select count(*) notas_compras, count(*) filter (where d.movimiento_id is null) sin_nota from public.compra_documentos_banco d join public.cuentas_bancarias b on b.id = d.cuenta_bancaria_id
              where b.localidad_id = l.id and d.tipo = 'NOTA') c on true
order by 1;
