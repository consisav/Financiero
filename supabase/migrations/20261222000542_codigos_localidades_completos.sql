-- Script 542 · Códigos de empresa (localidades) completos cuando el correlativo pasa de 99.
--   El código se armaba con lpad(correlativo, 2, '0') y PostgreSQL corta lo que pasa del largo: la empresa 105 de la organización 8 quedaba
--   como «8-10», igual que la 10. Igual pasó con el código anterior de las empresas de Consisav (LOCALIDAD 205 → «13-20»).
--   1. El disparador que asigna el código a las empresas nuevas usa el correlativo completo (de 1 a 99 sigue con dos dígitos: 8-01 … 8-99, 8-100).
--   2. Corrige el código de las empresas ya creadas con correlativo de 100 o más.
--   3. Corrige el código anterior (localidad_anterior) cortado de las empresas trasladadas, con su número anterior (empresa_anterior).
--   Solo cambia textos de código: las relaciones usan el id de la empresa, que no cambia. Se puede ejecutar sola y más de una vez.
set lock_timeout = '20s';

create or replace function public.codigo_localidad() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.organizacion_id := old.organizacion_id;
    new.correlativo := old.correlativo;
    new.codigo := old.codigo;
    return new;
  end if;
  select coalesce(max(correlativo), 0) + 1 into new.correlativo
  from public.localidades where organizacion_id = new.organizacion_id;
  select o.codigo || '-' || case when new.correlativo < 100 then lpad(new.correlativo::text, 2, '0') else new.correlativo::text end into new.codigo
  from public.organizaciones o where o.id = new.organizacion_id;
  return new;
end;
$$;

drop table if exists t542;
create temp table t542 (paso text, organizacion text, cantidad bigint, ejemplos text);

-- Códigos repetidos antes de corregir (informativo).
insert into t542
select '0. Códigos de empresa repetidos antes de corregir', o.codigo::text, count(*), string_agg(distinct l.codigo, ', ')
from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
where exists (select 1 from public.localidades x where x.organizacion_id = l.organizacion_id and x.codigo = l.codigo and x.id <> l.id)
group by o.codigo;

alter table public.localidades disable trigger localidades_codigo;

with c as (
  update public.localidades l
     set codigo = o.codigo || '-' || l.correlativo::text
    from public.organizaciones o
   where o.id = l.organizacion_id and l.correlativo >= 100 and l.codigo is distinct from o.codigo || '-' || l.correlativo::text
  returning o.codigo as org, l.codigo as nuevo, l.correlativo)
insert into t542 select '1. Códigos de empresa corregidos', org::text, count(*),
  left(string_agg(nuevo, ', ' order by correlativo), 300) from c group by org;

with c as (
  update public.localidades l
     set localidad_anterior = split_part(l.localidad_anterior, '-', 1) || '-' || l.empresa_anterior
    from public.organizaciones o
   where o.id = l.organizacion_id and l.localidad_anterior ~ '^[0-9]+-[0-9]+$' and l.empresa_anterior ~ '^[0-9]{3,}$'
     and split_part(l.localidad_anterior, '-', 2) = left(l.empresa_anterior, 2)
  returning o.codigo as org, l.localidad_anterior as anterior)
insert into t542 select '2. Códigos anteriores corregidos (con el número anterior completo)', org::text, count(*),
  left(string_agg(anterior, ', ' order by anterior), 300) from c group by org;

alter table public.localidades enable trigger localidades_codigo;

insert into t542
select '3. Códigos de empresa que siguen repetidos (revisar)', o.codigo::text, count(*), string_agg(distinct l.codigo, ', ')
from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
where exists (select 1 from public.localidades x where x.organizacion_id = l.organizacion_id and x.codigo = l.codigo and x.id <> l.id)
group by o.codigo;

notify pgrst, 'reload schema';
select paso, organizacion, cantidad, ejemplos from t542
union all select '4. Resultado', '', null, case when exists (select 1 from t542 where paso like '3.%') then 'Quedan códigos repetidos: revisa el paso 3.' else 'Sin códigos repetidos.' end
order by paso, organizacion;
