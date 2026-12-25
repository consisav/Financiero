-- 628 · Clientes: casilla «Aplica Ruta» (se le entrega en las rutas de distribución). Todos quedan en Sí. Se puede ejecutar de nuevo.
alter table public.clientes add column if not exists aplica_ruta boolean not null default true;
comment on column public.clientes.aplica_ruta is 'Sí = al cliente se le entrega en las rutas de distribución (script 628).';
notify pgrst, 'reload schema';
select count(*) as clientes, count(*) filter (where aplica_ruta) as aplican_ruta from public.clientes;
