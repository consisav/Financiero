-- 605 · Compras: destino de la compra (mercadería para la venta o activo fijo).
--   · compras.destino: MERCADERIA (por defecto) o ACTIVO_FIJO. Las compras ya registradas quedan como mercadería.
--   · Las de activo fijo abren la ficha del activo en Activos fijos › Altas, que se liga con af_activos.compra_id.
-- Se puede ejecutar más de una vez.
alter table public.compras add column if not exists destino text not null default 'MERCADERIA';
alter table public.compras drop constraint if exists compras_destino_valido;
alter table public.compras add constraint compras_destino_valido check (destino in ('MERCADERIA', 'ACTIVO_FIJO'));
comment on column public.compras.destino is 'Destino de la compra: MERCADERIA (para la venta) o ACTIVO_FIJO.';
do $$
begin
  if to_regclass('public.af_activos') is not null then
    create index if not exists af_activos_compra on public.af_activos (compra_id) where compra_id is not null;
  end if;
end $$;
notify pgrst, 'reload schema';
select 'Script 605 aplicado: destino de la compra (mercadería o activo fijo)' as resultado;
