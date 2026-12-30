-- Cultivo de Tomate: índices de las relaciones que no lo tenían. No cambia datos. Se puede repetir.
do $$
declare x record;
begin
  for x in select * from (values ('cul_labores_base', 'localidad_id'), ('cul_embarque_requisitos', 'localidad_id'), ('cul_temperaturas', 'localidad_id'), ('cul_variedades', 'producto_id'), ('cul_aplicaciones', 'plaga_id'), ('cul_embarques', 'exportacion_id')) z(t, c) loop
    if to_regclass('public.' || x.t) is null then raise exception 'Ejecuta antes los scripts del cultivo (728 a 740): falta %.', x.t; end if;
    execute format('create index if not exists %I on public.%I (%I)', x.t || '_' || x.c || '_idx', x.t, x.c);
  end loop;
end $$;
