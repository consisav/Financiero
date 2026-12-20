-- 513 · Backups automáticos: lectura del contenido por partes.
-- La app copiaba cada backup automático trayendo todo su contenido (cientos de MB) en una sola respuesta,
-- y la pestaña dejaba de responder. Esta función entrega el contenido en partes de unos MB.
-- Solo crea una función de lectura: se puede ejecutar más de una vez sin riesgo.
create or replace function public.backup_automatico_parte(p_id bigint, p_desde bigint, p_largo integer)
returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo un administrador descarga los backups automáticos.'; end if;
  if p_desde < 0 or p_largo < 1 or p_largo > 16777216 then raise exception 'Parte fuera de rango.'; end if;
  return (select substr(contenido, (p_desde + 1)::integer, p_largo) from public.respaldos_automaticos where id = p_id);
end;
$$;
revoke execute on function public.backup_automatico_parte(bigint, bigint, integer) from public, anon;
grant execute on function public.backup_automatico_parte(bigint, bigint, integer) to authenticated;
