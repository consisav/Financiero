-- 821 · Frases FEL por empresa (Integraciones SAT › Mantenimientos › FEL).
-- Administra las frases que cada empresa lleva en su factura electrónica y las compara con las de sus documentos certificados
-- migrados. No cambia ninguna frase asignada: solo agrega quién y cuándo, las consultas y la opción de menú. Se puede repetir.

alter table public.sat_emisor_frases
  add column if not exists creado_por uuid, add column if not exists creado_por_nombre text, add column if not exists creado_en timestamptz,
  add column if not exists modificado_por uuid, add column if not exists modificado_por_nombre text, add column if not exists modificado_en timestamptz;
drop trigger if exists sat_emisor_frases_auditar on public.sat_emisor_frases;
create trigger sat_emisor_frases_auditar before insert or update on public.sat_emisor_frases for each row execute function public.auditar();
create index if not exists ix_sat_emisor_frases_frase_id on public.sat_emisor_frases (frase_id);

-- Catálogo de frases, empresas que puede ver el usuario, frases asignadas y frases usadas en los documentos certificados.
-- Solo cuentan los documentos con autorización de la SAT. Las fechas imposibles del sistema anterior (posteriores a mañana) no cuentan para la primera ni la última vez.
create or replace function public.sat_frases_empresas()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.usuario_activo() then raise exception 'Tu usuario no está activo.' using errcode = '42501'; end if;
  return (
    with locs as materialized (
      select l.id, l.codigo, l.nombre_comercial, l.organizacion_id from public.localidades l where l.activo and public.empresa_permitida(l.id)),
    uso as materialized (
      select d.localidad_id, f.tipo, f.escenario, count(*) n, count(*) filter (where d.estado = 'ANULADO') anulados,
             min(d.fecha_emision) filter (where d.fecha_emision < now() + interval '1 day') primera, max(d.fecha_emision) filter (where d.fecha_emision < now() + interval '1 day') ultima
        from public.sat_dte_frases f join public.sat_dte d on d.id = f.dte_id
       where d.localidad_id in (select id from locs) and nullif(d.autorizacion, '') is not null group by 1, 2, 3),
    docs as materialized (select d.localidad_id, count(*) n from public.sat_dte d where d.localidad_id in (select id from locs) and nullif(d.autorizacion, '') is not null group by 1)
    select jsonb_build_object(
      'puede', public.puede_editar_catalogos(),
      'tipos', (select coalesce(jsonb_agg(jsonb_build_object('codigo', t.codigo, 'nombre', t.nombre, 'activo', t.activo) order by t.codigo), '[]') from public.sat_tipos_frase t),
      'frases', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'tipo', s.tipo, 'escenario', s.escenario, 'descripcion', s.descripcion, 'texto', s.texto, 'exento', coalesce(s.exento_iva, false)) order by s.tipo, s.escenario), '[]') from public.sat_frases s),
      'empresas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'org', l.organizacion_id, 'codigo', l.codigo, 'nombre', l.nombre_comercial, 'emisor', e.nombre_emisor, 'nit', e.nit, 'regimen', e.regimen_isr, 'tiene_emisor', e.localidad_id is not null, 'docs', coalesce(d.n, 0),
          'asignadas', (select coalesce(jsonb_agg(jsonb_build_object('frase', z.frase_id, 'por', z.creado_por_nombre, 'en', z.creado_en)), '[]') from public.sat_emisor_frases z where z.localidad_id = l.id),
          'usadas', (select coalesce(jsonb_agg(jsonb_build_object('tipo', u.tipo, 'escenario', u.escenario, 'n', u.n, 'anulados', u.anulados, 'primera', u.primera, 'ultima', u.ultima)), '[]') from uso u where u.localidad_id = l.id))
          order by split_part(l.codigo, '-', 1)::int, split_part(l.codigo, '-', 2)::int), '[]')
        from locs l left join lateral (select x.* from public.sat_emisores x where x.localidad_id = l.id order by x.id limit 1) e on true left join docs d on d.localidad_id = l.id)));
end $$;

-- Documentos certificados de una empresa que llevan una frase (los 300 más recientes).
create or replace function public.sat_frases_documentos(p_loc bigint, p_tipo integer, p_escenario integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.usuario_activo() then raise exception 'Tu usuario no está activo.' using errcode = '42501'; end if;
  perform public.exigir_empresa(p_loc);
  return (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (
    select d.id, d.tipo_dte, d.serie, d.numero_dte numero, d.fecha_emision fecha, d.receptor_nit nit, d.receptor_nombre nombre, d.gran_total total, d.total_iva iva, d.estado
      from public.sat_dte_frases f join public.sat_dte d on d.id = f.dte_id
     where d.localidad_id = p_loc and f.tipo = p_tipo and f.escenario = p_escenario and nullif(d.autorizacion, '') is not null
     order by (d.fecha_emision < now() + interval '1 day') desc, d.fecha_emision desc, d.id desc limit 300) q);
end $$;

-- Asigna o quita frases a una empresa. Queda en la bitácora de cambios.
create or replace function public.sat_frases_asignar(p_loc bigint, p_frases bigint[], p_asignar boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_txt text; v_org bigint; v_falta text;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cambiar las frases de una empresa.' using errcode = '42501'; end if;
  perform public.exigir_empresa(p_loc);
  select organizacion_id into v_org from public.localidades where id = p_loc;
  if p_asignar then
    with x as (insert into public.sat_emisor_frases (localidad_id, frase_id) select p_loc, s.id from public.sat_frases s where s.id = any (p_frases)
               on conflict (localidad_id, frase_id) do nothing returning frase_id)
    select count(*), string_agg(s.tipo || '-' || s.escenario, ', ' order by s.tipo, s.escenario) into v_n, v_txt from x join public.sat_frases s on s.id = x.frase_id;
  else
    with x as (delete from public.sat_emisor_frases z where z.localidad_id = p_loc and z.frase_id = any (p_frases) returning z.frase_id)
    select count(*), string_agg(s.tipo || '-' || s.escenario, ', ' order by s.tipo, s.escenario) into v_n, v_txt from x join public.sat_frases s on s.id = x.frase_id;
  end if;
  if v_n > 0 then
    insert into public.bitacora_cambios (organizacion_id, localidad_id, tabla, registro_id, referencia, accion, usuario_id, usuario, cambios)
    select v_org, p_loc, 'sat_emisor_frases', p_loc, 'Frases FEL ' || v_txt, case when p_asignar then 'MODIFICÓ' else 'ELIMINÓ' end, (select auth.uid()),
           coalesce((select nullif(split_part(p.nombre, ' ', 1), '') from public.perfiles p where p.id = (select auth.uid())), 'sistema'), jsonb_build_object('frases', case when p_asignar then jsonb_build_array(null, v_txt) else jsonb_build_array(v_txt, null) end);
  end if;
  return v_n;
end $$;

revoke all on function public.sat_frases_empresas(), public.sat_frases_documentos(bigint, integer, integer), public.sat_frases_asignar(bigint, bigint[], boolean) from public, anon;
grant execute on function public.sat_frases_empresas(), public.sat_frases_documentos(bigint, integer, integer), public.sat_frases_asignar(bigint, bigint[], boolean) to authenticated;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select 7, 'mantenimientos', 'FEL', 'sat-mant-frases-empresa', 'Frases FEL por empresa', 679
where exists (select 1 from public.modulos_sistema where id = 7) and not exists (select 1 from public.opciones_sistema s where s.modulo_id = 7 and s.clave = 'sat-mant-frases-empresa');
notify pgrst, 'reload schema';
