-- Planes de ejemplo de producción y venta en las empresas 14-01 (cultivo) y 14-02 (granja), relacionados con lo ya registrado: meses y semanas de la granja avícola y del cultivo de tomate.
-- Requiere el script 754. Se puede repetir: si ya están, no los duplica. Se retiran con los scripts quitar_ejemplos de cada módulo.

-- Administración Avícola
do $$
declare p record; n integer; v_a date; v_b date; v_l jsonb; v_id bigint; h date := public.avi_hoy();
begin
  if to_regclass('public.avi_planificaciones') is null then raise notice 'Falta el script 754.'; return; end if;
  if exists (select 1 from public.avi_planificaciones where localidad_id = 883 and es_ejemplo) then raise notice 'Los planes de ejemplo ya estaban.'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true), set_config('avi.ejemplo', 'si', true);
  for p in
    select 'EJEMPLO · PLAN DE ' || (array['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'])[extract(month from d)::integer] || ' ' || extract(year from d) nombre, d::date desde, (d + interval '1 month - 1 day')::date hasta, 1 o from generate_series(date_trunc('month', h) - interval '2 month', date_trunc('month', h) + interval '1 month', interval '1 month') d
    union all select 'EJEMPLO · SEMANA DEL ' || to_char(d, 'DD/MM') || ' AL ' || to_char(d + 6, 'DD/MM'), d, d + 6, 2 from (select date_trunc('week', h)::date - 7 * k d from generate_series(0, 5) k) z order by 4, 2
  loop
    -- El plan parte de lo ejecutado en el mismo periodo, o de los últimos días si todavía no termina, con una diferencia de -7 % a +9 %.
    n := p.hasta - p.desde; v_a := p.desde; v_b := p.hasta; if p.hasta > h then v_b := h; v_a := h - n; end if;
    select jsonb_agg(x) into v_l from (
      select jsonb_build_object('tipo', 'PRODUCCIÓN', 'clase', 'HUEVO', 'galpon_id', d.galpon_id, 'cantidad', round(sum(d.huevos - d.rotos) / 30.0 * (0.93 + mod(abs(hashtext(d.galpon_id || p.nombre)), 17) / 100.0))) x from public.avi_diario d where d.localidad_id = 883 and d.estado = 'VIGENTE' and d.fecha between v_a and v_b group by d.galpon_id having sum(d.huevos - d.rotos) >= 300
      union all select jsonb_build_object('tipo', 'PRODUCCIÓN', 'clase', 'CONCENTRADO', 'insumo_id', m.insumo_id, 'cantidad', round(sum(m.cantidad) / 100 * (0.93 + mod(abs(hashtext(m.insumo_id || p.nombre || 'C')), 17) / 100.0))) from public.avi_movs m join public.avi_insumos i on i.id = m.insumo_id where m.localidad_id = 883 and m.tipo = 'MEZCLA' and m.cantidad > 0 and i.tipo = 'ALIMENTO' and m.fecha between v_a and v_b group by m.insumo_id having sum(m.cantidad) >= 200
      union all select jsonb_build_object('tipo', 'VENTA', 'clase', z.clase, 'tamano_id', z.tamano_id, 'insumo_id', z.insumo_id, 'cantidad', greatest(1, round(z.q * (0.93 + mod(abs(hashtext(z.clase || coalesce(z.tamano_id, z.insumo_id, 0) || p.nombre)), 17) / 100.0))), 'precio', round(z.v / z.q * (0.97 + mod(abs(hashtext(z.clase || coalesce(z.tamano_id, z.insumo_id, 0) || p.nombre || 'P')), 8) / 100.0), 2))
        from (select l.clase, l.tamano_id, l.insumo_id, sum(l.unidades) / case l.clase when 'HUEVO' then 30.0 when 'CONCENTRADO' then 100.0 when 'MATERIA PRIMA' then 100.0 else 1 end q, sum(l.valor) v from public.avi_venta_lineas l join public.avi_ventas t on t.id = l.venta_id where t.localidad_id = 883 and t.estado = 'VIGENTE' and t.fecha between v_a and v_b group by 1, 2, 3) z where z.q > 0) y;
    if v_l is not null then v_id := public.avi_planificar(883, null, jsonb_build_object('nombre', p.nombre, 'desde', p.desde, 'hasta', p.hasta, 'observaciones', 'Ejemplo calculado con los registros de la empresa', 'lineas', v_l)); end if;
  end loop;
end $$;

-- Administración de Cultivos
do $$
declare p record; n integer; v_a date; v_b date; v_l jsonb; v_id bigint; h date := public.cul_hoy();
begin
  if to_regclass('public.cul_planificaciones') is null then raise notice 'Falta el script 754.'; return; end if;
  if exists (select 1 from public.cul_planificaciones where localidad_id = 882 and es_ejemplo) then raise notice 'Los planes de ejemplo ya estaban.'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true), set_config('cul.ejemplo', 'si', true);
  for p in
    select 'EJEMPLO · PLAN DE ' || (array['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'])[extract(month from d)::integer] || ' ' || extract(year from d) nombre, d::date desde, (d + interval '1 month - 1 day')::date hasta, 1 o from generate_series(date_trunc('month', h) - interval '1 month', date_trunc('month', h) + interval '2 month', interval '1 month') d
    union all select 'EJEMPLO · SEMANA DEL ' || to_char(d, 'DD/MM') || ' AL ' || to_char(d + 6, 'DD/MM'), d, d + 6, 2 from (select date_trunc('week', h)::date - 7 * k d from generate_series(0, 5) k) z order by 4, 2
  loop
    -- El plan parte de lo ejecutado en el mismo periodo, o de los últimos días si todavía no termina, con una diferencia de -7 % a +9 %.
    n := p.hasta - p.desde; v_a := p.desde; v_b := p.hasta; if p.hasta > h then v_b := h; v_a := h - n; end if;
    select jsonb_agg(x) into v_l from (
      select jsonb_build_object('tipo', 'PRODUCCIÓN', 'clase', 'TOMATE', 'lote_id', c.lote_id, 'cantidad', round(sum(c.kg_total - c.kg_rechazo) * (0.93 + mod(abs(hashtext(c.lote_id || p.nombre)), 17) / 100.0) / 10) * 10) x from public.cul_cortes c where c.localidad_id = 882 and c.estado = 'VIGENTE' and c.fecha between v_a and v_b group by c.lote_id having sum(c.kg_total - c.kg_rechazo) >= 20
      union all select jsonb_build_object('tipo', 'VENTA', 'clase', 'TOMATE', 'lote_id', v.lote_id, 'mercado', case when v.embarque_id is null then 'LOCAL' else 'EXPORTACIÓN' end, 'cantidad', round(sum(v.kg) * (0.93 + mod(abs(hashtext(v.lote_id || p.nombre || 'V')), 17) / 100.0) / 10) * 10, 'precio', round(sum(v.valor) / sum(v.kg) * (0.97 + mod(abs(hashtext(v.lote_id || p.nombre || 'P')), 8) / 100.0), 2)) from public.cul_ventas v where v.localidad_id = 882 and v.estado = 'VIGENTE' and v.fecha between v_a and v_b group by v.lote_id, v.embarque_id is null having sum(v.kg) >= 20) y;
    if v_l is not null then v_id := public.cul_planificar(882, null, jsonb_build_object('nombre', p.nombre, 'desde', p.desde, 'hasta', p.hasta, 'observaciones', 'Ejemplo calculado con los registros de la empresa', 'lineas', v_l)); end if;
  end loop;
end $$;

select 'Avícola' modulo, numero, nombre, desde, hasta, (select count(*) from public.avi_planificacion_lineas l where l.plan_id = p.id) lineas from public.avi_planificaciones p where localidad_id = 883 union all select 'Tomate', numero, nombre, desde, hasta, (select count(*) from public.cul_planificacion_lineas l where l.plan_id = p.id) from public.cul_planificaciones p where localidad_id = 882 order by 1, 2;
