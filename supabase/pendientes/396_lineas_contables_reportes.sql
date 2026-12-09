-- 396 · Reportes contables sin «statement timeout».
-- Libro diario, libro mayor, balanza, balance general, estado de resultados, cierre, flujo y SAT pedían
-- partida_lineas con un join filtrado a partidas: la base recorría las líneas de todas las empresas y la consulta se
-- cancelaba a los pocos segundos. Ahora la aplicación filtra primero las partidas y después lee solo sus líneas.
--   1. Índices para filtrar las partidas por empresa, estado y año, y las líneas por partida.
--   2. Función lineas_contables: devuelve por bloques de partidas sus líneas con los datos de la partida.
--      Es security invoker: respeta los permisos (RLS) del usuario que la llama.
-- Se puede ejecutar varias veces.

create index if not exists partidas_localidad_estado_anio_idx on public.partidas (localidad_id, estado, anio, id);
create index if not exists partida_lineas_partida_id_idx on public.partida_lineas (partida_id);
create index if not exists cuentas_catalogo_id_idx on public.cuentas (catalogo_id);

create or replace function public.lineas_contables(
  p_locs bigint[], p_anio_desde int default 0, p_anio_hasta int default 9999, p_aprobadas boolean default false,
  p_despues bigint default 0, p_limite int default 500)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with p as materialized (
    select p.id, p.localidad_id, p.fecha, p.anio, p.mes, p.numero, p.numero_anual, p.tipo_partida_id, p.descripcion,
           p.catalogo_id, p.estado, p.aprobada, p.cierre_ejercicio, p.origen
      from public.partidas p
     where p.localidad_id = any (p_locs)
       and p.estado = 'VIGENTE'
       and p.anio between coalesce(p_anio_desde, 0) and coalesce(p_anio_hasta, 9999)
       and (not coalesce(p_aprobadas, false) or p.aprobada is true)
       and p.id > coalesce(p_despues, 0)
     order by p.id
     limit greatest(1, least(coalesce(p_limite, 500), 2000))
  )
  select jsonb_build_object(
    'ultimo', (select max(id) from p),
    'partidas', (select count(*) from p),
    'lineas', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'partida_id', l.partida_id, 'linea', l.linea, 'cuenta_id', l.cuenta_id,
               'centro_id', l.centro_id, 'concepto', l.concepto, 'debe', l.debe, 'haber', l.haber, 'partidas', to_jsonb(p))
               order by p.id, l.linea, l.id)
        from p join public.partida_lineas l on l.partida_id = p.id), '[]'::jsonb));
$$;

revoke all on function public.lineas_contables(bigint[], int, int, boolean, bigint, int) from public, anon;
grant execute on function public.lineas_contables(bigint[], int, int, boolean, bigint, int) to authenticated;

analyze public.partidas;
analyze public.partida_lineas;
notify pgrst, 'reload schema';

select 'lineas_contables instalada' as resultado;
