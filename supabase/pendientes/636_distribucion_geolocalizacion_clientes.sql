-- 636 · Distribución y Rutas › Catálogos: geolocalización de clientes con IA.
--   Guarda la confianza y la explicación de cada ubicación, da a la IA solo la dirección (nunca el nombre del cliente)
--   y agrega la opción a los permisos. Necesita el 628 y el 634. Se puede ejecutar de nuevo y no cambia datos existentes.
set lock_timeout = '20s';

alter table public.dr_puntos
  add column if not exists geo_confianza smallint check (geo_confianza between 0 and 100),
  add column if not exists geo_nota text;
comment on column public.dr_puntos.geo_confianza is 'Confianza de la IA en la ubicación, de 0 a 100.';
comment on column public.dr_puntos.geo_nota is 'Por qué la IA eligió esa ubicación o qué le falta a la dirección.';
alter table public.dr_puntos drop constraint if exists dr_puntos_geo_origen_check;
alter table public.dr_puntos add constraint dr_puntos_geo_origen_check check (geo_origen in ('MAPA', 'DIRECCIÓN', 'ENTREGAS', 'IA'));

-- La confianza vale solo para la ubicación con la que se calculó: si otra pantalla mueve el punto, se borra.
create or replace function public.dr_geo_confianza_vigente() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.latitud is distinct from old.latitud or new.longitud is distinct from old.longitud)
     and new.geo_confianza is not distinct from old.geo_confianza and new.geo_nota is not distinct from old.geo_nota then
    new.geo_confianza := null; new.geo_nota := null;
  end if;
  return new;
end;
$$;
drop trigger if exists dr_puntos_geo_confianza on public.dr_puntos;
create trigger dr_puntos_geo_confianza before update on public.dr_puntos for each row execute function public.dr_geo_confianza_vigente();

-- Direcciones que lee la IA: solo clientes con «Aplica Ruta», hasta 20 por consulta. p_filas: [{"cliente_id": 1, "punto_id": null}, …]
create or replace function public.dr_geo_ia_contexto(p_filas jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para geolocalizar clientes.'; end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) not between 1 and 20 then raise exception 'Indica de 1 a 20 clientes.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('n', f.n, 'direccion', left(coalesce(nullif(btrim(p.direccion), ''), c.direccion, ''), 250), 'referencia', coalesce(p.referencia, ''),
      'zona', coalesce(p.zona, ''), 'municipio', coalesce(m.nombre, ''), 'departamento', coalesce(d.nombre, '')) order by f.n), '[]'::jsonb)
    from (select x.o::integer as n, (x.v ->> 'cliente_id')::bigint as cli, (x.v ->> 'punto_id')::bigint as pun from jsonb_array_elements(p_filas) with ordinality x(v, o)) f
    join public.clientes c on c.id = f.cli and c.aplica_ruta
    left join public.dr_puntos p on p.id = f.pun and p.cliente_id = c.id
    left join public.municipios m on m.id = coalesce(p.municipio_id, c.municipio_id)
    left join public.departamentos d on d.id = coalesce(p.departamento_id, c.departamento_id));
end;
$$;
revoke all on function public.dr_geo_ia_contexto(jsonb) from public, anon;
grant execute on function public.dr_geo_ia_contexto(jsonb) to authenticated;

do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'DYR' limit 1;
  if v_mod is null or exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'dr-geo-clientes') then return; end if;
  select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'catalogos', 'Distribución', 'dr-geo-clientes', 'Geolocalización de clientes', v_orden);
end $$;
notify pgrst, 'reload schema';

select (select count(*) from public.opciones_sistema where clave = 'dr-geo-clientes') as opcion,
  (select count(*) from public.clientes where aplica_ruta and coalesce(estado, 'ACTIVO') <> 'INACTIVO') as clientes_con_ruta,
  (select count(distinct p.cliente_id) from public.dr_puntos p join public.clientes c on c.id = p.cliente_id where c.aplica_ruta and coalesce(c.estado, 'ACTIVO') <> 'INACTIVO' and p.latitud is not null) as ya_ubicados;
