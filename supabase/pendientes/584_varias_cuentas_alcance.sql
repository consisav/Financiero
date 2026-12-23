-- 584 · Parámetros de cargas: alcance de «Aplica varias cuentas contables».
--   · EMPRESA: la distribución de gastos por varias cuentas aplica solo a la empresa (sucursal) que se está definiendo.
--   · GRUPO: aplica a todas las empresas del grupo corporativo (organización), tengan o no parámetros propios.
-- parametros_carga_de devuelve además varias_cuentas (si aplica a la empresa consultada) y varias_cuentas_de (empresa
-- cuyos parámetros lo activan). Requiere los scripts 580 y 583. Se puede ejecutar más de una vez.

-- Parte 1 · Columna
alter table public.parametros_cargas add column if not exists varias_cuentas_alcance text not null default 'EMPRESA';
alter table public.parametros_cargas drop constraint if exists parametros_cargas_varias_cuentas_alcance;
alter table public.parametros_cargas add constraint parametros_cargas_varias_cuentas_alcance check (varias_cuentas_alcance in ('EMPRESA', 'GRUPO'));
comment on column public.parametros_cargas.varias_cuentas_alcance is 'EMPRESA: varias cuentas solo para esta empresa; GRUPO: para todo el grupo corporativo (script 584).';

-- Parte 2 · Parámetros efectivos de una empresa
create or replace function public.parametros_carga_de(p_loc bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  with org as (select organizacion_id from public.localidades where id = p_loc),
  propio as (
    select to_jsonb(q) j from public.parametros_cargas q
    where q.localidad_id = p_loc or (q.aplica_sucursales and q.organizacion_id = (select organizacion_id from org))
    order by (q.localidad_id = p_loc) desc, q.id limit 1),
  varias as (
    select q.localidad_id from public.parametros_cargas q
    where q.aplica_varias_cuentas and (q.localidad_id = p_loc or (q.varias_cuentas_alcance = 'GRUPO' and q.organizacion_id = (select organizacion_id from org)))
    order by (q.localidad_id = p_loc) desc, q.id limit 1)
  select case when (select j from propio) is null and not exists (select 1 from varias) then null
    else coalesce((select j from propio), '{}'::jsonb)
      || jsonb_build_object('varias_cuentas', exists (select 1 from varias), 'varias_cuentas_de', (select localidad_id from varias)) end
$$;
grant execute on function public.parametros_carga_de(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Alcance de varias cuentas contables (584) aplicado' as resultado;
