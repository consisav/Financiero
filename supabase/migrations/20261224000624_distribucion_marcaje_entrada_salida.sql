-- 624 · Distribución y Rutas: cada marcaje del celular indica si es ENTRADA o SALIDA, y Geolocalización pasa a Registros › Operación.
-- Necesita el 623. Los marcajes anteriores quedan sin tipo. Se puede ejecutar más de una vez; después de este no se vuelven a ejecutar el 619, el 621 ni el 623.
set lock_timeout = '20s';

alter table public.dr_marcajes add column if not exists tipo text check (tipo in ('ENTRADA', 'SALIDA'));
comment on column public.dr_marcajes.tipo is 'ENTRADA al llegar o SALIDA al irse del lugar; nulo en los marcajes anteriores al script 624.';

-- Las funciones reciben un dato más: se quitan las versiones anteriores.
drop function if exists public.dr_marcaje_guardar(bigint, bigint, bigint, bigint, uuid, text, numeric, numeric, numeric);
drop function if exists public.dr_marcaje_registrar(text, numeric, numeric, numeric);
drop function if exists public.dr_marcaje_usuario(bigint, numeric, numeric, numeric);

-- Interna: compara la ubicación con el viaje en ruta de la persona y guarda el marcaje. No revisa permisos: eso lo hace quien la llama.
create or replace function public.dr_marcaje_guardar(p_org bigint, p_loc bigint, p_rutero bigint, p_celular bigint, p_perfil uuid, p_usuario text, p_latitud numeric, p_longitud numeric, p_precision numeric, p_tipo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.dr_viajes; v_punto bigint; v_cliente text; v_dist numeric; v_radio integer := 100; v_res text; v_id bigint;
begin
  if p_tipo is not null and p_tipo not in ('ENTRADA', 'SALIDA') then raise exception 'Indica si el marcaje es Entrada o Salida.'; end if;
  if p_latitud is null or p_longitud is null or p_latitud not between -90 and 90 or p_longitud not between -180 and 180 or p_precision < 0 then raise exception 'La ubicación no es válida.'; end if;
  if p_rutero is not null then
    select * into v from public.dr_viajes where localidad_id = p_loc and estado = 'EN RUTA' and (piloto_id = p_rutero or ayudante_id = p_rutero) order by fecha desc, id desc limit 1;
  end if;
  if v.id is not null then
    v_radio := coalesce((select radio_m from public.dr_geolocalizaciones where viaje_id = v.id), 100);
    select q.id, q.nombre, public.dr_metros(p_latitud, p_longitud, q.latitud, q.longitud) into v_punto, v_cliente, v_dist
    from public.dr_viaje_paradas a join public.dr_puntos q on q.id = a.punto_id where a.viaje_id = v.id and q.latitud is not null and q.longitud is not null
    order by 3 limit 1;
  end if;
  v_res := case when coalesce(p_precision, 0) > 100 then 'GPS IMPRECISO' when v_punto is null then 'SIN RUTA' when v_dist <= v_radio then 'EN EL LUGAR' else 'FUERA DEL LUGAR' end;
  insert into public.dr_marcajes (organizacion_id, localidad_id, celular_id, rutero_id, perfil_id, usuario, viaje_id, punto_id, latitud, longitud, precision_m, distancia_m, radio_m, resultado, tipo)
  values (p_org, p_loc, p_celular, p_rutero, p_perfil, p_usuario, v.id, v_punto, p_latitud, p_longitud, least(p_precision, 999999), v_dist, v_radio, v_res, p_tipo) returning id into v_id;
  -- También cuenta como señal GPS del viaje al procesar la geolocalización.
  if v.id is not null then
    insert into public.dr_posiciones (localidad_id, viaje_id, vehiculo_id, perfil_id, latitud, longitud, precision_m, velocidad_kmh, registrado_en)
    values (p_loc, v.id, v.vehiculo_id, p_perfil, p_latitud, p_longitud, least(p_precision, 999999), null, now());
  end if;
  return jsonb_build_object('id', v_id, 'en', now(), 'resultado', v_res, 'tipo', p_tipo, 'cliente', v_cliente, 'distancia', round(v_dist, 1));
end;
$$;

-- Con el enlace personal.
create or replace function public.dr_marcaje_registrar(p_token text, p_latitud numeric, p_longitud numeric, p_precision numeric default null, p_tipo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.dr_celulares; v_res jsonb;
begin
  if length(coalesce(p_token, '')) = 64 then
    select x.* into c from public.dr_celulares x join public.dr_ruteros r on r.id = x.rutero_id and r.activo where x.enlace_huella = public.dr_huella(p_token) for update of x;
  end if;
  if c.id is null then raise exception 'El enlace no es válido o fue anulado: pide uno nuevo.'; end if;
  if c.ultimo_en > now() - interval '10 seconds' then raise exception 'Espera unos segundos antes de marcar de nuevo.'; end if;
  if (select count(*) from public.dr_marcajes where celular_id = c.id and marcado_en > now() - interval '1 day') >= 200 then raise exception 'Llegaste al máximo de marcajes del día.'; end if;
  v_res := public.dr_marcaje_guardar(c.organizacion_id, c.localidad_id, c.rutero_id, c.id, null, null, p_latitud, p_longitud, p_precision, p_tipo);
  update public.dr_celulares set ultimo_en = now() where id = c.id;
  return v_res;
end;
$$;

-- Con el usuario del sistema.
create or replace function public.dr_marcaje_usuario(p_localidad bigint, p_latitud numeric, p_longitud numeric, p_precision numeric default null, p_tipo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_org bigint; v_rut bigint; v_cel bigint;
begin
  if v_uid is null or not public.usuario_activo() then raise exception 'Tu usuario no está activo.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null then raise exception 'La empresa no existe.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('dr_marcaje:' || v_uid::text, 0));
  if exists (select 1 from public.dr_marcajes where perfil_id = v_uid and marcado_en > now() - interval '10 seconds') then raise exception 'Espera unos segundos antes de marcar de nuevo.'; end if;
  if (select count(*) from public.dr_marcajes where perfil_id = v_uid and marcado_en > now() - interval '1 day') >= 200 then raise exception 'Llegaste al máximo de marcajes del día.'; end if;
  -- La persona ligada al usuario; si no hay, la de la demo.
  select r.id, c.id into v_rut, v_cel from public.dr_ruteros r left join public.dr_celulares c on c.rutero_id = r.id
  where r.localidad_id = p_localidad and r.perfil_id = v_uid and r.activo order by r.id limit 1;
  if v_rut is null then
    select r.id, c.id into v_rut, v_cel from public.dr_celulares c join public.dr_ruteros r on r.id = c.rutero_id and r.activo and r.codigo like 'DEMO-%'
    where c.localidad_id = p_localidad and c.demo;
  end if;
  return public.dr_marcaje_guardar(v_org, p_localidad, v_rut, v_cel, v_uid, public.dr_geo_usuario(), p_latitud, p_longitud, p_precision, p_tipo);
end;
$$;

-- Marcajes de hoy del enlace.
create or replace function public.dr_marcaje_datos(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.dr_celulares; v_nombre text;
begin
  if length(coalesce(p_token, '')) <> 64 then return jsonb_build_object('ok', false); end if;
  select * into c from public.dr_celulares where enlace_huella = public.dr_huella(p_token);
  select nombre into v_nombre from public.dr_ruteros where id = c.rutero_id and activo;
  if v_nombre is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'nombre', v_nombre, 'celular', right(c.telefono, 4),
    'marcajes', coalesce((select jsonb_agg(jsonb_build_object('en', m.marcado_en, 'resultado', m.resultado, 'tipo', m.tipo, 'cliente', p.nombre, 'distancia', m.distancia_m, 'latitud', m.latitud, 'longitud', m.longitud) order by m.marcado_en desc)
      from (select * from public.dr_marcajes where celular_id = c.id and marcado_en >= date_trunc('day', now() at time zone 'America/Guatemala') at time zone 'America/Guatemala' order by marcado_en desc limit 5) m
      left join public.dr_puntos p on p.id = m.punto_id), '[]'::jsonb));
end;
$$;

revoke all on function public.dr_marcaje_guardar(bigint, bigint, bigint, bigint, uuid, text, numeric, numeric, numeric, text) from public, anon, authenticated;
revoke all on function public.dr_marcaje_usuario(bigint, numeric, numeric, numeric, text) from public, anon;
revoke all on function public.dr_marcaje_registrar(text, numeric, numeric, numeric, text), public.dr_marcaje_datos(text) from public;
grant execute on function public.dr_marcaje_usuario(bigint, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.dr_marcaje_registrar(text, numeric, numeric, numeric, text), public.dr_marcaje_datos(text) to anon, authenticated;

-- Lugar de la opción en los permisos por rol: el mismo del menú.
update public.opciones_sistema set grupo = 'registros', subgrupo = 'Operación' where clave = 'dr-geo' and (grupo, subgrupo) is distinct from ('registros', 'Operación');
notify pgrst, 'reload schema';
select 'Entrada y Salida instaladas.' as resultado, (select grupo || ' › ' || subgrupo from public.opciones_sistema where clave = 'dr-geo') as opcion;
