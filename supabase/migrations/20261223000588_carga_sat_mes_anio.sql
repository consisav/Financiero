-- 588 · Carga Facturas SAT: año y mes a los que corresponde cada carga (como MES/AÑO contable del sistema anterior).
-- Las cargas migradas toman el mes y año contable que traían (mes_contable_anterior y anio_contable_anterior).
-- Se puede ejecutar más de una vez.
alter table public.cargas_sat add column if not exists mes_contable smallint;
alter table public.cargas_sat add column if not exists anio_contable smallint;
alter table public.cargas_sat drop constraint if exists cargas_sat_mes_contable_valido;
alter table public.cargas_sat add constraint cargas_sat_mes_contable_valido check (mes_contable is null or mes_contable between 1 and 12);
alter table public.cargas_sat drop constraint if exists cargas_sat_anio_contable_valido;
alter table public.cargas_sat add constraint cargas_sat_anio_contable_valido check (anio_contable is null or anio_contable between 2000 and 2100);
comment on column public.cargas_sat.mes_contable is 'Mes (1 a 12) al que corresponde la carga.';
comment on column public.cargas_sat.anio_contable is 'Año al que corresponde la carga.';

update public.cargas_sat set mes_contable = mes_contable_anterior, anio_contable = anio_contable_anterior
where mes_contable is null and anio_contable is null
  and mes_contable_anterior between 1 and 12 and anio_contable_anterior between 2000 and 2100;

notify pgrst, 'reload schema';
select 'Año y mes de las cargas SAT (588) aplicado' as resultado,
  (select count(*) from public.cargas_sat where mes_contable is not null) as cargas_con_mes;
