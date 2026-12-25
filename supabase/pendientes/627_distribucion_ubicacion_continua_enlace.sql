-- 627 · Distribución y Rutas: ubicación continua desde el enlace personal del celular, durante el viaje.
--   Requiere el script 625. Se puede ejecutar de nuevo.
--   La persona la activa en su teléfono y puede detenerla. Sin un viaje en ruta no se guarda nada.
alter table public.dr_celulares add column if not exists posicion_en timestamptz;
comment on column public.dr_celulares.posicion_en is 'Última señal continua recibida del enlace durante un viaje (script 627).';

-- Viaje en ruta de la persona (piloto o ayudante). Uno que quedó abierto de días anteriores no cuenta.
create or replace function public.dr_viaje_en_ruta(p_loc bigint, p_rutero bigint) returns setof public.dr_viajes
language sql stable security definer set search_path = '' as $$
  select v.* from public.dr_viajes v where v.localidad_id = p_loc and v.estado = 'EN RUTA' and (v.piloto_id = p_rutero or v.ayudante_id = p_rutero)
    and v.fecha >= (now() at time zone 'America/Guatemala')::date - 1 order by v.fecha desc, v.id desc limit 1;
$$;

-- Señal del teléfono, solo para el viaje que la persona autorizó (p_viaje). Si ese viaje ya terminó o cambió no se guarda y el teléfono deja de enviar.
create or replace function public.dr_marcaje_posicion(p_token text, p_viaje bigint, p_latitud numeric, p_longitud numeric, p_precision numeric default null, p_velocidad numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.dr_celulares; v public.dr_viajes;
begin
  if length(coalesce(p_token, '')) = 64 then
    select x.* into c from public.dr_celulares x join public.dr_ruteros r on r.id = x.rutero_id and r.activo where x.enlace_huella = public.dr_huella(p_token) for update of x;
  end if;
  if c.id is null then return jsonb_build_object('ok', false); end if;
  if p_latitud is null or p_longitud is null or p_latitud not between -90 and 90 or p_longitud not between -180 and 180 or p_precision < 0 then raise exception 'La ubicación no es válida.'; end if;
  select * into v from public.dr_viaje_en_ruta(c.localidad_id, c.rutero_id);
  if v.id is null or v.id is distinct from p_viaje then return jsonb_build_object('ok', true, 'viaje', v.id, 'guardado', false); end if;
  -- Una lectura muy imprecisa (más de 200 m) movería el vehículo en el mapa; una muy seguida no aporta.
  if coalesce(p_precision, 0) > 200 or c.posicion_en > now() - interval '8 seconds' then return jsonb_build_object('ok', true, 'viaje', v.id, 'guardado', false); end if;
  insert into public.dr_posiciones (localidad_id, viaje_id, vehiculo_id, perfil_id, latitud, longitud, precision_m, velocidad_kmh, registrado_en)
  values (c.localidad_id, v.id, v.vehiculo_id, null, p_latitud, p_longitud, p_precision, case when p_velocidad between 0 and 250 then p_velocidad end, now());
  update public.dr_celulares set posicion_en = now() where id = c.id;
  return jsonb_build_object('ok', true, 'viaje', v.id, 'guardado', true);
end;
$$;

-- Datos del enlace: ahora también dice si la persona tiene un viaje en ruta.
create or replace function public.dr_marcaje_datos(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.dr_celulares; v_nombre text;
begin
  if length(coalesce(p_token, '')) <> 64 then return jsonb_build_object('ok', false); end if;
  select * into c from public.dr_celulares where enlace_huella = public.dr_huella(p_token);
  select nombre into v_nombre from public.dr_ruteros where id = c.rutero_id and activo;
  if v_nombre is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'nombre', v_nombre, 'celular', right(c.telefono, 4),
    'viaje', (select jsonb_build_object('id', v.id, 'numero', v.numero) from public.dr_viaje_en_ruta(c.localidad_id, c.rutero_id) v),
    'marcajes', coalesce((select jsonb_agg(jsonb_build_object('en', m.marcado_en, 'resultado', m.resultado, 'tipo', m.tipo, 'cliente', p.nombre, 'distancia', m.distancia_m, 'latitud', m.latitud, 'longitud', m.longitud) order by m.marcado_en desc)
      from (select * from public.dr_marcajes where celular_id = c.id and marcado_en >= date_trunc('day', now() at time zone 'America/Guatemala') at time zone 'America/Guatemala' order by marcado_en desc limit 5) m
      left join public.dr_puntos p on p.id = m.punto_id), '[]'::jsonb));
end;
$$;

revoke all on function public.dr_viaje_en_ruta(bigint, bigint) from public, anon, authenticated;
revoke all on function public.dr_marcaje_posicion(text, bigint, numeric, numeric, numeric, numeric), public.dr_marcaje_datos(text) from public;
grant execute on function public.dr_marcaje_posicion(text, bigint, numeric, numeric, numeric, numeric), public.dr_marcaje_datos(text) to anon, authenticated;
select 'Listo: ubicación continua desde el enlace del celular' as resultado;
