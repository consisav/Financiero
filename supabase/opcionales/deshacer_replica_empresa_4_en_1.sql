-- Opcional · Deshace la réplica de la organización 4 en la empresa 1-01 (script 652).
--   BORRA de la empresa 1 SOLO los registros que agregó la réplica (los del mapa con acción COPIADA). Lo que la empresa 1 tenía o registró después no se toca,
--   y la organización 4 tampoco. Si un registro hecho después en la empresa 1 usa uno replicado (por ejemplo, una compra nueva con un proveedor copiado),
--   se detiene sin borrar nada y dice cuáles son. No borra archivos adjuntos: son los mismos de la organización 4.
--   No se puede recuperar después, salvo ejecutando otra vez el 652. Para confirmar, cambia 'NO' por 'SI' en la línea siguiente.
set lock_timeout = '20s';
select set_config('replica.confirmar', 'NO', false);

do $$
declare l replica_empresas.lote; p record; k record; v_n bigint; v_total bigint := 0; v_usan text := ''; v_tr jsonb := '{}'; c text;
begin
  if current_setting('replica.confirmar', true) is distinct from 'SI' then raise exception 'No se borró nada. Para deshacer la réplica cambia NO por SI al inicio del script.'; end if;
  perform pg_advisory_xact_lock(4652);
  select * into l from replica_empresas.lote where clave = 'ORG 4 → 1-01';
  if l.id is null then raise exception 'No hay una réplica que deshacer.'; end if;
  begin if to_regnamespace('cron') is not null then perform cron.unschedule('financiero-replica-4-en-1'); end if; exception when others then null; end;
  analyze replica_empresas.mapa;

  -- 1. ¿Algo que no es de la réplica usa registros replicados?
  for k in select v.tabla, v.col, v.madre, (select string_agg(format('d.%I::text', a.attname), ' || ''|'' || ' order by x.o) from pg_catalog.pg_index i, unnest(i.indkey) with ordinality x(n, o) join pg_catalog.pg_attribute a on a.attnum = x.n
             where i.indisprimary and i.indrelid = format('public.%I', v.tabla)::regclass and a.attrelid = i.indrelid) pk
           from replica_empresas.llave v where v.a_id and exists (select 1 from replica_empresas.mapa m where m.lote = l.id and m.tabla = v.madre and m.accion = 'COPIADA') loop
    execute format('select count(*) from public.%I d where d.%I in (select m.destino::bigint from replica_empresas.mapa m where m.lote = $1 and m.tabla = %L and m.accion = ''COPIADA'') and not exists (select 1 from replica_empresas.mapa z where z.lote = $1 and z.tabla = %L and z.accion = ''COPIADA'' and z.destino = %s)',
      k.tabla, k.col, k.madre, k.tabla, coalesce(k.pk, '''''')) into v_n using l.id;
    if v_n > 0 then v_usan := v_usan || format(' · %s de %s (%s)', v_n, k.tabla, k.col); end if;
  end loop;
  if v_usan <> '' then raise exception 'No se borró nada: hay registros propios de la empresa 1 que usan datos replicados%', v_usan; end if;

  -- 2. Se pausan los disparadores, se sueltan las referencias circulares y se borra de los detalles hacia los maestros.
  for p in select tabla, amarrar from replica_empresas.plan where lote = l.id and exists (select 1 from replica_empresas.mapa m where m.lote = l.id and m.tabla = plan.tabla and m.accion = 'COPIADA') loop
    v_tr := v_tr || jsonb_build_object(p.tabla, replica_empresas.disparadores(p.tabla));
    foreach c in array p.amarrar loop execute format('update public.%I d set %I = null from replica_empresas.mapa m where m.lote = $1 and m.tabla = %L and m.accion = ''COPIADA'' and d.id = m.destino::bigint and d.%I is not null', p.tabla, c, p.tabla, c) using l.id; end loop;
  end loop;
  for p in select tabla, pk from replica_empresas.plan where lote = l.id and v_tr ? tabla order by orden desc loop
    execute format('delete from public.%I d using replica_empresas.mapa m where m.lote = $1 and m.tabla = %L and m.accion = ''COPIADA'' and %s', p.tabla, p.tabla, case when p.pk = array['id'] then 'd.id = m.destino::bigint' else 'm.destino = ' || replica_empresas.clave(p.pk, 'd') end) using l.id;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end loop;
  for c in select jsonb_object_keys(v_tr) loop perform replica_empresas.disparadores(c, v_tr -> c); end loop;

  -- 3. El candado fiscal y el control del lote ya no hacen falta.
  if to_regclass('public.sat_fel_procesos') is not null then drop trigger if exists aa_replica_sin_fel on public.sat_fel_procesos; end if;
  if to_regclass('public.anulaciones_dte') is not null then drop trigger if exists aa_replica_sin_fel on public.anulaciones_dte; end if;
  drop schema replica_empresas cascade;
  perform set_config('replica.confirmar', 'NO', false); perform set_config('replica.total', v_total::text, false);
end $$;

select 'Réplica retirada de la empresa 1' as resultado, current_setting('replica.total', true) as registros_borrados;
